import { base } from './base.js';

const forbiddenModules = [
  'react',
  'react-dom',
  'three',
  '@react-three/*',
  'zustand',
  'howler',
  '@nestjs/*',
  '@prisma/*',
  'prisma',
  'pg',
  'socket.io',
  'socket.io-client',
  'node:*',
  '@mortal-odyssey/web',
  '@mortal-odyssey/server',
  '@mortal-odyssey/database',
];

/**
 * Rules for packages that must stay independent of frameworks, platforms and
 * infrastructure (game-core, game-content, contracts).
 *
 * @param {string} rootDirectory The consuming package's `import.meta.dirname`.
 */
export function pure(rootDirectory) {
  return [
    ...base(rootDirectory),
    {
      files: ['src/**/*.ts'],
      rules: {
        'no-restricted-imports': [
          'error',
          {
            patterns: [
              {
                group: forbiddenModules,
                message: 'This package must stay framework-independent. See docs/ARCHITECTURE.md.',
              },
            ],
          },
        ],
      },
    },
  ];
}
