import type { Object3D } from 'three';

/**
 * Hangs an item on a socket of a character and returns how to take it off. Items are made in the
 * axes of their socket, so there is nothing to correct: see docs/art-direction/ART_FOUNDATION.md.
 */
export function attachToSocket(character: Object3D, socketName: string, item: Object3D) {
  const socket = character.getObjectByName(socketName);
  if (!socket) throw new Error(`The character has no "${socketName}"`);
  socket.add(item);
  return () => {
    socket.remove(item);
  };
}
