# ADR 0006: atualizar o resumo quando o usuário pedir

- Status: accepted
- Data: 2026-12-23
- Decisores: Tiago Bega

## Contexto

A ADR 0005 previa um job diário, disparado por um agendador externo, para trazer da base de origem os meses
novos ou corrigidos. Não há agendador definido, o dado muda uma vez por mês, e quem usa o painel sabe quando
uma medição nova chegou.

## Opções consideradas

**Job diário com agendador externo.** Atualiza sozinho, mas exige mais uma peça para operar e roda quase
sempre sem novidade. Descartada por enquanto.

**Rota que responde na hora e atualiza em segundo plano.** Exige guardar o andamento e uma segunda rota para
consultá-lo. Só compensa se a atualização demorar minutos. Descartada por enquanto.

**Rota que atualiza e responde ao terminar.** Quem pediu recebe o resultado. Escolhida.

## Decisão

`POST /v1/pavement/refresh`, com a mesma autenticação das outras rotas e sem corpo, faz a atualização da
ADR 0005 e devolve os meses que entraram, os que vieram vazios e quantos já estavam em dia.

Só uma atualização roda por vez: a segunda recebe 409 `REFRESH_IN_PROGRESS`. Com a origem fora do ar, a
resposta é 503 e os dados já gravados continuam valendo.

O comando `pavement.refresh-summary` continua, agora sem horário, para a primeira carga e para forçar um mês
(`--month`) ou todos (`--all`).

Esta ADR substitui, na ADR 0005, o disparo diário. O resto dela continua valendo.

## Consequências

- Nada se atualiza sozinho: se ninguém pedir, o mês novo não aparece no painel.
- A API também passa a precisar de `SOURCE_DATABASE_URL`. Sem ela, a API sobe e só esta rota responde 503.
- Uma mudança na malha recarrega todos os meses num pedido só (23 s na base sintética grande). Um proxy com
  prazo menor pode cortar a resposta, mas a atualização continua no servidor e cada mês é gravado inteiro.
- Se a medição na base real mostrar pedidos de minutos, a opção em segundo plano volta à mesa.
