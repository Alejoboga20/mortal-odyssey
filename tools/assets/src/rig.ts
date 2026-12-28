import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

import type { AssetIssue } from '@mortal-odyssey/contracts';
import { Quaternion, Vector3, type AnimationClip, type Group, type Object3D } from 'three';
import { z } from 'zod';

const vector = z.tuple([z.number(), z.number(), z.number()]);

/** `blender/rigs/<id>.json`. Blender builds the skeleton from it, and exports are checked with it. */
export const rigSchema = z.object({
  id: z.string(),
  description: z.string(),
  bones: z.array(
    z.object({
      name: z.string(),
      parent: z.string().nullable(),
      head: vector,
      tail: vector,
      front: vector,
      deform: z.boolean(),
    }),
  ),
  sockets: z.array(
    z.object({
      name: z.string(),
      bone: z.string(),
      position: vector,
      up: vector,
      front: vector,
      purpose: z.string(),
    }),
  ),
});
export type Rig = z.infer<typeof rigSchema>;

const RIGS = path.join(import.meta.dirname, '../blender/rigs');

export function readRig(id: string): Rig | null {
  const file = path.join(RIGS, `${id}.json`);
  return existsSync(file) ? rigSchema.parse(JSON.parse(readFileSync(file, 'utf8'))) : null;
}

/** The only axis conversion, as Blender's exporter does it. */
const toGltf = ([x, y, z]: readonly [number, number, number]) => new Vector3(x, z, -y);

const POSITION_TOLERANCE = 0.002;
const DIRECTION_TOLERANCE = 0.002;

/** Compares the skeleton and the sockets of a model with the contract, in the rest pose. */
export function checkRig(rig: Rig, scene: Group, clips: readonly AnimationClip[]): AssetIssue[] {
  const issues: AssetIssue[] = [];
  const report = (code: string, message: string) => {
    issues.push({ severity: 'error', code, message });
  };
  scene.updateMatrixWorld(true);
  const place = (object: Object3D) => object.getWorldPosition(new Vector3());

  let skinned = 0;
  scene.traverse((object) => {
    if ('isSkinnedMesh' in object) skinned += 1;
  });
  if (skinned === 0) report('NOT_SKINNED', 'No mesh follows the skeleton');

  for (const { name, parent, head } of rig.bones) {
    const bone = scene.getObjectByName(name);
    if (!bone || !('isBone' in bone)) {
      report('MISSING_BONE', `There is no bone "${name}" of ${rig.id}`);
      continue;
    }
    if (parent && bone.parent?.name !== parent) {
      report('WRONG_HIERARCHY', `"${name}" belongs to "${bone.parent?.name}", not to "${parent}"`);
    }
    if (place(bone).distanceTo(toGltf(head)) > POSITION_TOLERANCE) {
      report('WRONG_REST_POSE', `"${name}" does not start where ${rig.id} says`);
    }
  }
  for (const { name, bone, position, up, front } of rig.sockets) {
    const socket = scene.getObjectByName(name);
    if (!socket) {
      report('MISSING_SOCKET', `There is no "${name}"`);
      continue;
    }
    if (socket.parent?.name !== bone) {
      report('WRONG_HIERARCHY', `"${name}" follows "${socket.parent?.name}", not "${bone}"`);
    }
    const turn = socket.getWorldQuaternion(new Quaternion());
    const isTurned = (
      [
        [new Vector3(0, 1, 0), up],
        [new Vector3(0, 0, 1), front],
      ] as const
    ).some(
      ([axis, wanted]) =>
        axis.applyQuaternion(turn).distanceTo(toGltf(wanted).normalize()) > DIRECTION_TOLERANCE,
    );
    if (isTurned || place(socket).distanceTo(toGltf(position)) > POSITION_TOLERANCE) {
      report('WRONG_SOCKET', `"${name}" is not where ${rig.id} says, or points elsewhere`);
    }
  }
  for (const { name, tracks } of clips) {
    const lost = new Set(
      tracks
        .map((track) => track.name.slice(0, track.name.lastIndexOf('.')))
        .filter((node) => !rig.bones.some((bone) => bone.name === node)),
    );
    if (lost.size > 0) {
      report('UNKNOWN_CHANNEL', `"${name}" moves ${[...lost].join(', ')}, not only the skeleton`);
    }
    const isMoving = tracks.some(({ times, values }) => {
      const size = values.length / Math.max(1, times.length);
      return values.some(
        (value, index) => index >= size && Math.abs(value - (values[index % size] ?? 0)) > 1e-3,
      );
    });
    if (!isMoving) report('STILL_CLIP', `"${name}" moves nothing`);
  }
  return issues;
}
