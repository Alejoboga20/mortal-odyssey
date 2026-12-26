/** Three.js requires WebGL 2. */
export function isWebGL2Available(): boolean {
  try {
    const context = document.createElement('canvas').getContext('webgl2');
    // Browsers limit live contexts, so release this one immediately.
    context?.getExtension('WEBGL_lose_context')?.loseContext();
    return context !== null;
  } catch {
    return false;
  }
}
