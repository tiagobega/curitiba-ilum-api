# ADR 0005: gravar o resumo mensal do pavimento numa base própria

- Status: accepted, com o disparo diário superseded by ADR 0006
- Data: 2026-12-23
- Decisores: Tiago Bega

## Contexto

A ADR 0001 decidiu que o serviço leria a base de origem a cada pedido, sem tabelas próprias nem job. A
ADR 0004 registrou o resumo mensal como caminho futuro, porque a API não tinha onde gravar. Agora ela pode
ter a própria base.

A qualidade do pavimento é apurada uma vez por mês. Refazer a cada chamada a soma dos trechos de 10 m, e a
extensão de cada logradouro, repete um resultado que não mudou. No app padrão, cada cidade terá o próprio
banco, e esta API já pode seguir esse formato.

## Opções consideradas

**Continuar lendo a origem, com cache em memória.** Não exige banco, mas o cache se perde a cada reinício,
não é compartilhado entre réplicas e mantém o painel dependente da origem. Descartada.

**View na base própria.** A comum refaz a conta a cada leitura; a materializada recalcula o histórico
inteiro a cada atualização. As duas ainda exigiriam copiar os dados brutos. Descartada.

**Tabela de resumo gravada por um job.** O cálculo pesado acontece uma vez por mês e por correção. Custa um
banco e um job para operar. Escolhida.

## Decisão

O serviço usa duas conexões:

- `DATABASE_URL`: a **base própria**, com escrita. As migrations rodam nela.
- `SOURCE_DATABASE_URL`: a **origem**, que continua somente leitura. Só o job a usa. O serviço recusa subir
  se a URL não abrir a sessão em modo leitura, ou se a origem estiver em `DATABASE_URL`.

O job `pavement.refresh-summary` compara a impressão digital de cada mês na origem com a gravada na última
carga, e recarrega só os meses novos ou alterados. A impressão inclui a malha de trechos: se ela mudar,
todos os meses são recarregados. Cada mês é uma transação, e só é confirmado se a soma gravada bater com a
soma da origem, calculada por outra consulta.

O resumo guarda metros por mês, segmento, par de divisões e faixa, com a extensão do logradouro. A faixa do
mês anterior **não** é gravada: cruzar dois meses do resumo é barato, e assim corrigir um mês não obriga a
recalcular o seguinte. Percentuais, ranking, comparações e alertas continuam no domínio, porque dependem do
filtro (ADR 0004).

As dez rotas e o contrato com o InteliLens não mudam.

Esta ADR substitui, na ADR 0001, a leitura direta a cada pedido e a proibição de tabelas próprias, de job e
de `pnpm db:migrate`. Substitui também a seção "Caminho futuro" da ADR 0004. Continua valendo que nada é
criado nem alterado na base de origem.

## Consequências

- O painel continua no ar se a origem cair. Ele mostra a última carga.
- Uma correção na origem só aparece depois da próxima execução do job, e não na hora.
- Um mês que sumir da origem, ou vier vazio, continua no resumo. O vazio gera um aviso no log. Nada é
  apagado sozinho.
- O job precisa de um agendador externo, e a base própria precisa de backup como qualquer outra. Se for
  perdida, `--all` a refaz a partir da origem.
- Numa base sintética de 60 mil segmentos por mês e 23 meses, a primeira carga levou 23 s, a execução sem
  novidade menos de 2 s, e o resumo ocupou 156 MB. A base real ainda precisa de medição.
