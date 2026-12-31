import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Color } from 'three';

import { BoardShade } from '../../features/board-rendering/atmosphere/BoardShade.tsx';
import { BoardEffects } from '../../features/board-rendering/atmosphere/board-effects.ts';
import { FogOfWar } from '../../features/board-rendering/atmosphere/FogOfWar.tsx';
import { CONTEXT_SCALES } from '../../features/board-rendering/context-scale.ts';
import { findTile, type BoardModel } from '../../features/board-rendering/index.ts';
import { prefersLessMotion } from '../../features/board-rendering/less-motion.ts';
import { ContactShading } from '../../features/board-rendering/overlays/ContactShading.tsx';
import { TokenIndicator } from '../../features/board-rendering/overlays/TokenIndicator.tsx';
import {
  BoardCamera,
  BoardPointerControls,
  HexBoard,
  HoverOverlay,
  Instances,
  MarkerOverlay,
  ReachableOverlay,
  SelectionOverlay,
  TileLabels,
  useBoard,
} from '../../features/board-rendering/scene.ts';
import { ModelTiles } from '../../features/board-rendering/terrain/ModelTiles.tsx';
import {
  explorationTints,
  placePrisms,
} from '../../features/board-rendering/terrain/tile-instances.ts';
import { useModels, type LoadReport, type Models } from '../../hooks/use-models.ts';
import { ATMOSPHERES } from '../../scenes/lighting/atmospheres.ts';
import { Backdrop } from '../../scenes/lighting/Backdrop.tsx';
import { DioramaLights } from '../../scenes/lighting/DioramaLights.tsx';
import { SceneCanvas } from '../../scenes/SceneCanvas.tsx';
import { modelTiles } from '../golden-scene/drawn.ts';
import { useGoldenSceneStore } from '../golden-scene/golden-scene-store.ts';
import { prepareModels } from '../golden-scene/prepare-models.ts';
import { Props } from '../golden-scene/Props.tsx';
import { gameplayCameras } from './gameplay-camera.ts';
import { useGameplayStore } from './gameplay-store.ts';
import { Miniature } from './Miniature.tsx';
import { GAMEPLAY_ASSETS, PLAIN_TERRAINS, viewScene, type SceneView } from './scene-view.ts';

const report = (load: LoadReport) => {
  useGameplayStore.getState().update({ load });
};
/** The look that the Golden Scene begins with. */
const ATMOSPHERE = useGoldenSceneStore.getInitialState().atmosphere;
const LOOK = ATMOSPHERES[ATMOSPHERE];

/** Four on one tile have to fit beside each other. */
const CROWDED = 0.62;
const RING = 0.48;
/** Below the marker and still on its own tile. Higher up, a label seems to belong to the tile behind. */
const MAP_LABEL = -0.36;

/** The campaign with the board renderer and the approved models. Holds no rules. */
export default function GameplayScene() {
  const models = useModels(GAMEPLAY_ASSETS, report);
  const campaign = useGameplayStore((state) => state.campaign);
  const characterId = useGameplayStore((state) => state.characterId);
  const view = useMemo(() => viewScene(campaign, characterId), [campaign, characterId]);
  const { board, context } = view;
  const camera = gameplayCameras[context];
  const effects = useEffects(models, board);
  return (
    <SceneCanvas>
      <Backdrop atmosphere={ATMOSPHERE} />
      <BoardCamera key={`${context} camera`} rig={camera} bounds={board.bounds} />
      <BoardPointerControls key={`${context} controls`} rig={camera} />
      <DioramaLights reach={board.bounds.radius + 0.5} atmosphere={ATMOSPHERE} />
      <BoardShade model={board} strength={LOOK.boardShade} sun={LOOK.sun.direction} />
      {models && effects && <Diorama models={models} effects={effects} view={view} />}
    </SceneCanvas>
  );
}

/** As in the Golden Scene: compiled materials keep the uniforms that they started with. */
function useEffects(models: Models | null, board: BoardModel): BoardEffects | null {
  const [effects, setEffects] = useState<BoardEffects | null>(null);
  const first = useRef(board);
  useEffect(() => {
    if (!models) return;
    const created = new BoardEffects(first.current, prefersLessMotion());
    const { light, shade } = LOOK.fog;
    created.uniforms.mistColor.value.set(light).lerp(new Color(shade), 0.35);
    prepareModels(models, created);
    setEffects(created);
    return () => {
      setEffects(null);
      created.dispose();
    };
  }, [models]);
  return effects;
}

function Diorama({
  models,
  effects,
  view: { board, tiles, props, figures, reachable, markers, labels, context },
}: {
  models: Models;
  effects: BoardEffects;
  view: SceneView;
}) {
  useEffect(() => {
    effects.show(board);
  }, [effects, board]);
  useFrame(({ camera }, delta) => {
    effects.advance(delta, camera);
  });

  const { update } = useGameplayStore.getState();
  const scales = CONTEXT_SCALES[context];
  const { tileRadius } = board.layout;
  const terrain = useMemo(
    () => (
      <>
        <PlainTiles board={board} />
        <ModelTiles tiles={modelTiles(models, board, tiles, props)} />
      </>
    ),
    [models, board, tiles, props],
  );
  const placed = useMemo(
    () =>
      figures.flatMap((figure) => {
        const surface = findTile(board, figure.coordinate)?.surface;
        if (!surface) return [];
        const { x, z } = figure.offset;
        return [
          {
            ...figure,
            size: figure.sharing > 1 ? CROWDED : 1,
            position: {
              x: surface.x + x * tileRadius,
              y: surface.y,
              z: surface.z + z * tileRadius,
            },
          },
        ];
      }),
    [board, figures, tileRadius],
  );
  const contacts = useMemo(
    () =>
      placed.map(({ position, size }) => ({ position, radius: RING * 1.15 * size * tileRadius })),
    [placed, tileRadius],
  );

  return (
    <>
      <HexBoard
        model={board}
        terrain={terrain}
        onHover={(hovered) => {
          update({ hovered });
        }}
        onSelect={(selected) => {
          update({ selected });
        }}
      >
        <FogOfWar effects={effects} style={LOOK.fog} sun={LOOK.sun.direction} />
        <ReachableOverlay coordinates={reachable} />
        <MarkerOverlay coordinates={markers} />
        <PointedTiles />
        <TileLabels labels={labels} offset={context === 'combat' ? 1.05 : MAP_LABEL} />
      </HexBoard>
      <Props models={models} board={board} scales={scales} placements={props} />
      <ContactShading contacts={contacts} />
      {placed.map(({ id, assetId, items, position, kind, size, isDown }) => (
        // Another key in combat, so that nobody walks from the map into the arena.
        <Miniature
          key={`${context} ${id}`}
          models={models}
          assetId={assetId}
          items={items}
          position={position}
          scale={scales.figure * size * tileRadius}
          isDown={isDown}
        >
          <TokenIndicator key={kind} kind={kind} radius={RING * size * tileRadius} />
        </Miniature>
      ))}
    </>
  );
}

/** Apart from the rest, because these change often. */
function PointedTiles() {
  const hovered = useGameplayStore((state) => state.hovered);
  const selected = useGameplayStore((state) => state.selected);
  return (
    <>
      <HoverOverlay coordinate={hovered} />
      <SelectionOverlay coordinate={selected} />
    </>
  );
}

/** Known tiles whose terrain has no approved model yet: the prisms of the board renderer. */
function PlainTiles({ board }: { board: BoardModel }) {
  return PLAIN_TERRAINS.map((terrainId) => (
    <Prisms key={terrainId} board={board} terrainId={terrainId} />
  ));
}

function Prisms({ board, terrainId }: { board: BoardModel; terrainId: string }) {
  const { geometries, materials } = useBoard().resources;
  const { tiles, placements, tints } = useMemo(() => {
    const known = board.tiles.filter(
      ({ status, view }) => status !== 'unknown' && view.terrainId === terrainId,
    );
    return {
      tiles: known,
      placements: placePrisms(known, board),
      tints: explorationTints(known, board),
    };
  }, [board, terrainId]);
  return (
    <Instances
      geometry={geometries.prism}
      material={materials.terrain.get(terrainId) ?? materials.fallbackTerrain}
      placements={placements}
      tiles={tiles}
      tints={tints}
      hasShadow
    />
  );
}
