# Deploy

`intelicity.yaml` é a fonte central das unidades executáveis, comandos e estratégias de deploy deste serviço. API, worker, job e Lambda são processos independentes mesmo quando compartilham o mesmo domínio e a mesma imagem.


## Unidades em container

`deploy-container.yml` valida o projeto, constrói uma imagem imutável e a publica no ECR por GitHub OIDC. Configure `AWS_ROLE_ARN`, `AWS_REGION` e `ECR_REPOSITORY` como variables do environment protegido `homolog`.

O workflow entrega a imagem; a plataforma executa a mesma digest com o comando da unidade em `intelicity.yaml`. API é serviço contínuo; worker é serviço contínuo; job é disparado pelo scheduler. Não coloque SSH ou credenciais AWS permanentes no repositório.




Use expand/contract para banco de dados. Homolog, smoke/performance e rollback documentado precedem produção. Promova a mesma digest/artefato; não reconstrua por ambiente.
