# Módulo pavement

> Documento do time. A factory não sobrescreve.

## Responsabilidade

Responde as perguntas do Painel de Pavimento V2 do InteliLens sobre a qualidade superficial do
pavimento de uma cidade (`PAVEMENT_IBGE_CODE`). Só lê a base de origem (ADR 0001); não calcula IRI nem
classifica segmentos, porque a faixa já vem da origem. O comportamento está em `.specs/pavement.md`.

## Entradas

| Rota | Entrada | O que faz |
| --- | --- | --- |
| `GET /v1/pavement/meta` | `pavement.describe-pavement-panel` | meses, mês padrão, faixas, níveis de divisão e bases disponíveis |
| `GET /v1/pavement/divisions` | `pavement.list-divisions` | divisões de um sistema, com o pai, para o filtro em cascata |
| `GET /v1/pavement/summary` | `pavement.summarize-quality` | cartões e distribuição por faixa, com a variação contra o mês anterior |

Todas exigem Basic Auth (`AUTHENTICATED`).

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
