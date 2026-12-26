import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'unit',
          include: ['tests/**/*.test.ts'],
          exclude: ['tests/**/*.blender.test.ts'],
        },
      },
      // Needs Blender: see docs/ASSET_PIPELINE.md.
      {
        test: {
          name: 'blender',
          include: ['tests/**/*.blender.test.ts'],
          testTimeout: 180_000,
          hookTimeout: 180_000,
        },
      },
    ],
  },
});
