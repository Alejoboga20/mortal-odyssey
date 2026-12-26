import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useAssetStudioStore } from '../../stores/asset-studio-store.ts';
import {
  applicationPage,
  committedAsset,
  committedManifest,
  stubAssetFiles,
} from '../../test/fake-assets.ts';
import AssetStudioPage from './AssetStudioPage.tsx';

const MANIFEST = '/assets/manifest.json';
const initialState = useAssetStudioStore.getInitialState();
const manifestWith = (...assets: unknown[]) => ({
  [MANIFEST]: () => Response.json({ version: 1, assets }),
});

beforeEach(() => {
  useAssetStudioStore.setState(initialState, true);
  window.history.replaceState(null, '', '/asset-studio');
});
afterEach(() => {
  window.history.replaceState(null, '', '/');
  vi.unstubAllGlobals();
});

const assetButton = (name: string) => screen.findByRole('button', { name: new RegExp(name) });
const row = (name: string) => screen.getByRole('row', { name: new RegExp(`^${name}`) });

describe('library', () => {
  it('lists, searches, filters and selects assets', async () => {
    stubAssetFiles(
      manifestWith(...committedManifest.assets, {
        ...committedAsset('column-test'),
        id: 'other',
        name: 'Other',
        category: 'props',
      }),
    );
    render(<AssetStudioPage />);
    expect(await screen.findAllByRole('listitem')).toHaveLength(
      committedManifest.assets.length + 1,
    );
    expect(screen.getByRole('img', { name: 'Preview of Column test' })).toHaveAttribute(
      'src',
      expect.stringContaining('/assets/previews/diagnostics/column-test.png?v='),
    );

    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'TEST anim' } });
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'nothing' } });
    expect(screen.getByText('No asset matches.')).toBeInTheDocument();
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '' } });
    fireEvent.change(screen.getByRole('combobox', { name: 'Category' }), {
      target: { value: 'props' },
    });
    expect(screen.getAllByRole('listitem')).toHaveLength(1);

    fireEvent.click(await assetButton('Other'));
    expect(window.location.search).toBe('?asset=other');
    expect(screen.getByRole('heading', { name: 'Other' })).toBeInTheDocument();
  });

  it('selects the asset in the address, and says when it is unknown', async () => {
    stubAssetFiles();
    window.history.replaceState(null, '', '/asset-studio?asset=column-test');
    const { unmount } = render(<AssetStudioPage />);
    expect(await screen.findByRole('heading', { name: 'Column test' })).toBeInTheDocument();
    unmount();
    window.history.replaceState(null, '', '/asset-studio?asset=gone');
    render(<AssetStudioPage />);
    expect(await screen.findByText(/No asset is registered as "gone"/)).toBeInTheDocument();
  });

  it('keeps valid entries when others are not', async () => {
    const column = committedAsset('column-test');
    const escaping = { ...column, id: 'escaping', runtimePath: 'models/../../secret.glb' };
    stubAssetFiles(manifestWith(column, column, escaping, 7));
    render(<AssetStudioPage />);
    expect(await screen.findAllByRole('listitem')).toHaveLength(1);
    const problems = screen.getAllByRole('alert').map(({ textContent }) => textContent);
    expect(problems).toEqual([
      expect.stringContaining('registered twice'),
      expect.stringContaining('"escaping" is invalid'),
      expect.stringContaining('Entry 4 is invalid'),
    ]);
  });

  it.each([
    ['missing', applicationPage, 'pnpm assets:manifest'],
    ['of another version', () => Response.json({ version: 2, assets: [] }), 'not supported'],
    ['refused', () => new Response(null, { status: 500 }), 'answered 500'],
  ])('explains a manifest that is %s, and recovers', async (_, answer, message) => {
    stubAssetFiles({ [MANIFEST]: answer });
    render(<AssetStudioPage />);
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    stubAssetFiles();
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    expect(await screen.findAllByRole('listitem')).toHaveLength(committedManifest.assets.length);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('replaces missing and broken previews', async () => {
    const withoutPreview = { ...committedAsset('column-test'), previewPath: undefined };
    stubAssetFiles(manifestWith(withoutPreview, committedAsset('geometry-test')));
    render(<AssetStudioPage />);
    expect(await screen.findAllByText('No preview')).toHaveLength(1);
    fireEvent.error(screen.getByRole('img', { name: 'Preview of Geometry test' }));
    expect(screen.getAllByText('No preview')).toHaveLength(2);
  });
});

describe('information', () => {
  const open = async (asset: object) => {
    stubAssetFiles(manifestWith(asset));
    window.history.replaceState(null, '', '/asset-studio?asset=animation-test');
    render(<AssetStudioPage />);
    await screen.findByRole('table', { name: 'Geometry' });
  };
  const asset = committedAsset('animation-test');
  const ready = (changes: object = {}) => {
    if (!asset.runtime) throw new Error('The committed asset has no statistics');
    const metrics = asset.runtime;
    const clips = [
      { name: 'turn-and-bob', durationSeconds: 2, isPlayable: true },
      { name: 'orphan', durationSeconds: 1, isPlayable: false },
    ];
    act(() => {
      useAssetStudioStore
        .getState()
        .setModel({ status: 'ready', metrics: { ...metrics, ...changes }, clips });
    });
  };

  it('tells recorded from observed values', async () => {
    await open(asset);
    expect(row('Triangles')).toHaveTextContent('40not loaded');
    expect(screen.getByRole('status', { name: 'Validation' })).toHaveTextContent('passed');
    expect(screen.getByRole('status', { name: 'Source vertices' })).toHaveTextContent('24');
    ready({ triangleCount: 41 });
    expect(row('Triangles')).toHaveTextContent('4041 (differs)');
    expect(row('Vertices')).toHaveTextContent(/7272$/);
  });

  it('never invents missing values, and shows failed validation', async () => {
    const unknown = { runtime: undefined, source: undefined, blenderVersion: undefined };
    const issues = [{ severity: 'error', code: 'INVALID_GLB', message: 'Broken' }];
    await open({ ...asset, ...unknown, issues });
    expect(row('Vertices')).toHaveTextContent('unknown');
    expect(screen.getByRole('status', { name: 'Blender' })).toHaveTextContent('unknown');
    expect(screen.getByRole('status', { name: 'Validation' })).toHaveTextContent('failed');
    expect(screen.getByText('error INVALID_GLB: Broken')).toBeInTheDocument();
  });

  it('controls animations only when there are some', async () => {
    await open(asset);
    expect(screen.queryByRole('region', { name: 'Animation' })).not.toBeInTheDocument();
    ready();
    const controls = within(screen.getByRole('region', { name: 'Animation' }));
    const playback = controls.getByRole('status', { name: 'Playback' });
    expect(controls.getByRole('alert')).toHaveTextContent('"orphan" moves nothing');
    expect(playback).toHaveTextContent('playing');
    fireEvent.click(controls.getByRole('button', { name: 'Pause' }));
    expect(playback).toHaveTextContent('paused');
    fireEvent.click(controls.getByRole('button', { name: 'Play' }));
    fireEvent.change(controls.getByRole('combobox', { name: 'Speed' }), {
      target: { value: '0.5' },
    });
    fireEvent.click(controls.getByRole('checkbox', { name: 'Loop' }));
    expect(useAssetStudioStore.getState().playback).toMatchObject({
      status: 'playing',
      speed: 0.5,
      isLooping: false,
      restarts: 0,
    });

    // Playing after the end starts again.
    act(() => {
      useAssetStudioStore.getState().finish();
    });
    fireEvent.click(controls.getByRole('button', { name: 'Play' }));
    expect(useAssetStudioStore.getState().playback.restarts).toBe(1);
  });

  it('shows why a model could not be loaded', async () => {
    await open(asset);
    act(() => {
      useAssetStudioStore.getState().setModel({ status: 'failed', message: 'No such file' });
    });
    expect(screen.getByRole('alert')).toHaveTextContent('No such file');
  });

  it('changes the view and hides the panels', async () => {
    await open(asset);
    for (const label of ['Ground grid', 'Axes: X red, Y green, Z blue', 'Wireframe']) {
      fireEvent.click(screen.getByRole('checkbox', { name: label }));
    }
    fireEvent.click(screen.getByRole('button', { name: 'Reset camera' }));
    fireEvent.click(screen.getByRole('button', { name: 'Hide panels' }));
    expect(useAssetStudioStore.getState()).toMatchObject({
      cameraResets: 1,
      view: {
        arePanelsOpen: false,
        isGridVisible: false,
        areAxesVisible: true,
        isWireframe: true,
      },
    });
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
  });
});
