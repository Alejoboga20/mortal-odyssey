import type { WorldPoint } from '../types.ts';

/** As many as the shader looks at. */
export const MAX_FOCUSES = 8;
/** How fast scenery fades and returns, per second. */
const RESPONSIVENESS = 7;
const GONE = 0.01;

/** Something that must stay visible, such as a character. Positions are those of its feet. */
export interface OcclusionTarget {
  readonly id: string;
  readonly position: WorldPoint;
  readonly height: number;
  readonly radius: number;
  /** 1 clears the view completely. Lower values leave more of the scenery. */
  readonly strength: number;
}

interface Focus {
  target: OcclusionTarget;
  goal: number;
  strength: number;
}

/**
 * What scenery must not cover, with soft transitions. It only knows where to look: which objects fade, and
 * how, is decided by their material. Presentation only, nothing reads it back.
 */
export class OcclusionFocus {
  readonly #focuses = new Map<string, Focus>();

  /** Replaces all targets. Give only what may be seen: an opening in the trees points at it. */
  set(targets: readonly OcclusionTarget[]): void {
    for (const focus of this.#focuses.values()) focus.goal = 0;
    for (const target of targets.slice(0, MAX_FOCUSES)) {
      const known = this.#focuses.get(target.id);
      if (known) Object.assign(known, { target, goal: target.strength });
      else {
        this.#focuses.set(target.id, { target, goal: target.strength, strength: 0 });
      }
    }
  }

  advance(seconds: number): void {
    const remaining = Math.exp(-RESPONSIVENESS * seconds);
    for (const [id, focus] of this.#focuses) {
      focus.strength = focus.goal + (focus.strength - focus.goal) * remaining;
      if (focus.goal === 0 && focus.strength < GONE) this.#focuses.delete(id);
    }
  }

  /** The strongest ones, with how strong they are at the moment. */
  get active(): readonly OcclusionTarget[] {
    return [...this.#focuses.values()]
      .map(({ target, strength }) => ({ ...target, strength }))
      .sort((a, b) => b.strength - a.strength)
      .slice(0, MAX_FOCUSES);
  }
}
