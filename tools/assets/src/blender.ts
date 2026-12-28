import { spawn } from 'node:child_process';
import { accessSync, constants, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

import { AssetError } from './errors.ts';
import { withStagingDirectory } from './files.ts';
import { blenderEntryPoint } from './workspace.ts';

export type BlenderJob =
  | { command: 'doctor'; glb: string }
  | {
      command: 'generate';
      generator: string;
      parameters?: Record<string, unknown>;
      blend: string;
      glb: string;
    }
  | { command: 'export'; blend: string; glb: string }
  | {
      command: 'preview';
      glb: string;
      views: Partial<Record<PreviewView, string>>;
      resolution: number;
      samples: number;
      equipment?: { socket: string; glb: string }[];
      clip?: string;
      seconds?: number;
    }
  | {
      command: 'icon';
      glb: string;
      icon: string;
      direction: readonly number[];
      roll: number;
      resolution: number;
      samples: number;
    };

export const PREVIEW_VIEWS = ['perspective', 'front', 'side', 'rear', 'gameplay'] as const;
export type PreviewView = (typeof PREVIEW_VIEWS)[number];

const INSTALL_HELP = 'See "Blender" in docs/ASSET_PIPELINE.md.';

function isExecutableFile(file: string): boolean {
  try {
    accessSync(file, constants.X_OK);
    return statSync(file).isFile();
  } catch {
    return false;
  }
}

/** BLENDER_BIN when it is set, otherwise `blender` from PATH. */
export function resolveBlender(env: NodeJS.ProcessEnv): string {
  const configured = env['BLENDER_BIN'];
  if (configured) {
    // On macOS the application is a folder.
    const file = configured.endsWith('.app')
      ? path.join(configured, 'Contents/MacOS/Blender')
      : configured;
    if (isExecutableFile(file)) return path.resolve(file);
    throw new AssetError(
      `BLENDER_BIN is "${configured}", which cannot be executed. ${INSTALL_HELP}`,
    );
  }
  for (const directory of (env['PATH'] ?? '').split(path.delimiter)) {
    for (const name of ['blender', 'blender.exe']) {
      const file = path.join(directory, name);
      if (directory && isExecutableFile(file)) return file;
    }
  }
  throw new AssetError(`Blender was not found. Install it and set BLENDER_BIN. ${INSTALL_HELP}`);
}

export function blenderArguments(job: BlenderJob, report: string): string[] {
  return [
    '--background',
    '--factory-startup',
    '--offline-mode',
    '--disable-autoexec',
    '--python-exit-code',
    '1',
    '--python',
    blenderEntryPoint,
    '--',
    JSON.stringify({ ...job, report }),
  ];
}

export interface RunOptions {
  executable: string;
  timeoutMs: number;
  /** Shows Blender's own output while it runs. */
  verbose?: boolean | undefined;
}

/** Runs one job in its own process and returns what the job reported. */
export function runBlender(job: BlenderJob, options: RunOptions): Promise<unknown> {
  return withStagingDirectory(async (directory) => {
    const report = path.join(directory, 'report.json');
    // Keeps personal settings out of the result, and the personal folder's name out of .blend files.
    const home = path.join(directory, 'home');
    mkdirSync(home);
    await execute(options, blenderArguments(job, report), { ...process.env, HOME: home });
    if (!existsSync(report)) {
      throw new AssetError(`Blender finished "${job.command}" without reporting a result`);
    }
    return JSON.parse(readFileSync(report, 'utf8')) as unknown;
  });
}

const OUTPUT_LINES_IN_ERRORS = 25;

function execute(
  { executable, timeoutMs, verbose }: RunOptions,
  args: string[],
  env: NodeJS.ProcessEnv,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    let isTimedOut = false;
    const timer = setTimeout(() => {
      isTimedOut = true;
      child.kill('SIGKILL');
    }, timeoutMs);

    for (const stream of [child.stdout, child.stderr]) {
      stream.setEncoding('utf8');
      stream.on('data', (text: string) => {
        output += text;
        if (verbose) process.stderr.write(text);
      });
    }
    child.on('error', (error) => {
      clearTimeout(timer);
      reject(new AssetError(`Blender could not start: ${error.message}. ${INSTALL_HELP}`));
    });
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      if (code === 0) {
        resolve();
        return;
      }
      const reason = isTimedOut
        ? `took longer than ${timeoutMs / 1000} s and was stopped. Use --timeout to allow more`
        : `failed (${signal ?? `exit code ${code}`})`;
      const tail = output.trimEnd().split('\n').slice(-OUTPUT_LINES_IN_ERRORS).join('\n');
      reject(new AssetError(`Blender ${reason}\n${tail}`));
    });
  });
}
