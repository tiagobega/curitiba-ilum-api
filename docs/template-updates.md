# Atualizações da factory

Este repositório registra a origem e a versão da Intelicity Backend Factory em `.copier-answers.yml`.

```bash
intelicity backend status
intelicity backend update
```

O update exige Git limpo, cria uma branch, aplica a última release estável e executa `pnpm quality`. Use `--open-pr` para também fazer commit, push e abrir a PR. Conflitos ficam em arquivos `.rej` e nunca são enviados automaticamente.

Em projetos Oracle, `intelicity backend update --domain <domínio>` também funciona quando a versão
já é a atual: reaplica a resposta `domain` mantendo `_commit` e usa uma branch separada do eixo
`domain`. Renomeie a tabela conforme `docs/migrations.md`, com os processos que usam o outbox
parados, antes de subir o código com a resposta nova.

O workflow semanal `backend-template-update` executa o mesmo fluxo com uma GitHub App. A organização deve fornecer `INTELICITY_AUTOMATION_CLIENT_ID` e `INTELICITY_AUTOMATION_PRIVATE_KEY`; sem isso, o job fica pulado. Leia a documentação da factory antes de habilitar a app em produção.

## Se a atualização falhar no meio do caminho

O `intelicity backend update` cria a branch antes de rodar o quality gate. Se o gate falhar, a branch e o diff ficam preservados para correção — e uma nova tentativa vai recusar recriar a mesma branch. Para continuar de onde parou, resolva o problema manualmente na branch indicada pelo erro. Para recomeçar do zero, saia dela e apague-a antes de rodar o comando de novo:

```bash
git switch -
git branch -D chore/update-backend-template-<versão>
```

## Adicionar um módulo

Uma unidade nova ou o adaptador de persistência entram sem recriar o projeto:

```bash
intelicity backend add service worker
intelicity backend add persistence postgres
```

O comando lê o `.copier-answers.yml`, muda **uma** resposta e reaplica o template mantendo a versão
atual — `_commit` não se move. Exige Git limpo, cria uma branch `feat/backend-add-*`, para em `.rej`
se houver conflito e executa pnpm quality.

Não edite o `.copier-answers.yml` à mão para isso: fazer pelo comando reaproveita as validações do
gerador e reaplica o template; editar o arquivo não faz nem uma coisa nem outra.

Remover um módulo, trocar de engine e trocar o adaptador de autenticação ainda não têm comando,
porque apagam arquivos que o time pode ter editado. Consulte a factory antes de fazer à mão.
