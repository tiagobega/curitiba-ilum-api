# Contratos HTTP

## Definição

A borda HTTP tem seis regras, e todas existem para que o contrato seja **declarado** em vez de emergir
do código:

1. **Rota de negócio vive sob `/v1`.** `health` e webhook ficam fora — eles não são contrato de negócio
   e não versionam junto.
2. **Entrada e saída são declaradas por schema.** As duas.
3. **Toda rota declara autorização**, usando `PUBLIC` quando é deliberadamente aberta.
4. **Toda listagem é paginada**, com teto imposto pelo servidor e cursor opaco.
5. **Operação que cria recurso aceita chave de idempotência** quando a repetição é plausível.
6. **Chamada de saída passa pelo cliente resiliente**, nunca por `fetch` cru.

## Problema que resolve

**Versionar** resolve o problema de mudar sem quebrar: com `/v1` no caminho, uma mudança incompatível é
`/v2`, e os dois convivem enquanto os consumidores migram. Sem prefixo, a única saída é quebrar todo
mundo de uma vez ou nunca mudar.

**Schema de saída** resolve o vazamento por acidente: alguém adiciona uma coluna, o repositório passa a
devolvê-la, e ela sai na resposta sem ninguém decidir. Com schema de resposta, o que não foi declarado
não sai.

**Paginação com teto** resolve o `GET` que funciona por seis meses e derruba o serviço quando a tabela
cresce. O teto é do servidor porque o cliente sempre vai pedir tudo.

**Cursor opaco** resolve o acoplamento: `offset` acopla o cliente à ordenação e falha silenciosamente
quando linhas são inseridas durante a paginação. Cursor opaco permite mudar a estratégia sem quebrar
quem já pagina.

**Timeout obrigatório** resolve o modo de falha mais comum em integração: uma dependência lenta —
não caída, lenta — consome o pool de conexões e transforma a lentidão do parceiro na sua indisponibilidade.

## Quando usar

Em toda rota HTTP de negócio.

## Quando NÃO usar

`/health/live` e `/health/ready` ficam fora do `/v1` e fora da autenticação: eles precisam responder para
o orquestrador, que não carrega token.

Webhook fica fora do `/v1` porque o contrato é do emissor, não seu — e porque ele precisa do corpo bruto
para verificar assinatura, antes de qualquer parsing.

A rota de webhook declara `signature: 'webhook'` e a plataforma confere a entrega antes do handler: o
emissor manda `x-webhook-timestamp` (segundos Unix) e `x-webhook-signature: sha256=<hex>`, o HMAC-SHA256
de `<timestamp>.<corpo cru>` com `WEBHOOK_SIGNING_SECRET`. Entrega fora de `WEBHOOK_TOLERANCE_SECONDS`
(padrão 5 minutos) é recusada mesmo assinada, o que impede reenviar depois uma entrega capturada. Dentro
da janela, "uma vez só" é deduplicação por `x-webhook-id`, com estado durável (ADR 0024 da factory).

Paginação não se aplica a resposta de tamanho naturalmente limitado — um agregado, um recurso único.
Aplica-se a **toda coleção que pode crescer**, e a dúvida se resolve perguntando: quantas linhas isso
devolve daqui a dois anos?

## Exemplo Node

```ts
// adapters/inbound/http/list-devices/list-devices.controller.ts
// rota de negócio: /v1 + schema dos dois lados + autorização declarada
defineRoute({
  name: 'fleet.list-devices',
  method: 'GET',
  path: '/v1/devices',
  authorization: requireAnyGroup('fleet-read'),
  summary: 'Lista os aparelhos da frota',         // vira o título no /docs
  description: 'Do mais novo para o mais antigo, paginado por cursor. Só leitura.',
  errors: { 404: 'A frota não existe.' },         // os comuns (400, 401, 403, 429, 500) entram sozinhos
  schema: {
    query: listDevicesQuery,                 // valida entrada; teto de limit aqui
    response: { 200: listDevicesResponse },  // filtra saída
  },
  async handle(request) {
    const output = await usecases.listDevices.execute(toListDevicesInput(request.query));
    return { status: 200, body: toListDevicesResponse(output) };
  },
});
```

A resposta paginada, com cursor opaco:

```json
{
  "items": [ { "device_id": 7, "device_code": "GB-0007" } ],
  "next_cursor": "eyJpZCI6N30"
}
```

`next_cursor` é opaco de propósito: o cliente devolve o que recebeu e não interpreta. Quando `null`,
acabou.

Chamada de saída, sempre pelo cliente resiliente:

```ts
// não
const r = await fetch(url)               // sem timeout: pendura para sempre

// sim
const r = await resilientClient.get(url, { timeoutMs: 3000, retries: 2 })
```

Retry só para falha transitória e operação idempotente. Repetir um `POST` que cria cobrança não é
resiliência, é cobrar duas vezes.

## Exemplo Python

Mesma semântica no FastAPI: `response_model` sempre presente, dependência de autorização por rota,
`APIRouter` com prefixo `/v1`, e cliente HTTP com timeout explícito em toda chamada de saída — `httpx`
sem `timeout` usa o default do ambiente, que não é o seu contrato.

### Status: o mapa

| Situação | Status |
| --- | --- |
| Sucesso com corpo | `200` |
| Recurso criado | `201` |
| Sucesso sem corpo | `204` |
| Schema de entrada inválido | `400` |
| Sem credencial ou credencial inválida | `401` |
| Autenticado, sem permissão | `403` |
| Recurso não existe | `404` |
| Regra de negócio violada | `422` |
| Excesso de requisição | `429` |
| Defeito nosso | `500` |
| Dependência obrigatória indisponível | `503` |
| Tempo limite de leitura atingido | `504` |

A tradução de erro de domínio para status acontece num lugar só. Ver `05-erros.md`.

## Custo e impacto

Schema nos dois lados cobra manutenção: adicionar um campo na resposta exige alterar o schema, não só o
repositório. É o custo do filtro — e o filtro é o que impede o vazamento.

Cursor opaco é mais trabalhoso que `offset`: exige codificar a posição e decidir a ordenação estável. Em
troca, não quebra sob escrita concorrente e não prende a implementação.

O prefixo `/v1` cobra a decisão de quando abrir `/v2` — e a resposta honesta é que a maioria dos backends
nunca vai abrir. O prefixo é barato agora e caro de introduzir depois, quando já existem consumidores.

## Antipadrão

**Rota sem schema de resposta.** É como o campo novo vaza.

**`GET` de coleção sem teto.** Funciona até a tabela crescer.

**`offset` como paginação pública.** Acopla à ordenação e pula linhas sob escrita concorrente.

**`fetch` cru para serviço externo.** Sem timeout, a lentidão do parceiro vira sua indisponibilidade.

**Retry em operação não idempotente.** Duplica efeito.

**Versionar por header ou por query.** Menos visível no log, na métrica e no cache. O caminho é o lugar.

**`camelCase` no JSON.** Ver `04-convencoes.md`.

**Rota de negócio fora do `/v1`.** Vira a rota que não pode mudar nunca.

## Documentação da API

O OpenAPI sai do código (ADR 0037 da factory). Cada rota declara `summary` e `description`, e os erros
próprios dela em `errors`; o texto de autorização, o esquema de segurança da autenticação do projeto e
os erros comuns, no formato único, entram sozinhos.

`docs/openapi.json` e `docs/openapi.html` são gerados e commitados. **Quem muda rota ou schema roda
`pnpm openapi:generate` (Node) ou `uv run python tools/generate_openapi.py` (Python) e commita os dois
arquivos na mesma PR.** Pela CLI (`backend add`, `backend update`) isso já acontece.

O `/docs` é aberto em DEV e TEST. Em HOMOLOG e PROD ele pede o login próprio (`DOCS_USER` e
`DOCS_PASSWORD_SHA256`, só o hash da senha) e responde 403 sem ele. A credencial das rotas não abre o
`/docs`, e a dele não abre rota nenhuma. O "Try it out" chama a API de verdade.

## Teste ou gate que fiscaliza

`check-architecture` reprova o build quando uma rota registrada não declara `authorization:`, em
`src/apps/api/` e em `src/apps/websocket/`.

O template traz teste de paginação e de autorização. O teste do OpenAPI reprova quando
`docs/openapi.json` ou `docs/openapi.html` divergem do código, ou quando uma rota fica sem resumo,
descrição ou erros documentados. O schema de resposta é fiscalizado pelo próprio
runtime — o que não está declarado não é serializado —, o que faz do schema um gate por construção.

Não há gate que exija `/v1` nem que proíba `fetch` cru. São revisão.

## ADR e referências

- `docs/adr-template/0006-http-contracts.md` — contratos HTTP
- ADR 0037 da factory — OpenAPI completo e login do `/docs`
- `04-convencoes.md`, `05-erros.md`, `08-seguranca.md`
