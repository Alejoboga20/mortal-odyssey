import { describe, expect, it } from 'vitest';

import { definitionSchema, loadDefinitions, selectDefinitions } from '../src/definitions.ts';
import { assetPaths, resolveInside } from '../src/workspace.ts';
import { register, temporaryWorkspace, triangle } from './temporary-workspace.ts';

describe('definitions', () => {
  it('loads valid ones, ignores build records and applies defaults', () => {
    const workspace = temporaryWorkspace();
    register(workspace, triangle);
    register(workspace, { anything: true }, 'tests/triangle.build.json');
    expect(loadDefinitions(workspace)).toEqual([
      {
        ...triangle,
        expected: { ...triangle.expected, tolerance: 0.01, landmarks: [], animations: [] },
      },
    ]);
  });

  it('lists every problem with its file', () => {
    const workspace = temporaryWorkspace();
    register(workspace, triangle, 'elsewhere/triangle.json');
    register(workspace, { ...triangle, id: 'Not Valid' }, 'tests/a.json');
    register(workspace, { ...triangle, generator: 'tests/unknown' }, 'tests/triangle.json');
    expect(() => loadDefinitions(workspace)).toThrow(
      /must be stored as tests[^]*tests.a\.json[^]*kebab-case[^]*no generator "tests\/unknown"/,
    );
  });

  it('demands the source of external assets', () => {
    const external = { ...triangle, provenance: { origin: 'external', license: 'CC0-1.0' } };
    expect(definitionSchema.safeParse(external).success).toBe(false);
    const sourceUrl = 'https://example.com/triangle';
    const complete = { ...external, provenance: { ...external.provenance, sourceUrl } };
    expect(definitionSchema.safeParse(complete).success).toBe(true);
  });

  it('only selects registered assets', () => {
    const definitions = [definitionSchema.parse(triangle)];
    expect(selectDefinitions(definitions, { ids: ['triangle'] })).toHaveLength(1);
    expect(selectDefinitions(definitions, { ids: [], category: 'tests' })).toHaveLength(1);
    expect(selectDefinitions(definitions, { ids: [], all: true })).toHaveLength(1);
    expect(() => selectDefinitions(definitions, { ids: ['../x'] })).toThrow('Unknown asset');
    expect(() => selectDefinitions(definitions, { ids: [] })).toThrow('Name an asset');
  });
});

describe('paths', () => {
  it('never leave their directory', () => {
    const workspace = temporaryWorkspace();
    expect(resolveInside(workspace.root, 'a/b')).toContain(workspace.root);
    for (const relative of ['../x', '/etc/passwd', '.', 'a/../../x']) {
      expect(() => resolveInside(workspace.root, relative)).toThrow('is outside');
    }
    expect(() => assetPaths(workspace, { id: '../../../../x', category: 'tests' })).toThrow();
  });
});
