# Spec: pavement

Fonte dos requisitos: *Documento de Requisitos — Painel de Qualidade Superficial do Pavimento* v2.8
(RN, RF e RNF citados abaixo) e *Dicionário de dados — Qualidade do pavimento* (Sasaki, 11/12/2026).

## Comportamento

O módulo responde as perguntas do Painel de Pavimento V2 do InteliLens sobre a qualidade
superficial do pavimento de **uma cidade**, identificada pelo código IBGE configurado no serviço
(`PAVEMENT_IBGE_CODE`, padrão Curitiba, `4106902`). Ele só lê: a base de origem é de outro time e é
acessada em modo somente leitura (ADR 0001).

A unidade de análise é o **segmento de 100 m** (`osm_id` + `segment_id`). Cada segmento tem uma
**faixa de qualidade** por **mês de referência**. A base de origem já repete a última medição nos
meses sem coleta (RN-05): `data_filtro` é o mês de referência e `data_iri` é a data da medição.

A **extensão** de um segmento é a soma dos seus trechos de 10 m. Cada trecho pertence a uma divisão
administrativa e a uma divisão regional; um segmento que cruza uma fronteira divide a extensão
entre as divisões, proporcionalmente, e nenhuma extensão é contada duas vezes (RN-09).

### Faixas de qualidade (RN-01, RN-03)

| Faixa | Chave na API | `cor` na origem |
| --- | --- | --- |
| Ótimo | `excellent` | 1 |
| Bom | `good` | 2 |
| Regular | `fair` | 3 |
| Ruim | `poor` | 4 |
| Péssimo | `very_poor` | 5 |

A escala de `cor` foi conferida nos dados (`cor_texto`); o dicionário diz o contrário (1 = pior), e a
compatibilização é feita só no adapter do Postgres. Linha com `cor` fora de 1–5 não entra em nenhum
número. Condição positiva = Ótimo + Bom; condição crítica = Ruim + Péssimo.

### Mês de referência (RN-04)

O mês `AAAA-MM` fica disponível no dia 3 do mês seguinte, no fuso de São Paulo. O **mês padrão** é o
mais recente com dados que já esteja consolidado; se nenhum estiver, é o mais recente com dados.

### Filtros (RF-COM-02, 03, 05, 06)

Todos os números respeitam os mesmos filtros:

- `month`: mês de referência; ausente, o mês padrão;
- `administrative_division_id` e `regional_division_id`: uma ou mais divisões; cada uma inclui as
  suas descendentes na hierarquia;
- `street`: nome exato do logradouro;
- `street_length_min` e `street_length_max`: extensão do logradouro (RN-10), em metros, que é a
  soma dos segmentos com o mesmo nome na cidade, no mês de referência.

### Entradas da fase 1

1. **Descrição do painel** (`/v1/pavement/meta`): meses com dados, mês padrão, faixas, os dois
   sistemas de divisão com seus níveis e quais bases existem para esta cidade. Tempo percorrido,
   detecções, recapeamentos e classificação viária não existem na base de Curitiba e vêm como
   indisponíveis, para o painel não mostrar esses elementos (RN-11).
2. **Divisões** (`/v1/pavement/divisions`): as divisões de um sistema (`administrative` ou
   `regional`) usadas pelos segmentos da cidade, com as ancestrais, para montar o filtro em cascata.
   A lista não é paginada: é limitada pela geografia da cidade (centenas de linhas, não milhões).
3. **Resumo** (`/v1/pavement/summary`): extensão avaliada, extensão e % de cada faixa e dos três
   grupos (positiva, regular, crítica), com a variação em relação ao mês imediatamente anterior
   (RF-VG-02 a 05, RN-06, RN-07).

## Exemplos de aceitação

| Dado que | Quando | Então |
| --- | --- | --- |
| hoje é 2 de dezembro de 2026 e há dados até 2026-11 | peço a descrição | o mês padrão é 2026-10 |
| hoje é 3 de dezembro de 2026 e há dados até 2026-11 | peço a descrição | o mês padrão é 2026-11 |
| um segmento Bom de 100 m e um Péssimo de 100 m em 2026-11 | peço o resumo de 2026-11 | avaliados = 200 m; Bom = 50,0%; crítica = 50,0% |
| crítica foi de 30,0% em 2026-10 para 28,0% em 2026-11 | peço o resumo de 2026-11 | variação da crítica = −2,0 p.p. |
| não há dados em 2026-10 | peço o resumo de 2026-11 | as variações vêm nulas, nunca zero |
| um segmento com 6 trechos no bairro A e 4 no bairro B | filtro o bairro A | conta só 60 m desse segmento |
| filtro uma regional | peço o resumo | entram os segmentos de todos os bairros dessa regional |
| peço um mês sem dados | peço o resumo | erro 404 `REFERENCE_MONTH_NOT_AVAILABLE` |
| a soma das cinco faixas | qualquer filtro | é igual à extensão avaliada (RF-COM-01) |

## Invariantes

- Os cinco percentuais de faixa somam 100% da extensão avaliada (antes do arredondamento).
- Percentual é sempre sobre a extensão avaliada do recorte, nunca da malha da cidade (RN-06).
- Variação de metros é em %; variação de percentual é em p.p. (RN-07). Sem mês anterior com dados, ou
  com extensão anterior zero, a variação é nula.
- O valor de IRI nunca sai da API (RN-01).
- Nenhuma rota escreve na base de origem.

## Fora de escopo

- Fase 2 em diante: histórico, variação por região, tabela por logradouro, ranking, mudanças de
  faixa, mapa, detalhe do segmento e alertas.
- Tempo percorrido, uso da via, detecções e recapeamentos: não há fonte para Curitiba.
- Perfis de visualização (RNF-08): com Basic Auth o único cliente é o InteliLens; enquanto não houver
  dado restrito, a API não diferencia perfis.
- Busca de logradouro sem acento (RF-COM-06): vem com a rota de busca, na fase 2.
