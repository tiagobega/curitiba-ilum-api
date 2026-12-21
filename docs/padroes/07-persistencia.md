# Persistência

## Definição

O domínio nunca fala com o banco. Ele declara uma **porta** — uma interface em linguagem de negócio — e
os **adapters de saída** do módulo a implementam.

```
src/modules/gps/
  domain/ports/gps.repository.ts                  a porta       ← o caso de uso importa esta
  adapters/outbound/oracle/gps.repository.oracle.ts   o adapter real
  adapters/outbound/memory/gps.repository.memory.ts   o adapter em memória
```

Toda porta de repositório tem **no mínimo duas implementações**: a real e a em memória. Não é opcional
— a memória é o que permite testar a regra sem banco, e ela é obrigada a se comportar como a real,
provado pelo teste de contrato de `06-testes.md`.

Quem escolhe qual implementação entra é o composition root (`src/composition/modules.ts`), uma vez, no
boot. Nunca o código de negócio, nunca um `if` de ambiente dentro do caso de uso.

O que é técnico e compartilhado — a conexão, o pool, a transação ambiente — mora em
`src/infrastructure/persistence/<engine>/`, e o adapter do módulo o recebe pronto.

### Unidade de trabalho

Quando duas gravações precisam acontecer juntas, o caso de uso as envolve numa **unidade de trabalho**
(`core/contracts/unit-of-work`):

```ts
await this.unitOfWork.run(async () => {
  await this.osRepository.save(os);            // entra na transação
  await this.eventBus.publish(osIngerida(os));   // entra na MESMA transação, pelo outbox
});
```

A transação é **ambiente**: a implementação a guarda no contexto da execução (`AsyncLocalStorage` no
Node, `contextvars` no Python), e os adapters da mesma engine a usam quando ela existe. A porta não
ganha parâmetro de transação, e o domínio continua sem saber que transação existe. Fora de uma unidade
de trabalho, cada gravação é atômica sozinha; uma unidade dentro de outra reaproveita a de fora.

| Engine | Unidade de trabalho |
| --- | --- |
| postgres | `BEGIN`/`COMMIT` num cliente do pool |
| prisma | `$transaction` interativa |
| oracle | conexão com `autoCommit` desligado |
| mongo | sessão com `withTransaction` (exige replica set, inclusive em desenvolvimento) |
| dynamodb | gravações acumuladas e enviadas num `TransactWriteItems` no commit (até 100 itens) |
| testes | implementação em memória, com rollback |

### As tabelas da plataforma

O outbox, a idempotência e o lock (`09-mensageria.md`) precisam de três tabelas, com o prefixo
`platform_` para separar o que é da factory do que é do time: `platform_outbox`,
`platform_idempotency` e `platform_locks` (no Oracle, `PLATFORM_*`, e o outbox é `<DOMÍNIO>_OUTBOX`, com o
domínio respondido na geração; no Mongo, coleções com os mesmos nomes; no DynamoDB, itens na tabela única). No Postgres elas vêm em `migrations/0000_platform.sql`; no
Prisma, no schema; no Oracle, o DDL está em `docs/migrations.md` e é aplicado pelo DBA.

Cada tabela só é exigida por quem a usa: `platform_outbox` quando o outbox está ligado
(`OUTBOX_ENABLED=true`, `09-mensageria.md`), `platform_idempotency` quando há serviço worker e
`platform_locks` quando há serviço job. Uma API sem worker, sem job e com o outbox desligado não
precisa de nenhuma.

## Problema que resolve

Sem porta, o domínio conhece o formato do armazenamento. Isso custa em três momentos: a regra vira
intestável sem banco de pé; trocar de engine vira reescrita do domínio; e a query começa a ditar o
modelo, em vez do contrário.

A porta também resolve um problema menos óbvio: ela **força a nomear o que o domínio realmente
precisa**. `getKmGroupedByDay(filters)` é uma pergunta de negócio. `findAll()` é uma tabela com outro
nome, e empurra a filtragem para quem chama — que é o lugar errado, porque o banco filtra melhor e
porque a regra de filtragem é justamente domínio.

Sem unidade de trabalho, "gravar o estado e anunciar o fato" vira duas operações que podem divergir: o
estado grava e o evento se perde, ou o evento sai e o estado não grava.

## Quando usar

Sempre que o domínio precisar consultar ou persistir estado durável.

Note que persistência começa em `none` no bootstrap, de propósito: **o domínio não depende de
armazenamento para existir.** Um backend pode ter regra, teste e API antes de ter banco.

Unidade de trabalho: sempre que um caso de uso grava mais de uma coisa, ou grava e publica.

## Quando NÃO usar

**Não use `.repository` para o que não é persistência do seu domínio.** Chamada a uma API de terceiro
é uma porta `.port` (`road-snapper.port.ts`), com o adapter em `adapters/outbound/http/`, usando o
cliente resiliente da infraestrutura — timeout, retry e circuit breaker explícitos. Dado de outro
módulo é uma porta com adapter em `adapters/outbound/modules/`, chamando a API pública dele.

**Não crie uma abstração genérica de CRUD** que sirva para todas as entidades. Ela não tem semântica de
domínio, e o gate rejeita.

**Não leia a tabela de outro módulo.** Consulta de leitura pesada pode ter estratégia própria (uma
visão no banco, um módulo de leitura); o que não pode é virar desculpa para um módulo ler a tabela que
outro grava.

**Não abra unidade de trabalho no adapter de entrada.** A transação é decisão da regra: o caso de uso
sabe o que precisa ser atômico; o controller não.

## Exemplo Node

A porta declara pergunta de negócio, e nada de tecnologia:

```ts
// src/modules/geobox/domain/ports/geobox-route.repository.ts
export interface GeoboxRouteRepository {
  findDeviceOnDate(deviceId: number, date: string): Promise<GeoboxRouteDeviceRef | null>;
  getRoute(device: GeoboxRouteDeviceRef, date: string): Promise<GeoboxRouteData>;
}
```

O adapter implementa e **não deixa o formato do driver escapar**:

```ts
// src/modules/geobox/adapters/outbound/postgres/geobox-route.repository.postgres.ts
export class GeoboxRouteRepositoryPostgres implements GeoboxRouteRepository {
  constructor(private readonly database: PostgresDatabase) {}

  async findDeviceOnDate(deviceId: number, date: string) {
    const { rows } = await this.database.executor().query(SQL, [deviceId, date]); // a transação, se houver
    if (rows.length === 0) return null;
    return toDeviceRef(rows[0]); // ← converte aqui. a linha não sai daqui.
  }
}
```

A memória não é atalho: ela obedece ao mesmo contrato observável, incluindo ordenação, unicidade e o
que acontece quando não há resultado.

## Exemplo Python

Mesma estrutura com `Protocol`: a porta em `domain/ports/gps_repository.py`, o adapter real em
`adapters/outbound/oracle/gps_repository_oracle.py` e a memória em
`adapters/outbound/memory/gps_repository_memory.py`, selecionados pelo composition root. O adapter
consulta por `database.connection()`, que entrega a conexão da unidade de trabalho quando ela existe.

### Migrations

Vale para Postgres, que é onde a factory entrega o runner:

- mudança de schema é **SQL versionado** em `migrations/`, aplicado em ordem;
- aplicado com `pnpm db:migrate` como **passo de deploy**, nunca no boot da aplicação;
- **migration aplicada é imutável.** Para corrigir, escreva outra.

Aplicar no boot parece conveniente e quebra de duas formas: com duas réplicas subindo juntas, duas
migrations correm em paralelo; e um rollback de aplicação não desfaz um schema já migrado.

## Custo e impacto

A porta cobra uma indireção real: uma pergunta nova ao banco toca a porta, o adapter, a memória e a
suíte de contrato — quatro arquivos para o que poderia ser uma query. Em código que muda uma vez e
morre, não se paga.

Em código que um time mantém, se paga na primeira vez que alguém precisa testar a regra sem subir
banco, e de novo na primeira troca de engine ou na primeira vez que a mesma leitura passa a ser
necessária num worker.

## Antipadrão

**Porta com nome de CRUD.** `create`, `update`, `delete`, `findAll`. Rejeitado pelo gate. A pergunta que
resolve: *se eu trocasse Postgres por uma API externa, este nome ainda faria sentido?*

**Linha do driver atravessando a fronteira.** O adapter devolve o objeto do `pg` ou o documento do Mongo
e o formato do armazenamento vaza para o domínio inteiro. Converta dentro do adapter, ou num
`.mapper` ao lado dele.

**Memória com atalho.** Aceita duplicata que o banco rejeita, ignora ordenação, não valida unicidade. O
teste de contrato existe exatamente para pegar isso.

**Seleção de implementação dentro do negócio.** `if (stage === 'TEST')` num caso de uso. A escolha é do
composition root.

**Transação passada por parâmetro.** `salvar(os, tx)`. A porta passa a saber que existe transação, e o
domínio também. A transação é ambiente.

**Migration editada depois de aplicada.** O ambiente que já rodou não roda de novo, e os dois passam a
divergir em silêncio.

**Migration no boot.** Ver acima.

## Teste ou gate que fiscaliza

`check-architecture` rejeita portas com nome de CRUD, no core ou dentro do módulo; impede `domain/` e
`application/` de importar `pg`, `mongodb`, `oracledb`, `@prisma` e `@aws-sdk`; e reprova arquivo em
`adapters/outbound/` cujo nome não começa pelo nome de uma porta do módulo.

A suíte de contrato roda contra a engine real com `RUN_<ENGINE>_INTEGRATION=1`, e é o que prova que a
memória não mente. As peças da plataforma (outbox, idempotência, lock) têm a própria suíte de contrato
por engine no template.

Não há gate que detecte linha do driver vazando: isso é revisão, e o sintoma é um tipo do driver
aparecendo na assinatura da porta.

## ADR e referências

- ADR 0020 da factory — transação e outbox
- ADR 0016 da factory — adapters de saída
- ADR 0010 da factory — seleção por não-geração e módulos aditivos
- `docs/migrations.md` do projeto — runner e DDL do Oracle
- `02-camadas-e-comunicacao.md`, `04-convencoes.md`, `06-testes.md`, `09-mensageria.md`
