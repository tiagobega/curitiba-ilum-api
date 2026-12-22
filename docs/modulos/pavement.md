# Módulo pavement

> Documento do time. A factory não sobrescreve.

## Responsabilidade

Responde as perguntas do Painel de Pavimento V2 do InteliLens sobre a qualidade superficial do
pavimento de uma cidade (`PAVEMENT_IBGE_CODE`). Só lê a base de origem (ADR 0001); não calcula IRI nem
classifica segmentos, porque a faixa já vem da origem. O comportamento está em `.specs/pavement.md`.

## Entradas

| Rota | Entrada | O que faz |
| --- | --- | --- |
| `GET /v1/pavement/months` | `pavement.list-reference-months` | meses com dados e o mês padrão (opções do filtro `month`) |
| `GET /v1/pavement/divisions` | `pavement.list-divisions` | divisões de um sistema, com o nome da divisão acima (opções dos filtros de divisão) |
| `GET /v1/pavement/bands` | `pavement.list-band-shares` | uma linha por faixa: metros, % e variação em p.p. |
| `GET /v1/pavement/indicators` | `pavement.list-quality-indicators` | uma linha por cartão de resumo, com variação e leitura (melhora/piora) |
| `GET /v1/pavement/extents` | `pavement.list-division-extents` | extensão por mês, divisão e faixa: a base da Visão geral, com o histórico (ADR 0003) |
| `GET /v1/pavement/segments` | `pavement.list-segment-pieces` | uma linha por parte de segmento em cada divisão, no mês: a base do painel (ADR 0002) |

Todas respondem em linhas (`data`), para o conector OpenAPI do InteliLens (`.specs/pavement.md`,
"Contrato com o InteliLens"). Todas exigem Basic Auth (`AUTHENTICATED`).

## Dependências

| Porta | Implementações |
| --- | --- |
| `PavementQualityRepository` | `postgres` (base de origem, somente leitura) e `memory` (testes) |
| `Clock` (core) | o relógio do container, para o mês padrão (RN-04) |

As duas implementações passam pela mesma suíte de contrato
(`tests/modules/pavement/adapters/outbound/pavement-quality-contract.ts`). A do Postgres roda com
`RUN_POSTGRES_INTEGRATION=1` contra um banco descartável, onde o teste cria as tabelas da origem.

## Eventos

Nenhum.

## Decisões

- [ADR 0001](../adr/0001-base-de-origem-somente-leitura.md) — a base de origem é somente leitura.
- [ADR 0002](../adr/0002-segmentos-do-mes-numa-resposta-so.md) — os segmentos do mês numa resposta só, com teto.
- [ADR 0003](../adr/0003-extensoes-agregadas-por-mes-e-divisao.md) — a Visão geral servida por extensões agregadas por mês, divisão e faixa.
