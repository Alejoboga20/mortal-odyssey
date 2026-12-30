/** Whether the person asked the system for less motion. Decoration then stands still. */
export const prefersLessMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
