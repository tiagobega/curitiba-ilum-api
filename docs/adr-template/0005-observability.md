# ADR 0005: correlacao e telemetria

- Status: accepted
- Data: 2026-08-29

## Contexto

A borda HTTP gerava `request_id` e a mensageria tinha `correlation_id`, mas nada ligava os dois. Quem
publicava dentro de um request precisava repassar a correlacao na mao, e esquecer era silencioso: a
mensagem saia orfa e o problema so aparecia durante um incidente.

O backend corporativo de telemetria ainda nao foi escolhido.

## Decisao

A correlacao passa a ser propagada por contexto de execucao, nao por parametro. A api, o
worker e o job entram no contexto, junto com o nome da entrada (`entry`); o event bus herda a
correlacao quando o evento nao traz uma explicita.

`correlation_id` e `trace_id` permanecem separados. O primeiro e de negocio, pode vir de fora em
qualquer formato e atravessa sistemas sem OpenTelemetry; o segundo e tecnico e so existe onde ha
instrumentacao. O `correlation_id` vai como atributo do span, entao os dois se encontram.

O SDK do OpenTelemetry sobe apenas quando existe `OTEL_EXPORTER_OTLP_ENDPOINT`. A escolha do backend
vira configuracao, nao reescrita.

## Consequencias

- Publicar dentro de um fluxo correlacionado herda o identificador sem esforco; publicar fora dele
  falha explicitamente, em vez de gerar mensagem orfa.
- A correlacao funciona com ou sem telemetria ligada.
- Ha dois identificadores para explicar a quem le o log, em troca de nao quebrar quando a correlacao
  vier de um sistema externo.
- Metricas, logs por OTLP, amostragem e alarmes dependem do backend e continuam fora.
