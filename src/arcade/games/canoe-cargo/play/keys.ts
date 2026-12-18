/**
 * Web keyboard controls for 3D Canoe Cargo (spec: "Controls, accessibility and sound"). The arrow
 * keys move, turn and lower the bundle, X turns it too, Space lands it during play, H, C or Shift use
 * the Deck, and P or Escape open Pause. While the round waits for Continue (after a Big Wave Rescue,
 * or back from Pause) Space and Enter only choose Continue: the waking press never lands a bundle,
 * and a Space still held through the 3, 2, 1 count lands nothing either.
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

type KeyEventLike = Pick<KeyboardEvent, 'key' | 'code' | 'repeat' | 'ctrlKey' | 'metaKey' | 'altKey' | 'preventDefault'> & { type: string; target?: EventTarget | null };

/** A key typed into a text field, or a browser shortcut, is not the game's. */
function notOurs(e: KeyEventLike): boolean {
  const target = e.target as { matches?: (selector: string) => boolean; isContentEditable?: boolean } | null | undefined;
  if (target?.isContentEditable || target?.matches?.('input,textarea,select')) return true;
  return e.type === 'keydown' && (e.ctrlKey || e.metaKey || e.altKey);
}

/** The id a held key presses under, apart from the buttons' ids. */
const keyId = (e: Pick<KeyboardEvent, 'key' | 'code'>) => `key-${e.code || e.key}`;

/**
 * One keydown or keyup for the round. Returns true when the game used the key. A key the game uses
 * has its default (page scrolling, a focused button's click) prevented.
 */
export function handleCargoKey(run: CargoRun, presses: CargoPresses, onPause: (() => void) | undefined, e: KeyEventLike): boolean {
  if (notOurs(e)) return false;
  const action = cargoKey(e);
  if (action === null) return false;
  e.preventDefault();
  if (e.type === 'keyup') {
    presses.up(keyId(e));
    return true;
  }
  if (e.type !== 'keydown' || e.repeat) return true;
  if (action === 'pause') {
    presses.releaseAll();
    onPause?.();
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
