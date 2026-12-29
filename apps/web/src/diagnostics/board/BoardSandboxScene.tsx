import { useFrame, useThree } from '@react-three/fiber';
import { hexKey, type HexKey } from '@mortal-odyssey/game-core';
import { useEffect, useMemo, useRef } from 'react';

import {
  BlockedOverlay,
  BoardCamera,
  BoardLights,
  BoardPointerControls,
  CursorOverlay,
  HexBoard,
  HoverOverlay,
  MarkerOverlay,
  NO_DECORATIONS,
  PathOverlay,
  PLACEHOLDER_DECORATIONS,
  ReachableOverlay,
  SelectionOverlay,
  TileLabels,
  useBoard,
} from '../../features/board-rendering/scene.ts';
import { SceneCanvas } from '../../scenes/SceneCanvas.tsx';
import { useBoardSandboxStore } from './board-sandbox-store.ts';
import { CharacterTokens } from './CharacterTokens.tsx';
import {
  boundaryOf,
  sandboxCamera,
  selectWithMouse,
  unreachableTiles,
  useMovement,
  useSandboxBoard,
} from './sandbox-board.ts';
import { SandboxModels } from './SandboxModels.tsx';
import { SessionMarkers } from './SessionMarkers.tsx';

/** Shows the session with the board renderer. Not a game scene, and not the game's look. */
export default function BoardSandboxScene() {
  const model = useSandboxBoard();
  const showDecorations = useBoardSandboxStore((state) => state.view.decorations);
  const showModels = useBoardSandboxStore((state) => state.view.models);
  const { hover } = useBoardSandboxStore.getState();
  const decorations = useMemo(
    () => ({
      ...(showDecorations ? PLACEHOLDER_DECORATIONS : NO_DECORATIONS),
      ...(showModels && { grass: SandboxModels }),
    }),
    [showDecorations, showModels],
  );
  return (
    <SceneCanvas>
      <color attach="background" args={[model.theme.background]} />
      <BoardCamera rig={sandboxCamera} bounds={model.bounds} />
      <BoardPointerControls rig={sandboxCamera} />
      <BoardLights bounds={model.bounds} />
      <HexBoard model={model} decorations={decorations} onHover={hover} onSelect={selectWithMouse}>
        <SessionOverlays />
        <SessionMarkers />
        <CharacterTokens />
        <PointedTiles />
        <SceneSampler />
      </HexBoard>
    </SceneCanvas>
  );
}

function SessionOverlays() {
  const { model } = useBoard();
  const session = useBoardSandboxStore((state) => state.game.session);
  const activeCharacter = useBoardSandboxStore((state) => state.activeCharacter);
  const view = useBoardSandboxStore((state) => state.view);
  const { reachable, plan, pathCosts } = useMovement();
  const { reachability: showReach, path: showPath } = view;

  // The start is reachable too, but the token stands there.
  const ahead = useMemo(() => reachable.filter(({ previous }) => previous !== null), [reachable]);
  const reachableCoordinates = useMemo(() => ahead.map(({ coordinate }) => coordinate), [ahead]);
  const unreachable = useMemo(
    () => (view.unreachable ? unreachableTiles(session, activeCharacter) : []),
    [view.unreachable, session, activeCharacter],
  );
  const boundary = useMemo(
    () => (view.boundary ? boundaryOf(session) : []),
    [view.boundary, session],
  );
  const coordinateLabels = useMemo(
    () => model.tiles.map(({ view: { coordinate } }) => ({ coordinate, text: hexKey(coordinate) })),
    [model],
  );
  const costLabels = useMemo(() => {
    // One number per tile. Where a tile is both reachable and on the path, they are equal.
    const costs = new Map<HexKey, number>(showPath ? pathCosts : []);
    if (showReach) for (const { coordinate, cost } of ahead) costs.set(hexKey(coordinate), cost);
    // Labels are drawn over everything, and would hide the tokens.
    for (const position of Object.values(session.positions)) {
      costs.delete(hexKey(position));
    }
    return model.tiles.flatMap(({ view: { coordinate } }) => {
      const cost = costs.get(hexKey(coordinate));
      return cost === undefined ? [] : [{ coordinate, text: String(cost) }];
    });
  }, [model, session, ahead, pathCosts, showReach, showPath]);

  return (
    <>
      {showReach && <ReachableOverlay coordinates={reachableCoordinates} />}
      <BlockedOverlay coordinates={unreachable} />
      {showPath && plan?.found && <PathOverlay path={plan.path} />}
      <MarkerOverlay coordinates={boundary} />
      {view.coordinates && <TileLabels labels={coordinateLabels} offset={-0.24} />}
      {view.costs && <TileLabels labels={costLabels} offset={0.24} />}
    </>
  );
}

/** Apart from the rest, because these change often. */
function PointedTiles() {
  const hovered = useBoardSandboxStore((state) => state.hovered);
  const selected = useBoardSandboxStore((state) => state.selected);
  const cursor = useBoardSandboxStore((state) => state.cursor);
  const isShown = useBoardSandboxStore((state) => state.view.selection);
  if (!isShown) return null;
  return (
    <>
      <HoverOverlay coordinate={hovered} />
      <SelectionOverlay coordinate={selected} />
      <CursorOverlay coordinate={cursor} />
    </>
  );
}

const SAMPLE_SECONDS = 0.5;

/** Reports what the renderer really did, twice per second. */
function SceneSampler() {
  const { model } = useBoard();
  const gl = useThree((state) => state.gl);
  const elapsed = useRef({ seconds: 0, frames: 0 });

  useFrame((_, delta) => {
    const current = elapsed.current;
    current.seconds += delta;
    current.frames += 1;
    if (current.seconds < SAMPLE_SECONDS) return;
    // These are the counts of the previous frame, shadows included.
    const { calls, triangles } = gl.info.render;
    const { zoom, azimuth, elevation } = sandboxCamera.pose;
    const degrees = Math.round((azimuth * 180) / Math.PI) % 360;
    useBoardSandboxStore.getState().setSample({
      tileCount: model.tiles.length,
      framesPerSecond: Math.round(current.frames / current.seconds),
      drawCalls: calls,
      triangles,
      zoom: Math.round(zoom * 100) / 100,
      azimuthDegrees: degrees < 0 ? degrees + 360 : degrees + 0,
      elevationDegrees: Math.round((elevation * 180) / Math.PI),
    });
    elapsed.current = { seconds: 0, frames: 0 };
  });
  useEffect(
    () => () => {
      useBoardSandboxStore.getState().setSample(null);
    },
    [],
  );
  return null;
}
