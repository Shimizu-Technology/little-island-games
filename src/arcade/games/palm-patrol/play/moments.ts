/**
 * Every moment that happened between two published states of a round (spec: "Sound", "Haptics").
 *
 * The rules keep one cue per state, the last one raised, and a drawn frame runs several ticks. A net and the
 * power-up it drops, the last net and the wave clear, a lost heart and the ending beat, or a net and a toss
 * on the same frame would otherwise leave only the last cue to be heard. These moments are read from what
 * changed between the two states instead, so none is dropped when two happen together. The rules' own last
 * cue is always counted too. Pure: it reads the states and their views and writes nothing.
 */
import type { PatrolCue, PatrolState } from '../patrol/engine';
import { BUBBLE_STEP } from '../patrol/state';
import { CATCH_BOTTOM, SHIELD_X } from '../patrol/tuning';
import type { PatrolView } from '../patrol/view';

/**
 * What the board reacts to. A wave's cue is split in two (`wave-clear` as a wave is netted, `wave-in` as the
 * next swoops in). Netting the Crown is a `net` and a `crown-net`, and the Crown's arrival banner is `crown-in`.
 */
export type PatrolMoment =
  | Exclude<PatrolCue, 'wave'>
  | 'wave-clear'
  | 'wave-in'
  | 'crown-in'
  | 'crown-net';

/** A cue the rules raised, as the moment it is. */
export function cueMoment(cue: PatrolCue, s: Pick<PatrolState, 'stage'>): PatrolMoment {
  if (cue === 'wave') return s.stage === 'break' ? 'wave-clear' : 'wave-in';
  return cue;
}

/** The two states a frame's changes are read from: the rules' own data, nothing drawn. */
type Span = Pick<PatrolState, 'phase' | 'tick' | 'bubbles' | 'shields' | 'breeze' | 'beetles'>;

/**
 * The bubbles the Islander caught between `a` and `b`, by kind. A bubble falls one fixed step on every play tick
 * and is gone only when it is caught, when it falls past the catch band's bottom, or when play ends (the ending
 * beat and the finish clear them all). So while `b` is still in play or the clear beat, a bubble of `a` missing
 * from `b` that would still be above the bottom after `b.tick - a.tick` steps was caught. The steps are added one
 * at a time, as the rules add them, so the answer is exact.
 */
export function caughtBetween(a: Span, b: Span): { twin: number; repair: number } {
  const caught = { twin: 0, repair: 0 };
  if (b.phase !== 'play' && b.phase !== 'clearing') return caught;
  const left = [...b.bubbles];
  const steps = Math.max(0, b.tick - a.tick);
  for (const was of a.bubbles) {
    const kept = left.findIndex((x) => x.kind === was.kind && x.wave === was.wave && x.x === was.x);
    if (kept >= 0) {
      left.splice(kept, 1);
      continue;
    }
    let y = was.y;
    for (let i = 0; i < steps && y <= CATCH_BOTTOM; i++) y += BUBBLE_STEP;
    if (y <= CATCH_BOTTOM) caught[was.kind]++;
  }
  return caught;
}

/** True when `b` holds a Leaf Repair breeze shield that was not in `a`, or one started again since. */
const repairBreezeBetween = (a: Span, b: Span) =>
  b.breeze?.kind === 'repair' && (a.breeze?.kind !== 'repair' || b.breeze.left > a.breeze.left);

/**
 * How many times each leaf shield was bounced off between `a` and `b`. A bounce takes one bump and a Leaf Repair
 * gives one back, and nothing else changes a shield, so a repair that mends the shield a diver just bounced off
 * leaves its count where it was. Each repair that went to a shield (a caught Repair bubble that did not start a
 * breeze shield) and shows on no shield's count is such a hidden bounce. It is put on the shield nearest a diver
 * the frame sent home, among those that had a bump to give, which is the shield the rules bounced it off.
 */
export function shieldBounces(a: Span, b: Span): number[] {
  const bounces = b.shields.map((n, i) => Math.max(0, (a.shields[i] ?? 0) - n));
  const mends = Math.max(0, caughtBetween(a, b).repair - (repairBreezeBetween(a, b) ? 1 : 0));
  const shown = b.shields.reduce((sum, n, i) => sum + Math.max(0, n - (a.shields[i] ?? 0)), 0);
  let hidden = Math.max(0, mends - shown);
  if (!hidden) return bounces;
  const home = b.beetles.filter((x) => x.mode === 'return' && a.beetles.some((y) => y.id === x.id && y.mode === 'dive'));
  const could = b.shields.map((_, i) => i).filter((i) => (a.shields[i] ?? 0) > 0);
  for (const diver of home) {
    if (!hidden || !could.length) break;
    const i = could.reduce((best, j) => (Math.abs(diver.x - SHIELD_X[j]) < Math.abs(diver.x - SHIELD_X[best]) ? j : best));
    bounces[i]++;
    hidden--;
  }
  return bounces;
}

/**
 * The moments between `a` and `b`, in the order they are heard: the toss, then the hits, then what the hits
 * cause, then the round's own turns. Each moment is listed once. Nothing is listed when the rules raised no
 * cue at all.
 */
export function momentsBetween(a: PatrolState, av: PatrolView, b: PatrolState, bv: PatrolView): PatrolMoment[] {
  const out: PatrolMoment[] = [];
  if (a.event === b.event) return out;
  const add = (m: PatrolMoment) => { if (!out.includes(m)) out.push(m); };
  if (b.shots > a.shots) add('toss');
  const sameWave = a.wave === b.wave;
  let returned = 0;
  let dived = false;
  if (sameWave) {
    for (const now of bv.beetles) {
      const was = av.beetles.find((x) => x.id === now.id);
      if (!was) continue;
      if (now.mode === 'net' && was.mode !== 'net') {
        add('net');
        if (now.kind === 'crown') add('crown-net');
      } else if (now.hp < was.hp) add('bonk');
      if (was.mode === 'dive' && now.mode === 'return') returned++;
      if (now.mode === 'tele' && was.mode !== 'tele') dived = true;
    }
  }
  if (b.caught > a.caught) add('net');
  if (b.bubbles.some((x) => !a.bubbles.some((y) => y.wave === x.wave))) add('drop');
  // A bounce and a repair of the same shield on one frame cancel on its count: the caught bubbles tell them apart.
  const caught = caughtBetween(a, b);
  const spent = shieldBounces(a, b).reduce((sum, n) => sum + n, 0);
  const mended = b.shields.some((n, i) => n > a.shields[i]);
  if (spent > 0) add('shield');
  const heart = b.lives.hit > a.lives.hit;
  const breather = b.stage === 'breather' && a.stage !== 'breather';
  // A diver turned back with no leaf shield spent, no heart lost and no breather: a breeze shield blew it home.
  if (returned > spent && !heart && !breather) add('blow');
  if (heart) add('heart');
  if (dived) add('dive');
  // A second Twin Toss caught while the first still runs at full (in a break or a breather) shows only as a catch.
  if (b.twin > a.twin || caught.twin > 0) add('twin');
  if (caught.repair > 0 || mended || repairBreezeBetween(a, b)) add('repair');
  if (b.stage === 'break' && a.stage !== 'break') add('wave-clear');
  if (b.wave > a.wave) add('wave-in');
  if (bv.crownBanner && !av.crownBanner) add('crown-in');
  if (breather) add('breather');
  if (a.stage === 'breather' && b.stage === 'fight') add('resume');
  add(cueMoment(b.cue, b));
  return out;
}
