/**
 * What the crossing sounds like (spec: Sound). Two halves: `crossingCues` names the sound for
 * everything the round reports, and `CrossingAmbience` listens to the rows on the screen for the
 * tram's bell, a tram or a car going by, and every 25th new row. Number Lagoon's right and wrong
 * stones are named here too. Nothing here plays audio: the
 * board hands the names to the arcade's own player, which follows the sound setting and goes quiet
 * on pause.
 */
import type { ArcadeTone } from '../../../audio';
import type { CrossingState } from '../crossing/engine';
import type { World } from '../crossing/world';
import type { CrossingRowData } from '../three/CrossingWorld';
import type { CrossingSound } from './controller';

/** Heard from the world, not from what the child did. */
export type AmbientCue = 'bell' | 'tram-pass' | 'car-pass' | 'milestone';
export type CrossingPlay = { key: string; combo?: number; haptic?: boolean };

/** Seconds between two ding-dings while a tram is on its way. One bell rings however many are coming. */
export const BELL_EVERY = 0.62;
/** A tram going by is heard for this long; a second tram in that time adds nothing. */
export const TRAM_PASS_SECONDS = 1.8;
/** Cars are heard from the rows next to the Islander, and never more often than this. */
export const CAR_NEAR_ROWS = 1;
export const CAR_EVERY = 0.7;
/** The car sound swells for 0.2 s, so it starts this many squares before the car is level. */
const CAR_AHEAD = 1.2;
/** The milestone, in new rows; Kiko cheers at the same ones. */
export const MILESTONE_ROWS = 25;

export function crossingCues({ cue, streak }: CrossingSound): CrossingPlay[] {
  switch (cue) {
    case 'hop':
      return [{ key: 'crab-hop' }];
    case 'land':
      // The hop already gave the tap under the finger.
      return [{ key: 'crossing-land', haptic: false }];
    case 'blocked':
      return [{ key: 'crossing-blocked' }];
    case 'shell':
      return [{ key: 'shell', combo: Math.min(7, streak) }];
    case 'stretch':
      return [{ key: 'crab-goal' }];
    case 'correct':
      // Number Lagoon: each right stone climbs in pitch, a step nearer the end of the pattern.
      return [{ key: 'shell', combo: Math.min(7, streak) }];
    case 'wrong':
      // A wrong stone is a gentle note, never a bump.
      return [{ key: 'shell-0' }];
    case 'car':
      return [{ key: 'crossing-car-bump' }];
    case 'tram':
      return [{ key: 'crossing-tram-bump' }];
    case 'splash':
    case 'safe':
      // Water while protected costs nothing, but it is still a splash.
      return [{ key: 'crossing-splash' }];
    case 'bell':
      return [{ key: 'crossing-tram-bell', haptic: false }];
    case 'tram-pass':
      return [{ key: 'crossing-tram-pass', haptic: false }];
    case 'car-pass':
      return [{ key: 'crossing-car-pass', haptic: false }];
    case 'milestone':
      return [{ key: 'crossing-milestone' }];
    default:
      return [];
  }
}

/** Hand a cue's sounds to the arcade player. */
export function playCrossing(onTone: ArcadeTone, sound: CrossingSound) {
  for (const { key, combo, haptic } of crossingCues(sound)) {
    if (combo !== undefined) onTone.play?.(key, { combo, haptic: false });
    else onTone(key, haptic ?? true);
  }
}

/** The world's sounds that can still be going when a round ends. */
const WORLD_SOUNDS = (['bell', 'tram-pass', 'car-pass'] as const).flatMap((cue) => crossingCues({ cue, streak: 0 }).map((p) => p.key));
/** Cut the traffic off as the round ends, so nothing rumbles on over the result card. */
export const hushTraffic = (onTone: ArcadeTone) => onTone.hush?.(WORLD_SOUNDS);

/** The world's own sounds, from the rows drawn this frame. One per round. */
export class CrossingAmbience {
  private bellIn = 0;
  private tramQuiet = 0;
  private carQuiet = 0;
  private lastTau: number | null = null;
  private milestone: number | null = null;
  /** Rows whose tram is going by and has been heard. */
  private readonly passing = new Set<number>();

  constructor(private readonly world: World) {}

  /** One drawn frame: the round, its lane time, the rows drawn, and seconds since the last frame (0 while paused). */
  update(s: CrossingState, tau: number, rows: readonly CrossingRowData[], dt: number, hear: (cue: AmbientCue) => void) {
    const moved = this.lastTau === null ? 0 : tau - this.lastTau,
      milestone = Math.floor(s.furthest / MILESTONE_ROWS);
    this.lastTau = tau;
    if (milestone > (this.milestone ?? milestone)) hear('milestone');
    this.milestone = milestone;
    if (!(dt > 0) || s.phase !== 'play') return;
    this.bellIn = Math.max(0, this.bellIn - dt);
    this.tramQuiet = Math.max(0, this.tramQuiet - dt);
    this.carQuiet = Math.max(0, this.carQuiet - dt);
    // A row that has left the screen is forgotten.
    for (const row of this.passing) if (!rows.length || row < rows[0].row || row > rows[rows.length - 1].row) this.passing.delete(row);
    let ringing = false;
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (r.kind === 'tram') {
        if (r.tramWarning === 'warn') ringing = true;
        if (r.tramWarning !== 'passing') this.passing.delete(r.row);
        else if (!this.passing.has(r.row)) {
          this.passing.add(r.row);
          if (this.tramQuiet === 0) {
            this.tramQuiet = TRAM_PASS_SECONDS;
            hear('tram-pass');
          }
        }
      } else if (r.kind === 'road' && this.carQuiet === 0 && Math.abs(r.row - s.row) <= CAR_NEAR_ROWS && this.carComesBy(r, s.x, moved)) {
        this.carQuiet = CAR_EVERY;
        hear('car-pass');
      }
    }
    if (ringing && this.bellIn === 0) {
      this.bellIn = BELL_EVERY;
      hear('bell');
    }
  }

  /** True on the frame a car or bus on this row comes within earshot of column x. */
  private carComesBy(r: CrossingRowData, x: number, moved: number) {
    const lane = this.world.row(r.row).lane;
    if (!lane || !r.movers) return false;
    const step = lane.speed * moved;
    for (let i = 0; i < r.movers.length; i++) {
      // How far past the mark the car is, along its own way: the frame it goes from below 0 to 0 or more.
      const past = (r.movers[i].col - x) * r.movers[i].direction + CAR_AHEAD;
      if (past >= 0 && past < step) return true;
    }
    return false;
  }
}
