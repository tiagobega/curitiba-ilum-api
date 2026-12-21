# Testes

## Definição

Cada camada exige um tipo de teste, e eles não se substituem:

| Camada | Teste | Onde | Como roda | O que prova |
| --- | --- | --- | --- | --- |
| Entidade / value object | Unitário | `tests/modules/<m>/domain/` | milissegundos, sem dublê | A invariante é protegida |
| Caso de uso | Unitário, com os adapters de `memory/` | `tests/modules/<m>/application/` | milissegundos, sem rede | A regra de negócio está certa |
| Porta | **Teste de contrato** | `tests/modules/<m>/adapters/outbound/` | duas vezes: contra a memória e contra a implementação real | As implementações se comportam igual |
| Entrada (rota, worker, job, gateway) | De entrada, com só o caso de uso que ela usa | `tests/modules/<m>/adapters/inbound/` | milissegundos | O DTO inválido é recusado e a tradução está certa |
| Serviço (api, worker, job) | Do template | `tests/apps/` | em memória | Autorização, status, retry, DLQ, lock, shutdown |
| Peças da plataforma | **Teste de contrato** | `tests/infrastructure/persistence/<engine>/` | contra cada engine | Outbox, idempotência e lock funcionam igual em todas |

A peça central — e a que a maioria dos times não tem — é o **teste de contrato**: uma suíte só,
executada contra a implementação em memória e contra a real.

## Problema que resolve

O problema que o teste de contrato resolve é a **implementação de teste que mente**.

Todo caso de uso é testado contra a implementação em memória. Se ela aceita um `device_id` duplicado
que o banco real rejeita por constraint, ou devolve uma lista ordenada que o banco devolve fora de
ordem, a suíte inteira de casos de uso está validando um mundo que não existe. Os testes ficam verdes e
a produção quebra.

Rodar a mesma suíte contra as duas torna essa divergência impossível de passar despercebida: ou as duas
passam, ou a memória está errada e você descobre no CI.

## Quando usar

Teste de caso de uso e de entidade: sempre, para todo comportamento que veio da spec.

Teste de contrato: sempre que existir uma porta com mais de uma implementação — que é o caso de toda
porta de repositório, porque a de memória já é a segunda.

Teste de entrada: para todo controller, worker, job e gateway, provando a tradução do DTO para a
entrada do caso de uso e de volta. A CLI gera o primeiro junto com a entrada.

## Quando NÃO usar

**Não teste getter, construtor trivial nem código do framework.** Se o teste quebra só quando você
renomeia algo, ele não prova comportamento, prova estrutura — e vai ser apagado na primeira
refatoração legítima.

**Não teste regra de negócio através da entrada.** É lento, esconde qual regra falhou e obriga a montar
requisição inteira para exercitar um cálculo. Regra se testa no caso de uso; a entrada se testa pela
tradução.

**Não teste o serviço de novo no módulo.** Retry, DLQ, lock, rate limit e autorização são testados uma
vez, no template, em `tests/apps/`. O módulo testa o que é dele.

**Não escreva teste para subir cobertura.** Um teste que não pode falhar por um motivo real é dívida:
custa manutenção e não protege nada.

## Exemplo Node

A suíte de contrato, escrita uma vez:

```ts
// tests/modules/gps/adapters/outbound/gps-repository.contract.ts
export function gpsRepositoryContract(makeRepository: () => Promise<GpsRepository>) {
  it('devolve posições do device no dia, em ordem cronológica', async () => {
    const repository = await makeRepository();
    // …mesmas asserções para as duas implementações
  });

  it('devolve vazio quando o device não tem posição no dia', async () => { /* … */ });
}
```

Executada duas vezes:

```ts
// tests/modules/gps/adapters/outbound/gps.repository.memory.test.ts
describe('memory', () => gpsRepositoryContract(async () => new GpsRepositoryMemory(seed)));

// tests/modules/gps/adapters/outbound/gps.repository.oracle.integration.test.ts
// roda com RUN_ORACLE_INTEGRATION=1, contra um banco de teste
describe.skipIf(!enabled)('oracle', () => gpsRepositoryContract(async () => new GpsRepositoryOracle(db)));
```

O caso de uso, testado com a memória, sem rede:

```ts
it('soma zero nos dias sem posição', async () => {
  const usecase = new GetGeoboxTotalUseCase(new GeoboxRepositoryMemory([]));
  const output = await usecase.execute({ startDate: '2026-01-01', endDate: '2026-01-03' });
  expect(output.days).toHaveLength(3);
  expect(output.totalKm).toBe(0);
});
```

A entrada, montando só o caso de uso que ela declara:

```ts
const route = getGeoboxTotalController({ getGeoboxTotal: new GetGeoboxTotalUseCase(memory) });
const response = await route.handle({ query: { start_date: '2026-01-01', ... }, ... });
expect(response.status).toBe(200);
```

## Exemplo Python

Mesma estrutura com `pytest`: a suíte de contrato é uma classe base com os testes, e cada
implementação declara uma subclasse com a fixture que monta a sua (o template faz isso com
`PlatformContract` em `tests/support/`). O caso de uso é testado com a memória, por injeção no
construtor — nunca por `monkeypatch` do módulo, que acopla o teste ao caminho do import. A entrada
recebe uma dataclass só com o caso de uso que o `Protocol` dela pede.

## Custo e impacto

O teste de contrato custa infraestrutura: precisa de um banco de verdade, o que torna a suíte de
integração mais lenta e mais frágil que a unitária. Por isso ela roda só com a variável
`RUN_<ENGINE>_INTEGRATION=1`, contra um banco de teste, e é pulada no resto do tempo.

É custo aceito e conhecido. A alternativa — confiar que a memória representa o banco — é a que produz
suíte verde com produção quebrada, e o defeito aparece longe do teste que deveria tê-lo pego.

A cobertura mínima é **80% sobre `core/` e sobre `domain/` e `application/` de cada módulo**, não sobre
o repositório inteiro. A escolha é deliberada: medir tudo faz o número subir com teste de adapter e de
configuração, escondendo domínio sem teste. Adapters continuam obrigados a ter teste de contrato ou de
entrada, mas não entram na métrica que protege o domínio.

## Antipadrão

**Teste que testa o dublê.** Montar a memória, chamar a memória, verificar a memória. Prova que a
memória funciona, o que ninguém precisava saber — a não ser que seja a suíte de contrato.

**Cobertura como meta.** 80% é piso, não alvo. Comportamento e fronteira importam mais que linha
exercitada.

**Regra de negócio que só se testa com banco de pé.** Sintoma de que a regra vazou para o adapter.

**Baixar o limite de cobertura para o CI passar.** É o antipadrão explícito da casa: se o gate está
errado, corrija o gate na factory; se o código está sem teste, escreva o teste.

**Memória com atalho que o real não tem.** Implementação que aceita qualquer coisa, ignora ordenação
ou não valida unicidade. É exatamente o que o teste de contrato existe para pegar.

**Teste de integração contra banco compartilhado.** A suíte grava e apaga linhas. Rode contra um banco
de teste, nunca contra homologação de outro time.

## Onde cada verificação roda

O GitHub Actions da Intelicity é um orçamento só: o plano Free dá 2.000 minutos por mês, divididos
entre todos os repositórios privados da organização, e cada job é cobrado arredondado para cima. Em
outubro de 2026 o limite acabou no dia 11 e o Actions parou para todos os times. A factory tirou do
GitHub a matriz dela (ADR 0027 da factory), e um backend segue a mesma regra: **no GitHub roda o que é
leve; o pesado roda na sua máquina, antes do push.**

| Onde | O quê |
| --- | --- |
| Sua máquina, antes de cada push | O gate completo (`pnpm quality`, ou a sequência do Python). Não use o push para descobrir se o CI passa: cada tentativa gasta o orçamento de todos. |
| Sua máquina, quando a mudança pede | Integração contra um banco ou fila de verdade (`RUN_<ENGINE>_INTEGRATION=1`), carga com o `performance/`, a auditoria de segurança. O resultado vai na descrição da PR. |
| GitHub, automático | O `quality.yml` gerado (um job curto com o gate), o título da PR, o deploy e a atualização de template. |
| GitHub, manual | `performance.yml`, `security-audit.yml`, `deploy-lambda.yml` e o Strix, quando autorizado. |

Os workflows vêm da factory e não se editam aqui (`13-fronteiras-de-mudanca.md`). Precisa de um job,
de uma matriz ou de um gatilho novo no GitHub? Proponha na factory, com uma ADR que diga quantos
minutos por mês ele custa. Integração contra a homologação de um sistema externo nunca vai para o
Actions: depende de credencial e de rede que o runner não deve ter, e roda local.

## Teste ou gate que fiscaliza

`pnpm quality` no Node e a suíte equivalente no Python rodam formato, lint, tipos, testes, cobertura e
o gate de arquitetura num comando só. A cobertura de 80% sobre core, domain e application falha o
build.

O `check-architecture` rejeita placeholders de scaffold não resolvidos, o que impede um esqueleto
gerado e não preenchido de passar como se fosse teste.

## ADR e referências

- ADR 0021 da factory — gate de arquitetura e cobertura
- ADR 0020 da factory — a suíte de contrato das peças da plataforma
- ADR 0003 da factory — golden path de domínio executável fora do template
- ADR 0027 da factory — a matriz pesada roda local, e o GitHub Actions fica com o que é leve
- `02-camadas-e-comunicacao.md`, `07-persistencia.md`
