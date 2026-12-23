# Spec: pavement

Fonte dos requisitos: *Documento de Requisitos — Painel de Qualidade Superficial do Pavimento* v2.8
(RN, RF e RNF citados abaixo) e *Dicionário de dados — Qualidade do pavimento* (Sasaki, 11/12/2026).

## Comportamento

O módulo responde as perguntas do Painel de Pavimento V2 do InteliLens sobre a qualidade
superficial do pavimento de **uma cidade**, identificada pelo código IBGE configurado no serviço
(`PAVEMENT_IBGE_CODE`, padrão Curitiba, `4106902`). A base de origem é
de outro time e é acessada em modo somente leitura (ADR 0001). Uma carga traz os dados dela para um
resumo na base própria do serviço, e as rotas leem só esse resumo (ADR 0005).

A unidade de análise é o **segmento de 100 m** (`osm_id` + `segment_id`). Cada segmento tem uma
**faixa de qualidade** por **mês de referência**. A base de origem já repete a última medição nos
meses sem coleta (RN-05): `data_filtro` é o mês de referência e `data_iri` é a data da medição.

A **extensão** de um segmento é a soma dos seus trechos de 10 m. Cada trecho pertence a uma divisão
administrativa e a uma divisão regional; um segmento que cruza uma fronteira divide a extensão
entre as divisões, proporcionalmente, e nenhuma extensão é contada duas vezes (RN-09).

### Atualização do resumo mensal (ADRs 0005 e 0006)

Acontece quando o usuário pede (`POST /v1/pavement/refresh`), e nunca sozinha. A resposta sai no fim e diz
quais meses entraram:

- carrega só os meses novos ou alterados na origem; na primeira execução, todos;
- cada mês entra inteiro ou não entra: a soma gravada tem que bater com a da origem;
- mês que a origem anuncia mas vem sem nenhum trecho não apaga o que já estava gravado, e gera um aviso;
- só uma roda por vez: o segundo pedido recebe 409 `REFRESH_IN_PROGRESS`;
- com a origem fora do ar, a resposta é 503 e os dados já gravados continuam valendo.

Para a primeira carga e para forçar uma recarga há o comando `pavement.refresh-summary`: `--month=AAAA-MM`
recarrega um mês e `--all`, todos, mesmo sem mudança.

### Faixas de qualidade (RN-01, RN-03)

| Faixa | Chave na API | `cor` na origem |
| --- | --- | --- |
| Ótimo | `excellent` | 5 |
| Bom | `good` | 4 |
| Regular | `fair` | 3 |
| Ruim | `poor` | 2 |
| Péssimo | `very_poor` | 1 |

A escala de `cor` é a do dicionário de dados: 1 = pior e 5 = melhor. A tradução para a faixa é feita só no
adapter que lê a origem. Linha com `cor` fora de 1–5 não entra em nenhum
número. Condição positiva = Ótimo + Bom; condição crítica = Ruim + Péssimo.

### Mês de referência (RN-04)

O mês `AAAA-MM` fica disponível no dia 3 do mês seguinte, no fuso de São Paulo. O **mês padrão** é o
mais recente com dados que já esteja consolidado; se nenhum estiver, é o mais recente com dados.

### Contrato com o InteliLens

O InteliLens não conhece esta API: ele importa o OpenAPI (`/docs/json`) como conector e liga widgets
e filtros às rotas pelo spec (`docs/v2/PLANO-V2.md` §4.4 do InteliLens). Por isso:

- toda rota devolve **linhas** em `data` (o InteliLens só agrupa e soma no navegador; percentual e
  variação já vêm calculados por linha);
- filtros de divisão vão pelo **nome**, que é o valor que o filtro de seleção mostra e devolve;
- as opções de cada filtro vêm de uma rota em linhas (`/months`, `/divisions`);
- categorias são `enum` (`band`, `label`, `indicator`, `unit`, `assessment`) e todo campo e
  parâmetro tem `description`, que vira rótulo e ajuda no InteliLens;
- o spec traz `servers` (`OPENAPI_SERVER_URL`), de onde o InteliLens tira a URL base.

### Filtros (RF-COM-02, 03, 05, 06)

Todos os números respeitam os mesmos filtros:

- `month`: mês de referência (`AAAA-MM`); ausente, o mês padrão;
- `administrative_division` e `regional_division`: o nome de uma divisão, de qualquer nível, sem
  diferenciar caixa e acento; inclui as divisões dentro dela. Nome que a cidade não tem é recusado
  (422 `UNKNOWN_DIVISION`), em vez de virar "todas" ou "nenhuma";
- `street`: nome exato do logradouro;
- `street_length_min` e `street_length_max`: extensão do logradouro (RN-10), em metros, que é a
  soma dos segmentos com o mesmo nome na cidade, no mês de referência.

### Entradas da fase 1

1. **Meses** (`/v1/pavement/months`): uma linha por mês com dados, do mais recente ao mais antigo,
   com o mês padrão marcado (RN-04). São as opções do filtro `month`.
2. **Divisões** (`/v1/pavement/divisions`): uma linha por divisão de um sistema (`administrative` ou
   `regional`) usada pelos segmentos da cidade, com as ancestrais e o nome da divisão acima, para a
   cascata. Não é paginada: é limitada pela geografia da cidade (centenas de linhas, não milhões).
3. **Faixas** (`/v1/pavement/bands`): uma linha por faixa, com metros, % da extensão avaliada e
   variação em p.p. contra o mês anterior (RF-VG-05, RN-06, RN-07).
4. **Indicadores** (`/v1/pavement/indicators`): uma linha por cartão de resumo (metros avaliados,
   Ótimo + Bom, Regular, Ruim + Péssimo), com valor, variação e se ela é melhora ou piora
   (RF-VG-02 a 04). A variação que aparece como 0,0 é `unchanged`, nunca melhora nem piora.

5. **Segmentos** (`/v1/pavement/segments`): uma linha por parte de segmento de 100 m em cada par
   de divisões, no mês, com faixa, extensão, logradouro, extensão do logradouro, divisões e se a
   faixa é dado repetido (RN-05), mais o agrupamento da faixa (`quality_group`, RN-03). A extensão
   sai em `extension_meters`: o cartão do InteliLens só soma colunas com nome de quantidade. É a base do painel: o InteliLens liga os filtros às colunas e soma
   no navegador. O mês inteiro sai numa resposta só, até `PAVEMENT_SEGMENTS_MAX_ROWS` linhas; acima
   disso, 422 `TOO_MANY_SEGMENTS`, nunca linhas cortadas (ADR 0002). A soma de `meters` é a
   extensão avaliada do recorte, a mesma de `/indicators`.

6. **Extensões** (`/v1/pavement/extents`): uma linha por mês, par de divisões e faixa, com a
   extensão, o agrupamento (RN-03) e a cor. É a base da Visão geral: cartões, distribuição,
   evolução mês a mês (RF-VG-07 e 08) e recorte por região saem da mesma resposta. Sem `month`,
   todos os meses até o mês padrão (RN-04, ADR 0003): o mês em apuração só sai se for pedido. A soma de um mês é a extensão avaliada de `/indicators`.

### Entradas da fase 2: comparação entre meses (ADR 0004)

O InteliLens não compara meses. Estas rotas entregam a conta pronta, com os mesmos filtros:

7. **Logradouros** (`/v1/pavement/streets`): uma linha por logradouro, com metros em cada faixa, % em
   Ruim + Péssimo e posição entre os mais críticos (RF-EG-05, RF-VG-06). Em empate, a via mais extensa
   vem antes. A posição é a do recorte inteiro: `search` (parte do nome, sem caixa nem acento,
   RF-COM-06) e `top` só escolhem quais linhas saem. Segmento sem nome conta na extensão, vem por último
   e não tem posição. O total da linha é a soma das cinco faixas já arredondadas.
8. **Variação por divisão** (`/v1/pavement/division-changes`): uma linha por divisão do nível pedido, com
   o % em Ruim + Péssimo nos dois meses e a variação em p.p., da maior melhora à maior piora (RF-VG-09).
   Sem `level`, o nível mais alto com mais de uma divisão. Trecho sem divisão nesse nível não entra.
9. **Mudanças de faixa** (`/v1/pavement/band-changes`): uma linha por logradouro e transição de dois
   níveis ou mais (RN-17, RF-VG-15): Bom para Ruim conta, Bom para Regular não. O topo traz o total que
   piorou e o que melhorou, em metros e em % da extensão com faixa nos dois meses.
10. **Alertas** (`/v1/pavement/alerts`): os dois tipos da RN-23 que dependem só da faixa.
    - Piora brusca: um alerta por logradouro com qualquer extensão que caiu duas faixas ou mais.
    - Região em piora contínua: % em Ruim + Péssimo subindo por 3 meses seguidos, o que exige 4 meses
      seguidos com dados e pelo menos 1 km avaliado em cada um. A alta é medida com 1 casa, como o
      painel mostra.

### O que não tem rota

Tempo percorrido, recapeamentos e classificação viária não têm fonte conhecida para Curitiba (RN-11).

As detecções têm uma fonte prevista, o schema `vision` da base de cidades. Ele **não faz parte da API
agora**: nenhuma rota o consulta, e não há campo nem alerta reservado para ele. Entrar exige definir
antes como recortar o município (os dados são recortados por contrato) e o acesso às imagens.

## Exemplos de aceitação

| Dado que | Quando | Então |
| --- | --- | --- |
| hoje é 2 de dezembro de 2026 e há dados até 2026-11 | peço os meses | o mês padrão é 2026-10 |
| hoje é 3 de dezembro de 2026 e há dados até 2026-11 | peço os meses | o mês padrão é 2026-11 |
| um segmento Bom de 100 m e um Péssimo de 100 m em 2026-11 | peço o resumo de 2026-11 | avaliados = 200 m; Bom = 50,0%; crítica = 50,0% |
| crítica foi de 30,0% em 2026-10 para 28,0% em 2026-11 | peço os indicadores de 2026-11 | crítica: −2,0 p.p., `improved` |
| não há dados em 2026-10 | peço o resumo de 2026-11 | as variações vêm nulas, nunca zero |
| um segmento com 6 trechos no bairro A e 4 no bairro B | filtro o bairro A | conta só 60 m desse segmento |
| filtro `administrative_division=Cidade` | peço o resumo | entram os segmentos de todos os bairros dela |
| filtro um nome que a cidade não tem | peço o resumo | erro 422 `UNKNOWN_DIVISION` |
| peço um mês sem dados | peço o resumo | erro 404 `REFERENCE_MONTH_NOT_AVAILABLE` |
| a rua X tem 60% e a rua Y tem 80% em Ruim + Péssimo | peço os logradouros | Y é a posição 1 e X, a 2 |
| duas ruas com o mesmo %, uma de 500 m e outra de 100 m | peço os logradouros | a de 500 m vem antes |
| existe "Av. Mal. Floriano Peixoto" | peço os logradouros com `search=floriano` | ela aparece, com a posição do recorte inteiro |
| 200 m foram de Bom para Ruim e 100 m, de Bom para Regular | peço as mudanças de faixa | só os 200 m contam como piora |
| um segmento não tinha faixa no mês anterior | peço as mudanças de faixa | ele não entra na base nem nas mudanças |
| não há dados no mês anterior | peço as mudanças de faixa | `previous_month`, totais e percentuais nulos, lista vazia |
| uma divisão foi de 10,0% a 11,0%, 12,0% e 13,0% em 4 meses seguidos, com 1 km em cada | peço os alertas | há um alerta de piora contínua, de 3,0 p.p. |
| a mesma divisão, com 12,0% repetido no último mês | peço os alertas | não há alerta de piora contínua |
| 2026-10 foi corrigido na origem depois da carga | peço a atualização | só 2026-10 é recarregado |
| nada mudou na origem | peço a atualização | nenhum mês é gravado |
| a soma gravada de um mês não bate com a origem | peço a atualização | a carga do mês é desfeita e a resposta é 409 `MONTH_LOAD_MISMATCH` |
| a origem está fora do ar | peço a atualização | erro 503, e as outras rotas seguem com a última carga |
| já existe uma atualização em andamento | peço outra | erro 409 `REFRESH_IN_PROGRESS` |
| um segmento com `cor` 1 na origem | peço os segmentos | ele sai como Péssimo |
| a soma das cinco faixas | qualquer filtro | é igual à extensão avaliada (RF-COM-01) |

## Invariantes

- Os cinco percentuais de faixa somam 100% da extensão avaliada (antes do arredondamento).
- Percentual é sempre sobre a extensão avaliada do recorte, nunca da malha da cidade (RN-06).
- Variação de metros é em %; variação de percentual é em p.p. (RN-07). Sem mês anterior com dados, ou
  com extensão anterior zero, a variação é nula.
- O valor de IRI nunca sai da API (RN-01).
- Nada escreve na base de origem: nem as rotas, nem a carga.

## Fora de escopo

- Mapa: a geometria está na origem, mas falta confirmar o SRID e o formato que o InteliLens consome.
- Tempo percorrido, uso da via, recapeamentos e detecções, e os quatro alertas que dependem deles.
- Ajuste dos limites de alerta pelo usuário: valem os padrões da RN-23.
- Perfis de visualização (RNF-08): com Basic Auth o único cliente é o InteliLens; enquanto não houver
  dado restrito, a API não diferencia perfis.
