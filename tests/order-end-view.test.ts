/**
 * order p1.10 (issue #506): the end view's camera path (three/endView.ts; design note order p1.01, section 2), sampled
 * every 1/240 s. The issue's numbers are written out: a tower under 4 H eases out and down in at most 2.5 s; from 4 to
 * 8 H it pans straight down in at most 3 s, never faster than 4 H a second, with no fade; above 8 H the top 4 H and
 * the bottom 4 H pan, with one dip to the mid-sky tint between them, in at most 3 s, ending on the Islander.
 *
 * The same checks run on planted faulty paths, so each rule is shown to catch its fault. Then the path is drawn
 * through a real PerspectiveCamera on every device-table view: the camera's bottom edge is the playfield's bottom, the
 * zoom shows that many H, the whole short tower is in view at its end, and the camera never turns.
 */
import { describe, expect, it } from 'vitest';
import { PerspectiveCamera, Quaternion, Vector3 } from 'three';
import {
  DIP_IN_SECONDS, DIP_OUT_SECONDS, END_ZOOM, endPath, endSeconds, endStart, endView, endZoom, panProgress, type EndFrame,
} from '../src/arcade/games/tall-order/three/endView';
import { cameraPose } from '../src/arcade/games/tall-order/three/view';
import { framingOf, ORDER_VIEWS } from './helpers/order-3d';

/** The issue's numbers. */
const SHORT_UNDER = 4, STRAIGHT_UP_TO = 8, SHORT_MOST = 2.5, PAN_MOST = 3, MOST_SPEED = 4, TOP_SPAN = 4, BOTTOM_SPAN = 4, HOLD = 0.35, STEP = 1 / 240;
/** The heights the design note names, and a few short ones: 30 H is a 600-fruit tower. */
const HEIGHTS = [0.1, 0.5, 1, 2, 3, 3.95, 4.0, 5.0, 6.0, 7.99, 8.0, 8.05, 12, 30];

type Path = (h: number, t: number) => EndFrame;
type Sample = EndFrame & { t: number };
const sample = (path: Path, h: number, seconds: number): Sample[] => {
  const out: Sample[] = [];
  for (let k = 0; k * STEP <= seconds + 1e-9; k++) out.push({ t: k * STEP, ...path(h, k * STEP) });
  return out;
};

/** Every rule the issue and the design note set, as a list of what fails: empty when the path keeps them all. */
function faults(path: Path, h: number, seconds: number): string[] {
  const out: string[] = [];
  const most = h < SHORT_UNDER ? SHORT_MOST : PAN_MOST;
  if (seconds > most + 1e-9) out.push(`takes ${seconds} s, more than ${most} s`);
  const s = sample(path, h, seconds), first = s[0], last = s[s.length - 1];
  if (Math.abs(first.bottomH - Math.max(0, h - HOLD)) > 1e-9) out.push(`starts at ${first.bottomH}, not h − 0.35`);
  if (Math.abs(last.bottomH) > 1e-9) out.push(`ends at ${last.bottomH}, not on the tray's line`);
  if (last.dip !== 0) out.push('ends dipped');
  if (last.zoom < END_ZOOM - 1e-9) out.push('ends zoomed in');
  if (h < SHORT_UNDER && last.zoom < h + 0.1) out.push('the whole short tower is not in view at the end');
  let dips = 0, jumps = 0, dipStart = -1, longestDip = 0;
  for (let i = 1; i < s.length; i++) {
    const a = s[i - 1], b = s[i], speed = (a.bottomH - b.bottomH) / STEP;
    if (b.bottomH > a.bottomH + 1e-12) out.push(`moves up at ${b.t.toFixed(4)} s`);
    if (b.zoom < a.zoom - 1e-12) out.push(`zooms in at ${b.t.toFixed(4)} s`);
    if (speed > MOST_SPEED + 1e-9) {
      // The only step faster than 4 H a second is the tall dip's one jump, hidden at the dip's deepest.
      if (a.dip >= 0.99 && b.dip >= 0.99) jumps++;
      else out.push(`pans at ${speed.toFixed(2)} H/s at ${b.t.toFixed(4)} s`);
    }
    if (b.dip > 0 && a.dip === 0) { dips++; dipStart = b.t; }
    if (b.dip === 0 && a.dip > 0) longestDip = Math.max(longestDip, b.t - dipStart);
  }
  if (h <= STRAIGHT_UP_TO) {
    if (dips) out.push(`dips ${dips} times at or under 8 H`);
    if (jumps) out.push('jumps at or under 8 H');
    // A straight pan passes every height between its start and its end.
    if (h >= SHORT_UNDER) for (let i = 1; i < s.length; i++) if (s[i - 1].bottomH - s[i].bottomH > MOST_SPEED * STEP + 1e-9) { out.push('skips heights'); break; }
  } else {
    if (dips !== 1) out.push(`dips ${dips} times above 8 H`);
    if (jumps !== 1) out.push(`jumps ${jumps} times above 8 H`);
    if (longestDip < 0.3 - 1e-9) out.push(`the dip lasts ${longestDip} s, under 300 ms`);
    // The top pan shows the top 4 H, and the bottom pan the bottom 4 H: each band shown once.
    const before = s.filter(x => x.dip < 0.99 && x.t < seconds / 2), after = s.filter(x => x.dip < 0.99 && x.t > seconds / 2);
    if (Math.min(...before.map(x => x.bottomH)) > h - TOP_SPAN + 1e-9) out.push('the top pan stops short of the top 4 H');
    if (Math.min(...before.map(x => x.bottomH)) < h - TOP_SPAN - 1e-9) out.push('the top pan passes the top 4 H');
    if (Math.max(...after.map(x => x.bottomH)) > BOTTOM_SPAN - 1 + 1e-9) out.push('the bottom pan starts above the bottom 4 H');
  }
  return out;
}

const real: Path = (h, t) => endView(h, t);

describe('the end view\'s path, for every tower height', () => {
  it('keeps every rule, sampled every 1/240 s, and reports the pan timings per band', () => {
    const report: string[] = [];
    for (const h of HEIGHTS) {
      const seconds = endSeconds(h);
      expect(faults(real, h, seconds), `${h} H`).toEqual([]);
      const s = sample(real, h, seconds);
      const peak = Math.max(...s.slice(1).map((x, i) => (s[i].dip >= 0.99 && x.dip >= 0.99 ? 0 : (s[i].bottomH - x.bottomH) / STEP)));
      report.push(`${h} H: ${endPath(h)}, ${seconds} s, peak ${peak.toFixed(2)} H/s, end zoom ${endZoom(h).toFixed(2)}`);
    }
    // The bands' figures: short under 4 H, straight 4–8 H, tall over 8 H.
    expect(endPath(3.95)).toBe('short');
    expect(endPath(4)).toBe('straight');
    expect(endPath(8)).toBe('straight');
    expect(endPath(8.05)).toBe('tall');
    expect(endSeconds(3.95)).toBeLessThanOrEqual(2.5);
    expect(endSeconds(4)).toBeLessThanOrEqual(3);
    expect(endSeconds(30)).toBeLessThanOrEqual(3);
    // The dip: at least 300 ms out to the mid-sky tint and back (the build lead's floor), deepest at the jump.
    expect(DIP_OUT_SECONDS + DIP_IN_SECONDS).toBeGreaterThanOrEqual(0.3);
    console.log('end view timings per band:\n' + report.join('\n'));
  });

  it('a pan speeds up and slows over 0.2 s, so its peak is its distance ÷ (T − 0.2)', () => {
    let peak = 0;
    for (let t = STEP; t <= 3; t += STEP) peak = Math.max(peak, (panProgress(t, 3) - panProgress(t - STEP, 3)) / STEP);
    expect(peak).toBeCloseTo(1 / 2.8, 3);
    expect(panProgress(0, 3)).toBe(0);
    expect(panProgress(3, 3)).toBe(1);
  });

  it('never jumps up when the round ends mid-ease: it starts where the camera stood', () => {
    for (const h of [2, 5, 12]) {
      const from = endStart(h) - 0.03;
      expect(endView(h, 0, false, from).bottomH).toBeCloseTo(from, 12);
      let last = Infinity;
      for (let t = 0; t <= endSeconds(h); t += STEP) { const b = endView(h, t, false, from).bottomH; expect(b).toBeLessThanOrEqual(last + 1e-12); last = b; }
    }
  });

  it('under Reduce Motion: no glide or pan, the same dip to the mid-sky tint between the start and end frames', () => {
    for (const h of HEIGHTS) {
      const seconds = endSeconds(h, true), s = sample((hh, t) => endView(hh, t, true), h, seconds);
      expect(seconds, `${h} H`).toBeLessThanOrEqual(h < SHORT_UNDER ? SHORT_MOST : PAN_MOST);
      // Only two frames: the start and the end, the cut hidden at the dip's deepest.
      const frames = new Set(s.map(x => `${x.bottomH}|${x.zoom}`));
      expect(frames.size, `${h} H`).toBeLessThanOrEqual(2);
      expect(s[0]).toMatchObject({ bottomH: endStart(h), zoom: 1, dip: 0 });
      expect(s[s.length - 1]).toMatchObject({ bottomH: 0, zoom: endZoom(h), dip: 0 });
      for (let i = 1; i < s.length; i++) if (s[i].bottomH !== s[i - 1].bottomH) expect(Math.min(s[i].dip, s[i - 1].dip), `${h} H`).toBeGreaterThanOrEqual(0.99);
      expect(Math.max(...s.map(x => x.dip))).toBe(1);
    }
  });
});

describe('planted faults: each rule catches its fault', () => {
  /** A straight pan of T seconds from the start to the line, with the ramps. */
  const straight = (T: number): Path => (h, t) => { const u = panProgress(t, T); return { bottomH: endStart(h) * (1 - u), zoom: 1 + (END_ZOOM - 1) * u, x: 0, dip: 0, far: false }; };

  it('the threshold at 4 H gives a 6 H tower a dip: it fails', () => {
    const early: Path = (h, t) => (h > 4 ? endView(Math.max(h, 8.06), t) : endView(h, t));
    expect(faults(early, 6, 3).join()).toMatch(/dips 1 times at or under 8 H/);
  });

  it('1.0 s tall pans peak at 4.6 H/s: it fails', () => {
    const fast: Path = (h, t) => {
      if (t >= 1) return endView(h, Math.min(3, 1.2 + (t - 1) * (1.8 / 2)));
      const u = panProgress(t, 1);
      return { bottomH: endStart(h) + (h - 4 - endStart(h)) * u, zoom: 1, x: 0, dip: 0, far: false };
    };
    expect(faults(fast, 12, 3).join()).toMatch(/pans at 4\.5|pans at 4\.6/);
  });

  it('round 1\'s path, a top pan of 4 H of travel then a jump to 4, goes up at 8.05 H: it fails', () => {
    const round1: Path = (h, t) => {
      const v = endView(h, t);
      if (t < 1.2) return { ...v, bottomH: endStart(h) + (h - 0.35 - 4 - endStart(h)) * panProgress(t, 1.2) };
      if (v.dip > 0 && t < 1.5) return { ...v, bottomH: h - 4.35 };
      if (v.dip > 0) return { ...v, bottomH: 4 };
      return { ...v, bottomH: 4 * (1 - panProgress(t - 1.8, 1.2)) };
    };
    expect(faults(round1, 8.05, 3).join()).toMatch(/moves up/);
  });

  it('a pan faster than 4 H a second fails, and a medium tower with a middle fade fails', () => {
    expect(faults(straight(1.5), 8, 1.5).join()).toMatch(/pans at/);
    const faded: Path = (h, t) => ({ ...endView(h, t), dip: t > 1 && t < 1.5 ? 0.5 : 0 });
    expect(faults(faded, 6, 3).join()).toMatch(/dips 1 times at or under 8 H/);
  });

  it('a 3.5 s pan fails the 3 s limit, and a short tower that ends without the whole tower in view fails', () => {
    expect(faults(straight(3.5), 6, 3.5).join()).toMatch(/more than 3 s/);
    const tight: Path = (h, t) => ({ ...endView(h, t), zoom: Math.min(endView(h, t).zoom, END_ZOOM) });
    expect(faults(tight, 3, 2).join()).toMatch(/whole short tower/);
  });

  it('a short dip of 0.2 s fails the 300 ms floor', () => {
    const brief: Path = (h, t) => { const v = endView(h, t); return { ...v, dip: v.dip > 0 && (t < 1.4 || t > 1.6) ? 0 : v.dip }; };
    expect(faults(brief, 12, 3).join()).toMatch(/under 300 ms|jumps 0 times|pans at/);
  });
});

describe('the end view through a real PerspectiveCamera, on every device-table view', () => {
  it('the bottom edge is the playfield\'s bottom, the zoom shows that many H, the camera never turns, and a short tower ends whole in view', () => {
    const p = new Vector3();
    for (const v of ORDER_VIEWS) for (const freePlay of [false, true]) {
      const f = framingOf(v, freePlay);
      for (const h of HEIGHTS) {
        const seconds = endSeconds(h);
        for (const t of [0, seconds * 0.25, seconds * 0.5, seconds * 0.75, seconds]) {
          const e = endView(h, t), pose = cameraPose({ ...f, H: f.H / e.zoom }, e.bottomH);
          const cam = new PerspectiveCamera(pose.fov, pose.aspect, 0.1, 40);
          cam.position.set(pose.x, pose.y, pose.z);
          cam.updateProjectionMatrix();
          cam.updateMatrixWorld(true);
          expect(cam.quaternion.equals(new Quaternion())).toBe(true);
          const screenY = (y: number) => ((1 - p.set(0, y, 0).project(cam).y) / 2) * f.height;
          const screenX = (x: number) => ((p.set(x, e.bottomH, 0).project(cam).x + 1) / 2) * f.width;
          expect(screenY(e.bottomH), `${v.label} ${h} H at ${t}`).toBeCloseTo(f.line, 6);
          expect(screenY(e.bottomH + e.zoom), `${v.label} ${h} H at ${t}`).toBeCloseTo(f.fieldTop, 6);
          // The envelope's middle stays where it is on screen, whatever the zoom.
          expect(screenX(0)).toBeCloseTo(f.middle, 6);
        }
        // At its end a short tower is whole in view, below the playfield's top; the tray's line is where it always is.
        const end = endView(h, seconds), pose = cameraPose({ ...f, H: f.H / end.zoom }, end.bottomH);
        const cam = new PerspectiveCamera(pose.fov, pose.aspect, 0.1, 40);
        cam.position.set(pose.x, pose.y, pose.z);
        cam.updateProjectionMatrix();
        cam.updateMatrixWorld(true);
        const top = ((1 - p.set(0, h, 0).project(cam).y) / 2) * f.height;
        if (h < SHORT_UNDER) expect(top, `${v.label} ${h} H`).toBeGreaterThanOrEqual(f.fieldTop);
        expect(((1 - p.set(0, 0, 0).project(cam).y) / 2) * f.height).toBeCloseTo(f.line, 6);
      }
    }
  });
});
