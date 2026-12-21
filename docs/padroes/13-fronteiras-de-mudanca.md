# Fronteiras de mudança

## Definição

Um backend gerado pela factory tem três territórios, e a diferença entre eles é **quem é dono do
arquivo**:

| Território | Onde | Regra |
| --- | --- | --- |
| **Livre** | `src/modules/`, `docs/domain.md`, `docs/modulos/`, `.specs/`, `docs/adr/`, `tests/modules/` | Território do time. Mude à vontade, respeitando a regra de dependência e a spec. |
| **Requer decisão registrada** | `src/core/`, `src/composition/`, `src/infrastructure/`, `src/apps/` | Mudança rotineira é rotina; mudança estrutural exige ADR no projeto. |
| **Não editar** | `docs/padroes/`, `docs/adr-template/`, `.agents/skills/`, `.claude/skills/`, `.github/workflows/`, `tools/` | Vem da factory e é sobrescrito no próximo `backend update`. Para mudar, abra PR na factory. |

A distinção dentro do território do meio importa: **adicionar** uma peça em `infrastructure/`, ligar um
módulo ou trocar o adapter de uma porta no composition root é rotina e não precisa de ADR. **Mudar a
forma** de fazer essas coisas — como os serviços plugam canais, como a transação funciona — é decisão
estrutural e precisa.

`src/apps/` e as peças da plataforma (`infrastructure/events`, `infrastructure/messaging`, as
`platform-stores` de cada engine) vêm da factory: ajuste de configuração é do time, mudança de
comportamento é PR na factory, porque todo backend depende dele igual.

Em `src/core/`, qualquer adição é mais séria, porque é vocabulário compartilhado: mudá-lo afeta todos os
módulos de uma vez. Ver a regra de promoção em `03-core.md`.

## Problema que resolve

Dois problemas concretos, e o segundo é o que dói mais.

**Trabalho perdido no update.** Alguém corrige uma frase em `docs/padroes/`, ou ajusta uma regra do
gate porque estava atrapalhando. Semanas depois, o `backend update` sobrescreve. O trabalho some, e a
pessoa conclui que a factory é hostil.

**O agente não sabe onde parar.** Um agente com acesso ao repositório inteiro vai, com toda a
disposição do mundo, editar a skill que o está instruindo, afrouxar o gate que reprovou o código dele,
ou reescrever a doutrina para que ela concorde com o que ele fez. Nada disso é má-fé; é falta de
fronteira declarada. É por isso que esta tabela também mora no `CLAUDE.md`.

## Quando usar

Antes de mudar qualquer arquivo fora de `src/modules/`. É uma consulta de dez segundos que evita uma
descoberta de semanas depois.

## Quando NÃO usar

Esta tabela não é desculpa para não mexer. "É território da factory" não significa "não pode mudar",
significa **"muda em outro lugar"** — e o outro lugar é uma PR na factory, que leva o benefício para
todos os backends em vez de só para o seu.

Se o gate está errado, ele está errado para todo mundo. Corrigir localmente conserta um repositório e
deixa os outros quebrados.

## Exemplo Node

```
backend/
  src/
    modules/gps/  geobox/    LIVRE          seu domínio, com as entradas e os adapters dele
    apps/                    REVISÃO        os serviços; comportamento vem da factory
    core/                    ADR            vocabulário e contratos compartilhados
    infrastructure/          REVISÃO        peça técnica nova é rotina
    composition/             REVISÃO        ligar módulo e escolher adapter é rotina
  docs/
    dominio.md               LIVRE
    modulos/                 LIVRE          um por módulo
    adr/                     LIVRE          suas decisões, a partir de 0001
    padroes/                 NÃO EDITAR     doutrina espelhada da factory
    adr-template/            NÃO EDITAR     ADRs padrão da empresa
  tests/modules/             LIVRE
  .specs/                    LIVRE
  .agents/  .claude/         NÃO EDITAR     skills versionadas pela factory
  .github/workflows/         NÃO EDITAR
  tools/                     NÃO EDITAR
  .copier-answers.yml        NUNCA À MÃO    use a CLI
```

## Exemplo Python

A mesma tabela, com `src/<pacote>/` no lugar de `src/`. Os territórios não mudam entre runtimes — a
fronteira é de propriedade, não de linguagem.

### `.copier-answers.yml`

Nunca edite este arquivo à mão. Ele é a memória do que o projeto escolheu, e a CLI o mantém verdadeiro:

```bash
intelicity backend add service worker        # adiciona serviço e atualiza as respostas
intelicity backend add persistence postgres  # adiciona adapter e atualiza as respostas
intelicity backend update                    # traz a versão nova do template, em branch
```

Editar à mão faz o arquivo declarar uma coisa e o repositório conter outra — e o próximo update decide
com base no arquivo.

## Custo e impacto

A fronteira cobra atrito real: quem precisa de uma correção no gate espera uma PR na factory e um
`backend update`, em vez de resolver em dois minutos localmente.

É custo aceito, e a alternativa é pior: cada backend com o próprio gate, a própria doutrina e a própria
interpretação do padrão — que é exatamente a situação que a factory existe para acabar.

Quando a espera for inviável para uma entrega específica, a saída é uma ADR no projeto registrando a
divergência temporária, com prazo. Divergência declarada é diferente de divergência esquecida.

## Antipadrão

**Editar `docs/padroes/` no projeto.** O `docs:check` acusa, e o update sobrescreve.

**Afrouxar o gate para o CI passar.** É o antipadrão explícito da casa. Se o gate está errado, corrija
na factory; se o código está errado, corrija o código.

**Editar `.copier-answers.yml` à mão** para "adicionar" um serviço. O arquivo passa a mentir.

**Editar a skill que está te instruindo.** Vale para pessoa e para agente.

**Mudar contrato em `core/` sem ADR** porque "só um lugar usa". Se só um lugar usa, o contrato não
deveria estar no core.

**Criar módulo, entrada ou porta à mão** quando a CLI gera. Os comandos
`intelicity backend add module`, `usecase`, `http-route`, `worker`, `job`, `websocket-gateway`, `port`
e `adapter` criam a peça no lugar, registram e criam o teste; o arquivo gerado é do time a partir daí.

**Editar o PDF do relatório de auditoria à mão.** Registre o julgamento em `findings.json` e regenere.

## Teste ou gate que fiscaliza

`docs:check` compara `docs/padroes/` com a versão da factory e falha na divergência. `skills:check` faz
o mesmo com `.agents/skills` e `.claude/skills`, que precisam ser cópias idênticas.

O `backend update` roda sempre em branch, nunca direto na `main`, e o gate de qualidade completo roda
antes de a PR abrir.

Não há gate que impeça editar `.copier-answers.yml` à mão. O sintoma aparece depois, como um update que
faz algo inesperado.

## ADR e referências

- ADR 0011 da factory — vocabulário único e propriedade da documentação
- ADR 0010 da factory — seleção por não-geração e módulos aditivos
- ADR 0002 da factory — ciclo de vida controlado do template
- `03-core.md`
