# ADR 0002: contrato operacional do serviço

- Status: accepted
- Data: 2026-09-03
- Decisores: engenharia Intelicity

## Contexto

Um serviço que sobe não é um serviço que funciona. O orquestrador precisa distinguir três estados que
costumam ser confundidos num endpoint só: o processo está vivo, o processo pode receber tráfego, e o
processo está encerrando.

Confundi-los tem consequência concreta. Quando o health check consulta o banco, uma oscilação do banco
faz o orquestrador reiniciar a aplicação — e reiniciar não conserta o banco, só multiplica a
indisponibilidade. Quando não há readiness de verdade, o load balancer manda tráfego para uma instância
cuja conexão nunca abriu, e o deploy é considerado bem-sucedido enquanto o usuário recebe erro.

O encerramento tem o problema espelhado: sem drenagem coordenada, todo deploy corta requisição em voo e
deixa mensagem de fila em estado ambíguo.

Havia ainda um problema de diagnóstico: sem um identificador que atravesse a execução, "deu erro às
14h" produz quatrocentas linhas de trinta requisições intercaladas e nenhuma forma de separar as da
pessoa que reclamou.

## Opções consideradas

**Um endpoint de health só.** Simples, e é o que a maioria dos serviços faz. Rejeitado porque força
escolher entre um health que não checa nada — inútil para o load balancer — e um que checa tudo —
perigoso para o liveness, porque transforma falha de dependência em reinício.

**Readiness que checa todas as dependências, obrigatórias ou não.** Rejeitado porque uma dependência
opcional indisponível passa a tirar a instância de serviço sem necessidade.

**Correlação passada por parâmetro** em cada função. Explícito, e rejeitado: polui a assinatura de todo
código de negócio com um argumento que não é do domínio, e basta alguém esquecer de repassar uma vez
para o rastro se perder em silêncio.

## Decisão

`/health/live` nunca faz I/O: responde apenas que o processo está de pé. `/health/ready` executa as
probes das dependências **obrigatórias** registradas no composition root, com timeout curto, e responde
`503` sem vazar a exceção.

Toda dependência aberta na composição registra, na mesma mudança, uma probe de readiness e um callback
de shutdown no `Lifecycle`. Os callbacks fecham uma única vez, em ordem inversa à abertura.

`SIGTERM` e `SIGINT` param novas entradas, drenam o que está em voo e executam o `Lifecycle`. O
`SHUTDOWN_TIMEOUT_MS` permanece menor que o `stop_grace_period` do orquestrador.

A borda aceita ou gera `x-request-id`, devolve o valor na resposta e o registra em log JSON. A
correlação é herdada do contexto de execução, nunca passada à mão. O logger redige campos sensíveis
recursivamente.

Configuração obrigatória ausente derruba o boot. Em particular: se o backend declarou autenticação e a
configuração dela não está presente, o processo não sobe — nunca degrada para API aberta.

O detalhamento está em `docs/padroes/10-observabilidade.md` e em `docs/runbook.md`.

## Consequências

O deploy passa a falhar cedo e alto em vez de tarde e em silêncio: falta de configuração aparece no
boot, dependência morta aparece na readiness, e requisição em voo sobrevive ao encerramento.

Em troca, registrar uma dependência nova custa duas coisas em vez de uma — a probe e o shutdown —, e
esquecer qualquer das duas é uma meia-implementação que passa no CI. Não há gate que detecte readiness
que retorna sucesso sem checar; isso é revisão.

Métricas, traces, dashboards, alertas e SLO dependem do backend de telemetria corporativo e não são
simulados por este baseline. O que existe aqui funciona sem eles.
