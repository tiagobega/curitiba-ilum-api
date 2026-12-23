# API de pavimento: o que lê, como consulta, como entrega

Este documento tem duas partes:

1. o caminho do dado, do banco até o Painel de Pavimento V2;
2. o que a API usa da backend-factory, e onde ela sai do padrão.

| Referência | Valor |
| --- | --- |
| API | `curitiba-ilum-api`, branch `feat/pavement-resumo-mensal`, criada a partir de `feat/pavement-fase-1` (`d58219a`) |
| Factory | tag `v0.8.0` (a `main` da factory já passou da `v0.12.0`) |
| Banco | *Dicionário de dados: Qualidade do pavimento (Power BI)*, 11/12/2026 |
| Objetivo | protótipo `Painel_Pavimento_V2.html` (dados simulados) |
| Imagens | [arquivo editável no Figma](https://www.figma.com/design/krpuhr4N8LtjSApnbKd3J3) |

Os exemplos de resposta saíram da API rodando com a base sintética (`dev/seed-pavement.sql`): os
números são inventados. A base real não foi acessada para escrever este documento.

## Resumo

- Quando o usuário pede, a API lê quatro tabelas da **base de origem**, sem escrever nela, e grava um resumo na
  **base própria**.
- As dez rotas `GET` leem só esse resumo. Todas respondem em JSON e usam Basic Auth.
- Ela atende a parte de **extensão e faixa de qualidade** do painel, inclusive o que compara meses:
  ranking de ruas, variação por divisão, mudanças de faixa e dois dos seis alertas. Tempo percorrido, detecções,
  recapeamentos, classificação viária e mapa não são entregues.
- O projeto foi gerado pela factory e segue a estrutura dela. O desvio principal é não paginar
  as rotas de linhas, registrado em ADR.
- Antes de produção, é preciso criar a `main`, sem a qual os workflows não disparam. Está em
  [Pendências](#pendências).

---

# Parte 1: do banco ao painel

![Fluxo do dado: quatro tabelas do banco, consulta, regras e entrega na API, dez rotas e o painel no InteliLens](imagens/pavimento-fluxo.png)

## 1. O que ela lê do banco

Só a atualização lê estas tabelas, que ficam na base de origem:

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
| `cor` | a escala do dicionário: `1` = Péssimo, `2` = Ruim, `3` = Regular, `4` = Bom, `5` = Ótimo. Fora de 1 a 5, a linha é ignorada |
| `data_filtro` | o mês de referência. As consultas comparam com o **dia 1º** do mês |
| `data_iri` | a data da medição. Se for anterior ao mês, a linha sai com `repeated: true` |
| `length` | somado por segmento, dá a extensão. A coluna `extensao` do fato não é usada |

## 2. Como ela consulta

A API tem uma cidade por instalação, definida em `PAVEMENT_IBGE_CODE` (padrão `4106902`, Curitiba).
Toda consulta às tabelas de fato e de segmentos filtra por esse código. As consultas são parametrizadas:
nenhum valor da requisição é concatenado no SQL. São duas etapas, com uma base para cada uma.

### A atualização: da origem para a base própria

`POST /v1/pavement/refresh` atualiza quando o usuário pede, e só grava se houver novidade (ADRs 0005 e 0006):

1. calcula uma impressão digital de cada mês na origem e compara com a da última carga;
2. lê os meses novos ou alterados, soma os trechos de 10 m e traduz `cor` em faixa;
3. grava o mês inteiro numa transação e confere se a soma de metros bate com a da origem. Se não bater, desfaz.

| Tabela da base própria | Uma linha por | Guarda |
| --- | --- | --- |
| `pavement_piece` | mês, segmento e par de divisões | faixa, metros, logradouro, extensão do logradouro e data da medição |
| `pavement_division` | divisão usada pela cidade | nome, nível e divisão acima |
| `pavement_month` | mês carregado | impressão digital da origem, metros avaliados e data da carga |

### A leitura: da base própria para as rotas

| Consulta | O que faz | Usada por |
| --- | --- | --- |
| `listReferenceMonths` | meses carregados | todas as rotas, menos `/divisions` |
| `listDivisionsInUse` | divisões da cidade, com as ancestrais | `/divisions` e qualquer rota com filtro de divisão |
| `measureBandExtents` | metros por faixa num mês | `/bands` e `/indicators`, uma vez para o mês e outra para o anterior |
| `listSegmentPieces` | uma linha por segmento e par de divisões, num mês | `/segments` |
| `listDivisionExtents` | metros por mês, par de divisões e faixa | `/extents` |
| `measureStreetTransitions` | metros por logradouro, faixa do mês e faixa do mês anterior | `/streets`, `/band-changes` e `/alerts` |
| `measureDivisionMonths` | metros por mês, divisão de um sistema e faixa | `/division-changes` e `/alerts` |

### A junção da atualização, comparada com o SQL do dicionário

| Ponto | Dicionário | API | Motivo |
| --- | --- | --- | --- |
| Fato com segmentos | `osm_id \|\| '-' \|\| segment_id` | `osm_id = osm_id AND segment_id = segment_id` | a expressão concatenada impede o uso de índice (ADR 0001) |
| Segmentos com dimensões | `JOIN` | divisões gravadas à parte, ligadas por `LEFT JOIN` na leitura | um trecho sem divisão continua na soma, com a divisão nula |
| Repetição de 10 em 10 m | uma linha por trecho | trechos somados | devolve o segmento, não dez linhas iguais |

**Por que somar os trechos.** A nota vale para 100 m, mas a divisão é de cada trecho de 10 m. Um segmento
com 60 m num bairro e 40 m em outro vira duas linhas, de 60 e 40. Assim, nada é contado duas vezes.

![Um segmento de 100 m com seis trechos no bairro A e quatro no bairro B vira duas linhas, de 60 m e 40 m](imagens/pavimento-trechos.png)

**Desempenho.** Medido numa base **sintética** de 60 mil segmentos por mês e 23 meses. "Antes" é a leitura
direta da origem a cada chamada:

| Medida | Antes | Com o resumo |
| --- | --- | --- |
| `/indicators`, `/bands` e `/division-changes` | 310 a 560 ms | 17 a 24 ms |
| `/streets`, `/band-changes` e `/alerts` | 490 a 850 ms | 105 a 345 ms |
| `/segments` (60 mil linhas) | 1,0 s | 0,5 s |
| `/extents` (23 meses) | 1,7 s | 0,1 a 0,9 s |

A primeira carga dos 23 meses levou 23 s; a execução sem novidade, menos de 2 s. A base real ainda precisa de
medição.

### A origem é somente leitura

A atualização só faz `SELECT` na origem. A proteção contra um erro de código tem duas camadas: um usuário só com
`SELECT`, que quem configura o ambiente precisa garantir, e o `default_transaction_read_only=on` da
`SOURCE_DATABASE_URL`, sem o qual o serviço não sobe. `pnpm db:migrate` roda só na base própria.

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

E uma rota de ação:

| Rota | O que faz | Resposta |
| --- | --- | --- |
| `POST /refresh` | traz da origem os meses novos ou corrigidos e responde ao terminar | `loaded_months`, `empty_months` e `unchanged_months` |

Como usar a atualização:

- **Quando:** só ela traz dado novo. Depois de um 200 com meses em `loaded_months`, o painel precisa recarregar as
  outras rotas.
- **Corpo:** nenhum. Não envie `content-type: application/json` com o corpo vazio, porque a API responde 400.
- **Repetir:** pode ser repetida. Sem novidade na origem, nada é gravado.
- **Pedido simultâneo:** só uma atualização roda por vez. O segundo pedido recebe 409.
- **Origem fora do ar:** a resposta é 503, e as outras rotas seguem com os últimos dados.
- **Tempo:** depende de quantos meses mudaram. Se a conexão cair antes da resposta, a atualização continua no
  servidor. A primeira carga, com todo o histórico, deve ser feita pelo comando do `docs/runbook.md`.

Fora do `/v1` há `/health/live`, `/health/ready` (consulta o banco) e `/docs`. O contrato completo, campo a
campo, está em `docs/openapi.json`.

### Filtros

Valem em todas as rotas de leitura, menos `/months` e `/divisions`.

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

`POST /v1/pavement/refresh`, depois de a origem corrigir outubro:

```json
{ "loaded_months": ["2026-10"], "empty_months": [], "unchanged_months": 22 }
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
| 400 | `BAD_REQUEST` | `content-type` JSON com o corpo vazio, em `/refresh` |
| 401 | `UNAUTHORIZED` | sem credencial, ou credencial errada |
| 404 | `REFERENCE_MONTH_NOT_AVAILABLE`, `NO_PAVEMENT_DATA` | mês sem dados, ou cidade sem nenhum dado |
| 409 | `REFRESH_IN_PROGRESS` | já existe uma atualização em andamento |
| 409 | `MONTH_LOAD_MISMATCH` | a soma gravada de um mês não bateu com a da origem. O mês foi desfeito; peça de novo |
| 422 | `UNKNOWN_DIVISION` | divisão que a cidade não tem |
| 422 | `UNKNOWN_DIVISION_LEVEL` | nível que o sistema de divisão não tem |
| 422 | `VALIDATION_ERROR` | extensão mínima maior que a máxima |
| 422 | `TOO_MANY_SEGMENTS`, `TOO_MANY_ROWS` | passou de `PAVEMENT_SEGMENTS_MAX_ROWS` (padrão 200.000). A API recusa em vez de cortar linhas |
| 429 | `TOO_MANY_REQUESTS` | mais de 100 requisições por minuto por IP, no padrão |
| 500 | `INTERNAL_ERROR` | erro inesperado, inclusive base própria inacessível |
| 503 | `DEPENDENCY_UNAVAILABLE` | em `/refresh`, a base de origem não respondeu ou não foi configurada |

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

### Quais dados cada widget usa

Os widgets são os da branch `feat/painel-pavimento-v2` do InteliLens, ainda fora da `dev` e da `main` dele. A tabela diz como
configurar cada um. O painel salvo fica no banco do InteliLens e não foi consultado.

**Visão geral**

| Elemento | Widget do InteliLens | Rota | Colunas e configuração |
| --- | --- | --- | --- |
| Metros avaliados | Cartão com variação | `/extents` | soma de `extension_meters`; período: `month` |
| Ótimo + Bom, Ruim + Péssimo | Cartão com variação | `/extents` | percentual do grupo em `quality_group`, pesado por `extension_meters`; período: `month` |
| Distribuição por faixa | Barra 100% | `/extents` | parte `label`, valor `extension_meters`, cor `color`, ordem `rank` |
| Evolução da qualidade | Evolução composta | `/extents` | as mesmas da barra 100%, com período `month`; a linha soma `Ruim` e `Péssimo` |
| Histórico da região | Evolução composta | `/extents` | igual à anterior, com o filtro de divisão aplicado |
| Variação por divisão | Variação vs. período anterior | `/extents` | categoria `regional_division` ou `administrative_division`; parte `label`; período `month`; indicador `Ruim` e `Péssimo` |
| Tempo percorrido, detecções | nenhum | nenhuma | a API não tem o dado |

**Exploração geográfica**

| Elemento | Widget do InteliLens | Rota | Colunas e configuração |
| --- | --- | --- | --- |
| Resumo do recorte | Cartão | `/extents` | iguais aos cartões da Visão geral |
| Extensão por faixa | Barras | `/extents` | categoria `label`, valor `extension_meters`, cor `color` |
| Detalhe por logradouro | Tabela | `/streets` | `street`, `extension_meters`, as cinco `extension_*_meters` de faixa e `extension_critical_meters` |
| Segmento selecionado | Tabela | `/segments` | `street`, `label`, `extension_meters`, `measured_on` e as duas divisões |
| Mapa | Mapa | nenhuma | o widget existe, mas a API não entrega a geometria |

**Alertas**

| Elemento | Widget do InteliLens | Rota | Colunas e configuração |
| --- | --- | --- | --- |
| Alertas | Tabela | `/alerts` | `alert_label`, `street`, `division`, `value`, `unit`, `detail` |
| Ruas mais críticas | Tabela | `/streets?top=20` | `critical_rank`, `street`, `critical_share_pct`, `extension_poor_meters`, `extension_very_poor_meters` |
| Segmentos que mudaram de faixa | Tabela | `/band-changes` | `direction`, `street`, `from_label`, `to_label`, `extension_meters` |

**Filtros**

| Filtro | Nos widgets de `/extents` | Nos widgets das outras rotas |
| --- | --- | --- |
| Período | coluna `month`, começando no mês mais recente | parâmetro `month` |
| Divisões | colunas `regional_division` e `administrative_division` | parâmetros de mesmo nome |
| Logradouro | parâmetro `street` | parâmetro `street`; em `/streets`, também `search` |
| Extensão da via | parâmetros `street_length_min` e `street_length_max` | os mesmos parâmetros |

Quatro cuidados ao configurar:

- **Período em `/extents`:** não ligue o parâmetro `month`. Com ele, a API devolve um mês só, e o painel fica sem o
  mês anterior e sem a evolução. Filtre pela coluna, com o recorte "até o valor escolhido" nos widgets que
  comparam meses.
- **Duas divisões marcadas:** o InteliLens só envia um parâmetro quando há um único valor escolhido. Com dois, não envia
  nada, e `/streets`, `/alerts` e `/band-changes` voltam com a cidade inteira. Use seleção única nesses widgets.
- **Cor da variação:** no cartão, subir é bom por padrão. Em Ruim + Péssimo, marque que é bom quando cai; sem isso, a
  piora aparece em verde.
- **Botão de atualizar:** o conector só aceita `GET` como fonte de dados. O `POST /refresh` precisa de uma ação nova
  no InteliLens.

`/indicators`, `/bands` e `/division-changes` não aparecem nas tabelas porque esses widgets fazem a mesma conta a partir de
`/extents`. As três rotas servem para conferência e para quem consome a API sem o InteliLens.

**Conferência:** as funções de cálculo do InteliLens rodaram sobre respostas da API com a base sintética. Cartões,
barra 100% e variação por regional deram os mesmos números de `/indicators`, `/bands` e `/division-changes`. As telas
não foram montadas.

### Observações

**"Derivável" agora é só somar.** O InteliLens soma e filtra linhas. O que compara meses e depende só da
faixa já vem calculado da API (ADR 0004). A branch `feat/painel-pavimento-v2` também passou a comparar o mês com o
anterior em alguns widgets; ranking, mudança de faixa e alertas continuam só na API.

**Detecções não aparecem na API.** A fonte prevista é o schema `vision` da base de cidades, mas nenhuma rota o
consulta hoje, e não há campo nem alerta reservado para ele. Antes de ele entrar, é preciso definir como
recortar o município (os dados são separados por contrato, não por código IBGE) e o acesso às imagens.

**Esta API já segue o formato do app padrão.** Cada cidade terá o próprio banco, e esta API já grava o resumo mensal
numa base própria (ADR 0005). Se a origem cair, o painel continua com a última carga.

**As divisões têm outra forma.** O protótipo usa uma hierarquia só (RPA que contém bairros). O banco tem
dois sistemas independentes, administrativo e regional. O `parent_name` de `/divisions` só liga níveis do
mesmo sistema. Para saber quais bairros estão numa regional, use os pares que aparecem em `/extents`.

---

# Parte 2: o que veio da backend-factory

![O que a factory gerou, o que o time escreveu e os seis arquivos do template que mudaram](imagens/pavimento-factory.png)

## 5. Como foi conferido

O projeto foi gerado de novo com a factory `v0.8.0` e as respostas gravadas em `.copier-answers.yml`. O
resultado foi comparado, arquivo por arquivo, com o repositório:

- **Com o primeiro commit (`1cb80a1`): idêntico.** As únicas diferenças são o caminho de origem no
  `.copier-answers.yml` e três arquivos produzidos depois da geração (`pnpm-lock.yaml` e
  `docs/openapi.*`).
- **Com a versão atual:** seis arquivos do template mudaram:
  `src/composition/modules.ts` (registro do módulo), `src/composition/container.ts` (a conexão com a origem),
  `src/infrastructure/config/environment.ts`, `src/infrastructure/persistence/postgres/connection.ts` (a queda por
  conexão ociosa), `.env.example` e a migration de exemplo, trocada pela do resumo.
  O serviço de job foi adicionado depois, com `intelicity backend add service job`, na mesma `v0.8.0`. O resto é
  conteúdo do time: módulo, testes, spec, ADRs e `dev/`.

Com as rotas novas, `pnpm quality` passou: 242 testes, arquitetura, skills e doutrina. Os 39 testes de
integração com Postgres também passaram. A execução foi em Node 22; o projeto pede Node 24.

## 6. Escolhas feitas na geração

| Recurso | Escolha |
| --- | --- |
| Linguagem | Node com TypeScript |
| Serviço | API HTTP e, depois, job, com deploy em container |
| Persistência | Postgres |
| Autenticação | Basic |
| Incluídos | Docker, OpenTelemetry, Dependabot, SBOM, padrão de commits, smoke de performance e pacote de auditoria de segurança |
| Não escolhidos | worker, webhook, WebSocket, Lambda, mensageria, SOAP, vision e observabilidade da stack |

## 7. Recursos em uso

| Recurso da factory | Onde está | Como a API usa |
| --- | --- | --- |
| Módulo com portas e adapters | `src/modules/pavement/` | domínio, casos de uso, rotas e banco separados; os marcadores `intelicity:` da CLI foram mantidos |
| Composition root | `src/composition/` | escolhe o adapter Postgres e monta o módulo uma vez |
| Contrato de rota | `defineRoute` em `src/apps/api/http-route.ts` | as onze rotas declaram autorização, schema, erros e descrição |
| Autorização por rota | `AUTHENTICATED` | sem regra declarada, a rota responde 403 |
| Autenticação Basic | `src/infrastructure/auth/basic/` | credencial única, por variável de ambiente |
| Borda HTTP | `src/apps/api/app.ts` | helmet, CORS fechado por padrão, limite por IP e tamanho do corpo |
| Validação e OpenAPI | Zod, `/docs`, `docs/openapi.json` | o InteliLens importa esse contrato como conector |
| Erros por categoria | `src/core/errors/` | nove erros do módulo estendem as categorias do core |
| Conexão Postgres | `PostgresDatabase` | uma para a base própria e outra para a origem, usada só pela atualização |
| Job, lock e unidade de trabalho | `src/apps/job/`, `platform_locks`, `UnitOfWork` | uma atualização por vez, e cada mês é uma transação. O job é o comando da primeira carga |
| Migrations | `migrations/`, `pnpm db:migrate` | criam o resumo na base própria |
| Relógio injetado | `Clock` | calcula o mês padrão e permite testar datas |
| Configuração validada | `environment.ts` | o processo não sobe com variável obrigatória ausente |
| Logs, correlação e telemetria | `src/infrastructure/observability/` | log JSON com `x-request-id`; a telemetria só envia com um coletor configurado |
| Teste de contrato | `tests/modules/pavement/adapters/outbound/` | a mesma suíte roda no adapter de memória e no Postgres |
| Gates e CI | `tools/`, `.github/workflows/` | `pnpm quality` e os workflows gerados |
| Doutrina, spec, ADRs e skills | `docs/padroes/`, `.specs/`, `docs/adr/`, `.agents/` | seis ADRs próprias e uma spec do módulo |

**Vieram no template e não são usados pelo módulo:** outbox e eventos (desligados),
idempotência, cliente HTTP resiliente e o utilitário de paginação.

## 8. Está padronizada?

**Sim na estrutura, com os desvios abaixo.** Nenhum arquivo protegido da factory foi alterado.

| Ponto | Padrão | Nesta API | Situação |
| --- | --- | --- | --- |
| Paginação de `/segments`, `/extents`, `/streets`, `/band-changes` e `/alerts` | listagem que cresce é paginada | resposta única, com teto de linhas | desvio registrado (ADRs 0002, 0003 e 0004): o InteliLens não pagina |
| `/months` e `/divisions` sem página | dispensada quando o tamanho é naturalmente limitado | justificado na descrição da rota | dentro do padrão |
| Banco inacessível | `DependencyUnavailableError`, 503 | 503 para a origem; 500 `INTERNAL_ERROR` para a base própria | falta traduzir o erro nos adapters da base própria |
| `performance/smoke.js` | adaptado ao serviço | o smoke só chama `/health/live` | a completar |
| Versão da factory | atualizar com `intelicity backend update` | `v0.8.0`, com a `v0.12.0` já publicada | a atualizar |

O histórico do Git não mostra quais comandos da CLI foram usados para criar o módulo. A estrutura, os nomes
e os marcadores são os mesmos que `backend add module`, `http-route`, `port` e `adapter` geram.

---

# Pendências

Em ordem de importância.

1. **Levar para a factory a correção da conexão ociosa.** O processo caía quando o banco cortava uma conexão parada.
   Foi corrigido aqui, em `src/infrastructure/persistence/postgres/connection.ts`. Os outros backends têm o
   mesmo problema, e um update do template pode desfazer a correção.
2. **O repositório não tem `main`.** A branch padrão é `feat/pavement-fase-1`, mas `deploy-container.yml` e o
   `push` do `quality.yml` só disparam na `main`. Hoje o deploy não roda sozinho, e a qualidade só roda em PR.
3. **Confirmar que `data_filtro` é sempre dia 1º.** A atualização só carrega as linhas do dia 1º. Um mês com outra data não
   é carregado, não aparece em `/months` e sai em `empty_months` a cada atualização.
4. **Medir a atualização e as rotas de linhas na base real.** Os tempos deste documento são de uma base sintética.
5. **Criar o banco próprio e ligar o botão de atualizar.** As variáveis e a primeira carga estão no
   `docs/runbook.md`. No InteliLens, falta a ação que chama `POST /v1/pavement/refresh`:
   o conector de dados só aceita `GET`.
6. **Definir a origem do que falta no painel**: tempo percorrido, recapeamentos e classificação viária não têm
   fonte conhecida. Detecções têm uma fonte prevista (`vision`), fora da API por enquanto.
7. **Mapa:** a geometria está no banco. Falta confirmar o SRID e o formato que o InteliLens consome.
