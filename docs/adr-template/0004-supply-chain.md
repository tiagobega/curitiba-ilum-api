# ADR 0004: cadeia de suprimentos

- Status: accepted
- Data: 2026-08-29

## Contexto

Dependabot propõe atualização, mas não impede que uma versão vulnerável entre e permaneça. Um passo de
auditoria que ninguém executa não é gate; é documentação de intenção. Uma auditoria sem escape
auditável é removida no primeiro aviso sem correção, e ninguém percebe.

## Decisão

A auditoria roda no mesmo comando local e no CI, sobre dependências de produção, bloqueando conforme o
que a fonte de avisos permite afirmar. Exceções ficam em `.supply-chain.json` com `id`, `reason` e
`expires` obrigatórios; o gate falha com exceção expirada ou malformada, mesmo sem risco novo. A
supressão nativa da ferramenta não é usada, para existir uma única fonte de verdade.

O SBOM é CycloneDX, gerado do lockfile e publicado como artefato do CI. Não é gate.

A imagem publicada é escaneada com a mesma disciplina, mas com limiar próprio: bloqueia apenas o que
tem correção publicada. Vulnerabilidade de sistema operacional sem correção é reportada. Um gate que
exige dezenas de exceções sem ação possível no primeiro dia treina a equipe a carimbar exceção sem
ler, e um mecanismo de exceção desacreditado não protege nada.

Os estágios de runtime removem `npm` e `pip` das imagens base. A aplicação não os usa em produção, e
mantê-los embarcava as vulnerabilidades das dependências deles e dava a um container comprometido a
capacidade de instalar pacotes.

O inventário de licenças é publicado por build, separando aplicação de sistema operacional. Ele vira
gate por `blockedLicenses` no `.supply-chain.json`: uma dependência da aplicação com licença listada
reprova `audit:image`. A lista nasce vazia, e enquanto vazia nada é bloqueado: escolher as licenças
inaceitáveis é decisão jurídica; a engenharia entrega o mecanismo.

O `deploy-container.yml` anexa ao digest publicado uma atestação de proveniência
(`actions/attest-build-provenance`), assinada pelo OIDC do workflow, sem chave a guardar. É ela que
permite promover a imagem por digest entre ambientes (`gh attestation verify`).

## Consequências

Entrega com vulnerabilidade conhecida exige decisão explícita e datada. Exceções voltam à mesa por
decurso de prazo. Um aviso divulgado hoje pode falhar um pipeline que passava ontem — é o
comportamento desejado. A auditoria exige rede. Assinatura de release (tags e artefatos do
repositório) continua fora deste baseline, à espera da GitHub App corporativa.
