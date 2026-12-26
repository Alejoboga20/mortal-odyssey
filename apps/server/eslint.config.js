import { base } from '@mortal-odyssey/eslint-config/base';

export default [
  ...base(import.meta.dirname),
  {
    // Nest modules are intentionally empty classes configured by a decorator.
    files: ['src/**/*.module.ts'],
    rules: { '@typescript-eslint/no-extraneous-class': 'off' },
  },
];
