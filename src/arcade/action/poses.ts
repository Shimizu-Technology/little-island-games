import { HIDDEN_POSE, type SpritePose } from "../poses";
import { beachConfig, paddleWidth, turtleX, type BeachState } from "../games/beach-ball/engine";
import { type Arena, BALL_RADIUS } from "./arena";

function position(a: Arena, x: number, y: number, w: number, h = w): SpritePose {
  "worklet";
  return { x: a.x + (x - w / 2) * a.scale, y: a.y + (y - h / 2) * a.scale, opacity: 1 };
}
export type WallSpark = { x: number; y: number; at: number };
export function beachPoses(s: BeachState, a: Arena, reduced: boolean, sparks: WallSpark[]): SpritePose[] {
  "worklet";
  const next: SpritePose[] = Array(72).fill(HIDDEN_POSE), config = beachConfig(s), ballSize = (BALL_RADIUS * 2) / 0.95;
  for (let i = 0; i < Math.min(2, sparks.length); i++) {
    const e = sparks[i], age = (s.time - e.at) / 0.1;
    next[66 + i] = { snap: true, identity: `${e.at}:${e.x}:${e.y}`, ...position(a, e.x, e.y, 18), opacity: 1 - age, scale: reduced ? 1 : 0.9 + age * 0.2 };
  }
  for (let i = 0; i < s.balls.length; i++) {
    const b = s.balls[i];
    if (!reduced && !b.wait && Math.hypot(b.vx, b.vy) >= 330) {
      for (let j = 0; j < 2; j++) {
        const tail = (j + 1) * 0.014;
        next[68 + i * 2 + j] = { identity: `${s.points[0]}:${s.points[1]}:${i}:${j}`, ...position(a, Math.max(12, Math.min(348, b.x - b.vx * tail)), b.y - b.vy * tail, 7), opacity: 0.23 - j * 0.08 };
      }
    }
    next[i] = {
      identity: `${s.points[0]}:${s.points[1]}`,
      ...position(a, b.x, b.y, ballSize),
      angle: reduced ? 0 : s.time * (b.vy < 0 ? -3 : 3),
      scale: !reduced && b.squash ? 1 - b.squash * 0.8 : 1,
    };
  }
  for (let i = 0; i < 2; i++) next[2 + i] = position(a, s.paddles[i], i ? 65 : 535, paddleWidth(s, i as 0 | 1), 20);
  if (config.turtle) next[12] = position(a, turtleX(s), 300, 86);
  let pop = 0;
  for (let j = 0; j < s.effects.length; j++) {
    const e = s.effects[j],
      age = 1 - e.remaining / e.duration;
    for (let i = 0; i < 8; i++)
      next[14 + j * 8 + i] = {
        identity: e.id,
        ...position(
          a,
          e.x + Math.cos((i * Math.PI) / 4) * age * 28,
          e.y + Math.sin((i * Math.PI) / 4) * age * 28,
          5
        ),
        opacity: reduced ? 0 : 1 - age,
      };
    if (e.point && pop < 2) next[62 + pop++] = { ...position(a, e.x, e.y - age * 18, 65, 26), opacity: 1 - age };
  }
  return next;
}
