# O core

## Definição

O `core` é a parte do backend que não pertence a nenhum módulo e não conhece nenhuma tecnologia. Ele
tem três partes, e só três:

```
src/core/
  domain/       o vocabulário da empresa: conceitos que vários módulos usam e que mudam pouco
  contracts/    contratos técnicos transversais
  errors/       a hierarquia de erros da aplicação
```

O core **não é onde o domínio de um módulo mora**. O domínio mora no módulo. O core guarda a língua
que vários módulos falam — e nada antes de vários módulos falarem.

### `core/domain/` — o vocabulário da empresa

Os conceitos que atravessam o negócio, com as regras que pertencem ao conceito e não a um módulo:

- a **hierarquia organizacional** (diretoria, polo, unidade): entidades, a regra de pertencimento e uma
  porta de leitura que os módulos consultam em vez de refazer o join;
- a **localização comum** (segmento de via, trecho): o "onde" que permite cruzar dois contextos;
- **geometria** (ponto, caixa delimitadora, conversão de WKT) e **período** (mês, janela de datas).

Cada conceito tem uma pasta com a mesma forma de um domínio de módulo:

```
core/domain/hierarquia/
  entities/  value-objects/  ports/  errors/
```

A implementação das portas do core mora em `src/infrastructure/`, porque é compartilhada. A pasta
começa vazia em todo backend novo, e isso é correto: ela cresce por promoção, nunca por antecipação.

### `core/contracts/` — o encanamento técnico

| Contrato | Por que existe |
| --- | --- |
| `logger` | Log estruturado com redação de dado sensível. O caso de uso registra sem saber para onde vai. |
| `clock` | Tempo é entrada, não ambiente. `new Date()` dentro da regra torna o teste dependente do relógio da máquina. |
| `id-generator` | Mesma razão do relógio: identificador aleatório dentro da regra torna a asserção impossível. |
| `readiness` | Cada dependência obrigatória declara como se prova viva. |
| `idempotency` | Lembrar que um efeito já aconteceu, para não repetir em retry. |
| `repository` | Tipo base das portas de persistência. |
| `authenticated-principal` | Quem é o chamador, sem dizer como foi autenticado. |
| `authentication-verifier` | Como se verifica uma credencial, sem dizer se é Gates, Basic ou API key. |
| `event-bus` | Publicar um fato do domínio, com nome, versão e correlação. Quem decide se passa pelo outbox é o composition. |
| `unit-of-work` | Delimitar a transação que repositórios e outbox compartilham. |
| `outbox` | Gravar o evento na mesma transação do estado. |
| `lock` | Impedir execução concorrente de um job ou de uma chave de negócio. |

Todos são portas, nenhum é implementação. As implementações vivem em `src/infrastructure/`: o core
declara o que precisa, a infraestrutura resolve como.

### `core/errors/`

A hierarquia de erros — validação, não encontrado, conflito, não autenticado, proibido, limite
excedido, dependência indisponível —, **sem status HTTP**. Cada serviço traduz a categoria para o
próprio canal: a api para um status, o worker para retry ou DLQ, o job para o código de saída. Erro de
domínio é parte do contrato do domínio, não detalhe de implementação. Ver `05-erros.md`.

## Problema que resolve

Sem um lugar declarado para o que é compartilhado, duas coisas acontecem. Ou cada módulo redeclara a
própria versão do mesmo conceito — e as versões divergem, como três joins diferentes para saber a
diretoria de um polo —, ou um módulo importa o interior do outro para reaproveitar, e a fronteira entre
eles desaparece.

O core existe para que "compartilhar" seja um ato explícito, com um lugar e uma regra, em vez de um
efeito colateral de alguém precisar de algo que já existe em outro canto.

## Quando usar

Um conceito sobe para `core/domain/` quando as três respostas são sim:

1. **Existe um segundo módulo, com nome, que precisa dele hoje?**
2. **O conceito significa a mesma coisa nos dois módulos?**
3. **Ele muda menos do que os módulos que o usam?**

Se a segunda resposta for não, são dois conceitos com o mesmo nome, e cada um fica no seu módulo. Se a
terceira for não, promover cria um contrato que todos precisam revisar a cada mudança de um só.

## Quando NÃO usar

**Não crie nada em `core/domain/` enquanto só um módulo usar.** Não antes, não "porque provavelmente vai
ser usado", não "para já deixar organizado".

A razão é assimétrica, e é o ponto central deste documento:

- **Promover tarde** custa uma refatoração mecânica: mover o arquivo, ajustar os imports. O compilador
  aponta todos os lugares.
- **Promover cedo** custa um contrato compartilhado que nunca foi compartilhado — e que agora ninguém
  pode mudar sem revisar um backend inteiro, porque *parece* que alguém depende dele.

Na dúvida, deixe no módulo. Se o outro módulo só precisa de um dado, ele pergunta pela API pública
(porta + adapter, `02-camadas-e-comunicacao.md`), e nada sobe.

**O que nunca entra em `core/domain/`:** regra que só um módulo conhece, caso de uso, DTO, adapter,
utilitário sem regra de negócio.

## Exemplo Node

Promoção, quando o segundo módulo aparece:

```
antes
  src/modules/frotas/domain/entities/diretoria.entity.ts      só frotas usa
  src/modules/frotas/domain/ports/diretoria.repository.ts

o módulo recape passa a precisar da mesma hierarquia, com o mesmo significado

depois
  src/core/domain/hierarquia/entities/diretoria.entity.ts      o conceito sobe
  src/core/domain/hierarquia/ports/hierarquia.repository.ts    a porta sobe
  src/infrastructure/persistence/oracle/hierarquia.repository.oracle.ts
```

Sobem o conceito e a porta. A implementação sai do módulo e vai para `infrastructure/`, porque agora é
de todos; os módulos recebem a porta pelo composition root.

## Exemplo Python

Mesma regra e mesmo gatilho: `core/domain/hierarquia/entities/diretoria_entity.py` e
`core/domain/hierarquia/ports/hierarquia_repository.py` com o `Protocol`; a implementação em
`infrastructure/persistence/oracle/`.

## Custo e impacto

O core é a pasta com maior risco de virar depósito, porque é a única cujo nome não diz "de quem isso
é". Cada promoção aumenta a superfície que qualquer mudança futura precisa considerar.

O custo é pago em revisão: toda adição ao core deveria ser questionada com as três perguntas da seção
"Quando usar". Se a primeira não tiver resposta com nome, a resposta é não.

## Antipadrão

**O core como depósito.** O modo mais comum de matar um core é transformá-lo na pasta onde vai o que
não se sabe onde colocar. Começa com um `utils`, um `helpers`, um `common`. Em seis meses é a pasta que
todo módulo importa, que ninguém entende inteira, e que não se pode mudar sem quebrar algo distante.

O sintoma diagnóstico é sempre o mesmo: **um arquivo no core que não é conceito, porta, contrato nem
erro.** Quando aparecer, a pergunta certa não é "onde isso vai", é "de quem isso é". Quase sempre a
resposta é um módulo específico. Quando for genuinamente de todos e ainda assim não for nenhum dos
quatro, é infraestrutura, e o lugar é `src/infrastructure/`.

**Framework, driver ou SDK dentro do core.** Um core que importa o framework do transporte deixa de
poder ser usado por outro serviço — e o modelo de um backend Intelicity é justamente ter api, worker e
job compartilhando o mesmo domínio.

**Promover para evitar uma porta.** "O recape precisa ler a OS do Conecta, então a OS sobe para o
core." Não: o recape pergunta ao Conecta pela API pública. Subir para o core é para conceito comum,
não para atalho de integração.

## Teste ou gate que fiscaliza

`check-architecture` varre `src/core/` e rejeita import de qualquer coisa fora do core — módulos,
`apps`, `infrastructure`, `composition` — e dos pacotes de framework e driver. Ele também rejeita
portas com nome de CRUD dentro do core.

Não há gate que detecte promoção prematura — um conceito no core usado por um módulo só passa no CI.
Isso é decisão de revisão, com as três perguntas.

## ADR e referências

- ADR 0017 da factory — core como vocabulário da empresa
- ADR 0011 da factory — vocabulário único e propriedade da documentação
- `01-arquitetura.md`, `02-camadas-e-comunicacao.md`, `04-convencoes.md`, `05-erros.md`
