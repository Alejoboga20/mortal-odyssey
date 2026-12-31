/** How much of a bar is filled, from 0 to 1. For drawing only. */
export const share = (current: number, maximum: number) =>
  maximum > 0 ? Math.min(Math.max(current / maximum, 0), 1) : 0;
