import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    exclude: [...configDefaults.exclude, '.artifacts/**'],
    testTimeout: 10_000,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json-summary', 'lcov'],
      thresholds: { lines: 80, functions: 80, branches: 80, statements: 80 },
      // O piso vale sobre a regra, nao sobre o repositorio inteiro: medir tudo faz o numero subir
      // com adapter e configuracao, escondendo regra de negocio sem teste. A regra mora no core e no
      // domain e no application de cada modulo (ADR 0021); adapters sao cobertos pelas suites de
      // contrato e pelos testes de entrada.
      include: ['src/core/**', 'src/modules/*/domain/**', 'src/modules/*/application/**'],
    },
  },
});
