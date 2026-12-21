# Arquitetura: monolito modular

## Definição

Um backend é um código só, com um domínio só, dividido internamente em módulos de fronteira declarada
e verificada — e do qual sobe um ou mais serviços.

O vocabulário tem exatamente três níveis. Usar outra palavra para qualquer um deles é erro de revisão,
não questão de estilo.

| Palavra | O que é | Exemplo | Como nasce |
| --- | --- | --- | --- |
| **backend** | O repositório. Um contexto delimitado, com um domínio e um dono. | `intelifleets-api` | `intelicity new backend` |
| **serviço** | Um tipo de processo que o backend sobe. Tem comando, escala e deploy próprios, e não conhece negócio. | api, worker, job, websocket, lambda | `intelicity backend add service <x>` |
| **módulo** | O que o backend faz. Uma fatia vertical de domínio, com entradas por canal. | `gps`, `geobox`, `conecta` | `intelicity backend add module <x>` |

As palavras **unidade**, **feature**, **consumer** e **publisher** foram descartadas. Consumer virou
worker (que consome fila, evento ou faz polling); publisher virou o `event-bus` do core. Se você as
encontrar no repositório, é resíduo e deve ser corrigido.

A precisão importa, porque o nome engana: **o que é monolítico é o código, não o processo.** Um backend
que sobe api, worker e job está rodando três processos, com escala e deploy independentes, e ainda
assim é um monolito modular. Os três compartilham o mesmo domínio por importação, a mesma transação de
banco e o mesmo repositório; não existe chamada de rede entre eles.

```
monolito modular  =  UM código, UM domínio, UMA transação
                  ≠  necessariamente UM processo
```

"Modular" quer dizer que o domínio não é uma pasta global de controllers e outra de services: ele é
dividido por capacidade de negócio, e um módulo só enxerga outro pela API pública dele.

### Serviço e canal

O serviço é o **host**: sabe subir um servidor HTTP, consumir uma fila, rodar uma execução que termina.
O módulo declara o que oferece por **canal**, e cada serviço pluga o seu canal de todos os módulos.

| Serviço | Canal do módulo | Disparo | Encerra? |
| --- | --- | --- | --- |
| api | `http` | requisição | não |
| websocket | `websocket` | conexão do cliente | não |
| worker | `workers` | mensagem de fila, evento, polling | não |
| job | `jobs` | horário ou execução manual | sim |
| lambda | `workers` ou `jobs` | evento da AWS | por invocação |

Toda entrada tem um nome único, `<módulo>.<entrada>` (`conecta.os-received`), que é o que se passa para
subir um processo (`start:worker conecta.os-received`), e que aparece em todo log e métrica com o campo
`entry`. Um módulo pode ter quantas entradas quiser, em quantos canais quiser.

## Problema que resolve

Quatro forças, em ordem de peso.

**O domínio ainda está em descoberta.** Fronteira errada entre módulos custa uma refatoração de pastas.
Fronteira errada entre serviços de rede custa contrato versionado, migração de dados coordenada e
janela de indisponibilidade. Enquanto não sabemos onde o domínio se divide, erramos barato.

**Transação local ainda resolve.** Enquanto duas escritas atômicas cabem no mesmo banco, cabem na mesma
transação. Separar em rede troca uma transação por uma saga com compensação — mais uma máquina de
estados para escrever, testar e operar.

**Operação tem custo fixo por serviço.** Cada processo é um deploy, um alarme, um dashboard, um
runbook, um conjunto de credenciais e mais um lugar para procurar quando quebra.

**O tamanho do time.** Microserviço resolve principalmente coordenação entre times que precisam
entregar sem esperar uns pelos outros. Onde o time é um só, o benefício não existe e o custo continua
sendo cobrado.

## Quando usar

Em todo backend novo da Intelicity. É o default, e não precisa de justificativa.

## Quando NÃO usar

Um módulo vira um backend próprio quando um destes for verdade — todos sobre organização, nenhum sobre
tecnologia:

- **Dono diferente.** Outro time decide o roadmap e responde pelo incidente.
- **Ciclo de mudança diferente.** Um muda toda semana, o outro por trimestre, e o acoplamento de deploy
  virou atrito mensurável.
- **Governança diferente.** Compliance ou retenção de dado que não se aplica ao resto e contamina o
  repositório inteiro se ficar.
- **Linguagem ubíqua diferente.** A mesma palavra significa coisas diferentes nos dois lados.

**Escala não é critério** — serviços já escalam separadamente dentro do mesmo backend, e um worker
pesado ganha processo próprio mudando só o deploy. **Tamanho de arquivo também não é**: módulo grande
se divide em dois módulos.

## Exemplo Node

```
src/
  core/                        vocabulário da empresa, contratos técnicos, erros (03-core.md)
  modules/
    conecta/                   módulo
      domain/                  a regra pura: só importa core
        entities/              os-entity.ts com estado e comportamento
        value-objects/         .vo.ts, quando há invariante a proteger
        ports/                 .repository.ts (persistência) e .port.ts (o resto)
        events/                .event.ts, o que o módulo anuncia
        errors/                conecta.errors.ts
      application/             um caso de uso por arquivo: ingest-os.usecase.ts
      adapters/
        inbound/               como o mundo chama o módulo
          http/                conecta.http.ts (registro) + uma pasta por rota
          workers/             conecta.workers.ts + uma pasta por worker
          jobs/                conecta.jobs.ts + uma pasta por job
        outbound/              como o módulo chama o mundo
          oracle/              os.repository.oracle.ts
          http/                road-snapper.osrm.ts
          modules/             a porta implementada pela API pública de outro módulo
          memory/              a implementação de teste e do STAGE=TEST
      conecta.module.ts        a montagem: cria os casos de uso uma vez, entrega os canais
      index.ts                 a API pública: o único arquivo que outro módulo importa
    recape/
  apps/                        os serviços: api, worker, job, websocket, lambda
  infrastructure/              peças técnicas compartilhadas: banco, broker, logger, outbox
  composition/                 o único lugar que conhece tudo: escolhe adapters, liga módulos
```

Cada entrada tem a própria pasta, com o ponto de entrada e o contrato do canal:

```
adapters/inbound/http/receive-os/
  receive-os.controller.ts     valida, converte, chama UM caso de uso, converte de volta
  receive-os.dto.ts            o contrato da rota, em zod, snake_case
```

Pasta vazia não é criada. Um módulo só de leitura pode não ter `entities/`, e um módulo que só responde
HTTP não tem `workers/`.

## Exemplo Python

Mesma estrutura, em snake_case, com o sufixo depois do nome:

```
src/<pacote>/
  core/
  modules/
    conecta/
      domain/  entities/os_entity.py  ports/os_repository.py  events/  errors/
      application/ingest_os_usecase.py
      adapters/
        inbound/http/conecta_http.py  inbound/http/receive_os/receive_os_controller.py
        outbound/oracle/os_repository_oracle.py  outbound/memory/os_repository_memory.py
      conecta_module.py
      __init__.py                 a API pública, com __all__
  apps/  api/  worker/  job/  websocket/  aws_lambda/
  infrastructure/  composition/
```

O host da Lambda é `apps/aws_lambda/` porque `lambda` é palavra reservada do Python. É a única
diferença de nome entre os dois runtimes.

## Custo e impacto

Num monolito modular, a fronteira entre módulos é **combinada, não física**. Nada no runtime impede um
módulo de importar o interior do outro: a linguagem permite, o build permite, o processo é o mesmo.

O que torna a fronteira real é o gate de arquitetura no CI e a revisão de código. Por isso afrouxar o
gate para destravar uma entrega não é atalho — é a decisão de abandonar o padrão. Quando o gate cair, o
repositório vira a bola de lama que este documento diz não ser, e ninguém vai perceber no dia.

A estrutura cobra arquivos: uma rota é um controller, um DTO, uma linha no registro e um caso de uso.
A CLI gera os quatro de uma vez, registrados, e o custo de escrever cai para o de trocar o exemplo pelo
comportamento.

O outro custo aceito: com um `package.json` só, um backend que tem api e worker entrega ao worker uma
imagem que carrega o Fastify que ele não usa. Foi medido e aceito; a alternativa era um package por
serviço, com workspace, build e Dockerfile próprios.

## Antipadrão

**Módulo por tabela.** `diretoria`, `polo` e `unidade` como três módulos, porque são três tabelas. Módulo
é o conjunto do que muda junto; se duas entidades participam da mesma regra ou são gravadas na mesma
transação, são o mesmo módulo. Ver `02-camadas-e-comunicacao.md`.

**Regra de negócio no serviço.** `apps/` é host: sobe processo, traduz protocolo, aplica mecânica
(retry, lock, rate limit). Um `if` de negócio dentro de `apps/` é regra que nenhum outro canal enxerga.

**Fiação dentro da entrada.** Controller ou worker que faz `new AlgumUseCase(new AlgumRepositorio())`.
Quem cria o caso de uso é a montagem do módulo; quem escolhe o adapter é o composition root. A entrada
recebe pronto.

**Erro de domínio com conhecimento de HTTP.** Status é vocabulário de transporte. Um erro que carrega
`404` dentro de si não serve ao worker, que não tem status nenhum. Ver `05-erros.md`.

**Dependência obrigatória aceita como opcional no boot.** Se o backend declarou autenticação e a
configuração está ausente, o processo não sobe. Quem escolheu `authentication: none` não tem nada
faltando e sobe normal. A diferença é entre "não quero auth" e "quero auth e ela não carregou".

**`helpers/` como depósito.** Ver o antipadrão em `03-core.md`.

## Teste ou gate que fiscaliza

`check-architecture`, em todo PR, verifica a estrutura de cada módulo (pastas e sufixos), a matriz de
imports entre camadas, a fronteira entre módulos (só pelo `index`), a ausência de ciclo entre módulos,
o registro completo de cada canal e a autorização declarada em toda rota. O detalhe está em
`02-camadas-e-comunicacao.md`.

Não há gate que verifique se um módulo deveria ter virado backend próprio. Essa é decisão humana, e o
critério está na seção "Quando NÃO usar".

## ADR e referências

- ADR 0015 da factory — monolito modular em `src/modules`
- ADR 0016 da factory — Ports and Adapters dentro do módulo
- ADR 0019 da factory — serviços e canais de entrada
- ADR 0011 da factory — vocabulário único e propriedade da documentação
- `02-camadas-e-comunicacao.md`, `03-core.md`, `04-convencoes.md`
