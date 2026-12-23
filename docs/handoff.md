# Handoff: API de pavimento

Situação em 23/12/2026. O código está pronto e testado com dados sintéticos. **Nunca rodou contra a base real, e
não está no ar.** Falta criar o banco próprio, publicar e ligar o botão de atualizar no InteliLens.

| Item | Valor |
| --- | --- |
| Branch | `claude/bold-lovelace-cir3sw`, criada de `feat/pavement-fase-1` (a branch padrão) |
| Pull request | nenhuma aberta para esta branch |
| Verificação | `pnpm quality`: 242 testes. Integração com Postgres: 39 testes. Rodados em Node 22; o projeto pede o 24 |
| Diagramas | [Figma](https://www.figma.com/design/krpuhr4N8LtjSApnbKd3J3) |

## Como funciona

1. O usuário pede a atualização (`POST /v1/pavement/refresh`).
2. A API lê a base de origem, sem alterar nada nela, e traz só os meses novos ou corrigidos.
3. Ela grava o resumo na base própria.
4. As dez rotas `GET` leem só a base própria. Se a origem cair, o painel segue com os últimos dados.

## Decisões tomadas

| Decisão | Onde está |
| --- | --- |
| `cor` segue o dicionário: 1 = Péssimo, 5 = Ótimo | `.specs/pavement.md` |
| Tudo o que a API precisa fica na base própria; a origem é só consulta | ADR 0005 |
| A atualização acontece quando o usuário pede, sem agendamento | ADR 0006 |
| Ranking, variação, mudanças de faixa e alertas são calculados na API, porque o InteliLens não compara meses | ADR 0004 |
| O schema `vision` é só citado na documentação; a API não o lê | `.specs/pavement.md` |

## Para colocar no ar

1. **Revisar e integrar a branch.** O repositório não tem `main`, e o deploy só dispara sozinho nela. É preciso criá-la
   ou disparar o workflow à mão.
2. **Criar o banco próprio** e um usuário com escrita nele.
3. **Conseguir um usuário só com `SELECT` na origem.**
4. **Configurar as variáveis.** `DATABASE_URL` mudou de significado: agora é a base própria. A origem vai em
   `SOURCE_DATABASE_URL`, com a opção de somente leitura que está no `.env.example`. Se a URL antiga, em modo
   leitura, ficar em `DATABASE_URL`, a API não sobe.
5. **Criar as tabelas** com `pnpm db:migrate`, na base própria e a partir do repositório: a imagem Docker não leva as
   migrations.
6. **Fazer a primeira carga** pelo comando do [runbook](runbook.md). Até lá, `/months` e `/divisions` vêm vazias, e as outras respondem 404.
7. **Medir** o tempo da carga e das rotas na base real. Na sintética, 23 meses levaram 23 s.
8. **Ligar o botão no InteliLens.** Ele chama a rota sem corpo e depois recarrega o painel. O conector de
   dados do InteliLens só aceita `GET`, então o botão precisa de uma ação nova lá.
9. **Montar os widgets.** O que cada um usa está na seção 4 da [documentação da API](api-pavimento.md). Eles dependem
   da branch `feat/painel-pavimento-v2` do InteliLens, ainda fora da `dev`.

## Pontos em aberto

- **`data_filtro` é sempre dia 1º?** Linhas com outra data não são carregadas.
- **Limites dos alertas:** estão fixos no código, com os padrões da RN-23. Falta decidir se o usuário poderá mudá-los.
- **Correção para a factory:** a API caía quando o banco cortava uma conexão parada. Foi corrigido só aqui, em
  `src/infrastructure/persistence/postgres/connection.ts`; os outros backends têm o mesmo problema.
- **Versão da factory:** o projeto está na `v0.8.0`, e já existe a `v0.12.0`. Um update pode desfazer a correção acima.
- **O que falta no painel:** mapa, classificação viária, tempo percorrido, recapeamentos, detecções, quatro dos seis
  alertas e os perfis de acesso. O item a item está na seção 4 de [api-pavimento.md](api-pavimento.md).
- **HTML da documentação:** `api-pavimento.html` foi gerado do Markdown por um script que não está no repositório.
  Quem mudar o Markdown precisa refazer o HTML ou deixar de mantê-lo.

## Onde está cada coisa

| Preciso de | Arquivo |
| --- | --- |
| Rotas, filtros, exemplos e erros | [api-pavimento.md](api-pavimento.md) e `openapi.json` |
| Regras e exemplos de aceitação | `.specs/pavement.md` |
| Instalar, atualizar e diagnosticar | [runbook.md](runbook.md) |
| Rodar na máquina com dados sintéticos | `dev/README.md` |
| Código do módulo | `src/modules/pavement/`, com o resumo em [modulos/pavement.md](modulos/pavement.md) |
| Por que foi feito assim | `docs/adr/` |
