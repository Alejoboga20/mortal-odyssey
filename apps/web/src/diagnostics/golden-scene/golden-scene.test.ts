import {
  HEX_DIRECTIONS,
  hexDistance,
  hexKey,
  hexNeighbor,
  hexToWorld,
  type HexCoordinate,
  type HexDirection,
} from '@mortal-odyssey/game-core';
import { BoxGeometry, Group, Mesh, type Matrix4, MeshStandardMaterial, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';

import { CONTEXT_SCALES } from '../../features/board-rendering/context-scale.ts';
import type { Models } from '../../hooks/use-models.ts';
import { committedAsset } from '../../test/fake-assets.ts';
import { movementFrom, viewBoard, visibleFigures } from './board-views.ts';
import * as combat from './combat-layout.ts';
import { batchProps, GOLDEN_ASSETS, modelTiles } from './drawn.ts';
import * as exploration from './exploration-layout.ts';
import { ACTIONS, clipOf, equipmentOf, FIGURES, type FigureId } from './figures.ts';
import { useGoldenSceneStore } from './golden-scene-store.ts';
import { at, layRoad, TILE_PATHS } from './placement.ts';

const viewAt = (stage: exploration.Stage, party: 'pair' | 'four' = 'four') => {
  const placed = exploration.partyPlacements(stage, 'road', party);
  return {
    placed,
    model: viewBoard(exploration.BOARD, exploration.explorationAt(stage, placed)),
  };
};
const FOGGY = exploration.STAGES.filter((stage) => stage !== 'whole board');

describe('content', () => {
  it('only uses approved assets of the registry, and all eight references', () => {
    const references = new Set<string>();
    for (const id of GOLDEN_ASSETS) {
      const { review } = committedAsset(id);
      expect(review?.status, id).toBe('approved');
      if (review) references.add(review.reference);
    }
    for (let number = 1; number <= 8; number += 1) expect(references).toContain(`GR-0${number}`);
  });

  it('names tiles with the paths that they were made with', () => {
    for (const [id, path] of Object.entries(TILE_PATHS)) {
      expect(committedAsset(id).parameters?.path ?? []).toEqual(path);
    }
  });

  it('continues the road on every next tile, up to both edges of the board', () => {
    const tiles = new Map(exploration.TILES.map((tile) => [hexKey(tile.coordinate), tile]));
    const crosses = (coordinate: HexCoordinate, edge: number) => {
      const tile = tiles.get(hexKey(coordinate));
      return (
        tile &&
        (TILE_PATHS[tile.assetId] ?? []).some((each) => (each + tile.turns) % 6 === edge % 6)
      );
    };
    let exits = 0;
    for (const { coordinate } of exploration.TILES) {
      for (const edge of HEX_DIRECTIONS.keys()) {
        const next = crosses(hexNeighbor(coordinate, edge as HexDirection), edge + 3);
        if (next === undefined) exits += crosses(coordinate, edge) ? 1 : 0;
        else expect(next, `${hexKey(coordinate)}, edge ${edge}`).toBe(crosses(coordinate, edge));
      }
    }
    expect(exits).toBe(2);
  });

  it('refuses a road that the approved tiles cannot make', () => {
    expect(() => layRoad(at(-1, 0), [at(0, 0)], at(-1, 1), () => false)).toThrow(RangeError);
  });

  it('plays only clips that a model has, whatever is carried', () => {
    const chosen = useGoldenSceneStore.getState();
    for (const id of Object.keys(FIGURES) as FigureId[]) {
      const clips = committedAsset(FIGURES[id].assetId).runtime?.animations.map(({ name }) => name);
      for (const action of ACTIONS) {
        for (const soldierWeapon of [
          'weapon-bronze-xiphos',
          'weapon-hoplite-spear',
          'none',
        ] as const) {
          expect(clips).toContain(
            clipOf(id, action, equipmentOf(id, { ...chosen, soldierWeapon })),
          );
        }
      }
    }
  });
});

describe('places', () => {
  it('gives everyone a free tile, and keeps things on their tiles', () => {
    const scenes = [
      ...exploration.STAGES.flatMap((stage) =>
        exploration.STANDINGS.map((standing) => ({
          board: exploration.BOARD,
          props: exploration.PROPS,
          figures: [...exploration.partyPlacements(stage, standing, 'four'), exploration.MINOTAUR],
        })),
      ),
      {
        board: combat.BOARD,
        props: combat.PROPS,
        figures: [...combat.partyPlacements('four'), combat.MINOTAUR],
      },
    ];
    for (const { board, props, figures } of scenes) {
      const taken = figures.map(({ coordinate }) => hexKey(coordinate));
      expect(new Set(taken).size).toBe(figures.length);
      for (const key of taken) expect(board.tiles.get(key)?.traversable, key).toBe(true);
      for (const { coordinate, offset = [0, 0] } of props) {
        expect(board.tiles.has(hexKey(coordinate))).toBe(true);
        expect(Math.hypot(...offset)).toBeLessThan(0.75);
      }
    }
  });

  it('uses the same models at both scales, and changes the size of what surrounds them', () => {
    expect(CONTEXT_SCALES.combat.figure).toBe(CONTEXT_SCALES.exploration.figure);
    expect(CONTEXT_SCALES.combat.tree).toBeGreaterThan(2 * CONTEXT_SCALES.exploration.tree);
  });
});

describe('fog', () => {
  /** Every asset as a small box, with the nodes that the scene asks for. */
  const models = new Map(
    GOLDEN_ASSETS.map((id) => {
      const scene = new Group();
      for (const name of ['surface', 'decorations', 'column', 'column-broken', 'pedestal']) {
        const mesh = new Mesh(new BoxGeometry(0.1, 0.1, 0.1), new MeshStandardMaterial());
        mesh.name = name;
        scene.add(mesh);
      }
      return [id, { scene }];
    }),
  ) as unknown as Models;
  const temple = {
    assetId: 'building-temple-base',
    coordinate: exploration.TEMPLE_TILE,
    scaleOf: 'building',
  } as const;

  it.each(FOGGY)('leaves nothing of an unknown tile to draw: %s', (stage) => {
    const { model } = viewAt(stage);
    const unknown = model.tiles.filter(({ status }) => status === 'unknown');
    expect(unknown.length).toBeGreaterThan(0);
    for (const { view } of unknown) expect(view.terrainId).toBe('unknown');

    const props = [temple, ...exploration.PROPS];
    const drawn = modelTiles(models, model, exploration.TILES, props);
    expect(drawn).toHaveLength(model.tiles.length - unknown.length);
    expect(drawn.every(({ tile }) => tile.status !== 'unknown')).toBe(true);
    const places = batchProps(models, model, CONTEXT_SCALES.exploration, props).flatMap(
      ({ matrices }) =>
        matrices.map((matrix: Matrix4) => new Vector3().setFromMatrixPosition(matrix)),
    );
    expect(places.length).toBeGreaterThan(0);
    for (const { x, z } of places) {
      for (const { view } of unknown) {
        const centre = hexToWorld(view.coordinate, 1);
        expect(Math.hypot(centre.x - x, centre.z - z)).toBeGreaterThan(0.75);
      }
    }
  });

  it('shows the Minotaur only while someone sees its tile', () => {
    const seen = (stage: exploration.Stage) =>
      visibleFigures(viewAt(stage, 'pair').model, [exploration.MINOTAUR]).length === 1;
    expect(exploration.STAGES.filter(seen)).toEqual(['whole board', 'at the wood']);
  });

  it('remembers tiles that were left behind', () => {
    const statuses = new Set(viewAt('at the wood').model.tiles.map(({ status }) => status));
    expect(statuses).toEqual(new Set(['visible', 'discovered', 'unknown']));
  });

  it('plans no way over unknown tiles', () => {
    const { model, placed } = viewAt('arrival');
    const [soldier] = placed;
    if (!soldier) throw new Error('There is no soldier');
    const { reachable } = movementFrom(model, soldier.coordinate, [], null);
    expect(reachable.length).toBeGreaterThan(3);
    const known = new Set(
      model.tiles.flatMap(({ view, status }) =>
        status === 'unknown' ? [] : [hexKey(view.coordinate)],
      ),
    );
    for (const each of reachable) {
      expect(known).toContain(hexKey(each));
      expect(hexDistance(each, soldier.coordinate)).toBeLessThanOrEqual(3);
    }
  });
});
