/**
 * Web keyboard controls for 3D Canoe Cargo (spec: "Controls, accessibility and sound"). The arrow
 * keys move, turn and lower the bundle, X turns it too, Space lands it during play, H, C or Shift use
 * the Deck, and P or Escape open Pause. P opens it as it goes down; Escape opens it as it comes up, because
 * the web's sheet closes on Escape's keyup: opened on the way down, the same press would close it again. While
 * the round waits for Continue (after a Big Wave Rescue, or back from Pause) Space and Enter only choose
 * Continue: the waking press never lands a bundle, and a Space still held through the 3, 2, 1 count lands
 * nothing either.
 *
 * The board listens only while it is active, so no key acts while the Pause sheet or any other sheet
 * is open. Held keys press through held.ts, as the buttons do, so Left and Right repeat with the same
 * DAS and ARR and every held key is bound to its bundle.
 */
import { wakeable, type CargoRun } from './controller';
import type { CargoPresses, PressAction } from './held';

/** What a key does: a play action, landing (Space), Continue only (Enter), or Pause. */
export type CargoKeyAction = PressAction | 'space' | 'enter' | 'pause';

/** The key's action, or null for a key the game leaves alone. Letters are read by their place on the keyboard and by their character. */
export function cargoKey(e: Pick<KeyboardEvent, 'key' | 'code'>): CargoKeyAction | null {
  switch (e.code) {
    case 'ArrowLeft':
      return 'left';
    case 'ArrowRight':
      return 'right';
    case 'ArrowUp':
    case 'KeyX':
      return 'rotate';
    case 'ArrowDown':
      return 'soft';
    case 'Space':
      return 'space';
    case 'Enter':
    case 'NumpadEnter':
      return 'enter';
    case 'KeyH':
    case 'KeyC':
    case 'ShiftLeft':
    case 'ShiftRight':
      return 'hold';
    case 'KeyP':
    case 'Escape':
      return 'pause';
  }
  // Some keyboards and test tools give only the character.
  switch (e.key) {
    case 'ArrowLeft':
      return 'left';
    case 'ArrowRight':
      return 'right';
    case 'ArrowUp':
      return 'rotate';
    case 'ArrowDown':
      return 'soft';
    case ' ':
      return 'space';
    case 'Enter':
      return 'enter';
    case 'Shift':
      return 'hold';
    case 'Escape':
      return 'pause';
  }
  switch (e.key.toLowerCase()) {
    case 'x':
      return 'rotate';
    case 'h':
    case 'c':
      return 'hold';
    case 'p':
      return 'pause';
  }
  return null;
}

type KeyEventLike = Pick<KeyboardEvent, 'key' | 'code' | 'repeat' | 'ctrlKey' | 'metaKey' | 'altKey' | 'preventDefault'> & { type: string; target?: unknown };

/** Fields a key types into, as the other 3D games' keyboards have them. */
export const TEXT_FIELDS = 'input, textarea, select, [contenteditable="true"], [contenteditable=""]';
/**
 * Focused controls that Space and Enter activate themselves, as the other 3D games' keyboards have them.
 * The play area is a button for screen readers, but a key on it is the game's (it is the board's own touch surface).
 */
export const BUTTONS = 'button:not([data-testid="cargo3d-touch"]), a[href], [role="button"]:not([data-testid="cargo3d-touch"]), [role="link"], [role="checkbox"], [role="switch"], [role="tab"], [role="menuitem"]';

type Focus = { closest?: (selector: string) => unknown } | null | undefined;

/**
 * A keydown the game leaves alone: typed into a text field, Space or Enter on a focused control (that
 * control's own activation), or a browser shortcut.
 */
function notOurs(e: KeyEventLike, action: CargoKeyAction): boolean {
  if (e.ctrlKey || e.metaKey || e.altKey) return true;
  const target = e.target as Focus;
  if (typeof target?.closest !== 'function') return false;
  if (target.closest(TEXT_FIELDS)) return true;
  return (action === 'space' || action === 'enter') && !!target.closest(BUTTONS);
}

type ClickLike = { readonly target?: unknown; preventDefault: () => void };
/**
 * A mouse or finger pressed a control in the round. A browser would leave keyboard focus on it, so the next
 * Space or Enter would press that card or button again instead of dropping the bundle or continuing. This keeps
 * focus where it was, and takes it off a control reached earlier with Tab. Tab still reaches every control, and
 * Space and Enter still press it there. Returns true when the press was on a control.
 *
 * For the Pause sheet this is now redundant: the shared screen gives the keyboard to the play surface whenever Pause
 * closes back into play (src/arcade/playSurface.ts). It stays for the round's own cards and buttons.
 */
export function keepKeysOnGame(e: ClickLike, focused: unknown): boolean {
  const target = e.target as Focus;
  if (typeof target?.closest !== 'function' || !target.closest(BUTTONS)) return false;
  e.preventDefault();
  const was = focused as (NonNullable<Focus> & { blur?: () => void }) | null | undefined;
  if (typeof was?.closest === 'function' && was.closest(BUTTONS)) was.blur?.();
  return true;
}

const isEscape = (e: Pick<KeyboardEvent, 'key' | 'code'>) => e.code === 'Escape' || e.key === 'Escape';

/** The id a held key presses under, apart from the buttons' ids. */
const keyId = (e: Pick<KeyboardEvent, 'key' | 'code'>) => `key-${e.code || e.key}`;

/**
 * One keydown or keyup for the round. Returns true when the game used the key, and prevents its
 * default (such as Space scrolling the page). A keyup always lets go of a key the game is holding,
 * wherever focus has moved since, so no slide or lowering stays held from inside a text field.
 */
export function handleCargoKey(run: CargoRun, presses: CargoPresses, onPause: (() => void) | undefined, e: KeyEventLike): boolean {
  const action = cargoKey(e);
  if (action === null) return false;
  if (e.type === 'keyup') {
    if (action === 'pause' && isEscape(e)) {
      // A keyup with no keydown here (one that closed a sheet) opens nothing, nor does one that has become a
      // browser shortcut or moved into a text field since.
      const ours = presses.escape && !notOurs(e, action);
      presses.escape = false;
      if (!ours) return false;
      e.preventDefault();
      onPause?.();
      return true;
    }
    const id = keyId(e);
    if (!presses.holding(id)) return false;
    presses.up(id);
    e.preventDefault();
    return true;
  }
  if (e.type !== 'keydown' || notOurs(e, action)) return false;
  e.preventDefault();
  if (e.repeat) return true;
  if (action === 'pause') {
    presses.releaseAll();
    if (isEscape(e)) presses.escape = true;
    else onPause?.();
    return true;
  }
  if (wakeable(run.state)) {
    // Waiting for Continue: only Space and Enter act, and only to wake.
    if (action === 'space' || action === 'enter') run.wake();
    return true;
  }
  if (action === 'enter') return true;
  presses.down(keyId(e), action === 'space' ? 'drop' : action);
  return true;
}
