import { useFrame, useThree } from '@react-three/fiber';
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
import { hexKey } from '../../features/board-rendering/index.ts';
import { SceneCanvas } from '../../scenes/SceneCanvas.tsx';
import { useBoardSandboxStore } from './board-sandbox-store.ts';
import type { BoardFixture } from './fixtures.ts';
import { sandboxCamera, useSandboxBoard } from './sandbox-board.ts';

/** Demonstrates the board renderer. Not a game scene, and not the game's look. */
export default function BoardSandboxScene() {
  const model = useSandboxBoard();
  const showDecorations = useBoardSandboxStore((state) => state.view.decorations);
  const { hover, select } = useBoardSandboxStore.getState();
  return (
    <SceneCanvas>
      <color attach="background" args={[model.theme.background]} />
      <BoardCamera rig={sandboxCamera} bounds={model.bounds} />
      <BoardPointerControls rig={sandboxCamera} />
      <BoardLights bounds={model.bounds} />
      <HexBoard
        model={model}
        decorations={showDecorations ? PLACEHOLDER_DECORATIONS : NO_DECORATIONS}
        onHover={hover}
        onSelect={select}
      >
        <FixtureOverlays />
        <PointedTiles />
        <SceneSampler />
      </HexBoard>
    </SceneCanvas>
  );
}

function FixtureOverlays() {
  const fixture = useBoardSandboxStore((state) => state.fixture);
  const view = useBoardSandboxStore((state) => state.view);
  const { reachable, blocked, path, markers, board } = fixture;
  const reachableCoordinates = useMemo(
    () => reachable.map(({ coordinate }) => coordinate),
    [reachable],
  );
  const coordinateLabels = useMemo(
    () => board.tiles.map(({ coordinate }) => ({ coordinate, text: hexKey(coordinate) })),
    [board],
  );
  const { reachability: showReach, path: showPath } = view;
  const costLabels = useMemo(
    () => labelCosts(fixture, showReach, showPath),
    [fixture, showReach, showPath],
  );
  return (
    <>
      {showReach && <ReachableOverlay coordinates={reachableCoordinates} />}
      {showReach && <BlockedOverlay coordinates={blocked} />}
      {showPath && <PathOverlay path={path} />}
      {view.markers && <MarkerOverlay coordinates={markers} />}
      {view.coordinates && <TileLabels labels={coordinateLabels} offset={-0.24} />}
      {view.costs && <TileLabels labels={costLabels} offset={0.24} />}
    </>
  );
}

/** One number per tile: that of the path, where both exist. */
function labelCosts(fixture: BoardFixture, showReach: boolean, showPath: boolean) {
  const labels = new Map<string, { coordinate: { q: number; r: number }; text: string }>();
  const add = (coordinate: { q: number; r: number }, cost: number | undefined) => {
    if (cost !== undefined) {
      labels.set(hexKey(coordinate), { coordinate, text: String(cost) });
    }
  };
  if (showReach) for (const { coordinate, cost } of fixture.reachable) add(coordinate, cost);
  if (showPath) {
    for (const [index, coordinate] of fixture.path.entries()) {
      add(coordinate, fixture.pathCosts[index]);
    }
  }
  return [...labels.values()];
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
