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
  let spent = 0;
  let mended = false;
  for (let i = 0; i < b.shields.length; i++) {
    spent += Math.max(0, a.shields[i] - b.shields[i]);
    if (b.shields[i] > a.shields[i]) mended = true;
  }
  if (spent > 0) add('shield');
  const heart = b.lives.hit > a.lives.hit;
  const breather = b.stage === 'breather' && a.stage !== 'breather';
  // A diver turned back with no leaf shield spent, no heart lost and no breather: a breeze shield blew it home.
  if (returned > spent && !heart && !breather) add('blow');
  if (heart) add('heart');
  if (dived) add('dive');
  if (b.twin > a.twin) add('twin');
  if (mended || (b.breeze?.kind === 'repair' && (a.breeze?.kind !== 'repair' || b.breeze.left > a.breeze.left))) add('repair');
  if (b.stage === 'break' && a.stage !== 'break') add('wave-clear');
  if (b.wave > a.wave) add('wave-in');
  if (bv.crownBanner && !av.crownBanner) add('crown-in');
  if (breather) add('breather');
  if (a.stage === 'breather' && b.stage === 'fight') add('resume');
  add(cueMoment(b.cue, b));
  return out;
}
