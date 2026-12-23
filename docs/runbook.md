# Runbook

## Contrato de saúde

- `GET /health/live`: prova que o processo HTTP responde. Não consulta banco, fila ou API externa.
- `GET /health/ready`: executa os probes das dependências obrigatórias e responde `503` se qualquer
  uma estiver `down`. A resposta informa somente nome estável e estado, nunca a exceção.
- Uma lista vazia de checks é válida apenas enquanto a unidade não abriu dependência obrigatória.

Ao compor uma dependência, registre as duas obrigações juntas:

```ts
container.lifecycle.registerShutdown('database', () => pool.end());
const readiness = new ReadinessService([
  { name: 'database', check: async () => void (await pool.query('select 1')) },
]);
```

Não execute migration no probe e não consulte tabelas de negócio. Use timeout curto e operação barata.

## Correlação e logs

Toda resposta HTTP devolve `x-request-id`. Reutilize esse ID em chamadas de saída e, quando houver
mensageria, transporte-o nos headers. Logs são um JSON por linha em stdout, com mensagem estável e
contexto separado. Não use ID livre como label de métrica e não registre payload, credencial ou PII.

No boot, confira `service`, `version`, `commit`, `stage` e `runtime`. Em imagem publicada,
`SERVICE_VERSION` e `COMMIT_SHA` devem identificar exatamente o artefato.

## Encerramento

`SIGTERM`/`SIGINT` param novas entradas, drenam o Fastify e executam o `Lifecycle` em ordem inversa.
O fluxo é idempotente. `SHUTDOWN_TIMEOUT_MS` deve permanecer menor que o `stop_grace_period` do
orquestrador; o default local é 10 s contra 15 s no Compose.

No serviço worker, o sinal cancela novas entregas, aguarda handlers em andamento e fecha channel e
conexão. A política de retry/DLQ, o procedimento de replay e a composição obrigatória estão em
[`docs/padroes/09-mensageria.md`](padroes/09-mensageria.md).

## Diagnóstico de incidente

1. Confirme impacto, versão/commit e request ID; diferencie liveness de readiness.
2. Identifique qual probe ficou `down` e procure o evento correlacionado nos logs.
3. Diferencie falha do serviço, dependência, dado inválido e saturação.
4. Mitigue com rollback, redução de concorrência ou isolamento; não faça retry indiscriminado.
5. Registre timeline, causa, correção e ação preventiva sem culpar pessoas.

Para incidentes assíncronos, confira `message.dead_lettered`, `message.retry_scheduled`,
`correlationId`, tentativa e crescimento da DLQ. Não republique antes de validar versão e
idempotência do handler.

Métricas, traces, dashboards, alertas, retenção e SLO só são considerados ativos depois que os
respectivos adapters e a topologia forem decididos e validados; este template não simula essa evidência.

## Aviso de vulnerabilidade em dependência

Rode `pnpm audit:deps`. O relatório traz o pacote, o caminho até ele, o identificador do aviso e a
versão corrigida. Se existe correção, atualize — quando o pacote é transitório, suba o pacote
direto que o arrasta. Se não existe, decida se o código afetado é alcançável pela composição
deste serviço e registre uma exceção datada em `.supply-chain.json`, ou segure a entrega.

Não remova o passo de auditoria para destravar uma entrega. A regra está em
[`docs/padroes/08-seguranca.md`](padroes/08-seguranca.md); o formato da exceção é este:

```json
{
  "exceptions": [
    {
      "id": "GHSA-xxxx-yyyy-zzzz",
      "reason": "Sem correção publicada. O caminho afetado não é alcançável pela nossa composição.",
      "expires": "2026-10-01"
    }
  ]
}
```

`id`, `reason` e `expires` são obrigatórios, e o gate falha com exceção expirada, sem motivo ou com
data inválida — mesmo sem vulnerabilidade nova. É intencional: a supressão volta à mesa por decurso de
prazo, não porque alguém lembrou. Escolha um prazo curto o bastante para a próxima revisão ser real.

`.supply-chain.json` é o único lugar de supressão. Não use `audit.ignore` do pnpm: duas fontes de
verdade significam que uma está desatualizada e ninguém sabe qual.

`pnpm sbom:generate` grava `sbom.cdx.json` em CycloneDX a partir do lockfile, e o CI o publica como
artefato. O SBOM não é gate: ele existe para responder rápido "este serviço usa o pacote comprometido?"
durante um incidente, que é quando ninguém quer descobrir a resposta na mão.

## Aviso de vulnerabilidade na imagem

Rode `pnpm audit:image` sobre a imagem construída. O gate só falha por aviso que tenha correção
publicada; nesse caso, atualize a imagem base ou o pacote apontado. Aviso de sistema operacional sem
correção aparece no relatório e não bloqueia — acompanhe no próximo build da base.

O inventário de licenças fica em `image-licenses.json`, publicado como artefato de cada build.

## Seguir um fluxo entre servicos

Todo log traz `correlationId` e, com telemetria ligada, tambem os identificadores de trace. Busque
pelo primeiro para acompanhar a intencao de negocio de ponta a ponta, inclusive por sistemas que
nao emitem trace. O procedimento e a distincao entre os identificadores estao em
[`docs/padroes/10-observabilidade.md`](padroes/10-observabilidade.md).

## Rota respondendo 403 inesperadamente

A autorizacao e negada por omissao: rota que nao declara quem pode chama-la responde 403. Verifique
se a rota declara `authorization` (Node) ou `dependencies=[Depends(...)]` (Python). Rota
deliberadamente aberta precisa de `PUBLIC` explicito. O gate de arquitetura reprova a omissao
antes do deploy.

## Resumo mensal do pavimento

As rotas leem um resumo na base própria (`DATABASE_URL`), gravado a partir da origem
(`SOURCE_DATABASE_URL`) quando o usuário pede, em `POST /v1/pavement/refresh`. Nada se atualiza sozinho. As
decisões estão nas ADRs [0005](adr/0005-base-propria-com-resumo-mensal.md) e
[0006](adr/0006-atualizacao-a-pedido-do-usuario.md).

**Primeira instalação**

1. Crie o banco próprio e um usuário com permissão de escrita nele.
2. Rode `pnpm db:migrate` com `DATABASE_URL` apontando para ele. Nunca para a origem.
3. Faça a primeira carga pelo comando, que não depende do prazo do proxy. Ela traz todo o histórico:
   `docker compose run --rm job dist/composition/run-job.js pavement.refresh-summary`.

**Diagnóstico**

| Sintoma | O que verificar |
| --- | --- |
| `/months` e `/divisions` vêm vazias, e as outras rotas respondem 404 `NO_PAVEMENT_DATA` | a primeira carga nunca terminou com sucesso |
| O mês novo não aparece | se alguém pediu a atualização. A resposta dela e, no comando, o log `pavement.summary_refreshed` lista os meses carregados |
| `empty_months` na resposta, ou aviso `pavement.source_month_empty` | a origem anuncia o mês, mas ele não tem trechos, ou `data_filtro` não é dia 1º |
| 409 `MONTH_LOAD_MISMATCH` | a origem mudou durante a leitura; rode de novo. Se repetir, investigue antes de forçar |
| 409 `REFRESH_IN_PROGRESS` | outra atualização está em andamento. O bloqueio de uma interrompida expira em 15 min |
| 503 `DEPENDENCY_UNAVAILABLE` | `SOURCE_DATABASE_URL` ausente, ou origem fora do ar: teste a mesma URL com `psql` |
| O serviço não sobe e cita `DATABASE_URL` | a URL da origem ficou na variável antiga: mova para `SOURCE_DATABASE_URL` |

No comando, `--month=AAAA-MM` recarrega um mês, e `--all` refaz tudo, o que é necessário se a tradução de `cor` mudar no código. A falha em um mês não desfaz os já carregados.
