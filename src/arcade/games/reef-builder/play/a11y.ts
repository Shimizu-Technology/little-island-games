/**
 * Reef Builder 3D's screen-reader words (RB1.16, issue #590; spec "Controls and access", VoiceOver). Pure: labels and
 * lines from the round's own state and the runtime's events, and the queue that keeps them from talking over each
 * other. The board (Board3D.tsx) speaks them only while VoiceOver or TalkBack runs; the shared accessible tray and
 * reef (ReaderReef.tsx) carry the labels.
 *
 * - Tray corals: "Coral 2 of 3, Boot, four spaces, fits" (or "doesn't fit" where it fits nowhere, as it is dimmed).
 * - Reef spaces: "Row 3, column 5, empty", with its coral, stone or fish, and "landing light" where the chosen coral's
 *   light is.
 * - A chosen coral on a space: "fits here, clears one row" or "doesn't fit here".
 * - Each moment's lines join into one announcement: a drop's clears, fish freed, the streak ("streak 12", whatever
 *   the narrow badge shows), Clean Reef, a tide with the hearts left, and the result.
 * - The queue holds every line and focus move while the round isn't active, and for a short lead after it comes back,
 *   so the shared screen's move to Pause is read first. Its only time is the board's frame clock.
 */
import { BOARD_SIZE, CORALS, ROCK_VALUE } from "./corals";
import { previewMakeTenHover, previewReef3DPlacement, type MakeTenLineSum, type Reef3DEvent, type Reef3DRuntime } from "./engine3d";
import type { Reef3DState, Reef3DTrayPiece } from "./state";

/** The result card's titles, as the shared screen shows them (`plays.tsx` `clearedTitle`, and its own two). */
export const REEF3D_CLEARED_TITLE = "A happier little reef";
export const REEF3D_OVER_TITLE = "So close!";
export const REEF3D_STOPPED_TITLE = "A lovely place to stop";
/** After the round comes back (a sheet closes), lines wait this long so the shared screen's move to Pause is read first. */
export const REEF3D_READER_LEAD_MS = 300;

const NUMBER_WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight"] as const;
const counted = (n: number, one: string, many: string) => `${NUMBER_WORDS[n] ?? String(n)} ${n === 1 ? one : many}`;

/** Each coral's spoken name, by its id (never the drawn symbols in `CORALS[].name`). */
const SPOKEN: Readonly<Record<string, string>> = {
  polyp: "Polyp",
  "pair-across": "Pair, across",
  "pair-up": "Pair, up",
  "trio-across": "Trio, across",
  "trio-up": "Trio, up",
  "nook-bl": "Nook, corner bottom left",
  "nook-br": "Nook, corner bottom right",
  "nook-tl": "Nook, corner top left",
  "nook-tr": "Nook, corner top right",
  block: "Block",
  "long-across": "Long, across",
  fan: "Fan",
  boot: "Boot",
  brain: "Brain coral",
};

export const reef3DCoralName = (shape: number) => SPOKEN[CORALS[shape]?.id ?? ""] ?? "Coral";

/** "Coral 2 of 3, Boot, four spaces, fits": numbered by tray slot, as the 1, 2 and 3 keys are. */
export function reef3DCoralLabel(slot: number, piece: Pick<Reef3DTrayPiece, "shape" | "value">, fits: boolean, options: { makeTen?: boolean; chosen?: boolean } = {}): string {
  const coral = CORALS[piece.shape];
  const parts = [`Coral ${slot + 1} of 3`, reef3DCoralName(piece.shape)];
  if (options.makeTen) parts.push(`number ${piece.value}`);
  parts.push(counted(coral?.size ?? 1, "space", "spaces"), fits ? "fits" : "doesn't fit");
  if (options.chosen) parts.push("chosen");
  return parts.join(", ");
}

/** What a reef space holds, as spoken. */
type SpaceReef = { readonly board: readonly number[]; readonly rules: Pick<Reef3DState["rules"], "targetSum"> };

function contents(round: SpaceReef, fish: readonly number[], space: number): string {
  const v = round.board[space] ?? 0;
  if (v === ROCK_VALUE) return "stone";
  if (v <= 0) return "empty";
  const coral = round.rules.targetSum !== undefined ? `coral, number ${v}` : "coral";
  return fish.includes(space) ? `${coral} with a fish` : coral;
}

/** "Row 3, column 5, empty": rows count down from the far rim, columns from the left, both from 1. */
export function reef3DSpaceLabel(round: SpaceReef, fish: readonly number[], row: number, col: number, extra: { lit?: boolean; aimLine?: string | null } = {}): string {
  const parts = [`Row ${row + 1}, column ${col + 1}`, contents(round, fish, row * BOARD_SIZE + col)];
  if (extra.lit) parts.push("landing light");
  if (extra.aimLine) parts.push(extra.aimLine);
  return parts.join(", ");
}

/** "clears one row", "clears two rows and one column". */
function clearsLine(rows: number, cols: number): string {
  const what = [rows > 0 ? counted(rows, "row", "rows") : "", cols > 0 ? counted(cols, "column", "columns") : ""].filter(Boolean);
  return `clears ${what.join(" and ")}`;
}

/**
 * What a chosen coral would do with its top-left on (row, col): "fits here", "fits here, clears one row" (and "Clean
 * Reef" when the reef would be empty), "fits nearby" where Helper's forgiving drop moves it one space, or "doesn't fit
 * here". The same preview as the landing light and the drop.
 */
export function reef3DFitLine(round: Reef3DState, slot: number, row: number, col: number): string {
  const piece = round.pieces[slot];
  const ten = piece && previewMakeTenHover(round, piece, row, col);
  if (ten?.kind === "past-ten") return ten.overLines.map(reef3DPastTenLine).join(". ");
  const placed = piece ? previewReef3DPlacement(round, piece, row, col) : null;
  if (!placed) return "doesn't fit here";
  const parts = [placed.forgiven ? "fits nearby" : "fits here"];
  if (placed.clear.count > 0) parts.push(clearsLine(placed.clear.rows.length, placed.clear.cols.length));
  if (placed.cleanReef) parts.push("Clean Reef");
  if (ten?.kind === "fit") parts.push(reef3DTotalLine(ten.rowSum), reef3DTotalLine(ten.colSum));
  return parts.join(", ");
}

export const reef3DPastTenLine = (line: MakeTenLineSum) => `${line.values.join(" plus ")} makes ${line.sum}, too many`;
const reef3DTotalLine = (line: MakeTenLineSum) => `${line.axis === "row" ? "row" : "column"} ${line.index + 1} adds up to ${line.sum}`;

/** "Boot chosen". */
export const reef3DChosenLine = (piece: Pick<Reef3DTrayPiece, "shape">) => `${reef3DCoralName(piece.shape)} chosen`;
export const REEF3D_CHOOSE_FIRST = "Choose a coral first";

/** "2 hearts left", "1 heart left". */
export const reef3DHeartsLeft = (hearts: number) => `${hearts} ${hearts === 1 ? "heart" : "hearts"} left`;

/** The result card's title, spoken: "A happier little reef, 3 stars", "So close!" or "A lovely place to stop". */
export function reef3DResultLine(reason: "cleared" | "over" | "stopped", stars: number): string {
  if (reason === "over") return REEF3D_OVER_TITLE;
  if (reason === "stopped") return REEF3D_STOPPED_TITLE;
  return `${REEF3D_CLEARED_TITLE}, ${stars} ${stars === 1 ? "star" : "stars"}`;
}

/** Joins one moment's lines into one announcement, keeping each line's own end mark. */
export function joinReef3DLines(lines: readonly string[]): string {
  let out = "";
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    out = !out ? line : `${out}${/[.!?]$/.test(out) ? "" : "."} ${line}`;
  }
  return out;
}

/**
 * The lines of one moment of the round: everything the runtime's `events` say happened, ending in `after`.
 * - A drop: "Placed", or its clears ("Two rows cleared"), fish freed ("A fish swims free"), the streak it raised from
 *   2 ("streak 12", always the words, never "×12") and "Clean Reef!".
 * - A Helper switch (from the Pause sheet): "Helper on, 5 hearts left", spoken once play is back.
 * - A drop no coral fits after, with hearts left: "No coral fits. A tide washes the reef, 2 hearts left." The heart
 *   is spent with the tide; the round already holds the hearts it leaves.
 * - The ending as it starts: out of hearts ("No coral fits. Out of hearts. So close!"), the win's title and stars, or
 *   Free Play's Finish.
 */
export function reef3DEventLines(after: Reef3DRuntime, events: readonly Reef3DEvent[], options: { streaks: boolean }): string[] {
  const lines: string[] = [];
  const place = events.find((e): e is Extract<Reef3DEvent, { kind: "place" }> => e.kind === "place");
  const clear = events.find((e): e is Extract<Reef3DEvent, { kind: "clear-start" }> => e.kind === "clear-start");
  const ending = events.find((e): e is Extract<Reef3DEvent, { kind: "ending-start" }> => e.kind === "ending-start");
  const tide = events.some((e) => e.kind === "tide-hold-start");
  const pastTen = events.find((e) => e.kind === "past-ten-preview" || e.kind === "past-ten-refused");
  if (pastTen) lines.push(...pastTen.overLines.map(reef3DPastTenLine));
  if (place) {
    if (clear) {
      const rows = clear.rows.length, cols = clear.cols.length;
      const what = [rows > 0 ? counted(rows, "row", "rows") : "", cols > 0 ? counted(cols, "column", "columns") : ""].filter(Boolean).join(" and ");
      lines.push(`${what[0]!.toUpperCase()}${what.slice(1)} cleared`);
      const fish = clear.freedFish.length;
      if (fish === 1) lines.push("A fish swims free");
      else if (fish > 1) lines.push(`${fish} fish swim free`);
    } else {
      lines.push("Placed");
    }
    if (options.streaks && clear && place.streak >= 2) lines.push(`streak ${place.streak}`);
    if (options.streaks && place.cleanReef) lines.push("Clean Reef!");
    if (tide) {
      if (after.round.rules.targetSum !== undefined) lines.push("A tide washes two rows");
      else lines.push("No coral fits", `A tide washes the reef, ${reef3DHeartsLeft(after.round.hearts)}`);
    }
  }
  if (events.some((e) => e.kind === "tray-swap")) lines.push("New numbers fit the reef");
  const helper = events.find((e): e is Extract<Reef3DEvent, { kind: "helper-changed" }> => e.kind === "helper-changed");
  if (helper && after.round.rules.hearts > 0) lines.push(`${helper.enabled ? "Helper on" : "Helper off"}, ${reef3DHeartsLeft(helper.hearts)}`);
  if (ending) {
    if (ending.reason === "over") lines.push(...(place ? ["No coral fits", "Out of hearts"] : ["Out of hearts"]));
    lines.push(reef3DResultLine(ending.reason, ending.result.stars));
  }
  return lines;
}

/** Where the reader's focus goes: the first coral in the tray (after a tide), or the chosen coral's new spot. */
export type Reef3DFocus = { readonly kind: "coral"; readonly slot: number } | { readonly kind: "space"; readonly space: number };

/** What the queue lets out now: a focus move first, then one announcement. */
export type Reef3DSpoken = { readonly focus: Reef3DFocus | null; readonly line: string };

/**
 * Holds the reader's lines and focus moves so they never talk over each other or over the shared screen:
 * - lines queued in one moment join into one announcement;
 * - nothing goes out while the round isn't active (Pause, a sheet, the background), and once it comes back nothing goes
 *   out until `REEF3D_READER_LEAD_MS` of the board's frames have passed, so the shared screen's move to Pause is read
 *   first; whatever waited then goes out in order, focus first.
 */
export class Reef3DReaderQueue {
  private lines: string[] = [];
  private focusTo: Reef3DFocus | null = null;
  private held = false;
  private leadMs = 0;

  say(...lines: readonly string[]): void {
    for (const l of lines) if (l.trim()) this.lines.push(l);
  }

  focus(to: Reef3DFocus): void {
    this.focusTo = to;
  }

  /**
   * The screen reader turned off (review 2 on #673): what was waiting for it goes, so a later reader session never
   * hears a line or a focus move from before. The hold and the lead stay as they are.
   */
  clear(): void {
    this.lines = [];
    this.focusTo = null;
  }

  /** The round turned inactive (true) or came back (false: the lead starts). */
  hold(held: boolean): void {
    if (held === this.held) return;
    this.held = held;
    this.leadMs = held ? 0 : REEF3D_READER_LEAD_MS;
  }

  /** True while lines wait: the round is inactive, or the lead after it came back is still running. */
  get waiting(): boolean {
    return this.held || this.leadMs > 0;
  }

  /** Lets `ms` of the board's frames pass: the lead after a hold counts down only in play. */
  tick(ms = 0): void {
    if (this.held || this.leadMs <= 0) return;
    this.leadMs = Math.max(0, this.leadMs - (Number.isFinite(ms) && ms > 0 ? ms : 0));
  }

  /** True when something waits and may go now. */
  get ready(): boolean {
    return !this.waiting && (this.lines.length > 0 || this.focusTo !== null);
  }

  /**
   * Gives out what may go now, and only then takes it out of the queue: null while held or in the lead (review 1 on
   * #673). The board calls it as it delivers, after the screen has drawn, so a Pause that arrived in the same moment
   * keeps the lines here until play is back and the lead has passed.
   */
  take(): Reef3DSpoken | null {
    if (!this.ready) return null;
    const out = { focus: this.focusTo, line: joinReef3DLines(this.lines) };
    this.lines = [];
    this.focusTo = null;
    return out;
  }
}
