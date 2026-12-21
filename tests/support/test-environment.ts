import { loadEnvironment, type Environment } from '../../src/infrastructure/config/environment.js';

/** As variaveis de um ambiente valido para testes, como texto, igual ao `.env`. */
export function testEnvironmentValues(
  overrides: Readonly<Record<string, string>> = {},
): Record<string, string> {
  return {
    STAGE: 'TEST',
    SERVICE_NAME: 'test',
    LOG_LEVEL: 'error',
    READINESS_TIMEOUT_MS: '100',
    SHUTDOWN_TIMEOUT_MS: '1000',
    HOST: '127.0.0.1',
    RATE_LIMIT_MAX: '1000',
    BASIC_AUTH_USERNAME: 'test',
    BASIC_AUTH_PASSWORD: 'x'.repeat(32),
    DATABASE_URL: 'postgresql://user:pass@localhost:5432/test',
    ...overrides,
  };
}

/**
 * Um ambiente valido para testes, montado pelo mesmo `loadEnvironment` do boot: os defaults e as
 * validacoes valem aqui tambem. Passe so o que o teste precisa mudar, como texto, igual ao `.env`.
 */
export function testEnvironment(overrides: Readonly<Record<string, string>> = {}): Environment {
  return loadEnvironment(testEnvironmentValues(overrides));
}
