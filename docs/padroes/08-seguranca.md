# Segurança

## Definição

Segurança neste backend é um conjunto de defaults que falham fechado, não uma revisão que acontece
antes do go-live. Cinco regras carregam quase tudo:

1. **Toda rota declara autorização.** Sem declaração, a rota é negada em runtime e o build falha.
2. **Dependência de segurança declarada e ausente derruba o boot.** Não existe degradar para aberto.
3. **Segredo não entra no repositório nem no log.** Nunca, em nenhum stage.
4. **Entrada e saída são validadas por schema.** A saída também — é o que impede vazar campo por
   acidente.
5. **Dado sensível é redigido pelo logger**, e o logger é a única peça que precisa saber disso.

## Problema que resolve

Cada uma das cinco existe por causa de uma falha específica e comum.

Rota sem autorização é o endpoint que alguém adicionou "só para testar" e que ficou aberto por dois
anos. Negar por omissão transforma esquecimento em erro de build, não em incidente.

Degradar para aberto é o defeito que o intelifleets tem hoje: a autenticação entra como opcional, o
default é desligado, e o processo sobe servindo tráfego sem auth com um aviso no log que ninguém lê.

Validar só a entrada é o que produz o vazamento mais banal que existe: alguém adiciona uma coluna na
tabela, o repositório passa a devolvê-la, e ela sai na resposta da API sem ninguém decidir isso.

## Quando usar

Sempre, e sem exceção por stage. Um endpoint aberto em homologação é um endpoint aberto — homologação
tem dado real com mais frequência do que se admite.

## Quando NÃO usar

Não existe "quando não usar" para as cinco regras. O que existe é a **escolha declarada**: uma rota
pode ser pública, e nesse caso ela declara `PUBLIC` explicitamente. A diferença entre uma rota pública
e uma rota esquecida é justamente essa declaração.

Da mesma forma, um backend pode escolher `authentication: none` no bootstrap. Isso é diferente de um
backend que escolheu Gates e sobe sem ele.

## Exemplo Node

Autorização declarada, inclusive quando é aberta:

```ts
// adapters/inbound/http/get-stats/get-stats.controller.ts
defineRoute({
  name: 'fleet.get-stats',
  method: 'GET',
  path: '/v1/stats',
  authorization: PUBLIC,                    // deliberado, e visível na revisão
  schema: { query: getStatsQuery, response: { 200: getStatsResponse } },
  handle: ...,
});

// adapters/inbound/http/register-device/register-device.controller.ts
defineRoute({
  name: 'fleet.register-device',
  method: 'POST',
  path: '/v1/devices',
  authorization: requireAnyGroup('fleet-admin'),
  schema: { body: registerDeviceRequest, response: { 201: registerDeviceResponse } },
  handle: ...,
});
```

Gateway WebSocket segue a mesma regra, com um agravante: a conexão é persistente, e por isso o
padrão do gateway é exigir credencial. `PUBLIC` num gateway é decisão escrita, não default.

O `response` no schema não é enfeite: ele é o filtro. O que não está declarado não sai, mesmo que o
repositório tenha devolvido.

Configuração obrigatória ausente derruba o boot:

```ts
// infrastructure/config/environment.ts — validado no boot (zod), não no primeiro uso
GATES_REGION: z.string().min(1),
GATES_USER_POOL_ID: z.string().min(1),
GATES_CLIENT_ID: z.string().min(1),
```

Não existe `GATES_ISSUER`: o emissor esperado sai da região e do pool
(`https://cognito-idp.<região>.amazonaws.com/<pool>`), e o `GATES_CLIENT_ID` é conferido no token.

## Exemplo Python

Mesma semântica: dependência de autorização declarada por rota no FastAPI, `response_model` sempre
presente para filtrar a saída, e validação de configuração no `lifespan` — que levanta antes de o
servidor aceitar conexão.

### Autenticação: Gates

Gates sobre Cognito é o padrão da casa. Duas regras que o time quebra com frequência:

- **Nunca invente grupo ou scope.** Eles existem no Gates; use o que existe, ou peça a criação. Um
  grupo inventado passa no código e falha no ambiente.
- **A verificação é de token, não de sessão.** O backend não guarda estado de login.
- **Token de acesso e token de identidade não são a mesma credencial.** O Gates aceita os dois; o
  principal traz `tokenUse` (`token_use` no Python). Rota de chamada máquina a máquina, ou que decide
  por scope, confere que é `access`.

### Segredos

Segredo não entra no repositório, não entra em variável de build, não entra em log. Workflows nunca
carregam chave estática de AWS. Em runtime, o segredo é resolvido pela plataforma, não lido de um
arquivo commitado.

### PII e log

O logger redige recursivamente, por fragmento de chave: `authorization`, `cookie`, `credential`,
`document`, `password`, `passwd`, `secret`, `token`, `apikey`, e os campos exatos `cpf` e `rg`.

Isso é rede de segurança, **não permissão para logar objeto inteiro**. A redação pega o que ela
conhece; um campo chamado `nome_da_mae` passa direto. Log o que você precisa para diagnosticar, com
nome de campo explícito.

### Dependências

Antes de adicionar ou atualizar dependência, rode a auditoria. Exceção a um alerta mora em
`.supply-chain.json`, **com motivo e com data de expiração** — e expira mesmo, fazendo o gate falhar
sem risco novo, para forçar alguém a olhar de novo.

Nunca remova o passo de auditoria para destravar uma entrega.

Licença também é gate, mas a lista não é da engenharia: `blockedLicenses`, no mesmo
`.supply-chain.json`, reprova o `audit:image` quando uma dependência da aplicação carrega uma licença
listada. Ela nasce vazia; quem a preenche é o jurídico. A imagem publicada sai com atestação de
proveniência, e promoção entre ambientes é por digest verificado com `gh attestation verify`, nunca
pela tag.

## Custo e impacto

Falhar fechado custa atrito no começo: o dev que esqueceu de declarar autorização descobre no build, e
o backend que não configurou o Gates não sobe. Esse atrito é o produto, não um efeito colateral — ele
troca um incidente silencioso por um erro barulhento no momento mais barato.

O custo real está na auditoria de dependências, que ocasionalmente bloqueia entrega por um alerta sem
exploração prática. A saída é a exceção datada, não desligar o gate.

## Antipadrão

**Rota sem `authorization`.** Negada em runtime, reprovada no build.

**Degradar para aberto quando falta configuração.** Ver `01-arquitetura.md`.

**Validar entrada e não validar saída.** É como o campo novo vaza.

**Logar o objeto de requisição inteiro.** `logger.info({ request })` leva header de autorização, corpo
e tudo mais. A redação ajuda, mas não conhece os campos do seu domínio.

**Mensagem de erro com detalhe interno.** Nome de tabela, query, host, stack trace. Ver `05-erros.md`.

**Segredo em `.env` commitado.** O `.env.example` documenta as chaves; os valores nunca entram.

**Grupo ou scope do Gates inventado.** Passa no código, falha no ambiente.

**Suprimir alerta de dependência fora do `.supply-chain.json`,** ou sem motivo e sem data.

## Teste ou gate que fiscaliza

`check-architecture` reprova o build quando existe rota registrada sem `authorization:` declarado — em
`src/apps/api/` e em `src/apps/websocket/`, porque o WebSocket registra pelo mesmo mecanismo e passa
pelo mesmo hook.

A auditoria de dependências roda no CI e falha quando há alerta sem exceção válida, incluindo exceção
expirada.

O pacote de auditoria de segurança em `docs/security-audit/` é **revisão ocasional, não gate por PR**:
rode antes de um go-live e depois de mudança na borda HTTP ou na autenticação. Registre o julgamento em
`findings.json` e regenere o relatório; nunca edite o PDF à mão.

O `strix.yml.example` é deliberadamente inerte e só pode ser habilitado com autorização e escopo
definidos.

## ADR e referências

- `docs/adr-template/0006-http-contracts.md` — contratos HTTP
- `docs/adr-template/0004-supply-chain.md` — cadeia de suprimentos
- `01-arquitetura.md`, `05-erros.md`, `10-observabilidade.md`
