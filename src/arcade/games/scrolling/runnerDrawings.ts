/**
 * The runner's drawn poses: plain numbers only, so the Islander rig and anything that draws it can load
 * them without Lagoon Run's engine. tests/islander-rig-imports.test.ts keeps this file free of imports.
 */
export type Point = readonly [number, number];
export type RunnerDrawing = { bob: number; knee: Point[]; foot: Point[]; elbow: Point[]; hand: Point[] };
// Contact, down, passing, up, then the opposite foot. A planted shoe stays at y=128.
const steps: RunnerDrawing[] = [
  { bob: 0, knee: [[28,105],[49,99]], foot: [[24,128],[51,114]], elbow: [[20,67],[61,60]], hand: [[25,78],[58,51]] },
  { bob: 3, knee: [[27,108],[49,101]], foot: [[25,128],[50,115]], elbow: [[20,70],[60,62]], hand: [[24,78],[57,56]] },
  { bob: 1, knee: [[31,105],[47,100]], foot: [[29,126],[44,111]], elbow: [[20,66],[59,66]], hand: [[23,76],[56,72]] },
  { bob: -1, knee: [[32,100],[50,104]], foot: [[34,115],[54,128]], elbow: [[20,60],[60,68]], hand: [[23,53],[57,80]] },
];
export const runnerDrawings: RunnerDrawing[] = [...steps, ...steps.map(p => ({ bob: p.bob, knee: p.knee.slice().reverse().map(([x,y]) => [80-x,y] as Point), foot: p.foot.slice().reverse().map(([x,y]) => [80-x,y] as Point), elbow: p.elbow.slice().reverse().map(([x,y]) => [80-x,y] as Point), hand: p.hand.slice().reverse().map(([x,y]) => [80-x,y] as Point) }))];
