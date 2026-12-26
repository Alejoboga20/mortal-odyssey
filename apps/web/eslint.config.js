import { react } from '@mortal-odyssey/eslint-config/react';

export default [
  // Vendored from the shadcn/ui registry; kept as generated.
  { ignores: ['src/components/ui/**'] },
  ...react(import.meta.dirname),
];
