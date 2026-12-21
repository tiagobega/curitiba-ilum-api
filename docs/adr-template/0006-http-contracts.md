# ADR 0006: contratos da borda HTTP

- Status: accepted
- Data: 2026-08-29

## Contexto

A taxonomia de erro não tinha 403 e o principal autenticado carregava `groups` e `scopes` que nenhum
código lia. Não era um erro faltando: era a prova de que autorização nunca havia sido modelada. Sem
padrão, o primeiro dev a restringir uma rota inventa algo e o segundo inventa diferente.

A borda também não tinha CORS, limite de taxa, cabeçalhos de segurança nem limite de corpo. Listagem
sem paginação, escrita sem idempotência e chamada de saída sem timeout completavam o quadro.

## Decisão

Autorização é declarada por rota e **negada por omissão**: rota sem regra responde 403 e reprova o
gate de arquitetura. Rota aberta declara `PUBLIC` explicitamente.

A borda impõe CORS negado por padrão, cabeçalhos de segurança, limite de corpo e limite de taxa por
instância. Listagem é paginada com teto de servidor e cursor opaco. Escrita aceita `Idempotency-Key`,
com a porta no core para a chave participar da transação real. Chamada de saída usa o cliente
resiliente, com timeout, retry apenas de método seguro e disjuntor. Rotas de negócio vivem sob `/v1`.

## Consequências

- Esquecer de decidir quem pode chamar uma rota deixou de ser silencioso; passou a falhar no build.
- O limite de taxa é por réplica: protege contra cliente em laço, não contra ataque distribuído.
- Idempotência durável continua sendo decisão do caso de uso; o baseline entrega a porta.
- Retry de escrita não existe de propósito: repetir um `POST` duplica a intenção de quem chamou.
