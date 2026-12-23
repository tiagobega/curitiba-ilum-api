# Domínio — Curitiba Ilum API

## Missão do bounded context

Lê a qualidade superficial do pavimento de Curitiba e serve os indicadores do painel de pavimento do InteliLens.

## Linguagem ubíqua

| Termo | Significado |
| --- | --- |
| Segmento | parte de 100 m de uma via (`osm_id` + `segment_id`). É a unidade de análise |
| Trecho | parte de 10 m de um segmento. Cada trecho pertence a uma divisão de cada sistema |
| Peça | a parte de um segmento que está num mesmo par de divisões, num mês |
| Faixa | Ótimo, Bom, Regular, Ruim ou Péssimo. Vem de `cor` na origem: 5 = Ótimo, 1 = Péssimo |
| Condição crítica | Ruim + Péssimo |
| Mês de referência | o mês a que o dado se refere, mesmo que a medição seja anterior |
| Mês consolidado | mês que já passou do dia 3 do mês seguinte |
| Divisão administrativa e regional | dois sistemas independentes de áreas da cidade, cada um com seus níveis |
| Extensão avaliada | soma dos metros com faixa no recorte |
| Atualização | trazer da origem para a base própria os meses novos ou corrigidos |

## Agregados e invariantes

As regras completas, com exemplos, estão em [`.specs/pavement.md`](../.specs/pavement.md). As principais:

- a soma das cinco faixas é igual à extensão avaliada;
- um segmento que cruza uma fronteira divide a extensão, e nenhum metro é contado duas vezes;
- sem mês anterior com dados, a variação é nula, nunca zero;
- um mês entra inteiro na base própria ou não entra;
- nada escreve na base de origem.

## Entradas, saídas e integrações

- **Entrada:** a base de qualidade do pavimento, de outro time, somente leitura. Quando o
  usuário pede, os meses novos ou alterados vêm para o resumo na base própria (ADRs 0001, 0005 e 0006).
- **Saída:** dez rotas de leitura e uma de atualização, consumidas pelo InteliLens. Nenhum evento é publicado.

## Baseline corporativo

- Segurança assume dados sensíveis: segredos e PII nunca entram em logs ou no repositório.
- APIs começam com smoke técnico de p95 menor que 300 ms; capacidade real nasce de uma spec de domínio.
- Disponibilidade e métricas são definidas por tipo de unidade em `intelicity.yaml` e no runbook.
