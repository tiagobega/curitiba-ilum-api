---
name: intelicity-backend-node
description: Implement Intelicity Node and TypeScript backend code with Fastify, Zod, ports and adapters, workers, jobs and Vitest.
---

# Intelicity backend Node

Stack: Node 24 LTS, strict TypeScript, ESM, Fastify 5, Zod 4, pnpm and Vitest. The reasoning for each choice is in `docs/padroes/12-stack-e-libs.md`; do not swap a library without an ADR naming the force.

Files are kebab-case with a suffix that declares the role, and each folder accepts only its suffixes: `.entity`, `.vo`, `.repository`, `.port`, `.event`, `.errors`, `.usecase`, `.controller`, `.worker`, `.job`, `.gateway`, `.dto`, `<port>.<implementation>`, `.mapper`, `.module`. Identifiers are camelCase, classes PascalCase. The channel boundary — JSON body, query, path params, message payload, job args — is snake_case; the DTO is the only layer that sees both. See `docs/padroes/04-convencoes.md`.

Routes are `defineRoute({ name, method, path, authorization, schema, handle })` with schemas for input **and** response, and `authorization` on every route, using `PUBLIC` when deliberately open. Workers are `defineWorker({ name, source: { queue } | { event } | { poll }, payload, handle })`; jobs are `defineJob({ name, schedule, args, run })`. An entry receives `Pick<<Module>UseCases, 'x'>`, imports the assembly only with `import type`, validates, calls one use case and translates back. The services own retry, DLQ, timeouts, idempotency, locks and error translation.

Entities protect invariants and have no public setters. Ports express domain queries; `findAll`, `create`, `update` and `delete` are rejected by the architecture gate. Adapters return domain types, never driver rows, and read the ambient transaction through the database's `executor()`. Memory adapters pass the same contract suite as the real ones.

Outbound calls go through the resilient client with an explicit timeout — never a bare `fetch`. Run `pnpm quality`; coverage is a floor of 80% over `core`, `domain` and `application`, and behavior and boundary tests matter more than line padding.

Liveness never performs I/O; readiness checks mandatory dependencies with a short timeout and returns `503` on degradation. Preserve or generate `x-request-id`, and every log carries the `entry` name. Register opened resources in `Lifecycle`; `SIGTERM` and `SIGINT` drain the services and close resources once, in reverse order.
