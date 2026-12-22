/**
 * The round's play surface on the web: where the keyboard goes when the Pause sheet closes back into play (Resume,
 * Close or Escape), so Space and every other game key play on instead of pressing Pause again.
 *
 * A game's own surface, the focusable, labelled area a tap plays on, carries `data-play-surface`. Each game's keys
 * already treat that surface as the game's, never as a button. A board with no such surface gets the shared screen's
 * arena, which is focusable and labelled on the web for this.
 */
export const PLAY_SURFACE = 'data-play-surface';

type Arena = { querySelector?: (selector: string) => unknown; focus?: () => void } | null | undefined;

/** The game's own play surface inside the arena, or the arena itself when the board has none. Null off the web. */
export function playSurfaceIn(arena: unknown): HTMLElement | null {
  const node = arena as Arena;
  if (typeof node?.querySelector !== 'function' || typeof node.focus !== 'function') return null;
  return (node.querySelector(`[${PLAY_SURFACE}]`) as HTMLElement | null) ?? (node as unknown as HTMLElement);
}
