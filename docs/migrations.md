# Migrações de banco

## O que este baseline resolve

Migração é **SQL versionado**, aplicado em ordem, uma única vez, por um runner pequeno. O arquivo que
o time escreve é o mesmo que um DBA revisa — não há tradução por ORM no meio.

Isso cobre **Postgres**. As outras opções de persistência não recebem runner, e a razão está abaixo.

## Como funciona

```
migrations/
  0001_cria_pedido.sql
  0002_indice_por_tenant.sql
```

`pnpm db:status` mostra o que falta; `pnpm db:migrate` aplica.

O runner mantém uma tabela `schema_migrations` com versão, checksum e data. Três garantias vêm daí:

1. **Uma vez só.** Migração aplicada não roda de novo.
2. **Imutabilidade.** O checksum é comparado a cada execução. Editar um arquivo já aplicado falha com
   mensagem explícita — a correção é uma migração nova, não uma edição retroativa.
3. **Sem corrida.** Uma trava de sessão impede que duas réplicas subindo juntas apliquem a mesma
   migração em paralelo.

Cada migração roda na própria transação. Uma falha no meio da fila não deixa metade aplicada, e o que
já passou permanece.

## O que deliberadamente não existe

**Autogeração.** Migração gerada por diff de modelo esconde a decisão de quem escreve. `ALTER TABLE`
em tabela grande trava escrita; renomear coluna quebra a versão anterior do serviço durante o deploy.
Essas escolhas precisam ser conscientes.

**Downgrade automático.** Reverter esquema em produção por script é mais arriscado que escrever a
migração de correção. Para voltar atrás, escreva `0007_reverte_0006.sql`.

## Deploy sem janela

O serviço antigo e o novo convivem durante o deploy. Toda migração precisa ser compatível com a
versão anterior do código:

- adicionar coluna: sempre anulável ou com default;
- remover coluna: só depois que nenhuma versão em execução a lê — normalmente dois deploys;
- renomear: adicione a nova, escreva nas duas, migre a leitura, remova a antiga;
- criar índice em tabela grande: `CREATE INDEX CONCURRENTLY`, fora de transação.

## Quando aplicar

Migração é passo de deploy, **não** de boot da aplicação. Aplicar no start faz N réplicas competirem
e transforma um erro de esquema em crash loop. Rode como passo explícito do pipeline, antes de subir
a nova versão.

## As outras persistências

**Prisma** tem `prisma migrate`, que já resolve o problema e conhece o schema. Use-o.

**Oracle** aceita o mesmo SQL versionado, mas a trava e a tabela de controle usam sintaxe específica.
Adapte o runner antes de usar; ele não foi testado contra Oracle.

### Tabelas da plataforma no Oracle

O outbox, a idempotência e o lock (ADR 0020 da factory) usam três tabelas, e cada uma só é exigida por
quem a usa: `CURITIBA_ILUM_API_OUTBOX` com `OUTBOX_ENABLED=true` (ADR 0023), `PLATFORM_IDEMPOTENCY` com serviço
worker e `PLATFORM_LOCKS` com serviço job. Uma API sem worker, sem job e com o outbox desligado não
precisa de nenhuma. No Postgres elas
vêm em `migrations/0000_platform.sql`; no Oracle, sem runner, o DBA aplica o DDL abaixo no schema
dono das tabelas (o `ORACLE_SCHEMA`, quando o usuário conectado é outro), e concede ao usuário da
aplicação `SELECT, INSERT, UPDATE, DELETE` nas três. Os nomes de coluna são os que os adapters de
`infrastructure/persistence/oracle/` usam: não renomeie.

A tabela do outbox se chama `<DOMÍNIO>_OUTBOX`, e o domínio é a resposta `domain` da geração (neste
projeto, `curitiba_ilum_api`): o schema costuma ser compartilhado, e o prefixo diz de quem é a tabela. O código lê
o nome da constante `OUTBOX_TABLE`, em `infrastructure/persistence/oracle/`, gerada a partir dessa
resposta. As outras duas tabelas continuam `PLATFORM_*`.

```sql
CREATE TABLE CURITIBA_ILUM_API_OUTBOX (
    ID              VARCHAR2(64)  NOT NULL,
    NAME            VARCHAR2(200) NOT NULL,
    VERSION         NUMBER(5)     NOT NULL,
    OCCURRED_AT     TIMESTAMP WITH TIME ZONE NOT NULL,
    CORRELATION_ID  VARCHAR2(128) NOT NULL,
    CAUSATION_ID    VARCHAR2(128),
    PAYLOAD         CLOB          NOT NULL CHECK (PAYLOAD IS JSON),
    ATTEMPTS        NUMBER(10)    DEFAULT 0 NOT NULL,
    AVAILABLE_AT    TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
    LEASED_UNTIL    TIMESTAMP WITH TIME ZONE,
    PUBLISHED_AT    TIMESTAMP WITH TIME ZONE,
    LAST_ERROR      VARCHAR2(500),
    CREATED_AT      TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
    CONSTRAINT CURITIBA_ILUM_API_OUTBOX_PK PRIMARY KEY (ID)
);

-- O relay procura o que falta publicar; o expurgo, o que ja foi publicado.
CREATE INDEX CURITIBA_ILUM_API_OUTBOX_PENDING ON CURITIBA_ILUM_API_OUTBOX (PUBLISHED_AT, AVAILABLE_AT);

CREATE TABLE PLATFORM_IDEMPOTENCY (
    IDEMPOTENCY_KEY VARCHAR2(512) NOT NULL,
    OUTCOME         CLOB          NOT NULL CHECK (OUTCOME IS JSON),
    CREATED_AT      TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
    CONSTRAINT PLATFORM_IDEMPOTENCY_PK PRIMARY KEY (IDEMPOTENCY_KEY)
);

CREATE TABLE PLATFORM_LOCKS (
    LOCK_KEY    VARCHAR2(200) NOT NULL,
    OWNER       VARCHAR2(128) NOT NULL,
    EXPIRES_AT  TIMESTAMP WITH TIME ZONE NOT NULL,
    CONSTRAINT PLATFORM_LOCKS_PK PRIMARY KEY (LOCK_KEY)
);
```


Até a v0.2.3 o outbox se chamava `PLATFORM_OUTBOX`. O `intelicity backend update` mantém `domain: platform`
num projeto Oracle que já existia, então nada muda sozinho. Para adotar o prefixo do domínio, pare o
relay, renomeie e atualize com a resposta nova (`intelicity backend update --domain <domínio>`):

```sql
ALTER TABLE PLATFORM_OUTBOX RENAME TO CURITIBA_ILUM_API_OUTBOX;
ALTER TABLE CURITIBA_ILUM_API_OUTBOX RENAME CONSTRAINT PLATFORM_OUTBOX_PK TO CURITIBA_ILUM_API_OUTBOX_PK;
ALTER INDEX PLATFORM_OUTBOX_PK RENAME TO CURITIBA_ILUM_API_OUTBOX_PK;
ALTER INDEX PLATFORM_OUTBOX_PENDING RENAME TO CURITIBA_ILUM_API_OUTBOX_PENDING;
```


A suíte de contrato das três peças roda contra um banco de teste com este DDL aplicado:
`RUN_ORACLE_INTEGRATION=1` e as variáveis `ORACLE_*`. Nunca contra um banco compartilhado: ela grava
e apaga linhas dessas tabelas.

**Mongo** não tem esquema, mas tem índice — e índice criado à mão em produção some no próximo
ambiente. Versione a criação de índices com o mesmo critério.

**DynamoDB** tem a tabela definida na infraestrutura como código. Mudança de tabela é mudança de IaC,
não migração de dados. Alteração de formato de item é backfill, que precisa de plano próprio.
