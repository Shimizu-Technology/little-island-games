/**
 * The start card's first view (hub/card-entrance): where the scroll view's bottom edge may fall at the top of the card
 * so that every line and box above "More below" is whole.
 *
 * Each indivisible piece of the card is measured: its level pill, each line of its name, goal and warnings, each
 * star-goal row and each line of Free Play's, Helper's label, each line of its detail and its switch, the dare's heading,
 * note and rows, each row of the family setup, Free Play's name label, field and chips, and How to play. Each is
 * an interval [top, bottom] in the scroll content. A box around them (the card, the goals' box, Helper's row) may be
 * cut at the edge, below its last whole piece, as the card itself always is. On native each piece measures itself against the start
 * area (`measureLayout`), and a text's lines come from `onTextLayout`; on the web the page is read after every draw,
 * a text's lines from the browser's line boxes. React Native Web reports a view's layout only when its size changes, so
 * there the page itself is the measure.
 */
import type { LayoutChangeEvent, NativeSyntheticEvent, TextLayoutEventData } from "react-native";

/** A piece that must be seen whole: [top, bottom] in the scroll content. `keep` marks instead a box the first view
 * never pushes below the fold (the star goals' box and the Helper row, on a phone held sideways with two columns): it
 * is not a piece (the edge may cut a box below its last whole line), but where it is whole in the natural view it stays
 * whole, and where the natural edge already cuts it, its top stays in view. Where that can't be, the scroll view keeps
 * its natural height. */
export type StartPiece = { top: number; bottom: number; keep?: boolean; give?: number };

/**
 * How far the edge may fall inside a piece and still leave it whole: a line's box has leading above and below its
 * letters, so a point or so of it under the edge hides nothing, and the two columns' lines, which never quite line up,
 * still share a boundary. Past this, the piece is cut.
 */
export const START_CUT_SLACK = 1.5;
/**
 * How much of a padded box's bottom may go under the edge (and its fade): a field, a row of chips, How to play or a
 * dare's row (`GIVE`), whose words sit well inside it, at least 40 pt tall, may lose up to a quarter of itself, at most
 * 8 pt, as the card itself does; never a line, nor a box its words fill (the pill, a star goal's row) or a small one
 * (Helper's switch). Without it a field 5 pt short of the edge would send the edge up past every line beside it.
 */
export const startPieceGive = (height: number) => height >= 40 ? Math.max(START_CUT_SLACK, Math.min(8, height / 4)) : START_CUT_SLACK;

/**
 * How much shorter to draw the start card's scroll view at the top of the card: the largest edge at or above `view`
 * (the view's natural height, with "More below" at its own size) that cuts no piece. 0 where the natural edge cuts
 * nothing, where the first piece would not be whole, or where a kept box would be pushed below the fold (see
 * `StartPiece`). The answer is in quarter points, rounded down, so measures that differ only by rounding (a row
 * reported once by its layout and once by a measure) give the same answer: the edge is at the piece's top or at most a
 * quarter point below it, never further into the piece above.
 */
export function startFirstView(view: number, pieces: readonly StartPiece[]) {
  const real = pieces.filter(p => p.bottom > p.top && !p.keep), kept = pieces.filter(p => p.bottom > p.top && p.keep);
  if (!(view > 0) || !real.length) return 0;
  const slack = START_CUT_SLACK;
  let edge = view;
  for (let guard = 0; guard <= real.length; guard++) {
    const cut = real.filter(p => p.top < edge - slack && p.bottom > edge + (p.give ?? slack));
    if (!cut.length) break;
    edge = Math.min(...cut.map(p => p.top));
  }
  if (edge >= view - 0.5) return 0;
  const first = real.reduce((a, b) => (b.top < a.top ? b : a));
  if (first.bottom > edge + (first.give ?? slack)) return 0;
  for (const box of kept) {
    const whole = box.bottom <= view + slack, seen = box.top < view - slack;
    if (whole && box.bottom > edge + slack || !whole && seen && box.top >= edge - slack) return 0;
  }
  return Math.floor((view - edge) * 4 + 0.004) / 4;
}

/** The boxes a phone held sideways in two columns keeps in view: the star goals' (or Free Play's line's) and Helper's. */
const KEPT = new Set(["goals", "helper-row"]);
/** The padded boxes that may give a little at the edge (`startPieceGive`). */
const GIVE = /^(name-field|name-chips|howto|dare-\d+|family-(mode|strength|partners|name-\d))$/;

type Line = { y: number; height: number };
type Measurable = { measureLayout?: (relativeTo: unknown, onSuccess: (x: number, y: number, width: number, height: number) => void, onFail?: () => void) => void };
type Rect = { top: number; bottom: number; height: number };
type DomNode = { getBoundingClientRect?: () => Rect; parentElement?: DomNode | null };
/** What a piece is given: its ref, and layout callbacks that measure again. Stable for each piece. */
export type PieceProps = { ref: (node: unknown) => void; onLayout: (event: LayoutChangeEvent) => void };
export type TextPieceProps = PieceProps & { onTextLayout: (event: NativeSyntheticEvent<TextLayoutEventData>) => void };

export class StartPieces {
  private nodes = new Map<string, unknown>();
  private lines = new Map<string, Line[]>();
  private boxes = new Map<string, StartPiece[]>();
  private handlers = new Map<string, TextPieceProps>();
  /** The pieces that are text: each of their lines is a piece. */
  private texts = new Set<string>();
  private changed: () => void = () => {};
  /** The start area in the content: every piece is measured against it on native. */
  area: unknown = null;
  readonly setArea = (node: unknown) => { this.area = node; };
  /** Measure again whenever a piece lays out or its lines change. */
  listen(changed: () => void) { this.changed = changed; }
  /** The stable props for piece `id` (a view). */
  props(id: string): PieceProps { const { ref, onLayout } = this.handlersOf(id); return { ref, onLayout }; }
  /** The stable props for piece `id` (a text, whose lines are pieces). */
  textProps(id: string): TextPieceProps { this.texts.add(id); return this.handlersOf(id); }
  private handlersOf(id: string) {
    let h = this.handlers.get(id);
    if (!h) {
      h = {
        ref: node => {
          if (node) this.nodes.set(id, node);
          else { this.nodes.delete(id); this.boxes.delete(id); this.lines.delete(id); }
        },
        onLayout: () => this.changed(),
        onTextLayout: event => { this.lines.set(id, event.nativeEvent.lines.map(l => ({ y: l.y, height: l.height }))); this.changed(); },
      };
      this.handlers.set(id, h);
    }
    return h;
  }
  /** Forget every measure (a turn, another card, the card closing); the pieces measure again where they are drawn. */
  reset() { this.boxes.clear(); this.lines.clear(); }
  /** On native: every piece against the start area, whose top is `top` in the content. */
  measureNative(top: number) {
    const area = this.area;
    if (!area) return;
    for (const [id, node] of this.nodes) {
      (node as Measurable | null)?.measureLayout?.(area, (_x, y, _w, h) => { this.boxes.set(id, this.split(id, top + y, h)); }, () => {});
    }
  }
  /** On native: a view's height, measured against the start area (`measureLayout`), when it is drawn. */
  measureHeight(node: unknown, set: (height: number) => void) {
    const area = this.area;
    if (area && node) (node as Measurable).measureLayout?.(area, (_x, _y, _w, h) => set(h), () => {});
  }
  private split(id: string, top: number, height: number): StartPiece[] {
    const lines = this.lines.get(id);
    if (this.texts.has(id) && lines && lines.length > 1) return lines.map(l => ({ top: top + l.y, bottom: top + l.y + l.height }));
    return [{ top, bottom: top + height }];
  }
  /** On the web: every piece from the page, in the content (the start area's parent); a text's lines split its box
   * evenly by the number of line boxes the browser drew. Answers false where the page can't be read. */
  readDom() {
    const content = (this.area as DomNode | null)?.parentElement?.getBoundingClientRect?.();
    if (!content) return false;
    for (const [id, node] of this.nodes) {
      const r = (node as DomNode | null)?.getBoundingClientRect?.();
      if (!r) continue;
      const top = r.top - content.top, count = this.texts.has(id) ? lineCount(node) : 1;
      this.boxes.set(id, count > 1
        ? Array.from({ length: count }, (_, i) => ({ top: top + r.height * i / count, bottom: top + r.height * (i + 1) / count }))
        : [{ top, bottom: top + r.height }]);
    }
    return true;
  }
  /** Every measured piece, and the kept boxes where they are kept (`keepOn`: a phone held sideways in two columns). */
  intervals(keepOn: boolean): StartPiece[] {
    const all: StartPiece[] = [];
    for (const [id, list] of this.boxes) {
      if (!KEPT.has(id)) all.push(...GIVE.test(id) ? list.map(p => ({ ...p, give: startPieceGive(p.bottom - p.top) })) : list);
      else if (keepOn) all.push(...list.map(p => ({ ...p, keep: true })));
    }
    return all;
  }
}

/** How many lines the browser drew a text in: its distinct line boxes. */
function lineCount(node: unknown) {
  if (typeof document === "undefined" || typeof document.createRange !== "function") return 1;
  const range = document.createRange();
  try { range.selectNodeContents(node as Node); } catch { return 1; }
  const tops: number[] = [];
  for (const r of Array.from(range.getClientRects())) if (r.height > 0 && !tops.some(t => Math.abs(t - r.top) < 2)) tops.push(r.top);
  return Math.max(1, tops.length);
}
