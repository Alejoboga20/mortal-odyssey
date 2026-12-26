import { beforeEach, describe, expect, it } from 'vitest';

import type { BoardBounds } from '../adapters/board-model.ts';
import { BoardCameraRig } from './board-camera-rig.ts';

const BOUNDS: BoardBounds = {
  minX: -10,
  maxX: 14,
  minZ: -8,
  maxZ: 8,
  minY: 0,
  maxY: 0,
  radius: 15,
};
const degrees = (value: number) => (value * Math.PI) / 180;

let rig: BoardCameraRig;
beforeEach(() => {
  rig = new BoardCameraRig();
  rig.setViewport(1600, 900);
  rig.setBounds(BOUNDS);
});
const settle = (camera = rig) => {
  camera.advance(10);
};

describe('framing', () => {
  it('shows the middle of the board, all of it at any rotation', () => {
    expect(rig.pose.target).toEqual({ x: 2, y: 0, z: 0 });
    const { pixelsPerUnit } = rig;
    expect(pixelsPerUnit * 30).toBeLessThanOrEqual(1600);
    expect(pixelsPerUnit * 30 * Math.sin(rig.pose.elevation)).toBeLessThanOrEqual(900);
    rig.rotateStep(1);
    settle();
    expect(rig.pixelsPerUnit).toBe(pixelsPerUnit);
  });

  it('keeps the board framed when the window changes', () => {
    rig.setViewport(300, 900);
    expect(rig.pixelsPerUnit * 30).toBeLessThanOrEqual(300);
    rig.setViewport(0, 0);
    expect(rig.pixelsPerUnit).toBeGreaterThan(0);
  });

  it('frames another board at once, but leaves an equal one alone', () => {
    rig.zoomBy(2);
    settle();
    rig.setBounds({ ...BOUNDS });
    expect(rig.pose.zoom).toBe(2);
    rig.setBounds({ ...BOUNDS, maxX: 20 });
    expect(rig.pose).toMatchObject({ zoom: 1, target: { x: 5 } });
  });
});

describe('configuration', () => {
  it('is used for the first view and for a reset', () => {
    const custom = new BoardCameraRig({
      initialAzimuth: 0.5,
      initialElevation: 0.9,
      initialZoom: 2,
    });
    const initial = custom.pose;
    expect(initial).toMatchObject({ azimuth: 0.5, elevation: 0.9, zoom: 2 });
    custom.orbit(9, 0.2);
    custom.zoomBy(2);
    custom.reset();
    // The short way round.
    expect(Math.abs(custom.pose.azimuth - 0.5)).toBeLessThanOrEqual(Math.PI);
    settle(custom);
    expect(custom.pose).toEqual(initial);
  });

  it('limits the rotation when asked to', () => {
    const limited = new BoardCameraRig({ azimuthLimits: { min: -0.5, max: 0.5 } });
    limited.rotateStep(1);
    settle(limited);
    expect(limited.pose.azimuth).toBe(0.5);
    limited.orbit(-9, 0);
    expect(limited.pose.azimuth).toBe(-0.5);
  });
});

describe('constraints', () => {
  it('limits zoom', () => {
    rig.zoomBy(1e6);
    settle();
    expect(rig.pose.zoom).toBe(rig.config.maxZoom);
    rig.zoomBy(1e-9);
    settle();
    expect(rig.pose.zoom).toBe(rig.config.minZoom);
  });

  it('keeps the target near the board', () => {
    rig.pan({ x: 1e6, y: 1e6 });
    expect(rig.pose.target).toEqual({ x: 15, y: 0, z: -9 });
    rig.focus({ x: -999, y: 1, z: 999 });
    settle();
    expect(rig.pose.target).toEqual({ x: -11, y: 1, z: 9 });
  });

  it('never goes below the board or over its top', () => {
    rig.orbit(0, -9);
    expect(rig.pose.elevation).toBe(rig.config.minElevation);
    rig.orbit(0, 9);
    expect(rig.pose.elevation).toBe(rig.config.maxElevation);
    expect(rig.config.minElevation).toBeGreaterThan(0);
    expect(rig.config.maxElevation).toBeLessThan(Math.PI / 2);
  });
});

describe('movement', () => {
  it('pans by what is seen on the screen, whatever the rotation', () => {
    const scale = rig.pixelsPerUnit;
    rig.pan({ x: scale, y: 0 });
    expect(rig.pose.target.x).toBeCloseTo(3);
    rig.pan({ x: 0, y: scale * Math.sin(rig.pose.elevation) });
    expect(rig.pose.target.z).toBeCloseTo(-1);

    rig.orbit(degrees(90), 0);
    rig.pan({ x: scale, y: 0 });
    expect(rig.pose.target.x).toBeCloseTo(3);
    expect(rig.pose.target.z).toBeCloseTo(-2);
  });

  it('turns in steps, also from an angle in between', () => {
    rig.rotateStep(1);
    rig.rotateStep(1);
    settle();
    expect(rig.pose.azimuth).toBeCloseTo(degrees(120));
    rig.orbit(degrees(10), 0);
    rig.rotateStep(-1);
    settle();
    expect(rig.pose.azimuth).toBeCloseTo(degrees(120));
    rig.rotateStep(-1);
    settle();
    expect(rig.pose.azimuth).toBeCloseTo(degrees(60));
  });

  it('focuses without changing orientation or zoom', () => {
    rig.orbit(1, 0.1);
    rig.zoomBy(3);
    settle();
    const { azimuth, elevation, zoom } = rig.pose;
    rig.focus({ x: 5, y: 0.7, z: -3 });
    expect(rig.pose.target.x).toBe(2);
    settle();
    expect(rig.pose).toEqual({ target: { x: 5, y: 0.7, z: -3 }, azimuth, elevation, zoom });
  });

  it('follows a point only when it comes near the edge', () => {
    rig.zoomBy(4);
    settle();
    const before = rig.pose;
    rig.keepInView({ x: 3, y: 0, z: 0 });
    settle();
    expect(rig.pose.target.x).toBeCloseTo(before.target.x);
    rig.keepInView({ x: 14, y: 0, z: 0 });
    settle();
    const right = (14 - rig.pose.target.x) * rig.pixelsPerUnit;
    expect(right).toBeCloseTo(800 * rig.config.comfortZone);
    expect(rig.pose.target.z).toBeCloseTo(0);
  });

  it('does not depend on the frame rate, and comes to rest', () => {
    const other = new BoardCameraRig();
    other.setViewport(1600, 900);
    other.setBounds(BOUNDS);
    for (const camera of [rig, other]) camera.focus({ x: 10, y: 0, z: 4 });
    for (let frame = 0; frame < 6; frame += 1) rig.advance(1 / 60);
    for (let frame = 0; frame < 3; frame += 1) other.advance(1 / 30);
    expect(rig.pose.target.x).toBeCloseTo(other.pose.target.x);
    expect(rig.pose.target.x).toBeGreaterThan(5);
    settle();
    const resting = rig.pose;
    rig.advance(1);
    expect(rig.pose).toBe(resting);
  });
});
