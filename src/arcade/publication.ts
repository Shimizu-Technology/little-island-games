import type { Lives } from "./lives";
import { runLearning, runSpeed, type RunState } from "./games/lagoon-run/engine";
function hearts(lives: Lives): Lives { "worklet"; return { ...lives, invulnerable: 0 }; }
export function runHud(s: RunState) {
  "worklet";
  const learn = runLearning(s);
  const approaching = s.rows.filter(r => !r.passed).sort((a, b) => b.z-a.z)[0];
  const next = learn ? approaching?.fact : undefined;
  return { level: s.level === "endless" ? "endless" as const : { target: s.level.target }, passed: s.passed, score: s.score, lives: hearts(s.lives), helped: s.helped, status: s.status, event: s.event, cue: s.cue, poseLane: s.lives.hearts ? 0 : s.poseLane, next,
    learned:s.learned, teaching:approaching?.action === "idle" ? approaching.shellLane < s.lane ? "left" : "right" : approaching?.action??"idle", powers:{magnet:Math.ceil(s.magnet),kite:Math.ceil(s.kite),sandals:Math.ceil(s.sandals),shield:s.shield?1:0}, powerEvent:s.powerEvent,lastPower:s.lastPower, warning:!learn&&approaching&&(1-approaching.z)/runSpeed(s)<1.1?approaching.kind:"none",
    spec: s.rows.map(r => ({ kind: r.kind, secondKind: r.secondKind, third: r.third, surface:r.surface, power:r.power, choices: learn ? r.fact.choices : [] })) };
}
export type ScrollHud = ReturnType<typeof runHud>;
