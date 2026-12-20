/**
 * Every live effect on the 3D hold (spec: "Controls, landing feel and clear choreography", "High-water
 * warning, hearts and Big Wave Rescue", "Islander, Poko and star unlocks", "Controls, accessibility
 * and sound"). None of it changes play: the rules decide, and this module only reads two states and
 * the clock to say what the harbor draws.
 *
 * - The 340 ms clear beat runs on the rules' own beat clock: a 220 ms gold sail-flash on the full rows
 *   (a wave of gold running across each one), a 60 ms smooth collapse of the rows above, then a 60 ms
 *   settle with every parcel on its cell. A canoe sails out for each row sent.
 * - Celebrations escalate with the rows sent and never block play: one row is the gold wave and its
 *   canoe, two add "Double Sail!", three add "Triple Sail!" and the lantern glow, four add "Full
 *   Voyage!", the sunset spotlight and the full spray burst; a streak adds the "Streak ×N" badge.
 * - A hard drop leaves the 260 ms sunlit sea-foam column above the landed bundle and dips the hull
 *   7.5% of a cell (40 ms down, 180 ms back), with no sideways movement at all.
 * - High water sways the hull gently on the swell and glows warm amber along the top gunwale.
 * - A Big Wave Rescue rocks the hull gently for its 0.70 s under a bright sea-foam splash.
 * - The 1.0 s ending beat sails out on a win (one more canoe, the Islander's paddle and Poko's cheer)
 *   or lets the hull settle on the last heart, with Poko waving encouragingly.
 *
 * Only the hull moves (the carved frame, its back planks and its gunwale glows), and only up and down:
 * cargo stays on its exact grid cells, so the drawn parcels agree with the rules on every frame.
 *
 * Reduce Motion keeps the clear beat's timing and look, the canoes, the rescue foam and the lantern
 * glow and spotlight; it removes the hull dip, the sway (the amber gunwale line stays steady), the
 * rescue rock and settle, the sea-foam drop column and every spray burst.
 */
import type { CargoState } from '../cargo/engine';
import { isVoyage, voyageSum } from '../cargo/pace';
import { CEILING, CLEAR_MS, COLLAPSE_MS, COLS, END_MS, FLASH_MS, RESCUE_MS, RESCUE_ROWS } from '../cargo/tuning';
import type { HarborCanoe, HarborCell, HarborSceneFrame } from '../three/frame';
import { sailCallout } from './words';

/** How long the sea-foam wake shows (s). */
export const WAKE_SECONDS = 0.26;
/** How long a canoe takes to sail across the lagoon (s). */
export const SAIL_SECONDS = 1.6;
/** A Number Voyage row that makes the sum sails its second canoe this long after its first (s). */
export const PAIR_SECONDS = 0.3;
/** Canoes sail from just left of the hold to well past its right edge (columns). */
const SAIL_FROM = -2.5;
const SAIL_TO = 12;
/** Every canoe sails at this one speed (columns a second), so none ever catches the one ahead. */
const SAIL_SPEED = (SAIL_TO - SAIL_FROM) / SAIL_SECONDS;
/** The harbor's canoes (three/HarborWorld.ts `HARBOR_POOLS`): two whole convoys. */
const MAX_CANOES = 8;
/**
 * Canoes in the lane under an upright hold (three/canoeLane.ts) all share one line of water, so they sail one behind
 * the other, at least this many columns apart: a canoe is 2.6 columns long.
 */
export const CONVOY_GAP = 2.9;
/** The sail-out canoe leaves from the middle of the hold. */
const SAIL_OUT_ROW = 6.5;

/** The hard-drop hull dip: 7.5% of a cell down in 40 ms, then a spring back over 180 ms. */
export const DIP = { cell: 0.075, down: 0.04, back: 0.18 } as const;
/** The high-water swell: a slow, gentle rise and fall of the hull. */
export const SWAY = { cell: 0.05, period: 2.6 } as const;
/** The Big Wave Rescue rock: down and up once, easing out across the rescue. */
export const ROCK_CELL = 0.12;
/** On the last heart the hull settles this far over the 1.0 s beat. */
export const SETTLE_CELL = 0.14;
/** The amber gunwale glow breathes between these strengths; it never goes dark, so it never flashes. */
export const AMBER = { low: 0.7, high: 1, period: 1.8 } as const;
/** The gold wave runs across a full row in this long, inside the 220 ms flash. */
export const FLASH_SWEEP_MS = 110;
/** How long the callout and badge, the lantern glow, the spotlight, the spray, the cheer and the paddle wave last (s). */
export const CALLOUT_SECONDS = 1.2;
export const GLOW_SECONDS = 1;
export const SPOT_SECONDS = 1.2;
export const SPRAY_SECONDS = 0.6;
export const CHEER_SECONDS = 1;
export const WAVE_SECONDS = 1.2;
/** Endless: Poko cheers every this many rows sent. */
export const CHEER_EVERY_ROWS = 10;
/** Foam drops in a full spray burst and in the rescue splash. */
export const BURST_DROPS = 16;
export const SPLASH_DROPS = 12;

export type ClearStage = 'flash' | 'collapse' | 'settle';
/** Where the clear beat is at `beat` ms: its stage and how far through it (0..1), or null once it is over. */
export function clearStage(beat: number): { stage: ClearStage; progress: number } | null {
  if (beat < 0 || beat >= CLEAR_MS) return null;
  if (beat < FLASH_MS) return { stage: 'flash', progress: beat / FLASH_MS };
  if (beat < FLASH_MS + COLLAPSE_MS) return { stage: 'collapse', progress: (beat - FLASH_MS) / COLLAPSE_MS };
  return { stage: 'settle', progress: (beat - FLASH_MS - COLLAPSE_MS) / (CLEAR_MS - FLASH_MS - COLLAPSE_MS) };
}

const smooth = (p: number) => p * p * (3 - 2 * p);
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** The hull dip `t` seconds after a hard drop, in cells downward: 0 before and after it. */
export function hullDip(t: number): number {
  if (!(t >= 0) || t >= DIP.down + DIP.back) return 0;
  if (t < DIP.down) return DIP.cell * Math.sin((t / DIP.down) * (Math.PI / 2));
  // A spring back: it passes its rest a little early, lifts a touch, and comes to rest at 220 ms.
  const p = (t - DIP.down) / DIP.back;
  return DIP.cell * Math.cos(p * Math.PI * 1.25) * (1 - p);
}
/** The high-water swell at `clock` seconds, in cells downward. */
export const swell = (clock: number) => SWAY.cell * Math.sin((2 * Math.PI * clock) / SWAY.period);
/** The rescue rock `beat` ms into the rescue, in cells downward. */
export const rescueRock = (beat: number) => (beat >= 0 && beat < RESCUE_MS ? ROCK_CELL * Math.sin((2 * Math.PI * beat) / RESCUE_MS) * (1 - beat / RESCUE_MS) : 0);
/** The hull settling `beat` ms into the last heart's beat, in cells downward. */
export const lossSettle = (beat: number) => SETTLE_CELL * smooth(clamp01(beat / END_MS));
/** The amber gunwale glow's strength at `clock` seconds: steady under Reduce Motion. */
export const amberGlow = (clock: number, reduced: boolean) =>
  reduced ? AMBER.high : AMBER.low + (AMBER.high - AMBER.low) * (0.5 + 0.5 * Math.cos((2 * Math.PI * clock) / AMBER.period));

/** A 0..1 envelope that rises over `rise` s, holds, and falls over the last `fall` s of `length`. */
const envelope = (t: number, length: number, rise = 0.12, fall = 0.25) => (t < 0 || t >= length ? 0 : Math.min(1, t / rise, (length - t) / fall));
const hash = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

type Wake = { col: number; width: number; fromRow: number; toRow: number; at: number };
/** A sailing canoe: the row it left from, when, and its first column in the open lane under an upright hold. */
type Sail = { row: number; at: number; from: number };
/** A clear beat's hold, from the lock that sent the rows: each kept parcel's row before and after the collapse, and the full rows. */
type Collapse = { loads: number; rows: number[]; moved: { cell: HarborCell; from: number }[]; full: HarborCell[] };
type Burst = { row: number; col: number; at: number };

/** The words and badge over the hold after a clear, while they show. */
export type CargoCallout = { readonly key: number; readonly rows: number; readonly text: string | null; readonly streak: number | null };

/** The harbor frame parts the effects own. */
export type CargoEffectFrame = Pick<HarborSceneFrame, 'dropColumn' | 'canoes' | 'rescue' | 'highWater' | 'amber' | 'hull' | 'flash' | 'lanternGlow' | 'spotlight' | 'spray' | 'poko'> & {
  /** The hold's parcels while a clear beat runs; otherwise the settled hold as the rules have it. */
  readonly board: readonly HarborCell[] | null;
  /** The Islander's paddle wave, 0..1. */
  readonly wave: number;
};

/**
 * The hold before a lock's rows collapsed, worked out from the two states: kept parcels move down by
 * the rows sent below them, and each full row is drawn from the parcels that filled it.
 */
function collapseOf(was: CargoState, next: CargoState): Collapse {
  const rows = [...next.lastRows].sort((a, b) => a - b), k = rows.length;
  // Number Voyage's parcels keep their numbers through the flash and the collapse.
  const numbered = isVoyage(next.level);
  // The hold before the collapse ran from the ceiling rows to the keel; the rows kept, in order, end on the keel.
  const kept: number[] = [];
  for (let r = -CEILING; r < next.board.length / COLS; r++) if (!rows.includes(r)) kept.push(r);
  const moved: Collapse['moved'] = [];
  next.board.forEach((p, i) => {
    if (!p) return;
    const row = Math.floor(i / COLS), col = i % COLS;
    const from = kept[row + CEILING - k] ?? row;
    moved.push({ cell: { row, col, kind: p.kind, ...(p.stuck ? { stuck: true } : {}), ...(numbered ? { value: p.value } : {}) }, from });
  });
  const full: HarborCell[] = [];
  for (const row of rows) {
    for (let col = 0; col < COLS; col++) {
      const p = was.board[row * COLS + col];
      full.push({ row, col, kind: p?.kind ?? was.piece.kind, ...(p?.stuck ? { stuck: true } : {}), ...(numbered ? { value: p?.value ?? was.piece.value } : {}) });
    }
  }
  return { loads: next.loads, rows, moved, full };
}

/** A canoe's column in the lane at `time`. One that starts further back in its convoy takes a little longer to pass. */
const laneAt = (c: Sail, time: number) => c.from + (time - c.at) * SAIL_SPEED;

export class CargoEffects {
  private wake: Wake | null = null;
  private dipAt = -Infinity;
  private sails: Sail[] = [];
  private collapse: Collapse | null = null;
  private celebration: { rows: number; combo: number; at: number } | null = null;
  private glowAt = -Infinity;
  private spotAt = -Infinity;
  private burst: Burst | null = null;
  private cheerAt = -Infinity;
  private waveAt = -Infinity;

  /** Notes what the last change started, at `time` seconds of play. */
  note(was: CargoState, next: CargoState, time: number) {
    if (next.loads > was.loads) {
      const drop = next.lastDrop;
      if (drop && drop !== was.lastDrop) {
        this.dipAt = time;
        if (drop.distance > 0) {
          const cols = drop.cells.map(([, c]) => c), rows = drop.cells.map(([r]) => r);
          this.wake = { col: Math.min(...cols), width: Math.max(...cols) - Math.min(...cols) + 1, fromRow: Math.min(...rows), toRow: Math.min(...rows) + drop.distance, at: time };
        }
      }
      const rows = next.lastRows;
      if (rows.length) {
        this.collapse = collapseOf(was, next);
        const sum = voyageSum(next.level), full = this.collapse.full;
        this.launch(rows, time);
        // A Number Voyage row that made the sum sends two canoes by the rules, so a second one sails just behind the first.
        if (sum > 0) this.launch(rows.filter((row) => full.filter((c) => c.row === row).reduce((n, c) => n + (c.value ?? 0), 0) === sum), time + PAIR_SECONDS);
        this.celebration = { rows: rows.length, combo: next.lastCombo, at: time };
        this.waveAt = time;
        if (rows.length >= 3) this.glowAt = time;
        if (rows.length >= 4) {
          this.spotAt = time;
          this.burst = { row: rows.reduce((a, b) => a + b, 0) / rows.length, col: (COLS - 1) / 2, at: time };
        }
      }
    }
    if (next.phase === 'sail' && was.phase !== 'sail') this.launch([SAIL_OUT_ROW], time);
    if (this.sails.length > MAX_CANOES) this.sails = this.sails.slice(-MAX_CANOES);
  }

  /** A canoe sets sail at `at` for each of these rows. In the lane they follow one another, behind any canoe still crossing. */
  private launch(rows: readonly number[], at: number) {
    const behind = Math.min(SAIL_FROM, ...this.sails.map((c) => laneAt(c, at) - CONVOY_GAP));
    rows.forEach((row, i) => this.sails.push({ row, at, from: behind - i * CONVOY_GAP }));
  }

  /** Poko cheers from `time` seconds of play. */
  cheer(time: number) {
    this.cheerAt = time;
  }

  /** The words and badge for the last clear while they show, or null. */
  callout(time: number): CargoCallout | null {
    const c = this.celebration;
    if (!c || time - c.at >= CALLOUT_SECONDS) return null;
    const text = sailCallout(c.rows), streak = c.combo >= 2 ? c.combo : null;
    return text || streak ? { key: c.at, rows: c.rows, text, streak } : null;
  }

  /** The parcels drawn during a clear beat: kept parcels at their rows before, between or after the collapse, and the full rows while they flash. */
  private beatBoard(s: CargoState): { board: HarborCell[]; flash: HarborSceneFrame['flash'] } | null {
    const c = this.collapse;
    if (!c || c.loads !== s.loads || (s.phase !== 'clear' && s.phase !== 'sail')) return null;
    const at = clearStage(s.beat);
    if (!at) return null;
    if (at.stage === 'settle') return { board: c.moved.map((m) => m.cell), flash: null };
    const t = at.stage === 'flash' ? 0 : smooth(at.progress);
    const board = c.moved.map((m) => (m.from === m.cell.row ? m.cell : { ...m.cell, row: m.from + (m.cell.row - m.from) * t }));
    if (at.stage === 'collapse') return { board, flash: null };
    // The gold wave runs across each full row, then the whole row glows until the collapse.
    const sweep = clamp01(s.beat / FLASH_SWEEP_MS), glow = 0.55 + 0.45 * Math.sin(Math.PI * clamp01(s.beat / FLASH_MS));
    return { board: [...board, ...c.full], flash: { rows: c.rows, sweep, glow } };
  }

  /** The effect parts of the harbor frame at `time` seconds of play. */
  frame(s: CargoState, time: number, reduced: boolean): CargoEffectFrame {
    this.sails = this.sails.filter((c) => laneAt(c, time) < SAIL_TO - 1e-9);
    // Behind the hold each row has its own water, so every canoe there crosses at once and is gone after SAIL_SECONDS.
    const canoes: HarborCanoe[] = this.sails.map((c) => ({ row: c.row, col: time - c.at < SAIL_SECONDS ? SAIL_FROM + (time - c.at) * SAIL_SPEED : null, lane: laneAt(c, time) }));
    const w = this.wake && time - this.wake.at < WAKE_SECONDS && !reduced ? this.wake : null;
    const beat = this.beatBoard(s);
    // The hull: one downward offset (cells) from the dip, the swell, the rescue rock or the last heart's settle; never sideways.
    let hull = 0;
    if (!reduced) {
      hull += hullDip(time - this.dipAt);
      // The swell rides on play; the last heart's settle takes the hull down calmly instead.
      if (s.high && s.phase !== 'settle' && s.phase !== 'over') hull += swell(time);
      if (s.phase === 'rescue') hull += rescueRock(s.beat);
      if (s.phase === 'settle') hull += lossSettle(s.beat);
      else if (s.phase === 'over') hull += SETTLE_CELL;
    }
    const spray: { row: number; col: number; size: number }[] = [];
    if (!reduced) {
      const b = this.burst, bt = b ? time - b.at : Infinity;
      if (b && bt < SPRAY_SECONDS) {
        const p = bt / SPRAY_SECONDS;
        for (let i = 0; i < BURST_DROPS; i++) {
          const a = (2 * Math.PI * i) / BURST_DROPS + hash(i) * 0.3, speed = 3.2 + 2 * hash(i + 40);
          spray.push({ row: b.row - Math.sin(a) * speed * p + 5 * p * p, col: b.col + Math.cos(a) * speed * 1.3 * p, size: 1 - 0.6 * p });
        }
      }
      if (s.phase === 'rescue') {
        const p = s.beat / RESCUE_MS, front = Math.min(RESCUE_ROWS, p * RESCUE_ROWS);
        for (let i = 0; i < SPLASH_DROPS; i++) {
          const up = Math.sin(Math.PI * clamp01(p * 1.4 - hash(i + 7) * 0.3)) * (1.2 + hash(i + 3));
          spray.push({ row: front - 0.6 - up, col: -0.5 + hash(i + 11) * COLS, size: 0.8 + 0.4 * hash(i + 19) });
        }
      }
    }
    const cheer = envelope(time - this.cheerAt, CHEER_SECONDS);
    // The paddle: waving after each clear, and held up through the sail-out and after the win.
    const won = s.phase === 'sail' || s.phase === 'cleared';
    const wave = won ? 1 : envelope(time - this.waveAt, WAVE_SECONDS, 0.12, 0.3);
    // Poko waves encouragingly on the last heart's settle and after it.
    const lost = s.phase === 'settle' || s.phase === 'over';
    return {
      board: beat?.board ?? null,
      flash: beat?.flash ?? null,
      dropColumn: w ? { col: w.col, width: w.width, fromRow: w.fromRow, toRow: w.toRow } : null,
      canoes,
      // The foam's front washes down the top rows across the 0.70 s rescue.
      rescue: s.phase === 'rescue' ? { row: Math.min(RESCUE_ROWS, (s.beat / RESCUE_MS) * RESCUE_ROWS) } : null,
      highWater: s.high,
      amber: s.high ? amberGlow(time, reduced) : 0,
      hull,
      lanternGlow: envelope(time - this.glowAt, GLOW_SECONDS, 0.08, 0.4),
      spotlight: envelope(time - this.spotAt, SPOT_SECONDS, 0.1, 0.4),
      spray,
      poko: { cheer: won ? 1 : cheer, wave: lost ? 1 : 0 },
      wave,
    };
  }
}
