# Curitiba Ilum API

Lê a qualidade superficial do pavimento de Curitiba e serve os indicadores do painel de pavimento do InteliLens.

Runtime: Node 24 · Stage: DEV/HOMOLOG/PROD/TEST.

## Bootstrap

```bash
corepack enable
pnpm install
cp .env.example .env
pnpm quality
docker compose up -d postgres
pnpm dev
```

O `pnpm dev` roda no host e não sobe as próprias dependências. Elas estão no
`docker-compose.yml`, no profile `deps`, publicadas nas portas que o `.env.example` já usa; o
`docker compose up` sem nome de serviço continua subindo só a aplicação.

Commit o `pnpm-lock.yaml` gerado pelo primeiro install. O build Docker e o CI exigem lockfile
congelado de propósito.

## Dados do pavimento

São duas bases (ADRs 0005 e 0006):

| Variável | Base | Uso |
| --- | --- | --- |
| `DATABASE_URL` | própria, com escrita | tudo o que a API precisa. Crie as tabelas com `pnpm db:migrate` |
| `SOURCE_DATABASE_URL` | origem, somente leitura | consultada só quando alguém pede `POST /v1/pavement/refresh` |

Sem a primeira carga, `/months` e `/divisions` vêm vazias e as outras rotas respondem 404. Para rodar com dados sintéticos, siga `dev/README.md`; para
instalar e operar, `docs/runbook.md`. As rotas, com exemplos e erros, estão em `docs/api-pavimento.md`.

## Comece por aqui

Leia **[`docs/padroes/00-comece-aqui.md`](docs/padroes/00-comece-aqui.md)**. É o roteiro do primeiro
dia e responde as duas perguntas que este README não responde: onde vai o código que você vai
escrever, e o que aqui você pode mudar.

## Como este backend é organizado

Três palavras, e nenhuma outra. Este repositório é um **backend**, um monolito modular; o que ele faz
mora em **módulos**; o que ele roda são **serviços**, e cada serviço pluga o canal de entrada
correspondente de todos os módulos.

| Onde | O que é |
| --- | --- |
| `src/modules/<módulo>/` | **Seu código.** `domain/` (a regra), `application/` (os casos de uso), `adapters/inbound/<canal>/` (rotas, workers, jobs, gateways), `adapters/outbound/<sistema>/` (banco, APIs, outros módulos, memória), `<módulo>.module.ts` (a montagem) e `index.ts` (a API pública). |
| `src/apps/` | Os serviços: api, worker, job, websocket, lambda. Sobem o processo e aplicam a mecânica (autorização, retry, lock); não conhecem negócio. |
| `src/core/` | O vocabulário da empresa (`core/domain/`, vazio até um segundo módulo precisar), os contratos técnicos e as categorias de erro. |
| `src/infrastructure/` | As peças técnicas compartilhadas: banco, broker, outbox, logger. |
| `src/composition/` | O único lugar que escolhe o adapter de cada porta e liga os módulos (`modules.ts`). |
| `intelicity.yaml` | Serviços, comandos e deploys. Fonte operacional para pessoas e agentes. |

Módulo, caso de uso, porta, adapter e entradas nascem no lugar, registrados e com teste, pela CLI:
`intelicity backend add module|usecase|port|adapter|http-route|worker|job|websocket-gateway`.
As peças do domínio que não precisam de registro nascem com
`pnpm scaffold <entity|value-object|event> <módulo> <nome>`; o gate de arquitetura rejeita o
marcador da entidade e do objeto de valor até você substituí-lo pelas invariantes da spec.

Toda entrada tem um nome `<módulo>.<entrada>`, que é o que se passa para subir um processo:

```bash
pnpm start:api                                    # todas as rotas de todos os módulos
pnpm start:job conecta.reprocess-errors --since=2026-10-01   # executa e sai
pnpm list:jobs                                     # os jobs e os horários declarados
```

## Documentação

**Da factory — não edite.** O `pnpm docs:check` acusa alteração e o próximo update sobrescreve.

- [`docs/padroes/`](docs/padroes/) — a doutrina da empresa, 16 documentos. Comece pelo
  [índice](docs/padroes/15-indice.md), que tem a tabela "qual documento responde a esta pergunta".
- [`docs/adr-template/`](docs/adr-template/) — as decisões padrão da empresa, com o contexto de cada uma.
- `.agents/skills` e `.claude/skills` — instruções locais para Codex e Claude, cópias idênticas.

**Do time — a factory nunca toca.**

- `docs/domain.md` — a linguagem e as regras deste negócio.
- `docs/adr/` — as decisões deste projeto, a partir da `0001`. Use `docs/adr/template.md`.
- `.specs/` — o comportamento acordado, antes do código.
- `docs/runbook.md` — operação, incidente e diagnóstico deste serviço.
- `docs/deploy.md` — como este backend vai para produção.
- `docs/migrations.md` e `migrations/` — SQL versionado, aplicado uma vez e em ordem.
- `docs/security-audit/` — a auditoria ocasional de segurança e o gerador do relatório.

## Deploy e segurança

Leia `docs/deploy.md` e [`docs/padroes/08-seguranca.md`](docs/padroes/08-seguranca.md). Workflows nunca
carregam chave estática de AWS. O `strix.yml.example` é inerte de propósito e só pode ser habilitado
para um escopo autorizado.

## Atualizações da factory

`intelicity backend status` mostra a versão do template; `intelicity backend update` atualiza numa
branch isolada, com o gate completo. Para adicionar capacidades depois:

```bash
intelicity backend add service worker
intelicity backend add persistence postgres
```

Nunca edite `.copier-answers.yml` à mão. Leia `docs/template-updates.md`.
