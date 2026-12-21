# Camadas e comunicação

## Definição

Dentro de cada módulo, o desenho é **Ports and Adapters**: a regra no centro, o mundo nas bordas, e
**toda dependência aponta para dentro.** Quem sabe de protocolo pode conhecer a regra de negócio; a
regra de negócio nunca conhece o protocolo.

| Camada | Onde | Responsabilidade | Pode importar |
| --- | --- | --- | --- |
| Domínio | `modules/<m>/domain/` | Entidades, value objects, portas, eventos e erros: a regra pura | o próprio `domain/` e `core/` |
| Aplicação | `modules/<m>/application/` | **Os casos de uso**, um por arquivo: a porta de entrada do módulo | `domain/` do módulo e `core/` |
| Adapter de entrada | `modules/<m>/adapters/inbound/<canal>/` | Validar o DTO, converter, chamar **um** caso de uso, converter de volta | `application/`, `domain/`, `core/`, os contratos dos serviços em `apps/` |
| Adapter de saída | `modules/<m>/adapters/outbound/<sistema>/` | Implementar uma porta com tecnologia concreta | as portas e tipos do `domain/`, `core/`, `infrastructure/` |
| Montagem | `modules/<m>/<m>.module.ts` | Criar os casos de uso uma vez e entregar os canais | tudo do próprio módulo e `core/` |
| API pública | `modules/<m>/index.ts` | O que outro módulo pode usar: casos de uso e eventos | `application/` (só tipos) e `domain/events/` |
| Serviço | `src/apps/<serviço>/` | Subir o processo, plugar o canal, traduzir erro, aplicar mecânica | `core/`, `infrastructure/`, `apps/` |
| Infraestrutura | `src/infrastructure/` | Peças técnicas compartilhadas | `core/`, `infrastructure/` |
| Composition | `src/composition/` | Escolher o adapter de cada porta e ligar os módulos | **tudo** |

Pacotes de framework e driver (`fastify`, `amqplib`, `pg`, `oracledb`, `mongodb`, `@aws-sdk`, `@prisma`,
e no Python `fastapi`, `aio_pika`, `asyncpg`, `oracledb`, `pymongo`, `boto3`) são proibidos em
`core/`, `domain/` e `application/`.

O composition root é o único lugar do backend que conhece todo mundo. Por isso ele é um arquivo e não
um mecanismo: um grafo de dependências que cabe na tela é um grafo que se audita lendo.

## Problema que resolve

**A regra sobrevive à troca de tecnologia.** Fastify vira outra coisa, Oracle vira outra coisa, o
formato do JSON muda. A regra de negócio não deveria ser reescrita por causa de nenhum dos três — e não
será, se nunca os tiver importado.

**A regra serve a qualquer canal.** O mesmo caso de uso é chamado por uma rota, por um worker e por um
job. Uma regra que mora no controller não é alcançável pelo worker, e vai ser reescrita — com
diferenças sutis, que é o pior resultado possível.

**O teste fica rápido e determinístico.** Caso de uso testado com o adapter de memória roda em
milissegundos e não falha por rede. Um domínio que só se testa com banco de pé é um domínio que, na
prática, tem menos teste.

**O erro fica no lugar certo.** Quando a regra e o SQL moram no mesmo arquivo, um bug de negócio e um
bug de query têm o mesmo sintoma. Separados, o primeiro aparece no teste de caso de uso e o segundo na
suíte de contrato do adapter.

## Quando usar

Em todo código de produção do backend, sem exceção por tamanho. Um backend com um módulo e três rotas
segue a mesma regra que um com nove módulos: é ela que faz o pequeno continuar barato quando crescer.

## Quando NÃO usar

Em script descartável de investigação, migração pontual ou spike que será apagado — desde que viva fora
de `src/` e não seja importado por nada. No instante em que alguém depender dele, ele deixou de ser
descartável e entra na regra.

## Exemplo Node

O caminho de uma entrada, qualquer que seja o canal:

```
requisição / mensagem / evento / horário
 │
 ▼
serviço (apps/)        sobe o processo, autentica, aplica retry/lock/rate limit
 │
 ▼
adapter de entrada     valida o DTO (snake_case), converte para a entrada do caso de uso
 │
 ▼
caso de uso            A REGRA. não sabe que existe HTTP, fila ou cron.
 │
 ▼
porta                  o que o domínio precisa saber do mundo, na língua do módulo
 ▲
 │ implementa
adapter de saída       Oracle, HTTP externo, outro módulo, memória
 ▲
 │ escolhe
composition            liga porta ↔ adapter, uma vez, no boot
```

A montagem do módulo cria os casos de uso **uma vez** e entrega cada canal:

```ts
// src/modules/conecta/conecta.module.ts — a montagem, sem framework
export function createConecta(deps: ConectaDependencies) {
  const usecases = {
    ingestOs: new IngestOsUseCase(deps.osRepository, deps.roadSnapper, deps.eventBus),
  };
  return {
    name: 'conecta',
    usecases,
    http: conectaHttp(usecases),
    workers: conectaWorkers(usecases),
  };
}

// src/composition/modules.ts — escolhe a implementação de cada porta
const conecta = createConecta({
  osRepository: new OsRepositoryOracle(core.database),
  roadSnapper: new RoadSnapperOsrm(core.environment.OSRM_URL),
  eventBus: core.eventBus,
});
```

Repare na divisão: **o composition root escolhe qual implementação entra; a montagem monta o resto; o
serviço pluga.** É essa separação que permite trocar o adapter real pelo de memória em `STAGE=TEST` sem
tocar em nenhum módulo. Ver `07-persistencia.md`.

A entrada recebe só o caso de uso que usa, e não decide nada:

```ts
// adapters/inbound/http/receive-os/receive-os.controller.ts
export function receiveOsController(usecases: Pick<ConectaUseCases, 'ingestOs'>) {
  return defineRoute({
    name: 'conecta.receive-os',
    method: 'POST',
    path: '/v1/os',
    authorization: AUTHENTICATED,
    schema: { body: receiveOsRequest, response: { 202: receiveOsResponse } },
    async handle(request) {
      const output = await usecases.ingestOs.execute(toIngestOsInput(request.body));
      return { status: 202, body: toReceiveOsResponse(output) };
    },
  });
}
```

O worker que reage a uma fila é o mesmo desenho, com o DTO do payload no lugar do DTO da requisição. O
retry, a DLQ, o timeout e a idempotência são do serviço worker; o worker do módulo só traduz.

## Exemplo Python

Mesma regra, convenções da linguagem: `conecta_module.py` com `create_conecta(deps)` devolvendo uma
dataclass com os casos de uso e os canais, e o composition root (`composition/modules.py`) convertendo
cada montagem com `ModuleDefinition.of(...)`. A entrada declara num `Protocol` o caso de uso que usa:

```python
class _UseCases(Protocol):
    @property
    def ingest_os(self) -> IngestOsUseCase: ...


def receive_os_controller(usecases: _UseCases) -> HttpRoute[None, None, ReceiveOsRequest]:
    async def handle(request: HttpRequest[None, None, ReceiveOsRequest]) -> HttpResponse:
        output = await usecases.ingest_os.execute(to_ingest_os_input(request.body))
        return HttpResponse(status=202, body=to_receive_os_response(output))

    return HttpRoute[None, None, ReceiveOsRequest](
        name="conecta.receive-os", method="POST", path="/v1/os",
        authorization=AUTHENTICATED, body=ReceiveOsRequest,
        response=ReceiveOsResponse, status=202, handle=handle,
    )
```

### Quem vê qual tipo de dado

```
JSON / mensagem / argumentos ──► DTO (snake_case)        só em adapters/inbound
                                     │ o ponto de entrada converte
                                     ▼
                                 entrada do caso de uso   application/
                                     ▼
                                 entidades e VOs          domain/
                                     │ a porta recebe e devolve tipos do domínio
                                     ▼
                                 linha do banco, resposta só em adapters/outbound
                                 de API externa
```

### Como dois módulos conversam

**Antes de tudo: se mudam juntos, são o mesmo módulo.** Duas entidades que participam da mesma regra
("não pode X se Y") ou que são gravadas na mesma transação pertencem ao mesmo módulo. Nenhuma das formas
abaixo conserta uma fronteira errada.

| Situação | Forma |
| --- | --- |
| Precisa só saber a qual outro pertence | **referência por identificador** |
| Precisa de um dado ou de uma decisão do outro, agora | **porta + adapter para a API pública do outro** |
| Reage a algo que aconteceu no outro | **evento** |
| Uma decisão envolve dois contextos e não é de nenhum | **módulo coordenador** |

**Referência por identificador.** A frota guarda `diretoriaId`, não um objeto `Diretoria`. É a forma
mais comum, e resolve a maior parte do "uma depende da outra".

**Porta + adapter.** O módulo que pergunta declara a porta no próprio domínio, na própria língua
(`frotas/domain/ports/diretoria-lookup.port.ts`). O adapter mora em `frotas/adapters/outbound/modules/`
e chama a API pública do outro (`modules/diretorias/index.ts`); o composition root entrega a ele o caso
de uso de `diretorias`. O domínio de `frotas` nunca sabe que `diretorias` existe, e se `diretorias`
virar outro backend, só o adapter muda. Dependência síncrona em ciclo é proibida.

**Evento.** O publicador anuncia um fato pelo `event-bus` do core, com nome no passado
(`conecta.os-enriched`); quem assina reage num worker com fonte `event`. A entrega durável passa pelo
outbox (`09-mensageria.md`), e todo assinante é idempotente.

**Módulo coordenador.** Quando a decisão envolve dois contextos e tem estado, regra ou histórico
próprio, ela é um terceiro módulo, que pergunta aos dois por portas, reage aos eventos dos dois e
publica o próprio. A direção é sempre do coordenador para os coordenados, e não surge ciclo. A pergunta
que separa os casos é: **de quem é a decisão?**

**Proibido:** importar de outro módulo qualquer coisa que não seja a API pública; receber entidade de
outro módulo; ler as tabelas que outro módulo grava como forma de integração.

## Custo e impacto

A separação cobra indireção: ler um fluxo do começo ao fim exige abrir o controller, o DTO, o caso de
uso, a porta e o adapter, e uma mudança trivial pode tocar três deles. Em troca, uma mudança de
tecnologia toca só o adapter, a regra tem teste que roda em milissegundos, e um canal novo para a mesma
regra é um arquivo de entrada, não uma regra reescrita.

Aceitar esse custo é uma escolha consciente: em código que muda uma vez e morre, ele não se paga. Em
código que um time mantém por anos, se paga na primeira troca de banco ou no primeiro worker.

## Antipadrão

**Controller ou worker com regra de negócio.** Se a entrada tem `if` que decide algo do domínio,
consulta repositório ou monta cálculo, o que cresceu era caso de uso. Entrada não decide nada.

**Caso de uso chamando outro caso de uso de outro módulo por import.** É a fronteira entre módulos
furada pelo lado de dentro. Declare uma porta.

**Caso de uso importando o objeto de requisição.** No instante em que a regra conhece `FastifyRequest`,
o worker não consegue mais reusá-la.

**Adapter devolvendo a linha do driver.** O formato do armazenamento vaza para o domínio inteiro.

**Utilitário técnico em `domain/` ou `application/`.** Lock, cache, retry, paginação, conversão de
geometria: o que o caso de uso usa vira porta em `core/contracts/` com implementação em
`infrastructure/`; o que só a borda HTTP usa mora em `apps/api/`.

## Teste ou gate que fiscaliza

`check-architecture` roda em todo PR e reprova:

- **pasta ou sufixo fora da estrutura** do módulo (ADR 0016);
- **import fora da matriz** da tabela acima, inclusive pacote de framework ou driver em `core/`,
  `domain/` e `application/`;
- **import do interior de outro módulo** — só a API pública, e só em `adapters/outbound/modules/` ou num
  worker;
- **ciclo entre módulos**;
- **entrada fora do registro** do canal — uma entrada fora do registro nunca roda;
- **canal sem o serviço** correspondente (`workers/` num backend sem worker);
- **placeholders de scaffold** não resolvidos;
- **portas com nome de CRUD** — `create`, `update`, `delete`, `findAll`;
- **rotas sem autorização declarada** — use `PUBLIC` quando for deliberadamente aberta. Rota sem
  declaração é negada em runtime; o gate existe para você descobrir no build, não num 403 em
  homologação.

Toda violação diz o arquivo, a regra e o que fazer no lugar.

## ADR e referências

- ADR 0016 da factory — Ports and Adapters dentro do módulo
- ADR 0018 da factory — comunicação entre módulos
- ADR 0021 da factory — gate de arquitetura e scaffold
- `docs/adr-template/0006-http-contracts.md` — contratos HTTP
- `01-arquitetura.md`, `03-core.md`, `04-convencoes.md`, `09-mensageria.md`
