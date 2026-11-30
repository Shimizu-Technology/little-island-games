import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HomeScreen } from "../src/home/HomeScreen";
import { HomePanels } from "../src/home/runtime/HomePanels";
import {
  cozyFocusCamera,
  cozyRoomScale,
  fitCamera,
  minCameraScale,
  zoomCamera,
  type Viewport,
} from "../src/home/runtime/CameraController";
import { OutdoorBackdrop, OutdoorEdgeBlend, OUTDOOR_EXTENT, outdoorFallbackColor } from "../src/home/art/OutdoorBackdrop";
import { AtmosphereLighting } from "../src/home/art/AtmosphereLighting";
import { useInteraction } from "../src/home/runtime/useInteraction";
import { locationBuilding, roomOrigin } from "../src/home/camera";
import { locationIds, type RoomId } from "../src/home/catalogMore";
import { guamPlaceIds } from "../src/home/locations";
import {
  homeReducer,
  instance,
  MAX_INSTANCES,
  placedInstances,
  starterHome,
  validHome,
  type HomeStateV2,
} from "../src/home/model";
import { floorPoint } from "../src/home/geometry";
import { visualBox } from "../src/home/world";
import { floatyFrame } from "../src/home/floaty";
import { buildScene } from "../src/home/scene/graph";
import { apply, resolve } from "../src/home/scene/proposal";
import { contained, translatedBounds } from "../src/home/scene/spatial";
import { anchorsFor } from "../src/home/scene/species";
import { roomToScreen } from "../src/home/scene/camera";
import { housePoint, roomPoint } from "../src/home/scene/types";
import { editHistory, type History } from "../src/home/useHomeStore";
import { isInWaterZone } from "../src/home/waterZone";

const hoisted = vi.hoisted(() => ({
  window: { width: 390, height: 844 },
  chrome: {} as any,
  panels: {} as any,
  places: {} as any,
  scene: {} as any,
  options: {} as any,
  camera: { a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0 },
  cameraCalls: [] as { to: any; door: boolean; immediate: boolean; cancel: boolean; fade: boolean }[],
  proposals: [] as any[],
  useRealInteraction: false,
  gestureHandlers: {} as Record<string, (...args: any[]) => void>,
}));

const flat = (style: any): any =>
  typeof style === "function"
    ? flat(style({ pressed: false }))
    : Array.isArray(style)
      ? Object.assign({}, ...style.map(flat))
      : style ?? {};

vi.mock("react-native", () => ({
  View: "View",
  Text: "Text",
  TextInput: "TextInput",
  Pressable: "Pressable",
  Image: "Image",
  Platform: { OS: "ios" },
  AppState: { addEventListener: () => ({ remove() {} }), currentState: "active" },
  AccessibilityInfo: { sendAccessibilityEvent() {} },
  useWindowDimensions: () => hoisted.window,
  StyleSheet: {
    absoluteFill: { position: "absolute", left: 0, top: 0, right: 0, bottom: 0 },
    create: (s: unknown) => s,
    flatten: (s: unknown) => flat(s),
  },
}));
vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}));
vi.mock("expo-router", () => ({
  router: { push: vi.fn(), replace: vi.fn(), canGoBack: () => false },
}));
vi.mock("expo-haptics", () => ({
  impactAsync: () => Promise.resolve(),
  ImpactFeedbackStyle: { Light: "light" },
}));
vi.mock("react-native-gesture-handler", () => ({
  GestureDetector: "GestureDetector",
  Gesture: {
    Manual: () => {
      const chain: Record<string, (...args: any[]) => any> = {};
      for (const name of ["onTouchesDown", "onTouchesMove", "onTouchesUp", "onTouchesCancelled"]) {
        chain[name] = (fn: (...args: any[]) => void) => {
          hoisted.gestureHandlers[name] = fn;
          return chain;
        };
      }
      return chain;
    },
    Pan: () => new Proxy({}, { get: () => () => ({}) }),
  },
}));
vi.mock("react-native-svg", () =>
  Object.fromEntries(
    ["G", "Circle", "Ellipse", "Rect", "Path", "Defs", "ClipPath", "Mask", "Pattern", "LinearGradient", "RadialGradient", "Stop", "Image", "Text"]
      .map((k) => [k, k])
      .concat([["default", "Svg"]])
  )
);
vi.mock("react-native-reanimated", () => ({
  default: { View: "AnimatedView", createAnimatedComponent: (c: unknown) => c },
  Easing: { sin: "sin", inOut: (v: unknown) => v, linear: (v: number) => v },
  ReduceMotion: { System: "system" },
  useFrameCallback: () => ({ callbackId: 1 }),
  useSharedValue: (initial: unknown) =>
    React.useRef({
      value: initial,
      get() {
        return this.value;
      },
      set(next: unknown) {
        this.value = typeof next === "function" ? (next as (c: unknown) => unknown)(this.value) : next;
      },
      modify(fn: (c: unknown) => unknown) {
        const next = fn(this.value);
        if (next !== undefined) this.value = next;
      },
    }).current,
  useAnimatedStyle: (fn: () => unknown) => ({ evaluate: fn, ...((fn() as Record<string, unknown>) ?? {}) }),
  withTiming: (v: unknown) => v,
  withRepeat: (v: unknown) => v,
  cancelAnimation: () => {},
  runOnJS: (fn: unknown) => fn,
  runOnUI: (fn: unknown) => fn,
}));
vi.mock("../src/components/motion", () => ({ useReducedMotion: () => false }));
vi.mock("../src/state/Store", () => ({
  useStore: () => ({ save: { settings: { sound: true, effects: true } }, saving: false, error: null }),
}));
vi.mock("../src/home/runtime/visibility", () => ({ useHomeVisible: () => true }));
vi.mock("../src/home/runtime/homeSound", () => ({
  useHomeFeedback: () => ({
    play: () => {},
    haptic: () => {},
    hoverTick: () => true,
    stop: () => {},
    setLive: () => {},
    silence: () => {},
    dispose: () => {},
  }),
}));
vi.mock("../src/ui/fonts", () => ({ useNunitoLoaded: () => false }));
vi.mock("../src/ui/icons", () => {
  const glyph = (name: string) => {
    const MockGlyph = () => React.createElement("Glyph", { name });
    MockGlyph.displayName = name;
    return MockGlyph;
  };
  return Object.fromEntries(
    [
      "ArrowClockwise",
      "ArrowCounterClockwise",
      "ArrowLeft",
      "CaretLeft",
      "CaretRight",
      "Check",
      "CoatHanger",
      "DotsThree",
      "PencilSimple",
      "Star",
      "Sun",
      "UsersThree",
    ].map((n) => [n, glyph(n)])
  );
});
vi.mock("../src/home/runtime/SceneView", () => ({
  SceneView: (props: any) => {
    hoisted.scene = props;
    return React.createElement("SceneView");
  },
}));
vi.mock("../src/home/runtime/HomeChrome", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/home/runtime/HomeChrome")>();
  return {
    ...actual,
    HomeChrome: (props: any) => {
      hoisted.chrome = props;
      return React.createElement(actual.HomeChrome, props);
    },
  };
});
vi.mock("../src/home/runtime/HomePanels", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/home/runtime/HomePanels")>();
  return {
    ...actual,
    HomePanels: (props: any) => {
      hoisted.panels = props;
      return React.createElement(actual.HomePanels, props);
    },
  };
});
vi.mock("../src/home/PlacesSheet", () => ({
  PlacesSheet: (props: any) => {
    hoisted.places = props;
    return React.createElement("PlacesSheet");
  },
}));
vi.mock("../src/home/runtime/FriendDrawer", () => ({ FriendDrawer: () => null }));
vi.mock("../src/home/runtime/DesignTools", () => ({ DesignTools: () => null, portraitDrawerHeightFor: () => 200 }));
vi.mock("../src/home/runtime/Destinations", () => ({ Destinations: () => null }));
vi.mock("../src/home/runtime/StagingTray", () => ({ StagingTray: () => null }));
vi.mock("../src/home/runtime/StorageTray", () => ({ StorageTray: () => null, StorageFullNote: () => null }));
vi.mock("../src/home/runtime/UndoNote", () => ({ UndoNote: () => null }));
vi.mock("../src/home/runtime/DebugOverlay", () => ({ DebugOverlay: () => null }));
vi.mock("../src/home/HomeClosetSheet", () => ({ HomeClosetSheet: () => null, closetSheetHeightRatio: () => 0.5 }));
vi.mock("../src/home/HomeBadgesSheet", () => ({ HomeBadgesSheet: () => null }));
vi.mock("../src/home/runtime/useInteraction", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/home/runtime/useInteraction")>();
  return {
    ...actual,
    useInteraction: (options: any) => {
      if (hoisted.useRealInteraction) return actual.useInteraction(options);
      hoisted.options = options;
      if (!hoisted.cameraCalls.length) hoisted.camera = options.initialCamera;
      return {
        camera: { get: () => hoisted.camera, value: hoisted.camera },
        slots: { get: () => [{}, {}], value: [{}, {}] },
        veil: { value: 0 },
        dropZones: { set: () => {} },
        roomHover: { value: null },
        drawerHover: { value: false },
        cancelAll: () => {},
        animateCamera: (to: any, door = false, immediate = false, cancel = false, fade = false) => {
          hoisted.camera = to;
          hoisted.cameraCalls.push({ to, door, immediate, cancel, fade });
        },
        animateProposal: (proposal: any) => {
          hoisted.proposals.push(proposal);
          return true;
        },
        zoomBy: (ratio: number) => {
          hoisted.camera = zoomCamera(
            hoisted.camera,
            ratio,
            options.viewport.width / 2,
            options.viewport.height / 2,
            options.viewport,
            options.building
          );
        },
        showCue: () => {},
        clearCue: () => {},
        showHint: () => {},
      };
    },
  };
});

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

let tree: TestRenderer.ReactTestRenderer | undefined;

beforeEach(() => {
  vi.stubGlobal("requestAnimationFrame", () => 1);
  vi.stubGlobal("cancelAnimationFrame", () => {});
  hoisted.window = { width: 390, height: 844 };
  hoisted.cameraCalls = [];
  hoisted.proposals = [];
  hoisted.chrome = {};
  hoisted.panels = {};
  hoisted.places = {};
  hoisted.scene = {};
  hoisted.options = {};
  hoisted.useRealInteraction = false;
  hoisted.gestureHandlers = {};
});

afterEach(async () => {
  if (tree) await act(async () => tree!.unmount());
  tree = undefined;
  vi.unstubAllGlobals();
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
});

describe("Build 16/17 — Outdoor Place Zoom-Out, Seamless Backdrop & 100% Reliable Avatar Following", () => {
  it("1A. outdoor places zoom all the way out to fitCamera on phone (390×569) and tablet (1024×700), zoom in to 1.75×, and open with balanced panoramic framing on phone", () => {
    const phone: Viewport = { width: 390, height: 569 };
    const tablet: Viewport = { width: 1024, height: 700 };

    for (const view of [phone, tablet]) {
      for (const place of guamPlaceIds) {
        const index = locationIds.indexOf(place);
        const building = locationBuilding(index, view.width / view.height > 1.8);
        const fitFloor = Math.min(view.width / 800, view.height / 560);
        const maxCeil = Math.max(fitFloor, Math.max(view.width / 800, view.height / 560) * 1.75);

        // Outdoor places can zoom all the way out to see the full 800px width (phone) or 560px height (tablet).
        expect(minCameraScale(view, building)).toBeCloseTo(fitFloor, 6);

        const fitted = fitCamera(view, building);
        expect(fitted.a).toBeCloseTo(fitFloor, 6);
        expect(fitted.tx).toBeCloseTo((view.width - 800 * fitFloor) / 2, 4);
        expect(fitted.ty).toBeCloseTo((view.height - 560 * fitFloor) / 2, 4);

        const focused = cozyFocusCamera(index, view, building, { x: 190, y: 280 });
        if (view === phone) {
          // Balanced panoramic opening framing on portrait phone: wider than Build 16's cramped cozyRoomScale (~1.02),
          // narrower than full-width fitFloor (0.4875), cleanly zoomable both ways.
          expect(focused.a).toBeGreaterThan(fitFloor);
          expect(focused.a).toBeLessThan(cozyRoomScale(view));
          expect(focused.a).toBeCloseTo(fitFloor * 1.35, 6);
        } else {
          // Tablet landscape keeps crisp cozyRoomScale while still allowing zoom-out to fitFloor.
          expect(focused.a).toBeCloseTo(cozyRoomScale(view), 6);
          expect(focused.a).toBeGreaterThanOrEqual(fitFloor);
        }

        // Aggressive zoom-out clamps smoothly to fitFloor (full scene visible!).
        let zoomedOut = focused;
        for (const ratio of [1 / 1.3, 1 / 1.3, 0.5, 0.2]) {
          zoomedOut = zoomCamera(zoomedOut, ratio, view.width / 2, view.height / 2, view, building);
        }
        expect(zoomedOut.a).toBeCloseTo(fitFloor, 6);

        // Aggressive zoom-in clamps smoothly to 1.75× max.
        let zoomedIn = focused;
        for (const ratio of [1.5, 1.5, 1.5, 1.5]) {
          zoomedIn = zoomCamera(zoomedIn, ratio, view.width / 2, view.height / 2, view, building);
        }
        expect(zoomedIn.a).toBeCloseTo(maxCeil, 6);
      }

      // Our House keeps its 2×2 dollhouse overview min scale and focused cozyRoomScale unchanged.
      const house = locationBuilding(locationIds.indexOf("home"), view.width / view.height > 1.8);
      const houseMin = Math.min(view.width / house.width, view.height / house.height);
      expect(minCameraScale(view, house)).toBeCloseTo(houseMin, 6);
      expect(fitCamera(view, house).a).toBeCloseTo(houseMin, 6);
      expect(cozyFocusCamera(0, view, house).a).toBeCloseTo(cozyRoomScale(view), 6);
    }
  });

  it("1B. HomePanels exposes Whole place outdoors and Whole house indoors; Whole place toggles wide/focused view WITHOUT entering overview so play interactions stay 100% active", async () => {
    // Direct HomePanels render: outdoors=true shows Whole place when onOverview is supplied.
    await act(async () => {
      tree = TestRenderer.create(
        <HomePanels
          outdoors
          more
          friends={false}
          bottom={76}
          scene={buildScene(starterHome())}
          onClose={() => {}}
          onFriends={() => {}}
          onZoom={() => {}}
          onBring={() => {}}
          onOverview={() => {}}
        />
      );
    });
    expect(tree!.root.findAllByProps({ accessibilityLabel: "Whole place" })).toHaveLength(1);
    expect(tree!.root.findAllByProps({ accessibilityLabel: "Whole house" })).toHaveLength(0);
    await act(async () => tree!.unmount());
    tree = undefined;

    // Indoors keeps Whole house.
    await act(async () => {
      tree = TestRenderer.create(
        <HomePanels
          outdoors={false}
          more
          friends={false}
          bottom={76}
          scene={buildScene(starterHome())}
          onClose={() => {}}
          onFriends={() => {}}
          onZoom={() => {}}
          onBring={() => {}}
          onOverview={() => {}}
        />
      );
    });
    expect(tree!.root.findAllByProps({ accessibilityLabel: "Whole house" })).toHaveLength(1);
    expect(tree!.root.findAllByProps({ accessibilityLabel: "Whole place" })).toHaveLength(0);
    await act(async () => tree!.unmount());
    tree = undefined;

    // Mounted HomeScreen in Tumon Beach with slot 0 present.
    const state = starterHome();
    state.current = "tumon-beach";
    const hero = state.rooms.home.characters.shift()!;
    hero.at = roomPoint(260, 485);
    state.rooms["tumon-beach"].characters.push(hero);

    let saved: HomeStateV2 = state;
    await act(async () => {
      tree = TestRenderer.create(
        <HomeScreen
          initialState={state}
          persist={(next) => {
            saved = next;
            return true;
          }}
        />
      );
    });

    const view = hoisted.options.viewport;
    const beachBuilding = hoisted.options.building;
    const fitScale = minCameraScale(view, beachBuilding);

    expect(hoisted.panels.outdoors).toBe(true);
    expect(typeof hoisted.panels.onOverview).toBe("function");
    expect(hoisted.panels.overview).toBe(false);
    expect(hoisted.camera.a).toBeCloseTo(fitScale * 1.35, 5);

    // Tap "Whole place" -> zooms all the way out to fitCamera, highlights Whole place, NEVER enters overview!
    await act(async () => {
      hoisted.panels.onOverview();
    });
    expect(hoisted.camera.a).toBeCloseTo(fitScale, 5);
    expect(hoisted.panels.overview).toBe(true);
    expect(hoisted.chrome.overview).toBe(false);
    expect(hoisted.options.overview).toBe(false);
    expect(hoisted.scene.liveRoom).toBe("tumon-beach");

    // While zoomed all the way out: tap-to-swim STILL works!
    hoisted.proposals = [];
    const beachOrigin = roomOrigin(locationIds.indexOf("tumon-beach"), beachBuilding);
    const wideWaterTap = roomToScreen(roomPoint(620, 310), hoisted.camera, housePoint(beachOrigin.x, beachOrigin.y));
    await act(async () => {
      hoisted.options.onTap(undefined, wideWaterTap, 1000);
    });
    expect(hoisted.proposals).toHaveLength(1);
    expect(hoisted.proposals[0].kind).toBe("floor");
    expect(isInWaterZone("tumon-beach", hoisted.proposals[0].contact)).toBe(true);

    // While zoomed all the way out: header layout resize keeps wide view without entering overview.
    await act(async () => {
      hoisted.chrome.onHeaderLayout(140);
    });
    expect(hoisted.chrome.overview).toBe(false);
    expect(hoisted.options.overview).toBe(false);
    expect(hoisted.camera.a).toBeCloseTo(minCameraScale(hoisted.options.viewport, hoisted.options.building), 5);

    // Tap "Whole place" again -> smoothly returns to focused panoramic play framing!
    await act(async () => {
      hoisted.panels.onOverview();
    });
    expect(hoisted.panels.overview).toBe(false);
    expect(hoisted.camera.a).toBeCloseTo(minCameraScale(hoisted.options.viewport, hoisted.options.building) * 1.35, 5);

    // Pinch-out callback (onCameraChange) updates Whole place highlight while keeping overview=false.
    await act(async () => {
      hoisted.options.onCameraChange(false, locationIds.indexOf("tumon-beach"), true);
    });
    expect(hoisted.panels.overview).toBe(true);
    expect(hoisted.chrome.overview).toBe(false);
    expect(hoisted.options.overview).toBe(false);

    // PlacesSheet switch from wide outdoor view brings slot 0 cleanly and resets wide highlight.
    await act(async () => {
      hoisted.chrome.onPlaces();
    });
    await act(async () => {
      hoisted.places.onRoom("chamorro-village");
    });
    expect(saved.current).toBe("chamorro-village");
    expect(saved.rooms["chamorro-village"].characters.some((c) => c.slot === 0)).toBe(true);
    expect(hoisted.panels.overview).toBe(false);
  });

  it("1C. OutdoorBackdrop, OutdoorEdgeBlend, and unified AtmosphereLighting cover the full extended outdoor area across Day/Sunset/Night without double-tinting", async () => {
    for (const place of guamPlaceIds) {
      await act(async () => {
        tree = TestRenderer.create(
          <>
            <OutdoorBackdrop place={place} />
            <OutdoorEdgeBlend place={place} />
            <AtmosphereLighting room={place} atmosphere={{ timeOfDay: "sunset", weather: "clear" }} reduced active />
          </>
        );
      });

      const backdrop = tree!.root.findByProps({ testID: `outdoor-backdrop-${place}` });
      expect(flat(backdrop.props.style)).toMatchObject(OUTDOOR_EXTENT);

      const edgeBlend = tree!.root.findByProps({ testID: `outdoor-edge-blend-${place}` });
      expect(edgeBlend).toBeDefined();

      // Lighting wrapper extends to OUTDOOR_EXTENT so top sky, 800×560 painting, and bottom ground share ONE single wash.
      const lighting = tree!.root.findByProps({ testID: "room-lighting-sunset" });
      expect(flat(lighting.props.style)).toMatchObject(OUTDOOR_EXTENT);
      expect(tree!.root.findAllByProps({ testID: "outdoor-lighting-wash-sunset" })).toHaveLength(1);
      expect(tree!.root.findAllByProps({ testID: "outdoor-lighting-wash-night" })).toHaveLength(1);

      // Fallback colors adapt to Day / Sunset / Night for each outdoor place.
      expect(outdoorFallbackColor(place, "day")).not.toBe(outdoorFallbackColor(place, "sunset"));
      expect(outdoorFallbackColor(place, "day")).not.toBe(outdoorFallbackColor(place, "night"));

      await act(async () => tree!.unmount());
      tree = undefined;
    }

    // Indoors ("home") stays room-scoped (100% × 100%) and never renders outdoor extended lighting washes.
    await act(async () => {
      tree = TestRenderer.create(
        <AtmosphereLighting room="home" atmosphere={{ timeOfDay: "night", weather: "clear" }} reduced active />
      );
    });
    const homeLighting = tree!.root.findByProps({ testID: "room-lighting-night" });
    expect(flat(homeLighting.props.style)).toMatchObject({ width: "100%", height: "100%" });
    expect(tree!.root.findAllByProps({ testID: "outdoor-lighting-wash-night" })).toHaveLength(0);
  });

  it("1D (R1-02). cancelled outdoor pinch publishes final outdoorWide state in both zoom directions, while non-camera cancel skips onCameraChange", async () => {
    hoisted.useRealInteraction = true;
    const tumonIndex = locationIds.indexOf("tumon-beach");
    const viewport: Viewport = { width: 390, height: 569 };
    const building = locationBuilding(tumonIndex, false);
    const state = starterHome();
    state.current = "tumon-beach";
    const scene = buildScene(state);
    const manager = { activate: vi.fn(), end: vi.fn() };

    let latestInteraction: ReturnType<typeof useInteraction> | undefined;
    const onCameraChange = vi.fn();

    function Harness({ initialCamera }: { initialCamera: ReturnType<typeof fitCamera> }) {
      latestInteraction = useInteraction({
        scene,
        building,
        viewport,
        initialCamera,
        reduced: true,
        designing: false,
        overview: false,
        onCameraChange,
        onPickup: () => {},
        onCommit: () => {},
        onTap: () => {},
        onClear: () => {},
        currentRoom: "tumon-beach",
      });
      return null;
    }

    // 1. Pinch-out to fit scale followed by onTouchesCancelled -> onCameraChange(false, 4, true).
    const cozyCam = cozyFocusCamera(tumonIndex, viewport, building);
    await act(async () => {
      tree = TestRenderer.create(<Harness initialCamera={cozyCam} />);
    });
    await act(async () => {
      hoisted.gestureHandlers.onTouchesDown(
        {
          changedTouches: [
            { id: 1, x: 100, y: 50 },
            { id: 2, x: 300, y: 50 },
          ],
          allTouches: [
            { id: 1, x: 100, y: 50 },
            { id: 2, x: 300, y: 50 },
          ],
          numberOfTouches: 2,
        },
        manager
      );
      hoisted.gestureHandlers.onTouchesMove(
        {
          changedTouches: [
            { id: 1, x: 180, y: 50 },
            { id: 2, x: 220, y: 50 },
          ],
          numberOfTouches: 2,
        },
        manager
      );
      hoisted.gestureHandlers.onTouchesCancelled(
        {
          changedTouches: [
            { id: 1, x: 180, y: 50 },
            { id: 2, x: 220, y: 50 },
          ],
        },
        manager
      );
    });
    expect(latestInteraction!.camera.get().a).toBeCloseTo(minCameraScale(viewport, building), 5);
    expect(onCameraChange).toHaveBeenCalledTimes(1);
    expect(onCameraChange).toHaveBeenLastCalledWith(false, tumonIndex, true);

    // 2. Non-camera touch cancelled (cameraGesture === false) -> onCameraChange must NOT fire.
    onCameraChange.mockClear();
    await act(async () => {
      hoisted.gestureHandlers.onTouchesDown(
        {
          changedTouches: [{ id: 3, x: 195, y: 80 }],
          allTouches: [{ id: 3, x: 195, y: 80 }],
          numberOfTouches: 1,
        },
        manager
      );
      hoisted.gestureHandlers.onTouchesCancelled(
        { changedTouches: [{ id: 3, x: 195, y: 80 }] },
        manager
      );
    });
    expect(onCameraChange).not.toHaveBeenCalled();

    await act(async () => tree!.unmount());
    tree = undefined;

    // 3. Pinch-in from wide fitCamera followed by onTouchesCancelled -> onCameraChange(false, 4, false).
    onCameraChange.mockClear();
    const wideCam = fitCamera(viewport, building);
    await act(async () => {
      tree = TestRenderer.create(<Harness initialCamera={wideCam} />);
    });
    await act(async () => {
      hoisted.gestureHandlers.onTouchesDown(
        {
          changedTouches: [
            { id: 10, x: 170, y: 50 },
            { id: 11, x: 220, y: 50 },
          ],
          allTouches: [
            { id: 10, x: 170, y: 50 },
            { id: 11, x: 220, y: 50 },
          ],
          numberOfTouches: 2,
        },
        manager
      );
      hoisted.gestureHandlers.onTouchesMove(
        {
          changedTouches: [
            { id: 10, x: 90, y: 50 },
            { id: 11, x: 300, y: 50 },
          ],
          numberOfTouches: 2,
        },
        manager
      );
      hoisted.gestureHandlers.onTouchesCancelled(
        {
          changedTouches: [
            { id: 10, x: 90, y: 50 },
            { id: 11, x: 300, y: 50 },
          ],
        },
        manager
      );
    });
    expect(latestInteraction!.camera.get().a).toBeGreaterThan(minCameraScale(viewport, building) * 1.15);
    expect(onCameraChange).toHaveBeenCalledTimes(1);
    expect(onCameraChange).toHaveBeenLastCalledWith(false, tumonIndex, false);
  });

  it("2A. PlacesSheet and HomeChrome switches ALWAYS bring slot 0 even from House overview=true, while overview canvas taps keep bringHero=false", async () => {
    let saved: HomeStateV2 = starterHome();
    await act(async () => {
      tree = TestRenderer.create(
        <HomeScreen
          initialState={saved}
          persist={(next) => {
            saved = next;
            return true;
          }}
        />
      );
    });

    // Enter House overview (2×2 dollhouse)
    await act(async () => {
      hoisted.chrome.onOverview();
    });
    expect(hoisted.chrome.overview).toBe(true);

    // Direct tap on Kitchen in dollhouse overview canvas keeps bringHero=false (slot 0 stays in My room).
    const kitchenOrigin = roomOrigin(locationIds.indexOf("kitchen"), hoisted.options.building);
    const kitchenScreen = roomToScreen(roomPoint(400, 300), hoisted.camera, housePoint(kitchenOrigin.x, kitchenOrigin.y));
    await act(async () => {
      hoisted.options.onTap(undefined, kitchenScreen, 1000);
    });
    expect(saved.current).toBe("kitchen");
    expect(saved.rooms.home.characters.some((c) => c.slot === 0)).toBe(true);
    expect(saved.rooms.kitchen.characters.some((c) => c.slot === 0)).toBe(false);

    // Enter House overview again, then switch to Tumon Beach via PlacesSheet -> slot 0 MUST follow!
    await act(async () => {
      hoisted.chrome.onOverview();
    });
    expect(hoisted.chrome.overview).toBe(true);
    await act(async () => {
      hoisted.chrome.onPlaces();
    });
    await act(async () => {
      hoisted.places.onRoom("tumon-beach");
    });
    expect(saved.current).toBe("tumon-beach");
    expect(saved.rooms["tumon-beach"].characters.some((c) => c.slot === 0)).toBe(true);
    expect(validHome(saved)).toBe(true);

    // Go back to House, enter House overview again, then use HomeChrome < > (onRoom) to Kitchen -> slot 0 MUST follow!
    await act(async () => {
      hoisted.chrome.onRoom("home");
    });
    expect(saved.rooms.home.characters.some((c) => c.slot === 0)).toBe(true);
    await act(async () => {
      hoisted.chrome.onOverview();
    });
    expect(hoisted.chrome.overview).toBe(true);
    await act(async () => {
      hoisted.chrome.onRoom("kitchen");
    });
    expect(saved.current).toBe("kitchen");
    expect(saved.rooms.kitchen.characters.some((c) => c.slot === 0)).toBe(true);
    expect(validHome(saved)).toBe(true);
  });

  it("2B. IMG_8646 full roundtrip: slot 0 wearing swim-ring in Tumon Beach water (with staged item) follows across every location and stays framed", async () => {
    const state = starterHome();
    state.current = "tumon-beach";
    const hero = state.rooms.home.characters.shift()!;
    const ring = state.rooms["tumon-beach"].instances.find((i) => i.item === "swim-ring")!;
    hero.at = roomPoint(300, 290);
    hero.holding = ring.id;
    state.rooms["tumon-beach"].characters.push(hero);
    // Add staged picnic basket like IMG_8646 StagingTray
    state.rooms.home.instances.push({ ...instance("staged-basket", "carry-basket", 4, 8), staged: true });
    expect(validHome(state)).toBe(true);

    let saved: HomeStateV2 = state;
    await act(async () => {
      tree = TestRenderer.create(
        <HomeScreen
          initialState={state}
          persist={(next) => {
            saved = next;
            return true;
          }}
        />
      );
    });

    const route: RoomId[] = [
      "home",
      "kitchen",
      "treehouse",
      "beach",
      "chamorro-village",
      "cocos-island",
      "tumon-beach",
    ];
    for (const dest of route) {
      await act(async () => {
        hoisted.chrome.onPlaces();
      });
      await act(async () => {
        hoisted.places.onRoom(dest);
      });
      expect(saved.current).toBe(dest);
      expect(validHome(saved)).toBe(true);

      const destHero = saved.rooms[dest].characters.find((c) => c.slot === 0);
      expect(destHero, `slot 0 missing in ${dest}`).toBeDefined();
      expect(destHero?.staged).toBeUndefined();
      expect(destHero?.holding, `swim-ring lost in ${dest}`).toBeDefined();
      const heldItem = saved.rooms[dest].instances.find((i) => i.id === destHero?.holding);
      expect(heldItem?.item).toBe("swim-ring");
      // Staged basket stays preserved
      expect(saved.rooms.home.instances.some((i) => i.id === "staged-basket" && i.staged)).toBe(true);

      // Verify slot 0 is visibly framed on screen on 390px phone!
      const destScene = buildScene(saved);
      const entity = destScene.entities["character/0"];
      const destBuilding = locationBuilding(locationIds.indexOf(dest), false);
      const origin = roomOrigin(locationIds.indexOf(dest), destBuilding);
      const cam = hoisted.camera;
      const screenX = (origin.x + entity.contact.x) * cam.a + cam.tx;
      expect(screenX, `hero offscreen in ${dest}`).toBeGreaterThan(20);
      expect(screenX, `hero offscreen in ${dest}`).toBeLessThan(hoisted.options.viewport.width - 20);
    }
  });

  it("2C. transfer fallback engages when real resolve() returns staging on a fully occluded/blocked valid room (preserving ring, carried container, counts, containment, and undo/redo)", () => {
    const buildFullyBlockedRoom = () => {
      // Fill every legal 16×12 furniture cell with 4×2 bookcases/shelves (depth at y=10 is 544.4 > standingContact max 541)
      // and position the front-right row cleanly inside [8..792]×[8..552] so its tall silhouette occludes doorway columns x=16..19.
      const items = [];
      const clampAt = (itemId: string, x: number, y: number) => {
        const b = visualBox(itemId, 0, false);
        return {
          x: Math.max(8 - b.left + 1, Math.min(792 - (b.left + b.width) - 1, x)),
          y: Math.max(8 - b.top + 1, Math.min(552 - (b.top + b.height) - 1, y)),
        };
      };
      for (let y = 0; y < 10; y += 2) {
        for (let x = 0; x < 16; x += 4) {
          const item = instance(`block-table-${x}-${y}`, "table", x, y);
          const fp = floorPoint(x, y);
          item.at = clampAt("table", fp.x, fp.y);
          items.push(item);
        }
      }
      for (let x = 0; x < 16; x += 2) {
        const item = instance(`block-fridge-${x}-10`, "fridge", x, 10);
        const frontX = 610 + (x / 2) * 24;
        item.at = clampAt("fridge", frontX, 460);
        items.push(item);
      }
      return items;
    };

    // Case 1: Unstaged hero wearing a swim-ring in Tumon Beach water.
    const ringState = starterHome();
    ringState.current = "tumon-beach";
    const hero = ringState.rooms.home.characters.shift()!;
    const ring = ringState.rooms["tumon-beach"].instances.find((i) => i.item === "swim-ring")!;
    hero.at = roomPoint(300, 290);
    hero.holding = ring.id;
    ringState.rooms["tumon-beach"].characters.push(hero);
    ringState.rooms.kitchen.instances = buildFullyBlockedRoom();
    expect(validHome(ringState)).toBe(true);

    // Precondition: prove the REAL resolver returns `kind === "staging"` for this valid destination!
    const preScene = buildScene(ringState);
    const point = floorPoint(5, 7);
    const directProposal = resolve(
      { ...preScene.rooms.kitchen, entities: { ...preScene.entities } },
      preScene.entities["character/0"],
      roomPoint(point.x, point.y),
      { scale: 1, release: true, floorOnly: true }
    );
    expect(directProposal.kind).toBe("staging");

    const beforeFurnitureIds = ringState.rooms.kitchen.instances.map((i) => i.id);
    const startHistory: History = { present: ringState, past: [], future: [] };
    const afterTransfer = editHistory(startHistory, {
      type: "transfer",
      slot: 0,
      roomId: "tumon-beach",
      room: "kitchen",
      x: 5,
      y: 7,
    });

    expect(validHome(afterTransfer.present)).toBe(true);
    expect(afterTransfer.present.current).toBe("kitchen");
    const destHero = afterTransfer.present.rooms.kitchen.characters.find((c) => c.slot === 0);
    expect(destHero).toBeDefined();
    expect(destHero?.staged).toBeUndefined();
    expect(destHero?.anchor).toBe("floor");
    expect(destHero?.holding).toBe(ring.id);
    // Existing kitchen furniture preserved intact, plus the carried swim-ring (+1).
    expect(afterTransfer.present.rooms.kitchen.instances.length).toBe(beforeFurnitureIds.length + 1);
    for (const id of beforeFurnitureIds) {
      expect(afterTransfer.present.rooms.kitchen.instances.some((i) => i.id === id)).toBe(true);
    }
    expect(placedInstances(afterTransfer.present.rooms.kitchen)).toHaveLength(beforeFurnitureIds.length);
    // Character AND worn swim-ring are both strictly contained inside [8..792] x [8..552].
    const postScene = buildScene(afterTransfer.present);
    const postHero = postScene.entities["character/0"];
    expect(contained(translatedBounds(anchorsFor(0, "stand", postHero.facing).bounds, postHero.contact))).toBe(true);
    expect(contained(translatedBounds(floatyFrame(0, "stand", postHero.facing), postHero.contact))).toBe(true);

    // Undo restores exact original rooms (hero + swim-ring back in Tumon Beach); Redo reapplies cleanly.
    const undone = editHistory(afterTransfer, { type: "undo" });
    expect(validHome(undone.present)).toBe(true);
    expect(undone.present.rooms).toEqual(ringState.rooms);
    const redone = editHistory(undone, { type: "redo" });
    expect(validHome(redone.present)).toBe(true);
    expect(redone.present.rooms).toEqual(afterTransfer.present.rooms);

    // Case 2: Hero carrying a filled carry-basket (container + child item) into the same blocked room.
    const basketState = starterHome();
    basketState.current = "tumon-beach";
    const basketHero = basketState.rooms.home.characters.shift()!;
    const basket = instance("hero-basket", "carry-basket", 4, 8);
    const mango = { ...instance("basket-mango", "mango", 4, 8), in: basket.id };
    basketState.rooms["tumon-beach"].instances.push(basket, mango);
    basketHero.at = roomPoint(220, 480);
    basketHero.holding = basket.id;
    basketState.rooms["tumon-beach"].characters.push(basketHero);
    basketState.rooms.kitchen.instances = buildFullyBlockedRoom();
    expect(validHome(basketState)).toBe(true);

    const edgePoint = floorPoint(19, 7);
    const basketPre = buildScene(basketState);
    const basketDirect = resolve(
      { ...basketPre.rooms.kitchen, entities: { ...basketPre.entities } },
      basketPre.entities["character/0"],
      roomPoint(edgePoint.x, edgePoint.y),
      { scale: 1, release: true, floorOnly: true }
    );
    expect(basketDirect.kind).toBe("staging");

    const basketHistory: History = { present: basketState, past: [], future: [] };
    const basketMoved = editHistory(basketHistory, {
      type: "transfer",
      slot: 0,
      roomId: "tumon-beach",
      room: "kitchen",
      x: 19,
      y: 7,
    });
    expect(validHome(basketMoved.present)).toBe(true);
    const movedBasketHero = basketMoved.present.rooms.kitchen.characters.find((c) => c.slot === 0);
    expect(movedBasketHero?.staged).toBeUndefined();
    expect(movedBasketHero?.holding).toBe(basket.id);
    const movedMango = basketMoved.present.rooms.kitchen.instances.find((i) => i.id === mango.id);
    expect(movedMango?.in).toBe(basket.id);
    expect(basketMoved.present.rooms.kitchen.instances.length).toBe(beforeFurnitureIds.length + 2);
    expect(placedInstances(basketMoved.present.rooms.kitchen)).toHaveLength(beforeFurnitureIds.length);
    const basketPostScene = buildScene(basketMoved.present);
    const postBasketHero = basketPostScene.entities["character/0"];
    const postBasket = basketPostScene.entities[`kitchen/item/${basket.id}`];
    expect(contained(translatedBounds(anchorsFor(0, "stand", postBasketHero.facing).bounds, postBasketHero.contact))).toBe(true);
    expect(contained(translatedBounds(postBasket.bounds, postBasket.contact))).toBe(true);
    const basketUndone = editHistory(basketMoved, { type: "undo" });
    expect(validHome(basketUndone.present)).toBe(true);
    expect(basketUndone.present.rooms).toEqual(basketState.rooms);
    const basketRedone = editHistory(basketUndone, { type: "redo" });
    expect(validHome(basketRedone.present)).toBe(true);
    expect(basketRedone.present.rooms).toEqual(basketMoved.present.rooms);
  });

  it("2C-cap. transfer succeeds into a MAX_INSTANCES (48) destination room from a seated hero while preserving all 48 placed items", () => {
    const state = starterHome();
    // Seat slot 0 on beach-blanket in tumon-beach
    const hero = state.rooms.home.characters.shift()!;
    state.rooms["tumon-beach"].characters.push({
      slot: hero.slot,
      anchor: "seat",
      pose: "sit",
      seatId: "place-beach-blanket",
      socket: { itemId: "place-beach-blanket", socketId: "left" },
    });
    // Pack kitchen to literally MAX_INSTANCES (48) placed items (small props + floor items).
    state.rooms.kitchen.instances = [];
    for (let x = 0; x < 16 && state.rooms.kitchen.instances.length < MAX_INSTANCES; x += 2) {
      for (let y = 0; y < 12 && state.rooms.kitchen.instances.length < MAX_INSTANCES; y += 2) {
        state.rooms.kitchen.instances.push(instance(`cap-shell-${x}-${y}`, "shell", x, y));
      }
    }
    expect(placedInstances(state.rooms.kitchen)).toHaveLength(MAX_INSTANCES);
    expect(validHome(state)).toBe(true);

    const moved = homeReducer(state, {
      type: "transfer",
      slot: 0,
      roomId: "tumon-beach",
      room: "kitchen",
      x: 5,
      y: 7,
    });
    expect(validHome(moved.state)).toBe(true);
    expect(placedInstances(moved.state.rooms.kitchen)).toHaveLength(MAX_INSTANCES);
    const kitchenHero = moved.state.rooms.kitchen.characters.find((c) => c.slot === 0);
    expect(kitchenHero).toBeDefined();
    expect(kitchenHero?.staged).toBeUndefined();
    expect(kitchenHero?.anchor).toBe("floor");
  });

  it("2D. initialRoom deep-link transfers slot 0 to any location (chamorro-village, home, tumon-beach) even with another character present, and frames hero X", async () => {
    for (const targetRoom of ["chamorro-village", "tumon-beach", "home"] as const) {
      const state = starterHome();
      // Place slot 0 in kitchen and slot 1 in targetRoom already
      const hero = state.rooms.home.characters.find((c) => c.slot === 0)!;
      state.rooms.home.characters = state.rooms.home.characters.filter((c) => c.slot !== 0);
      state.rooms.kitchen.characters.push({ ...hero, x: 6, y: 7 });

      const buddy = state.rooms.home.characters.find((c) => c.slot === 1)!;
      state.rooms.home.characters = state.rooms.home.characters.filter((c) => c.slot !== 1);
      state.rooms[targetRoom].characters.push({ ...buddy, x: 12, y: 8 });
      expect(validHome(state)).toBe(true);

      let saved: HomeStateV2 = state;
      await act(async () => {
        tree = TestRenderer.create(
          <HomeScreen
            initialState={state}
            initialRoom={targetRoom}
            persist={(next) => {
              saved = next;
              return true;
            }}
          />
        );
      });

      expect(saved.current).toBe(targetRoom);
      const arrived = saved.rooms[targetRoom].characters.find((c) => c.slot === 0);
      expect(arrived, `slot 0 did not arrive in ${targetRoom}`).toBeDefined();
      expect(arrived?.staged).toBeUndefined();
      expect(saved.rooms[targetRoom].characters.some((c) => c.slot === 1)).toBe(true);
      expect(validHome(saved)).toBe(true);

      const destScene = buildScene(saved);
      const entity = destScene.entities["character/0"];
      const destBuilding = locationBuilding(locationIds.indexOf(targetRoom), false);
      const origin = roomOrigin(locationIds.indexOf(targetRoom), destBuilding);
      const screenX = (origin.x + entity.contact.x) * hoisted.camera.a + hoisted.camera.tx;
      expect(screenX).toBeGreaterThan(20);
      expect(screenX).toBeLessThan(hoisted.options.viewport.width - 20);

      await act(async () => tree!.unmount());
      tree = undefined;
      hoisted.cameraCalls = [];
    }
  });

  it("2E. tap-to-walk, tap-to-swim, and tap-to-sit on beach-blanket all move slot 0 while wearing swim-ring in Tumon Beach", async () => {
    const state = starterHome();
    state.current = "tumon-beach";
    const hero = state.rooms.home.characters.shift()!;
    const ring = state.rooms["tumon-beach"].instances.find((i) => i.item === "swim-ring")!;
    hero.at = roomPoint(300, 290);
    hero.holding = ring.id;
    state.rooms["tumon-beach"].characters.push(hero);

    await act(async () => {
      tree = TestRenderer.create(<HomeScreen initialState={state} persist={() => true} />);
    });

    const cam = hoisted.camera;
    const beachOrigin = roomOrigin(locationIds.indexOf("tumon-beach"), hoisted.options.building);

    // 1. Tap open water -> swims while keeping swim-ring
    hoisted.proposals = [];
    const waterTap = roomToScreen(roomPoint(480, 300), cam, housePoint(beachOrigin.x, beachOrigin.y));
    await act(async () => {
      hoisted.options.onTap(undefined, waterTap, 1000);
    });
    expect(hoisted.proposals).toHaveLength(1);
    expect(hoisted.proposals[0].kind).toBe("floor");
    expect(isInWaterZone("tumon-beach", hoisted.proposals[0].contact)).toBe(true);
    const appliedWater = apply(state, hoisted.proposals[0]);
    expect("state" in appliedWater && validHome(appliedWater.state)).toBe(true);
    expect((appliedWater as { state: HomeStateV2 }).state.rooms["tumon-beach"].characters[0].holding).toBe(ring.id);

    // 2. Tap open sand -> walks onto sand keeping swim-ring
    hoisted.proposals = [];
    const sandTap = roomToScreen(roomPoint(620, 490), cam, housePoint(beachOrigin.x, beachOrigin.y));
    await act(async () => {
      hoisted.options.onTap(undefined, sandTap, 2000);
    });
    expect(hoisted.proposals).toHaveLength(1);
    expect(hoisted.proposals[0].kind).toBe("floor");
    expect(isInWaterZone("tumon-beach", hoisted.proposals[0].contact)).toBe(false);
    const appliedSand = apply(state, hoisted.proposals[0]);
    expect("state" in appliedSand && validHome(appliedSand.state)).toBe(true);

    // 3. Tap anchored beach-blanket -> sits slot 0 onto beach-blanket cleanly (takes off swim-ring beside blanket)
    hoisted.proposals = [];
    const blanket = hoisted.scene.scene.entities["tumon-beach/item/place-beach-blanket"];
    const blanketTap = roomToScreen(blanket.contact, cam, housePoint(beachOrigin.x, beachOrigin.y));
    await act(async () => {
      hoisted.options.onTap(blanket.id, blanketTap, 3000);
    });
    expect(hoisted.proposals).toHaveLength(1);
    expect(hoisted.proposals[0].kind).toBe("socket");
    expect(hoisted.proposals[0].target).toContain("place-beach-blanket/socket/");
    const appliedBlanket = apply(state, hoisted.proposals[0]);
    expect("state" in appliedBlanket && validHome(appliedBlanket.state)).toBe(true);
    const seatedHero = (appliedBlanket as { state: HomeStateV2 }).state.rooms["tumon-beach"].characters.find((c) => c.slot === 0);
    expect(seatedHero?.seatId).toBe("place-beach-blanket");
  });
});
