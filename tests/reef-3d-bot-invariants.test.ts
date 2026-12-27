/**
 * RB1.08 (#582) tests: Pause invariance, Helper toggle invariance, and deliberately broken-engine guards.
 *
 * Covers:
 * - Pause invariance across Worlds (including mid-tide hold & wash, mid-clear, win ending, and
 *   out-of-hearts hold & settle timers), Free Play (including Finish during clear-in-flight),
 *   and Make Ten — checking deep equality on final state, score, stars, fish, tides, record fields,
 *   and timeline event timestamps.
 * - Helper switched on at start, middle, and end keeps the round finishable and sets `helped: true`;
 *   turning Helper off with 3+ tides ends the round at once out of hearts; Make Ten (no hearts)
 *   stays playing with 0 hearts and `helped: true`.
 * - Deliberately broken engines (lines never clear, occupied space allowed, `helped` never set,
 *   Make Ten past-ten drop placed, pausing shifts a timer) each make checks fail loudly with a
 *   clear message.
 */
import { describe, expect, it } from "vitest";
import {
  buildBotRuntimeScript,
  checkReef3DEngineGuards,
  checkReef3DHelperInvariance,
  checkReef3DPauseInvariance,
  playReef3DBotRound,
  realReef3DEngine,
  type Reef3DBotEngine,
  type RuntimeScriptStep,
} from "../src/arcade/games/reef-builder/play/bot";
import { BOARD_CELLS, BOARD_SIZE, POLYP_INDEX } from "../src/arcade/games/reef-builder/play/corals";
import {
  createReef3D,
  createReef3DRuntime,
  REEF_3D_CLEAR_MS,
  REEF_3D_OVER_HOLD_MS,
  REEF_3D_OVER_SETTLE_MS,
  REEF_3D_TIDE_HOLD_MS,
  REEF_3D_TIDE_WASH_MS,
  reduceReef3DRuntime,
  stepReef3DRuntime,
  type Reef3DRuntime,
} from "../src/arcade/games/reef-builder/play/engine3d";
import { validReef3DState, type Reef3DState, type Reef3DTrayPiece } from "../src/arcade/games/reef-builder/play/state";

/**
 * Builds a deterministic script that forces a real tide (hold + wash) in a world round,
 * then finishes the round with the bot, so Pause invariance explicitly exercises both
 * mid-tide phases as well as mid-clear and win ending timers.
 */
function buildForcedTideAndWinScript(): {
  readonly startRuntime: Reef3DRuntime;
  readonly script: RuntimeScriptStep[];
} {
  // Craft a valid playing board where placing slot 0 (Polyp) leaves slot 1 (Brain 2x3) unplaceable -> real tide!
  const base = createReef3D("w3-8", 404, false);
  const board = Array<number>(BOARD_CELLS).fill(0);
  const appearance = Array<number>(BOARD_CELLS).fill(-1);
  // Checkerboard leaves zero 2x3 spots and zero complete lines
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if ((r + c) % 2 === 0) {
        board[r * BOARD_SIZE + c] = 1;
        appearance[r * BOARD_SIZE + c] = 1;
      }
    }
  }
  const round: Reef3DState = {
    ...base,
    board,
    appearance,
    fish: [0],
    pieces: [
      { shape: POLYP_INDEX, value: 1, color: 1, source: "dealt" },
      { shape: 13, value: 1, color: 2, source: "dealt" }, // Brain 2x3 (cannot fit on checkerboard!)
      null,
    ],
  };
  expect(validReef3DState(round)).toBe(true);

  const startRuntime: Reef3DRuntime = {
    ...createReef3DRuntime("w3-8", 404, false),
    round,
  };

  // Placing Polyp at (0, 1) completes zero lines and leaves only Brain 2x3 which fits nowhere -> triggers tide!
  const script: RuntimeScriptStep[] = [
    { type: "place", slot: 0, row: 0, col: 1 },
    { type: "step", ms: REEF_3D_TIDE_HOLD_MS },
    { type: "step", ms: REEF_3D_TIDE_WASH_MS },
  ];

  return { startRuntime, script };
}

describe("RB1.08 Pause invariance across Worlds, Free Play and Make Ten", () => {
  it("preserves exact final state, score, stars, fish, tides, record fields and event times across Worlds, Free Play and Make Ten", () => {
    // 1. World 1 (between drops, mid-clear, win ending timer)
    const w1Script = buildBotRuntimeScript("w1-1", 101, false);
    const w1Report = checkReef3DPauseInvariance("w1-1", 101, false, w1Script, 735);
    expect(w1Report.ok, w1Report.problems.join("; ")).toBe(true);

    // 2. Rocky World 6 (rocks + clears + win ending timer)
    const w6Script = buildBotRuntimeScript("w6-8", 1015568748, false);
    const w6Report = checkReef3DPauseInvariance("w6-8", 1015568748, false, w6Script, 1234);
    expect(w6Report.ok, w6Report.problems.join("; ")).toBe(true);

    // 3. Free Play including Finish while a clear is in flight
    const fpScript = buildBotRuntimeScript("endless", 505, false, {
      stopAtLines: 3,
      finishEndless: true,
    });
    expect(fpScript.some((s) => s.type === "finish")).toBe(true);
    const fpReport = checkReef3DPauseInvariance("endless", 505, false, fpScript, 610);
    expect(fpReport.ok, fpReport.problems.join("; ")).toBe(true);

    // 4. Make Ten Reef (number clears, fish, win ending timer)
    const mtScript = buildBotRuntimeScript("learn-4", 303, false);
    const mtReport = checkReef3DPauseInvariance("learn-4", 303, false, mtScript, 888);
    expect(mtReport.ok, mtReport.problems.join("; ")).toBe(true);
  });

  it("preserves exact deep equality when paused mid-tide (both hold and wash) and during out-of-hearts ending timers", () => {
    const { startRuntime, script } = buildForcedTideAndWinScript();

    // Custom start engine returning the crafted checkerboard reef so checkReef3DPauseInvariance drives it cleanly.
    const tideEngine: Reef3DBotEngine = {
      ...realReef3DEngine,
      createRuntime: () => startRuntime,
    };

    // Verify a real tide actually occurs on step 0!
    const afterDrop = reduceReef3DRuntime(startRuntime, script[0]);
    expect(afterDrop.state.timeline.stage.kind).toBe("tide");
    expect(afterDrop.state.round.tides).toBe(1);

    const tideReport = checkReef3DPauseInvariance("w3-8", 404, false, script, 900, tideEngine);
    expect(tideReport.ok, tideReport.problems.join("; ")).toBe(true);

    // N4: Bot-played full round that goes through a forced tide AND then finishes to cleared with the bot!
    const fullAfterTideScript = buildBotRuntimeScript("w3-8", 404, false, {}, tideEngine);
    expect(fullAfterTideScript.length).toBeGreaterThan(10);
    const playedTideReport = checkReef3DPauseInvariance("w3-8", 404, false, fullAfterTideScript, 640, tideEngine);
    expect(playedTideReport.ok, playedTideReport.problems.join("; ")).toBe(true);

    // Confirm a broken engine that resets hearts on Resume is caught loudly on this bot-played forced-tide round!
    const resetHeartsOnResumeEngine: Reef3DBotEngine = {
      ...tideEngine,
      reduceRuntime: (rt, input) => {
        const out = tideEngine.reduceRuntime(rt, input);
        if (input.type === "resume" && out.state.round.tides > 0) {
          return {
            ...out,
            state: {
              ...out.state,
              round: { ...out.state.round, hearts: out.state.round.rules.hearts },
            },
          };
        }
        return out;
      },
    };
    const brokenHeartReport = checkReef3DPauseInvariance(
      "w3-8",
      404,
      false,
      fullAfterTideScript,
      640,
      resetHeartsOnResumeEngine,
    );
    expect(brokenHeartReport.ok).toBe(false);
    expect(brokenHeartReport.problems.some((p) => /Final round state diverged|validReef3DState/i.test(p))).toBe(true);

    // Out-of-hearts ending (1 heart left -> 0.6 s hold + 1.0 s calm settle): pause inside BOTH hold and settle!
    const lastHeartRuntime: Reef3DRuntime = {
      ...startRuntime,
      round: { ...startRuntime.round, hearts: 1, tides: 2 },
    };
    expect(validReef3DState(lastHeartRuntime.round)).toBe(true);
    const overEngine: Reef3DBotEngine = {
      ...realReef3DEngine,
      createRuntime: () => lastHeartRuntime,
    };
    const overScript: RuntimeScriptStep[] = [
      { type: "place", slot: 0, row: 0, col: 1 },
      { type: "step", ms: REEF_3D_OVER_HOLD_MS },
      { type: "step", ms: REEF_3D_OVER_SETTLE_MS },
    ];
    const afterOverDrop = reduceReef3DRuntime(lastHeartRuntime, overScript[0]);
    expect(afterOverDrop.state.timeline.stage.kind).toBe("ending");
    expect(afterOverDrop.state.round.status).toBe("over");

    const overReport = checkReef3DPauseInvariance("w3-1", 404, false, overScript, 1500, overEngine);
    expect(overReport.ok, overReport.problems.join("; ")).toBe(true);

    // Free Play Finish mid-clear: force a clear then immediately Finish, and pause mid-clear ending!
    const fpClearBase = createReef3D("endless", 808, false);
    const fpBoard = Array<number>(BOARD_CELLS).fill(0);
    const fpApp = Array<number>(BOARD_CELLS).fill(-1);
    for (let c = 0; c < 7; c++) {
      fpBoard[c] = 1;
      fpApp[c] = 1;
    }
    const polyp: Reef3DTrayPiece = { shape: POLYP_INDEX, value: 1, color: 1, source: "dealt" };
    const fpClearRuntime: Reef3DRuntime = {
      ...createReef3DRuntime("endless", 808, false),
      round: { ...fpClearBase, board: fpBoard, appearance: fpApp, pieces: [polyp, polyp, polyp] },
    };
    expect(validReef3DState(fpClearRuntime.round)).toBe(true);
    const fpClearEngine: Reef3DBotEngine = {
      ...realReef3DEngine,
      createRuntime: () => fpClearRuntime,
    };
    const fpFinishMidClearScript: RuntimeScriptStep[] = [
      { type: "place", slot: 0, row: 0, col: 7 }, // clears row 0 (starts clear animation)
      { type: "finish" }, // enters clear-in-flight stopped ending!
      { type: "step", ms: REEF_3D_CLEAR_MS },
    ];
    const fpClearReport = checkReef3DPauseInvariance("endless", 808, false, fpFinishMidClearScript, 400, fpClearEngine);
    expect(fpClearReport.ok, fpClearReport.problems.join("; ")).toBe(true);
  });
});

describe("RB1.08 Helper toggle invariance", () => {
  it("keeps Worlds, Free Play and Make Ten finishable with helped=true when toggled at start, middle, and end", () => {
    for (const levelId of ["w1-1", "w4-1", "w6-8", "endless", "learn-1", "learn-5"] as const) {
      const report = checkReef3DHelperInvariance(levelId, 1015568748);
      expect(report.ok, `${levelId}: ${report.problems.join("; ")}`).toBe(true);
    }
  });

  it("turning Helper off with 3 or more tides ends hearted rounds at once (both live and via Pause), while Make Ten stays playing", () => {
    // Live runtime check: Helper on with 3 tides spent -> turning off enters 1.6 s out-of-hearts ending at once.
    const baseRt = createReef3DRuntime("w2-3", 77, true);
    const threeTidesRt: Reef3DRuntime = {
      ...baseRt,
      round: { ...baseRt.round, tides: 3, hearts: 2, helper: true, helped: true },
    };
    expect(validReef3DState(threeTidesRt.round)).toBe(true);

    const offLive = reduceReef3DRuntime(threeTidesRt, { type: "helper", enabled: false });
    expect(offLive.state.round.status).toBe("over");
    expect(offLive.state.round.hearts).toBe(0);
    expect(offLive.state.round.helped).toBe(true);
    expect(offLive.state.timeline.stage.kind).toBe("ending");

    // Paused runtime check: turning Helper off from Pause with 3 tides marks round over and starts 1.6 s ending on Resume.
    const paused = reduceReef3DRuntime(threeTidesRt, { type: "pause" }).state;
    const offPaused = reduceReef3DRuntime(paused, { type: "helper", enabled: false }).state;
    expect(offPaused.round.status).toBe("over");
    expect(offPaused.round.hearts).toBe(0);
    expect(offPaused.round.helped).toBe(true);
    expect(offPaused.timeline.pendingOver).toBe(true);
    const resumed = reduceReef3DRuntime(offPaused, { type: "resume" });
    expect(resumed.state.timeline.stage.kind).toBe("ending");
    expect(resumed.events.some((e) => e.kind === "ending-start" && e.reason === "over")).toBe(true);
    const done = stepReef3DRuntime(resumed.state, REEF_3D_OVER_HOLD_MS + REEF_3D_OVER_SETTLE_MS);
    expect(done.events.some((e) => e.kind === "result-ready" && e.result.stars === 0)).toBe(true);

    // Make Ten has no hearts: toggling Helper off after 3 tides never ends the round.
    const mtRt = createReef3DRuntime("learn-3", 77, true);
    const mtThreeTides: Reef3DRuntime = {
      ...mtRt,
      round: { ...mtRt.round, tides: 3, hearts: 0, helper: true, helped: true },
    };
    expect(validReef3DState(mtThreeTides.round)).toBe(true);
    const mtOff = reduceReef3DRuntime(mtThreeTides, { type: "helper", enabled: false }).state;
    expect(mtOff.round.status).toBe("playing");
    expect(mtOff.round.hearts).toBe(0);
    expect(mtOff.round.helped).toBe(true);
  });
});

describe("RB1.08 deliberately broken-engine guards fail loudly", () => {
  it("passes cleanly on the real pure engine", () => {
    const report = checkReef3DEngineGuards(realReef3DEngine);
    expect(report.ok, report.problems.join("; ")).toBe(true);
  });

  it("1. fails loudly when lines never clear", () => {
    const noClearEngine: Reef3DBotEngine = {
      ...realReef3DEngine,
      clear: () => ({ rows: [], cols: [], count: 0, cells: [], freedFish: [] }),
      reduce: (state, input) => {
        if (input.type !== "place") return realReef3DEngine.reduce(state, input);
        const piece = state.pieces[input.slot];
        if (!piece) return state;
        const preview = realReef3DEngine.preview(state, piece, input.row, input.col, false);
        if (!preview) return state;
        // Deliberately write placed cells WITHOUT clearing complete lines!
        const board = [...state.board];
        const appearance = [...state.appearance];
        for (const idx of preview.cells) {
          board[idx] = piece.value;
          appearance[idx] = piece.color;
        }
        return {
          ...state,
          board,
          appearance,
          pieces: state.pieces.map((p, i) => (i === input.slot ? null : p)),
          moves: state.moves + 1,
        };
      },
    };

    const guardReport = checkReef3DEngineGuards(noClearEngine);
    expect(guardReport.ok).toBe(false);
    expect(guardReport.problems.some((p) => /did not clear|0 cleared lines/i.test(p))).toBe(true);

    // Also caught loudly when playing a real round with the bot!
    const botRun = playReef3DBotRound(createReef3D("w1-1", 101, false), { maxMoves: 40 }, noClearEngine);
    expect(botRun.ok).toBe(false);
    expect(botRun.problems.some((p) => /failed to clear|validation|did not finish/i.test(p))).toBe(true);
  });

  it("2. fails loudly when a placement onto an occupied space is allowed", () => {
    const overwriteEngine: Reef3DBotEngine = {
      ...realReef3DEngine,
      preview: (state, piece, row, col, helperOverride) => {
        const normal = realReef3DEngine.preview(state, piece, row, col, helperOverride);
        if (normal) return normal;
        // Deliberately allow overwriting an occupied single cell!
        if (row >= 0 && row < BOARD_SIZE && col >= 0 && col < BOARD_SIZE) {
          const idx = row * BOARD_SIZE + col;
          const nextBoard = [...state.board];
          const nextAppearance = [...state.appearance];
          nextBoard[idx] = piece.value;
          nextAppearance[idx] = piece.color;
          return {
            row,
            col,
            forgiven: false,
            cells: [idx],
            clear: { rows: [], cols: [], count: 0, cells: [], freedFish: [] },
            cleanReef: false,
            nextStreak: 0,
            nextEmptyDrops: 0,
            points: 10,
            nextBoard,
            nextAppearance,
            nextFish: [...state.fish],
          };
        }
        return null;
      },
      reduce: (state, input) => {
        const normal = realReef3DEngine.reduce(state, input);
        if (normal !== state || input.type !== "place") return normal;
        const piece = state.pieces[input.slot];
        if (!piece) return state;
        const idx = input.row * BOARD_SIZE + input.col;
        const board = [...state.board];
        board[idx] = piece.value;
        return { ...state, board, moves: state.moves + 1 };
      },
    };

    const guardReport = checkReef3DEngineGuards(overwriteEngine);
    expect(guardReport.ok).toBe(false);
    expect(guardReport.problems.some((p) => /occupied coral space|rock space/i.test(p))).toBe(true);
  });

  it("3. fails loudly when helped is never set by a Helper toggle", () => {
    const unhelpedToggleEngine: Reef3DBotEngine = {
      ...realReef3DEngine,
      reduce: (state, input) => {
        const next = realReef3DEngine.reduce(state, input);
        if (input.type === "helper") {
          return { ...next, helped: false };
        }
        return next;
      },
    };

    const guardReport = checkReef3DEngineGuards(unhelpedToggleEngine);
    expect(guardReport.ok).toBe(false);
    expect(guardReport.problems.some((p) => /failed to latch helped=true/i.test(p))).toBe(true);

    const helperReport = checkReef3DHelperInvariance("w1-1", 101, unhelpedToggleEngine);
    expect(helperReport.ok).toBe(false);
    expect(helperReport.problems.some((p) => /helped flag was NOT set/i.test(p))).toBe(true);
  });

  it("4. fails loudly when a Make Ten past-ten drop is placed instead of refused", () => {
    const pastTenAllowedEngine: Reef3DBotEngine = {
      ...realReef3DEngine,
      reduce: (state, input) => {
        if (input.type === "place" && state.rules.targetSum !== undefined) {
          const piece = state.pieces[input.slot];
          if (piece) {
            const idx = input.row * BOARD_SIZE + input.col;
            if (state.board[idx] === 0) {
              // Deliberately place even when row/col sum exceeds 10!
              const board = [...state.board];
              const appearance = [...state.appearance];
              board[idx] = piece.value;
              appearance[idx] = piece.color;
              return {
                ...state,
                board,
                appearance,
                pieces: state.pieces.map((p, i) => (i === input.slot ? null : p)),
                moves: state.moves + 1,
              };
            }
          }
        }
        return realReef3DEngine.reduce(state, input);
      },
    };

    const guardReport = checkReef3DEngineGuards(pastTenAllowedEngine);
    expect(guardReport.ok).toBe(false);
    expect(guardReport.problems.some((p) => /past-ten drop .* was placed/i.test(p))).toBe(true);
  });

  it("5. fails loudly when pausing shifts a timer", () => {
    const leakyPauseEngine: Reef3DBotEngine = {
      ...realReef3DEngine,
      stepRuntime: (runtime, ms) => {
        const normal = realReef3DEngine.stepRuntime(runtime, ms);
        if (runtime.timeline.paused && ms > 0) {
          // Deliberately leak 1 ms into playTimeMs while paused!
          return {
            ...normal,
            state: {
              ...normal.state,
              timeline: {
                ...normal.state.timeline,
                playTimeMs: normal.state.timeline.playTimeMs + 1,
              },
            },
          };
        }
        return normal;
      },
      reduceRuntime: (runtime, input) => {
        if (input.type === "step" && runtime.timeline.paused && input.ms > 0) {
          const normal = realReef3DEngine.reduceRuntime(runtime, input);
          return {
            ...normal,
            state: {
              ...normal.state,
              timeline: {
                ...normal.state.timeline,
                playTimeMs: normal.state.timeline.playTimeMs + 1,
              },
            },
          };
        }
        return realReef3DEngine.reduceRuntime(runtime, input);
      },
    };

    const script = buildBotRuntimeScript("w1-1", 101, false);
    const pauseReport = checkReef3DPauseInvariance("w1-1", 101, false, script, 500, leakyPauseEngine);
    expect(pauseReport.ok).toBe(false);
    expect(pauseReport.problems.some((p) => /Pause shifted playTimeMs/i.test(p))).toBe(true);

    const guardReport = checkReef3DEngineGuards(leakyPauseEngine);
    expect(guardReport.ok).toBe(false);
    expect(guardReport.problems.some((p) => /Broken engine \(pause\)/i.test(p))).toBe(true);
  });
});
