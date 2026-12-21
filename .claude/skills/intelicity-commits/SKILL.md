---
name: intelicity-commits
description: Padrão oficial de commits e pull requests da Intelicity. Use sempre que preparar, revisar ou sugerir commits, títulos de PR, changelogs ou releases neste repositório.
---

# Versionamento Intelicity

Leia `docs/commit-conventions.md` antes de propor versionamento.

- Use `tipo(escopo): descrição em português` conforme Conventional Commits.
- Escolha um escopo de domínio ou unidade; não use escopos vagos como `misc`.
- Use `!` e descreva migração para quebra de compatibilidade.
- Não faça commit sem autorização explícita do usuário.
- Antes de sugerir o commit, mostre as evidências do quality gate relevante.
- Faça o título do PR obedecer ao mesmo padrão; o repositório pressupõe squash merge.
- Não altere versão manualmente sem que o fluxo de release do repositório peça isso.
