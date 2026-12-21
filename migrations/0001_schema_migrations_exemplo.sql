-- Exemplo. Renomeie ou remova ao criar a primeira migracao real do seu dominio.
--
-- Regras deste diretorio:
--   1. o nome e NNNN_descricao.sql, com quatro digitos; a ordem de aplicacao vem do nome;
--   2. migracao ja aplicada e imutavel: o runner compara o checksum e falha se o arquivo mudar;
--   3. nao ha downgrade automatico; para reverter, escreva a migracao de correcao;
--   4. prefira mudanca compativel (adicionar coluna anulavel, criar indice CONCURRENTLY) para
--      que a versao anterior do servico continue funcionando durante o deploy.

CREATE TABLE IF NOT EXISTS exemplo (
    id          UUID PRIMARY KEY,
    criado_em   TIMESTAMPTZ NOT NULL DEFAULT now()
);
