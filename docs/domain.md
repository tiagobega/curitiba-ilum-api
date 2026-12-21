# Domínio — Curitiba Ilum API

## Missão do bounded context

Lê a qualidade superficial do pavimento de Curitiba e serve os indicadores do painel de pavimento do InteliLens.

## Linguagem ubíqua

Registre termos, significados, sinônimos proibidos e exemplos do negócio antes de criar classes.

## Agregados e invariantes

Liste apenas após descoberta com especialistas. Para cada invariável, escreva exemplos válidos e inválidos.

## Entradas, saídas e integrações

Documente comandos/consultas/eventos recebidos, eventos publicados e sistema dono de cada dado.

## Baseline corporativo

- Segurança assume dados sensíveis: segredos e PII nunca entram em logs ou no repositório.
- APIs começam com smoke técnico de p95 menor que 300 ms; capacidade real nasce de uma spec de domínio.
- Disponibilidade e métricas são definidas por tipo de unidade em `intelicity.yaml` e no runbook.
