# Glossário

## Definição

O vocabulário da casa. Cada termo tem um significado só, e usar outro nome para o mesmo conceito é erro
de revisão.

**Estrutura**

| Termo | Significado |
| --- | --- |
| **backend** | O repositório. Um contexto delimitado, com um domínio e um dono. É o que `intelicity new backend` cria. |
| **serviço** (ou **host**) | Um tipo de processo que o backend sobe: api, worker, job, websocket, lambda. Sabe rodar processo, não conhece negócio. Mora em `src/apps/`. |
| **módulo** | O que o backend faz. Uma fatia vertical de domínio, em `src/modules/<módulo>/`, com domain, application, adapters, montagem e API pública. |
| **canal** | O tipo de entrada que um módulo oferece: `http`, `workers`, `jobs`, `websocket`. Cada serviço pluga o seu canal de todos os módulos. |
| **entrada** | Uma rota, um worker, um job ou um gateway. Tem nome único `<módulo>.<entrada>`, que é o que se passa para subir um processo e o que aparece no log como `entry`. |
| **contexto delimitado** | O limite dentro do qual uma palavra do negócio tem um significado só. Coincide com o backend. |
| **core** | O vocabulário da empresa (`core/domain`), os contratos técnicos (`core/contracts`) e os erros (`core/errors`). Ver `03-core.md`. |
| **shared kernel** | O nome, na literatura de DDD, para o que o `core/domain` é: um pedaço de modelo que vários módulos compartilham por acordo, e que por isso muda devagar. |
| **monolito modular** | Um código, um domínio, uma transação — e um ou mais serviços. O monolítico é o código, não o processo. |
| **módulo coordenador** | Um módulo que existe para uma decisão que envolve dois outros e não é de nenhum deles. Pergunta aos dois por portas e reage aos eventos dos dois; eles não sabem que ele existe. |

**Peças**

| Termo | Significado |
| --- | --- |
| **porta** | Interface que o domínio declara em linguagem de negócio, dizendo o que precisa do mundo. `.repository` para persistência, `.port` para o resto. Mora em `domain/ports/`. |
| **adapter** | Implementação concreta de algo que o módulo troca com o mundo. Os de entrada (`adapters/inbound/`) traduzem um canal para um caso de uso; os de saída (`adapters/outbound/`) implementam uma porta com tecnologia. |
| **inbound** | Como o mundo chama o módulo: rota, worker, job, gateway. |
| **outbound** | Como o módulo chama o mundo: banco, API externa, outro módulo, memória. |
| **caso de uso** | A regra de negócio de uma intenção, um por arquivo em `application/`. É a porta de entrada do módulo: tudo o que entra chama um caso de uso. |
| **DTO** | O contrato de um canal: corpo e query HTTP, payload de mensagem, argumentos de job, mensagens de websocket. Em snake_case, só em `adapters/inbound/`. |
| **registro** | O arquivo de um canal (`<módulo>.http.ts`, `<módulo>.workers.ts`...), com uma linha por entrada. Entrada fora do registro nunca roda. |
| **montagem** | O `<módulo>.module.ts`: cria os casos de uso uma vez e entrega os canais. Não recebe framework. |
| **API pública** | O `index.ts` (Python: o `__init__.py`) do módulo: o único arquivo que outro módulo importa. Casos de uso e eventos; nunca entidade, porta ou adapter. |
| **composition root** | O único lugar que escolhe a implementação de cada porta e liga os módulos. `src/composition/`. |
| **promoção** | Mover um conceito do módulo para `core/domain/` quando um segundo módulo precisa dele com o mesmo significado. Nunca antes. |
| **entidade** | Objeto de domínio com identidade e invariantes protegidas. Sem setter público. |
| **value object** | Objeto sem identidade, definido pelo valor, que protege uma invariante. |
| **evento** | Um fato que um módulo anuncia, com nome no passado (`conecta.os-enriched`), versão e correlação. |
| **unidade de trabalho** | O trecho de código que roda numa transação. A transação é ambiente: os adapters a encontram sem parâmetro. |
| **outbox** | A tabela onde o evento é gravado na mesma transação do estado, para um relay entregar depois. Garante que o fato gravado é anunciado. |
| **relay** | O worker da plataforma (`platform.outbox-relay`) que lê o outbox e entrega os eventos. |
| **lock** | A garantia de que duas execuções da mesma coisa (um job, uma chave de negócio) não rodam juntas. |

**Processo**

| Termo | Significado |
| --- | --- |
| **doutrina** | Estes documentos. Fonte única na factory, espelhada em `docs/padroes/`, somente leitura no projeto. |
| **spec** | O comportamento acordado de uma funcionalidade, com critérios de aceitação. Vive em `.specs/`. |
| **ADR** | Registro de decisão estrutural cara de reverter. Aceita, não é reescrita. |
| **gate** | Verificação automática que reprova o build. Não se afrouxa para destravar entrega. |
| **stage** | O ambiente: `DEV`, `HOMOLOG`, `PROD` ou `TEST`. |
| **factory** | Este gerador. Mantém o template, a CLI e a doutrina. |
| **golden path** | A implementação de referência executável, em `reference/`. Não é copiada para o projeto. |
| **skill** | Instrução curta e versionada para o agente. Manda e aponta para a doutrina; nunca explica. |

**Operação**

| Termo | Significado |
| --- | --- |
| **correlation id** | Identificador de uma requisição de negócio. Pode vir de fora, é preservado e viaja nos eventos. |
| **trace id** | Identificador de uma execução distribuída, gerado pela instrumentação. **Não é o correlation id.** |
| **liveness** | O processo está de pé? Nunca faz I/O. |
| **readiness** | O processo pode receber tráfego? Checa dependências obrigatórias. |
| **idempotência** | A propriedade de o mesmo efeito acontecer uma vez, mesmo recebendo a mensagem duas. |
| **envelope** | A casca canônica de uma mensagem: id, tipo, versão, instante e correlação. |
| **DLQ** | Dead letter queue. Onde vai a mensagem que esgotou as tentativas, ou que nunca vai dar certo, para decisão humana. |

**Palavras banidas**

| Palavra | Por quê | Use |
| --- | --- | --- |
| **unidade** | Não dizia nada e concorria com "app" e "unit" | serviço |
| **feature** | Usada como sinônimo de módulo e como alias de entidade | módulo |
| **consumer** | Descrevia só a fonte fila; o worker também atende evento e polling | worker |
| **publisher** (como serviço) | Publicar é uma porta do core, não um processo | `event-bus` |
| **delivery** | Nome antigo para os adapters de entrada | adapters de entrada (inbound) |
| **mock** (como implementação) | A implementação em memória é real e passa no contrato | memória (`.memory`) |

## Problema que resolve

Quando a mesma coisa tem três nomes, cada documento usa um, cada pessoa entende o que quer, e a
conversa passa a gastar tempo em desambiguação em vez de decisão.

O caso real que motivou este glossário: "unidade", "app", "unit" e "serviço" descreviam o mesmo
conceito em quatro lugares do repositório, enquanto "módulo" e "feature" descreviam outro — e um dos
dois sentidos de "feature" era, na verdade, entidade.

## Quando usar

Ao escrever documentação, ADR, spec, mensagem de commit ou nome de pasta. E ao revisar: um termo fora do
glossário é comentário de revisão legítimo.

## Quando NÃO usar

**Este glossário não é o lugar do vocabulário do seu domínio.** Device, geobox, percurso, alerta e
instalação são termos do negócio e vivem em `docs/domain.md`, escrito pelo time — a factory não os
conhece e não deve inventá-los. Os conceitos de negócio que vários módulos compartilham moram no
`core/domain` do backend, com o nome que o negócio dá.

Aqui ficam só os termos de arquitetura e processo, que são iguais em todos os backends.

## Exemplo Node

Onde cada termo aparece no filesystem:

```
backend                                          o repositório inteiro
  src/apps/worker/                               um serviço (host)
  src/modules/gps/                               um módulo
    gps.module.ts                                a montagem
    index.ts                                     a API pública
    application/list-gps.usecase.ts              um caso de uso
    domain/ports/gps.repository.ts               uma porta
    domain/events/posicao-registrada.event.ts    um evento
    adapters/inbound/workers/                    um canal
    adapters/inbound/workers/gps.workers.ts      o registro do canal
    adapters/inbound/workers/importar/           uma entrada (gps.importar)
    adapters/outbound/oracle/gps.repository.oracle.ts   um adapter de saída
  src/core/domain/                               o vocabulário da empresa
  src/composition/                               o composition root
```

## Exemplo Python

Idêntico, com `src/<pacote>/` no lugar de `src/` e nomes em `snake_case`: `gps_module.py`,
`__init__.py`, `domain/ports/gps_repository.py`. Os termos não mudam entre runtimes — é esse o ponto.

## Custo e impacto

Vocabulário fixo cobra disciplina em revisão, e cobra reescrita quando um termo muda: a troca de
"consumer" para "worker" na v0.2.0 tocou o questionário, a CLI, os templates e a doutrina.

O retorno é que uma pergunta como "onde ponho isso?" passa a ter resposta curta e sem ambiguidade —
para a pessoa e para o agente, que depende ainda mais do termo exato porque não pode perguntar de novo
com outras palavras.

## Antipadrão

**Inventar sinônimo** porque soa melhor no contexto. Se o termo não serve, mude o glossário por PR na
factory — não localmente, e não só na sua cabeça.

**Usar uma palavra banida.** São resíduo.

**Definir termo de negócio aqui.** Ver "Quando NÃO usar".

**Usar "monolito modular" achando que significa um processo só.** Ver `01-arquitetura.md`.

**Tratar correlation id e trace id como sinônimos.** Ver `10-observabilidade.md`.

## Teste ou gate que fiscaliza

Nenhum para o texto. As palavras banidas são cobradas em revisão.

Para o código, o vocabulário é verificado pela estrutura: o gate de arquitetura só aceita as pastas e os
sufixos que este glossário nomeia, então um `consumers/` ou um `.mock.ts` não passa.

## ADR e referências

- ADR 0011 da factory — vocabulário único e propriedade da documentação
- ADRs 0015 a 0021 da factory — a arquitetura modular
- `01-arquitetura.md`, `02-camadas-e-comunicacao.md`, `03-core.md`, `10-observabilidade.md`
