import { createReef3D, reduceReef3D, reef3DResult } from "../src/arcade/games/reef-builder/play/engine3d";
import { showReef3DFit } from "../src/arcade/games/reef-builder/play/hint";
import { provedReef } from "../src/arcade/games/reef-builder/play/proved";
import { reefSeal, type ReefRecord } from "../src/state/reefRecords";
import type { Save } from "../src/state/validation";

export function reefBeforeWin(save: Save, learner: string) {
  const level = "w1-4";
  let state = createReef3D(level, provedReef.levels[level][0], false);
  for (let i = 0; i < 120; i++) {
    const move = showReef3DFit(state);
    if (!move) break;
    const next = reduceReef3D(state, { type: "place", ...move });
    const result = reef3DResult(next);
    if (result?.cleared) {
      const record = { version: 1, learner, round: "reef-checkpoint-win", level, helped: false, seal: reefSeal(save, learner), state } satisfies ReefRecord;
      return { record, move, result };
    }
    if (next.status !== "playing") break;
    state = next;
  }
  throw new Error("The proved Reef seed did not reach its last drop");
}
