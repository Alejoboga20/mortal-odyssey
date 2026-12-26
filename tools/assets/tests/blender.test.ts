import { chmodSync, mkdirSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { blenderArguments, resolveBlender, runBlender } from '../src/blender.ts';
import { temporaryWorkspace, write } from './temporary-workspace.ts';

/** Stands in for Blender. The job is the last argument. */
function fakeBlender(root: string, script: string, name = 'blender'): string {
  const file = path.join(root, name);
  write(
    file,
    `#!${process.execPath}\nconst job = JSON.parse(process.argv.at(-1) || '{}');\n${script}`,
  );
  chmodSync(file, 0o755);
  return file;
}
const job = { command: 'doctor', glb: 'out.glb' } as const;

describe('resolveBlender', () => {
  it('prefers BLENDER_BIN, then PATH', () => {
    const { root } = temporaryWorkspace();
    const configured = fakeBlender(root, '', 'configured');
    const onPath = fakeBlender(root, '');
    expect(resolveBlender({ BLENDER_BIN: configured, PATH: root })).toBe(configured);
    expect(resolveBlender({ BLENDER_BIN: '', PATH: `/nowhere${path.delimiter}${root}` })).toBe(
      onPath,
    );
  });

  it('accepts a macOS application', () => {
    const { root } = temporaryWorkspace();
    const file = fakeBlender(root, '', 'Blender.app/Contents/MacOS/Blender');
    expect(resolveBlender({ BLENDER_BIN: path.join(root, 'Blender.app') })).toBe(file);
  });

  it('never falls back when BLENDER_BIN is wrong, and says how to fix it', () => {
    const { root } = temporaryWorkspace();
    fakeBlender(root, '');
    mkdirSync(path.join(root, 'folder'));
    for (const name of ['missing', 'folder']) {
      expect(() => resolveBlender({ BLENDER_BIN: path.join(root, name), PATH: root })).toThrow(
        /cannot be executed.*ASSET_PIPELINE/,
      );
    }
    expect(() => resolveBlender({ PATH: '/nowhere' })).toThrow('set BLENDER_BIN');
  });
});

describe('runBlender', () => {
  it('passes the job as one argument after the separator', () => {
    const glb = 'a "quoted" path; $(x).glb';
    const args = blenderArguments({ ...job, glb }, 'report.json');
    expect(args).toContain('--background');
    expect(args.at(-2)).toBe('--');
    expect(JSON.parse(args.at(-1) ?? '')).toEqual({ ...job, glb, report: 'report.json' });
  });

  it('returns the report and isolates the home folder', async () => {
    const { root } = temporaryWorkspace();
    const executable = fakeBlender(
      root,
      `require('fs').writeFileSync(job.report, JSON.stringify({ home: process.env.HOME }))`,
    );
    const report = (await runBlender(job, { executable, timeoutMs: 10_000 })) as { home: string };
    expect(report.home).not.toBe(process.env['HOME']);
  });

  it('reports the output of a failure', async () => {
    const { root } = temporaryWorkspace();
    const executable = fakeBlender(root, `console.error('ValueError: bad'); process.exit(1)`);
    await expect(runBlender(job, { executable, timeoutMs: 10_000 })).rejects.toThrow(
      /exit code 1[^]*ValueError: bad/,
    );
  });

  it('rejects a run without a result, a timeout and a broken executable', async () => {
    const { root } = temporaryWorkspace();
    const silent = fakeBlender(root, '', 'silent');
    const endless = fakeBlender(root, 'setInterval(() => {}, 1000)', 'endless');
    await expect(runBlender(job, { executable: silent, timeoutMs: 10_000 })).rejects.toThrow(
      'without reporting',
    );
    await expect(runBlender(job, { executable: endless, timeoutMs: 200 })).rejects.toThrow(
      'took longer than 0.2 s',
    );
    await expect(
      runBlender(job, { executable: path.join(root, 'none'), timeoutMs: 200 }),
    ).rejects.toThrow('could not start');
  });
});
