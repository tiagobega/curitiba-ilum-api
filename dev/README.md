# Desenvolvimento local com base sintética

A base de origem real é somente leitura e não está disponível localmente (ADR 0001). Para rodar a API
e o InteliLens em dev, o Docker sobe um Postgres com uma **Curitiba sintética**: 8 bairros, 4
regionais, 30 ruas (520 segmentos de 100 m) e 23 meses, de 2025-01 a 2026-11. Os números são
inventados; só os nomes das tabelas e colunas seguem o dicionário de dados.

```bash
cp .env.example .env    # preencha BASIC_AUTH_USERNAME e BASIC_AUTH_PASSWORD (32+ caracteres)
docker compose -f docker-compose.yml -f dev/compose.dev.yml --profile deps up -d --build
docker compose -f docker-compose.yml -f dev/compose.dev.yml --profile deps \
  exec -T postgres createdb -U postgres pavement_source
docker compose -f docker-compose.yml -f dev/compose.dev.yml --profile deps \
  exec -T postgres psql -v ON_ERROR_STOP=1 -q -U postgres -d pavement_source < dev/seed-pavement.sql

# A base própria: cria as tabelas e carrega o resumo (ADR 0005). Repita só a carga depois de mudar o seed.
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/curitiba_ilum_api pnpm db:migrate
docker compose -f docker-compose.yml -f dev/compose.dev.yml --profile deps --profile jobs \
  run --rm job dist/composition/run-job.js pavement.refresh-summary
```

A API fica em `http://localhost:3100` (a 3000 é do InteliLens) e a documentação em `/docs`:

```bash
curl -u "$BASIC_AUTH_USERNAME:$BASIC_AUTH_PASSWORD" "localhost:3100/v1/pavement/bands?administrative_division=BATEL"
```

## No InteliLens

Com o InteliLens da branch `dev` rodando em `http://localhost:3000`, cadastre um conector no projeto:

| Campo | Valor |
| --- | --- |
| Endereço da OpenAPI | `http://localhost:3100/docs/json` |
| URL base | vem do `servers` do spec: `http://localhost:3100` |
| Autenticação | Basic, com `BASIC_AUTH_USERNAME` e `BASIC_AUTH_PASSWORD` do `.env` |

Rotas para o painel: `/v1/pavement/segments` (base do painel: uma linha por segmento e divisão, para os filtros e somas do InteliLens), `/v1/pavement/indicators` (cartões, uma linha por `indicator`),
`/v1/pavement/bands` (distribuição por faixa), e `/v1/pavement/months` e `/v1/pavement/divisions`
como opções dos filtros `month`, `administrative_division` e `regional_division`. Todas respondem
em `data[*]`.

Fora de `STAGE=DEV`, o `/docs` exige login próprio (`DOCS_USER`), e o InteliLens importa o spec sem
credencial: nesses ambientes, envie o arquivo `docs/openapi.json` no cadastro do conector.

O seed apaga e recria as tabelas de origem: rode de novo quando quiser voltar ao estado inicial. Nunca
aponte esse script para a base real.

Para parar: `docker compose -f docker-compose.yml -f dev/compose.dev.yml --profile deps down`
(acrescente `-v` para apagar o volume do banco).
