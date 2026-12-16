import { BAR_BOTTOM, BAR_TOP, BLOCK_TOP, CAR_LENGTH, HURDLE_TOP, JUMP_APEX, JUMP_METRES, RAMP_LENGTH, SHELL_SPACING, TROLLEY_TOP } from './tuning';

/**
 * Hurdle: bamboo fence, jump it. Bar: palm-frond awning, roll under it. Stack: crate stack,
 * change lanes. Trolley: island tram car, change lanes or run along its roof. Ramp: boarding
 * ramp that climbs onto the trolley behind it.
 */
export type ObstacleKind = 'hurdle' | 'bar' | 'stack' | 'trolley' | 'ramp';
export type PowerKind = 'magnet' | 'kite' | 'sandals' | 'shield';
export type Obstacle = { id: number; kind: ObstacleKind; lane: number; at: number; length: number; speed: number; cars: number; look: number };
export type Shell = { id: number; lane: number; at: number; y: number; sky: boolean };
export type Pickup = { id: number; lane: number; at: number; power: PowerKind };
export type Section = { id: number; template: string; start: number; length: number; obstacles: Obstacle[]; shells: Shell[]; pickups: Pickup[] };

export const ACTION = { hurdle: 'jump', bar: 'roll', stack: 'switch', trolley: 'switch', ramp: 'climb' } as const;

/** Solid vertical span of an obstacle at a given distance into it (ramps rise along their length). */
export function obstacleSpan(o: Pick<Obstacle, 'kind' | 'length'>, into: number): [number, number] {
  switch (o.kind) {
    case 'hurdle': return [0, HURDLE_TOP];
    case 'bar': return [BAR_BOTTOM, BAR_TOP];
    case 'stack': return [0, BLOCK_TOP];
    case 'trolley': return [0, TROLLEY_TOP];
    case 'ramp': return [0, TROLLEY_TOP * Math.max(0, Math.min(1, into / o.length))];
  }
}
/** Surfaces Kai can stand on. */
export const walkable = (kind: ObstacleKind) => kind === 'trolley' || kind === 'ramp';

type Item =
  | { k: 'h' | 'b' | 's'; lane: number; at: number }
  | { k: 't'; lane: number; at: number; cars: number; speed?: number; ramp?: boolean }
  | { k: 'line'; lane: number; at: number; n: number; y?: number }
  | { k: 'arc'; lane: number; at: number }
  | { k: 'p'; lane: number; at: number };
type Template = { id: string; tier: number; length: number; items: Item[] };

const h = (lane: number, at: number): Item => ({ k: 'h', lane, at });
const b = (lane: number, at: number): Item => ({ k: 'b', lane, at });
const s = (lane: number, at: number): Item => ({ k: 's', lane, at });
const t = (lane: number, at: number, cars: number, speed = 0): Item => ({ k: 't', lane, at, cars, speed });
const r = (lane: number, at: number, cars: number): Item => ({ k: 't', lane, at, cars, ramp: true });
const line = (lane: number, at: number, n: number, y = 0): Item => ({ k: 'line', lane, at, n, y });
const arc = (lane: number, at: number): Item => ({ k: 'arc', lane, at });
const power = (lane: number, at: number): Item => ({ k: 'p', lane, at });
const roof = TROLLEY_TOP;

/**
 * Hand-authored sections. Every one leaves a legal lane and action at every distance; the
 * course tests drive a planning bot through each one at the slowest and fastest tier speeds.
 * Lane numbers are mirrored at random, so each template also plays as its reflection.
 */
export const TEMPLATES: readonly Template[] = [
  { id: 'shell-path', tier: 0, length: 46, items: [line(1, 4, 10), h(0, 30), h(2, 30), arc(1, 30)] },
  { id: 'first-hurdle', tier: 0, length: 44, items: [line(1, 2, 5), h(1, 22), arc(1, 22), line(1, 30, 4)] },
  { id: 'first-roll', tier: 0, length: 44, items: [line(1, 2, 5), b(1, 22), line(1, 18, 4), line(0, 30, 4)] },
  { id: 'side-step', tier: 0, length: 48, items: [s(1, 22), line(1, 2, 5), line(0, 18, 8)] },
  { id: 'parked-tram', tier: 0, length: 50, items: [t(2, 6, 2), t(0, 20, 2), line(1, 4, 14)] },
  { id: 'hurdle-row', tier: 1, length: 50, items: [h(0, 18), h(1, 18), s(2, 18), arc(1, 18), b(0, 38), b(1, 38), b(2, 38), line(1, 36, 2, 0)] },
  { id: 'up-the-ramp', tier: 1, length: 64, items: [r(1, 8, 3), line(1, 2, 3), line(1, 10, 6, -1), line(1, 18, 10, roof), t(0, 16, 2), s(2, 40)] },
  { id: 'slalom', tier: 1, length: 58, items: [s(0, 12), s(2, 26), s(0, 40), line(1, 8, 6), line(2, 36, 5)] },
  { id: 'tram-lane', tier: 1, length: 60, items: [t(0, 6, 3), t(2, 6, 3), h(1, 16), arc(1, 16), b(1, 32), line(1, 36, 6)] },
  { id: 'oncoming', tier: 2, length: 70, items: [t(1, 40, 2, 7), t(0, 6, 3), line(2, 8, 12), h(2, 28), arc(2, 28)] },
  { id: 'roof-hop', tier: 2, length: 76, items: [r(0, 6, 2), t(1, 22, 3), t(2, 44, 2), line(0, 16, 5, roof), line(1, 28, 10, roof), line(2, 48, 6, roof), s(1, 64)] },
  { id: 'corridor', tier: 2, length: 66, items: [t(0, 4, 4), t(2, 4, 4), h(1, 14), b(1, 26), h(1, 38), arc(1, 14), arc(1, 38)] },
  { id: 'busy-harbor', tier: 2, length: 62, items: [h(0, 12), b(1, 12), s(2, 12), s(0, 34), h(1, 34), b(2, 34), line(1, 2, 4), power(2, 50)] },
  { id: 'two-trams', tier: 3, length: 84, items: [t(0, 52, 2, 9), t(2, 60, 2, 9), b(1, 22), h(1, 40), line(1, 4, 6), arc(1, 40)] },
  { id: 'ramp-escape', tier: 3, length: 80, items: [r(1, 8, 4), t(2, 52, 2, 8), h(0, 32), b(0, 54), arc(0, 32), line(1, 24, 14, roof), line(1, 66, 6)] },
  { id: 'zigzag', tier: 3, length: 64, items: [s(0, 8), s(1, 20), h(2, 20), s(2, 32), b(1, 32), s(0, 44), s(1, 56), line(2, 6, 4)] },
  { id: 'roof-run', tier: 4, length: 104, items: [r(1, 4, 5), t(0, 30, 3), t(2, 30, 3), h(0, 78), s(1, 78), b(2, 78), line(1, 14, 18, roof)] },
  { id: 'rush-hour', tier: 4, length: 88, items: [t(1, 64, 3, 10), s(0, 14), h(2, 14), b(0, 34), s(2, 34), h(0, 54), line(2, 40, 6)] },
  { id: 'lagoon-gauntlet', tier: 5, length: 104, items: [t(0, 70, 2, 11), t(2, 76, 2, 11), h(1, 10), b(1, 24), h(1, 38), b(1, 52), r(1, 68, 2), line(1, 70, 10, -1), line(1, 78, 8, roof)] },
  { id: 'breather', tier: 0, length: 40, items: [line(0, 4, 4), line(1, 14, 4), line(2, 24, 4), power(1, 34)] },
];

const POWERS: readonly PowerKind[] = ['magnet', 'sandals', 'shield', 'kite'];

/** Build one section. Mirroring swaps lanes 0 and 2. Ids are stable for one seed. */
export function buildSection(templateIndex: number, mirror: boolean, start: number, id: number, powerPick: number): Section {
  const tpl = TEMPLATES[templateIndex], lane = (n: number) => mirror ? 2 - n : n;
  const obstacles: Obstacle[] = [], shells: Shell[] = [], pickups: Pickup[] = [];
  let serial = 0;
  const next = () => id * 64 + serial++;
  for (const it of tpl.items) {
    const at = start + it.at;
    if (it.k === 'h' || it.k === 'b' || it.k === 's') obstacles.push({ id: next(), kind: it.k === 'h' ? 'hurdle' : it.k === 'b' ? 'bar' : 'stack', lane: lane(it.lane), at, length: it.k === 's' ? 1.4 : .5, speed: 0, cars: 0, look: (id + serial) % 3 });
    else if (it.k === 't') {
      if (it.ramp) obstacles.push({ id: next(), kind: 'ramp', lane: lane(it.lane), at, length: RAMP_LENGTH, speed: 0, cars: 0, look: 0 });
      obstacles.push({ id: next(), kind: 'trolley', lane: lane(it.lane), at: it.ramp ? at + RAMP_LENGTH : at, length: it.cars * CAR_LENGTH, speed: it.speed ?? 0, cars: it.cars, look: (id + serial) % 4 });
    } else if (it.k === 'line') {
      for (let i = 0; i < it.n; i++) {
        // A line placed with y < 0 follows the ramp it sits on.
        const into = i * SHELL_SPACING, y = it.y === -1 ? .5 + TROLLEY_TOP * Math.min(1, (into + 1) / RAMP_LENGTH) : (it.y ?? 0) + .5;
        shells.push({ id: next(), lane: lane(it.lane), at: at + into, y, sky: false });
      }
    } else if (it.k === 'arc') {
      // Shells trace Kai's jump arc centred over the hurdle (the jump covers a fixed distance).
      for (let i = -2; i <= 2; i++) shells.push({ id: next(), lane: lane(it.lane), at: at + i * JUMP_METRES / 4.4, y: .7 + JUMP_APEX * (1 - (i / 2.2) ** 2), sky: false });
    } else pickups.push({ id: next(), lane: lane(it.lane), at, power: POWERS[powerPick % POWERS.length] });
  }
  return { id, template: tpl.id, start, length: tpl.length, obstacles, shells, pickups };
}

/** Kite Glide fills the sky with three shell lanes while it lasts. */
export function skySection(start: number, length: number, id: number, height: number): Section {
  const shells: Shell[] = [];
  let serial = 0;
  for (let at = 6; at < length; at += SHELL_SPACING) {
    const lane = Math.floor(at / 30) % 3;
    shells.push({ id: id * 64 + (serial++ % 64), lane, at: start + at, y: height + .4, sky: true });
  }
  return { id, template: 'sky', start, length, obstacles: [], shells: shells.slice(0, 64), pickups: [] };
}

/** Section tiers unlocked by a course rank (0–5). Breathers stay in rotation at every tier. */
export function eligibleTemplates(rank: number) {
  const out: number[] = [];
  TEMPLATES.forEach((tpl, i) => { if (tpl.tier <= rank && (tpl.tier >= rank - 2 || tpl.id === 'breather')) out.push(i); });
  return out;
}
export const templateIndex = (id: string) => TEMPLATES.findIndex(t => t.id === id);
