import { existsSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';

import type { AssetIssue, AssetMetadata } from '@mortal-odyssey/contracts';

import {
  buildManifest,
  checkRegistry,
  describeAsset,
  hasErrors,
  writeManifest,
  writeValidationReports,
} from './assets.ts';
import { PREVIEW_VIEWS, resolveBlender, type PreviewView, type RunOptions } from './blender.ts';
import { loadDefinitions, selectDefinitions, type Definition } from './definitions.ts';
import { runDoctor } from './doctor.ts';
import { AssetError } from './errors.ts';
import {
  buildModel,
  isIconCurrent,
  isPreviewCurrent,
  renderIcon,
  renderPreviews,
} from './pipeline.ts';
import { createWorkspace, repositoryRoot } from './workspace.ts';

const HELP = `Usage: pnpm assets <command> [asset ...] [options]

Commands
  list       Registered assets
  doctor     Check Blender, GLB export and the asset folders
  generate   Run generators: .blend, GLB, preview, icon, manifest
  export     Export .blend files that were made by hand: GLB, preview, manifest
  preview    Render previews, and the icon if there is one, of the exported GLB
  validate   Validate exported GLB files
  manifest   Rebuild the runtime manifest
  check      Validate everything, including that the manifest is current. Changes nothing

Selecting assets (generate, export, preview, validate)
  <asset>              By identifier, several allowed
  --category <name>    A whole category
  --all                Everything that applies

Options
  --views <list>       preview: ${PREVIEW_VIEWS.join(',')} or all. 
                       Default: perspective
  --no-preview         generate, export: skip rendering, icons included
  --timeout <seconds>  Per Blender run. Default: 300
  --verbose            Show Blender's output

Exit codes: 0 success, 1 failure, 2 the model succeeded but its preview did not.
Only doctor, generate, export and preview need Blender. See docs/ASSET_PIPELINE.md.`;

const EXIT_FAILURE = 1;
const EXIT_PREVIEW_FAILED = 2;

const { values, positionals } = parseArgs({
  // pnpm passes a separating "--" on.
  args: process.argv.slice(2).filter((argument) => argument !== '--'),
  allowPositionals: true,
  allowNegative: true,
  options: {
    all: { type: 'boolean' },
    category: { type: 'string' },
    help: { type: 'boolean', short: 'h' },
    preview: { type: 'boolean', default: true },
    timeout: { type: 'string', default: '300' },
    verbose: { type: 'boolean' },
    views: { type: 'string', default: 'perspective' },
  },
});
const [command, ...ids] = positionals;

const workspace = createWorkspace();
const relative = (file: string) => path.relative(process.cwd(), file);
function message(error: unknown): string {
  if (error instanceof AssetError) return error.message;
  return error instanceof Error ? (error.stack ?? error.message) : String(error);
}

function timeoutMs(): number {
  const seconds = Number(values.timeout);
  if (!(seconds > 0)) throw new AssetError('--timeout needs a positive number of seconds');
  return seconds * 1000;
}

function blenderOptions(): RunOptions {
  return {
    executable: resolveBlender(process.env),
    timeoutMs: timeoutMs(),
    verbose: values.verbose,
  };
}

function parseViews(): PreviewView[] {
  if (values.views === 'all') return [...PREVIEW_VIEWS];
  return values.views.split(',').map((name) => {
    const view = PREVIEW_VIEWS.find((known) => known === name);
    if (!view) throw new AssetError(`Unknown view "${name}". Known: ${PREVIEW_VIEWS.join(', ')}`);
    return view;
  });
}

function select(definitions: Definition[], isApplicable = (_: Definition) => true): Definition[] {
  const selected = selectDefinitions(definitions, { ids, ...values });
  // Naming an asset that does not apply is an error, explained later. A group just skips it.
  return selected.filter((definition) => ids.includes(definition.id) || isApplicable(definition));
}

function printIssues(issues: readonly AssetIssue[]) {
  for (const { severity, code, message: text } of issues) {
    console.log(`  ${severity.toUpperCase()} ${code}: ${text}`);
  }
}

const STATISTICS = [
  ['bytes', (asset) => asset.fileSizeBytes],
  ['triangles', (asset) => asset.runtime?.triangleCount],
  ['vertices', (asset) => asset.runtime?.vertexCount],
  ['meshes', (asset) => asset.runtime?.meshCount],
  ['materials', (asset) => asset.runtime?.materialCount],
  [
    'size (m)',
    ({ runtime }) =>
      runtime && `${runtime.dimensions.x} × ${runtime.dimensions.y} × ${runtime.dimensions.z}`,
  ],
  ['animations', (asset) => asset.runtime?.animations.map(({ name }) => name).join(' ') || 'none'],
] satisfies [string, (asset: AssetMetadata) => string | number | undefined][];

/** With the previous state, so that iterations can be compared. */
function printStatistics(asset: AssetMetadata, before: AssetMetadata | null = null) {
  const parts = STATISTICS.map(([name, read]) => {
    const now = read(asset) ?? 'unknown';
    const was = before ? (read(before) ?? 'unknown') : now;
    return `${name} ${was === now ? now : `${was} -> ${now}`}`;
  });
  console.log(`  ${parts.join(', ')}`);
}

async function updateManifest(definitions: Definition[]) {
  const { manifest, missing } = await buildManifest(workspace, definitions);
  writeManifest(workspace, manifest);
  writeValidationReports(workspace, definitions, manifest);
  console.log(`Manifest: ${manifest.assets.length} assets in ${relative(workspace.manifest)}`);
  for (const { id } of missing) console.log(`  Left out ${id}: it has no GLB yet`);
}

async function build(definitions: Definition[], source: 'generator' | 'blend') {
  const options = blenderOptions();
  let exitCode = 0;
  const selected = select(definitions, ({ generator }) => (source === 'generator') === !!generator)
    // Previews of characters show their equipment, which must exist by then.
    .sort((a, b) => (a.equipment?.length ?? 0) - (b.equipment?.length ?? 0));
  for (const definition of selected) {
    const { id } = definition;
    console.log(`\n${id}`);
    const before = await describeAsset(workspace, definition).catch(() => null);
    try {
      const { hasChanged } = await buildModel(workspace, definition, source, options);
      console.log(`  Model: ${hasChanged ? 'written' : 'unchanged'}`);
    } catch (error) {
      console.error(`  Model: FAILED. ${message(error)}`);
      exitCode = EXIT_FAILURE;
      continue;
    }
    if (!values.preview) {
      console.log('  Preview: skipped');
    } else if (isPreviewCurrent(workspace, definition)) {
      console.log('  Preview: unchanged');
    } else {
      try {
        const [file] = await renderPreviews(workspace, definition, ['perspective'], options);
        console.log(`  Preview: ${relative(file ?? '')}`);
      } catch (error) {
        console.error(`  Preview: FAILED, the model was kept. ${message(error)}`);
        exitCode ||= EXIT_PREVIEW_FAILED;
      }
    }
    if (values.preview && !isIconCurrent(workspace, definition)) {
      try {
        console.log(`  Icon: ${relative(await renderIcon(workspace, definition, options))}`);
      } catch (error) {
        console.error(`  Icon: FAILED, the model was kept. ${message(error)}`);
        exitCode ||= EXIT_PREVIEW_FAILED;
      }
    }
    const after = await describeAsset(workspace, definition);
    if (after) {
      printStatistics(after, before);
      printIssues(after.issues);
    }
  }
  console.log();
  await updateManifest(definitions);
  return exitCode;
}

async function preview(definitions: Definition[]) {
  const options = blenderOptions();
  const views = parseViews();
  let exitCode = 0;
  for (const definition of select(definitions)) {
    try {
      const files = await renderPreviews(workspace, definition, views, options);
      if (definition.icon) files.push(await renderIcon(workspace, definition, options));
      console.log([definition.id, ...files.map((file) => `  ${relative(file)}`)].join('\n'));
    } catch (error) {
      console.error(`${definition.id}: FAILED. ${message(error)}`);
      exitCode = EXIT_FAILURE;
    }
  }
  await updateManifest(definitions);
  return exitCode;
}

async function validate(selected: Definition[]) {
  let exitCode = 0;
  for (const definition of selected) {
    const asset = await describeAsset(workspace, definition);
    const isValid = asset !== null && !hasErrors(asset.issues);
    console.log(`${isValid ? 'OK    ' : 'FAILED'} ${definition.id}`);
    if (asset) {
      printStatistics(asset);
      printIssues(asset.issues);
    } else {
      console.log('  There is no GLB. Generate or export it');
    }
    if (!isValid) exitCode = EXIT_FAILURE;
  }
  return exitCode;
}

async function check(definitions: Definition[]) {
  const exitCode = await validate(definitions);
  const built = await buildManifest(workspace, definitions);
  const problems = checkRegistry(workspace, definitions, built);
  for (const problem of problems) console.log(`FAILED ${problem}`);
  if (problems.length === 0) console.log('Manifest OK');
  return problems.length > 0 ? EXIT_FAILURE : exitCode;
}

async function doctor() {
  const checks = await runDoctor(workspace, process.env, timeoutMs());
  for (const { name, isOk, detail } of checks) {
    console.log(`${isOk ? 'OK    ' : 'FAILED'} ${name}: ${detail}`);
  }
  return checks.every(({ isOk }) => isOk) ? 0 : EXIT_FAILURE;
}

async function main(): Promise<number> {
  if (values.help || !command) {
    console.log(HELP);
    return command || values.help ? 0 : EXIT_FAILURE;
  }
  const envFile = path.join(repositoryRoot, '.env');
  if (existsSync(envFile)) process.loadEnvFile(envFile);

  if (command === 'doctor') return doctor();
  const definitions = loadDefinitions(workspace);
  switch (command) {
    case 'list':
      for (const { id, category, name } of definitions)
        console.log(`${id}  (${category})  ${name}`);
      return 0;
    case 'generate':
      return build(definitions, 'generator');
    case 'export':
      return build(definitions, 'blend');
    case 'preview':
      return preview(definitions);
    case 'validate':
      return validate(ids.length === 0 && !values.category ? definitions : select(definitions));
    case 'manifest':
      await updateManifest(definitions);
      return 0;
    case 'check':
      return check(definitions);
    default:
      throw new AssetError(`Unknown command "${command}".\n\n${HELP}`);
  }
}

try {
  process.exitCode = await main();
} catch (error) {
  console.error(message(error));
  process.exitCode = EXIT_FAILURE;
}
