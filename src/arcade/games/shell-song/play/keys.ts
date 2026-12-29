/**
 * Web keyboard controls for 3D Shell Song (SS1.13, issue #612; spec: "Keyboard (web)" line 929).
 *
 * - `1`–`6` play the shells by slot (0–5): a keydown is a touch-down, its keyup is a lift.
 *   Keys past the row's shell count do nothing. Held key-repeat never plays a shell twice.
 * - `R` replays; `P` pauses through the board's `onPause`.
 * - `1`–`3` choose a picture on Sound a Word's picture screen (wired when SS1.20 lands; mapped and tested here).
 * - Leaves browser shortcuts and text fields alone; releasing a held key always lets it go, wherever focus moved.
 */
import type { Song3DEngine, Song3DInput } from '../song/engine';

export type Song3DKeyAction =
  | { readonly kind: 'shell'; readonly slot: number }
  | { readonly kind: 'picture'; readonly index: 0 | 1 | 2 }
  | { readonly kind: 'replay' }
  | { readonly kind: 'pause' };

export type Song3DKeyContext = {
  /** Number of shells on the current row (3–6). Slots >= shells are ignored. */
  readonly shells: number;
  /** True on Sound a Word's picture screen, where 1–3 pick a picture and Replay is absent. */
  readonly picture?: boolean;
};

export type Song3DKeyEventLike = Pick<KeyboardEvent, 'key' | 'code' | 'repeat' | 'ctrlKey' | 'metaKey' | 'altKey' | 'preventDefault'> & {
  readonly type: string;
  readonly target?: unknown;
};

/** Fields a key types into, matching Canoe Cargo's keyboard guard. */
export const SONG3D_TEXT_FIELDS = 'input, textarea, select, [contenteditable="true"], [contenteditable=""]';

type Focus = { closest?: (selector: string) => unknown } | null | undefined;

/** Parses digits `1`–`6` from `code` (top row or numpad) or `key`, returning 0-based slot 0..5 or null. */
function digitSlot(e: Pick<KeyboardEvent, 'key' | 'code'>): number | null {
  if (e.code) {
    const m = /^(?:Digit|Numpad)([1-6])$/.exec(e.code);
    if (m) return Number(m[1]) - 1;
  }
  if (e.key >= '1' && e.key <= '6' && e.key.length === 1) return Number(e.key) - 1;
  return null;
}

/** Maps a keyboard event to its 3D Shell Song action in `context`, or null when the game leaves the key alone. */
export function song3DKey(e: Pick<KeyboardEvent, 'key' | 'code'>, context: Song3DKeyContext): Song3DKeyAction | null {
  const slot = digitSlot(e);
  if (slot !== null) {
    if (context.picture) return slot < 3 ? { kind: 'picture', index: slot as 0 | 1 | 2 } : null;
    return slot < context.shells ? { kind: 'shell', slot } : null;
  }
  if (e.code === 'KeyP' || e.key.toLowerCase() === 'p') return { kind: 'pause' };
  if (!context.picture && (e.code === 'KeyR' || e.key.toLowerCase() === 'r')) return { kind: 'replay' };
  return null;
}

/** Browser shortcuts and text fields are left alone. */
function notOurs(e: Song3DKeyEventLike): boolean {
  if (e.ctrlKey || e.metaKey || e.altKey) return true;
  const target = e.target as Focus;
  if (typeof target?.closest !== 'function') return false;
  return !!target.closest(SONG3D_TEXT_FIELDS);
}

/** Stable identifier for a physical key, so keydown and keyup match even if case changes. */
const keyId = (e: Pick<KeyboardEvent, 'key' | 'code'>) => e.code || e.key.toLowerCase();

/** Minimal runner surface needed by the keyboard handler. */
export type Song3DKeyTarget = {
  readonly engine: Pick<Song3DEngine, 'round' | 'stage' | 'word'>;
  apply(input: Song3DInput): void;
};

/**
 * Tracks held shell keys so each press becomes one touch-down (with its own negative id, disjoint from pointer and
 * screen-reader button ids), key-repeat never plays a shell twice, and blur/pause/unmount release every held key.
 */
export class Song3DKeyPresses {
  private readonly held = new Map<string, { readonly id: number; readonly slot: number }>();
  private nextId = -100;

  holding(key: string): boolean {
    return this.held.has(key);
  }

  down(target: Song3DKeyTarget, key: string, slot: number): boolean {
    if (this.held.has(key)) return false;
    const id = this.nextId--;
    this.held.set(key, { id, slot });
    target.apply({ type: 'down', touches: [{ id, shell: slot }] });
    return true;
  }

  up(target: Song3DKeyTarget, key: string): boolean {
    const entry = this.held.get(key);
    if (!entry) return false;
    this.held.delete(key);
    target.apply({ type: 'up', ids: [entry.id] });
    return true;
  }

  releaseAll(target: Song3DKeyTarget): void {
    if (this.held.size === 0) return;
    const ids = [...this.held.values()].map(e => e.id);
    this.held.clear();
    target.apply({ type: 'cancel', ids });
  }
}

/**
 * Handles one `keydown` or `keyup` for a 3D Shell Song round. Returns true when the game consumed the event.
 * - `keyup` always releases a key this handler is holding, even if focus moved into a text field since `keydown`.
 * - `keydown` ignores browser shortcuts, text fields, keys past the shell count, and held key-repeat.
 */
export function handleSong3DKey(
  target: Song3DKeyTarget,
  presses: Song3DKeyPresses,
  onPause: (() => void) | undefined,
  e: Song3DKeyEventLike,
): boolean {
  const id = keyId(e);
  if (e.type === 'keyup') {
    if (!presses.holding(id)) return false;
    e.preventDefault();
    presses.up(target, id);
    return true;
  }
  if (e.type !== 'keydown' || notOurs(e)) return false;
  const picture = target.engine.stage.kind === 'picture';
  const action = song3DKey(e, { shells: target.engine.round.rules.shells, picture });
  if (action === null) return false;
  e.preventDefault();
  if (e.repeat) return true;
  switch (action.kind) {
    case 'shell':
      presses.down(target, id, action.slot);
      return true;
    case 'picture': {
      const word = target.engine.word?.choices[action.index];
      if (word) target.apply({ type: 'picture', word });
      return true;
    }
    case 'replay':
      target.apply({ type: 'replay' });
      return true;
    case 'pause':
      presses.releaseAll(target);
      onPause?.();
      return true;
  }
}
