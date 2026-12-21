# Erros

## Definição

Um backend falha de três maneiras, e elas não são a mesma coisa:

| Tipo | O que é | Quem causou | Exemplo |
| --- | --- | --- | --- |
| **Erro de domínio** | Uma regra de negócio foi violada. É um resultado **esperado** do sistema. | O chamador | "Não existe instalação deste device nesta data" |
| **Erro de aplicação** | Uma dependência obrigatória falhou ou recusou. | O ambiente | Banco indisponível, timeout na API do parceiro |
| **Erro inesperado** | Um defeito no código. | Nós | `undefined` onde havia um objeto |

**A regra central: erro não conhece transporte.** Ele não carrega status HTTP, nem código de fila, nem
nada que só exista num canal. O erro diz **a categoria** do que deu errado; cada serviço traduz a
categoria para o próprio canal, num lugar só.

| Categoria (core) | api | worker | job |
| --- | --- | --- | --- |
| `ValidationError` | 422 | DLQ (repetir não adianta) | saída 1 |
| `NotFoundError` | 404 | DLQ | saída 1 |
| `ConflictError` | 409 | DLQ | saída 1 |
| `UnauthorizedError` / `ForbiddenError` | 401 / 403 | DLQ | saída 1 |
| `TooManyRequestsError` | 429 | retry com atraso | saída 1 |
| `DependencyUnavailableError` | 503 | retry com atraso | saída 1 |
| erro desconhecido | 500 | DLQ | saída 1 |

Um DTO inválido na borda HTTP responde `400`, antes de chegar ao caso de uso; payload inválido numa
mensagem vai direto para a DLQ; argumento inválido num job encerra antes de executar.

## Problema que resolve

Sem hierarquia e sem tradutor, três coisas acontecem, todas observadas em código real.

O status vaza para dentro: o caso de uso passa a lançar um erro que já sabe que é `404`, e no dia em
que um worker chamar o mesmo caso de uso, recebe um erro com status que não significa nada numa fila.

O `catch` genérico engole tudo: como não há como distinguir "regra violada" de "banco caiu", o
tratamento vira um `try/catch` que devolve `500` para os dois — e o cliente não consegue saber se
adianta tentar de novo. No worker é pior: sem a distinção, ou tudo vai para a DLQ (e a queda de dez
segundos do banco vira mil mensagens para reprocessar à mão), ou tudo é repetido (e a mensagem
inválida fica em loop para sempre).

O detalhe interno vaza para fora: sem um ponto único que decide o que sai na resposta, mais cedo ou
mais tarde alguém devolve a mensagem do driver, com nome de tabela e trecho de query dentro.

## Quando usar

Sempre. Todo backend nasce com a hierarquia e com o tradutor de cada serviço, mesmo quando tem uma
operação só — é mais barato ter os dois desde o primeiro dia do que introduzir depois, quando já
existem vinte lugares lançando erro de jeitos diferentes.

## Quando NÃO usar

Não crie uma classe de erro para cada mensagem. A classe existe quando o **chamador precisa reagir
diferente** ou quando o `code` importa para quem consome a API: se dois erros levam à mesma reação e
ao mesmo `code`, são o mesmo erro com mensagens diferentes.

Não use exceção para fluxo normal. "Não encontrado" numa busca que legitimamente pode não encontrar é
um retorno vazio, não uma exceção — a exceção existe para o caso em que continuar não faz sentido.

## Exemplo Node

```ts
// src/core/errors/application-error.ts — as categorias, sem HTTP
export abstract class ApplicationError extends Error {
  abstract readonly code: string;
}
export class NotFoundError extends ApplicationError {
  readonly code: string = 'NOT_FOUND';
}

// src/modules/geobox/domain/errors/geobox.errors.ts — o erro do módulo estende uma categoria
export class DeviceNotInstalledOnDateError extends NotFoundError {
  override readonly code = 'DEVICE_NOT_INSTALLED_ON_DATE';
  constructor(readonly deviceId: number, readonly date: string) {
    super(`Device ${deviceId} não possui instalação em ${date}`);
  }
}
```

O caso de uso lança. Ele não sabe o que vai acontecer depois:

```ts
if (!installation) throw new DeviceNotInstalledOnDateError(deviceId, date);
```

A api traduz a categoria em status num lugar só (`src/apps/api/error-status.ts`) e responde com o
`code` estável e o `request_id`; o detalhe do erro inesperado vai só para o log. O worker classifica a
mesma categoria em retry ou DLQ (`src/infrastructure/messaging/message-failure.ts`), e o job sai com
código 1. O mesmo `DeviceNotInstalledOnDateError`, lançado pelo mesmo caso de uso, serve aos três.

## Exemplo Python

Mesma estrutura: as categorias em `core/errors.py`, o erro do módulo em
`modules/geobox/domain/errors/geobox_errors.py` estendendo uma delas com um `code` próprio, e a
tradução em `apps/api/error_status.py` (status) e `infrastructure/messaging/message_failure.py` (retry
ou DLQ). O caso de uso levanta a exceção e não importa `fastapi` para isso.

```python
class DeviceNotInstalledOnDateError(NotFoundError):
    code = "DEVICE_NOT_INSTALLED_ON_DATE"
```

## Custo e impacto

Custa classes: cada erro de negócio distinto é uma classe a mais. Em troca, a regra fica reusável entre
serviços, o worker sabe o que vale repetir, e o contrato de erro da API passa a ser declarado — o
`code` estável é o que o front usa para decidir a mensagem que mostra, sem depender do texto da
mensagem, que é para quem opera (em inglês, `04-convencoes.md`) e pode mudar a qualquer momento.

## Antipadrão

**Status HTTP dentro do erro.** O defeito mais caro: inviabiliza reusar o mesmo erro fora do HTTP. O
core da factory não tem mais `statusCode` desde a v0.2.0.

**Erro de módulo que não estende uma categoria.** `class FooError extends Error` vira `500` na api e
DLQ no worker, mesmo quando era uma dependência fora do ar que valia repetir.

**`throw new Error('mensagem')`.** Sem tipo, sem `code`, sem como o tradutor decidir. Vira `500`.

**`catch` que engole.** `catch { return null }` transforma falha em ausência de dado, e o bug reaparece
três camadas acima, sem rastro.

**Mensagem de driver na resposta.** Nome de tabela, trecho de SQL, host do banco. É informação para
atacante e ruído para usuário.

**Erro inesperado com detalhe na resposta.** O detalhe vai para o log, com o `request_id`. A resposta
leva só o `request_id` — que é o que permite o suporte achar o log exato depois.

**PII na mensagem de erro.** CPF, e-mail e telefone dentro do texto do erro acabam no log e na
resposta. Ver `08-seguranca.md`.

## Teste ou gate que fiscaliza

O `check-architecture` impede que `core/`, `domain/` e `application/` importem framework, o que impede
mecanicamente um erro de carregar tipo de HTTP.

A tradução de cada serviço tem teste próprio no template (`error-status`, `message-failure` e o runner
de jobs), e é o lugar certo para adicionar um caso quando uma categoria nova aparece.

Não há gate que detecte `throw new Error` genérico nem `catch` vazio — isso é revisão.

## ADR e referências

- ADR 0019 da factory — quem traduz o erro
- ADR 0017 da factory — `core/errors`
- `docs/adr-template/0006-http-contracts.md` — contratos HTTP
- `02-camadas-e-comunicacao.md`, `08-seguranca.md`, `09-mensageria.md`, `10-observabilidade.md`
