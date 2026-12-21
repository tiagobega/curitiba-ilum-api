# ADR NNNN: título curto no infinitivo ou como afirmação

<!--
COMO USAR ESTE MODELO

1. Copie para `docs/adr/NNNN-titulo-em-kebab-case.md`, com NNNN sequencial.
2. Apague todos estes comentários antes de abrir a PR.
3. Escreva em português, em prosa. ADR não é lista de bullets soltos: quem lê daqui a um ano precisa
   entender a situação, não só o resultado.

QUANDO ESCREVER UMA ADR
Escreva quando a decisão for estrutural e cara de reverter, e quando alguém, no futuro, provavelmente
vai olhar o código e perguntar "por que fizeram assim?".

  ADR       escolher Postgres em vez de Mongo; adotar monolito modular; mudar o vocabulário do
            repositório; trocar o mecanismo de autenticação.
  spec      comportamento de uma funcionalidade, com critérios de aceitação. Vai em `.specs/`.
  comentário  o porquê de uma linha específica. Vai no código, ao lado dela.
  nada      decisão reversível em uma tarde e que ninguém vai questionar.

Na dúvida: se você conseguir desfazer sozinho em uma tarde, não é ADR.

STATUS
  proposed    escrita, ainda em discussão
  accepted    decidida e valendo
  superseded  substituída por outra — aponte qual, e mantenha o arquivo
  deprecated  não vale mais, e nada a substituiu

ADR ACEITA NÃO É REESCRITA. Ela registra o que se decidiu com o que se sabia na data. Se a decisão
mudar, escreva uma nova e marque esta como `superseded by ADR NNNN`. Corrigir o texto de uma ADR aceita
apaga a trilha que justifica ela existir.
-->

- Status: proposed
- Data: AAAA-MM-DD
- Decisores: quem decidiu

## Contexto

<!--
Qual é a situação que força uma decisão? Escreva o suficiente para alguém que não estava na conversa
entender por que isso não podia ficar como estava.

Traga fato, não impressão: número medido, arquivo e linha, mensagem de erro, comportamento observado.
Se você mediu algo e o resultado contrariou a intuição, registre isso — é a parte mais valiosa da ADR.

Deixe explícito o que você NÃO sabia na hora de decidir.
-->

## Opções consideradas

<!--
Pelo menos duas, incluindo a que foi escolhida. Para cada uma, diga por que ela foi descartada — e o
motivo precisa ser concreto, não "não é boa prática".

A opção "não fazer nada" quase sempre merece estar aqui.

Uma ADR com uma opção só não é uma decisão, é um anúncio.
-->

## Decisão

<!--
O que passa a valer, em voz ativa e no presente. Frases que alguém consegue seguir amanhã.

Se a decisão tem exceção, declare a exceção aqui. Exceção documentada é diferente de contradição
esquecida.
-->

## Consequências

<!--
O que muda, incluindo o que fica pior. Uma ADR que só lista benefícios não foi honesta.

Cubra:
- o que precisa ser alterado, com o inventário de arquivos quando ele for conhecido;
- o que passa a ser proibido e o que passa a ser obrigatório;
- qual gate ou teste fiscaliza a decisão daqui em diante (ou o registro de que nenhum fiscaliza);
- o que fica em aberto, e de que fato depende para ser fechado.
-->
