# ADR 0002: devolver os segmentos do mês numa resposta só, com teto

- Status: accepted
- Data: 2026-12-22
- Decisores: Tiago Bega

## Contexto

O painel de pavimento é montado no InteliLens (branch `dev`), que consome APIs pelo OpenAPI. Em
22/12/2026 conferimos no editor e no código dele três fatos que decidem o formato desta rota:

- os filtros do painel só se ligam a **colunas da resposta** ("colunas do painel, não parâmetros
  internos da API"); o InteliLens soma e filtra as linhas no navegador;
- o painel de Curitiba que já existe lê um GeoJSON com um segmento por linha (`bairro`, `regional`,
  `qualidade`, `tamanho`, `logradouro`, `periodo`...) e calcula os cartões a partir dele;
- a definição de consulta do InteliLens declara `pagination` (`offset`, `cursor`), mas nenhum código
  a executa: cada consulta é **uma** chamada, e a resposta inteira é o dataset.

A doutrina da factory (`docs/padroes/11-contratos-http.md`) manda paginar toda listagem que pode
crescer, com teto do servidor e cursor opaco. Uma rota paginada de 100 em 100 mostraria ao painel só
as 100 primeiras linhas, sem aviso.

O que não sabemos: o tamanho real de um mês de Curitiba. A estimativa é da ordem de dezenas de
milhares de segmentos de 100 m; nunca medimos na base real.

## Opções consideradas

**Paginar como a doutrina pede.** Correto para quem pagina, mas o InteliLens de hoje não pagina: o
painel mostraria números errados, calculados sobre uma fração da cidade. Descartada enquanto o
InteliLens não executar `pagination`.

**Servir só agregados (`/bands`, `/indicators`) com filtros por parâmetro.** Já existe, mas o editor
do InteliLens não liga um filtro do painel a um parâmetro de rota. Mantida como complemento (a
variação contra o mês anterior, que o InteliLens não calcula), não como base do painel.

**Um mês inteiro numa resposta, com teto.** O recorte natural é o mês de referência, limitado pela
malha da cidade. Um teto (`PAVEMENT_SEGMENTS_MAX_ROWS`, padrão 200.000) impede que um erro de
configuração vire uma resposta sem fim. Escolhida.

## Decisão

`GET /v1/pavement/segments` devolve, sem paginação, uma linha por parte de segmento de 100 m em cada
par de divisões no mês pedido (ou no mês padrão). Os filtros comuns da API (divisão, logradouro,
extensão) continuam aceitos para reduzir o recorte no servidor. Se o recorte passar do teto, a rota
responde 422 `TOO_MANY_SEGMENTS` em vez de cortar as linhas: um painel com parte da cidade e números
errados é pior do que um erro.

## Consequências

- A rota é a exceção à regra de paginação da doutrina, registrada aqui. Nenhum gate fiscaliza a
  paginação de rota; quem revisa, revisa por esta ADR.
- O tamanho da resposta cresce com a cidade. Antes de produção, medir o tamanho e o tempo de um mês
  real de Curitiba (fase 5) e decidir se precisa de compressão, de um teto menor ou de cache.
- Quando o InteliLens passar a executar `pagination: cursor`, esta ADR deve ser substituída por uma
  versão paginada da rota, com o mesmo formato de linha.
- A geometria do segmento ainda não sai na linha: a base sintética de desenvolvimento não tem
  PostGIS. Ela entra com o mapa (fase 3).
