/**
 * The hub's round cover (#675) for Reef Builder 3D: while a 3D round's code loads, its Suspense fallback asks the screen
 * to keep the view the round started from (`FirstFrameWait`), so the first round never shows a bare frame. The store and
 * board stand in, and draw no GL surface, so the only hold asked for is the fallback's.
 */
import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const gate = vi.hoisted(() => ({ open: null as null | (() => void) }));
vi.mock("../src/arcade/games/reef-builder/play/RoundStore", async () => {
  await new Promise<void>((resolve) => { gate.open = resolve; });
  return { ReefRoundStore: ({ board }: { board: (reads: object) => React.ReactNode }) => <>{board({})}</> };
});
vi.mock("../src/arcade/games/reef-builder/play/Board3D", () => ({ ReefBoard3D: () => "board" }));

const { FirstFrame } = await import("../src/arcade/kit3d/firstFrame");
const { reef3DRound } = await import("../src/arcade/games/reef-builder/play/Round3D");

beforeEach(() => { vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true); });
afterEach(() => { vi.unstubAllGlobals(); });

it("holds the round's first picture while its 3D code loads, and lets go as the board takes over", async () => {
  const released = vi.fn();
  const hold = vi.fn(() => released);
  const round = { level: "endless", seed: 7 } as unknown as Parameters<typeof reef3DRound>[0];
  let root!: TestRenderer.ReactTestRenderer;
  await act(async () => { root = TestRenderer.create(<FirstFrame.Provider value={hold}>{reef3DRound(round)}</FirstFrame.Provider>); });
  // The code is still loading: the fallback has asked the screen to wait, and nothing is drawn.
  expect(hold).toHaveBeenCalledTimes(1);
  expect(released).not.toHaveBeenCalled();
  expect(root.toJSON()).toBeNull();
  await vi.waitFor(() => expect(gate.open).not.toBeNull());
  await act(async () => { gate.open!(); await new Promise((r) => setTimeout(r, 0)); });
  // The board replaced the fallback: the fallback's hold has gone (the board's own GL surface asks for its own).
  await vi.waitFor(() => expect(root.toJSON()).toBe("board"));
  expect(released).toHaveBeenCalledTimes(1);
  await act(async () => { root.unmount(); });
});
