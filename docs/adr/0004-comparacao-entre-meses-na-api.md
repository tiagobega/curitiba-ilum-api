# ADR 0004: calcular na API o que compara meses ou ordena logradouros

- Status: accepted, com o "Caminho futuro" superseded by ADR 0005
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

**Preparar os resultados no banco, na carga mensal.** É o caminho do app padrão, mas hoje não é
possível: a base de origem é de outro time e somente leitura (ADR 0001), e o banco próprio do Ilum ainda
não está pronto. Adiada; ver "Caminho futuro".

**Calcular a cada chamada.** O banco agrega por logradouro e transição, ou por mês e divisão; o domínio
aplica a regra. Escolhida para a fase de transição.

## Decisão

Esta é uma decisão de transição, válida até o Ilum ter banco próprio.

Quatro rotas de leitura, com os mesmos filtros das outras: `/streets`, `/division-changes`,
`/band-changes` e `/alerts`.

- Não há paginação, porque o InteliLens não pagina (ADR 0002). `/streets`, `/band-changes` e `/alerts`
  usam o teto `PAVEMENT_SEGMENTS_MAX_ROWS` e respondem 422 `TOO_MANY_ROWS` acima dele, nunca linhas
  cortadas. `/division-changes` é limitada pelas divisões da cidade.
- Sem o mês anterior, a variação e os totais são nulos e a lista de mudanças é vazia, nunca zero.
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

## Caminho futuro: resumo calculado na carga mensal

Esta API é de transição. No app padrão, com o Ilum completo, cada cidade terá o próprio banco. A qualidade
do pavimento é apurada uma vez por mês, então não há motivo para refazer a conta a cada leitura.

**Direção.** A carga mensal calcula o mês e grava uma **tabela de resumo** no banco da cidade. A API só lê
essa tabela, filtra e soma. O cálculo pesado, a soma dos trechos de 10 m, acontece uma vez por mês.

**O que a tabela guarda.** Metros por mês, segmento, par de divisões e faixa, com a faixa do mês anterior.
Totais, percentuais e ranking não vão prontos, porque mudam com o filtro escolhido no painel: a API os
soma a partir do resumo. As regras de comparação e alerta (RN-17, RN-23) continuam na API, num código só
para todas as cidades.

**Por que não uma View.**

- View comum: refaz a conta a cada leitura. Só vale se outro sistema ler o banco direto e precisar de um
  formato estável.
- View materializada: guarda o resultado, mas cada atualização recalcula o histórico inteiro. A tabela
  grava só o mês que entrou.

**Cuidados da carga.**

- Rodar a mesma carga duas vezes dá o mesmo resultado.
- O mês só aparece para a API depois de completo, e precisa estar pronto até o dia 3 (RN-04).
- Corrigir um mês exige recalcular também o seguinte, que se compara com ele.

**O que muda aqui.** Só o adapter do Postgres, que passa a ler o resumo. As rotas e o contrato com o
InteliLens podem continuar iguais, porque os casos de uso dependem da porta
`PavementQualityRepository`, e não das tabelas. A suíte de contrato dos adapters confere a troca.

**Quando trocar.** Quando o banco da cidade estiver em uso, a carga mensal entrar nele e o resumo devolver
os mesmos números das rotas atuais, para os mesmos meses e filtros.

**O que ainda precisa ser definido**, numa ADR nova que substitua esta: quem executa a carga, e o nome, as
colunas e o dono da tabela. Nada disso existe ainda, e esta ADR não presume.
