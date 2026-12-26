import 'reflect-metadata';

import { existsSync } from 'node:fs';

import { resolveTestDatabaseUrl } from '@mortal-odyssey/database/testing';

import { ENV_FILE_PATH } from '../src/config/env-file.js';

if (existsSync(ENV_FILE_PATH)) process.loadEnvFile(ENV_FILE_PATH);

process.env['DATABASE_URL'] = resolveTestDatabaseUrl(process.env);
process.env['CORS_ORIGINS'] = 'http://allowed.test';
