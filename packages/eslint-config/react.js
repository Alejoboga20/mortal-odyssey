import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';

import { base } from './base.js';

/**
 * Rules for the React application.
 *
 * @param {string} rootDirectory The consuming package's `import.meta.dirname`.
 */
export function react(rootDirectory) {
  return [
    ...base(rootDirectory),
    { files: ['**/*.{ts,tsx}'], ...reactHooks.configs.flat.recommended },
    { files: ['src/**/*.tsx'], ...reactRefresh.configs.vite },
  ];
}
