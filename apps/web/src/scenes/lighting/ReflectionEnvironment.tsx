import { useThree } from '@react-three/fiber';
import { useEffect } from 'react';
import {
  BackSide,
  Color,
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  NeutralToneMapping,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  SphereGeometry,
  Float32BufferAttribute,
} from 'three';

/**
 * Sky above, sunlit ground below, and bright cards: direction, size, brightness. The ground is
 * almost neutral: bronze that mirrors yellow turns into mustard.
 */
const SKY = '#b4c3d2';
const GROUND = '#c4b8a4';
const CARDS = [
  { direction: [0.9, 1.1, 0.8], size: 2.6, color: '#fff0d6', brightness: 11 },
  { direction: [-1.2, 0.6, 0.7], size: 3, color: '#e6efff', brightness: 2.5 },
  { direction: [-0.3, 0.8, -1.3], size: 2.4, color: '#ffffff', brightness: 5 },
] as const;
const DISTANCE = 5;

/**
 * Keeps the colors of the palette. The default of the renderer, ACES, is made for film: it bleaches
 * bright grass and turns red cloth pink. Blender's previews have no such curve either.
 */
export function TrueColors() {
  const get = useThree((state) => state.get);
  useEffect(() => {
    const { gl } = get();
    const previous = gl.toneMapping;
    gl.toneMapping = NeutralToneMapping;
    return () => {
      gl.toneMapping = previous;
    };
  }, [get]);
  return null;
}

/**
 * What metal reflects. Without it bronze is almost black, because directional lights only make
 * highlights. Built from a few shapes, so nothing is downloaded.
 */
export function ReflectionEnvironment({ intensity }: { intensity: number }) {
  const get = useThree((state) => state.get);

  useEffect(() => {
    const { gl, scene } = get();
    const generator = new PMREMGenerator(gl);
    const studio = createStudio();
    const target = generator.fromScene(studio, 0.03);
    scene.environment = target.texture;
    studio.traverse((object) => {
      if (!(object instanceof Mesh)) return;
      const { geometry, material } = object as Mesh<PlaneGeometry, MeshBasicMaterial>;
      geometry.dispose();
      material.dispose();
    });
    generator.dispose();
    return () => {
      scene.environment = null;
      target.dispose();
    };
  }, [get]);
  useEffect(() => {
    get().scene.environmentIntensity = intensity;
  }, [get, intensity]);
  return null;
}

function createStudio(): Scene {
  const studio = new Scene();
  const dome = new SphereGeometry(10, 24, 16);
  const [sky, ground, mixed] = [new Color(SKY), new Color(GROUND), new Color()];
  const positions = dome.getAttribute('position');
  const colors: number[] = [];
  for (let index = 0; index < positions.count; index += 1) {
    mixed.lerpColors(ground, sky, Math.min(1, Math.max(0, positions.getY(index) / 10 + 0.45)));
    colors.push(mixed.r, mixed.g, mixed.b);
  }
  dome.setAttribute('color', new Float32BufferAttribute(colors, 3));
  studio.add(new Mesh(dome, new MeshBasicMaterial({ vertexColors: true, side: BackSide })));
  for (const { direction, size, color, brightness } of CARDS) {
    const material = new MeshBasicMaterial({ side: DoubleSide });
    material.color.set(color).multiplyScalar(brightness);
    const card = new Mesh(new PlaneGeometry(size, size), material);
    const [x, y, z] = direction;
    card.position.set(x, y, z).setLength(DISTANCE);
    card.lookAt(0, 0, 0);
    studio.add(card);
  }
  return studio;
}
