import { useEffect, useRef } from 'react';

import { useInputFrame } from '../../components/controllers/use-input-frame.ts';
import type { BoardModel } from '../../features/board-rendering/index.ts';
import { inputSystem } from '../../input/index.ts';
import { BoardControls } from './board-controls.ts';
import { activeSlot, useBoardSandboxStore } from './board-sandbox-store.ts';
import { focusActiveCharacter, followActiveCharacter, sandboxCamera } from './sandbox-board.ts';

/** After a stall, held input must not make the camera jump. */
const MAX_UPDATE_SECONDS = 0.1;

/** Lets the device of the active character's player control the board, and only that one. */
export function useBoardControls(model: BoardModel): void {
  const controls = useRef<BoardControls>(null);
  const lastUpdate = useRef(0);

  useInputFrame(() => {
    controls.current ??= new BoardControls();
    const now = performance.now();
    const seconds = Math.min((now - lastUpdate.current) / 1000, MAX_UPDATE_SECONDS);
    lastUpdate.current = now;
    const state = useBoardSandboxStore.getState();
    controls.current.update(
      inputSystem.player(activeSlot(state)),
      {
        ...state,
        model,
        camera: sandboxCamera,
        confirm: () => {
          state.confirm();
          followActiveCharacter(model);
        },
        nextCharacter: () => {
          state.activateNextCharacter();
          focusActiveCharacter(model);
        },
      },
      seconds,
    );
  });

  // Devices without a player may take a free slot here. Existing assignments stay.
  useEffect(() => {
    inputSystem.setJoiningEnabled(true);
    return () => {
      inputSystem.setJoiningEnabled(false);
    };
  }, []);
}
