# ADR 0001: ler a base de qualidade do pavimento sem escrever nela

- Status: accepted, parcialmente superseded by ADR 0005 (a origem continua somente leitura)
- Data: 2026-12-21
- Decisores: Tiago Bega

## Contexto

Os dados do painel de pavimento vêm do banco que hoje alimenta o Power BI de qualidade do pavimento:
`qualidade_pav.fato_rugosidade`, `public.segmentos_10m`, `public.dim_div_adm` e
`public.dim_div_reg` (dicionário de dados de 11/12/2026). Essas tabelas são produzidas por outro time e
outros processos. Esta API é só mais um leitor.

O requisito de desempenho do painel (RNF-04, proposta: até 2 s no p95 com mais de 5 anos de
histórico) favorece agregados prontos, como visões materializadas por mês e divisão. Elas exigiriam
criar um schema e atualizá-lo depois do dia 3 de cada mês. Em 21/12/2026 foi decidido que o banco fica
como está: acesso somente leitura.

## Opções consideradas

**Schema próprio com visões materializadas.** Daria as consultas mais rápidas, mas cria objetos num
banco que não é nosso, um job de atualização e uma migração a aplicar num ambiente que não
controlamos. Descartada pela decisão de não alterar o banco.

**Ler somente e agregar a cada pedido.** Não muda nada no banco de origem. O custo é de desempenho:
cada resumo junta o fato com os trechos de 10 m. Escolhida.

**Copiar os dados para um banco próprio.** Daria liberdade de modelagem, mas duplica a base, cria uma
carga para manter e uma segunda fonte da verdade. Fica como saída se a leitura direta não atingir a
meta de desempenho.

## Decisão

A API lê as tabelas de origem e não escreve nelas. O usuário do `DATABASE_URL` deve ter só `SELECT`
nessas tabelas, e a conexão abre as transações em modo leitura
(`options=-c default_transaction_read_only=on` na URL), para que um erro de código não consiga gravar.

O serviço não tem tabelas próprias: o outbox fica desligado, não há worker nem job, e por isso nenhuma
tabela `platform_*` é usada (doutrina 07). `pnpm db:migrate` nunca roda contra esta base, e
`migrations/` fica só com o que a factory gerou.

As junções usam as colunas `(osm_id, segment_id)` e não a expressão `osm_id || '-' || segment_id` do
dicionário, que impede o uso de índice.

## Consequências

- Não é permitido criar tabela, visão, índice ou extensão na base de origem. Uma necessidade dessas
  vira pedido ao dono da base ou uma nova ADR.
- Funções que dependem de extensão, como `unaccent`, só podem ser usadas se já existirem na origem. A
  busca sem acento (RF-COM-06) precisa de outra solução.
- O desempenho depende dos índices que já existem. Se a medição da fase 5 não atingir o RNF-04, o
  próximo passo é um cache em memória por mês e filtro (os dados mudam uma vez por mês), e depois a
  cópia para um banco próprio.
- Nenhum gate fiscaliza a leitura somente; quem fiscaliza é a permissão do usuário no banco e o modo
  de leitura da conexão.
