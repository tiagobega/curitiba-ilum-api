# ADR 0003: confiabilidade assíncrona

- Status: accepted
- Data: 2026-08-29

## Contexto

ACK/NACK sem classificação cria poison loops ou perda de mensagens. RabbitMQ entrega pelo menos uma
vez; correlação, retry e idempotência precisam de contratos explícitos.

## Decisão

Usar envelope versionado, publisher confirms, retry por TTL, limite de tentativas e
`<queue>.DLX/<queue>.DLQ` (no padrão da casa, `Q.<projeto>.<módulo>`, as exchanges começam com
`X.`: `X.<projeto>.<módulo>.RETRY` e `.DLX`), com a profundidade da DLQ medida pelo consumer. Somente falha transitória declarada entra em retry. Todo outro erro vai para
DLQ. O serviço worker drena handlers no shutdown. Idempotência durável pertence à unidade de trabalho
da entrega, por chave natural ou pela chave `<worker>:<evento>`; o adapter não promete exactly-once.
Evento entre módulos sai pelo outbox transacional (ADR 0020 da factory).

## Consequências

Poison messages ficam isoladas e reprocessáveis, com topologia auxiliar por worker. Handlers devem
ser idempotentes e compatíveis com as versões aceitas. Replay é manual e auditado.
