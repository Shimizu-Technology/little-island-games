/**
 * PROBE (do not merge): Grove Swing solver and hint-check timing.
 *
 * A minimal Q22 rope step written to the approved spec (spec-rope.md, sha256 439f8037ce9f…):
 * 12 links a vine, 10 passes, 1/60 s steps, drag 1750 / 2^20, gravity 59,419 units a step,
 * weights anchor 0 / vine point 10 / fruit 1, a carried remainder in [0, 59], integers only,
 * no 32-bit bitwise operator on anything that may exceed 2^31, and an integer square root.
 *
 * It is a measurement, not the game. Layouts, bubbles, shells, fronds and the raft are only
 * as detailed as their cost needs: the cost of a step is the link passes. Nothing here is
 * registered, imported by the app or shown to a child.
 *
 * Plain functions and typed arrays only (no classes, no imports), so the same file runs
 * under Node (V8) and, transpiled, under a Hermes CLI.
 */

// ---- Units ---------------------------------------------------------------------------------

/** 1 H in Q22 units. */
export const ONE = 4194304;
export const STEPS_PER_S = 60;
export const GRAVITY = 59419;
export const DRAG_NUM = 1750;
export const DRAG_DEN = 1048576;
export const VMAX = 4 * ONE;
export const PMAX = 2 * ONE;
export const LINKS = 12;
export const PASSES = 10;
export const W_ANCHOR = 0;
export const W_VINE = 10;
export const W_FRUIT = 1;
/** 0.10 H/s, the bubble's steady rise. */
export const RISE = 419430;
/** 0.6 H/s, the largest puff. */
export const PUFF = 2516582;
/** 0.02 H/s, the stillness threshold. */
export const STILL = 83886;
export const HALF_BOARD = div(26 * ONE, 100);

/** a / b rounded half away from zero; b > 0, |a| well below 2^52. Exact with Math.floor on whole numbers. */
export function div(a: number, b: number): number {
  if (a >= 0) return Math.floor((2 * a + b) / (2 * b));
  return -Math.floor((-2 * a + b) / (2 * b));
}

/** floor(sqrt(n)) for whole n in [0, 2^52], by Newton's method on plain numbers. */
export function isqrt(n: number): number {
  if (n < 2) return n;
  let x = 1;
  while (x * x <= n) x *= 2;
  return newton(n, x);
}

/** Newton from any start x0 >= floor(sqrt(n)), x0 > 0: decreases to floor(sqrt(n)) exactly. */
function newton(n: number, x0: number): number {
  let x = x0;
  for (;;) {
    const y = Math.floor((x + Math.floor(n / x)) / 2);
    if (y >= x) return x;
    x = y;
  }
}

/** Thousandths of H to units. */
export function mH(v: number): number {
  return div(v * ONE, 1000);
}

// ---- World ---------------------------------------------------------------------------------

export type Trigger =
  | { kind: "now" }
  | { kind: "lit"; post: 0 | 1 }
  | { kind: "crossX"; x: number; dir: 1 | -1 }
  | { kind: "after"; steps: number };
export type Action = { trigger: Trigger; act: "cut" | "pop" | "puff"; vine?: number };
export type Candidate = { name: string; actions: Action[] };

export type World = {
  np: number;
  x: Float64Array; y: Float64Array; vx: Float64Array; vy: Float64Array;
  rx: Float64Array; ry: Float64Array; w: Float64Array; live: Uint8Array;
  nl: number; la: Int32Array; lb: Int32Array; lL: Float64Array; lLp: Float64Array; lv: Int32Array;
  nv: number; vineCut: Uint8Array; vineFirst: Int32Array; vineLast: Int32Array;
  fruit: number;
  /** 0 in play, 1 caught, 2 missed. */
  result: number;
  step: number;
  flowers: Float64Array; got: Uint8Array;
  netY: number; netHalf: number; netX: number;
  /** Raft: posts in units, 1 when present; the table is shared, read-only. */
  raft: number; postA: number; postB: number; raftOffset: number;
  /** Bubble: 0 none, 1 hovering, 2 holding, 3 popped. */
  bub: number; bx: number; by: number; br: number; bry: number;
  /** Shell. */
  shell: number; sx: number; sy: number; lastPuff: number;
  /** Frond: a segment and its stored unit normal (Q22). */
  frond: number; f1x: number; f1y: number; f2x: number; f2y: number; fnx: number; fny: number;
  stuckX: number; stuckY: number; stuckAt: number;
  prevFx: number; prevFy: number;
  /** Probe switch: 1 uses the plain power-of-two Newton start in the link pass instead of the tangent start. */
  plainSqrt: number;
};

/** The raft's eased progress table, 0..2^22, one entry per step of a 3.0 s glide, from an integer smoothstep. */
export const RAFT_TABLE: Float64Array = (() => {
  const n = 180, t = new Float64Array(n + 1), n3 = n * n * n;
  for (let i = 0; i <= n; i++) t[i] = div(ONE * (3 * i * i * n - 2 * i * i * i), n3);
  return t;
})();
const GLIDE = 180, REST = 180, CYCLE = 720, LIT = 120;

/** The raft's x and which post is lit (-1 none) at a step. */
export function raftAt(wd: World, step: number): number {
  const s = (step + wd.raftOffset) % CYCLE;
  if (s < REST) return wd.postA;
  if (s < REST + GLIDE) return wd.postA + div((wd.postB - wd.postA) * RAFT_TABLE[s - REST], ONE);
  if (s < 2 * REST + GLIDE) return wd.postB;
  return wd.postB + div((wd.postA - wd.postB) * RAFT_TABLE[s - 2 * REST - GLIDE], ONE);
}
export function litPost(wd: World, step: number): number {
  const s = (step + wd.raftOffset) % CYCLE;
  if (s < LIT) return 0;
  if (s >= REST + GLIDE && s < REST + GLIDE + LIT) return 1;
  return -1;
}

export type VineSpec = { ax: number; ay: number; len: number };
export type LayoutSpec = {
  name: string;
  /** Fruit start, thousandths of H. */
  fx: number; fy: number;
  vines: VineSpec[];
  flowers: [number, number][];
  net: { x: number; y: number; width: number };
  raft?: { a: number; b: number; offset: number };
  bubble?: { x: number; y: number; r: number };
  shell?: { x: number; y: number };
  frond?: { x1: number; y1: number; x2: number; y2: number };
  /** Steps run before the level counts as open (settles the hang). */
  settle: number;
  candidates: Candidate[];
};

/** Build a level from a spec in thousandths of H. Setup may use any maths; the step does not. */
export function build(spec: LayoutSpec): World {
  const nv = spec.vines.length, np = 1 + nv * LINKS, nl = nv * LINKS;
  const f = (n: number) => new Float64Array(n);
  const wd: World = {
    np, x: f(np), y: f(np), vx: f(np), vy: f(np), rx: f(np), ry: f(np), w: f(np), live: new Uint8Array(np),
    nl, la: new Int32Array(nl), lb: new Int32Array(nl), lL: f(nl), lLp: f(nl), lv: new Int32Array(nl),
    nv, vineCut: new Uint8Array(nv), vineFirst: new Int32Array(nv), vineLast: new Int32Array(nv),
    fruit: 0, result: 0, step: 0,
    flowers: f(spec.flowers.length * 2), got: new Uint8Array(spec.flowers.length),
    netY: mH(spec.net.y), netHalf: mH(spec.net.width / 2), netX: mH(spec.net.x),
    raft: spec.raft ? 1 : 0, postA: spec.raft ? mH(spec.raft.a) : 0, postB: spec.raft ? mH(spec.raft.b) : 0,
    raftOffset: spec.raft ? spec.raft.offset : 0,
    bub: spec.bubble ? 1 : 0, bx: spec.bubble ? mH(spec.bubble.x) : 0, by: spec.bubble ? mH(spec.bubble.y) : 0,
    br: spec.bubble ? mH(spec.bubble.r) : 0, bry: 0,
    shell: spec.shell ? 1 : 0, sx: spec.shell ? mH(spec.shell.x) : 0, sy: spec.shell ? mH(spec.shell.y) : 0, lastPuff: -1000,
    frond: spec.frond ? 1 : 0, f1x: 0, f1y: 0, f2x: 0, f2y: 0, fnx: 0, fny: 0,
    stuckX: 0, stuckY: 0, stuckAt: 0, prevFx: 0, prevFy: 0, plainSqrt: 0,
  };
  const fx = mH(spec.fx), fy = mH(spec.fy);
  wd.x[0] = fx; wd.y[0] = fy; wd.w[0] = W_FRUIT; wd.live[0] = 1;
  spec.vines.forEach((v, vi) => {
    const ax = mH(v.ax), ay = mH(v.ay), base = 1 + vi * LINKS;
    // Points base .. base+10 are vine points (base is the anchor); the fruit closes the last link.
    for (let k = 0; k < LINKS; k++) {
      const p = base + k;
      wd.x[p] = ax + div((fx - ax) * k, LINKS);
      wd.y[p] = ay + div((fy - ay) * k, LINKS);
      wd.w[p] = k === 0 ? W_ANCHOR : W_VINE;
      wd.live[p] = 1;
    }
    const L = div(mH(v.len), LINKS);
    for (let k = 0; k < LINKS; k++) {
      const l = vi * LINKS + k;
      wd.la[l] = base + k;
      wd.lb[l] = k === LINKS - 1 ? 0 : base + k + 1;
      wd.lL[l] = L;
      wd.lLp[l] = (L + 1) * (L + 1);
      wd.lv[l] = vi;
    }
    wd.vineFirst[vi] = base; wd.vineLast[vi] = base + LINKS;
  });
  spec.flowers.forEach(([px, py], i) => { wd.flowers[2 * i] = mH(px); wd.flowers[2 * i + 1] = mH(py); });
  if (spec.frond) {
    const q = spec.frond;
    wd.f1x = mH(q.x1); wd.f1y = mH(q.y1); wd.f2x = mH(q.x2); wd.f2y = mH(q.y2);
    // Stored ready-made unit normal (setup only), pointing up.
    const dx = q.x2 - q.x1, dy = q.y2 - q.y1, m = Math.sqrt(dx * dx + dy * dy);
    let nx = -dy / m, ny = dx / m;
    if (ny < 0) { nx = -nx; ny = -ny; }
    wd.fnx = Math.round(nx * ONE); wd.fny = Math.round(ny * ONE);
  }
  if (wd.raft) wd.netX = raftAt(wd, 0);
  // Settle the hang so every level opens at rest; flowers and the catch are not judged while settling.
  for (let i = 0; i < spec.settle; i++) physics(wd);
  wd.step = 0;
  wd.stuckX = wd.x[0]; wd.stuckY = wd.y[0]; wd.stuckAt = 0;
  wd.prevFx = wd.x[0]; wd.prevFy = wd.y[0];
  return wd;
}

export function clone(s: World): World {
  return {
    ...s,
    x: s.x.slice(), y: s.y.slice(), vx: s.vx.slice(), vy: s.vy.slice(), rx: s.rx.slice(), ry: s.ry.slice(),
    w: s.w, live: s.live.slice(), la: s.la, lb: s.lb, lL: s.lL, lLp: s.lLp, lv: s.lv,
    vineCut: s.vineCut.slice(), vineFirst: s.vineFirst, vineLast: s.vineLast,
    flowers: s.flowers, got: s.got.slice(),
  };
}

// ---- The step (spec "One step, in order") ---------------------------------------------------

function clampV(v: number): number {
  return v > VMAX ? VMAX : v < -VMAX ? -VMAX : v;
}

/** Steps 1-5 of the spec, plus the bubble hold. No library maths, no bitwise operators. */
function physics(wd: World): void {
  const { x, y, vx, vy, rx, ry, w, live } = wd;
  const holding = wd.bub === 2;
  for (let i = 0; i < wd.np; i++) {
    if (live[i] === 0 || w[i] === 0) continue;
    if (i === 0 && holding) { vx[i] = 0; vy[i] = RISE; } else vy[i] -= GRAVITY; // 1. gravity (y is up)
    vx[i] -= div(vx[i] * DRAG_NUM, DRAG_DEN); // 2. drag
    vy[i] -= div(vy[i] * DRAG_NUM, DRAG_DEN);
    let r = rx[i] + vx[i], d = Math.floor(r / STEPS_PER_S); // 3. move, remainder in [0, 59]
    x[i] += d; rx[i] = r - d * STEPS_PER_S;
    r = ry[i] + vy[i]; d = Math.floor(r / STEPS_PER_S);
    y[i] += d; ry[i] = r - d * STEPS_PER_S;
  }
  const { la, lb, lL, lLp, lv, vineCut } = wd, plain = wd.plainSqrt === 1;
  for (let pass = 0; pass < PASSES; pass++) { // 4. ten passes
    for (let l = 0; l < wd.nl; l++) {
      if (vineCut[lv[l]] === 1) continue;
      const a = la[l], b = lb[l];
      const dx = x[b] - x[a], dy = y[b] - y[a], n = dx * dx + dy * dy;
      if (n < lLp[l]) continue; // floor(sqrt(n)) > L exactly when n >= (L+1)^2
      const L = lL[l];
      const dist = plain ? isqrt(n) : newton(n, L + Math.floor((n - L * L) / (2 * L)) + 1);
      const e = dist - L;
      const cx = div(dx * e, dist), cy = div(dy * e, dist);
      const wa = w[a], wb = w[b], ws = wa + wb;
      if (ws === 0) continue;
      const ax = div(cx * wa, ws), ay = div(cy * wa, ws), bx = cx - ax, by = cy - ay;
      x[a] += ax; y[a] += ay; vx[a] += ax * STEPS_PER_S; vy[a] += ay * STEPS_PER_S; // 5. into velocity
      x[b] -= bx; y[b] -= by; vx[b] -= bx * STEPS_PER_S; vy[b] -= by * STEPS_PER_S;
    }
  }
  for (let i = 0; i < wd.np; i++) {
    if (live[i] === 0 || w[i] === 0) continue;
    vx[i] = clampV(vx[i]); vy[i] = clampV(vy[i]);
    if (x[i] > PMAX) x[i] = PMAX; else if (x[i] < -PMAX) x[i] = -PMAX;
    if (y[i] > PMAX) y[i] = PMAX; else if (y[i] < -PMAX) y[i] = -PMAX;
  }
  if (holding) {
    const r = wd.bry + RISE, d = Math.floor(r / STEPS_PER_S);
    wd.by += d; wd.bry = r - d * STEPS_PER_S;
    x[0] = wd.bx; y[0] = wd.by; vx[0] = 0; vy[0] = RISE;
  }
}

function heldByVine(wd: World): boolean {
  for (let v = 0; v < wd.nv; v++) if (wd.vineCut[v] === 0) return true;
  return false;
}

/** One engine step: physics, pieces, flowers, catch, miss and the stuck rule. */
export function step(wd: World): void {
  if (wd.result !== 0) return;
  const px = wd.x[0], py = wd.y[0];
  physics(wd);
  const x = wd.x, y = wd.y;
  let fx = x[0], fy = y[0];
  if (wd.bub === 1) {
    const dx = fx - wd.bx, dy = fy - wd.by;
    if (dx * dx + dy * dy <= wd.br * wd.br) wd.bub = 2;
  }
  if (wd.frond === 1) {
    const s0 = (px - wd.f1x) * wd.fnx + (py - wd.f1y) * wd.fny;
    const s1 = (fx - wd.f1x) * wd.fnx + (fy - wd.f1y) * wd.fny;
    const lo = wd.f1x < wd.f2x ? wd.f1x : wd.f2x, hi = wd.f1x < wd.f2x ? wd.f2x : wd.f1x;
    if (s0 >= 0 && s1 < 0 && fx >= lo && fx <= hi) {
      // Bounce: keep 70% of the normal speed, reflected. vn in units/s; products stay below 2^51.
      const vn = div(wd.vx[0] * wd.fnx + wd.vy[0] * wd.fny, ONE);
      wd.vx[0] -= div(vn * wd.fnx * 17, 10 * ONE);
      wd.vy[0] -= div(vn * wd.fny * 17, 10 * ONE);
      x[0] = px; y[0] = py; fx = px; fy = py;
    }
  }
  wd.step += 1;
  if (wd.raft === 1) wd.netX = raftAt(wd, wd.step);
  const reach2 = mH(70) * mH(70);
  for (let i = 0; i < wd.got.length; i++) {
    if (wd.got[i] === 1) continue;
    const dx = fx - wd.flowers[2 * i], dy = fy - wd.flowers[2 * i + 1];
    if (dx * dx + dy * dy <= reach2) wd.got[i] = 1;
  }
  const dxn = fx - wd.netX;
  if (py > wd.netY && fy <= wd.netY && dxn <= wd.netHalf && dxn >= -wd.netHalf) { wd.result = 1; return; }
  if (fx < -HALF_BOARD || fx > HALF_BOARD || fy < 0 || fy > ONE) { wd.result = 2; return; }
  if (!heldByVine(wd) && wd.bub !== 2) {
    const mx = fx - wd.stuckX, my = fy - wd.stuckY, tol = mH(10);
    if (mx * mx + my * my >= tol * tol) { wd.stuckX = fx; wd.stuckY = fy; wd.stuckAt = wd.step; }
    else if (wd.step - wd.stuckAt >= 120) { wd.result = 2; return; }
  } else { wd.stuckX = fx; wd.stuckY = fy; wd.stuckAt = wd.step; }
  wd.prevFx = px; wd.prevFy = py;
}

export function cut(wd: World, v: number): void {
  if (wd.vineCut[v] === 1) return;
  wd.vineCut[v] = 1;
  // The whole vine leaves the fruit; its points stop being simulated (the stub only fades in the scene).
  for (let p = wd.vineFirst[v]; p < wd.vineLast[v]; p++) wd.live[p] = 0;
}
export function pop(wd: World): void {
  if (wd.bub === 1 || wd.bub === 2) wd.bub = 3;
}
export function puff(wd: World): void {
  if (wd.shell !== 1 || wd.step - wd.lastPuff < 9) return;
  wd.lastPuff = wd.step;
  const dx = wd.x[0] - wd.sx, dy = wd.y[0] - wd.sy, m = isqrt(dx * dx + dy * dy);
  if (m === 0 || m > mH(300)) return;
  wd.vx[0] = clampV(wd.vx[0] + div(dx * PUFF, m));
  wd.vy[0] = clampV(wd.vy[0] + div(dy * PUFF, m));
}

export function moving(wd: World): boolean {
  for (let i = 0; i < wd.np; i++) {
    if (wd.live[i] === 0 || wd.w[i] === 0) continue;
    if (wd.vx[i] > STILL || wd.vx[i] < -STILL || wd.vy[i] > STILL || wd.vy[i] < -STILL) return true;
  }
  return wd.raft === 1 && litPost(wd, wd.step) === -1;
}

/** A state hash with no bitwise operators: a polynomial hash modulo the prime 4294967291. */
export function hash(wd: World): number {
  const M = 4294967291;
  let h = 17;
  const mix = (v: number) => { h = (h * 31 + (((v % M) + M) % M)) % M; };
  for (let i = 0; i < wd.np; i++) { mix(wd.x[i]); mix(wd.y[i]); mix(wd.vx[i]); mix(wd.vy[i]); mix(wd.rx[i]); mix(wd.ry[i]); }
  mix(wd.result); mix(wd.step); mix(wd.bub); mix(wd.by);
  for (let i = 0; i < wd.got.length; i++) mix(wd.got[i]);
  return h;
}

// ---- Candidates and the live hint check ------------------------------------------------------

function fires(wd: World, t: Trigger, since: number): boolean {
  switch (t.kind) {
    case "now": return true;
    case "after": return wd.step - since >= t.steps;
    case "lit": return wd.raft === 1 && litPost(wd, wd.step) === t.post;
    case "crossX": {
      const X = mH(t.x), a = wd.prevFx, b = wd.x[0];
      return t.dir === 1 ? a < X && b >= X : a > X && b <= X;
    }
  }
}

function apply(wd: World, a: Action): void {
  if (a.act === "cut") cut(wd, a.vine as number);
  else if (a.act === "pop") pop(wd);
  else puff(wd);
}

export type Playout = { name: string; result: number; stars: number; steps: number };

/** The longest a candidate is played: 25 s, the longest level, plus the 1.0 s plan wait. */
export const PLAYOUT_CAP = 25 * STEPS_PER_S + STEPS_PER_S;

/** Play one candidate from a copy to a catch or a miss (or the cap). planStep is when its first action may act. */
export function play(base: World, c: Candidate, planStep: number): Playout {
  const wd = clone(base), start = wd.step;
  let k = 0, since = planStep;
  while (wd.result === 0 && wd.step - start < PLAYOUT_CAP) {
    while (k < c.actions.length && wd.step >= since && fires(wd, c.actions[k].trigger, since)) {
      apply(wd, c.actions[k]); k += 1; since = wd.step;
    }
    step(wd);
  }
  let stars = 0;
  if (wd.result === 1) { stars = 1; for (let i = 0; i < wd.got.length; i++) stars += wd.got[i]; }
  return { name: c.name, result: wd.result, stars, steps: wd.step - start };
}

/**
 * The live hint check: copy the state and play up to four candidates. With anything moving, each is
 * planned 60 steps after the copy (the spec's "Moving states"). exhaustive plays all four even after
 * a winner, which is the worst case the timing must cover.
 */
export function hintCheck(state: World, cands: Candidate[], exhaustive: boolean): Playout[] {
  const base = clone(state), planStep = base.step + (moving(base) ? STEPS_PER_S : 0), out: Playout[] = [];
  for (let i = 0; i < cands.length && i < 4; i++) {
    const r = play(base, cands[i], planStep);
    out.push(r);
    if (!exhaustive && (r.stars === 3 || r.stars >= 1)) break;
  }
  return out;
}

// ---- Representative layouts -------------------------------------------------------------------

const now = (vine: number): Action => ({ trigger: { kind: "now" }, act: "cut", vine });
const at = (trigger: Trigger, vine: number): Action => ({ trigger, act: "cut", vine });

/** W1: a still level. Three vines, the fruit hanging still over the net; cuts at rest. */
export const W1_STILL: LayoutSpec = {
  name: "W1 still (3 vines)",
  fx: 0, fy: 700,
  vines: [{ ax: -120, ay: 940, len: 268 }, { ax: 120, ay: 940, len: 268 }, { ax: 260, ay: 800, len: 360 }],
  flowers: [[0, 450], [40, 300]],
  net: { x: 0, y: 120, width: 200 },
  settle: 1800,
  candidates: [
    { name: "cut left, then right on the swing", actions: [now(0), at({ kind: "crossX", x: 60, dir: 1 }, 1), now(2)] },
    { name: "cut right, then the side vine", actions: [now(1), at({ kind: "after", steps: 30 }, 2), now(0)] },
    { name: "cut the side vine, then left, then right", actions: [now(2), at({ kind: "after", steps: 20 }, 0), at({ kind: "after", steps: 20 }, 1)] },
    { name: "one swipe across all three", actions: [now(0), now(1), now(2)] },
  ],
};

/** W2: a tide-raft level. A still fruit over post B, a slack side vine, the raft starting at post A. */
export const W2_TIDE: LayoutSpec = {
  name: "W2 tide raft (2 vines)",
  fx: 130, fy: 620,
  vines: [{ ax: 130, ay: 940, len: 320 }, { ax: -260, ay: 800, len: 460 }],
  flowers: [[130, 400], [60, 250]],
  net: { x: 0, y: 120, width: 200 },
  raft: { a: -130, b: 130, offset: 0 },
  settle: 1800,
  candidates: [
    { name: "cut both now (raft at A)", actions: [now(0), now(1)] },
    { name: "cut the side vine now, the main as A lights", actions: [now(1), at({ kind: "lit", post: 0 }, 0)] },
    { name: "cut the main vine now, swing on the side vine", actions: [now(0), at({ kind: "crossX", x: 0, dir: 1 }, 1)] },
    { name: "cut both as post B lights", actions: [at({ kind: "lit", post: 1 }, 1), now(0)] },
  ],
};

/** W6: a mixed level: five vines, the raft, a bubble, a shell and a frond. */
export const W6_MIXED: LayoutSpec = {
  name: "W6 mixed (5 vines, raft, bubble, shell, frond)",
  fx: -40, fy: 680,
  vines: [
    { ax: -150, ay: 940, len: 300 }, { ax: 150, ay: 940, len: 330 }, { ax: -260, ay: 700, len: 260 },
    { ax: 260, ay: 660, len: 320 }, { ax: 0, ay: 940, len: 330 },
  ],
  flowers: [[-100, 450], [-60, 260]],
  net: { x: 0, y: 120, width: 200 },
  raft: { a: -150, b: 120, offset: 0 },
  bubble: { x: -100, y: 450, r: 80 },
  shell: { x: 180, y: 400 },
  frond: { x1: -230, y1: 300, x2: -20, y2: 220 },
  settle: 1800,
  candidates: [
    { name: "cut all five now", actions: [now(0), now(1), now(2), now(3), now(4)] },
    { name: "cut four, swing on the left pole vine, pop", actions: [now(1), now(3), now(4), now(0), at({ kind: "after", steps: 90 }, 2), { trigger: { kind: "after", steps: 60 }, act: "pop" }] },
    { name: "cut right side, puff, then the rest", actions: [now(1), now(3), { trigger: { kind: "after", steps: 30 }, act: "puff" }, now(4), at({ kind: "after", steps: 40 }, 0), at({ kind: "crossX", x: -80, dir: -1 }, 2)] },
    { name: "wait for post B, cut all, pop as it nears the frond", actions: [at({ kind: "lit", post: 1 }, 1), now(3), now(4), now(0), now(2), { trigger: { kind: "after", steps: 45 }, act: "pop" }] },
  ],
};

/** A stress bound beyond any level the spec describes: eight vines on one fruit (96 links), everything else as W6. */
export const STRESS_8: LayoutSpec = {
  ...W6_MIXED,
  name: "Stress: 8 vines (96 links) + W6 pieces",
  vines: [
    ...W6_MIXED.vines,
    { ax: -60, ay: 940, len: 290 }, { ax: 80, ay: 940, len: 300 }, { ax: -260, ay: 860, len: 340 },
  ],
  candidates: W6_MIXED.candidates.map((c) => ({ ...c, actions: [...c.actions, now(5), now(6), now(7)] })),
};

export const LAYOUTS: LayoutSpec[] = [W1_STILL, W2_TIDE, W6_MIXED, STRESS_8];

// ---- The bench (engine-neutral: the caller passes a clock in ms) ------------------------------

export type Stats = { n: number; median: number; p95: number; max: number; mean: number };
export function stats(xs: number[]): Stats {
  const s = xs.slice().sort((a, b) => a - b), n = s.length;
  const q = (p: number) => s[Math.min(n - 1, Math.ceil(p * n) - 1)];
  let sum = 0;
  for (const v of s) sum += v;
  return { n, median: q(0.5), p95: q(0.95), max: s[n - 1], mean: sum / n };
}

export type BenchOut = {
  layout: string; links: number; plainSqrt: number;
  stepMs: Stats; checkMs: Stats; checkSteps: number; results: Playout[]; hashAfter600: number; coldCheckMs: number;
};

/**
 * Per step: blocks of 60 steps (1 s of play) with every vine still tied, the costliest state, timed and divided by 60,
 * so a millisecond clock (Hermes) still resolves it. Per check: one full exhaustive hint check (4 candidates, each
 * to a catch or a miss) from the level's opening state after a 1 s nudge, timed whole.
 */
export function bench(spec: LayoutSpec, clock: () => number, opts: { stepBlocks: number; checks: number; warm: number; plainSqrt?: boolean }): BenchOut {
  const base = build(spec);
  if (opts.plainSqrt) base.plainSqrt = 1;
  // A moving state: puff-like nudge so the check plans 60 steps ahead, as the spec's busiest case.
  const live = clone(base);
  live.vx[0] += 400000;
  for (let i = 0; i < 60; i++) step(live);
  const t0 = clock();
  const results = hintCheck(live, spec.candidates, true);
  const coldCheckMs = clock() - t0;
  for (let i = 0; i < opts.warm; i++) hintCheck(live, spec.candidates, true);
  const checkMs: number[] = [];
  for (let i = 0; i < opts.checks; i++) {
    const a = clock();
    hintCheck(live, spec.candidates, true);
    checkMs.push(clock() - a);
  }
  const stepMs: number[] = [];
  const run = clone(base);
  run.vx[0] += 400000;
  for (let b = 0; b < opts.stepBlocks; b++) {
    if (run.result !== 0) break;
    const a = clock();
    for (let i = 0; i < 60; i++) step(run);
    stepMs.push((clock() - a) / 60);
  }
  const h = clone(base);
  for (let i = 0; i < 600; i++) step(h);
  let checkSteps = 0;
  for (const r of results) checkSteps += r.steps;
  return {
    layout: spec.name, links: base.nl, plainSqrt: base.plainSqrt, stepMs: stats(stepMs), checkMs: stats(checkMs),
    checkSteps, results, hashAfter600: hash(h), coldCheckMs,
  };
}
