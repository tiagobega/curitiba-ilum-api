# ADR 0004: calcular na API o que compara meses ou ordena logradouros

- Status: proposed
- Data: 2026-12-23
- Decisores: Tiago Bega

## Contexto

O InteliLens soma e filtra linhas no navegador, mas não calcula variação entre meses (ADR 0003). O
documento de requisitos v2.8 pede, só com a faixa de qualidade que esta API já lê:

- variação de Ruim + Péssimo por divisão (RF-VG-09);
- mudanças de duas faixas ou mais, por logradouro e transição (RN-17, RF-VG-15);
- ruas mais críticas e tabela por logradouro (RF-VG-06, RF-EG-05), com busca parcial (RF-COM-06);
- alertas de piora brusca e de região em piora contínua (RN-23, RF-AL-01).

Montar isso no navegador exigiria baixar os segmentos de dois a quatro meses e repetir as regras do
requisito em cada painel.

## Opções consideradas

**O InteliLens passa a comparar meses.** Serviria a outros painéis, mas levaria as regras de pavimento
(RN-17, RN-23) para uma ferramenta genérica. Descartada.

**Gravar os resultados numa tabela.** A resposta seria mais rápida, mas a base de origem é somente
leitura (ADR 0001) e exigiria banco próprio e carga mensal. Descartada enquanto a leitura direta
responder a tempo.

**Calcular a cada chamada.** O banco agrega por logradouro e transição, ou por mês e divisão; o domínio
aplica a regra. Escolhida.

## Decisão

Quatro rotas de leitura, com os mesmos filtros das outras: `/streets`, `/division-changes`,
`/band-changes` e `/alerts`.

- Não há paginação, porque o InteliLens não pagina (ADR 0002). `/streets`, `/band-changes` e `/alerts`
  usam o teto `PAVEMENT_SEGMENTS_MAX_ROWS` e respondem 422 `TOO_MANY_ROWS` acima dele, nunca linhas
  cortadas. `/division-changes` é limitada pelas divisões da cidade.
- Sem o mês anterior, a variação é nula e a lista de mudanças é vazia, nunca zero.
- Os limites dos alertas são os padrões da RN-23, como constantes do domínio.
- `/alerts` traz dois dos seis tipos. Os outros quatro dependem de detecções, recapeamentos ou tempo
  percorrido. O schema `vision` é a fonte prevista das detecções, mas esta decisão não o inclui: a API
  não o consulta e não tem rota, campo nem valor reservado para ele.

## Consequências

- As regras de comparação ficam testadas num lugar só, e o InteliLens só exibe.
- Cada chamada refaz a conta. Numa base sintética de 60 mil segmentos por mês e 23 meses, as quatro
  rotas responderam entre 0,4 e 0,7 s. A base real ainda precisa de medição.
- Mudar um limite de alerta exige nova versão da API. Se a prefeitura precisar ajustá-los, eles viram
  configuração.
