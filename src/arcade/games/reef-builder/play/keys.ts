/**
 * Reef Builder 3D's web keyboard (RB1.16, issue #590; spec "Controls and access", Keyboard (web)).
 *
 * - `1`, `2` and `3` choose the coral in that tray slot, and its landing light starts at the spot nearest the reef's
 *   middle where it fits;
 * - the arrow keys move the light one space (a held key repeats);
 * - `Enter` or `Space` places the coral where the light shows;
 * - `Escape` puts it back, and `P` pauses (the shared screen's own Pause).
 *
 * Browser shortcuts (Ctrl, Cmd, Alt) and text fields are left alone, and so are `Enter` and `Space` on a button or a
 * link, which press it as usual. Pure: the board applies the action to its run (run.ts), and only while the round is
 * active.
 */
export type Reef3DKeyAction =
  | { readonly kind: "choose"; readonly slot: 0 | 1 | 2 }
  | { readonly kind: "move"; readonly dRow: -1 | 0 | 1; readonly dCol: -1 | 0 | 1 }
  | { readonly kind: "place" }
  | { readonly kind: "back" }
  | { readonly kind: "pause" };

export type Reef3DKeyEvent = Pick<KeyboardEvent, "key" | "code" | "repeat" | "ctrlKey" | "metaKey" | "altKey"> & { readonly target?: unknown };

/**
 * The keyboard's marks on the play surface (review 1 on #673), two tones so they read on day, sunset and night sand
 * alike: the no-fit outline is a dark outer edge with a light dash inside it, and the play surface's focus ring is the
 * same pair, dark at the edge and light inside it.
 */
export const REEF3D_SPOT_EDGE = "#17323B";
export const REEF3D_SPOT_DASH = "#FFFFFF";
/** The outline's widths, in points: the dark edge, then the light dash inside it. */
export const REEF3D_SPOT_EDGE_WIDTH = 1.5;
export const REEF3D_SPOT_DASH_WIDTH = 2;
/**
 * The play surface's keyboard focus ring, drawn inside its edge: 3 pt of the dark tone at the edge, then 3 pt of the
 * light one inside it (the first shadow is drawn on top), as the outline's dark edge and light dash.
 */
export const REEF3D_FOCUS_RING = `inset 0 0 0 3px ${REEF3D_SPOT_EDGE}, inset 0 0 0 6px ${REEF3D_SPOT_DASH}`;
/**
 * The ring as a live style rule on the play surface's own attribute (review 2 on #673): the browser draws it whenever
 * the surface is `:focus-visible`, including when a reef already focused by a click or by the screen's Resume becomes
 * keyboard-focused on a key press, with no focus event to hear.
 */
export const REEF3D_RING_ATTRIBUTE = "data-reef-ring";
export const REEF3D_FOCUS_RING_CSS = `[${REEF3D_RING_ATTRIBUTE}]:focus-visible{box-shadow:${REEF3D_FOCUS_RING}}`;

/** Fields a key types into. */
export const REEF3D_TEXT_FIELDS = 'input, textarea, select, [contenteditable="true"], [contenteditable=""]';
/** Controls `Enter` and `Space` press themselves. */
export const REEF3D_PRESSABLE = 'button, a[href], [role="button"], [role="link"], [role="switch"], [role="checkbox"]';

type Focus = { closest?: (selector: string) => unknown } | null | undefined;
const within = (target: unknown, selector: string) => {
  const t = target as Focus;
  return typeof t?.closest === "function" && !!t.closest(selector);
};

const MOVES: Readonly<Record<string, { dRow: -1 | 0 | 1; dCol: -1 | 0 | 1 }>> = {
  ArrowUp: { dRow: -1, dCol: 0 },
  ArrowDown: { dRow: 1, dCol: 0 },
  ArrowLeft: { dRow: 0, dCol: -1 },
  ArrowRight: { dRow: 0, dCol: 1 },
};

/** The game's action for one `keydown`, or null when the key is left to the page. */
export function reef3DKeyAction(e: Reef3DKeyEvent): Reef3DKeyAction | null {
  if (e.ctrlKey || e.metaKey || e.altKey || within(e.target, REEF3D_TEXT_FIELDS)) return null;
  const digit = /^(?:Digit|Numpad)([1-3])$/.exec(e.code ?? "")?.[1] ?? (/^[1-3]$/.test(e.key) ? e.key : null);
  if (digit) return e.repeat ? null : { kind: "choose", slot: (Number(digit) - 1) as 0 | 1 | 2 };
  const move = MOVES[e.key] ?? MOVES[e.code ?? ""];
  if (move) return { kind: "move", ...move };
  if (e.key === "Enter" || e.key === " " || e.code === "Space" || e.code === "Enter" || e.code === "NumpadEnter") {
    if (within(e.target, REEF3D_PRESSABLE)) return null;
    return e.repeat ? null : { kind: "place" };
  }
  if (e.key === "Escape" || e.code === "Escape") return { kind: "back" };
  if (e.code === "KeyP" || e.key.toLowerCase() === "p") return e.repeat ? null : { kind: "pause" };
  return null;
}
