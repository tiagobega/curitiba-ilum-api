# Commits e pull requests

Este repositório usa [Conventional Commits](https://www.conventionalcommits.org/) e versionamento semântico. O histórico deve explicar intenção de negócio e permitir automação de changelog e releases.

Formato obrigatório:

```text
tipo(escopo): descrição curta em português
```

Tipos aceitos: `feat`, `fix`, `docs`, `refactor`, `test`, `perf`, `build`, `ci`, `chore` e `revert`. Use o escopo do domínio ou da unidade afetada, como `billing`, `api`, `consumer` ou `job`. Escreva no imperativo, sem ponto final e sem detalhes de implementação desnecessários.

Exemplos:

```text
feat(frotas): publica evento quando veículo muda de base
fix(webhook): rejeita assinatura expirada
perf(consumer): reduz consultas por mensagem processada
```

Mudança incompatível usa `!` e explica a migração no corpo:

```text
feat(api)!: remove campo legado do contrato de viagem
```

O título do pull request segue o mesmo formato porque o merge padrão é squash. O corpo do PR deve ligar a spec/issue, resumir o comportamento alterado e registrar evidências dos testes. Nunca misture mudanças de domínios independentes em um único commit apenas para satisfazer uma tarefa de IA.
