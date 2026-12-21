import eslint from '@eslint/js';
import importX from 'eslint-plugin-import-x';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist/**', 'coverage/**', 'iac/cdk.out/**', '.artifacts/**'] },
  eslint.configs.recommended,
  {
    files: ['eslint.config.js', 'tools/**/*.mjs'],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['performance/**/*.js'],
    languageOptions: { globals: { __ENV: 'readonly' } },
  },
  ...tseslint.configs.strictTypeChecked.map((config) => ({ ...config, files: ['**/*.ts'] })),
  ...tseslint.configs.stylisticTypeChecked.map((config) => ({ ...config, files: ['**/*.ts'] })),
  {
    files: ['**/*.ts'],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    plugins: { 'import-x': importX },
    rules: {
      // Parametro prefixado com _ e deliberadamente nao usado: e o que permite manter uma
      // assinatura estavel numa implementacao inerte, como a telemetria desligada.
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-explicit-any': 'error',
      'import-x/no-cycle': 'error',
      'import-x/no-restricted-paths': [
        'error',
        {
          zones: [
            {
              target: './src/core',
              from: './src/apps',
              message: 'O core não depende de aplicações.',
            },
            {
              target: './src/core',
              from: './src/infrastructure',
              message: 'O core não depende de infraestrutura.',
            },
            {
              target: './src/core',
              from: './src/composition',
              message: 'O core não depende do composition root; é ele que depende do core.',
            },
          ],
        },
      ],
    },
  },
);
