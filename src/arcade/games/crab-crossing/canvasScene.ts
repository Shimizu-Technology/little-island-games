import { crabConfig, crabLanes, crabLearning, type CrabState, type Lane } from './engine';
export type CrabPoint = { x: number; y: number };
export type CrabActor = { x: number; y: number; kind: 'hero' | 'palm' | 'rock' | 'home' | 'traffic' | 'stone'; lane?: Lane; slot: number; number: number; correct: boolean; visible: boolean };
/** UI-owned drawing scratch. Allocated once with the round, never persisted as game rules. */
export type CrabScene = {
  lanes: Lane[]; actors: CrabActor[]; points: CrabPoint[]; anchors: CrabPoint[];
  minRow: number; maxRow: number; minX: number; maxX: number; rowsDrawn: number;
  colors: readonly string[];
};
export function createCrabScene(s: CrabState): CrabScene {
  'worklet';
  const lanes = crabLanes(s), actors: CrabActor[] = [];
  for (const lane of lanes) for (let slot = 0; slot < 6; slot++) actors.push({ x: 0, y: lane.row, kind: 'traffic', lane, slot, number: 0, correct: false, visible: false });
  for (const x of [1, 4, 7]) actors.push({ x, y: 0, kind: 'home', slot: 0, number: 0, correct: false, visible: true });
  for (const y of [0, 5, 10, 12]) for (const x of [-1.3, 9.5]) actors.push({ x, y, kind: y % 2 ? 'rock' : 'palm', slot: 0, number: 0, correct: false, visible: true });
  if (crabLearning(s)) {
    const config = crabConfig(s);
    for (let i = 0; i < config.numbers.length; i++) for (let j = 0; j < 2; j++) actors.push({
      x: j ? (config.stones[i] + 3) % 9 : config.stones[i], y: 9 - i, kind: 'stone', slot: i,
      number: config.numbers[i] + (j ? config.numbers[i] === 1 ? 2 : 1 : 0), correct: false, visible: true,
    });
  }
  actors.push({ x: s.x, y: s.y, kind: 'hero', slot: 0, number: 0, correct: false, visible: true });
  return { lanes, actors, points: Array.from({ length: 4 }, () => ({ x: 0, y: 0 })), anchors: Array.from({ length: 7 }, () => ({ x: 0, y: 0 })), minRow: 0, maxRow: 0, minX: 0, maxX: 0, rowsDrawn: 0, colors: ['#9EDDD0', '#59B4B0'] };
}
