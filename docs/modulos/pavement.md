# Módulo pavement

> Documento do time. A factory não sobrescreve.

## Responsabilidade

Responde as perguntas do Painel de Pavimento V2 do InteliLens sobre a qualidade superficial do
pavimento de uma cidade (`PAVEMENT_IBGE_CODE`). Guarda um resumo mensal na base própria (ADR 0005)
e o atualiza quando o usuário pede (ADR 0006). A base de origem é só lida (ADR 0001). Não calcula IRI nem
classifica segmentos, porque a nota já vem da origem. O comportamento está em `.specs/pavement.md`.

## Entradas

| Rota | Entrada | O que faz |
| --- | --- | --- |
| `GET /v1/pavement/months` | `pavement.list-reference-months` | meses com dados e o mês padrão (opções do filtro `month`) |
| `GET /v1/pavement/divisions` | `pavement.list-divisions` | divisões de um sistema, com o nome da divisão acima (opções dos filtros de divisão) |
| `GET /v1/pavement/bands` | `pavement.list-band-shares` | uma linha por faixa: metros, % e variação em p.p. |
| `GET /v1/pavement/indicators` | `pavement.list-quality-indicators` | uma linha por cartão de resumo, com variação e leitura (melhora/piora) |
| `GET /v1/pavement/extents` | `pavement.list-division-extents` | extensão por mês, divisão e faixa: a base da Visão geral, com o histórico (ADR 0003) |
| `GET /v1/pavement/segments` | `pavement.list-segment-pieces` | uma linha por parte de segmento em cada divisão, no mês: a base do painel (ADR 0002) |
| `GET /v1/pavement/streets` | `pavement.list-streets` | uma linha por logradouro, com metros por faixa e posição entre os mais críticos |
| `GET /v1/pavement/division-changes` | `pavement.list-division-changes` | variação de Ruim + Péssimo por divisão contra o mês anterior |
| `GET /v1/pavement/band-changes` | `pavement.list-band-changes` | o que mudou duas faixas ou mais, por logradouro |
| `GET /v1/pavement/alerts` | `pavement.list-alerts` | piora brusca e região em piora contínua |
| `POST /v1/pavement/refresh` | `pavement.refresh-summary` | traz da origem os meses novos ou corrigidos |

As rotas `GET` respondem em linhas (`data`), para o conector OpenAPI do InteliLens (`.specs/pavement.md`,
"Contrato com o InteliLens"). Todas as onze exigem Basic Auth (`AUTHENTICATED`).

O job `pavement.refresh-summary` faz a mesma atualização pela linha de comando, sem horário: serve para a
primeira carga e para forçar um mês (`--month`) ou todos (`--all`).

## Dependências

| Porta | Implementações |
| --- | --- |
| `PavementQualityRepository` | leitura do resumo: `postgres` (base própria) e `memory` (testes) |
| `PavementSummaryRepository` | gravação do resumo: `postgres` (base própria) e `memory` (testes) |
| `PavementSourceRepository` | `postgres` (base de origem, somente leitura) e `memory` (testes) |
| `UnitOfWork` e `Lock` (core) | um mês por transação, uma atualização por vez |
| `Clock` (core) | o relógio do container, para o mês padrão (RN-04) |

As duas implementações de cada porta passam pela mesma suíte de contrato, em
`tests/modules/pavement/adapters/outbound/` (`pavement-quality-contract.ts` e `pavement-refresh-contract.ts`). A do
Postgres roda com
`RUN_POSTGRES_INTEGRATION=1` contra um banco descartável, onde o teste cria as tabelas da origem.

## Eventos

Nenhum.

## Decisões

- [ADR 0001](../adr/0001-base-de-origem-somente-leitura.md) — a base de origem é somente leitura.
- [ADR 0002](../adr/0002-segmentos-do-mes-numa-resposta-so.md) — os segmentos do mês numa resposta só, com teto.
- [ADR 0003](../adr/0003-extensoes-agregadas-por-mes-e-divisao.md) — a Visão geral servida por extensões agregadas por mês, divisão e faixa.
- [ADR 0004](../adr/0004-comparacao-entre-meses-na-api.md) — a comparação entre meses é calculada na API.
- [ADR 0005](../adr/0005-base-propria-com-resumo-mensal.md) — o resumo mensal fica na base própria.
- [ADR 0006](../adr/0006-atualizacao-a-pedido-do-usuario.md) — a atualização acontece quando o usuário pede.
