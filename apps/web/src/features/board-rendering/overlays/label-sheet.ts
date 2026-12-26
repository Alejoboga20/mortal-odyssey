import { BufferAttribute, BufferGeometry, CanvasTexture, SRGBColorSpace, Vector3 } from 'three';
import type { Quaternion } from 'three';

import type { WorldPoint } from '../types.ts';

const CELL = { width: 160, height: 56 };
/** Height of a label, for a tile of radius 1. */
const LABEL_HEIGHT = 0.42;

export interface PlacedLabel {
  readonly text: string;
  readonly position: WorldPoint;
}

/** All labels in one texture and one geometry, so that they take one draw call. */
export class LabelSheet {
  readonly texture: CanvasTexture;
  readonly geometry = new BufferGeometry();
  readonly #labels: readonly PlacedLabel[];
  readonly #positions: BufferAttribute;
  readonly #halfHeight: number;
  readonly #offset: number;

  /** `offset` moves the labels up or down on the screen, for a tile of radius 1. */
  constructor(labels: readonly PlacedLabel[], tileRadius: number, offset = 0) {
    this.#labels = labels;
    this.#halfHeight = (LABEL_HEIGHT * tileRadius) / 2;
    // In half heights, like the corners.
    this.#offset = (offset * tileRadius) / this.#halfHeight;
    const columns = Math.max(1, Math.ceil(Math.sqrt((labels.length * CELL.height) / CELL.width)));
    const rows = Math.max(1, Math.ceil(labels.length / columns));

    const canvas = document.createElement('canvas');
    canvas.width = columns * CELL.width;
    canvas.height = rows * CELL.height;
    const context = canvas.getContext('2d');
    const uvs = new Float32Array(labels.length * 8);
    const indices: number[] = [];
    for (const [index, { text }] of labels.entries()) {
      const column = index % columns;
      const row = Math.floor(index / columns);
      if (context) drawLabel(context, text, column, row);
      const [left, right] = [column / columns, (column + 1) / columns];
      const [top, bottom] = [1 - row / rows, 1 - (row + 1) / rows];
      uvs.set([left, bottom, right, bottom, right, top, left, top], index * 8);
      const first = index * 4;
      indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
    }
    this.texture = new CanvasTexture(canvas);
    this.texture.colorSpace = SRGBColorSpace;
    this.#positions = new BufferAttribute(new Float32Array(labels.length * 12), 3);
    this.geometry.setAttribute('position', this.#positions);
    this.geometry.setAttribute('uv', new BufferAttribute(uvs, 2));
    this.geometry.setIndex(indices);
  }

  /** Turns every label towards the camera. Only needed after the camera turned. */
  face(orientation: Quaternion): void {
    const up = new Vector3(0, this.#halfHeight, 0).applyQuaternion(orientation);
    const right = new Vector3((this.#halfHeight * CELL.width) / CELL.height, 0, 0).applyQuaternion(
      orientation,
    );
    const corner = new Vector3();
    for (const [index, { position }] of this.#labels.entries()) {
      for (const [offset, x, y] of CORNERS) {
        corner
          .copy(position)
          .addScaledVector(right, x)
          .addScaledVector(up, y + this.#offset);
        this.#positions.setXYZ(index * 4 + offset, corner.x, corner.y, corner.z);
      }
    }
    this.#positions.needsUpdate = true;
  }

  dispose(): void {
    this.texture.dispose();
    this.geometry.dispose();
  }
}

const CORNERS = [
  [0, -1, -1],
  [1, 1, -1],
  [2, 1, 1],
  [3, -1, 1],
] as const;

function drawLabel(
  context: CanvasRenderingContext2D,
  text: string,
  column: number,
  row: number,
): void {
  const x = (column + 0.5) * CELL.width;
  const y = (row + 0.5) * CELL.height;
  context.font = '600 40px sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.lineJoin = 'round';
  context.lineWidth = 8;
  context.strokeStyle = '#111111';
  context.fillStyle = '#ffffff';
  // Longer texts are condensed to fit their cell.
  context.strokeText(text, x, y, CELL.width - 12);
  context.fillText(text, x, y, CELL.width - 12);
}
