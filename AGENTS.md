# Agent contract — Curitiba Ilum API

Before changing code, read `docs/padroes/15-indice.md` and the document it points to for your task, plus
`docs/domain.md`, the active spec in `.specs/`, and the relevant `.agents/skills/*/SKILL.md`. Always
use `intelicity-commits` when proposing commits or pull requests.

## Where things go

This repository is a **backend**, a modular monolith. What it does is a **module** at
`src/modules/<module>/`: `domain/`, `application/`, `adapters/inbound/<channel>/`,
`adapters/outbound/<system>/`, `<module>.module.ts` (assembly) and `index.ts` (public API). What it runs
are **services** at `src/apps/` (api, worker, job, websocket, lambda), each plugging its channel of every
module; every entry is named `<module>.<entry>`. Read `docs/padroes/01-arquitetura.md` and
`02-camadas-e-comunicacao.md`. The words "unit", "feature", "consumer" and "publisher" are banned — see
`docs/padroes/14-glossario.md`.

The domain is the product: never import a framework, a database client, an AWS SDK or a transport into
`src/core`, `domain/` or `application/`. A module sees another only through its `index.ts`: to need
another module, declare a port and implement it in `adapters/outbound/modules/`; to react to it,
subscribe to its event in a worker. Create modules and pieces with `intelicity backend add module`,
`usecase`, `http-route`, `worker`, `job`, `websocket-gateway`, `port` and `adapter`: the CLI places,
registers and tests each one.

**Language.** Code is English: identifiers, entry, queue and event names, error codes and messages, log
event names, CLI arguments and test titles. Text for people is Portuguese: comments, `docs/`, `.specs/`,
ADRs, commits and pull requests. A partner's JSON keys, values stored in the database and module names
already chosen are contracts and stay as they are. See `docs/padroes/04-convencoes.md`, "Idioma".

## What you must not touch

`docs/padroes/`, `docs/adr-template/`, `.agents/skills/`, `.claude/skills/`, `tools/` and
`.github/workflows/` come from the factory and are overwritten by `intelicity backend update`. Editing
them here loses your work silently — `pnpm docs:check` and `pnpm skills:check` will catch it first.

Never loosen a gate, a coverage floor or an architecture rule to make a build pass. If the gate is
wrong it is wrong for every backend: fix it in the factory. Never edit `.copier-answers.yml` by hand;
run `intelicity backend add service <service>` or `intelicity backend add persistence <engine>`.

`docs/adr/` and `.specs/` are yours. Read `docs/padroes/13-fronteiras-de-mudanca.md` before changing
anything outside `src/modules/`.

## Required workflow

1. State the domain behavior and acceptance examples in a spec.
2. Implement or change the port and the use case first.
3. Keep every adapter thin; choose implementations only in `src/composition/modules.ts`.
4. Test the use case with memory adapters; memory and real adapters obey the same contract suite.
5. Run `pnpm quality`. Update the runbook or write an ADR when a structural or operational decision changes.

## CI and the GitHub Actions budget

GitHub Actions is one budget for the whole organization: 2,000 minutes a month on the Free plan,
shared by every private repository, each job billed rounded up to the minute. It ran out on
2026-10-11 and stopped every team. Run `pnpm quality` locally before every push; never push just to see
whether CI passes, and never re-run a workflow to retry a flaky result. Heavy checks run locally and
their result goes in the PR description: integration against a real engine (`RUN_<ENGINE>_INTEGRATION=1`),
load tests in `performance/`, anything against a homolog environment, which never runs on Actions.
On GitHub, only the generated `quality.yml` (one short gate job), the PR title check, deploy and the
template update run by themselves. A new job, matrix or trigger is a factory change with an ADR that
states its monthly minutes. Read `docs/padroes/06-testes.md`.

## Hard rules

Never expose PII, tokens or secrets in logs or errors. Never invent a Gates group or scope. Do not
enable Strix or deploy without explicit authorization and configured environments.

Every route must declare authorization, using `PUBLIC` when it is deliberately open: a route without a
rule is denied at runtime and fails the architecture gate. Never widen the public surface to make a test
pass. When this backend declared authentication and its configuration is absent, the process must fail
to boot — never degrade to an open API.

When composition opens a required database, broker or external client, register both its readiness probe
and its shutdown callback in the same change. Never make readiness return success for a dependency that
is not actually checked. Preserve `x-request-id` and use only normalized route names in operational
signals. Correlation is inherited from the execution context, never threaded by hand, and
`correlation_id` is never merged with the OpenTelemetry trace id — read
`docs/padroes/10-observabilidade.md`.

An error never carries an HTTP status: it extends a category of `src/core/errors`, and each service
translates it. Ports express domain queries, not CRUD. When a use case writes state and announces a
fact, both go in one `unitOfWork.run(...)`, and the event goes through the outbox. Read `docs/padroes/05-erros.md` and `07-persistencia.md`.

For workers, events and jobs, read `docs/padroes/09-mensageria.md`. The worker service owns the
envelope, retry, DLQ, timeout and idempotency; jobs declare their schedule but are triggered from
outside and run under a lock. Never log payloads, never requeue immediately, never claim exactly-once,
and keep every event subscriber idempotent.

Before adding or upgrading a dependency, run `pnpm audit:deps`. Never remove the audit step to unblock a
delivery, and never suppress an advisory outside `.supply-chain.json` or without a reason and an expiry
date. The procedure is in `docs/runbook.md`.

The security audit in `docs/security-audit/` is an occasional review, not a per-PR gate. Run it before a
go-live or after a change to the HTTP edge or to authentication. Record the judgement in `findings.json`
and regenerate the report; never edit the PDF by hand.

Schema changes are versioned SQL in `migrations/`, applied with `pnpm db:migrate` as a deploy step,
never on application boot. An applied migration is immutable: to correct it, write a new one. Read
`docs/migrations.md` before the first schema change.

Business routes live under `/v1`; health and webhook stay outside it. Every listing is paginated with a
server-side ceiling and an opaque cursor. Outbound calls go through the resilient client, never a bare
`fetch`: a call without a timeout is what turns a slow dependency into your own outage. Read
`docs/padroes/11-contratos-http.md` before adding a route.

`docs/openapi.json` and `docs/openapi.html` are generated from the routes (factory ADR
0037): after changing a route or a schema, run `pnpm openapi:generate` and commit both files in
the same PR. Every route declares `summary` and `description`, and its own errors in `errors`; the
OpenAPI test fails otherwise. In HOMOLOG and PROD, `/docs` asks for its own login (`DOCS_USER`,
`DOCS_PASSWORD_SHA256`) and is denied without it.

Monthly review: run `intelicity backend audit collect --project .` on a clean commit, then follow
the generated local `PROMPT.md` and fill `analysis.json` before `backend audit finalize`.
Audit artifacts stay local; do not change project code or activate security workflows during review.
