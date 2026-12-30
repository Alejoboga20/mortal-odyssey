import { hexKey, type HexCoordinate } from '@mortal-odyssey/game-core';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Color } from 'three';

import { BoardShade } from '../../features/board-rendering/atmosphere/BoardShade.tsx';
import { BoardEffects } from '../../features/board-rendering/atmosphere/board-effects.ts';
import { FogOfWar } from '../../features/board-rendering/atmosphere/FogOfWar.tsx';
import {
  CONTEXT_SCALES,
  type VisualContext,
} from '../../features/board-rendering/context-scale.ts';
import { findTile, isSameHex, type BoardModel } from '../../features/board-rendering/index.ts';
import { prefersLessMotion } from '../../features/board-rendering/less-motion.ts';
import { ContactShading } from '../../features/board-rendering/overlays/ContactShading.tsx';
import {
  TokenIndicator,
  type TokenIndicatorKind,
} from '../../features/board-rendering/overlays/TokenIndicator.tsx';
import {
  BoardCamera,
  BoardPointerControls,
  HexBoard,
  HoverOverlay,
  PathOverlay,
  ReachableOverlay,
  SelectionOverlay,
} from '../../features/board-rendering/scene.ts';
import { ModelTiles } from '../../features/board-rendering/terrain/ModelTiles.tsx';
import { useModels, type LoadReport, type Models } from '../../hooks/use-models.ts';
import { ATMOSPHERES } from '../../scenes/lighting/atmospheres.ts';
import { Backdrop } from '../../scenes/lighting/Backdrop.tsx';
import { DioramaLights } from '../../scenes/lighting/DioramaLights.tsx';
import { SceneCanvas } from '../../scenes/SceneCanvas.tsx';
import { movementFrom, viewBoard, visibleFigures } from './board-views.ts';
import * as combat from './combat-layout.ts';
import * as exploration from './exploration-layout.ts';
import { GOLDEN_ASSETS, modelTiles } from './drawn.ts';
import { Figure } from './Figure.tsx';
import { FIGURES } from './figures.ts';
import { frame, goldenCamera } from './golden-camera.ts';
import { useGoldenSceneStore } from './golden-scene-store.ts';
import type { FigurePlacement, PropPlacement } from './placement.ts';
import { prepareModels } from './prepare-models.ts';
import { Props } from './Props.tsx';
import { RenderSampler } from './RenderSampler.tsx';

const report = (load: LoadReport) => {
  useGoldenSceneStore.getState().update({ load });
};

/**
 * GR-09: all approved references together in the real renderer, as an exploration board and at combat scale.
 * A fixture for people to judge. It has no rules, and changes nothing outside this page.
 */
export default function GoldenScene() {
  const models = useModels(GOLDEN_ASSETS, report);
  const mode = useGoldenSceneStore((state) => state.mode);
  const atmosphere = useGoldenSceneStore((state) => state.atmosphere);
  const { board, tiles, props, figures } = useShownScene(mode);

  const effects = useEffects(models, board);

  return (
    <SceneCanvas>
      <Backdrop atmosphere={atmosphere} />
      <BoardCamera rig={goldenCamera} bounds={board.bounds} />
      <BoardPointerControls rig={goldenCamera} />
      <DioramaLights reach={board.bounds.radius + 0.5} atmosphere={atmosphere} />
      <BoardShade
        model={board}
        strength={ATMOSPHERES[atmosphere].boardShade}
        sun={ATMOSPHERES[atmosphere].sun.direction}
      />
      {models && effects && (
        <Diorama
          models={models}
          effects={effects}
          mode={mode}
          board={board}
          tiles={tiles}
          props={props}
          figures={figures}
        />
      )}
    </SceneCanvas>
  );
}

/** One for the life of the models: compiled materials keep the uniforms that they started with. */
function useEffects(models: Models | null, board: BoardModel): BoardEffects | null {
  const [effects, setEffects] = useState<BoardEffects | null>(null);
  const first = useRef(board);
  useEffect(() => {
    if (!models) return;
    const created = new BoardEffects(first.current, prefersLessMotion());
    prepareModels(models, created);
    setEffects(created);
    return () => {
      setEffects(null);
      created.dispose();
    };
  }, [models]);
  return effects;
}

/** What the store asks for, filtered by what is explored. */
function useShownScene(mode: VisualContext) {
  const stage = useGoldenSceneStore((state) => state.stage);
  const standing = useGoldenSceneStore((state) => state.standing);
  const party = useGoldenSceneStore((state) => state.party);
  const temple = useGoldenSceneStore((state) => state.temple);
  return useMemo(() => {
    if (mode === 'combat') {
      const board = viewBoard(combat.BOARD, null);
      return {
        board,
        tiles: combat.TILES,
        props: combat.PROPS,
        figures: visibleFigures(board, [...combat.partyPlacements(party), combat.MINOTAUR]),
      };
    }
    const placed = exploration.partyPlacements(stage, standing, party);
    const board = viewBoard(exploration.BOARD, exploration.explorationAt(stage, placed));
    const building: PropPlacement = {
      assetId: temple,
      coordinate: exploration.TEMPLE_TILE,
      turn: exploration.TEMPLE_TURN,
      scaleOf: 'building',
    };
    return {
      board,
      tiles: exploration.TILES,
      props: [building, ...exploration.PROPS],
      figures: visibleFigures(board, [...placed, exploration.MINOTAUR]),
    };
  }, [mode, stage, standing, party, temple]);
}

type Shown = ReturnType<typeof useShownScene>;

function Diorama({
  models,
  mode,
  board,
  tiles,
  props,
  figures,
  effects,
}: Shown & { models: Models; mode: VisualContext; effects: BoardEffects }) {
  useEffect(() => {
    effects.show(board);
  }, [effects, board]);

  const atmosphere = useGoldenSceneStore((state) => ATMOSPHERES[state.atmosphere]);
  useEffect(() => {
    const { light, shade } = atmosphere.fog;
    effects.uniforms.mistColor.value.set(light).lerp(new Color(shade), 0.35);
  }, [effects, atmosphere]);

  const scales = CONTEXT_SCALES[mode];
  const { tileRadius } = board.layout;
  const placedFigures = useMemo(
    () =>
      figures.flatMap((figure) => {
        const tile = findTile(board, figure.coordinate);
        return tile ? [{ ...figure, ...FIGURES[figure.id], position: tile.surface }] : [];
      }),
    [board, figures],
  );
  const selected = useGoldenSceneStore((state) => state.selected);
  const active = placedFigures.find(({ id }) => id === selected) ?? placedFigures[0];
  const activeTile = active?.coordinate ?? null;

  const hasOcclusion = useGoldenSceneStore((state) => state.hasOcclusion);
  useEffect(() => {
    effects.focus.set(
      hasOcclusion
        ? placedFigures.map(({ id, position, height, reach }) => ({
            id: `${mode} ${id}`,
            position,
            height: height * tileRadius,
            radius: reach * tileRadius,
            strength: id === selected ? 0.9 : 0.6,
          }))
        : [],
    );
  }, [effects, mode, hasOcclusion, placedFigures, selected, tileRadius]);
  useFrame(({ camera }, delta) => {
    effects.advance(delta, camera);
  });

  const framing = useGoldenSceneStore((state) => state.framing);
  const turn = useGoldenSceneStore((state) => state.turn);
  const activeKey = activeTile && hexKey(activeTile);
  useEffect(() => {
    // Also after the camera got other bounds, which frames the whole board.
    frame(framing, activeTile ?? { q: 0, r: 0 }, turn);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the key stands for the tile
  }, [framing, turn, activeKey, mode]);

  const terrain = useMemo(
    () => <ModelTiles tiles={modelTiles(models, board, tiles, props)} />,
    [models, board, tiles, props],
  );
  const contacts = useMemo(
    () =>
      placedFigures.map(({ position, ring }) => ({ position, radius: ring * 1.15 * tileRadius })),
    [placedFigures, tileRadius],
  );
  const hasIndicators = useGoldenSceneStore((state) => state.hasIndicators);
  const [hovered, setHovered] = useState<HexCoordinate | null>(null);

  return (
    <>
      <HexBoard
        model={board}
        terrain={terrain}
        onHover={setHovered}
        onSelect={(coordinate) => {
          const figure = placedFigures.find((each) => isSameHex(each.coordinate, coordinate));
          useGoldenSceneStore
            .getState()
            .update(
              figure ? { selected: figure.id, selectedTile: null } : { selectedTile: coordinate },
            );
        }}
      >
        <FogOfWar effects={effects} style={atmosphere.fog} sun={atmosphere.sun.direction} />
        <TileOverlays board={board} from={activeTile} figures={placedFigures} hovered={hovered} />
      </HexBoard>
      <Props models={models} board={board} scales={scales} placements={props} />
      <ContactShading contacts={contacts} />
      {placedFigures.map(({ id, position, turn: facing, ring }) => (
        <group key={`${mode} ${id}`}>
          <Figure
            id={id}
            models={models}
            position={position}
            turn={facing}
            scale={scales.figure * tileRadius}
          />
          {hasIndicators && (
            <group position={[position.x, position.y, position.z]}>
              <TokenIndicator
                key={indicatorOf(id, active?.id)}
                kind={indicatorOf(id, active?.id)}
                radius={ring * tileRadius}
              />
            </group>
          )}
        </group>
      ))}
      <RenderSampler />
    </>
  );
}

const indicatorOf = (id: string, active: string | undefined): TokenIndicatorKind => {
  if (id === active) return 'selected';
  return id === 'minotaur' ? 'threat' : 'companion';
};

/** The overlays of the board renderer, with a way that comes from `game-core`. */
function TileOverlays({
  board,
  from,
  figures,
  hovered,
}: {
  board: BoardModel;
  from: HexCoordinate | null;
  figures: readonly FigurePlacement[];
  hovered: HexCoordinate | null;
}) {
  const selectedTile = useGoldenSceneStore((state) => state.selectedTile);
  const hasMovement = useGoldenSceneStore((state) => state.hasMovement);
  const movement = useMemo(() => {
    if (!hasMovement || !from) return null;
    const others = figures
      .map(({ coordinate }) => coordinate)
      .filter((each) => !isSameHex(each, from));
    return movementFrom(board, from, others, selectedTile);
  }, [board, from, figures, hasMovement, selectedTile]);
  return (
    <>
      <HoverOverlay coordinate={hovered} />
      <SelectionOverlay coordinate={selectedTile} />
      {movement && (
        <>
          <ReachableOverlay coordinates={movement.reachable} />
          <PathOverlay path={movement.path} />
        </>
      )}
    </>
  );
}
