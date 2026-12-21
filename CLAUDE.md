# Curitiba Ilum API

As regras duras estão em `AGENTS.md`; siga-as. Este arquivo é o mapa.

## Onde começar, por tipo de tarefa

| Tarefa | Leia primeiro |
| --- | --- |
| Não sei nada deste repositório | `docs/padroes/00-comece-aqui.md` |
| Onde ponho o código que vou escrever | `docs/padroes/01-arquitetura.md`, depois `02` |
| Como um módulo usa outro | `docs/padroes/02-camadas-e-comunicacao.md` |
| Isto é rota, worker ou job | `docs/padroes/01-arquitetura.md`, depois `09-mensageria.md` |
| Isto vai no módulo ou no core | `docs/padroes/03-core.md` |
| Como nomeio arquivo, classe, campo de JSON | `docs/padroes/04-convencoes.md` |
| Posso mudar este arquivo | `docs/padroes/13-fronteiras-de-mudanca.md` |
| Como devolvo este erro | `docs/padroes/05-erros.md` |
| O que preciso testar | `docs/padroes/06-testes.md` |
| Como declaro esta consulta ao banco | `docs/padroes/07-persistencia.md` |
| Como gero um módulo, uma rota, um worker | `intelicity backend add --help` |
| Esta rota pode ser pública | `docs/padroes/08-seguranca.md` |
| Por que usamos esta biblioteca | `docs/padroes/12-stack-e-libs.md` |
| O que significa esta palavra | `docs/padroes/14-glossario.md` |
| O que este negócio faz | `docs/domain.md` |
| Como opero isto em incidente | `docs/runbook.md` |

O índice completo, com todos os dezesseis documentos, está em `docs/padroes/15-indice.md`.

## O que você pode mudar

| Território | Regra |
| --- | --- |
| `src/modules/`, `tests/modules/`, `docs/domain.md`, `docs/adr/`, `.specs/` | Livre. É do time. |
| `src/composition/`, `src/infrastructure/`, `src/apps/` | Adicionar é rotina; mudar a forma exige revisão. |
| `src/core/` | Vocabulário e contratos compartilhados: exige ADR. |
| `docs/padroes/`, `docs/adr-template/`, `.agents/`, `.claude/`, `tools/`, `.github/` | **Não editar.** Vem da factory e é sobrescrito no update. |

Nunca afrouxe um gate para o build passar. Se o gate está errado, ele está errado em todos os backends:
corrija na factory.

## CI: o pesado roda na sua máquina

O GitHub Actions é um orçamento só para a organização inteira: 2.000 minutos por mês no plano Free,
divididos entre todos os repositórios privados. Ele acabou em 11/10/2026 e parou todos os times.

| Onde | O quê |
| --- | --- |
| Sua máquina, antes de cada push | `pnpm quality`. Não faça push para ver se o CI passa. |
| Sua máquina, quando a mudança pede | Integração contra banco ou fila real (`RUN_<ENGINE>_INTEGRATION=1`), carga, e tudo que toca homologação. O resultado vai na descrição da PR. |
| GitHub, automático | O `quality.yml` gerado (um job curto), o título da PR, o deploy e a atualização de template. |
| GitHub, manual | Performance, auditoria de segurança, deploy de Lambda e Strix. |

Não rode workflow de novo para repetir um resultado instável. Job, matriz ou gatilho novo no GitHub é
mudança na factory, com ADR e estimativa de minutos. A regra completa está em
`docs/padroes/06-testes.md`.

## Planos e decisões

Plano é descartável e mora em `.plans/`, fora do Git. Comportamento durável vira spec em `.specs/`.
Decisão estrutural vira ADR em `docs/adr/` — copie `docs/adr/template.md`, que explica quando uma
decisão merece uma ADR.

As skills do projeto vivem em `.claude/skills` e são cópias byte a byte de `.agents/skills`. Rode
`pnpm skills:check` se a orientação parecer inconsistente, e `pnpm docs:check` se a doutrina parecer
alterada.

Monthly review: run `intelicity backend audit collect --project .` on a clean commit, then follow
the generated local `PROMPT.md` and fill `analysis.json` before `backend audit finalize`.
Audit artifacts stay local; do not change project code or activate security workflows during review.
