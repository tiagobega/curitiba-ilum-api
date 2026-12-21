# Comece aqui

## Definição

Este é o roteiro do primeiro dia. Ele diz o que ler, em que ordem, e o que fazer entre uma leitura e
outra para que o conteúdo grude.

A doutrina tem cerca de 2300 linhas. **Não leia tudo de uma vez** — o roteiro abaixo separa o que você
precisa hoje do que você vai precisar quando encostar no assunto.

## Problema que resolve

Quem chega num backend novo tem duas perguntas, e nenhuma é sobre sintaxe: *onde eu ponho o código que
vou escrever?* e *o que aqui eu posso mudar?*

Sem um roteiro, a pessoa lê o README, não encontra nenhuma das duas respostas, e descobre o padrão por
tentativa e erro na revisão de PR — que é o lugar mais caro e mais desagradável para aprender.

O mesmo vale para um agente: sem porta de entrada declarada, ele começa pelo arquivo que o pedido
mencionou e nunca encontra a regra que deveria seguir.

## Quando usar

No primeiro dia no repositório. E de novo quando voltar depois de meses — a leitura de meia hora custa
menos que uma PR reprovada.

## Quando NÃO usar

Quando você já sabe o que procura. Vá direto ao `15-indice.md`, que mapeia assunto por documento.

## Exemplo Node

**Primeira hora — entenda o terreno.**

1. `01-arquitetura.md` — as três palavras (backend, serviço, módulo), o monolito modular e o desenho
   de pastas.
2. `02-camadas-e-comunicacao.md` — portas e adapters dentro do módulo, quem importa quem, e como dois
   módulos conversam.
3. `13-fronteiras-de-mudanca.md` — o que você pode mudar sozinho e o que não.

Pare aqui e **abra o código**. Escolha um módulo em `src/modules/` e siga uma entrada até o fim: o
controller em `adapters/inbound/http/`, o caso de uso em `application/`, a porta em `domain/ports/` e
o adapter em `adapters/outbound/`. Depois abra `src/composition/modules.ts` e encontre a linha que
escolhe esse adapter. Você deve conseguir apontar, no repositório, cada caixa do diagrama do documento
02. Se não conseguir, volte ao 02 — é ele que sustenta o resto.

**Segunda hora — antes de escrever.**

4. `04-convencoes.md` — caixa, sufixos, nomeação de porta.
5. `03-core.md` — o vocabulário da empresa, e por que só entra nele o que vários módulos usam.
6. `06-testes.md` — em especial o teste de contrato, que é o que a maioria dos times não tem.

Agora **rode o quality gate** (`pnpm quality`). Provoque uma falha de propósito: importe uma entidade de
um módulo dentro de outro e veja o gate de arquitetura reprovar, dizendo o que fazer no lugar. Entender
o gate falhando ensina mais rápido que ler sobre ele.

**Quando encostar no assunto.** `05-erros`, `07-persistencia`, `08-seguranca`, `09-mensageria`,
`10-observabilidade`, `11-contratos-http`, `12-stack-e-libs`.

**Sua primeira mudança:** escreva a spec em `.specs/` antes do código. Depois gere a peça com a CLI
(`intelicity backend add usecase|http-route|worker|job|port|adapter`), que cria o arquivo no lugar
certo, registra e cria o teste. Depois troque o exemplo gerado pelo comportamento da spec. O caminho
está em `02-camadas-e-comunicacao.md`, e ele é o mesmo para todo mundo.

## Exemplo Python

O roteiro é idêntico — a doutrina descreve os dois runtimes. Muda o comando do gate (`uv run ruff`,
`pyright`, `pytest` e `tools/check_architecture.py`), o caminho (`src/<pacote>/modules/`) e a sintaxe
dos exemplos; a ordem de leitura e o exercício de seguir uma entrada até o adapter são os mesmos.

## Custo e impacto

O roteiro custa cerca de duas horas no primeiro dia, e é tempo que aparece como atraso na primeira
entrega.

Ele se paga na primeira PR: o custo de descobrir o padrão pela reprovação é maior, mais lento e pior de
receber. E se paga de novo no segundo backend, porque a doutrina é a mesma em todos.

## Antipadrão

**Ler as 2300 linhas de uma vez.** Nada gruda, e você perde um dia.

**Começar pelo código sem ler o 02.** Você vai escrever algo que funciona e que a revisão vai recusar
por um motivo que parecerá arbitrário — e não é.

**Escrever código antes da spec.** A spec é onde o comportamento é acordado; código não substitui esse
acordo.

**Criar arquivo à mão onde a CLI gera.** A CLI registra a entrada no canal e o caso de uso na montagem;
quem cria à mão esquece um dos dois, e o gate reprova — ou, pior, a entrada nunca roda.

**Copiar o padrão de outro backend da empresa sem conferir a doutrina.** Os backends anteriores à
v0.2.0 usam o desenho antigo (`src/<módulo>/usecases/`, `repositories/`); o desenho novo está em
`01-arquitetura.md`.

## Teste ou gate que fiscaliza

Nenhum. Este documento é um roteiro de leitura, e não há como um script verificar que alguém o seguiu.

O que existe é indireto: o gate de qualidade reprova quem não aprendeu as regras que ele cobre, e a
revisão de PR cobre o resto.

## ADR e referências

- `15-indice.md` — o mapa completo dos dezesseis documentos
- `01-arquitetura.md`, `02-camadas-e-comunicacao.md`, `13-fronteiras-de-mudanca.md` — a primeira hora
- ADRs 0015 a 0021 da factory — as decisões da arquitetura modular
