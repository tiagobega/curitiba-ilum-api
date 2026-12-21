# Stack e bibliotecas

## Definição

Este documento responde "por que essas bibliotecas e não outras". Cada escolha tem a força que a
motivou, a alternativa descartada, o custo aceito e o sinal que faria revisitá-la.

Há **uma ideia por trás de metade da lista**: *schema-first na fronteira*. Uma declaração só produz, ao
mesmo tempo, a validação da entrada, o tipo estático, o filtro da resposta e a documentação OpenAPI. É
isso que Fastify + Zod fazem no Node e FastAPI + Pydantic fazem no Python — e é por isso que a escolha
das duas stacks é simétrica, e não coincidência.

## Problema que resolve

Sem uma decisão registrada, cada backend novo reabre a discussão de framework, cada revisão vira debate
de preferência, e a resposta a "por que aqui é assim?" passa a ser "sempre foi".

Pior: sem o custo escrito, ninguém sabe quando a escolha deixou de valer. Uma decisão sem critério de
revisão não é decisão, é hábito.

## Quando usar

Em todo backend novo, sem rediscussão. A stack é padrão da casa.

## Quando NÃO usar

Quando existir uma força concreta que a escolha padrão não atende — e a força precisa ser nomeada, não
sentida. Nesse caso, escreva uma ADR no projeto, com o que foi medido.

Preferência pessoal não é força. "Já usei outro" não é força. "O parceiro só publica SDK para X" é.

## Exemplo Node

| Escolha | A força | Alternativa descartada | Custo aceito | Revisitar se |
| --- | --- | --- | --- | --- |
| **Node 24 LTS** | Suporte longo, ESM estável, `node:test` e fetch nativos | Versão ímpar mais recente: sem suporte longo | Recursos muito novos chegam depois | O ciclo de LTS mudar |
| **TypeScript estrito** | Erro de contrato no build, não em produção | JS puro: barato no começo, caro na refatoração | Anotação e tempo de compilação | — |
| **ESM** | É o padrão da linguagem; CJS é legado | CJS: mais compatível com pacotes antigos | Alguns pacotes exigem interop | — |
| **Fastify 5** | Validação e serialização por schema **na borda**, encapsulamento por plugin, desempenho | Express: ecossistema maior e mais conhecido, mas sem schema nativo — a resposta não é filtrada, e o filtro é propriedade de segurança | Ecossistema menor; modelo de plugin mais opinativo | O schema deixar de ser nativo |
| **Zod 4** | Uma declaração vira validação, tipo TS e OpenAPI | `class-validator`: exige decorator e classe; `joi`: sem tipo estático | Custo de runtime em rota muito quente | — |
| **pnpm** | `node_modules` estrito, que impede dependência fantasma; lockfile cobrado no CI | npm: permissivo demais; yarn: sem ganho claro | Mais um binário no ambiente | — |
| **Vitest** | ESM nativo, rápido, API familiar | Jest: suporte a ESM ainda desconfortável | Ecossistema de plugins menor | Jest resolver ESM |
| **`pg` puro** | O repositório **já é** a abstração; SQL explícito e ajustável | ORM por padrão: segunda abstração sobre a mesma fronteira, que vaza para o domínio e esconde a query | SQL e mapeamento à mão | Volume de CRUD simples dominar |
| **Prisma (opção)** | Quando o time prefere migration e client gerados | — | Client gerado no `postinstall`; abstração a mais | — |
| **OpenTelemetry** (opcional) | Padrão neutro; não prende a um fornecedor de telemetria | SDK de fornecedor: mais simples, e prende | Nove pacotes no manifesto, quando selecionado | — |
| **AWS CDK** | IaC tipada, na mesma linguagem do backend | CloudFormation cru: verboso; Terraform: outra linguagem e outro estado | Acoplamento à AWS — que já é a nossa nuvem | Sair da AWS |

## Exemplo Python

| Escolha | A força | Alternativa descartada | Custo aceito | Revisitar se |
| --- | --- | --- | --- | --- |
| **Python 3.14** | Versão suportada, tipagem madura | Versões antigas: menos recurso de tipo | Pacote nativo pode demorar a suportar | — |
| **uv** | Resolução e instalação rápidas, lockfile confiável | pip puro: sem lock real; poetry: mais lento | Ferramenta recente | — |
| **FastAPI** | O mesmo schema-first do Fastify: valida, tipa, filtra e documenta | Flask: sem schema nativo; Django: traz ORM e admin que não queremos | Acoplamento ao Pydantic | O schema deixar de ser nativo |
| **Pydantic 2** | Validação com tipo estático, núcleo em Rust | `dataclass` + validação à mão | Curva da v2 | — |
| **Pyright estrito** | Erro de tipo no CI | mypy: mais lento em modo estrito | Estrito reprova código legado | — |
| **Ruff** | Substitui flake8, isort e black num binário | A tríade separada: três configurações | Regra nova às vezes muda comportamento | — |
| **pytest** | Padrão de fato, fixtures compõem bem | `unittest`: mais verboso | — | — |

## Custo e impacto

O custo maior da lista não é nenhuma biblioteca isolada: é **manter as duas stacks em paridade**. Toda
decisão de arquitetura precisa ter resposta nas duas linguagens, todo documento precisa dos dois
exemplos, e o golden path existe em dobro. É o preço de a factory suportar Node e Python, e foi aceito
conscientemente.

O segundo custo era o OpenTelemetry, que entrava em todo projeto mesmo sem coletor configurado. Ele
passou a ser selecionável: desligado, sai do manifesto e o adapter continua existindo inerte, porque a
correlação depende dele e é obrigatória.

## Antipadrão

**Trocar de biblioteca por preferência.** Sem ADR e sem força nomeada, é custo sem retorno — e o
próximo mantenedor herda uma stack que não é nem a padrão nem a documentada.

**Adicionar dependência sem passar pela auditoria.** Ver `08-seguranca.md`.

**Adicionar uma biblioteca para resolver o que a linguagem já resolve.** Cada dependência é superfície
de ataque, peso de imagem e mais uma coisa para atualizar.

**Trazer ORM para "facilitar"** e depois ter o modelo do ORM atravessando a fronteira do domínio. Ver
`07-persistencia.md`.

**Usar SDK de fornecedor de telemetria** em vez do OpenTelemetry, prendendo o backend ao fornecedor da
vez.

## Teste ou gate que fiscaliza

A auditoria de dependências roda no CI e falha com alerta sem exceção válida. O `pnpm-lock.yaml` e o
lock do `uv` são cobrados congelados no build e na imagem — instalação sem lock não passa.

O `.supply-chain.json` guarda exceção com motivo e data de expiração, e a expiração faz o gate falhar
de propósito, para forçar revisão.

Não há gate que impeça trocar de biblioteca. Isso é revisão de PR e ADR.

## ADR e referências

- `docs/adr-template/0004-supply-chain.md` — cadeia de suprimentos
- `docs/adr-template/0005-observability.md` — observabilidade
- ADR 0001 da factory — uma factory, dois runtimes
- `07-persistencia.md`, `08-seguranca.md`, `10-observabilidade.md`
