import { nextRandom, type ArcadeEngine, type ArcadeResult } from '../../../types';
import { configureLives, createLives, hitLives, stepLives, validLives, type Lives } from '../../../lives';
import { canonicalLevel, finite, mathGate, record, runLevels, uint, validFact, type MathGate, type ScrollLevel } from '../../scrolling/content';
import { buildSection, eligibleTemplates, obstacleSpan, skySection, templateIndex, walkable, type Obstacle, type PowerKind, type Section } from './course';
import {
  BUMP_PACE, COYOTE_SECONDS, CRASH_PACE, CRASH_SECONDS, ENDLESS_MAX, ENDLESS_RAMP_METRES, ENDLESS_START, HELPER_SPEED, INPUT_BUFFER, JUMP_APEX, KEEP_BEHIND, KITE_HEIGHT, LANE_SECONDS_FAST, SUPER_APEX, jumpGravity, jumpSeconds,
  LANE_SECONDS, LANE_WIDTH, LEARN_SPEED, LEVEL_RAMP, MAGNET_REACH, MARKER_METRES, POWER_SECONDS, RECOVER_SECONDS, ROLL_HEIGHT, ROLL_SECONDS, RUNNER_HALF_DEPTH,
  PACE_RECOVERY, RUNNER_HALF_WIDTH, RUNNER_HEIGHT, SHELLS_PER_MARKER, SLAM_VELOCITY, SLOWED_GRAZE, STEP_UP, VIEW_AHEAD, WOBBLE_SECONDS, laneX,
} from './tuning';

export type RunInput = { type: 'left' | 'right' | 'jump' | 'duck' | 'idle' | 'finish' } | { type: 'lane'; lane: number } | { type: 'helper'; value: boolean };
export type Cue = 'ready' | 'step' | 'edge' | 'jump' | 'super' | 'land' | 'roll' | 'slam' | 'shell' | 'power' | 'stumble' | 'crash' | 'caught' | 'shield' | 'marker' | 'answer' | 'try';
/** One learning arch spanning all three lanes. */
export type Gate = { id: number; at: number; fact: MathGate; done: boolean };
export type RunState = {
  version: 3;
  level: ScrollLevel | 'endless';
  seed: number;
  helper: boolean; helped: boolean; lives: Lives;
  status: 'playing' | 'cleared' | 'stumbled' | 'rest';
  time: number; distance: number; speed: number;
  /** The trams' clock: it runs with `time`, but slows with the runner, so a hit never moves a tram on the course. */
  traffic: number;
  /** Share of cruising speed lost to the last hit, easing back to 0. */
  slow: number;
  lane: number; laneFrom: number; laneTime: number; x: number;
  y: number; vy: number; gravity: number; grounded: boolean; support: number; superJump: boolean; laneSeconds: number;
  roll: number; rollQueued: boolean; slam: boolean;
  buffer: 'none' | 'jump' | 'duck'; bufferTime: number; coyote: number;
  /** `wobble` is how long the crab stays close: a second hit before it runs out is a catch. */
  crash: number; recover: number; wobble: number; bounce: number;
  /** What the runner was inside when `recover` ran out. The blink goes on until they are clear of it, and nothing joins the list. */
  through: readonly number[];
  /** The last thing hit head-on, or -1: the view keeps the runner in sight while they pass through it. */
  struck: number;
  magnet: number; kite: number; sandals: number; shield: boolean;
  sections: Section[]; nextSection: number; sectionStart: number; lastTemplate: number;
  collected: number[]; taken: number[];
  gates: Gate[];
  shells: number; score: number; markers: number; answers: number; bumps: number; stumbles: number; caught: number;
  learned: number; command: number; event: number; cue: Cue; lastPower: PowerKind | 'none';
};

export const isLearning = (s: Pick<RunState, 'level'>) => s.level !== 'endless' && s.level.world === 'learn';
const rankOf = (s: Pick<RunState, 'level'>) => s.level === 'endless' ? 5 : s.level.rank;
export const runTarget = (s: Pick<RunState, 'level'>) => s.level === 'endless' ? Infinity : s.level.target;
/** Course length for a level: one trail marker every MARKER_METRES. */
export const courseMetres = (s: Pick<RunState, 'level'>) => runTarget(s) * MARKER_METRES;

/** Base speed for a level; the course then ramps up toward LEVEL_RAMP × base. */
export function baseSpeed(level: ScrollLevel | 'endless') {
  if (level === 'endless') return ENDLESS_START;
  if (level.world === 'learn') return LEARN_SPEED;
  return 13 + level.rank * 2 + (level.index - 1) * .2;
}
/** Speed with no hit slowing the runner. The course, the trams and the jumps are timed by this one. */
export function cruiseSpeed(s: Pick<RunState, 'level' | 'distance' | 'helper'>) {
  const base = baseSpeed(s.level);
  let v = s.level === 'endless'
    ? base + (ENDLESS_MAX - base) * Math.min(1, s.distance / ENDLESS_RAMP_METRES)
    : s.level.world === 'learn' ? base : base * (1 + (LEVEL_RAMP - 1) * Math.min(1, s.distance / courseMetres(s)));
  if (s.helper) v *= HELPER_SPEED;
  return v;
}
export function runSpeed(s: Pick<RunState, 'level' | 'distance' | 'helper' | 'crash' | 'slow'>) {
  return cruiseSpeed(s) * (s.crash > 0 ? CRASH_PACE : 1 - s.slow);
}

function addSection(s: RunState) {
  let seed = s.seed, n: number;
  const learn = isLearning(s);
  if (learn) {
    // Learning runs have no hazards: one arch every 70 m, shells between them.
    [seed] = nextRandom(seed);
    const at = s.sectionStart + 34, fact = mathGate(seed, s.level === 'endless' ? 8 : s.level.index);
    s.seed = fact.seed;
    s.gates = [...s.gates, { id: s.nextSection, at, fact: fact.fact, done: false }];
    s.sections = [...s.sections, { id: s.nextSection, template: 'learn', start: s.sectionStart, length: 70, obstacles: [], shells: [0, 1, 2].map(i => ({ id: s.nextSection * 64 + i, lane: 1, at: s.sectionStart + 8 + i * 3, y: .5, sky: false })), pickups: [] }];
    s.sectionStart += 70; s.nextSection++;
    return;
  }
  [seed, n] = nextRandom(seed);
  const rank = rankOf(s), pool = eligibleTemplates(rank);
  let pick: number;
  // The first sections teach one move each, in order; afterwards pick freely without repeats.
  const intro = ['shell-path', 'first-hurdle', 'first-roll', 'side-step'];
  if (s.nextSection < intro.length && rank <= 1) pick = templateIndex(intro[s.nextSection]);
  else {
    pick = pool[Math.floor(n * pool.length)];
    if (pick === s.lastTemplate && pool.length > 1) pick = pool[(pool.indexOf(pick) + 1) % pool.length];
  }
  [seed, n] = nextRandom(seed);
  const mirror = n < .5;
  [seed, n] = nextRandom(seed);
  const section = placeSection(s, buildSection(pick, mirror, s.sectionStart, s.nextSection, Math.floor(n * 4)));
  s.seed = seed;
  s.sections = [...s.sections, section];
  // Open stretches between sections: about 1.5 s early in the game, tightening to 0.6 s at the top tier.
  // Spacing and timing use cruising speed: a crash's brief slowdown must not stretch the course.
  s.sectionStart += section.length + 6 + cruiseSpeed(s) * (1.5 - rank * .18);
  s.nextSection++; s.lastTemplate = pick;
}

/**
 * Authored trolley positions are where they stand when Kai enters the section. Moving ones are
 * shifted back by how far they will drive before he gets there, so every timing stays as authored.
 */
export function placeSection(s: Pick<RunState, 'traffic' | 'distance' | 'level' | 'helper'>, section: Section): Section {
  if (!section.obstacles.some(o => o.speed > 0)) return section;
  const enter = s.traffic + Math.max(0, section.start - s.distance) / cruiseSpeed(s);
  return { ...section, obstacles: section.obstacles.map(o => o.speed > 0 ? { ...o, at: o.at + o.speed * enter } : o) };
}

function fillCourse(s: RunState) {
  const end = s.level === 'endless' || isLearning(s) ? Infinity : courseMetres(s) + 30;
  while (s.sectionStart < s.distance + VIEW_AHEAD && s.sectionStart < end) addSection(s);
  if (s.sections.length && s.sections[0].start + s.sections[0].length + 120 < s.distance - KEEP_BEHIND) {
    const keep = s.sections.filter(sec => sec.start + sec.length + 120 >= s.distance - KEEP_BEHIND);
    const live = new Set(keep.map(sec => sec.id));
    s.sections = keep;
    s.collected = s.collected.filter(id => live.has(Math.floor(id / 64)));
    s.taken = s.taken.filter(id => live.has(Math.floor(id / 64)));
    s.gates = s.gates.filter(g => g.at > s.distance - KEEP_BEHIND - 80);
  }
}

/** Passing through nothing. Shared, so an ordinary step allocates no list. */
const CLEAR: readonly number[] = [];

export function createRun(level: RunState['level'], seed: number, helper = false): RunState {
  const s: RunState = {
    version: 3, level, seed: seed >>> 0, helper, helped: helper, lives: createLives(helper), status: 'playing',
    time: 0, distance: 0, speed: 0, traffic: 0, slow: 0, lane: 1, laneFrom: 1, laneTime: 0, x: 0,
    y: 0, vy: 0, gravity: jumpGravity(jumpSeconds(ENDLESS_START), JUMP_APEX), grounded: true, support: 0, superJump: false, laneSeconds: LANE_SECONDS, roll: 0, rollQueued: false, slam: false,
    buffer: 'none', bufferTime: 0, coyote: 0, crash: 0, recover: 0, wobble: 0, bounce: 0, through: CLEAR, struck: -1,
    magnet: 0, kite: 0, sandals: 0, shield: false,
    sections: [], nextSection: 0, sectionStart: 24, lastTemplate: -1, collected: [], taken: [], gates: [],
    shells: 0, score: 0, markers: 0, answers: 0, bumps: 0, stumbles: 0, caught: 0, learned: 0, command: 0, event: 0, cue: 'ready', lastPower: 'none',
  };
  s.speed = runSpeed(s);
  fillCourse(s);
  return s;
}

/** Moving trolleys come toward Kai; their near end when the trams' clock reads `traffic`. */
export const obstacleAt = (o: Obstacle, traffic: number) => o.at - o.speed * traffic;
const laneOfX = (x: number) => x / LANE_WIDTH + 1;

/** Highest walkable surface under Kai's footprint at (x, distance). */
export function supportAt(s: RunState, x: number, distance: number, y: number) {
  let best = 0;
  for (const sec of s.sections) {
    if (sec.start > distance + 2 || sec.start + sec.length + 60 < distance) continue;
    for (const o of sec.obstacles) {
      if (!walkable(o.kind)) continue;
      const near = obstacleAt(o, s.traffic);
      if (distance + RUNNER_HALF_DEPTH < near || distance - RUNNER_HALF_DEPTH > near + o.length) continue;
      if (Math.abs(x - laneX(o.lane)) > LANE_WIDTH / 2 - .05) continue;
      const top = obstacleSpan(o, Math.min(o.length, Math.max(0, distance - near)))[1];
      // Only surfaces at or just below Kai's feet hold him; higher ones are walls.
      if (top <= y + STEP_UP && top > best) best = top;
    }
  }
  return best;
}

function collides(s: RunState, o: Obstacle, x: number, distance: number, y: number, height: number) {
  const near = obstacleAt(o, s.traffic);
  if (distance + RUNNER_HALF_DEPTH <= near || distance - RUNNER_HALF_DEPTH >= near + o.length) return false;
  if (Math.abs(x - laneX(o.lane)) >= LANE_WIDTH / 2 - .2 + RUNNER_HALF_WIDTH) return false;
  const into = Math.min(o.length, Math.max(0, distance + RUNNER_HALF_DEPTH - near));
  const [bottom, top] = obstacleSpan(o, into);
  // Standing on (or rising with) a walkable surface is not a hit.
  if (walkable(o.kind) && y >= top - STEP_UP) return false;
  return y < top - (s.slow > 0 && !s.grounded ? SLOWED_GRAZE : .02) && y + height > bottom + .02;
}

function cue(s: RunState, c: Cue) { s.cue = c; s.event++; }

function startLane(s: RunState, lane: number) {
  // 0.14 s at the start of a run, 0.12 s at top speed.
  const fast = Math.max(0, Math.min(1, (s.speed - ENDLESS_START) / (ENDLESS_MAX - ENDLESS_START)));
  s.laneSeconds = LANE_SECONDS + (LANE_SECONDS_FAST - LANE_SECONDS) * fast;
  s.laneFrom = laneOfX(s.x); s.lane = lane; s.laneTime = s.laneSeconds;
}

export function runTransition(before: RunState, input: RunInput): RunState {
  if (before.status !== 'playing' || !record(input)) return before;
  const s = { ...before };
  if (input.type === 'helper') {
    if (typeof input.value !== 'boolean') return before;
    s.helper = input.value; s.helped = s.helped || input.value;
    s.lives = configureLives(s.lives, input.value);
    if (s.lives.hearts === 0 && !isLearning(s)) s.status = 'stumbled';
    return s;
  }
  if (input.type === 'finish') { if (s.level === 'endless') s.status = 'rest'; return s; }
  if (s.crash > 0) return before;
  if (input.type === 'left' || input.type === 'right' || input.type === 'lane') {
    const lane = input.type === 'lane' ? input.lane : s.lane + (input.type === 'left' ? -1 : 1);
    if (!Number.isInteger(lane)) return before;
    if (lane < 0 || lane > 2) { s.bounce = input.type === 'left' ? -1 : 1; cue(s, 'edge'); return s; }
    if (lane === s.lane) return before;
    startLane(s, lane); s.learned |= 4; cue(s, 'step');
    return s;
  }
  if (input.type === 'jump') {
    if (s.kite > 0) return before;
    if (s.grounded || s.coyote > 0) {
      s.superJump = s.sandals > 0;
      const seconds = jumpSeconds(cruiseSpeed(s), s.superJump);
      s.gravity = jumpGravity(seconds, s.superJump ? SUPER_APEX : JUMP_APEX); s.vy = s.gravity * seconds / 2;
      s.grounded = false; s.coyote = 0; s.roll = 0; s.rollQueued = false; s.slam = false; s.buffer = 'none';
      s.learned |= 1; cue(s, s.superJump ? 'super' : 'jump');
    } else { s.buffer = 'jump'; s.bufferTime = INPUT_BUFFER; }
    return s;
  }
  if (input.type === 'duck') {
    if (s.kite > 0) return before;
    s.learned |= 2;
    if (!s.grounded) { s.vy = Math.min(s.vy, SLAM_VELOCITY); s.slam = true; s.rollQueued = true; cue(s, 'slam'); }
    else { s.roll = ROLL_SECONDS; cue(s, 'roll'); }
    return s;
  }
  return before;
}

function loseHeart(s: RunState) {
  // W1-1 teaches jump, roll and lane changes before a heart can be lost; practice bumps still count as helped.
  const teaching = s.level !== 'endless' && s.level.id === 'w1-1' && s.learned !== 7;
  s.lives = teaching ? { ...s.lives, hit: s.lives.hit + 1, invulnerable: Math.max(s.lives.invulnerable, .5) } : hitLives(s.lives);
  if (teaching) s.helped = true;
  s.bumps++;
  if (!s.lives.hearts) s.status = 'stumbled';
}

/**
 * Every hit lands here. On its own a side bump only slows the runner and brings the crab in, and a
 * head-on crash costs a heart as well. A second hit of either kind while the crab is close is a catch.
 */
function takeHit(s: RunState, o: Obstacle, headOn: boolean) {
  const caught = s.wobble > 0;
  if (!headOn && !caught) { s.wobble = WOBBLE_SECONDS; s.stumbles++; s.slow = Math.max(s.slow, 1 - BUMP_PACE); cue(s, 'stumble'); return; }
  if (headOn) s.struck = o.id;
  // The Turtle Shield takes a costly hit first, and sends the crab away.
  if (s.shield) { s.shield = false; s.recover = 1.4; s.wobble = 0; cue(s, 'shield'); return; }
  loseHeart(s);
  s.crash = CRASH_SECONDS; s.recover = CRASH_SECONDS + RECOVER_SECONDS; s.slow = 1 - CRASH_PACE;
  s.roll = 0; s.rollQueued = false; s.buffer = 'none';
  if (caught) catchRunner(s);
  else { s.wobble = WOBBLE_SECONDS; cue(s, 'crash'); }
}

/** What a catch means: the crab grabs the runner, lets go and drops back. The heart is already counted, so only the last one ends the run. */
function catchRunner(s: RunState) { s.caught++; s.wobble = 0; cue(s, 'caught'); }

/** Passing through things after a hit: the runner flickers, and nothing they touch counts. */
export const isBlinking = (s: Pick<RunState, 'recover' | 'lives' | 'through'>) => s.recover > 0 || s.lives.invulnerable > 0 || s.through.length > 0;

const bodyHeight = (s: RunState) => s.roll > 0 ? ROLL_HEIGHT : RUNNER_HEIGHT;
const nearby = (s: RunState, sec: Section) => sec.start <= s.distance + 70 && sec.start + sec.length + 80 >= s.distance;
/** Ids of everything the runner is inside right now. */
function insideNow(s: RunState): readonly number[] {
  const ids: number[] = [];
  for (const sec of s.sections) if (nearby(s, sec)) for (const o of sec.obstacles) if (collides(s, o, s.x, s.distance, s.y, bodyHeight(s))) ids.push(o.id);
  return ids.length ? ids : CLEAR;
}
/** Of two things touched in one step, the one that answers for the hit, whatever order they are listed in: the one reaching further ahead. */
function further(s: RunState, a: Obstacle | null, b: Obstacle) {
  if (!a) return b;
  const by = obstacleAt(b, s.traffic) + b.length - obstacleAt(a, s.traffic) - a.length;
  return by > 0 || by === 0 && b.id < a.id ? b : a;
}

/**
 * What the runner touches this step counts as one hit at most, and as none while they blink. Everything in reach is
 * looked at before anything is decided, so the order of obstacles and sections never matters.
 */
function touch(s: RunState, fromX: number) {
  const height = bodyHeight(s);
  let side: Obstacle | null = null, front: Obstacle | null = null;
  for (const sec of s.sections) {
    if (!nearby(s, sec)) continue;
    for (const o of sec.obstacles) {
      if (s.through.includes(o.id) || !collides(s, o, s.x, s.distance, s.y, height)) continue;
      // A side touch came only from moving sideways.
      if (s.laneTime > 0 && !collides(s, o, fromX, s.distance, s.y, height)) side = further(s, side, o);
      else front = further(s, front, o);
    }
  }
  const blinking = s.through.length > 0;
  // Head-on wins: the runner is still in front of that one after bouncing off the other.
  if (side && (blinking || !front)) {
    s.x = fromX; s.lane = Math.round(laneOfX(fromX)); s.laneFrom = laneOfX(fromX); s.laneTime = s.laneSeconds * .8;
    s.bounce = Math.sign(side.lane - s.lane) || 1;
    if (!blinking) takeHit(s, side, false);
  } else if (front && !blinking) takeHit(s, front, true);
  if (!blinking) return;
  // Still blinking only for what is left of the list. Anything new they are in by then counts from the next step.
  const inside = insideNow(s), left = s.through.filter(id => inside.includes(id));
  s.through = left.length ? left : CLEAR;
}

const STEP = 1 / 120;

function substep(s: RunState, dt: number) {
  s.time += dt;
  s.bufferTime = Math.max(0, s.bufferTime - dt); if (!s.bufferTime) s.buffer = 'none';
  s.coyote = Math.max(0, s.coyote - dt);
  // Speed eases back only once the stop itself is over.
  if (s.crash <= 0) s.slow = Math.max(0, s.slow - PACE_RECOVERY * dt);
  // The blink's own time runs out in this step: it goes on only for what the runner is already inside.
  if ((s.recover > 0 || s.lives.invulnerable > 0) && s.recover <= dt && s.lives.invulnerable <= dt) s.through = insideNow(s);
  s.crash = Math.max(0, s.crash - dt); s.recover = Math.max(0, s.recover - dt); s.wobble = Math.max(0, s.wobble - dt);
  s.bounce = s.bounce > 0 ? Math.max(0, s.bounce - dt * 6) : Math.min(0, s.bounce + dt * 6);
  s.magnet = Math.max(0, s.magnet - dt); s.sandals = Math.max(0, s.sandals - dt);
  const kiteEnding = s.kite > 0 && s.kite <= dt;
  s.kite = Math.max(0, s.kite - dt);
  if (kiteEnding) { s.recover = Math.max(s.recover, 1.2); s.vy = 0; s.grounded = false; s.gravity = jumpGravity(jumpSeconds(cruiseSpeed(s)), JUMP_APEX); }
  s.lives = stepLives(s.lives, dt);
  s.speed = runSpeed(s);
  const pace = s.speed / cruiseSpeed(s);
  s.traffic += dt * pace;
  const learn = isLearning(s);

  // Lateral: ease-out toward the target lane.
  const fromX = s.x;
  if (s.laneTime > 0) {
    s.laneTime = Math.max(0, s.laneTime - dt);
    const t = 1 - s.laneTime / s.laneSeconds, e = 1 - (1 - t) ** 3;
    s.x = laneX(s.laneFrom) + (laneX(s.lane) - laneX(s.laneFrom)) * e;
  } else s.x = laneX(s.lane);

  // Forward.
  const fromDistance = s.distance;
  s.distance += s.speed * dt;
  s.score = Math.min(99999999, Math.floor(s.distance) + s.shells * 10);

  // Vertical.
  // Jumps and falls keep the trams' clock, so height follows the ground covered: a hit never moves where a jump lands.
  // Slams and the stop after a crash stay on real time.
  const fall = s.slam || s.crash > 0 ? dt : dt * pace;
  if (s.kite > 0) {
    s.y += (KITE_HEIGHT - s.y) * Math.min(1, dt * 4); s.vy = 0; s.grounded = false;
  } else {
    const support = supportAt(s, s.x, s.distance, s.y);
    if (s.grounded) {
      if (support >= s.y - .05) { s.y = support; s.coyote = COYOTE_SECONDS; }
      else { s.grounded = false; s.vy = 0; s.gravity = jumpGravity(jumpSeconds(cruiseSpeed(s)), JUMP_APEX); }
    }
    if (!s.grounded) {
      s.vy -= s.gravity * fall;
      s.y += s.vy * fall;
      const floor = supportAt(s, s.x, s.distance, Math.max(s.y, s.y - s.vy * fall));
      if (s.y <= floor && s.vy <= 0) {
        s.y = floor; s.vy = 0; s.grounded = true; s.superJump = false;
        if (s.rollQueued) { s.roll = ROLL_SECONDS; s.rollQueued = false; }
        s.slam = false; cue(s, 'land');
        if (s.buffer === 'jump') { s.buffer = 'none'; Object.assign(s, runTransition(s, { type: 'jump' })); }
      }
    }
    s.support = support;
  }
  if (s.grounded && !s.slam) s.roll = Math.max(0, s.roll - dt);

  // Collisions. Kite and the blink's own time pass through everything; learning runs have no hazards.
  if (s.kite > 0) s.through = CLEAR;
  else if (!learn && s.recover <= 0 && !s.lives.invulnerable) { touch(s, fromX); if (s.status !== 'playing') return; }

  // Shells, powers, gates, markers.
  const reach = s.magnet > 0 ? MAGNET_REACH : 0;
  for (const sec of s.sections) {
    if (sec.start > s.distance + Math.max(4, reach) || sec.start + sec.length < s.distance - 2) continue;
    for (const sh of sec.shells) {
      const ahead = sh.at - s.distance;
      if (ahead < -1.2 || ahead > Math.max(1, reach)) continue;
      if (s.collected.includes(sh.id)) continue;
      const magnetised = s.magnet > 0 && ahead < 1.2;
      const near = Math.abs(sh.lane - laneOfX(s.x)) < .5 && Math.abs(ahead) < .9 && Math.abs(sh.y - (s.y + .7)) < (s.sandals > 0 ? 1.8 : 1.15);
      const sky = sh.sky && s.kite > 0 && Math.abs(sh.lane - laneOfX(s.x)) < .55 && Math.abs(ahead) < .9;
      if (magnetised || near || sky) {
        s.collected = [...s.collected, sh.id]; s.shells++; s.score += 10; cue(s, 'shell');
      }
    }
    for (const p of sec.pickups) {
      if (s.taken.includes(p.id) || Math.abs(p.at - s.distance) > .9 || Math.abs(p.lane - laneOfX(s.x)) > .5 || s.y > 2.5) continue;
      s.taken = [...s.taken, p.id]; s.lastPower = p.power;
      if (p.power === 'shield') s.shield = true;
      else s[p.power] = POWER_SECONDS[p.power];
      if (p.power === 'kite') {
        // A slam or queued roll from before the pickup must not fire when the glide ends.
        s.roll = 0; s.grounded = false; s.slam = false; s.rollQueued = false;
        // The glide outlasts the crab, so it gives up at once.
        s.wobble = 0;
        s.sections = [...s.sections, skySection(s.distance + 8, cruiseSpeed(s) * POWER_SECONDS.kite - 14, 900000 + s.nextSection, KITE_HEIGHT)];
      }
      cue(s, 'power');
    }
  }
  if (learn) {
    for (const g of s.gates) {
      if (g.done || g.at > s.distance) continue;
      const lane = Math.round(laneOfX(s.x));
      if (g.fact.choices[lane] === g.fact.answer) {
        s.gates = s.gates.map(x => x.id === g.id ? { ...x, done: true } : x);
        s.answers++; s.shells += 3; s.score += 30; cue(s, 'answer');
      } else {
        // A wrong lane is fine: the same question comes back on the next arch, so arches never
        // pass or overlap each other. With no arch ahead yet, it moves on by one arch spacing.
        const next = s.gates.filter(x => !x.done && x.id !== g.id && x.at > g.at).sort((a, b) => a.at - b.at)[0];
        s.gates = s.gates.map(x => x.id === g.id ? (next ? { ...x, done: true } : { ...x, at: x.at + 70 }) : next && x.id === next.id ? { ...x, fact: g.fact } : x);
        s.helped = true; s.bumps++; cue(s, 'try');
      }
    }
  }
  const markers = Math.floor(s.distance / MARKER_METRES);
  if (!learn && markers > s.markers) { s.markers = markers; cue(s, 'marker'); }
  if (s.level !== 'endless') {
    if (learn ? s.answers >= s.level.target : s.markers >= s.level.target) s.status = 'cleared';
  }
  if (Math.floor(fromDistance / 40) !== Math.floor(s.distance / 40)) fillCourse(s);
}

export function runStep(before: RunState, _input: RunInput, dt: number): RunState {
  if (before.status !== 'playing' || !finite(dt, .000001, .1)) return before;
  const s: RunState = { ...before };
  let left = dt;
  while (left > 1e-9 && s.status === 'playing') {
    const h = Math.min(STEP, left);
    substep(s, h);
    left -= h;
  }
  return s;
}

/** Run inputs through the transition, then one step: what the board does each frame. */
export function runFrame(s: RunState, inputs: readonly RunInput[], dt: number) {
  for (const i of inputs) s = runTransition(s, i);
  return runStep(s, { type: 'idle' }, dt);
}

export function shellGoal(level: ScrollLevel) { return Math.ceil(level.target * SHELLS_PER_MARKER); }

export function runResult(s: RunState): ArcadeResult | null {
  if (s.status === 'playing') return null;
  const cleared = s.status === 'cleared', learn = isLearning(s);
  const stars = !cleared ? 0 : s.level !== 'endless' && s.bumps === 0 && (learn || s.shells >= shellGoal(s.level)) ? 3 : s.bumps <= 1 ? 2 : 1;
  return {
    cleared, outcome: cleared ? 'cleared' : s.status === 'rest' ? 'stopped' : 'game-over', stars, score: s.score,
    detail: learn ? `${s.answers} answers · ${s.shells} shells` : `${Math.floor(s.distance)} m · ${s.markers} trail markers · ${s.shells} shells · ${s.bumps} hits`,
    facts: { shells: s.shells },
  };
}

/** Structural check for a state handed in from outside (tests, measurement replays). */
const CUES: readonly Cue[] = ['ready', 'step', 'edge', 'jump', 'super', 'land', 'roll', 'slam', 'shell', 'power', 'stumble', 'crash', 'caught', 'shield', 'marker', 'answer', 'try'];
const KINDS = ['hurdle', 'bar', 'stack', 'trolley', 'ramp'], POWER_KINDS = ['magnet', 'kite', 'sandals', 'shield'];
const validObstacle = (o: unknown) => record(o) && uint(o.id) && KINDS.includes(o.kind as string) && uint(o.lane, 2) && finite(o.at, -1e7, 1e8) && finite(o.length, .01, 1000) && finite(o.speed, 0, 100) && uint(o.cars, 8) && uint(o.look, 64);
const validShell = (o: unknown) => record(o) && uint(o.id) && uint(o.lane, 2) && finite(o.at, 0, 1e8) && finite(o.y, 0, 20) && typeof o.sky === 'boolean';
const validPickup = (o: unknown) => record(o) && uint(o.id) && uint(o.lane, 2) && finite(o.at, 0, 1e8) && POWER_KINDS.includes(o.power as string);
const validSection = (o: unknown) => record(o) && uint(o.id) && typeof o.template === 'string' && finite(o.start, 0, 1e8) && finite(o.length, 1, 1000)
  && Array.isArray(o.obstacles) && o.obstacles.every(validObstacle) && Array.isArray(o.shells) && o.shells.every(validShell) && Array.isArray(o.pickups) && o.pickups.every(validPickup);
const validGate = (o: unknown) => record(o) && uint(o.id) && finite(o.at, 0, 1e8) && typeof o.done === 'boolean' && validFact(o.fact);
/** Every field the engine divides by, indexes with or iterates, checked before a state is trusted. */
export function validRun(v: unknown): v is RunState {
  if (!record(v) || v.version !== 3 || !canonicalLevel(v.level, runLevels) || !uint(v.seed, 0xffffffff) || typeof v.helper !== 'boolean' || typeof v.helped !== 'boolean' || !validLives(v.lives)) return false;
  if (!['playing', 'cleared', 'stumbled', 'rest'].includes(v.status as string) || !uint(v.lane, 2) || !finite(v.laneFrom, 0, 2) || !finite(v.x, -LANE_WIDTH, LANE_WIDTH) || !finite(v.distance, 0, 1e7) || !finite(v.time, 0, 1e7) || !finite(v.traffic, 0, 1e7) || !finite(v.slow, 0, 1) || !finite(v.y, 0, 20)) return false;
  if (!finite(v.laneSeconds, .01, 1) || !finite(v.laneTime, 0, 1) || !finite(v.vy, -100, 100) || !finite(v.gravity, 0, 1000) || !finite(v.support, 0, 20) || !finite(v.speed, 0, 100) || !finite(v.sectionStart, 0, 1e8)) return false;
  if (![v.roll, v.bufferTime, v.coyote, v.crash, v.recover, v.wobble, v.magnet, v.kite, v.sandals].every(n => finite(n, 0, 60)) || !finite(v.bounce, -1, 1)) return false;
  if (!Array.isArray(v.through) || !v.through.every(n => uint(n)) || !(v.struck === -1 || uint(v.struck))) return false;
  if (![v.grounded, v.superJump, v.rollQueued, v.slam, v.shield].every(b => typeof b === 'boolean') || !['none', 'jump', 'duck'].includes(v.buffer as string) || !CUES.includes(v.cue as Cue) || !['none', ...POWER_KINDS].includes(v.lastPower as string)) return false;
  if (!Array.isArray(v.sections) || !v.sections.every(validSection) || !Array.isArray(v.gates) || !v.gates.every(validGate)) return false;
  if (!Array.isArray(v.collected) || !v.collected.every(n => uint(n)) || !Array.isArray(v.taken) || !v.taken.every(n => uint(n))) return false;
  // lastTemplate starts at -1 and learning runs never pick a template.
  if (![v.shells, v.score, v.markers, v.answers, v.bumps, v.stumbles, v.caught, v.learned, v.event, v.command, v.nextSection].every(n => uint(n)) || !(v.lastTemplate === -1 || uint(v.lastTemplate))) return false;
  // Learning runs never lose hearts, so they never stumble; otherwise stumbling and an empty heart row go together.
  return isLearning(v as RunState) ? v.status !== 'stumbled' : (v.status === 'stumbled') === ((v.lives as Lives).hearts === 0);
}

export const runEngine: ArcadeEngine<RunState, RunInput, ScrollLevel> = { create: createRun, reduce: runTransition, step: runStep, result: runResult, validate: validRun };
export const KITE_SECONDS = POWER_SECONDS.kite;
