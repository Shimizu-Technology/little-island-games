import { PADDLE_Y, MID_X, TICKS_PER_SECOND } from "../../src/arcade/games/beach-ball/play/constants";
import { beachPlayReduce, beachPlayResult, beachPlayStep, createBeachPlay, type BeachPlayState, type Strength } from "../../src/arcade/games/beach-ball/play/engine";
import type { LevelId } from "../../src/arcade/types";
import { FRAME, SkilledBot } from "./beach-skilled-bot";

export const SEEDS = Array.from({ length: 40 }, (_, k) => (1001 + k * 7919) >>> 0);
export const TIMEOUT_FRAMES = 180 * 60;
export type Match = { level: LevelId; strength: Strength; helper: boolean; seed: number; won: boolean; stars: number; points: [number, number]; rally: number; seconds: number; timeout: boolean; score: number };

export function playSkilled(level: LevelId, strength: Strength, helper: boolean, seed: number, watch?: (s: BeachPlayState, bot: SkilledBot) => void): Match {
  let s = createBeachPlay(level, seed, helper, "solo", strength);
  const bot = new SkilledBot(s);
  s = beachPlayReduce(s, { type: "down", id: 1, x: MID_X, y: PADDLE_Y[0] });
  let frames = 0;
  while (s.phase === "play" && frames < TIMEOUT_FRAMES) {
    for (const input of bot.act(s)) s = beachPlayReduce(s, input);
    s = beachPlayStep(s, { type: "tick" }, FRAME);
    watch?.(s, bot);
    frames++;
  }
  const timeout = s.phase === "play";
  for (let i = 0; i < 2 && s.phase === "celebrate"; i++) s = beachPlayStep(s, { type: "tick" }, 1);
  const r = beachPlayResult(s);
  return { level, strength, helper, seed, won: r?.outcome === "cleared", stars: r?.stars ?? 0, points: [...s.points], rally: s.ballRally, seconds: s.tick / TICKS_PER_SECOND, timeout, score: s.score };
}
