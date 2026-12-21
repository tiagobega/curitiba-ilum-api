# Desenvolvimento local com base sintética

A base de origem real é somente leitura e não está disponível localmente (ADR 0001). Para rodar a API
e o InteliLens em dev, o Docker sobe um Postgres com uma **Curitiba sintética**: 8 bairros, 4
regionais, 30 ruas (520 segmentos de 100 m) e 23 meses, de 2025-01 a 2026-11. Os números são
inventados; só os nomes das tabelas e colunas seguem o dicionário de dados.

```bash
cp .env.example .env    # preencha BASIC_AUTH_USERNAME e BASIC_AUTH_PASSWORD (32+ caracteres)
docker compose -f docker-compose.yml -f dev/compose.dev.yml --profile deps up -d --build
docker compose -f docker-compose.yml -f dev/compose.dev.yml --profile deps \
  exec -T postgres psql -v ON_ERROR_STOP=1 -q -U postgres -d curitiba_ilum_api < dev/seed-pavement.sql
```

A API fica em `http://localhost:3100` (a 3000 é do InteliLens) e a documentação em `/docs`:

```bash
curl -u "$BASIC_AUTH_USERNAME:$BASIC_AUTH_PASSWORD" localhost:3100/v1/pavement/summary
```

O seed apaga e recria as tabelas de origem: rode de novo quando quiser voltar ao estado inicial. Nunca
aponte esse script para a base real.

Para parar: `docker compose -f docker-compose.yml -f dev/compose.dev.yml --profile deps down`
(acrescente `-v` para apagar o volume do banco).
