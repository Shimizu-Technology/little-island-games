import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HomeScreen } from "../src/home/HomeScreen";
import { HomeChrome } from "../src/home/runtime/HomeChrome";
import { HomeMotionContext } from "../src/home/runtime/HomeMotionContext";
import { effectLength, effectSeed, particlesOf, sampleParticle } from "../src/home/runtime/Effects";
import { SwimBobDriver, UnderwaterLegs, WaterRipples } from "../src/home/runtime/Swimming";
import { useDelight } from "../src/home/runtime/useDelight";
import { cameraTweenSample, PLACE_FADE_MS } from "../src/home/runtime/useInteraction";
import { locationBuilding, roomOrigin } from "../src/home/camera";
import { locationIds } from "../src/home/catalogMore";
import { familySlots } from "../src/home/family";
import { arrivalPoint } from "../src/home/locations";
import { instance, starterHome, validHome, type HomeStateV2 } from "../src/home/model";
import { buildScene } from "../src/home/scene/graph";
import { apply, resolve } from "../src/home/scene/proposal";
import { anchorsFor } from "../src/home/scene/species";
import { roomToScreen } from "../src/home/scene/camera";
import { housePoint, roomPoint } from "../src/home/scene/types";
import { isInWaterZone } from "../src/home/waterZone";

const hoisted = vi.hoisted(() => ({
  reduced: false,
  window: { width: 390, height: 844 },
  chrome: {} as any,
  scene: {} as any,
  options: {} as any,
  camera: { a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0 },
  cameraCalls: [] as { to: any; door: boolean; immediate: boolean; cancel: boolean; fade: boolean }[],
  proposals: [] as any[],
  repeat: vi.fn((v: unknown) => ({ loop: v })),
  cancel: vi.fn(),
  play: vi.fn(),
  haptic: vi.fn(),
  stop: vi.fn(),
  cue: vi.fn(),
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
    Manual: () => new Proxy({}, { get: () => () => ({}) }),
    Pan: () => new Proxy({}, { get: () => () => ({}) }),
  },
}));
vi.mock("react-native-svg", () =>
  Object.fromEntries(
    ["G", "Circle", "Ellipse", "Rect", "Path", "Defs", "ClipPath", "Pattern", "LinearGradient", "RadialGradient", "Stop", "Image", "Text"].map(
      (k) => [k, k]
    ).concat([["default", "Svg"]])
  )
);
vi.mock("react-native-reanimated", () => ({
  default: { View: "AnimatedView", createAnimatedComponent: (c: unknown) => c },
  Easing: { sin: "sin", inOut: (v: unknown) => v, linear: (v: number) => v },
  ReduceMotion: { System: "system" },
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
  withRepeat: hoisted.repeat,
  cancelAnimation: hoisted.cancel,
  runOnJS: (fn: unknown) => fn,
  runOnUI: (fn: unknown) => fn,
}));
vi.mock("../src/components/motion", () => ({ useReducedMotion: () => hoisted.reduced }));
vi.mock("../src/state/Store", () => ({
  useStore: () => ({ save: { settings: { sound: true, effects: true } }, saving: false, error: null }),
}));
vi.mock("../src/home/runtime/visibility", () => ({ useHomeVisible: () => true }));
vi.mock("../src/home/runtime/homeSound", () => ({
  useHomeFeedback: () => ({
    play: hoisted.play,
    haptic: hoisted.haptic,
    hoverTick: () => true,
    stop: hoisted.stop,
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
vi.mock("../src/home/runtime/HomePanels", () => ({ HomePanels: () => null }));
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
        zoomBy: () => {},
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
  hoisted.reduced = false;
  hoisted.window = { width: 390, height: 844 };
  hoisted.cameraCalls = [];
  hoisted.proposals = [];
  hoisted.chrome = {};
  hoisted.scene = {};
  hoisted.options = {};
  hoisted.repeat.mockClear();
  hoisted.cancel.mockClear();
  hoisted.play.mockClear();
  hoisted.haptic.mockClear();
  hoisted.stop.mockClear();
  hoisted.cue.mockClear();
});

afterEach(async () => {
  if (tree) await act(async () => tree!.unmount());
  tree = undefined;
  vi.unstubAllGlobals();
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
});

describe("Build 15 Wave B — Clean Place Transitions, Effortless Movement & Realistic Swimming", () => {
  it("1A. cross-building camera fade snaps immediately to destination on frame 0 while smoothly clearing warm veil 1 -> 0", () => {
    const beachCam = { a: 1.16, b: 0, c: 0, d: 1.16, tx: -30, ty: 0 };
    const homeCam = { a: 1.16, b: 0, c: 0, d: 1.16, tx: -250, ty: -810 };
    const fadeTween = { from: homeCam, to: homeCam, since: 1000, duration: PLACE_FADE_MS, door: false, fade: true };

    // Frame 0: destination camera is ALREADY active (never shows old building tx/ty), veil starts at 1.
    const start = cameraTweenSample(fadeTween, 1000);
    expect(start.camera).toEqual(homeCam);
    expect(start.camera).not.toEqual(beachCam);
    expect(start.veil).toBeCloseTo(1);
    expect(start.done).toBe(false);

    // Mid-transition: still exact destination camera, veil smoothly fading out.
    const mid = cameraTweenSample(fadeTween, 1000 + PLACE_FADE_MS / 2);
    expect(mid.camera).toEqual(homeCam);
    expect(mid.veil).toBeGreaterThan(0);
    expect(mid.veil).toBeLessThan(1);
    expect(mid.done).toBe(false);

    // End: veil fully cleared.
    const end = cameraTweenSample(fadeTween, 1000 + PLACE_FADE_MS);
    expect(end).toEqual({ camera: homeCam, veil: 0, done: true });
  });

  it("1B & 2A. goRoom transfers main avatar (with held item) across places, centers camera on arriving hero, and uses cross-building fade", async () => {
    const state = starterHome();
    const cup = instance("held-cup", "coconut-drink", 8, 8);
    state.rooms.home.instances.push(cup);
    state.rooms.home.characters[0].holding = cup.id;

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

    // Switch from My room (house building) -> Tumon Beach (standalone outdoor place)
    await act(async () => {
      hoisted.chrome.onRoom("tumon-beach");
    });

    // Cross-building transition used fade=true (snapped camera immediately + warm veil fade)
    const beachCall = hoisted.cameraCalls.at(-1)!;
    expect(beachCall.fade).toBe(true);
    expect(beachCall.door).toBe(false);

    // Camera X is centered cleanly on Tumon Beach arrival point (x=190), keeping hero clearly visible on a 390px phone!
    const arrival = arrivalPoint("tumon-beach", 0);
    const beachOrigin = roomOrigin(locationIds.indexOf("tumon-beach"), locationBuilding(locationIds.indexOf("tumon-beach")));
    const heroScreenX = (beachOrigin.x + arrival.x) * beachCall.to.a + beachCall.to.tx;
    expect(heroScreenX).toBeGreaterThan(60);
    expect(heroScreenX).toBeLessThan(330);

    // Hero (slot 0) AND their held drink automatically arrived at Tumon Beach!
    expect(saved.current).toBe("tumon-beach");
    const beachHero = saved.rooms["tumon-beach"].characters.find((c) => c.slot === 0);
    expect(beachHero).toBeDefined();
    expect(beachHero?.holding).toBe(cup.id);
    expect(saved.rooms["tumon-beach"].instances.some((i) => i.id === cup.id)).toBe(true);
    expect(validHome(saved)).toBe(true);

    // Switch back Tumon Beach -> My room: hero returns with their drink and uses cross-building fade!
    await act(async () => {
      hoisted.chrome.onRoom("home");
    });
    const homeCall = hoisted.cameraCalls.at(-1)!;
    expect(homeCall.fade).toBe(true);
    expect(saved.rooms.home.characters.some((c) => c.slot === 0)).toBe(true);
    expect(saved.rooms.home.characters.find((c) => c.slot === 0)?.holding).toBe(cup.id);
    expect(validHome(saved)).toBe(true);
  });

  it("2A-staged. goRoom leaves a staged hero waiting in the Friends drawer instead of pulling them out", async () => {
    const state = starterHome();
    state.rooms.home.characters[0].staged = true;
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
    await act(async () => {
      hoisted.chrome.onRoom("tumon-beach");
    });
    expect(saved.current).toBe("tumon-beach");
    expect(saved.rooms["tumon-beach"].characters).toHaveLength(0);
    expect(saved.rooms.home.characters.find((c) => c.slot === 0)?.staged).toBe(true);
  });

  it("2B. tapping open floor or open ocean water smoothly walks/swims the hero there without double-tap zooming", async () => {
    const state = starterHome();
    state.current = "tumon-beach";
    const hero = state.rooms.home.characters.shift()!;
    hero.at = roomPoint(190, 485);
    state.rooms["tumon-beach"].characters.push(hero);

    await act(async () => {
      tree = TestRenderer.create(<HomeScreen initialState={state} persist={() => true} />);
    });

    const cam = hoisted.options.initialCamera;
    const beachOrigin = roomOrigin(locationIds.indexOf("tumon-beach"), hoisted.options.building);
    const waterSpot = roomPoint(340, 300);
    expect(isInWaterZone("tumon-beach", waterSpot)).toBe(true);
    const screenTap = roomToScreen(waterSpot, cam, housePoint(beachOrigin.x, beachOrigin.y));

    hoisted.cameraCalls = [];
    hoisted.proposals = [];
    await act(async () => {
      hoisted.options.onTap(undefined, screenTap, 1000);
      hoisted.options.onTap(undefined, screenTap, 1120);
    });

    // Zero accidental double-tap zoom calls!
    expect(hoisted.cameraCalls).toHaveLength(0);
    // Tap-to-swim resolved a floor proposal straight into the water facing the swim direction!
    expect(hoisted.proposals.length).toBeGreaterThanOrEqual(1);
    const swimProposal = hoisted.proposals[0];
    expect(swimProposal.id).toBe("character/0");
    expect(swimProposal.kind).toBe("floor");
    expect(swimProposal.facing).toBe("right");
    expect(isInWaterZone("tumon-beach", swimProposal.contact)).toBe(true);
  });

  it("2C. HomeChrome renders a clear labeled People pill for Friends drawer while preserving testID and accessibility contract", async () => {
    const onFriends = vi.fn();
    await act(async () => {
      tree = TestRenderer.create(
        <HomeChrome
          room="tumon-beach"
          overview={false}
          designing={false}
          canUndo={false}
          canRedo={false}
          top={0}
          bottom={0}
          width={390}
          onMore={() => {}}
          onHeaderLayout={() => {}}
          onBack={() => {}}
          onUndo={() => {}}
          onRedo={() => {}}
          onFind={() => {}}
          onFriends={onFriends}
          onOverview={() => {}}
          onDesign={() => {}}
          onRoom={() => {}}
        />
      );
    });

    const btn = tree!.root.findByProps({ testID: "home-friends-button" });
    expect(btn.props.accessibilityLabel).toBe("Friends drawer");
    const texts = btn.findAll((n) => String(n.type) === "Text").map((n) => n.props.children);
    expect(texts).toContain("People");
    await act(async () => btn.props.onPress());
    expect(onFriends).toHaveBeenCalledOnce();
  });

  it("3A. swimming horizontally in Tumon Bay faces left when swimming left, right when swimming right, and passes validHome", () => {
    const state = starterHome();
    for (const r of Object.values(state.rooms)) r.characters = [];
    state.rooms["tumon-beach"].characters = [
      { slot: 0, anchor: "floor", pose: "stand", x: 9, y: 0, at: roomPoint(420, 300), facing: "front" },
    ];
    let scene = buildScene(state);
    const leftProposal = resolve(
      { ...scene.rooms["tumon-beach"], entities: scene.entities },
      scene.entities["character/0"],
      roomPoint(260, 295),
      { scale: 1, floorOnly: true, release: true }
    );
    expect(leftProposal.facing).toBe("left");
    const leftApplied = apply(state, leftProposal);
    expect("state" in leftApplied && validHome(leftApplied.state)).toBe(true);

    scene = buildScene((leftApplied as { state: HomeStateV2 }).state);
    const rightProposal = resolve(
      { ...scene.rooms["tumon-beach"], entities: scene.entities },
      scene.entities["character/0"],
      roomPoint(520, 295),
      { scale: 1, floorOnly: true, release: true }
    );
    expect(rightProposal.facing).toBe("right");
    const rightApplied = apply((leftApplied as { state: HomeStateV2 }).state, rightProposal);
    expect("state" in rightApplied && validHome(rightApplied.state)).toBe(true);
  });

  it("3B. Swimming renders sculpted SVG water collar, concentric ripples, waterline splashes, and animated underwater legs gated by HomeMotionContext & reduced motion", async () => {
    const bob = { value: 0.75, set(v: unknown) { this.value = v as number; } };
    function Host({ live = true, reduced = false, visible = true }) {
      return (
        <HomeMotionContext.Provider value={visible}>
          <SwimBobDriver live={live} reduced={reduced} swimBob={bob as any} />
          <UnderwaterLegs slot={0} width={120} surface={140} swimBob={bob as any} reduced={reduced} live={live} />
          <WaterRipples slot={0} width={120} height={220} surface={140} live={live} reduced={reduced} buoyant={false} />
        </HomeMotionContext.Provider>
      );
    }

    await act(async () => {
      tree = TestRenderer.create(<Host />);
    });

    // Preserves exact 2 repeat loops (SwimBobDriver + WaterRipples), zero extra timers for UnderwaterLegs.
    expect(hoisted.repeat).toHaveBeenCalledTimes(2);
    expect(tree!.root.findAllByProps({ testID: "water-ripples-0" })).toHaveLength(1);
    expect(tree!.root.findAllByProps({ testID: "water-collar-0" })).toHaveLength(1);
    expect(tree!.root.findAllByProps({ testID: "swim-kicks-0" })).toHaveLength(1);
    expect(tree!.root.findAllByProps({ testID: "water-submerged-0" })).toHaveLength(1);
    // Uses sculpted SVG paths for water collar, ripples, droplets, and underwater legs.
    expect(tree!.root.findAllByType("Svg" as any).length).toBeGreaterThanOrEqual(6);
    expect(tree!.root.findAllByType("Path" as any).length).toBeGreaterThanOrEqual(12);

    // Waterline splashes stay strictly at the waterline (never rising up over the character's face).
    const kicksNode = tree!.root.findByProps({ testID: "swim-kicks-0" });
    expect(flat(kicksNode.props.style).top).toBeGreaterThanOrEqual(0);

    // Pause motion / Reduce Motion cleanly cancels loops.
    await act(async () => tree!.update(<Host reduced />));
    expect(bob.value).toBe(0);
    expect(hoisted.cancel).toHaveBeenCalled();
  });

  it("3C. swimming across water emits a trailing wake splash and keeps all water effects below the swimmer's face", async () => {
    const beforeState = starterHome();
    for (const r of Object.values(beforeState.rooms)) r.characters = [];
    beforeState.rooms["tumon-beach"].characters = [
      { slot: 0, anchor: "floor", pose: "stand", x: 5, y: 0, at: roomPoint(260, 300), facing: "right" },
    ];
    const afterState = starterHome();
    for (const r of Object.values(afterState.rooms)) r.characters = [];
    afterState.rooms["tumon-beach"].characters = [
      { slot: 0, anchor: "floor", pose: "stand", x: 11, y: 0, at: roomPoint(480, 300), facing: "right" },
    ];
    const beforeScene = buildScene(beforeState);
    const afterScene = buildScene(afterState);
    const swimmerBefore = beforeScene.entities["character/0"];
    const swimmerAfter = afterScene.entities["character/0"];

    let api!: ReturnType<typeof useDelight>;
    function Host() {
      api = useDelight({ soundOn: true, reduced: false, cue: hoisted.cue, getScene: () => afterScene, cook: () => {} });
      return null;
    }
    await act(async () => {
      tree = TestRenderer.create(<Host />);
    });
    await act(async () => {
      api.landed(
        {
          id: swimmerAfter.id,
          room: "tumon-beach",
          kind: "floor",
          contact: swimmerAfter.contact,
          attachment: swimmerAfter.attachment,
        } as any,
        swimmerBefore,
        beforeScene,
        afterScene,
        swimmerAfter.id
      );
    });

    // Wake splash + destination splash both emitted at waterline (y >= contact.y, NEVER over the face!).
    const splashes = api.effects.filter((e) => e.kind === "splash");
    expect(splashes).toHaveLength(2);
    for (const eff of api.effects) {
      expect(eff.waterline).toBe(true);
      expect(eff.y).toBeGreaterThanOrEqual(swimmerAfter.contact.y);
    }
    expect(hoisted.play).toHaveBeenCalledWith("splash");
  });

  it.each([false, true])("R1-01. door hop from right edge (x=650) frames admitted Kitchen destination hero visibly on screen (reduced=%s)", async (reduced) => {
    hoisted.reduced = reduced;
    const state = starterHome();
    const cup = instance("hop-cup", "coconut-drink", 16, 8);
    state.rooms.home.instances.push(cup);
    state.rooms.home.characters[0] = {
      slot: 0,
      anchor: "floor",
      pose: "stand",
      x: 16,
      y: 8,
      at: roomPoint(650, 500),
      holding: cup.id,
    };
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

    // Tap the Kitchen door portal at room point (750, 480) in My room.
    const homeOrigin = roomOrigin(locationIds.indexOf("home"), hoisted.options.building);
    const doorScreenTap = roomToScreen(roomPoint(750, 480), hoisted.camera, housePoint(homeOrigin.x, homeOrigin.y));
    await act(async () => {
      hoisted.options.onTap(undefined, doorScreenTap, Date.now());
    });

    expect(saved.current).toBe("kitchen");
    expect(validHome(saved)).toBe(true);
    const kitchenScene = buildScene(saved);
    const admittedHero = kitchenScene.entities["character/0"];
    expect(admittedHero.room).toBe("kitchen");
    expect(saved.rooms.kitchen.characters.find((c) => c.slot === 0)?.holding).toBe(cup.id);
    expect(saved.rooms.kitchen.instances.some((i) => i.id === cup.id)).toBe(true);

    // Final camera must place the ACTUAL admitted hero strictly inside the 390px phone viewport (not offscreen at -87.88px!).
    const finalCam = hoisted.camera;
    const kitchenOrigin = roomOrigin(locationIds.indexOf("kitchen"), hoisted.options.building);
    const screenX = (kitchenOrigin.x + admittedHero.contact.x) * finalCam.a + finalCam.tx;
    expect(screenX).toBeGreaterThan(40);
    expect(screenX).toBeLessThan(hoisted.options.viewport.width - 40);
  });

  it.each([false, true])("R1-02. complete swimming particle trajectories stay strictly clear of mouths and eyes across all 6 family slots (reduced=%s)", async (reduced) => {
    const progressSamples = [0.05, 0.15, 0.3, 0.5, 0.7, 0.9];
    for (const slot of familySlots) {
      for (const buoyant of [false, true]) {
        for (const facing of ["front", "left", "right"] as const) {
          for (const contactY of [256, 300] as const) {
            const state = starterHome();
            for (const r of Object.values(state.rooms)) r.characters = [];
            const ring = state.rooms["tumon-beach"].instances.find((i) => i.item === "swim-ring")!;
            state.rooms["tumon-beach"].characters = [
              {
                slot,
                anchor: "floor",
                pose: "stand",
                x: 9,
                y: 0,
                at: roomPoint(400, contactY),
                facing,
                ...(buoyant ? { holding: ring.id } : {}),
              },
            ];
            const scene = buildScene(state);
            const swimmer = scene.entities[`character/${slot}`];
            const anchors = anchorsFor(slot, swimmer.base, swimmer.facing, swimmer.action);
            const offset = swimmer.waterOffset ?? 0;
            const mouth = { x: swimmer.contact.x + anchors.mouth.x, y: swimmer.contact.y + anchors.mouth.y + offset };
            const head = { x: swimmer.contact.x + anchors.head.x, y: swimmer.contact.y + anchors.head.y + offset };

            let api!: ReturnType<typeof useDelight>;
            function Host() {
              api = useDelight({ soundOn: false, reduced, cue: hoisted.cue, getScene: () => scene, cook: () => {} });
              return null;
            }
            let localTree!: TestRenderer.ReactTestRenderer;
            await act(async () => {
              localTree = TestRenderer.create(<Host />);
            });

            // Test BOTH tap and landing paths!
            await act(async () => {
              api.tapped(swimmer, {});
            });
            await act(async () => {
              api.landed(
                {
                  id: swimmer.id,
                  room: "tumon-beach",
                  kind: "floor",
                  contact: swimmer.contact,
                  attachment: swimmer.attachment,
                } as any,
                swimmer,
                scene,
                scene,
                swimmer.id
              );
            });

            expect(api.effects.length).toBeGreaterThanOrEqual(6);
            for (const eff of api.effects) {
              expect(eff.waterline).toBe(true);
              const particles = particlesOf(eff.kind, effectSeed(eff.key), !!eff.waterline);
              const length = effectLength[eff.kind];
              for (const p of particles) {
                for (const progress of progressSamples) {
                  const s = sampleParticle(p, progress, length, reduced);
                  if (s.opacity <= 0) continue;
                  const cx = eff.x + s.x;
                  const cy = eff.y + s.y;
                  const topEdge = cy - s.radius;
                  // Entire particle circle stays strictly below the submerged mouth & eyes!
                  expect(topEdge, `slot=${slot} buoyant=${buoyant} facing=${facing} y=${contactY} ${eff.kind} t=${progress}`).toBeGreaterThan(mouth.y);
                  expect(Math.hypot(cx - mouth.x, cy - mouth.y)).toBeGreaterThan(s.radius);
                  expect(Math.hypot(cx - head.x, cy - head.y)).toBeGreaterThan(s.radius);
                }
              }
            }
            await act(async () => localTree.unmount());
          }
        }
      }
    }
  });

  it.each([false, true])("R1-02b. downward and diagonal downward swim wakes stay strictly clear of arriving mouth & head across all 6 slots (reduced=%s)", async (reduced) => {
    const progressSamples = [0.05, 0.15, 0.3, 0.5, 0.7, 0.9];
    const paths = [
      { label: "vertical-down", from: roomPoint(700, 300), to: roomPoint(700, 348) },
      { label: "diagonal-down", from: roomPoint(640, 290), to: roomPoint(710, 355) },
    ] as const;

    for (const slot of familySlots) {
      for (const buoyant of [false, true]) {
        for (const facing of ["front", "left", "right"] as const) {
          for (const swim of paths) {
            const beforeState = starterHome();
            const afterState = starterHome();
            for (const r of Object.values(beforeState.rooms)) r.characters = [];
            for (const r of Object.values(afterState.rooms)) r.characters = [];
            const beforeRing = beforeState.rooms["cocos-island"].instances.find((i) => i.item === "swim-ring")!;
            const afterRing = afterState.rooms["cocos-island"].instances.find((i) => i.item === "swim-ring")!;
            beforeState.rooms["cocos-island"].characters = [
              { slot, anchor: "floor", pose: "stand", x: 16, y: 0, at: swim.from, facing, ...(buoyant ? { holding: beforeRing.id } : {}) },
            ];
            afterState.rooms["cocos-island"].characters = [
              { slot, anchor: "floor", pose: "stand", x: 16, y: 0, at: swim.to, facing, ...(buoyant ? { holding: afterRing.id } : {}) },
            ];
            const beforeScene = buildScene(beforeState);
            const afterScene = buildScene(afterState);
            const beforeSwimmer = beforeScene.entities[`character/${slot}`];
            const afterSwimmer = afterScene.entities[`character/${slot}`];
            const anchors = anchorsFor(slot, afterSwimmer.base, afterSwimmer.facing, afterSwimmer.action);
            const offset = afterSwimmer.waterOffset ?? 0;
            const mouth = { x: afterSwimmer.contact.x + anchors.mouth.x, y: afterSwimmer.contact.y + anchors.mouth.y + offset };
            const head = { x: afterSwimmer.contact.x + anchors.head.x, y: afterSwimmer.contact.y + anchors.head.y + offset };

            let api!: ReturnType<typeof useDelight>;
            function Host() {
              api = useDelight({ soundOn: false, reduced, cue: hoisted.cue, getScene: () => afterScene, cook: () => {} });
              return null;
            }
            let localTree!: TestRenderer.ReactTestRenderer;
            await act(async () => {
              localTree = TestRenderer.create(<Host />);
            });
            await act(async () => {
              api.landed(
                {
                  id: afterSwimmer.id,
                  room: "cocos-island",
                  kind: "floor",
                  contact: afterSwimmer.contact,
                  attachment: afterSwimmer.attachment,
                } as any,
                beforeSwimmer,
                beforeScene,
                afterScene,
                afterSwimmer.id
              );
            });

            // Must emit both midpoint wake splash + destination splash (total 2 splashes).
            const splashes = api.effects.filter((e) => e.kind === "splash");
            expect(splashes).toHaveLength(2);
            for (const eff of api.effects) {
              expect(eff.waterline).toBe(true);
              const particles = particlesOf(eff.kind, effectSeed(eff.key), !!eff.waterline);
              const length = effectLength[eff.kind];
              for (const p of particles) {
                for (const progress of progressSamples) {
                  const s = sampleParticle(p, progress, length, reduced);
                  if (s.opacity <= 0) continue;
                  const cx = eff.x + s.x;
                  const cy = eff.y + s.y;
                  expect(cy - s.radius, `${swim.label} slot=${slot} buoyant=${buoyant} facing=${facing} ${eff.kind} t=${progress}`).toBeGreaterThan(mouth.y);
                  expect(Math.hypot(cx - mouth.x, cy - mouth.y)).toBeGreaterThan(s.radius);
                  expect(Math.hypot(cx - head.x, cy - head.y)).toBeGreaterThan(s.radius);
                }
              }
            }
            await act(async () => localTree.unmount());
          }
        }
      }
    }
  });
});
