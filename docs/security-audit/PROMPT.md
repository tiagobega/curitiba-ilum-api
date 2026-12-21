# Auditoria de segurança — prompt

Este é um exame **eventual**, não um gate de PR. Rode antes de um go-live, depois de uma mudança
grande na borda ou na autenticação, ou periodicamente (trimestral é um ritmo razoável). Ele não
substitui os gates que já rodam a cada PR: formato, lint, tipos, fronteiras arquiteturais, testes,
auditoria de dependências, SBOM e varredura da imagem.

Copie o texto abaixo para um agente com acesso ao repositório.

---

Audite este backend em busca de falhas de segurança. Antes de começar, detecte a stack real
(linguagem, framework HTTP, ORM/driver, mecanismo de autenticação, mensageria, arquivos de deploy) e
adapte cada categoria ao equivalente dela. Este é um serviço de back-end sem frontend próprio: não
force achados de UI.

**1. Isolamento de inquilino.** Identifique primeiro QUAL é o mecanismo de isolamento deste projeto —
filtro por `tenant_id`/organização na porta do repositório, middleware, RLS no banco, ou nenhum.
Depois procure consultas de listagem, busca, agregação, relatório e exportação que não apliquem esse
filtro. Se o projeto não for multi-inquilino, diga isso explicitamente em vez de inventar achado.

**2. Autorização no servidor.** O `AuthenticatedPrincipal` carrega `groups` e `scopes`. Para cada
rota que faça escrita, administração ou leitura de dado sensível, confirme se existe verificação de
privilégio no servidor — não apenas autenticação. Liste as rotas que autenticam mas não autorizam.
Verifique também a lista de caminhos públicos (`isPublicPath`): ela é a superfície que dispensa
autenticação, e crescer ali é silencioso.

**3. IDOR.** Percorra TODOS os handlers de rota, não amostras. Para cada rota que busque, altere ou
delete um objeto por identificador vindo de path, query ou body, confirme se há verificação de que o
objeto pertence ao chamador ou ao inquilino dele. Inclua os consumers: uma mensagem também carrega
identificadores e o handler também precisa checar posse.

**4. Segredos.** Procure chaves, tokens, senhas, segredos de assinatura e credenciais embutidos em
código, configuração, `docker-compose.yml`, charts, CI, scripts e documentação. Atenção especial a
valores padrão que passam na validação de ambiente e viram segredo real se ninguém sobrescrever, e à
ausência de verificação que rejeite esses padrões em `HOMOLOG` e `PROD`. Verifique o histórico do git
por segredo commitado.

**5. Entrada e saída.** Na borda HTTP: rotas sem schema de validação, entrada do usuário concatenada
em query SQL/NoSQL, URL controlada pelo chamador usada em requisição de saída (SSRF), redirecionamento
aberto. Em webhooks: assinatura verificada com comparação em tempo constante e antes de qualquer
efeito colateral. Se o projeto renderizar HTML, e-mail ou markdown, aí sim avalie XSS e sanitização.

**6. Vazamento em log.** Este baseline sanitiza chaves sensíveis recursivamente e proíbe registrar
payload de mensagem. Confirme se isso continua verdade: procure log que receba corpo de request,
payload de envelope, token, header de autorização ou dado pessoal, e casos em que o sanitizador foi
contornado por interpolação de string.

## Regras

- Reporte apenas o que você verificou no código real. Nada de especulação. Para cada achado:
  arquivo, número exato da linha, trecho, por que é explorável e severidade (crítica, alta, média,
  baixa, informativa).
- Liste arquivo por arquivo, linha por linha.
- Registre também o que verificou e está **correto**. Isso vira a seção de pontos fortes e prova a
  cobertura da auditoria.
- Quando uma categoria não tiver superfície neste projeto, diga isso explicitamente.
- Anote condições de explorabilidade: flag, configuração insegura necessária, perfil de deploy.

## Saída

Preencha `docs/security-audit/findings.json` seguindo o formato do arquivo existente e rode:

```
python -m venv docs/security-audit/.venv-audit
docs/security-audit/.venv-audit/bin/pip install reportlab matplotlib
docs/security-audit/.venv-audit/bin/python docs/security-audit/generate_report.py
```

O script gera `docs/security-audit/relatorio-auditoria-seguranca.pdf` com capa, resumo executivo,
gráficos por severidade e categoria, pontos fortes, tabela de achados, recomendações priorizadas e,
ao final, o texto completo de cada issue pronta para colar no GitHub.

A separação é proposital: o julgamento fica no JSON, revisável em diff e versionado; a formatação
fica no script, determinística e reexecutável. Ao corrigir um achado, atualize o JSON e regere.
