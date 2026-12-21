---
name: intelicity-ai-flow
description: Plan, implement and review changes made mostly by AI in an Intelicity repository.
---

# Intelicity AI flow

Start from `AGENTS.md`, domain docs, an approved `.specs` document and relevant skills. Keep the plan in ignored `.plans/`. Work in small vertical slices: domain behavior, tests, adapter, composition and operation. Ask before changing scope or external state.

Agents must run the repository quality command and report evidence, not claim success from inspection. Mechanical rules belong in CI/checkers; architectural intent belongs in specs, ADRs and skills. A human owns domain vocabulary, security scope and deployment approval.
