import path from 'node:path';

import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

import { parseWebEnv } from './config/web-env.ts';

const repositoryRoot = path.join(import.meta.dirname, '../..');

export default defineConfig(({ mode }) => {
  // The empty prefix loads every variable for this file only. The browser bundle
  // still receives nothing but VITE_* variables.
  const env = parseWebEnv(loadEnv(mode, repositoryRoot, ''));

  const server = {
    host: env.host,
    port: env.port,
    strictPort: true,
    allowedHosts: env.allowedHosts,
    // Same-origin requests work from any device, with no backend address in the browser.
    proxy: {
      '/api': env.backendUrl,
      '/socket.io': { target: env.backendUrl, ws: true },
    },
  };

  return {
    envDir: repositoryRoot,
    // Vite locks its cache directory. One per mode lets end-to-end tests ("e2e") start
    // their own server next to `pnpm dev`.
    cacheDir: `node_modules/.vite/${mode}`,
    plugins: [react(), tailwindcss()],
    server,
    preview: server,
  };
});
