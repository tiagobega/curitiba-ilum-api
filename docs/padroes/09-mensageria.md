# Mensageria: workers, eventos e outbox

## Definição

Trabalho assíncrono num backend Intelicity tem três formas, e todas chegam ao módulo do mesmo jeito —
por um **worker** no canal `workers` (`01-arquitetura.md`):

| Fonte do worker | O que dispara | Exemplo |
| --- | --- | --- |
| `queue` | mensagem numa fila do broker (RabbitMQ ou SQS), vinda de outro sistema | `{ queue: 'conecta.os-received' }` |
| `event` | um evento publicado por um módulo deste backend | `{ event: 'conecta.os-enriched' }` |
| `poll` | um intervalo, para consultar algo que não avisa | `{ poll: { everyMs: 60_000 } }` |

O serviço worker é dono de toda a mecânica: conexão, prefetch, retry com atraso, DLQ, timeout,
drenagem no shutdown, correlação e idempotência. O worker do módulo recebe um payload já validado e
chama um caso de uso.

Quatro elementos são obrigatórios em toda mensagem que atravessa o broker:

**Envelope canônico.** Toda mensagem tem a mesma casca: identificador único, tipo, versão, instante do
fato e correlação. O payload é o conteúdo; o envelope é o que permite deduplicar, rotear, versionar e
rastrear sem abrir o payload.

**Publicação confirmada.** O publicador só considera entregue o que o broker aceitou: publisher confirms
no RabbitMQ, o retorno do `SendMessage` no SQS. Publicar sem confirmação é `fire and forget` com
aparência de garantia.

**Retry limitado e DLQ.** Falha transitória (`DependencyUnavailableError`, `TooManyRequestsError`,
queda de conexão) é tentada de novo, um número finito de vezes, com atraso. O resto — payload inválido,
regra violada, erro desconhecido — vai para a dead letter queue, onde uma pessoa decide. Ver
`05-erros.md`.

**Idempotência no assinante.** A mesma mensagem pode chegar duas vezes. Isso não é defeito do broker, é
a natureza de entrega `at-least-once` — e o assinante precisa ser correto sob repetição.

### Evento e outbox

Um módulo anuncia um fato pela porta `event-bus` do core. Dentro de uma unidade de trabalho
(`07-persistencia.md`), publicar **não envia nada**: grava o evento na tabela `platform_outbox`, na
mesma transação do estado. Ou os dois existem depois do commit, ou nenhum.

O relay lê o outbox e entrega cada evento:

- com `messaging: rabbitmq`, na exchange de tópico `<backend>.events`, com o nome do evento como
  routing key; cada worker assinante tem a própria fila, com retry e DLQ;
- com `messaging: sqs`, na fila que `SQS_QUEUES` configura para o nome do evento. Não há exchange nem
  fan-out: um evento, uma fila, um assinante. Evento sem fila configurada fica pendente no outbox, em
  voz alta, e sai quando a rota existir. O boot valida o catálogo inteiro e recusa assinantes
  distintos na mesma rota ou URL, mesmo quando cada processo seleciona só um deles. Réplicas do
  mesmo assinante em processos separados podem disputar a fila;
- com `messaging: none`, aos assinantes do mesmo processo.

O expurgo apaga os eventos publicados há mais de `OUTBOX_RETENTION_DAYS` (padrão 7). Com SQS, a API
é dona do relay e do expurgo diário, mesmo com worker; ela tenta entregar após o commit e inicia os
dois ciclos no boot. Sem API selecionada, o processo worker SQS assume ambos os ciclos, sem exigir
serviço job; num backend só de jobs, o expurgo continua disponível como `platform.outbox-purge`.
Sem SQS e sem serviço worker, o relay também roda na API; com worker e RabbitMQ,
ele é o worker `platform.outbox-relay`. Fora do perfil SQS, o expurgo é o job
`platform.outbox-purge`. Job e Lambda entregam o que publicaram antes de terminar.

### O outbox é opcional

O outbox durável nasce **desligado** (`OUTBOX_ENABLED=false`, ADR 0023 da factory). Desligado, o evento
é entregue em memória, depois do commit, sem garantia de entrega se o processo cair; não há relay, e
nenhuma tabela da plataforma é consultada. Um backend que não publica evento — uma API de leitura, por
exemplo — fica assim e não precisa de tabela nenhuma.

Ligue (`OUTBOX_ENABLED=true` no `.env` de cada ambiente, depois de criar as tabelas de
`07-persistencia.md`) quando:

- um módulo precisa que outro reaja a um fato **mesmo se o processo cair** entre gravar e anunciar; ou
- existe worker que assina evento. Com persistência, o evento só chega a ele pelo outbox, e o worker
  **recusa subir** com o outbox desligado, dizendo como ligar.

Reação local e não crítica (atualizar um cache, registrar uma métrica) não precisa dele.

## Problema que resolve

O evento existe para desacoplar quando o outro lado **não precisa acontecer agora nem falhar junto**.
Esse é o critério, e é o único: se a operação só está correta quando as duas partes acontecem, isso é
uma transação, não um evento.

O outbox resolve o problema da escrita dupla: "gravar e depois publicar" falha no meio — o estado grava
e o evento se perde, ou o evento sai e o estado não grava. Com o outbox, a publicação é parte da mesma
transação, e o relay garante que o que foi gravado sai.

O envelope canônico resolve o problema de contrato: sem ele, cada produtor inventa a própria estrutura,
e cada consumidor aprende a estrutura de cada produtor. Com quatro produtores e quatro consumidores,
são dezesseis acordos implícitos.

Retry com DLQ resolve o problema de falha: sem eles, ou a mensagem é descartada — perdendo trabalho em
silêncio — ou volta imediatamente para a fila, o que produz laço apertado que consome o broker e não
deixa nada acontecer.

## Quando usar

Evento: quando a reação não precisa acontecer dentro da transação de quem publica, e quando o
publicador não precisa saber quem reage. Vale entre módulos do mesmo backend e para fora dele.

Fila: quando outro sistema entrega trabalho para este backend.

Polling: quando a fonte não avisa — uma API de parceiro, uma tabela de outro sistema.

## Quando NÃO usar

**Quando você precisa da resposta.** Se o fluxo trava esperando o resultado, é uma porta com adapter
para a API pública do outro módulo (`02-camadas-e-comunicacao.md`). Evento com resposta por outra fila
é RPC malfeito.

**Quando as duas escritas precisam ser atômicas dentro do mesmo módulo.** Isso é uma unidade de
trabalho, não um evento.

**Entrega em memória para o que não pode se perder.** O composition pode entregar um evento só no
processo, depois do commit, para reação local e não crítica (atualizar cache, registrar métrica). Se o
processo cair, o evento se perde. O padrão é o outbox.

## Exemplo Node

O evento, declarado no módulo que o publica:

```ts
// src/modules/conecta/domain/events/os-enriched.event.ts
export const OS_ENRICHED_EVENT = 'conecta.os-enriched';
export type OsEnrichedPayload = Readonly<{ os_id: string; segmento_id: string }>;
```

Publicado na mesma transação do estado:

```ts
await this.unitOfWork.run(async () => {
  await this.osRepository.save(os);
  await this.eventBus.publish(createEvent({ name: OS_ENRICHED_EVENT, version: 1, payload }, ports));
});
```

E assinado num worker de outro módulo, que valida o payload com o próprio DTO:

```ts
// src/modules/notificacao/adapters/inbound/workers/on-os-enriched/on-os-enriched.worker.ts
defineWorker({
  name: 'notificacao.on-os-enriched',
  source: { event: 'conecta.os-enriched' },
  payload: onOsEnrichedPayload,                   // o assinante decide como lê
  handle: (payload) => usecases.notifyTeam.execute(toNotifyTeamInput(payload)),
});
```

O envelope que viaja no broker:

```ts
{
  id: '018f2a...',                    // único; é a chave de deduplicação
  type: 'conecta.os-enriched',
  version: 1,
  occurred_at: '2026-09-03T12:00:00.000Z',
  correlation_id: 'abc-123',          // herdado do fluxo, não gerado aqui
  payload: { os_id: '...', segmento_id: '...' },
}
```

O serviço worker executa cada assinante de evento **dentro de uma unidade de trabalho** e registra a
chave de idempotência (`<worker>:<event.id>`) nela. Se o efeito falhar, a chave não fica, e a
reentrega processa de novo; se a chave já existir, o evento é confirmado sem executar nada. Um worker
pode declarar uma chave natural do negócio no lugar.

Essa unidade de trabalho envolve o handler inteiro, e um `unitOfWork.run` aberto pelo caso de uso
**entra nela**, em vez de abrir outra. Para um handler que lê e grava numa transação curta, é o que se
quer. Para um handler que chama serviço externo ou avança em etapas, não: a conexão do banco fica presa
durante a chamada, e uma falha na última etapa desfaz as que já tinham terminado. Esse worker declara
`idempotency: 'handler'` (ADR 0030 da factory):

```ts
defineWorker({
  name: 'compatibilizacao.process-os',
  source: { event: 'conecta.os-received' },
  idempotency: 'handler',                         // o caso de uso garante; a plataforma não envolve
  payload: osReceivedPayload,
  handle: (payload) => usecases.processOs.execute(toProcessOsInput(payload)),
});
```

O serviço worker então não abre unidade de trabalho nem grava chave: entrega toda mensagem, repetida
ou não, ao handler. A idempotência passa a ser do módulo, e ele precisa provar três coisas:

- **unicidade de negócio no banco**: uma constraint que recusa o efeito duplicado (uma execução por
  OS, um resultado por etapa), não uma consulta antes de gravar;
- **transações curtas abertas pelo caso de uso**, cada uma com o efeito e o registro de que ele
  aconteceu, e nenhuma aberta durante a chamada externa;
- **repetição testada**: a mesma mensagem duas vezes, e a reentrega depois de uma falha no meio,
  produzem o mesmo estado que uma entrega só.

`idempotency: 'handler'` não aceita `idempotencyKey`: a chave é da plataforma.

## Exemplo Python

Mesma estrutura com `aio-pika`: o evento em `domain/events/os_enriched_event.py`, publicado por
`create_event(...)` dentro de `unit_of_work.run(...)`, e o worker declarado com
`WorkerDefinition(name=..., source=EventSource(event="conecta.os-enriched"), payload=..., handle=...)`. O handler dono da idempotência declara `idempotency="handler"`.

## Custo e impacto

Assíncrono troca latência por acoplamento, e cobra em depuração: um fluxo que atravessa fila não aparece
inteiro em nenhum log local. É por isso que o `correlation_id` viaja no envelope — ele é o que costura a
requisição HTTP que originou tudo com o trabalho que aconteceu depois. Ver `10-observabilidade.md`.

O outbox cobra uma tabela, uma escrita a mais por evento e um processo de relay. A idempotência durável
cobra outra tabela e outra escrita por mensagem. Não há atalho: idempotência com memória local funciona
até a segunda réplica subir.

A ordem entre eventos não é garantida. O assinante não pode depender dela.

## Antipadrão

**Alegar entrega exatamente uma vez.** Não existe. O que existe é `at-least-once` mais um assinante
idempotente.

**Publicar direto no broker de dentro do caso de uso.** O caso de uso conhece o broker, e a escrita
dupla volta. Publique pelo `event-bus`.

**Idempotência com memória local.** `Set` no processo. Quebra com duas réplicas, e quebra em todo
restart.

**Requeue imediato em falha de handler.** Produz laço apertado, satura o broker e impede qualquer outra
mensagem de ser processada. O serviço worker já usa atraso e teto; não contorne.

**Chamada externa dentro da idempotência da plataforma.** O assinante de evento que chama uma API ou
avança em etapas segura uma conexão durante a rede, e perde o que terminou quando a última etapa falha.
Declare `idempotency: 'handler'` e prove a idempotência no módulo.

**Logar o payload.** É onde o dado sensível de um sistema inteiro passa. Logue o `id` e o `type`.

**Entidade no payload.** O assinante passa a depender do interior do publicador. Payload é tipo
simples.

**Evento com nome de comando.** `conecta.enrich-os` é uma ordem, não um fato. Quem publica anuncia o
que aconteceu; quem assina decide o que fazer.

**`ack` antes de processar.** Confirma o recebimento e perde o trabalho se o processamento falhar.

### SQS (somente Node)

O SQS segue a mesma política que o RabbitMQ, sobre o que a fila já faz sozinha:

- **A fila é Standard**: pode duplicar e entregar fora de ordem. Todo assinante é idempotente.
- **`DeleteMessage` só depois da conclusão.** Antes disso a mensagem fica na fila, invisível. O
  consumidor renova a visibilidade enquanto o handler roda, então um handler lento não recebe a
  própria mensagem de volta.
- **Falha do momento** volta com atraso crescente (`SQS_RETRY_DELAY_SECONDS`, dobrado a cada entrega,
  até `SQS_MAX_RETRY_DELAY_SECONDS`). **Falha permanente e envelope inválido** não são apagados nem
  renovados: reaparecem ao fim da visibilidade e, ao esgotar o `maxReceiveCount` da fila, o próprio SQS
  os move para a DLQ. A aplicação não escreve na DLQ, então só precisa de permissão na fila principal.
- **O corpo vai até 1 MiB.** Mande no evento o que o assinante precisa e referencie o resto por id.
- **Credenciais** vêm da cadeia do SDK (perfil, papel ou variáveis). Nenhuma passa por este código.
- **Timeout de recebimento** registra a falha e tenta novamente com backoff. Só o sinal de shutdown
  encerra o consumidor; uma interrupção de rede não o deixa parado até reiniciar o processo.

### Mais de um broker (somente Node)

O `messaging` é o broker dos eventos e das filas que não dizem o broker. Quando outro sistema entrega
trabalho por um broker diferente, ele entra como **broker extra de filas** (`queue_brokers`, ADR 0029
da factory), só para os workers de fonte `queue` que o nomeiam:

```ts
source: { queue: 'fiscalizacao.captura', broker: 'rabbitmq' }
```

O broker extra não leva evento nem publica: os eventos continuam no outbox do `messaging`. Adicione com
`intelicity backend add messaging <broker> --queues-only`. Uma fila de broker que o backend não tem
recusa o boot do worker, dizendo como adicionar.

## Teste ou gate que fiscaliza

O template traz teste de integração do RabbitMQ (`RUN_RABBITMQ_INTEGRATION=1`): falha transitória
chegando à segunda tentativa, payload inválido indo para a DLQ, drenagem no shutdown e um evento
publicado chegando à fila do assinante. O adaptador de SQS traz testes de unidade com uma fila em
memória: apagar só depois do handler, atraso crescente com teto, renovação da visibilidade, limite de
concorrência, recuperação de timeout e parada do long polling. O contrato com ElasticMQ
(`RUN_SQS_INTEGRATION=1`, `SQS_ENDPOINT` local) executa entrega, retry, redrive para DLQ e shutdown
contra o SDK real, na matriz SQS do CI junto ao quality completo. Traz também a suíte de contrato do
outbox e da idempotência por engine, incluindo Oracle real nos dois runtimes.

O boot recusa um worker de fila num backend sem broker, e o gate reprova o canal `workers/` num backend
sem serviço worker.

Não há gate que impeça logar payload — é revisão.

## ADR e referências

- ADR 0018 da factory — comunicação entre módulos e contrato de evento
- ADR 0019 da factory — o serviço worker e as fontes
- ADR 0020 da factory — transação e outbox
- ADR 0025 da factory — transporte de mensagens com o Amazon SQS
- `docs/adr-template/0003-async-reliability.md` — confiabilidade assíncrona
- `05-erros.md`, `07-persistencia.md`, `10-observabilidade.md`
