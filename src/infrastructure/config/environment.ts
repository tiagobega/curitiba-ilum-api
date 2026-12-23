import { z } from 'zod';

/** A opcao que abre toda sessao do Postgres em modo leitura, crua ou codificada na URL. */
const READ_ONLY_URL = /default_transaction_read_only(=|%3D)on/i;

const schema = z.object({
  STAGE: z.enum(['DEV', 'HOMOLOG', 'PROD', 'TEST']).default('DEV'),
  SERVICE_NAME: z.string().min(1).default('curitiba-ilum-api'),
  SERVICE_VERSION: z.string().min(1).default('0.1.0'),
  // Sem endpoint, o SDK de telemetria nao sobe. O backend corporativo ainda nao foi escolhido.
  OTEL_EXPORTER_OTLP_ENDPOINT: z.url().optional(),
  COMMIT_SHA: z.string().min(1).default('local'),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  READINESS_TIMEOUT_MS: z.coerce.number().int().min(1).max(10_000).default(1_000),
  SHUTDOWN_TIMEOUT_MS: z.coerce.number().int().min(1_000).max(60_000).default(10_000),
  HOST: z.string().default('0.0.0.0'),
  PORT: z.coerce.number().int().min(1).max(65_535).default(3000),
  // Vazio nega toda origem cruzada. Preencher e uma decisao explicita, nao um default permissivo.
  CORS_ALLOWED_ORIGINS: z.string().default(''),
  // Limite por instancia. Com N replicas o teto real e N vezes este valor: veja docs/padroes/11-contratos-http.md.
  RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(100_000).default(100),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1_000).max(3_600_000).default(60_000),
  // Proxies confiaveis (IPs ou CIDRs separados por virgula) cujo X-Forwarded-For vale como IP do
  // cliente. Vazio nao confia em ninguem. Atras de proxy sem isto, todo cliente divide um balde do
  // rate limit; com `true` amplo, qualquer um falsificaria o IP. Por isso so lista explicita.
  TRUST_PROXY: z
    .string()
    .regex(
      /^([0-9A-Fa-f:.]+(\/\d{1,3})?(,[0-9A-Fa-f:.]+(\/\d{1,3})?)*)?$/,
      'Use IPs ou CIDRs separados por virgula.',
    )
    .default(''),
  MAX_REQUEST_BODY_BYTES: z.coerce.number().int().min(1_024).max(52_428_800).default(1_048_576),
  // URL publica da API para o "try it" do /docs atras de proxy com prefixo (ex.: /api). Opcional.
  OPENAPI_SERVER_URL: z.string().min(1).optional(),
  // Login proprio do /docs em HOMOLOG e PROD (ADR 0037): o usuario e o SHA-256 da senha, em hex. Mais
  // de um digest, separados por virgula, deixa trocar a senha sem cortar quem ainda usa a antiga.
  // Sem os dois, o /docs publicado responde 403: negado, nunca aberto.
  DOCS_USER: z.string().min(1).optional(),
  DOCS_PASSWORD_SHA256: z
    .string()
    .regex(/^[0-9a-fA-F]{64}(,[0-9a-fA-F]{64})*$/, 'Use SHA-256 em hex, separados por virgula.')
    .transform((value) => value.toLowerCase().split(','))
    .optional(),
  // Outbox duravel (ADRs 0020 e 0023). Desligado, o evento e entregue so em memoria, depois do
  // commit, e nenhuma tabela PLATFORM_OUTBOX e consultada. Ligue quando um modulo depender de evento.
  OUTBOX_ENABLED: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  // Relay do outbox (ADR 0020): intervalo, lote, reserva, novas tentativas e retencao.
  OUTBOX_POLL_MS: z.coerce.number().int().min(100).max(60_000).default(1_000),

  OUTBOX_BATCH_SIZE: z.coerce.number().int().min(1).max(500).default(50),
  OUTBOX_LEASE_MS: z.coerce.number().int().min(1_000).max(600_000).default(30_000),
  OUTBOX_RETRY_DELAY_MS: z.coerce.number().int().min(100).max(3_600_000).default(5_000),
  OUTBOX_MAX_RETRY_DELAY_MS: z.coerce.number().int().min(1_000).max(86_400_000).default(600_000),
  OUTBOX_RETENTION_DAYS: z.coerce.number().int().min(1).max(365).default(7),
  BASIC_AUTH_USERNAME: z.string().min(1),
  BASIC_AUTH_PASSWORD: z.string().min(32),
  // A base propria do servico: resumo mensal do pavimento e tabelas da plataforma (ADR 0005).
  DATABASE_URL: z
    .string()
    .min(1)
    .refine(
      (url) => !READ_ONLY_URL.test(url),
      'DATABASE_URL e a base propria, com escrita. A base de origem vai em SOURCE_DATABASE_URL.',
    ),
  // A base de origem do pavimento, de outro time. So a atualizacao a usa. A URL precisa abrir a sessao em modo
  // leitura, para que um erro de codigo nao consiga gravar la (ADR 0001).
  SOURCE_DATABASE_URL: z
    .string()
    .refine(
      (url) => READ_ONLY_URL.test(url),
      'Adicione ?options=-c%20default_transaction_read_only%3Don.',
    )
    .optional(),
  DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
  // Cidade servida pelo modulo pavement: codigo IBGE de 7 digitos. O padrao e Curitiba.
  PAVEMENT_IBGE_CODE: z
    .string()
    .regex(/^\d{7}$/, 'Use o codigo IBGE de 7 digitos.')
    .default('4106902'),
  // Teto de linhas de GET /v1/pavement/segments: um mes inteiro sai numa resposta so (ADR 0002).
  PAVEMENT_SEGMENTS_MAX_ROWS: z.coerce.number().int().min(1).max(1_000_000).default(200_000),
});

export type Environment = z.infer<typeof schema>;

/**
 * Segredos que o `.env.example` distribui. Sao publicos por definicao: quem le o repositorio da
 * factory os conhece. Passar no comprimento minimo nao os torna secretos.
 */
const PLACEHOLDER_SECRETS = new Set(['replace-with-at-least-32-characters', 'replace-me']);
const SECRET_KEYS = ['WEBHOOK_SIGNING_SECRET', 'BASIC_AUTH_PASSWORD', 'API_KEY_SECRET'] as const;

function assertRealSecrets(environment: Environment): void {
  // Em DEV e TEST o placeholder e conveniente e nao protege nada de real. Em ambiente publicado ele
  // significa assinatura de webhook forjavel e credencial conhecida, entao o boot precisa falhar.
  if (environment.STAGE !== 'HOMOLOG' && environment.STAGE !== 'PROD') return;
  const offenders = SECRET_KEYS.filter((key) => {
    const value = (environment as Record<string, unknown>)[key];
    return typeof value === 'string' && PLACEHOLDER_SECRETS.has(value);
  });
  if (offenders.length > 0) {
    throw new Error(
      `Refusing to start in ${environment.STAGE} with placeholder secrets: ${offenders.join(', ')}. ` +
        'Replace them with real values before deploying.',
    );
  }
}

function assertDocsLoginIsComplete(environment: Environment): void {
  // Metade da configuracao nao liga o login e deixaria o /docs em 403 sem ninguem saber por que.
  if ((environment.DOCS_USER === undefined) !== (environment.DOCS_PASSWORD_SHA256 === undefined)) {
    throw new Error('DOCS_USER and DOCS_PASSWORD_SHA256 must be set together, or neither.');
  }
}

export function loadEnvironment(source: NodeJS.ProcessEnv = process.env): Environment {
  const environment = schema.parse(source);
  assertRealSecrets(environment);
  assertDocsLoginIsComplete(environment);

  return environment;
}
