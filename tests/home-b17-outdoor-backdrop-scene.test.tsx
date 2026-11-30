import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SceneView } from "../src/home/runtime/SceneView";
import { locationBuilding } from "../src/home/camera";
import { locationIds } from "../src/home/catalogMore";
import { guamPlaceIds } from "../src/home/locations";
import { starterHome } from "../src/home/model";
import { buildScene } from "../src/home/scene/graph";
import { OUTDOOR_EXTENT } from "../src/home/art/OutdoorBackdrop";
import { fitCamera } from "../src/home/runtime/CameraController";
import { emptyRestingFlags, emptyRestingMotion } from "../src/home/runtime/restingState";

const flat = (style: any): any =>
  Array.isArray(style) ? Object.assign({}, ...style.map(flat)) : style ?? {};

vi.mock("react-native", () => ({
  View: "View",
  Text: "Text",
  Pressable: "Pressable",
  Image: "Image",
  Platform: { OS: "ios" },
  StyleSheet: {
    absoluteFill: { position: "absolute", left: 0, top: 0, right: 0, bottom: 0 },
    create: (s: unknown) => s,
    flatten: (s: unknown) => flat(s),
  },
}));
vi.mock("react-native-gesture-handler", () => ({
  GestureDetector: "GestureDetector",
}));
vi.mock("react-native-svg", () =>
  Object.fromEntries(
    ["G", "Circle", "Ellipse", "Line", "Rect", "Path", "Defs", "ClipPath", "Mask", "Pattern", "LinearGradient", "RadialGradient", "Stop", "Image", "Text"]
      .map((k) => [k, k])
      .concat([["default", "Svg"]])
  )
);
vi.mock("react-native-reanimated", () => ({
  default: { View: "AnimatedView", createAnimatedComponent: (c: unknown) => c },
  Easing: { sin: "sin", inOut: (v: unknown) => v, linear: (v: number) => v },
  useSharedValue: (initial: unknown) =>
    React.useRef({
      value: initial,
      get() {
        return this.value;
      },
      set(next: unknown) {
        this.value = typeof next === "function" ? (next as (c: unknown) => unknown)(this.value) : next;
      },
    }).current,
  useDerivedValue: (fn: () => unknown) => ({ value: fn() }),
  useAnimatedStyle: (fn: () => unknown) => fn(),
  useAnimatedReaction: () => {},
  withTiming: (v: unknown) => v,
  cancelAnimation: () => {},
  runOnJS: (fn: unknown) => fn,
}));
vi.mock("../src/home/runtime/DragOverlay", () => ({ DragOverlay: () => null }));
vi.mock("../src/home/runtime/EntityArt", () => ({
  EntityArt: () => null,
  artFrame: () => ({ left: -30, top: -60, width: 60, height: 60 }),
}));
vi.mock("../src/home/runtime/WeatherOverlay", () => ({ WeatherOverlay: () => null }));

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

let tree: TestRenderer.ReactTestRenderer | undefined;

afterEach(async () => {
  if (tree) await act(async () => tree!.unmount());
  tree = undefined;
});

function makeInteraction(camera: ReturnType<typeof fitCamera>) {
  return {
    camera: { value: camera, get: () => camera },
    slots: { value: [{ id: "" }, { id: "" }], get: () => [{ id: "" }, { id: "" }] },
    restingFlags: { value: emptyRestingFlags() },
    restingMotion: { value: emptyRestingMotion() },
    acknowledgeLayout: () => {},
    gesture: {},
  } as any;
}

describe("Build 17 — SceneView OutdoorBackdrop & Unified Atmosphere Integration", () => {
  it("renders OutdoorBackdrop, OutdoorEdgeBlend, and single unified extended AtmosphereLighting for every Guam outdoor place across Day/Sunset/Night", async () => {
    const viewport = { width: 390, height: 569 };
    for (const place of guamPlaceIds) {
      for (const timeOfDay of ["day", "sunset", "night"] as const) {
        const state = starterHome();
        state.current = place;
        state.atmosphere = { timeOfDay, weather: "clear" };
        const building = locationBuilding(locationIds.indexOf(place), false);
        const scene = buildScene(state);
        const interaction = makeInteraction(fitCamera(viewport, building));

        await act(async () => {
          tree = TestRenderer.create(
            <SceneView
              state={state}
              scene={scene}
              building={building}
              viewport={viewport}
              interaction={interaction}
              pickups={[undefined, undefined]}
              reduced
              reactions={{}}
              sleeping={{}}
              liveRoom={place}
              onNode={() => {}}
              onSelect={() => {}}
              onMove={() => {}}
            />
          );
        });

        expect(tree!.root.findAllByProps({ testID: `outdoor-backdrop-${place}` })).toHaveLength(1);
        expect(tree!.root.findAllByProps({ testID: `outdoor-edge-blend-${place}` })).toHaveLength(1);

        // Exactly ONE lighting container covering OUTDOOR_EXTENT (zero double-tinting of the middle 800×560 room).
        const lightingNodes = tree!.root.findAllByProps({ testID: `room-lighting-${timeOfDay}` });
        expect(lightingNodes).toHaveLength(1);
        expect(flat(lightingNodes[0].props.style)).toMatchObject(OUTDOOR_EXTENT);
        expect(tree!.root.findAllByProps({ testID: "outdoor-lighting-wash-sunset" })).toHaveLength(1);
        expect(tree!.root.findAllByProps({ testID: "outdoor-lighting-wash-night" })).toHaveLength(1);

        if (timeOfDay === "night" && (place === "tumon-beach" || place === "cocos-island")) {
          expect(tree!.root.findAllByProps({ testID: `bioluminescent-shimmer-${place}` })).toHaveLength(1);
        }

        await act(async () => tree!.unmount());
        tree = undefined;
      }
    }
  });

  it("does NOT render OutdoorBackdrop or OutdoorEdgeBlend for Our House", async () => {
    const viewport = { width: 390, height: 569 };
    const state = starterHome();
    state.current = "home";
    const building = locationBuilding(locationIds.indexOf("home"), false);
    const scene = buildScene(state);
    const interaction = makeInteraction(fitCamera(viewport, building));

    await act(async () => {
      tree = TestRenderer.create(
        <SceneView
          state={state}
          scene={scene}
          building={building}
          viewport={viewport}
          interaction={interaction}
          pickups={[undefined, undefined]}
          reduced
          reactions={{}}
          sleeping={{}}
          liveRoom="home"
          onNode={() => {}}
          onSelect={() => {}}
          onMove={() => {}}
        />
      );
    });

    for (const place of guamPlaceIds) {
      expect(tree!.root.findAllByProps({ testID: `outdoor-backdrop-${place}` })).toHaveLength(0);
      expect(tree!.root.findAllByProps({ testID: `outdoor-edge-blend-${place}` })).toHaveLength(0);
    }
    expect(tree!.root.findAllByProps({ testID: "outdoor-lighting-wash-sunset" })).toHaveLength(0);
    expect(tree!.root.findAllByProps({ testID: "outdoor-lighting-wash-night" })).toHaveLength(0);
  });
});
