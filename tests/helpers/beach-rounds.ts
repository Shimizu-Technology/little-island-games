/**
 * Beach Ball's "every way to play" fixtures (BB1.22, issue #290): one round in each of the six worlds, Counting
 * Coast by twos and by fives, and Free Play, with the test's own switch that turns every one of them on in 3D. It
 * also has two children at the court, who watch the ball and only say where their paddle should go, so a test can
 * bring a whole match to its end through touches, through keys or straight through the match's own run. All names
 * here are made up.
 */
import { beachLevel } from '../../src/arcade/games/beach-ball/engine';
import { BEACH_3D } from '../../src/arcade/games/beach-ball/play/choose';
import { CONTACT_Y, H } from '../../src/arcade/games/beach-ball/play/constants';
import type { Mode, Seat } from '../../src/arcade/games/beach-ball/play/controls';
import { beachPlayReduce, beachPlayStep, createBeachPlay, type BeachPlayState } from '../../src/arcade/games/beach-ball/play/engine';
import { ladderTarget } from '../../src/arcade/games/beach-ball/play/ladder';
import { live } from '../../src/arcade/games/beach-ball/play/state';
import { worldIds, type ArcadeLevel, type LevelId, type WorldId } from '../../src/arcade/types';

export type BeachSwitch = ReadonlySet<WorldId | 'endless'>;
/** This is the test's own switch with all eight entries on. The shipped `BEACH_3D` stays empty. */
export const ALL_3D: BeachSwitch = new Set<WorldId | 'endless'>([...worldIds, 'endless']);
/** This switch has some worlds on and the others left off. */
export const MIXED_3D: BeachSwitch = new Set<WorldId | 'endless'>(['w1', 'w4', 'endless']);
if (BEACH_3D.size !== 0) throw new Error('BEACH_3D ships empty, and these tests pass their own switch.');

export type BeachRound = {
  readonly tag: string;
  readonly level: ArcadeLevel | 'endless';
  readonly id: LevelId | 'endless';
  /** This is the points a side needs to win, or null where only Finish ends the match. */
  readonly target: Readonly<Record<Mode, number | null>>;
  /** Each point adds this much to the scoreboard, and to the score a screen reader says. */
  readonly countBy: 1 | 2 | 5;
};
const level = (tag: string, id: LevelId, target: number, countBy: 1 | 2 | 5 = 1): BeachRound => ({ tag, level: beachLevel(id), id, target: { solo: target, together: target }, countBy });

/** These are the ways a round can be dealt: each world, Counting Coast's two steps, and Free Play. The targets are the spec's. */
export const ROUNDS: readonly BeachRound[] = [
  level('World 1', 'w1-4', 5),
  level('World 2', 'w2-3', 5),
  level('World 3', 'w3-5', 5),
  level('World 4', 'w4-2', 7),
  level('World 5', 'w5-6', 7),
  level('World 6', 'w6-8', 7),
  level('Counting Coast by twos', 'learn-3', 5, 2),
  level('Counting Coast by fives', 'learn-6', 5, 5),
  { tag: 'Free Play', level: 'endless', id: 'endless', target: { solo: null, together: 7 }, countBy: 1 },
];
export const MODES = ['solo', 'together'] as const;
/** These are the two players' names as the arcade shows them. Bibi's carries dots for her strength, which nobody reads aloud. */
export const shownNames = (mode: Mode): [string, string] => (mode === 'solo' ? ['Wren Atoll', 'Bibi ••'] : ['Wren Atoll', 'Juno Reef']);

/** This turns the court round, so Seat 1 can watch it as Seat 0 does. */
const turned = (s: BeachPlayState): BeachPlayState => ({
  ...s,
  paddles: [s.paddles[1], s.paddles[0]],
  points: [s.points[1], s.points[0]],
  balls: s.balls.map(b => ({ ...b, y: H - b.y, vy: -b.vy })),
});
/** Player 2 returns this many balls in a rally, and then stands aside, so a two-player match comes to an end. */
const PARTNER_RETURNS = 2;

/**
 * This is where a child at this seat wants their paddle now, or null to leave it. It reads only what is on the court. Seat
 * 0 is the known fixture's own player (`ladderTarget`), who lets the other side score now and then.
 */
export function childAt(s: BeachPlayState, seat: Seat): number | null {
  if (seat === 0) return ladderTarget(s);
  const coming = s.balls.filter(b => live(b) && b.vy < 0 && b.y >= CONTACT_Y[1]).sort((a, b) => a.y - b.y)[0];
  if (!coming) return null;
  if (coming.rally >= 2 * PARTNER_RETURNS) return coming.x < 180 ? 310 : 50;
  return ladderTarget(turned({ ...s, points: [0, 0] }));
}

const FRAME = 1 / 60;
/**
 * This plays a real match from its first serve until a rally is on: some points played, a ball live on its way to Seat 0
 * in the middle of the court, and, on a two-ball court, both balls live. It stops on a frame the state can be read.
 */
export function midRally(round: BeachRound, mode: Mode, points = 3, helper = false): BeachPlayState {
  let s = createBeachPlay(round.id, 20, helper, mode, 'gentle', 0);
  for (const seat of mode === 'solo' ? [0] as const : [0, 1] as const) s = beachPlayReduce(s, { type: 'down', id: 11 + seat, x: s.paddles[seat].x, y: seat === 0 ? 535 : 65 });
  for (let f = 0; f < 60 * 400 && s.phase === 'play'; f++) {
    for (const seat of [0, 1] as const) {
      const x = mode === 'solo' && seat === 1 ? null : childAt(s, seat);
      if (x !== null) s = beachPlayReduce(s, { type: 'move', id: 11 + seat, x, y: seat === 0 ? 535 : 65 });
    }
    s = beachPlayStep(s, { type: 'tick' }, FRAME);
    const played = s.points[0] + s.points[1] >= points && s.balls.every(live) && s.balls.some(b => b.rally > 0 && b.vy > 0 && b.y > 200 && b.y < 330);
    // Every ball needs a half second of play left before it can reach an end, so a test has time to act.
    if (played && s.balls.every(b => (b.vy > 0 ? 600 - b.y : b.y) > 0.5 * Math.abs(b.vy))) return s;
  }
  throw new Error(`${round.tag} ${mode} never came to a rally to stop in`);
}
