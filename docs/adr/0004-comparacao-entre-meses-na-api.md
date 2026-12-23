# ADR 0004: calcular na API o que compara meses ou ordena logradouros

- Status: accepted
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

**Preparar os resultados no banco, com uma View ou tabela.** É o caminho do app padrão, mas hoje não é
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

## Caminho futuro: View no banco do Ilum

Esta API é de transição. No app padrão, com o Ilum completo e os bancos separados, a expectativa é que o
dado já entre no banco do Ilum e uma View o entregue pronto para leitura.

**Por que é melhor.** Com banco próprio, o time pode criar Views e índices. A preparação do dado fica
perto dele, qualquer consumidor lê o mesmo resultado, e as junções e somas saem da API. Se o
resultado ficar guardado, também deixam de ser refeitas a cada chamada.

**O que muda aqui.** Só o adapter do Postgres, que passa a ler a View. As rotas e o contrato com o
InteliLens podem continuar iguais, porque os casos de uso dependem da porta
`PavementQualityRepository`, e não das tabelas. A suíte de contrato dos adapters confere a troca.

**Quando revisar esta decisão.** Quando as três condições valerem:

1. o banco do Ilum está em uso, separado da base de origem;
2. a carga mensal de pavimento entra nele;
3. a View devolve os mesmos números das rotas atuais, para os mesmos meses e filtros.

**O que ainda precisa ser definido**, numa ADR nova que substitua esta:

- o que a View entrega: só as junções e somas, ou também as regras de comparação e alerta (RN-17, RN-23).
  A regra deve ficar num lugar só;
- View comum ou materializada: a comum refaz a conta a cada leitura; a materializada guarda o resultado e
  precisa ser atualizada a cada carga;
- se o InteliLens continua lendo pela API ou direto da View. Lendo direto, autenticação, validação de
  filtros e contrato precisam de outro responsável;
- nome, colunas e dono da View. Nada disso existe ainda, e esta ADR não presume.
