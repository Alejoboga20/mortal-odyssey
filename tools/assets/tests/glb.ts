/** Builds small GLB files, so that unit tests need neither Blender nor binary fixtures. */
export interface GlbOptions {
  positions?: number[];
  document?: Record<string, unknown>;
  node?: Record<string, unknown>;
}

/** Without options, a valid triangle that is 1 m wide, 1 m high and stands on the ground. */
export function createGlb({ positions, document, node }: GlbOptions = {}): Buffer {
  const values = positions ?? [0, 0, 0, 1, 0, 0, 0, 1, 0];
  const binary = Buffer.from(new Float32Array(values).buffer);
  const axis = (index: number) => values.filter((_, position) => position % 3 === index);
  const json = JSON.stringify({
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, ...node }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    accessors: [
      {
        bufferView: 0,
        componentType: 5126,
        count: values.length / 3,
        type: 'VEC3',
        min: [0, 1, 2].map((index) => Math.min(...axis(index))),
        max: [0, 1, 2].map((index) => Math.max(...axis(index))),
      },
    ],
    bufferViews: [{ buffer: 0, byteLength: binary.length }],
    buffers: [{ byteLength: binary.length }],
    ...document,
  });
  const jsonChunk = Buffer.from(json.padEnd(Math.ceil(json.length / 4) * 4));
  const header = Buffer.alloc(12);
  header.write('glTF');
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + 8 + jsonChunk.length + 8 + binary.length, 8);
  return Buffer.concat([header, chunk('JSON', jsonChunk), chunk('BIN\0', binary)]);
}

function chunk(type: string, data: Buffer) {
  const header = Buffer.alloc(8);
  header.writeUInt32LE(data.length);
  header.write(type, 4);
  return Buffer.concat([header, data]);
}
