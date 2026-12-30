/**
 * Proving World 1 (spec-tall-order: Fairness, "Orders, points and stars"). The planning bot (bot.ts) plays the real
 * engine with one finger on every seed a level serves, Helper off and on, with a steady hand and a shaky one, and with
 * Helper switched at the start, middle and end. Each level's two star targets are set from the lowest of the bot's best
 * scores across its seeds. The miss proofs drive the same engine with the outcome-forcing driver of the plan's tests
 * (tests/helpers/order-driver.ts) and live in tests/order-proofs.test.ts, which also writes proved.ts.
 */
import { createBot, FRAME_SECONDS, REACTION_TICKS, reach, SHAKE, sightOf, type Shake, type Sight } from './bot';
import { createOrder, orderResult, orderStep, validateOrder, type OrderState } from './engine';
import type { OrderLevel } from './levels';
import { seeded } from './plan';
import { pieceOffsets } from './tower';
import { FRUIT_SIZE, HELPER_TRAY_WIDTH, TICKS_PER_SECOND, TRAY_WIDTH } from './tuning';

/** Seeds each World 1 level serves. */
export const SERVED_SEEDS = 8;
/** The 2nd star asks about half of the lowest best score, the 3rd about seven tenths, in tenths. */
export const SECOND_TENTHS = 5;
export const THIRD_TENTHS = 7;

/**
 * A level's targets from the bot's best score on each of its seeds: the shares of the lowest, rounded down, so a target
 * is never more than its share of any seed's best. Worked in whole numbers (7 × 90 ÷ 10 is exactly 63, where 0.7 × 90
 * is a hair under it).
 */
export function starTargets(bests: readonly number[]): readonly [number, number] {
  const lowest = Math.min(...bests);
  return [Math.floor((SECOND_TENTHS * lowest) / 10), Math.floor((THIRD_TENTHS * lowest) / 10)];
}

/** The `i`th seed a level may serve, before proving: a fixed number for each level and place. */
export const candidateSeed = (level: number, i: number) => Math.floor(seeded(0x7a11 + level, i, 41) * 0x100000000) >>> 0;

/** Shaky pattern `p` of a seed: each stop 0.03 H to the left or the right, as the pattern says. */
export const shakePattern = (seed: number, p: number): Shake => stop => (seeded(seed, stop, 100 + p) < 0.5 ? -SHAKE : SHAKE);

/** Helper switched at these moments of a round, in seconds: the start, the middle and near the end of the drop window. */
export const SWITCH_SECONDS = { start: 0, middle: 45, end: 85 } as const;
export type SwitchAt = keyof typeof SWITCH_SECONDS;

export type BotOptions = {
  helper?: boolean;
  shake?: Shake;
  /** Helper switched to the other side at this moment. */
  switchAt?: SwitchAt;
  /** What the bot is shown on each frame (test seam): by default the sight 0.35 s old. */
  look?: (sights: readonly Sight[], s: OrderState) => Sight;
  /** Record every finger place, frame by frame. */
  record?: boolean;
};

export type BotRun = {
  score: number;
  stars: number;
  helped: boolean;
  caught: number;
  missed: number;
  /** Fruit caught whose kind the card on screen didn't ask for when they landed. */
  offCard: number;
  /** Fruit dropped as unneeded that the tower caught, so they bounced off (World 2 on). */
  unneeded: number;
  /** The farthest anything that matters to play reached from the middle: tray, tower and falling fruit. */
  edge: number;
  /** The fastest the tray moved between two frames, in H/s. */
  speed: number;
  seconds: number;
  fingers?: number[];
  sights?: Sight[];
};

/** The sight 0.35 s old: the newest one at least REACTION_TICKS before now. */
export const lateSight = (sights: readonly Sight[], s: OrderState): Sight => {
  for (let i = sights.length - 1; i >= 0; i--) if (sights[i].tick <= s.tick - REACTION_TICKS) return sights[i];
  return sights[0];
};

/** The bot plays one round of a level and seed on the real engine. */
export function runBot(level: OrderLevel, seed: number, opts: BotOptions = {}): BotRun {
  const look = opts.look ?? lateSight, bot = createBot(opts.shake);
  let s = createOrder(level, seed, opts.helper ?? false);
  // The finger goes down where the tray stands, so the tray takes it at once and never glides.
  let finger = s.tray.x;
  s = orderStep(s, { type: 'down', id: 1, x: finger }, 0);
  const sights: Sight[] = [], fingers: number[] = [];
  let edge = 0, speed = 0, offCard = 0, switched = opts.switchAt === undefined;
  const switchTick = opts.switchAt === undefined ? 0 : Math.round(SWITCH_SECONDS[opts.switchAt] * TICKS_PER_SECOND);
  for (let frame = 0; s.phase === 'play'; frame++) {
    if (frame > 200 * 60) throw new Error(`${level.id} seed ${seed}: the round never ended`);
    if (!switched && s.tick >= switchTick) { s = orderStep(s, { type: 'helper', on: !s.helper }, 0); switched = true; }
    sights.push(sightOf(s));
    const aim = bot.aim(look(sights, s), finger);
    finger = reach(finger, aim);
    if (opts.record) fingers.push(finger);
    const tray = s.tray.x, card = s.card, height = s.height;
    s = orderStep(s, { type: 'move', id: 1, x: finger }, 0);
    s = orderStep(s, { type: 'tick' }, FRAME_SECONDS);
    // A catch this frame of a kind the card didn't ask for (World 1 drops none: one kind at a time).
    for (let i = Math.max(0, s.tower.length - (s.height - height)); i < s.tower.length; i++) if (s.tower[i] !== card.kind && !card.more.some(p => p.kind === s.tower[i])) offCard++;
    speed = Math.max(speed, Math.abs(s.tray.x - tray) / FRAME_SECONDS);
    const half = (s.helper ? HELPER_TRAY_WIDTH : TRAY_WIDTH) / 2, fruit = FRUIT_SIZE / 2;
    edge = Math.max(edge, Math.abs(s.tray.x) + half, ...s.fruit.map(f => Math.abs(f.x) + fruit), ...pieceOffsets(s.bend, s.tick, s.tray.x).map(x => Math.abs(s.tray.x + x) + fruit));
  }
  if (!validateOrder(s)) throw new Error(`${level.id} seed ${seed}: the bot's round reached a state validate refuses`);
  const result = orderResult(s)!;
  return {
    score: s.score, stars: result.stars, helped: result.helped, caught: s.height, missed: s.missed, offCard, unneeded: s.bounced, edge, speed, seconds: s.tick / TICKS_PER_SECOND,
    ...(opts.record ? { fingers, sights } : {}),
  };
}

/** Every bot run that proves one seed of a level, and what each scored. */
export type SeedProof = {
  seed: number;
  /** The bot's score with a steady hand, Helper off and on. */
  off: number;
  on: number;
  /** With a shaky hand, each of the ten patterns, Helper off and on. */
  shaky: number[];
  shakyOn: number[];
  /** Helper switched on (from off) and off (from on) at the start, the middle and the end. */
  switched: number[];
};

const SWITCHES: readonly SwitchAt[] = ['start', 'middle', 'end'];

/** Proves one seed: every bot run, with its scores. */
export function proveSeed(level: OrderLevel, seed: number, patterns: number): { proof: SeedProof; runs: { name: string; run: BotRun }[] } {
  const runs: { name: string; run: BotRun }[] = [];
  const go = (name: string, opts: BotOptions) => { const run = runBot(level, seed, opts); runs.push({ name, run }); return run.score; };
  const off = go('steady, Helper off', {}), on = go('steady, Helper on', { helper: true });
  const shaky = Array.from({ length: patterns }, (_, p) => go(`shaky ${p}, Helper off`, { shake: shakePattern(seed, p) }));
  const shakyOn = Array.from({ length: patterns }, (_, p) => go(`shaky ${p}, Helper on`, { helper: true, shake: shakePattern(seed, p) }));
  const switched = SWITCHES.flatMap(at => [go(`Helper on at the ${at}`, { switchAt: at }), go(`Helper off at the ${at}`, { helper: true, switchAt: at })]);
  return { proof: { seed, off, on, shaky, shakyOn, switched }, runs };
}

/** A seed's best: the lower of the bot's steady scores, Helper off and on, so no target asks more than either. */
export const seedBest = (p: Pick<SeedProof, 'off' | 'on'>) => Math.min(p.off, p.on);
