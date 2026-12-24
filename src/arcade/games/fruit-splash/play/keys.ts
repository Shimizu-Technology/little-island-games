/**
 * The web's Escape opens Pause (spec-fruit-splash: "Controls and access": "On the web, Escape pauses, as today").
 * It opens on the key coming up, as Canoe Cargo's does, because the web's sheet closes on Escape's keyup: opened on
 * the way down, the same press would close it again. A keyup with no keydown on the board (one that closed a sheet)
 * opens nothing, nor does a press typed into a text field or one with Ctrl, Cmd or Alt held (a browser or system
 * shortcut, as Canoe Cargo and Tall Order leave alone). The board listens only while it is active.
 */
export type EscapeKey = { readonly type: string; readonly key?: string; readonly code?: string; readonly repeat?: boolean; readonly ctrlKey?: boolean; readonly metaKey?: boolean; readonly altKey?: boolean; readonly target?: unknown; preventDefault(): void };

const isEscape = (e: Pick<EscapeKey, 'key' | 'code'>) => e.code === 'Escape' || e.key === 'Escape';
const typing = (target: unknown) => {
  const t = target as { tagName?: string; isContentEditable?: boolean } | null | undefined;
  return !!t && (t.isContentEditable === true || t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT');
};

/** One keydown or keyup; `held` remembers an Escape that went down on the board. Returns whether it opened Pause. */
export function escapeKey(held: { escape: boolean }, e: EscapeKey, onPause: () => void): boolean {
  if (!isEscape(e) || typing(e.target)) return false;
  // A shortcut: neither its keydown nor its keyup is the board's, and an Escape held before it opens nothing either.
  if (e.ctrlKey || e.metaKey || e.altKey) {
    held.escape = false;
    return false;
  }
  if (e.type === 'keydown') {
    if (!e.repeat) held.escape = true;
    e.preventDefault();
    return false;
  }
  if (e.type !== 'keyup' || !held.escape) return false;
  held.escape = false;
  e.preventDefault();
  onPause();
  return true;
}
