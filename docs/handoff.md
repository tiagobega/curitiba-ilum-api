# Handoff: API de pavimento

Situação em 23/12/2026. O código está pronto e testado com dados sintéticos. **Nunca rodou contra a base real, e
não está no ar.** Falta criar o banco próprio, publicar e, no InteliLens,
montar os widgets e criar o botão de atualizar.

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
| Ranking, variação, mudanças de faixa e alertas são calculados na API | ADR 0004 |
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
8. **Integrar a branch `feat/painel-pavimento-v2` do InteliLens.** Ela traz os widgets do painel e ainda está fora da
   `dev` e da `main` dele.
9. **Montar os widgets**, como descrito abaixo.
10. **Criar o botão de atualizar no InteliLens.** O conector só aceita `GET` como fonte de dados, então o `POST` precisa
    de uma ação nova. Ela chama a rota sem corpo e depois recarrega o painel.

## Widgets no InteliLens

| Rota | Widgets que alimenta |
| --- | --- |
| `/extents` | cartões, distribuição por faixa, evolução, histórico da região e variação por divisão |
| `/streets` | tabela por logradouro e ruas mais críticas |
| `/segments` | detalhe do segmento |
| `/band-changes` | segmentos que mudaram de faixa |
| `/alerts` | alertas |

As colunas de cada um estão em "Quais dados cada widget usa", na seção 4 de [api-pavimento.md](api-pavimento.md).

Três configurações que dão resultado errado sem avisar:

- **Período em `/extents`:** filtre pela coluna `month`, não pelo parâmetro da rota. Com o parâmetro vem um mês só, e a
  comparação e a evolução somem. Nos widgets que comparam meses, use o recorte "até o valor escolhido".
- **Divisões:** com duas marcadas, o InteliLens não envia o parâmetro, e `/streets`, `/alerts` e `/band-changes` mostram a
  cidade inteira. Use seleção única nesses widgets.
- **Cartão Ruim + Péssimo:** marque que é bom quando cai. No padrão, a piora aparece em verde.

**O que foi conferido:** os cálculos do InteliLens, rodados sobre respostas da API com dados sintéticos, bateram com
`/indicators`, `/bands` e `/division-changes` nos cartões, na barra de distribuição e na variação por regional. As telas
não foram montadas, e o painel já salvo no InteliLens não foi consultado.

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
