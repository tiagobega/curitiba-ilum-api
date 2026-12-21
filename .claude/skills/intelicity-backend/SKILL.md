---
name: intelicity-backend
description: Apply Intelicity backend architecture to any transport or runtime in this repository.
---

# Intelicity backend

Read `docs/padroes/` before changing structure. This skill directs; it does not explain. The reasoning, the cost and the antipatterns live there.

The repository is one **backend**: a single bounded context. It is a modular monolith. What it does lives in **modules** at `src/modules/<module>/`; what it runs are **services** (api, worker, job, websocket, lambda) at `src/apps/`, which host the entries every module offers per **channel** (`http`, `workers`, `jobs`, `websocket`). Every entry is named `<module>.<entry>`. The words "unit", "feature", "consumer" and "publisher" are banned; see `docs/padroes/14-glossario.md`.

Inside a module, Ports and Adapters: `domain/` (entities, value-objects, ports, events, errors — imports only `core`), `application/` (one `<verb>-<object>.usecase.ts` per file), `adapters/inbound/<channel>/<entry>/` (entry point + DTO, listed in the channel registry), `adapters/outbound/<system>/` (`<port>.<implementation>.ts`), `<module>.module.ts` (assembly, no framework) and `index.ts` (public API: use case types and events only). The architecture gate enforces folders, suffixes, the import matrix and the registries.

A module sees another only through its `index.ts`. To need data or a decision from another module, declare a port in your own domain and implement it in `adapters/outbound/modules/`; to react to it, subscribe to its event in a worker. Never import another module's interior, never receive its entity, never read its tables, never create a cycle. When a decision spans two modules and belongs to neither, it is a coordinator module. See `docs/padroes/02-camadas-e-comunicacao.md`.

`core/` is the company vocabulary (`core/domain/`, promoted only when a second module needs the same concept with the same meaning), the technical contracts (`core/contracts/`: logger, clock, id-generator, event-bus, unit-of-work, outbox, lock, idempotency…) and the error categories (`core/errors/`), never with HTTP status.

Writing state and announcing a fact go together: wrap them in `unitOfWork.run(...)` and publish through `eventBus`, which writes to the outbox in the same transaction. Every event subscriber is idempotent. Jobs declare their schedule but are triggered from outside and run under a lock.

Generate pieces with the CLI, which places, registers and tests them: `intelicity backend add module|usecase|http-route|worker|job|websocket-gateway|port|adapter`. A new service or persistence adapter is `intelicity backend add service <service>` or `intelicity backend add persistence <engine>`. Never edit `.copier-answers.yml` directly.

For every behavior: spec examples, use case tests, adapter contract tests, observability and operational impact. STAGE is one of DEV, HOMOLOG, PROD or TEST. Before opening a required external dependency, read `docs/adr-template/0002-operational-readiness.md` and `docs/runbook.md`, and register a readiness probe and a shutdown callback in the same change. When the backend declared authentication and its configuration is absent, the process must fail to boot.

`docs/padroes/`, `docs/adr-template/`, `.agents/skills/`, `.claude/skills/`, `tools/` and `.github/workflows/` come from the factory and are overwritten by `intelicity backend update`. Never edit them here, and never loosen a gate to make a build pass — fix it in the factory, where it fixes every backend.
