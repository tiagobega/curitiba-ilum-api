# ADR 0001: monolito modular com o domínio dentro do módulo

- Status: accepted
- Data: 2026-09-03
- Decisores: engenharia Intelicity
- Revisada em: 2026-10-02 (factory v0.2.0: `modules/`, Ports and Adapters, serviços e canais)

## Contexto

Um backend precisa decidir duas coisas antes da primeira linha de domínio: como o código se divide, e
onde a regra de negócio mora. Decidir isso tarde custa caro, porque a resposta fica implícita no
primeiro módulo escrito e todos os seguintes a copiam.

A experiência da casa deu dois sinais. O primeiro é que dividir por camada técnica — uma pasta global
de controllers, outra de services — espalha uma única capacidade de negócio por quatro pastas
distantes, e a pergunta "onde mexo para mudar o cálculo de quilometragem?" passa a exigir busca.

O segundo veio dos serviços em produção: api, worker e job precisam da mesma regra. Quando a regra
mora junto do transporte, o segundo serviço não consegue reusá-la e alguém a reescreve — com uma
diferença sutil, que é o pior resultado possível, porque os dois caminhos deveriam concordar e ninguém
percebe que pararam de concordar.

## Opções consideradas

**Divisão por camada técnica** (`controllers/`, `services/`, `repositories/` globais). Familiar e
comum, mas espalha cada capacidade e não cria fronteira nenhuma entre domínios diferentes: tudo pode
importar tudo, e o acoplamento cresce sem ninguém decidir.

**Módulo por caso de uso**, com presenter, controller, usecase e viewmodel por operação. Granularidade
fina e fronteiras nítidas, ao custo de muitas pastas com um arquivo cada e de duplicar estrutura entre
operações da mesma capacidade. Foi tentada e descartada por peso.

**Domínio numa pasta global separada dos módulos** (`src/domain/`). Isola bem a regra, mas cria a
dúvida permanente sobre o que é "domínio compartilhado" e o que é "domínio daquele módulo" — e na
prática tudo vai para a pasta global, que vira um segundo depósito.

**Módulo por capacidade de negócio** (a escolhida). Cada módulo é uma fatia vertical, e o que for
compartilhado sobe para o core por promoção explícita.

## Decisão

O repositório é um **backend**: um contexto delimitado, organizado como monolito modular. O que ele faz
são **módulos**, em `src/modules/<módulo>/`. O que ele roda são **serviços** — api, worker, job,
websocket, lambda — em `src/apps/`, cada um com processo, comando, escala e deploy próprios, e cada
um plugando o canal de entrada correspondente de todos os módulos (`http`, `workers`, `jobs`,
`websocket`).

Dentro do módulo, Ports and Adapters: `domain/` (entidades, value objects, portas, eventos, erros),
`application/` (um caso de uso por arquivo), `adapters/inbound/` (as entradas de cada canal),
`adapters/outbound/` (as implementações das portas), `<módulo>.module.ts` (a montagem) e `index.ts` (a
API pública, o único arquivo que outro módulo importa). O core guarda o vocabulário da empresa, os
contratos técnicos e as categorias de erro; um conceito sobe para `core/domain/` quando um segundo
módulo precisa dele com o mesmo significado.

Toda dependência aponta para dentro: o caso de uso não conhece framework, driver, SDK nem objeto de
requisição. Módulos conversam por identificador, por porta com adapter para a API pública do outro, por
evento ou por um módulo coordenador; nunca pelo interior um do outro. O composition root é o único
lugar que escolhe implementações concretas.

O detalhamento está em `docs/padroes/01-arquitetura.md`, `02-camadas-e-comunicacao.md` e `03-core.md`,
e nas ADRs 0015 a 0021 da factory.

## Consequências

Uma capacidade de negócio inteira cabe numa pasta, e "onde mexo para mudar X" tem resposta sem busca.
A mesma regra é reusada por api, worker e job por importação, sem duplicação e sem chamada de rede.

Em troca, a fronteira entre módulos é combinada, não física: nada no runtime impede um módulo de
importar o interior do outro. Quem torna a fronteira real é o gate de arquitetura no CI — e é por isso
que afrouxá-lo não é atalho, é abandonar o padrão.

A regra de promoção cobra disciplina em revisão. Um conceito no core usado por um módulo só passa no
CI sem reclamar; a pergunta "qual é o segundo módulo que usa isto?" é humana.

Node e Python implementam a mesma arquitetura, com as convenções de cada linguagem. Isso permite uma
doutrina só, e permite trocar de runtime reaprendendo sintaxe em vez de arquitetura.
