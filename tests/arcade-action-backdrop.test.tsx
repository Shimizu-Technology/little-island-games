/**
 * The level map's backdrop for Palm Patrol and Beach Ball (src/arcade/action/Art.tsx). BB1.25 retired Beach Ball's
 * 2D game, its pictures and tests/beach-ball-premium.test.tsx; this keeps that file's check that Palm Patrol's
 * grove backdrop still draws as before, and adds the same for Beach Ball's cove.
 */
import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, expect, it, vi } from "vitest";
import { Scene } from "../src/arcade/action/Art";

vi.mock("react-native-svg", () => ({
  default: "Svg", Circle: "Circle", Defs: "Defs", Ellipse: "Ellipse", G: "G",
  LinearGradient: "LinearGradient", Path: "Path", Rect: "Rect", Stop: "Stop",
}));

let tree: ReactTestRenderer | undefined;
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
  vi.unstubAllGlobals();
});

async function draw(element: React.ReactElement) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  await act(async () => { tree = create(element); });
  return tree!;
}

it("draws Palm Patrol's grove backdrop as before", async () => {
  const root = (await draw(<Scene palm world="w3" width={700} height={430} />)).root;
  expect(root.find(node => String(node.type) === "Svg").props.preserveAspectRatio).toBe("xMidYMid slice");
  expect(root.findAll(node => String(node.type) === "Path" && node.props.fill === "#FFF2CB")).toHaveLength(5);
});

it("draws Beach Ball's cove backdrop with no court, ball or paddle on it", async () => {
  const root = (await draw(<Scene palm={false} world="w1" width={700} height={430} />)).root;
  expect(root.find(node => String(node.type) === "Svg").props.preserveAspectRatio).toBe("xMidYMid slice");
  expect(root.findAll(node => String(node.type) === "Image")).toHaveLength(0);
  expect(root.findAll(node => String(node.type) === "Path" && node.props.fill === "#FFF2CB")).toHaveLength(0);
});
