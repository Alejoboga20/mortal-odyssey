import { LOCAL_PLAYER_SLOTS, type DeviceId, type LocalPlayerSlot } from './types.ts';

export interface Assignment {
  readonly deviceId: DeviceId;
  /** Kept to describe the device after it disconnects. */
  readonly deviceName: string;
}

/**
 * Which device each player uses. An assignment outlives its device: the slot stays reserved
 * until someone reassigns or removes it.
 */
export type Assignments = Readonly<Record<LocalPlayerSlot, Assignment | null>>;

export const NO_ASSIGNMENTS: Assignments = { 1: null, 2: null, 3: null, 4: null };

export function findSlot(assignments: Assignments, deviceId: DeviceId): LocalPlayerSlot | null {
  return LOCAL_PLAYER_SLOTS.find((slot) => assignments[slot]?.deviceId === deviceId) ?? null;
}

/**
 * Gives a device to a player. A device never has two players: one that already had a player
 * moves, and the two slots swap. Otherwise the previous device of the slot is left without one.
 */
export function assign(
  assignments: Assignments,
  slot: LocalPlayerSlot,
  assignment: Assignment,
): Assignments {
  const next = { ...assignments };
  const previousSlot = findSlot(assignments, assignment.deviceId);
  if (previousSlot) next[previousSlot] = assignments[slot];
  next[slot] = assignment;
  return next;
}

export function unassign(assignments: Assignments, slot: LocalPlayerSlot): Assignments {
  return { ...assignments, [slot]: null };
}

/**
 * The slot that an unassigned device gets when its user asks to join: one whose controller
 * disconnected, if `canReclaim`, and otherwise the first empty one.
 */
export function findSlotToJoin(
  assignments: Assignments,
  isConnected: (deviceId: DeviceId) => boolean,
  canReclaim: boolean,
): LocalPlayerSlot | null {
  const disconnected = LOCAL_PLAYER_SLOTS.find((slot) => {
    const assignment = assignments[slot];
    return assignment !== null && !isConnected(assignment.deviceId);
  });
  if (canReclaim && disconnected) return disconnected;
  return LOCAL_PLAYER_SLOTS.find((slot) => assignments[slot] === null) ?? null;
}
