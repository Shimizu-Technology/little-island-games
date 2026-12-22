/**
 * The round's play surface on the web: where the keyboard goes when the Pause sheet closes back into play (Resume,
 * Close or Escape), so Space and every other game key play on instead of pressing Pause again.
 *
 * A game's own surface, the focusable, labelled area a tap plays on, carries `data-play-surface`. Each game's keys
 * already treat that surface as the game's, never as a button. A board with no such surface gets the shared screen's
 * arena, which is focusable on the web for this and is named (a group with the game's name) only when it takes the
 * focus, so a screen reader never hears the game's name twice over a board's own labelled surface.
 */
export const PLAY_SURFACE = 'data-play-surface';

type Arena = {
  querySelector?: (selector: string) => unknown;
  focus?: () => void;
  setAttribute?: (name: string, value: string) => void;
  removeAttribute?: (name: string) => void;
} | null | undefined;

/** The game's own play surface inside the arena, or else the arena itself, named `label`. Null off the web. */
export function playSurfaceIn(arena: unknown, label: string): HTMLElement | null {
  const node = arena as Arena;
  if (typeof node?.querySelector !== 'function' || typeof node.focus !== 'function' || typeof node.setAttribute !== 'function' || typeof node.removeAttribute !== 'function') return null;
  const own = node.querySelector(`[${PLAY_SURFACE}]`) as HTMLElement | null;
  if (own) {
    node.removeAttribute('role');
    node.removeAttribute('aria-label');
    return own;
  }
  node.setAttribute('role', 'group');
  node.setAttribute('aria-label', label);
  return node as unknown as HTMLElement;
}
