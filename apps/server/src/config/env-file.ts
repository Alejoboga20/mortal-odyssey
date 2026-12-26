import path from 'node:path';

/** The repository's root `.env`. Resolves the same from `src/config` and `dist/config`. */
export const ENV_FILE_PATH = path.join(import.meta.dirname, '../../../../.env');
