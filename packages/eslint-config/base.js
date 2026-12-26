import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import tseslint from 'typescript-eslint';

/**
 * Type-aware rules for every TypeScript package.
 *
 * @param {string} rootDirectory The consuming package's `import.meta.dirname`.
 */
export function base(rootDirectory) {
  return tseslint.config(
    {
      ignores: [
        'dist/**',
        'dist-dev/**',
        'src/generated/**',
        'playwright-report/**',
        'test-results/**',
      ],
    },
    {
      files: ['**/*.{ts,tsx}'],
      extends: [js.configs.recommended, ...tseslint.configs.recommendedTypeChecked],
      languageOptions: {
        parserOptions: { projectService: true, tsconfigRootDir: rootDirectory },
      },
      rules: {
        '@typescript-eslint/consistent-type-imports': 'error',
        '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      },
    },
    {
      // `expect(object.method)` on mocks is safe and common.
      files: ['**/*.test.ts', '**/*.test.tsx'],
      rules: { '@typescript-eslint/unbound-method': 'off' },
    },
    prettier,
  );
}
