import { accessSync, constants, existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { z } from 'zod';

import { resolveBlender, runBlender } from './blender.ts';
import { withStagingDirectory } from './files.ts';
import { inspectGlb } from './inspect-glb.ts';
import type { Workspace } from './workspace.ts';

export interface Check {
  name: string;
  isOk: boolean;
  detail: string;
}

const reportSchema = z.object({
  blenderVersion: z.string(),
  pythonVersion: z.string(),
  renderDevices: z.array(z.string()),
});

export async function runDoctor(
  workspace: Workspace,
  env: NodeJS.ProcessEnv,
  timeoutMs: number,
): Promise<Check[]> {
  return [...checkDirectories(workspace), ...(await checkBlender(env, timeoutMs))];
}

function checkDirectories(workspace: Workspace): Check[] {
  return [workspace.metadata, workspace.sourceModels, workspace.publicAssets].map((directory) => {
    const name = path.relative(workspace.root, directory);
    if (!existsSync(directory)) return { name, isOk: false, detail: 'missing' };
    try {
      accessSync(directory, constants.R_OK | constants.W_OK);
      return { name, isOk: true, detail: 'writable' };
    } catch {
      return { name, isOk: false, detail: 'not writable by this user' };
    }
  });
}

async function checkBlender(env: NodeJS.ProcessEnv, timeoutMs: number): Promise<Check[]> {
  const checks: Check[] = [];
  try {
    const executable = resolveBlender(env);
    checks.push({ name: 'Blender executable', isOk: true, detail: executable });
    await withStagingDirectory(async (directory) => {
      const glb = path.join(directory, 'doctor.glb');
      const result = await runBlender({ command: 'doctor', glb }, { executable, timeoutMs });
      const report = reportSchema.parse(result);
      checks.push(
        { name: 'Blender version', isOk: true, detail: report.blenderVersion },
        { name: 'Python in Blender', isOk: true, detail: report.pythonVersion },
        // Previews always use the CPU. This only informs.
        { name: 'Render devices', isOk: true, detail: report.renderDevices.join(', ') || 'none' },
      );
      const { issues, runtime } = await inspectGlb(readFileSync(glb));
      const isOk = issues.length === 0 && runtime?.statistics.triangleCount === 12;
      const detail = isOk ? 'a cube was exported and loaded' : JSON.stringify({ issues, runtime });
      checks.push({ name: 'GLB export', isOk, detail });
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    checks.push({ name: 'Blender', isOk: false, detail });
  }
  return checks;
}
