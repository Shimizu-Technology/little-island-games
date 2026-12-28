/**
 * The hub's round cover (#675) for Reef Builder 3D: while a 3D round's code loads, its Suspense fallback asks the screen
 * to keep the view the round started from (`FirstFrameWait`), so the first round never shows a bare frame. The round
 * loads in two steps (the store's reads, then the board inside them), each held back here by its own gate. The board
 * stands in for the real one: as the real board's GL surface does, it asks for its own hold as it first commits and lets
 * go once its first frame is sent.
 */
import React, { useContext, useLayoutEffect } from "react";
import TestRenderer, { act } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const gate = vi.hoisted(() => ({ store: null as null | (() => void), board: null as null | (() => void), frame: null as null | (() => void) }));
vi.mock("../src/arcade/games/reef-builder/play/RoundStore", async () => {
  await new Promise<void>((resolve) => { gate.store = resolve; });
  return { ReefRoundStore: ({ board }: { board: (reads: object) => React.ReactNode }) => <>{board({})}</> };
});
vi.mock("../src/arcade/games/reef-builder/play/Board3D", async () => {
  await new Promise<void>((resolve) => { gate.board = resolve; });
  const { FirstFrame } = await import("../src/arcade/kit3d/firstFrame");
  return {
    ReefBoard3D: function Board() {
      const hold = useContext(FirstFrame);
      useLayoutEffect(() => { gate.frame = hold ? hold() : null; }, [hold]);
      return "board";
    },
  };
});

const { FirstFrame } = await import("../src/arcade/kit3d/firstFrame");
const { reef3DRound } = await import("../src/arcade/games/reef-builder/play/Round3D");

beforeEach(() => { vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true); });
afterEach(() => { vi.unstubAllGlobals(); });

it("holds the round's first picture through both loads, and hands the hold to the board until its first frame", async () => {
  // The screen's view of it, as ArcadeScreen's `firstFrame` keeps it: how many holds are out, and, a microtask after
  // the last one lets go, whether none was asked for again in between (the screen would then reveal the round).
  let holding = 0, fewest = Infinity, sent = false;
  const revealed: string[] = [];
  const hold = vi.fn(() => {
    holding++;
    let done = false;
    return () => {
      if (done) return;
      done = true;
      holding--;
      if (!holding) queueMicrotask(() => { if (!holding) revealed.push(sent ? "after the first frame" : "before the first frame"); });
    };
  });
  const watch = () => { fewest = Math.min(fewest, holding); };
  const round = { level: "endless", seed: 7 } as unknown as Parameters<typeof reef3DRound>[0];
  let root!: TestRenderer.ReactTestRenderer;
  await act(async () => { root = TestRenderer.create(<FirstFrame.Provider value={hold}>{reef3DRound(round)}</FirstFrame.Provider>); });
  // The store's reads are still loading: the fallback has asked the screen to wait, and nothing is drawn.
  expect(hold).toHaveBeenCalledTimes(1);
  expect(holding).toBe(1);
  expect(root.toJSON()).toBeNull();
  watch();
  // The reads load; the board's code is still to come: the fallback still holds.
  await vi.waitFor(() => expect(gate.store).not.toBeNull());
  await act(async () => { gate.store!(); await new Promise((r) => setTimeout(r, 0)); });
  expect(root.toJSON()).toBeNull();
  expect(holding).toBe(1);
  watch();
  // The board loads and commits: in that same commit the fallback lets go and the board asks, so a hold is out still.
  await vi.waitFor(() => expect(gate.board).not.toBeNull());
  await act(async () => { gate.board!(); await new Promise((r) => setTimeout(r, 0)); });
  await vi.waitFor(() => expect(root.toJSON()).toBe("board"));
  expect(hold).toHaveBeenCalledTimes(2);
  expect(holding).toBe(1);
  watch();
  expect(fewest).toBe(1);
  // Through both loads and the handoff, the screen never found nothing holding.
  expect(revealed).toEqual([]);
  // The board's first frame is sent: the round shows, and only now.
  sent = true;
  await act(async () => { gate.frame!(); });
  expect(holding).toBe(0);
  expect(revealed).toEqual(["after the first frame"]);
  await act(async () => { root.unmount(); });
});
