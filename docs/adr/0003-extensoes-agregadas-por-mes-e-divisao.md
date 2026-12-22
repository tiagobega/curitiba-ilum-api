# ADR 0003: servir a Visão geral com extensões agregadas por mês, divisão e faixa

- Status: accepted
- Data: 2026-12-22
- Decisores: Tiago Bega

## Contexto

O InteliLens (branch `dev`) monta o painel somando e filtrando linhas no navegador, faz uma chamada
por consulta e não pagina (ADR 0002). A Visão geral do painel V2 precisa, numa mesma tela, do mês
escolhido e da evolução mês a mês (RF-VG-07 e 08), recortados por bairro e regional.

`/v1/pavement/segments` resolve um mês, mas o histórico em segmentos multiplica o volume pelo número
de meses: na Curitiba real, dezenas de milhares de segmentos por mês vezes anos de histórico passam
de um milhão de linhas. Na base sintética, os 23 meses em segmentos seriam cerca de 12 mil linhas;
agregados por mês, par de divisões e faixa são 1.160.

## Opções consideradas

**Segmentos de todos os meses.** Uma rota, nenhuma regra nova, mas o volume cresce com o histórico e
estoura o teto. Descartada.

**Uma rota agregada por elemento da tela (histórico, distribuição, cartões).** Cada uma pequena, mas
o filtro do InteliLens se liga a colunas, e cada rota teria que repetir as colunas de divisão para
o filtro valer em todas. Vira várias rotas com o mesmo conteúdo.

**Um "cubo": extensão por mês × divisão administrativa × divisão regional × faixa.** Uma resposta
serve cartões, distribuição, evolução e recorte por região; os filtros de bairro, regional, mês e
faixa valem em todos os elementos, como o RF-COM-01 pede. O volume cresce com meses × divisões, não
com segmentos. Escolhida.

## Decisão

`GET /v1/pavement/extents` devolve uma linha por mês, par de divisões e faixa, com a extensão em
`extension_meters`, o agrupamento (`quality_group`) e a cor. Sem `month`, todos os meses. Mesmos
filtros das outras rotas, mesmo teto de linhas (`PAVEMENT_SEGMENTS_MAX_ROWS`), 422 `TOO_MANY_ROWS`
acima dele.

O filtro por logradouro e por extensão do logradouro continua aceito como parâmetro, mas o cubo não
tem coluna de logradouro: esse recorte, no painel, é da tabela por logradouro (aba 2), que terá
rota própria.

## Consequências

- O InteliLens ainda não calcula variação entre meses: a variação em p.p. por região (RF-VG-09) e
  nos cartões precisa de uma rota própria (`/changes`), ou de o InteliLens passar a calcular.
- A consulta agrega o histórico inteiro a cada chamada. Na base real ela precisa de medição (fase 5)
  e, provavelmente, de cache em memória: os dados mudam uma vez por mês (ADR 0001).
- `/v1/pavement/segments` continua para o mapa e o detalhe do segmento (aba 2).
