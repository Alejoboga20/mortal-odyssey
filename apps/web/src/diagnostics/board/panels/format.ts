import type { HexCoordinate } from '@mortal-odyssey/game-core';

export const NONE = 'none';

export const describe = (coordinate: HexCoordinate | null) =>
  coordinate ? `q ${coordinate.q}, r ${coordinate.r}` : NONE;

/** Options of a list that must also be able to show a value from elsewhere. */
export const including = (options: readonly number[], value: number): readonly number[] =>
  options.includes(value) ? options : [...options, value].sort((a, b) => a - b);

export const range = (first: number, last: number): readonly number[] =>
  Array.from({ length: last - first + 1 }, (_, index) => first + index);
