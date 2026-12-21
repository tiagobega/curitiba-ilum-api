# Observabilidade

## Definição

Quatro capacidades, e elas respondem perguntas diferentes:

| Capacidade | Responde | Existe sempre? |
| --- | --- | --- |
| **Log estruturado** | O que aconteceu nesta execução? | sim |
| **Correlação** | Quais linhas pertencem à mesma requisição? | sim |
| **Liveness / readiness** | O processo está vivo? Pode receber tráfego? | sim |
| **Traces e métricas** | Onde o tempo foi gasto, entre serviços? | quando há coletor |

As três primeiras funcionam sozinhas, num serviço só, sem nenhuma infraestrutura externa. A quarta
depende de um coletor configurado.

**`correlation_id` e `trace_id` não são a mesma coisa e nunca devem ser unificados.** O `correlation_id`
identifica uma requisição de negócio e pode vir de fora — um parceiro manda o dele, e você o preserva. O
`trace_id` identifica uma execução distribuída e é gerado pela instrumentação. Unificar os dois quebra
no dia em que o parceiro mandar um identificador que não é um trace id válido.

## Problema que resolve

**Correlação** resolve o problema mais banal e mais frequente do suporte: "deu erro às 14h". Sem ela,
há quatrocentas linhas de trinta requisições intercaladas e nenhuma forma de saber quais são da pessoa
que reclamou. Com ela, um filtro resolve.

**Readiness real** resolve o problema do processo que subiu mas não funciona: o load balancer manda
tráfego para uma instância cujo banco não conectou, e o usuário recebe erro que o deploy considerou
bem-sucedido.

**Log estruturado** resolve o problema de buscar: texto livre não se filtra por campo, e o log só é útil
quando se consegue perguntar a ele.

## Quando usar

Log, correlação, liveness e readiness: em todo backend, desde o primeiro dia. O custo é próximo de zero
porque já está implementado no template.

Traces e métricas: quando houver coletor configurado e quando houver mais de um serviço envolvido no
fluxo que você precisa entender.

## Quando NÃO usar

**Não instrumente o que você não vai olhar.** Métrica com cardinalidade alta — rótulo com id de usuário,
com id de device, com caminho não normalizado — custa dinheiro e desempenho no backend de telemetria, e
raramente é consultada.

**Não use rota não normalizada em sinal operacional.** `/geobox/routes/7` cria uma série por device.
O nome certo é `/geobox/routes/:device_id`.

**Não logue em nível `info` dentro de laço.** Um `info` por item processado transforma um job de
cinquenta mil linhas em cinquenta mil linhas de log que ninguém lê e que custam armazenamento.

## Exemplo Node

A correlação é **herdada do contexto de execução, nunca passada à mão**. Quem entra no contexto é o
serviço, na borda: a api por requisição, o worker por entrega, o job por execução. Quem lê o contexto é
o logger e o `event-bus`, que grava a correlação no evento.

Junto da correlação, o serviço grava no contexto **o nome da entrada** (`<módulo>.<entrada>`), e todo
log e toda métrica emitidos durante a execução levam o campo `entry`. É ele que responde "qual worker
está falhando" sem abrir código: `entry = conecta.on-os-enriched`, não "o processo worker-2".

```ts
// a borda entra no contexto — uma vez, por requisição
const correlationId = request.headers['x-request-id'] ?? generateId()
return correlationContext.run(correlationId, () => handler(request, reply))

// qualquer lugar, sem receber o id por parâmetro
logger.info('rota calculada', { device_id, point_count })
// → { level:'info', msg:'rota calculada', correlation_id:'abc-123', entry:'geobox.get-route', device_id:7 }
```

O `x-request-id` recebido é preservado e devolvido na resposta. Não gere um novo quando já veio um: o
que veio é o que o chamador tem nos logs dele.

Readiness que checa de verdade:

```ts
// liveness: nunca faz I/O. só responde que o processo está de pé.
app.get('/health/live', () => ({ status: 'ok' }))

// readiness: checa cada dependência obrigatória, com timeout curto
app.get('/health/ready', async () => {
  const probes = await readiness.checkAll()      // 503 se qualquer uma falhar
  return probes
})
```

Quando o composition root abre uma dependência obrigatória, ele registra **na mesma mudança** a probe de
readiness e o callback de shutdown. Um sem o outro é meio caminho.

## Exemplo Python

Mesma semântica: `contextvars` para o contexto de correlação e de entrada, preenchido pelo
middleware do FastAPI, pelo worker e pelo job, `structlog` lendo do contexto, e as probes registradas no `lifespan` junto do `Lifecycle`.

## Custo e impacto

Log, correlação e readiness custam praticamente nada — estão implementados e testados no template.

OpenTelemetry custa: são nove pacotes no manifesto, tempo de inicialização e um coletor para receber — e por isso ele é selecionável no bootstrap. O
retorno aparece quando existe mais de um serviço no caminho de uma requisição, e é pequeno num backend
único sem coletor configurado.

Métrica de alta cardinalidade custa dinheiro de forma não óbvia e cresce sozinha. É o item de
observabilidade que mais surpreende na fatura.

## Antipadrão

**Unificar `correlation_id` com `trace_id`.** Quebra quando um parceiro manda o próprio identificador.

**Passar o `correlationId` por parâmetro** em cada função até o fundo da pilha. Ele mora no contexto de
execução exatamente para não poluir a assinatura de código de negócio.

**Readiness que retorna sucesso sem checar.** É pior que não ter readiness: dá confiança falsa ao
deploy e ao load balancer.

**Liveness fazendo I/O.** Uma consulta ao banco no `/health/live` derruba o processo quando o banco
oscila — e reiniciar o processo não conserta o banco.

**Gerar um `x-request-id` novo quando já veio um.** Corta a rastreabilidade exatamente na fronteira em
que ela mais importa.

**Logar objeto inteiro.** A redação do logger cobre o que ela conhece; ver `08-seguranca.md`.

**Rota não normalizada em métrica ou log operacional.** Explosão de cardinalidade.

**Contar negócio a partir do log.** Gráfico ou alerta feito com LogQL sobre um evento de log quebra
calado quando alguém renomeia um campo, depende da retenção do Loki e custa caro para consultar. Número
de negócio é métrica: uma porta `<nome>-metrics` no módulo, com adapter OpenTelemetry, prefixo do
projeto e rótulos de vocabulário fechado. O log serve para investigar um caso, e a métrica, para
contar.

**Alerta sem dono nem canal.** Uma regra sem `source` e `notify` fixos é avaliada e aparece no
`/alerts`, mas o Alertmanager não sabe para quem nem por onde mandar. `sum(...)` perde os rótulos das
séries: declare-os na regra.

## Teste ou gate que fiscaliza

O template traz teste do contexto de correlação e teste de readiness, incluindo o caso em que uma probe
retorna `down` e o endpoint responde `503`.

Não há gate que impeça readiness falso nem cardinalidade alta. O critério de revisão é direto: **toda
dependência obrigatória aberta na composição registra probe e shutdown na mesma mudança.**

### Alertas

Com a observabilidade da stack (`observability: stack`, ou `intelicity backend add observability
stack`), o backend nasce com `observability/`:

- **o agente Alloy** (`config.alloy`), no profile `observability` do compose, só em produção;
- **as regras padrão** (`<source>.rules.yml`), escolhidas pelo que o backend tem: servidor fora, disco,
  API não pronta por dentro e por fora, 5xx, worker falhando, job que falhou e job sem sucesso;
- **os testes delas** (`tests/<source>.test.yml`, com `promtool`).

Toda regra declara `source` (o projeto, que liga o alerta ao destinatário), `severity` (`critical` ou
`warning`) e `notify` (`email`, `teams` ou `email,teams`). Quem entrega é o Alertmanager da stack
compartilhada; o backend escolhe só o canal de cada alerta. Alertas de negócio vão em
`<source>.negocio.rules.yml`, que o template não toca.

**O gate de alertas** (`pnpm alerts:check` no Node, `tools/check_alerts.py` no Python) reprova regra
sem os três rótulos e regra que cita métrica que o agente não deixa sair. Esse é o alerta mudo: a regra
é válida, a série nunca chega, e ele nunca dispara.

## ADR e referências

- `docs/adr-template/0005-observability.md` — observabilidade
- `docs/adr-template/0002-operational-readiness.md` — prontidão operacional
- ADR 0028 da factory — alertas padrão no backend gerado e a observabilidade da stack
- `08-seguranca.md`, `09-mensageria.md`
