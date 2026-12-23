# API de pavimento: o que lê, como consulta, como entrega

Este documento tem duas partes:

1. o caminho do dado, do banco até o Painel de Pavimento V2;
2. o que a API usa da backend-factory, e onde ela sai do padrão.

| Referência | Valor |
| --- | --- |
| API | `curitiba-ilum-api`, branch `claude/bold-lovelace-cir3sw`, criada a partir de `feat/pavement-fase-1` (`d58219a`) |
| Factory | tag `v0.8.0` (a `main` da factory já passou da `v0.12.0`) |
| Banco | *Dicionário de dados: Qualidade do pavimento (Power BI)*, 11/12/2026 |
| Objetivo | protótipo `Painel_Pavimento_V2.html` (dados simulados) |
| Imagens | [arquivo editável no Figma](https://www.figma.com/design/krpuhr4N8LtjSApnbKd3J3) |

Os exemplos de resposta saíram da API rodando com a base sintética (`dev/seed-pavement.sql`): os
números são inventados. A base real não foi acessada para escrever este documento.

## Resumo

- A API **só lê** quatro tabelas e responde por dez rotas `GET`, todas em JSON e com Basic Auth.
- Ela atende a parte de **extensão e faixa de qualidade** do painel, inclusive o que compara meses:
  ranking de ruas, variação por divisão, mudanças de faixa e dois dos seis alertas. Tempo percorrido, detecções,
  recapeamentos, classificação viária e mapa não são entregues.
- O projeto foi gerado pela factory e segue a estrutura dela. O desvio principal é não paginar
  as rotas de linhas, registrado em ADR.
- Antes de produção, há três pontos a resolver: a escala de `cor`, a queda do processo quando o banco
  corta a conexão e os workflows que só disparam na `main`. Estão em [Pendências](#pendências).

---

# Parte 1: do banco ao painel

![Fluxo do dado: quatro tabelas do banco, consulta, regras e entrega na API, dez rotas e o painel no InteliLens](imagens/pavimento-fluxo.png)

## 1. O que ela lê do banco

| Tabela | Colunas usadas | Para quê |
| --- | --- | --- |
| `qualidade_pav.fato_rugosidade` | `ibge_code`, `osm_id`, `segment_id`, `osm_name`, `cor`, `data_filtro`, `data_iri` | a faixa de cada segmento de 100 m em cada mês |
| `public.segmentos_10m` | `ibge_code`, `osm_id`, `segment_id`, `length`, `id_div_adm`, `id_div_reg` | a extensão e as divisões de cada trecho de 10 m |
| `public.dim_div_adm` | `div_adm_id`, `_nome`, `_nickname`, `_level`, `_group`, `parent_adm_div_id` | nome e hierarquia das divisões administrativas |
| `public.dim_div_reg` | as mesmas, com o prefixo `div_reg` e `parent_reg_div_id` | nome e hierarquia das divisões regionais |

**Colunas do dicionário que ela não lê:**

- em `fato_rugosidade`: `pk`, `extensao`, `adm_div`, `qtde_pts`, `cor_texto`, `geometry` e `geobox`;
- em `segmentos_10m`: `id`, `trecho_10m_id`, `osm_name`, `way`, `latitude`, `longitude` e `trecho_wkt`;
- nas dimensões: `*_oficial_id`, `country_id` e `municipio_id`.

A geometria existe no banco. É a API que ainda não a entrega (ADR 0002).

### Como cada campo é interpretado

| Campo | Leitura da API |
| --- | --- |
| `cor` | `1` = Ótimo, `2` = Bom, `3` = Regular, `4` = Ruim, `5` = Péssimo. Fora de 1 a 5, a linha é ignorada. **É o contrário do dicionário**, que diz 1 = pior e 5 = melhor |
| `data_filtro` | o mês de referência. As consultas comparam com o **dia 1º** do mês |
| `data_iri` | a data da medição. Se for anterior ao mês, a linha sai com `repeated: true` |
| `length` | somado por segmento, dá a extensão. A coluna `extensao` do fato não é usada |

## 2. Como ela consulta

A API tem uma cidade por instalação, definida em `PAVEMENT_IBGE_CODE` (padrão `4106902`, Curitiba).
Toda consulta às tabelas de fato e de segmentos filtra por esse código. As consultas são parametrizadas:
nenhum valor da requisição é concatenado no SQL. Elas estão todas em
`src/modules/pavement/adapters/outbound/postgres/pavement-quality.repository.postgres.ts`.

| Consulta | O que faz | Usada por |
| --- | --- | --- |
| `listReferenceMonths` | meses distintos de `data_filtro` | todas as rotas, menos `/divisions` |
| `listDivisionsInUse` | divisões presentes nos segmentos da cidade, subindo até as ancestrais (`WITH RECURSIVE`) | `/divisions` e qualquer rota com filtro de divisão |
| `measureBandExtents` | metros por faixa num mês | `/bands` e `/indicators`, uma vez para o mês e outra para o anterior |
| `listSegmentPieces` | uma linha por segmento e par de divisões, num mês | `/segments` |
| `listDivisionExtents` | metros por mês, par de divisões e faixa | `/extents` |
| `measureStreetTransitions` | metros por logradouro, faixa do mês e faixa do mês anterior | `/streets`, `/band-changes` e `/alerts` |
| `measureDivisionMonths` | metros por mês, divisão de um sistema e faixa | `/division-changes` e `/alerts` |

### A junção, comparada com o SQL do dicionário

| Ponto | Dicionário | API | Motivo |
| --- | --- | --- | --- |
| Fato com segmentos | `osm_id \|\| '-' \|\| segment_id` | `osm_id = osm_id AND segment_id = segment_id` | a expressão concatenada impede o uso de índice (ADR 0001) |
| Segmentos com dimensões | `JOIN` | `LEFT JOIN` | um trecho sem divisão continua na soma, com a divisão nula |
| Repetição de 10 em 10 m | uma linha por trecho | trechos somados | devolve o segmento, não dez linhas iguais |

**Por que somar os trechos.** A nota vale para 100 m, mas a divisão é de cada trecho de 10 m. Um segmento
com 60 m num bairro e 40 m em outro vira duas linhas, de 60 e 40. Assim, nada é contado duas vezes.

![Um segmento de 100 m com seis trechos no bairro A e quatro no bairro B vira duas linhas, de 60 m e 40 m](imagens/pavimento-trechos.png)

**Desempenho.** `/segments` e `/extents` somam os trechos antes de juntar com o fato, para não refazer a
soma a cada mês. A extensão do logradouro usa uma janela (`SUM ... OVER`): segundo o comentário no
código, a versão por junção passava de 55 s na base real.

As quatro rotas novas foram medidas numa base **sintética** de 60 mil segmentos por mês e 23 meses: entre 0,4
e 0,7 s por chamada, contra 1,7 s de `/extents`. A base real ainda precisa de medição.

### Somente leitura

Nenhuma consulta escreve. A proteção contra um erro de código fica **fora** dele: o
`default_transaction_read_only=on` da `DATABASE_URL` e um usuário só com `SELECT`. Quem configurar o
ambiente precisa garantir os dois. `pnpm db:migrate` nunca deve rodar contra essa base.

## 3. Como ela entrega

### Rotas

Todas começam com `/v1/pavement`.

| Rota | Uma linha por | Para quê |
| --- | --- | --- |
| `/months` | mês com dados | opções do filtro de período e o mês em que o painel abre |
| `/divisions?system=administrative\|regional` | divisão | opções dos filtros de área |
| `/indicators` | cartão | valor, variação contra o mês anterior e leitura da variação |
| `/bands` | faixa (sempre 5) | metros, percentual e variação em p.p. |
| `/extents` | mês, par de divisões e faixa | evolução mensal e recorte por região |
| `/segments` | parte de segmento em cada par de divisões | detalhe do segmento |
| `/streets` | logradouro | tabela por logradouro, busca e ruas mais críticas |
| `/division-changes?system=administrative\|regional` | divisão do nível pedido | variação de Ruim + Péssimo contra o mês anterior |
| `/band-changes` | logradouro e transição de faixa | o que piorou ou melhorou duas faixas ou mais |
| `/alerts` | alerta | piora brusca e região em piora contínua |

Fora do `/v1` há `/health/live`, `/health/ready` (consulta o banco) e `/docs`. O contrato completo, campo a
campo, está em `docs/openapi.json`.

### Filtros

Valem em todas as rotas, menos `/months` e `/divisions`.

| Parâmetro | Valor |
| --- | --- |
| `month` | `AAAA-MM`. Ausente, usa o mês padrão; em `/extents`, traz todos os meses até ele |
| `administrative_division`, `regional_division` | nome da divisão, sem diferenciar caixa e acento; inclui as divisões dentro dela |
| `street` | nome **exato** do logradouro, com caixa e acento |
| `street_length_min`, `street_length_max` | extensão total do logradouro, em metros |

Só em algumas rotas:

| Parâmetro | Rota | Valor |
| --- | --- | --- |
| `search` | `/streets` | **parte** do nome, sem diferenciar caixa e acento: `floriano` acha "Av. Mal. Floriano Peixoto" |
| `top` | `/streets` | só as primeiras posições do ranking; o painel usa 20 |
| `system` (obrigatório), `level` | `/division-changes` | sistema e nível da divisão. Sem `level`, o mais alto com mais de uma divisão |
| `division_system`, `division_level` | `/alerts` | o mesmo, só para o alerta de região. Sem sistema, usa `regional` |

**Mês padrão:** o mais recente já consolidado. Um mês consolida no dia 3 do mês seguinte, no fuso de São
Paulo: em 2/12 o padrão é outubro, e em 3/12 passa a ser novembro.

### Exemplos

`GET /v1/pavement/indicators?month=2026-10` (duas das quatro linhas):

```json
{
  "month": "2026-10",
  "previous_month": "2026-09",
  "data": [
    { "indicator": "evaluated_meters", "label": "Metros avaliados", "value": 52000, "unit": "m",
      "meters": 52000, "change": 0, "change_unit": "%", "assessment": "neutral" },
    { "indicator": "critical_share", "label": "Ruim + Péssimo", "value": 29.4, "unit": "%",
      "meters": 15300, "change": 2.1, "change_unit": "p.p.", "assessment": "worsened" }
  ]
}
```

`GET /v1/pavement/segments?month=2026-10` (uma linha):

```json
{ "segment_id": "1000853469-1", "osm_id": 1000853469, "street": "Rua Giácomo Gabardo",
  "street_meters": 600, "administrative_division": "BOM RETIRO", "regional_division": "MATRIZ",
  "band": "poor", "label": "Ruim", "rank": 4, "color": "#e5917f", "quality_group": "Ruim + Péssimo",
  "extension_meters": 100, "month": "2026-10", "measured_on": "2026-09-01", "repeated": true }
```

`GET /v1/pavement/extents` (uma linha):

```json
{ "month": "2025-01", "month_start": "2025-01-01", "administrative_division": "CENTRO",
  "regional_division": "MATRIZ", "band": "excellent", "label": "Ótimo", "rank": 1,
  "color": "#3a7d4c", "quality_group": "Ótimo + Bom", "extension_meters": 3500 }
```

`GET /v1/pavement/streets?top=1`:

```json
{ "month": "2026-11", "critical_rank": 1, "street": "Travessa Nestor de Castro", "street_meters": 200,
  "critical_share_pct": 100, "extension_meters": 200, "extension_excellent_meters": 0,
  "extension_good_meters": 0, "extension_fair_meters": 0, "extension_poor_meters": 200,
  "extension_very_poor_meters": 0, "extension_critical_meters": 200 }
```

`GET /v1/pavement/division-changes?system=regional` (uma linha):

```json
{ "division": "PORTÃO", "level": 1, "level_name": "Regional", "parent_division": null,
  "extension_meters": 13600, "extension_critical_meters": 5200, "critical_share_pct": 38.2,
  "previous_critical_share_pct": 32.4, "change_pp": 5.9, "assessment": "worsened" }
```

`GET /v1/pavement/band-changes` (o topo e uma linha):

```json
{
  "month": "2026-11", "previous_month": "2026-10", "comparable_meters": 52000,
  "worsened_meters": 1400, "worsened_share_pct": 2.7, "improved_meters": 900, "improved_share_pct": 1.7,
  "data": [
    { "direction": "worsened", "street": "Avenida Visconde de Guarapuava",
      "from_band": "excellent", "from_label": "Ótimo", "from_color": "#3a7d4c",
      "to_band": "poor", "to_label": "Ruim", "to_color": "#e5917f", "extension_meters": 200 }
  ]
}
```

`GET /v1/pavement/alerts?division_system=administrative` (uma linha):

```json
{ "month": "2026-11", "alert_type": "division_continuous_worsening",
  "alert_label": "Região em piora contínua", "street": null, "division": "PORTÃO", "value": 16.3,
  "unit": "p.p.", "detail": "25,5% → 26,5% → 35,7% → 41,8%",
  "threshold": "3 meses seguidos de alta, com pelo menos 1.000 m avaliados em cada mês" }
```

### Regras de cálculo

- O percentual é sempre sobre a extensão avaliada do recorte, não sobre a malha da cidade.
- A variação de metros é em `%`; a de percentual, em `p.p.`. Sem mês anterior com dados, vem `null`.
- Percentuais têm 1 casa e metros são inteiros. O arredondamento é **por linha**: somar as linhas de
  `/segments`, `/extents` ou `/streets` pode diferir em alguns metros de `/indicators`. A variação também é
  arredondada só no fim: 38,2 − 32,4 aparece como 5,9, não 5,8.
- **Ruas mais críticas:** ordem pelo % em Ruim + Péssimo; em empate, a via mais extensa vem antes. A posição é
  a do recorte inteiro, mesmo com `search`.
- **Mudança de faixa:** só conta salto de dois níveis ou mais, e só em segmentos com faixa nos dois meses.
- **Piora brusca:** um alerta por logradouro com qualquer extensão que caiu duas faixas ou mais.
- **Região em piora contínua:** três altas mensais seguidas, medidas com 1 casa, com pelo menos 1 km avaliado
  em cada um dos quatro meses.

### Erros

O corpo é sempre `{ "code", "message", "request_id" }`.

| Status | `code` | Quando |
| --- | --- | --- |
| 400 | `VALIDATION_ERROR` | parâmetro desconhecido ou em formato inválido |
| 401 | `UNAUTHORIZED` | sem credencial, ou credencial errada |
| 404 | `REFERENCE_MONTH_NOT_AVAILABLE`, `NO_PAVEMENT_DATA` | mês sem dados, ou cidade sem nenhum dado |
| 422 | `UNKNOWN_DIVISION` | divisão que a cidade não tem |
| 422 | `UNKNOWN_DIVISION_LEVEL` | nível que o sistema de divisão não tem |
| 422 | `VALIDATION_ERROR` | extensão mínima maior que a máxima |
| 422 | `TOO_MANY_SEGMENTS`, `TOO_MANY_ROWS` | passou de `PAVEMENT_SEGMENTS_MAX_ROWS` (padrão 200.000). A API recusa em vez de cortar linhas |
| 429 | `TOO_MANY_REQUESTS` | mais de 100 requisições por minuto por IP, no padrão |
| 500 | `INTERNAL_ERROR` | erro inesperado, inclusive banco inacessível |

## 4. O que isso cobre do painel V2

**Pronto**: a API entrega o número. **Derivável**: as linhas trazem o dado, e o painel precisa somar ou
comparar. **Falta**: a API não entrega o dado.

| Aba | Elemento | Situação | Fonte ou o que falta |
| --- | --- | --- | --- |
| Filtros | Período | Pronto | `/months` |
| | Divisões | Pronto | `/divisions`, `/extents`, `/segments` (ver a observação abaixo) |
| | Extensão do logradouro | Pronto | parâmetros `street_length_*` ou coluna `street_meters` |
| | Busca de logradouro | Pronto | `/streets?search=` |
| | Classificação viária | Falta | não está no dicionário |
| Visão geral | Metros avaliados, Ótimo + Bom, Ruim + Péssimo | Pronto | `/indicators` |
| | Distribuição por faixa (extensão) | Pronto | `/bands` |
| | Evolução mensal por faixa e % Ruim + Péssimo | Derivável | `/extents` |
| | Variação por divisão | Pronto | `/division-changes` |
| | Histórico da região | Derivável | `/extents` |
| | Ruas mais críticas (% Ruim + Péssimo) | Pronto | `/streets?top=20` |
| | Segmentos que mudaram de faixa | Pronto | `/band-changes` |
| | Tempo percorrido, detecções, vias recapeadas | Falta | não estão no dicionário |
| Exploração geográfica | Resumo e extensão por faixa | Pronto | `/indicators`, `/bands` |
| | Tabela por logradouro (metros por faixa) | Pronto | `/streets` |
| | Detalhe do segmento | Derivável | `/segments`: faixa, última coleta e extensão |
| | Mapa | Falta | a geometria está no banco (`geometry`, `way`), mas a API não a lê |
| Alertas | Piora brusca | Pronto | `/alerts` |
| | Região em piora contínua | Pronto | `/alerts` |
| | Surto de buracos, buraco em trecho bom, recape, via crítica muito usada | Falta | dependem de detecções, recapeamentos ou tempo |
| Planejamento | Aba inteira | Fora | o protótipo só remete ao layout de Porto Alegre |
| Geral | Perfis Completo e Padrão | Falta | há uma credencial única, sem perfis |

**"Derivável" agora é só somar.** O InteliLens soma e filtra linhas, mas não compara meses. Tudo o que
comparava meses e dependia só da faixa passou a vir calculado da API (ADR 0004).

**Detecções não aparecem na API.** A fonte prevista é o schema `vision` da base de cidades, mas nenhuma rota o
consulta hoje, e não há campo nem alerta reservado para ele. Antes de ele entrar, é preciso definir como
recortar o município (os dados são separados por contrato, não por código IBGE) e o acesso às imagens.

**Esta API é de transição.** No app padrão, cada cidade terá o próprio banco. Como a qualidade do pavimento é
apurada uma vez por mês, a carga mensal calcula e grava uma tabela de resumo, e a API só lê. As rotas podem
continuar iguais: muda só o adapter que lê o banco. As condições para a troca e o que falta definir estão na ADR 0004, em "Caminho futuro".

**As divisões têm outra forma.** O protótipo usa uma hierarquia só (RPA que contém bairros). O banco tem
dois sistemas independentes, administrativo e regional. O `parent_name` de `/divisions` só liga níveis do
mesmo sistema. Para saber quais bairros estão numa regional, use os pares que aparecem em `/extents`.

---

# Parte 2: o que veio da backend-factory

![O que a factory gerou, o que o time escreveu e os três arquivos do template que mudaram](imagens/pavimento-factory.png)

## 5. Como foi conferido

O projeto foi gerado de novo com a factory `v0.8.0` e as respostas gravadas em `.copier-answers.yml`. O
resultado foi comparado, arquivo por arquivo, com o repositório:

- **Com o primeiro commit (`1cb80a1`): idêntico.** As únicas diferenças são o caminho de origem no
  `.copier-answers.yml` e três arquivos produzidos depois da geração (`pnpm-lock.yaml` e
  `docs/openapi.*`).
- **Com a versão atual: só três arquivos do template mudaram**, todos em pontos previstos:
  `src/composition/modules.ts` (registro do módulo), `src/infrastructure/config/environment.ts` e
  `.env.example` (variáveis novas). O resto é conteúdo do time: módulo, testes, spec, ADRs e `dev/`.

Com as rotas novas, `pnpm quality` passou: 216 testes, arquitetura, skills e doutrina. Os 30 testes de
integração com Postgres também passaram. A execução foi em Node 22; o projeto pede Node 24.

## 6. Escolhas feitas na geração

| Recurso | Escolha |
| --- | --- |
| Linguagem | Node com TypeScript |
| Serviço | API HTTP, com deploy em container |
| Persistência | Postgres |
| Autenticação | Basic |
| Incluídos | Docker, OpenTelemetry, Dependabot, SBOM, padrão de commits, smoke de performance e pacote de auditoria de segurança |
| Não escolhidos | worker, job, webhook, WebSocket, Lambda, mensageria, SOAP, vision e observabilidade da stack |

## 7. Recursos em uso

| Recurso da factory | Onde está | Como a API usa |
| --- | --- | --- |
| Módulo com portas e adapters | `src/modules/pavement/` | domínio, casos de uso, rotas e banco separados; os marcadores `intelicity:` da CLI foram mantidos |
| Composition root | `src/composition/` | escolhe o adapter Postgres e monta o módulo uma vez |
| Contrato de rota | `defineRoute` em `src/apps/api/http-route.ts` | as dez rotas declaram autorização, schema, erros e descrição |
| Autorização por rota | `AUTHENTICATED` | sem regra declarada, a rota responde 403 |
| Autenticação Basic | `src/infrastructure/auth/basic/` | credencial única, por variável de ambiente |
| Borda HTTP | `src/apps/api/app.ts` | helmet, CORS fechado por padrão, limite por IP e tamanho do corpo |
| Validação e OpenAPI | Zod, `/docs`, `docs/openapi.json` | o InteliLens importa esse contrato como conector |
| Erros por categoria | `src/core/errors/` | sete erros do módulo estendem `NotFoundError` ou `ValidationError` |
| Conexão Postgres | `PostgresDatabase` | pool, encerramento e verificação de prontidão |
| Relógio injetado | `Clock` | calcula o mês padrão e permite testar datas |
| Configuração validada | `environment.ts` | o processo não sobe com variável obrigatória ausente |
| Logs, correlação e telemetria | `src/infrastructure/observability/` | log JSON com `x-request-id`; a telemetria só envia com um coletor configurado |
| Teste de contrato | `tests/modules/pavement/adapters/outbound/` | a mesma suíte roda no adapter de memória e no Postgres |
| Gates e CI | `tools/`, `.github/workflows/` | `pnpm quality` e os workflows gerados |
| Doutrina, spec, ADRs e skills | `docs/padroes/`, `.specs/`, `docs/adr/`, `.agents/` | quatro ADRs próprias e uma spec do módulo |

**Vieram no template e não são usados pelo módulo:** outbox e eventos (desligados), unidade de trabalho,
idempotência, lock, migrations, cliente HTTP resiliente e o utilitário de paginação. É o esperado para uma
API que só lê.

## 8. Está padronizada?

**Sim na estrutura, com os desvios abaixo.** Nenhum arquivo protegido da factory foi alterado.

| Ponto | Padrão | Nesta API | Situação |
| --- | --- | --- | --- |
| Paginação de `/segments`, `/extents`, `/streets`, `/band-changes` e `/alerts` | listagem que cresce é paginada | resposta única, com teto de linhas | desvio registrado (ADRs 0002, 0003 e 0004): o InteliLens não pagina |
| `/months` e `/divisions` sem página | dispensada quando o tamanho é naturalmente limitado | justificado na descrição da rota | dentro do padrão |
| Banco inacessível | `DependencyUnavailableError`, 503 | 500 `INTERNAL_ERROR` | o adapter não traduz o erro do driver |
| `docs/domain.md` | linguagem e regras do negócio | seções ainda com o texto do template | a preencher; o conteúdo está na spec |
| `docs/runbook.md` e `performance/smoke.js` | adaptados ao serviço | texto do template; o smoke só chama `/health/live` | a completar |
| Versão da factory | atualizar com `intelicity backend update` | `v0.8.0`, com a `v0.12.0` já publicada | a atualizar |

O histórico do Git não mostra quais comandos da CLI foram usados para criar o módulo. A estrutura, os nomes
e os marcadores são os mesmos que `backend add module`, `http-route`, `port` e `adapter` geram.

---

# Pendências

Em ordem de importância.

1. **Confirmar a escala de `cor` com quem mantém a base.** O dicionário diz 1 = pior e 5 = melhor; a API usa
   o contrário e a spec afirma que isso foi conferido em `cor_texto`. Se a API estiver errada, todo o painel
   sai invertido. Se estiver certa, o dicionário precisa de correção. Para conferir:

   ```sql
   SELECT cor, cor_texto, COUNT(*)
   FROM qualidade_pav.fato_rugosidade
   WHERE ibge_code = '4106902'
   GROUP BY cor, cor_texto
   ORDER BY cor;
   ```

2. **O processo cai quando o banco corta uma conexão ociosa.** Foi reproduzido localmente: ao derrubar o
   Postgres, a API encerrou em vez de responder erro. O `Pool` do `pg` em
   `src/infrastructure/persistence/postgres/connection.ts` não tem tratador do evento `error`. O arquivo é
   igual na `main` da factory, então a correção deve ser feita lá.
3. **O repositório não tem `main`.** A branch padrão é `feat/pavement-fase-1`, mas `deploy-container.yml` e o
   `push` do `quality.yml` só disparam na `main`. Hoje o deploy não roda sozinho, e a qualidade só roda em PR.
4. **Confirmar que `data_filtro` é sempre dia 1º.** Se houver outra data, o mês aparece em `/months`, mas as
   outras rotas voltam vazias ou zeradas.
5. **Medir as rotas de linhas na base real** e decidir sobre cache. As ADRs já pedem essa medição.
6. **Definir a origem do que falta no painel**: tempo percorrido, recapeamentos e classificação viária não têm
   fonte conhecida. Detecções têm uma fonte prevista (`vision`), fora da API por enquanto.
7. **Mapa:** a geometria está no banco. Falta confirmar o SRID e o formato que o InteliLens consome.
