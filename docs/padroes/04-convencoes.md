# Convenções de código e nomes

## Definição

A regra em uma frase: **`snake_case` na fronteira, `camelCase` por dentro.**

| Contexto | Estilo | Exemplo |
| --- | --- | --- |
| Corpo JSON (entrada e saída) | `snake_case` | `{ "device_id": 7, "total_km": 12.4 }` |
| Query string | `snake_case` | `?start_date=2026-01-01&end_date=2026-01-31` |
| Path param | `snake_case` | `/geobox/routes/:device_id` |
| Coluna de banco | `snake_case` | `total_km`, `first_position_at` |
| Variável de ambiente | `SCREAMING_SNAKE_CASE` | `GATES_CLIENT_ID`, `DATABASE_URL` |
| Evento | `<módulo>.<fato-no-passado>`, kebab-case | `conecta.os-enriched` |
| Entrada (rota, worker, job, gateway) | `<módulo>.<entrada>`, kebab-case | `conecta.receive-os`, `conecta.reprocess-errors` |
| Fila do broker | `dot.case` | `conecta.os-received` |
| Classe | `PascalCase` | `GetGeoboxTotalUseCase` |
| Função e variável (Node) | `camelCase` | `const totalKm = ...` |
| Função e variável (Python) | `snake_case` | `total_km = ...` |
| Arquivo (Node) | `kebab-case` + sufixo | `get-geobox-total.usecase.ts` |
| Arquivo (Python) | `snake_case` + sufixo | `get_geobox_total_usecase.py` |
| Pasta de módulo e de entrada | `kebab-case` no Node, `snake_case` no Python | `video-download/`, `video_download/` |

O sufixo declara o papel. Não é decoração: é como um leitor — ou um agente, ou o gate de arquitetura —
sabe o que esperar antes de abrir o arquivo. Cada pasta aceita só os sufixos do seu papel.

| Pasta | Sufixo | Papel | Nunca contém |
| --- | --- | --- | --- |
| `domain/entities/` | `.entity` | Estado e comportamento, sem setter público | acesso a banco |
| `domain/value-objects/` | `.vo` | Valor com invariante | wrapper sem regra |
| `domain/ports/` | `.repository` | O que o domínio precisa da persistência | implementação |
| `domain/ports/` | `.port` | O que o domínio precisa do resto do mundo | implementação |
| `domain/events/` | `.event` | Um fato que o módulo anuncia | a entidade no payload |
| `domain/errors/` | `.errors` | Os erros do módulo | status HTTP |
| `application/` | `.usecase` | A regra de negócio, um caso por arquivo | framework, driver, SDK |
| `adapters/inbound/http/<rota>/` | `.controller` + `.dto` | A rota e o contrato dela | regra de negócio |
| `adapters/inbound/workers/<worker>/` | `.worker` + `.dto` | O worker e o payload dele | regra de negócio |
| `adapters/inbound/jobs/<job>/` | `.job` + `.dto` | O job e os argumentos dele | regra de negócio |
| `adapters/inbound/websocket/<gateway>/` | `.gateway` + `.dto` | O gateway e as mensagens dele | regra de negócio |
| `adapters/inbound/<canal>/` | `<módulo>.<canal>` | O registro do canal: uma linha por entrada | qualquer outra coisa |
| `adapters/outbound/<sistema>/` | `<porta>.<implementação>` | O adapter de uma porta do módulo | regra de negócio |
| `adapters/outbound/<sistema>/` | `.mapper` | Linha ↔ entidade, quando não é trivial | regra de negócio |
| raiz do módulo | `<módulo>.module` | A montagem | regra de negócio |
| raiz do módulo | `index` | A API pública | entidade, porta, adapter |

O adapter de memória é um adapter como os outros: `os.repository.memory.ts`, na pasta `memory/`. O
sufixo `.mock` não existe — a implementação em memória passa na mesma suíte de contrato da real.

### Idioma

**Código em inglês; texto para gente em português.** Vale para os dois runtimes.

| Inglês | Português |
| --- | --- |
| Identificador: classe, função, variável, tipo, campo, arquivo e pasta | Comentário no código |
| Nome de entrada, fila e evento (`conecta.receive-os`, `conecta.os-enriched`) | Documentação: `docs/`, `.specs/`, ADR, runbook, README |
| `code` e mensagem de erro (`throw new X('...')`) | Commit, título e descrição de PR |
| Nome de evento de log (`worker.started`) e de métrica | Saída de ferramenta para quem desenvolve: CLI e gate |
| | Nome de alerta, que é o que a pessoa lê na notificação (`ApiNaoPronta`) |
| Argumento de linha de comando (`--since`, `--dry-run`) | |
| Título de teste (`it('delivers each event once')`) | |

Três coisas não se traduzem, porque são contrato que já existe fora do código: a chave de JSON de um
sistema parceiro, o valor gravado no banco (`'CANDIDATO'`) e o nome de módulo já escolhido
(`conecta`, `fiscalizacao`). O DTO traduz a fronteira; o resto do código fala inglês.

O `code` do erro é o contrato estável com o front (`05-erros.md`). A mensagem é para quem opera e
depura: fica em inglês, como o log, e nunca é mostrada ao usuário final.

## Problema que resolve

Sem convenção, cada módulo publica um dialeto. O front passa a precisar saber de qual módulo veio o
JSON antes de saber como lê-lo, e a revisão de PR gasta tempo com estilo em vez de comportamento.

O ganho maior é de localização: com sufixo e pasta previsíveis, "onde está o código que valida a
entrada dessa rota" tem resposta sem busca — e isso vale para a pessoa, para o agente e para o gate.

## Quando usar

Em todo arquivo novo, nos dois runtimes. A CLI (`intelicity backend add ...`) já gera cada peça com o
nome e o lugar certos.

## Quando NÃO usar

Em arquivo legado já existente com outra convenção, **não renomeie por renomear**: a renomeação suja o
histórico do Git e dificulta o `blame` sem entregar comportamento. Corrija quando o arquivo for tocado
por outro motivo — a migração para a v0.2.0 é um desses momentos, e tem guia próprio.

## Exemplo Node

```
src/modules/geobox/
  domain/ports/geobox-route.repository.ts
  application/get-geobox-route.usecase.ts
  adapters/inbound/http/geobox.http.ts
  adapters/inbound/http/get-geobox-route/get-geobox-route.controller.ts
  adapters/inbound/http/get-geobox-route/get-geobox-route.dto.ts
  adapters/outbound/postgres/geobox-route.repository.postgres.ts
  adapters/outbound/memory/geobox-route.repository.memory.ts
  geobox.module.ts
  index.ts
```

O DTO é a única camada que enxerga as duas caixas:

```ts
export const getGeoboxRouteParams = z.object({
  device_id: z.coerce.number().int().positive(),   // snake_case: é a fronteira
});

export function toGetGeoboxRouteInput(params: z.infer<typeof getGeoboxRouteParams>) {
  return { deviceId: params.device_id };            // camelCase: é o interior
}
```

Se `device_id` aparece dentro de um caso de uso em TypeScript, a tradução vazou.

## Exemplo Python

```
src/<pacote>/modules/geobox/
  domain/ports/geobox_route_repository.py
  application/get_geobox_route_usecase.py
  adapters/inbound/http/geobox_http.py
  adapters/inbound/http/get_geobox_route/get_geobox_route_controller.py
  adapters/inbound/http/get_geobox_route/get_geobox_route_dto.py
  adapters/outbound/postgres/geobox_route_repository_postgres.py
  geobox_module.py
  __init__.py
```

Em Python a fronteira e o interior coincidem em `snake_case`, o que elimina a tradução de caixa — mas
não a fronteira: o DTO Pydantic continua sendo a única peça que declara o contrato externo, e o caso de
uso recebe a própria dataclass de entrada, não o DTO.

### Nomeando módulo, caso de uso, entrada e porta

**Módulo** é substantivo do negócio, sem sufixo técnico: `gps`, `geobox`, `video-download`. Não é
`gps-service`, não é `gps-manager`.

**Caso de uso** é verbo mais substantivo, e descreve a intenção do usuário, não a operação técnica:
`GetGeoboxRouteUseCase`, `OpenServiceRequestUseCase`. Não é `GeoboxHandler`, não é `ProcessData`.

**Entrada** diz o que dispara ou o que faz, e o nome completo inclui o módulo: `conecta.receive-os`
(rota), `conecta.on-os-enriched` (worker de evento), `conecta.reprocess-errors` (job). É o nome que
aparece no log, na métrica e no comando que sobe o processo.

**Evento** é um fato no passado, com o módulo que o publica: `conecta.os-enriched`. Não é
`conecta.enrich-os` (isso é comando) nem `os-event`.

**Porta** é declarada em linguagem de domínio:

```
// não
create()   update()   delete()   findAll()

// sim
findDeviceOnDate(deviceId, date)
getKmGroupedByDay(filters)
markAsProcessed(id)
```

A pergunta que resolve a nomeação: **se eu trocasse Postgres por uma API externa, este nome ainda faria
sentido?** `getKmGroupedByDay` sim. `findAll` não.

## Custo e impacto

`snake_case` na fronteira e `camelCase` por dentro cobram uma tradução no DTO que uma convenção única
não cobraria. É um custo pequeno e localizado, e foi escolhido por três razões, em ordem de peso: é o
contrato que as APIs da casa já publicam; casa com a coluna de banco, eliminando um mapeamento que só
existiria para renomear; e o interior de cada linguagem fica no idioma nativo dela, em vez de estranho
em toda linha.

## Antipadrão

**Porta com nome de tabela.** `findAll` não diz nada sobre o domínio, obriga quem chama a filtrar do
lado errado, e transforma a porta num espelho do armazenamento — exatamente o acoplamento que
`02-camadas-e-comunicacao.md` proíbe.

**Caixa da fronteira vazando para dentro.** `device_id` num caso de uso TypeScript.

**Idioma misturado no código.** `RegistrarCapturaUseCase` ao lado de `WorkerHost`. O identificador é
inglês; a palavra do negócio aparece no comentário e na spec. Ao contrário também vale: comentário em
inglês num backend cujo time lê português.

**Arquivo sem papel.** `utils.ts`, `helpers.py`, `common.ts` dentro de um módulo. O gate reprova pelo
sufixo; o lugar certo está na tabela de utilitários de `02-camadas-e-comunicacao.md`.

**Wrapper artificial em volta de primitivo sem invariante.** Object calisthenics é heurística, não
religião.

**Fragmentar um fluxo legível em seis métodos privados de uma chamada cada.** Isso não é clareza, é
esconder o fluxo em outro lugar.

**Comentário que explica o quê.** O código já diz o que faz; se não estiver dizendo, o problema é o
código. Comentário registra o **porquê** — a decisão que o próximo leitor desfaria por não conhecer o
contexto: por que a ordem de dois registros importa, por que um teto foi escolhido, qual bug uma linha
aparentemente redundante previne. Se existe teste de regressão para aquilo, cite o teste.

### Object calisthenics: o que adotamos

**Adotamos.** Objetos pequenos com responsabilidade clara. Early return em vez de `else` aninhado.
Coleções encapsuladas. Value object quando a validação da invariante importa mais que o tipo primitivo.
Entidade sem setter público: mudança de estado passa por método com nome de negócio.

**Não adotamos.** Wrapper sem invariante. Proibição cega de abreviação. Limite numérico arbitrário de
linhas ou de indentação.

O critério final: **um leitor novo entende mais rápido depois da mudança?** Se não, era estilo, não
qualidade.

## Teste ou gate que fiscaliza

Formato e lint rodam no `quality` e cobrem caixa de identificador e organização de import.

`check-architecture` reprova pasta e sufixo fora da tabela acima, adapter de saída cujo nome não
começa pelo nome de uma porta do módulo, e portas com nome de CRUD, esteja a porta no core ou dentro do
módulo. O nome `<módulo>.<entrada>` é verificado no boot: nome fora do padrão ou repetido impede o
processo de subir.

Não há gate para caixa de campo JSON nem para nomeação de caso de uso. São revisão humana.

## ADR e referências

- ADR 0016 da factory — Ports and Adapters dentro do módulo
- ADR 0019 da factory — serviços, canais e nome das entradas
- ADR 0011 da factory — vocabulário único e propriedade da documentação
- `docs/adr-template/0006-http-contracts.md` — contratos HTTP
- `02-camadas-e-comunicacao.md`, `03-core.md`
