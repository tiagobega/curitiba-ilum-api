# Índice

## Definição

O mapa dos dezesseis documentos da doutrina, agrupados por propósito.

**Entrada**

| Documento | O que é |
| --- | --- |
| `00-comece-aqui` | O roteiro do primeiro dia: o que ler, em que ordem, e o que fazer entre as leituras. |
| `15-indice` | Este mapa. |
| `14-glossario` | O vocabulário da casa e as palavras banidas. |

**Estrutura**

| Documento | O que é |
| --- | --- |
| `01-arquitetura` | Monolito modular, as três palavras, serviço e canal, o desenho de pastas, e quando um módulo vira backend próprio. |
| `02-camadas-e-comunicacao` | Ports and Adapters no módulo, a matriz de imports, o caminho de uma entrada, a montagem, e as quatro formas de dois módulos conversarem. |
| `03-core` | O vocabulário da empresa, os contratos técnicos, os erros, as três perguntas da promoção, e o antipadrão do core-depósito. |
| `13-fronteiras-de-mudanca` | O que você muda sozinho, o que exige ADR, e o que vem do template. |

**Escrita de código**

| Documento | O que é |
| --- | --- |
| `04-convencoes` | Caixa por contexto, sufixos por pasta, nomeação de módulo, caso de uso, entrada, evento e porta. |
| `05-erros` | Os três tipos de falha, as categorias do core e como cada serviço as traduz. |
| `06-testes` | O que testar em cada camada, a cobertura sobre domain e application, e o teste de contrato. |
| `07-persistencia` | Porta, adapter de saída, memória, unidade de trabalho, tabelas da plataforma e migrations. |
| `11-contratos-http` | Versionamento, schema dos dois lados, paginação, idempotência, chamadas de saída. |

**Operação e decisão**

| Documento | O que é |
| --- | --- |
| `08-seguranca` | Autorização por rota, falhar fechado, segredos, PII, dependências. |
| `09-mensageria` | Workers (fila, evento, polling), evento e outbox, envelope, retry, DLQ e idempotência. |
| `10-observabilidade` | Log, correlação, o campo `entry`, readiness, traces e métricas. |
| `12-stack-e-libs` | Por que cada biblioteca foi escolhida, o que foi descartado e quando revisitar. |

### Qual documento responde a esta pergunta

| Pergunta | Documento |
| --- | --- |
| Onde ponho o código que vou escrever? | `01`, depois `02` |
| Como um módulo usa o dado de outro? | `02` |
| Isto é um worker, um job ou uma rota? | `01`, depois `09` |
| Isto vai no módulo ou no core? | `03` |
| Como nomeio este arquivo, esta classe, este campo do JSON? | `04` |
| Posso mudar este arquivo? | `13` |
| Como devolvo este erro? | `05` |
| O que preciso testar aqui? | `06` |
| Isto roda no GitHub Actions ou na minha máquina? | `06` |
| Como declaro esta consulta ao banco? | `07` |
| Esta rota pode ser pública? | `08`, depois `11` |
| Por que usamos Fastify e não Express? | `12` |
| Como faço para seguir uma requisição no log? | `10` |
| Esta mensagem pode chegar duas vezes? | `09` |
| Como gravo o estado e publico o evento juntos? | `07`, depois `09` |
| O que significa "serviço" aqui? | `14` |
| Sou novo. Por onde começo? | `00` |

## Problema que resolve

São cerca de 2300 linhas. Sem um mapa, quem tem uma pergunta específica abre três documentos errados
antes do certo, e conclui que é mais rápido perguntar a alguém — o que transforma a documentação em
enfeite e mantém o conhecimento na cabeça de duas pessoas.

A tabela "qual documento responde a esta pergunta" existe porque o problema real raramente é "quero ler
sobre persistência". É "não sei onde declarar esta consulta".

## Quando usar

Quando você já tem a pergunta.

## Quando NÃO usar

No primeiro dia. Vá para `00-comece-aqui.md`, que ordena a leitura em vez de listá-la — sem contexto, um
índice de dezesseis itens é uma lista de dezesseis coisas que você não sabe se precisa.

## Exemplo Node

Os documentos são dos dois runtimes; nenhum é exclusivo de um. O que muda é a seção "Exemplo Node"
dentro de cada um.

Conteúdo específico de Node aparece com mais peso em `04-convencoes` (`kebab-case` e sufixos de
arquivo), `12-stack-e-libs` (Fastify, Zod, Vitest, pnpm) e `06-testes` (a suíte de contrato em Vitest).

## Exemplo Python

Simetricamente: `04-convencoes` (`snake_case` em arquivo e em variável), `12-stack-e-libs` (FastAPI,
Pydantic, uv, Ruff, pytest) e `06-testes` (a suíte de contrato parametrizada por fixture).

Um dev que troca de runtime relê a seção de exemplo, não o documento inteiro. Foi para isso que Node e
Python convergiram para a mesma arquitetura.

## Custo e impacto

Um índice cobra manutenção: documento novo, seção nova ou renomeação exige atualizar duas tabelas aqui.

O custo é pequeno e o risco é conhecido — índice desatualizado é pior que índice ausente, porque manda
a pessoa para o lugar errado com confiança.

## Antipadrão

**Índice desatualizado.** Documento novo que não entra aqui é documento que ninguém acha.

**Usar o índice como substituto da leitura.** A tabela de perguntas aponta o documento; ela não resume
o documento.

**Criar um documento novo sem decidir a que grupo ele pertence.** Se não couber em Entrada, Estrutura,
Escrita de código ou Operação e decisão, provavelmente ele é uma seção de um documento existente.

## Teste ou gate que fiscaliza

O `docs:check` compara `docs/padroes/` no projeto com a versão da factory e falha na divergência — ele
garante que a cópia é fiel, não que este índice está completo.

Um gate viável e ainda inexistente: comparar a lista de arquivos em `doctrine/` com as entradas deste
índice e reprovar quando divergirem. Vale escrever quando o número de documentos crescer.

## ADR e referências

- ADR 0011 da factory — vocabulário único e propriedade da documentação
- `00-comece-aqui.md` — para quem ainda não tem a pergunta
