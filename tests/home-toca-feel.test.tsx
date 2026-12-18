import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";
import { instance, starterHome } from "../src/home/model";
import { buildScene } from "../src/home/scene/graph";
import { resolve } from "../src/home/scene/resolve";
import { roomPoint, type CharacterBase, type Facing } from "../src/home/scene/types";
import { buildingLayout, roomOrigin } from "../src/home/camera";
import { focusCamera } from "../src/home/runtime/CameraController";
import { locationIds as roomIds } from "../src/home/catalogMore";
import { surfacePoint } from "../src/home/geometry";
import { islanderPoint, companionPoint } from "../src/islander/rig/anchors";
import {
  authoredTargetAngle,
  poseHandoff,
  settleContactThreshold,
  settleLeanAngle,
  socketSupportBounds,
  supportEntry,
  transformAboutPivot,
} from "../src/home/runtime/poseHandoff";
import { poseAckKey } from "../src/home/runtime/poseAck";
import { poseToken } from "../src/home/runtime/poseBank";
import { carryBinding, limbBottom, renderAnchors } from "../src/home/runtime/rigGeometry";
import { settleLateralEnvelope, settleProgress } from "../src/home/runtime/settle";
import { DANGLE_AFTER_MS, emptyCarrySpring, stepCarrySpring } from "../src/home/runtime/delight";
import { carriedPropPose, carryArticulation, carryRigPivotY, targetSettleAffine, transformTargetPoint } from "../src/home/runtime/handFeel";
import { ACTOR_GRAB_REACH_PT, pickEntity, prepareHits } from "../src/home/runtime/pick";
import { createFeedback, HOVER_TICK_COOLDOWN_MS, type HomeSound } from "../src/home/runtime/homeSound";
import { buildSupportPlanes, DragOverlay } from "../src/home/runtime/DragOverlay";
import { SettleArt } from "../src/home/runtime/SettleArt";
import { CarriedCharacter } from "../src/home/runtime/CarriedCharacter";
import { TargetCue } from "../src/home/runtime/TargetCue";
import { useDelight } from "../src/home/runtime/useDelight";
import { emptyDragSlot, useInteraction, type FeelEvent, type Interaction } from "../src/home/runtime/useInteraction";
import { restingFlagsOf } from "../src/home/runtime/restingState";

const hoisted = vi.hoisted(() => ({
  play: vi.fn(),
  haptic: vi.fn(),
  hoverTick: vi.fn(() => true),
  stop: vi.fn(),
  frameCallbacks: [] as { fn: (info: { timestamp: number; timeSincePreviousFrame: number | null }) => void; active: boolean }[],
  gestureHandlers: {} as Record<string, (...args: unknown[]) => void>,
}));

vi.mock("../src/home/runtime/homeSound", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/home/runtime/homeSound")>();
  return {
    ...actual,
    useHomeFeedback: () => ({
      play: hoisted.play,
      haptic: hoisted.haptic,
      hoverTick: hoisted.hoverTick,
      stop: hoisted.stop,
    }),
  };
});

vi.mock("react-native", () => ({
  AppState: { addEventListener: () => ({ remove() {} }), currentState: "active" },
  Platform: { OS: "ios" },
  View: "View",
  Image: "Image",
  Text: "Text",
  StyleSheet: { absoluteFill: { position: "absolute", left: 0, top: 0, right: 0, bottom: 0 } },
}));
vi.mock("react-native-svg", () =>
  Object.fromEntries(
    ["G", "Circle", "Ellipse", "Rect", "Path", "Defs", "ClipPath", "Pattern", "LinearGradient", "Stop", "Filter", "FeColorMatrix", "Text"].map(
      (k) => [k, k]
    ).concat([["default", "Svg"]])
  )
);
vi.mock("react-native-reanimated", () => ({
  default: { View: "AnimatedView", createAnimatedComponent: () => "AnimatedGroup" },
  useSharedValue: (v: unknown) =>
    React.useRef({
      value: v,
      set(n: unknown) {
        this.value = typeof n === "function" ? (n as (cur: unknown) => unknown)(this.value) : n;
      },
      get() {
        return this.value;
      },
      modify(fn: (cur: unknown) => unknown) {
        const next = fn(this.value);
        if (next !== undefined) this.value = next;
      },
    }).current,
  useDerivedValue: (fn: () => unknown) => ({ get value() { return fn(); } }),
  useAnimatedStyle: (fn: () => unknown) => ({ evaluate: fn }),
  useAnimatedProps: (fn: () => unknown) => ({ evaluate: fn }),
  useAnimatedReaction: () => {},
  useFrameCallback: (fn: (info: { timestamp: number; timeSincePreviousFrame: number | null }) => void, autostart = true) => {
    const entry = React.useRef({ fn, active: autostart }).current;
    entry.fn = fn;
    if (!hoisted.frameCallbacks.includes(entry)) hoisted.frameCallbacks.push(entry);
    return React.useRef({
      setActive: (next: boolean) => {
        entry.active = next;
      },
    }).current;
  },
  withTiming: (v: unknown) => v,
  cancelAnimation: () => {},
  runOnJS: (fn: unknown) => fn,
  runOnUI: (fn: unknown) => fn,
  Easing: { linear: (t: number) => t },
}));
vi.mock("react-native-gesture-handler", () => ({
  GestureDetector: "GestureDetector",
  Gesture: {
    Manual: () => {
      const chain: Record<string, unknown> = {};
      for (const name of ["onTouchesDown", "onTouchesMove", "onTouchesUp", "onTouchesCancelled"]) {
        chain[name] = (fn: (...args: unknown[]) => void) => {
          hoisted.gestureHandlers[name] = fn;
          return chain;
        };
      }
      return chain;
    },
  },
}));
vi.mock("../src/home/art/illustrated", () => ({
  illustratedProps: new Proxy({}, { get: () => () => 1 }),
  paintedProp: () => undefined,
}));

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => {
  hoisted.play.mockClear();
  hoisted.haptic.mockClear();
  hoisted.hoverTick.mockClear();
  hoisted.stop.mockClear();
  hoisted.frameCallbacks.length = 0;
  for (const k of Object.keys(hoisted.gestureHandlers)) delete hoisted.gestureHandlers[k];
  vi.useRealTimers();
});

describe("Build 14 Wave 2 — Island Home Toca Boca Feel Overhaul", () => {
  it("renders empty-bed incoming blanket occupancy BEFORE save commit (zero late-cover pop)", async () => {
    const state = starterHome();
    // Ensure the bed starts completely empty in the committed save.
    state.rooms.home.characters.forEach((c) => {
      c.socket = undefined;
      c.pose = "stand";
    });
    const scene = buildScene(state);
    const bed = Object.values(scene.rooms.home.entities).find((e) => e.item?.item === "bed")!;
    expect(bed.children).toEqual([]);

    const hero = scene.entities["character/0"];
    const bedSocket = scene.rooms.home.sockets.find((t) => t.owner === bed.id && t.base === "lie")!;
    const settleSlot = {
      ...emptyDragSlot(),
      id: hero.id,
      subject: hero,
      ready: true,
      painted: true,
      phase: "settling" as const,
      settleAt: 1000,
      proposal: {
        kind: "socket" as const,
        id: hero.id,
        room: "home" as const,
        attachment: bedSocket.attachment,
        contact: bedSocket.contact,
        base: "lie" as const,
        facing: bedSocket.facing,
        target: bedSocket.id,
        revision: scene.revision,
        reason: "bed",
        moves: [],
      },
    };
    const flags = restingFlagsOf([settleSlot, emptyDragSlot()], []);
    expect(flags.fronts).toContain(bed.id);

    const interaction = {
      slots: { value: [settleSlot, emptyDragSlot()] },
      clock: { value: 1050 },
      camera: { value: { a: 1, d: 1, tx: 0, ty: 0 } },
      restingFlags: { value: flags },
      poseLayouts: { value: {} },
      acknowledgePose: () => {},
      forgetPose: () => {},
      ready: () => {},
      unready: () => {},
    } as unknown as Interaction;

    let tree!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = TestRenderer.create(
        <DragOverlay
          scene={scene}
          pickups={[]}
          interaction={interaction}
          building={buildingLayout(4)}
          reduced={false}
        />
      );
    });

    const supportFront = tree.root.findByProps({ testID: `support-front-${bed.id}` });
    expect(supportFront.props.style[1].evaluate().opacity).toBe(1);
    // Even though the saved bed has zero occupants, SupportFront renders the blanket front immediately.
    expect(supportFront.findAllByProps({ testID: "painted-seat-front-bed" }).length).toBeGreaterThan(0);

    // During hover over an empty bed, SupportFront stays clear of the carried character until release/settle tuck.
    const hoverFlags = restingFlagsOf(
      [{ ...settleSlot, phase: "dragging", settleAt: 0 }, emptyDragSlot()],
      []
    );
    expect(hoverFlags.fronts).toEqual([]);
    (interaction.restingFlags as { value: typeof hoverFlags }).value = hoverFlags;
    expect(supportFront.props.style[1].evaluate().opacity).toBe(0);

    await act(async () => tree.unmount());
  });

  it("R1-01: uses each rig's actual authored orientation across species/poses/facings with 0° swap jump (including inside-bed release)", () => {
    // Measure each rig's actual intrinsic authored orientation directly from src/islander/rig/anchors.ts
    // by transforming a downward body vector (0, 100) through islanderPoint / companionPoint.
    const measureAuthoredDeg = (slot: 0 | 1 | 2, base: CharacterBase, facing: Facing): number => {
      const rigFacing = facing === "left" ? "left" : "right";
      const a =
        slot === 0
          ? islanderPoint([40, 20], base, rigFacing)
          : companionPoint(slot === 1 ? "pip" : "crab", [60, 20], base, rigFacing);
      const b =
        slot === 0
          ? islanderPoint([40, 120], base, rigFacing)
          : companionPoint(slot === 1 ? "pip" : "crab", [60, 120], base, rigFacing);
      // Downward vector (0, +100) corresponds to 0°; CSS/RN CW rotation maps (0,1) -> (-sin a, cos a).
      const deg = (Math.atan2(-(b.x - a.x), b.y - a.y) * 180) / Math.PI;
      return Math.abs(deg) < 1e-6 ? 0 : deg;
    };

    const support = { left: 70, top: 234, width: 248, height: 110, base: 420 };
    const approaches = [
      { label: "outside-approach", from: { x: 260, y: 120 }, to: { x: 122, y: 292 } },
      { label: "inside-release", from: { x: 140, y: 270 }, to: { x: 122, y: 292 } },
    ] as const;

    const cases: [0 | 1 | 2, CharacterBase, Facing][] = [];
    for (const slot of [0, 1, 2] as const) {
      for (const base of ["stand", "sit", "lie", "bathe"] as const) {
        if (slot === 2 && base === "bathe") continue;
        for (const facing of ["front", "right", "left"] as const) {
          cases.push([slot, base, facing]);
        }
      }
    }

    for (const [slot, base, facing] of cases) {
      const actualIntrinsic = measureAuthoredDeg(slot, base, facing);
      const angle = authoredTargetAngle(slot, base, facing);
      const lean = settleLeanAngle(base, facing);
      expect(angle, `slot=${slot} base=${base} facing=${facing}`).toBeCloseTo(actualIntrinsic, 5);

      for (const approach of approaches) {
        const swap = supportEntry(approach.from, approach.to, support);
        if (approach.label === "inside-release") expect(swap).toBe(0);

        // World orientation before vs after the exact opaque swap must agree to 0°.
        const atSwap = poseHandoff(swap, approach.from, approach.to, { x: 0, y: -80 }, { x: -30, y: -10 }, 24, angle, support, lean);
        const carryWorld = atSwap.carryRotation;
        const targetWorld = actualIntrinsic + atSwap.rotation;
        expect(targetWorld - carryWorld, `${approach.label} slot=${slot} ${base}/${facing}`).toBeCloseTo(0, 6);

        // When released already inside a bed/seat (swap === 0), target starts upright (0° world) matching carry!
        if (swap === 0) {
          expect(atSwap.targetOpacity).toBe(1);
          expect(targetWorld, `inside-release start slot=${slot} ${base}/${facing}`).toBeCloseTo(0, 6);
        }

        // Exact resting orientation at arrival (p = 1).
        const end = poseHandoff(1, approach.from, approach.to, { x: 0, y: -80 }, { x: -30, y: -10 }, 24, angle, support, lean);
        expect(end.rotation).toBe(0);
        expect(end.x).toBeCloseTo(0, 5);
        expect(end.y).toBeCloseTo(0, 5);
      }
    }

    // Spot-check key species values explicitly: Human lie ±90°, Pip lie ±18°, Human sit 0°, Crab lie 0°.
    expect(authoredTargetAngle(0, "lie", "front")).toBe(-90);
    expect(authoredTargetAngle(0, "lie", "left")).toBe(90);
    expect(authoredTargetAngle(0, "sit", "front")).toBe(0);
    expect(authoredTargetAngle(0, "bathe", "left")).toBe(0);
    expect(authoredTargetAngle(1, "lie", "front")).toBe(-18);
    expect(authoredTargetAngle(1, "lie", "left")).toBe(18);
    expect(authoredTargetAngle(2, "lie", "front")).toBe(0);
    expect(authoredTargetAngle(2, "lie", "left")).toBe(0);
  });

  it("carries bounded release velocity smoothly into settleProgress and lands exactly at cap", () => {
    const base = settleProgress(48, false, 240, 0);
    const boosted = settleProgress(48, false, 240, 18);
    const easedBack = settleProgress(48, false, 240, -10);
    expect(boosted).toBeGreaterThan(base);
    expect(easedBack).toBeLessThan(base);
    expect(settleProgress(240, false, 240, 18)).toBe(1);
    expect(settleProgress(0, true, 240, 18)).toBe(1);
    expect(settleLateralEnvelope(40, false, 240)).toBeGreaterThan(0);
    expect(settleLateralEnvelope(240, false, 240)).toBe(0);
    expect(settleLateralEnvelope(40, true, 240)).toBe(0);
  });

  it("resolves immediate drop targets on release:true without 60ms pending lag", () => {
    const state = starterHome();
    const scene = buildScene(state);
    const index = scene.rooms.home;
    const hero = scene.entities["character/0"];
    const first = index.sockets.find((t) => !t.pet && !t.hidden)!;
    const second = index.sockets.find((t) => t.id !== first.id && !t.pet && !t.hidden) ?? first;
    // Construct two non-core targets to exercise the 60ms pending rule directly.
    const customIndex = {
      ...index,
      targets: [
        { ...first, id: "seat-a", contact: roomPoint(200, 400), core: { left: 190, top: 390, width: 20, height: 20 }, activation: undefined },
        { ...second, id: "seat-b", contact: roomPoint(300, 400), core: { left: 290, top: 390, width: 20, height: 20 }, activation: undefined },
      ],
      buckets: {},
    };
    const prev = resolve(customIndex, hero, roomPoint(215, 400), { scale: 1, contact: roomPoint(215, 400), now: 1000 });
    expect(prev.target).toBe("seat-a");

    // Hovering near seat-b (< 60ms): holds pending to avoid flicker.
    const hover = resolve(customIndex, hero, roomPoint(282, 400), { scale: 1, contact: roomPoint(282, 400), previous: prev, now: 1015, release: false });
    expect(hover.pending?.target).toBe("seat-b");

    // Finger-up with release:true immediately resolves seat-b without 60ms wait.
    const released = resolve(customIndex, hero, roomPoint(282, 400), { scale: 1, contact: roomPoint(282, 400), previous: hover, pending: hover.pending, now: 1020, release: true });
    expect(released.target).toBe("seat-b");
    expect(released.kind).toBe("socket");
  });

  it("widens tabletop drop strip to 72 units (±32 succeeds) with softer 45% overlap and generous seat activation + bed hysteresis", () => {
    const state = starterHome();
    // Move characters aside so food drops onto the test table aren't intercepted by a nearby mouth.
    state.rooms.home.characters.forEach((c) => { c.x = 1; c.y = 10; c.socket = undefined; c.pose = "stand"; });
    state.rooms.home.instances.push(
      instance("test-table", "table", 8, 5),
      instance("test-mango", "mango", 1, 9),
      instance("test-chair", "chair", 13, 3),
      instance("test-stool", "stool", 14, 7),
      instance("test-bench", "bench", 11, 3),
      instance("test-armchair", "armchair", 12, 8)
    );
    const scene = buildScene(state);
    const index = scene.rooms.home;
    const mango = scene.entities["home/item/test-mango"];
    const table = state.rooms.home.instances.find((i) => i.id === "test-table")!;
    const surface = surfacePoint(table);

    // Every vertical offset across ±32 room units lands cleanly on the tabletop.
    for (const dy of [-32, -24, -17, 0, 17, 24, 32]) {
      const drop = resolve(index, mango, roomPoint(surface.x, surface.y + dy), { scale: 0.5, release: true });
      expect(drop.kind, `table dy=${dy}`).toBe("surface");
      expect(drop.attachment).toMatchObject({ kind: "surface", parent: "home/item/test-table" });
    }

    // Softer horizontal edge overlap (>= 45% instead of 60%) succeeds on the tabletop edge.
    const tableSurface = index.surfaces.find((t) => t.owner === "home/item/test-table")!;
    expect(tableSurface.support?.height).toBe(72);
    const leftEdgeX = tableSurface.support!.left + 1;
    const edgeDrop = resolve(index, mango, roomPoint(leftEdgeX, surface.y), { scale: 1, release: true });
    expect(edgeDrop.kind).toBe("surface");

    // Chairs, armchairs, stools, and benches all expose authored cushion activation regions and acquire smoothly.
    const hero = scene.entities["character/0"];
    for (const itemId of ["home/item/test-chair", "home/item/test-stool", "home/item/test-bench", "home/item/test-armchair"]) {
      const seatTarget = index.sockets.find((t) => t.owner === itemId && !t.pet)!;
      expect(seatTarget.activation, `${itemId} activation`).toBeDefined();
      const actBox = seatTarget.activation!;
      const drop = resolve(index, hero, roomPoint(actBox.left + actBox.width * 0.75, actBox.top + actBox.height * 0.8), {
        scale: 0.5,
        contact: roomPoint(actBox.left + actBox.width * 0.75, actBox.top + actBox.height * 0.8),
        release: true,
      });
      expect(drop.kind, `${itemId} drop`).toBe("socket");
      expect(drop.base).toBe("sit");
    }

    // Bed entry/exit hysteresis prevents flickering right at the mattress bottom edge.
    const bed = Object.values(index.entities).find((e) => e.item?.item === "bed")!;
    const bedTarget = index.sockets.find((t) => t.owner === bed.id && t.base === "lie" && !t.pet)!;
    const bedAct = bedTarget.activation!;
    const cx = bedAct.left + bedAct.width / 2;
    const inside = resolve(index, hero, roomPoint(cx, bedAct.top + bedAct.height - 2), {
      scale: 1,
      contact: roomPoint(cx, bedAct.top + bedAct.height - 2),
    });
    expect(inside.target).toBe(bedTarget.id);
    // Moving 8 room units past the edge while retaining previous bed target stays locked (no edge flicker).
    const slightOut = resolve(index, hero, roomPoint(cx, bedAct.top + bedAct.height + 8), {
      scale: 1,
      contact: roomPoint(cx, bedAct.top + bedAct.height + 8),
      previous: inside,
    });
    expect(slightOut.target).toBe(bedTarget.id);
    // Pulling clearly away from the mattress releases cleanly to floor.
    const farOut = resolve(index, hero, roomPoint(cx, bedAct.top + bedAct.height + 125), {
      scale: 1,
      contact: roomPoint(cx, bedAct.top + bedAct.height + 125),
      previous: inside,
    });
    expect(farOut.kind).toBe("floor");
  });

  it("drives carried characters with a continuous momentum-coupled spring (no 160ms snap) and respects Reduce Motion", async () => {
    let spring = emptyCarrySpring();
    // Apply diagonal drag (both horizontal AND vertical velocity).
    for (let i = 0; i < 8; i++) {
      spring = stepCarrySpring(spring, 640, -480, 0, 16, false);
    }
    expect(spring.swayAngle).toBeGreaterThan(2);
    expect(spring.limbAngle).toBeLessThan(-2);
    expect(spring.stretchY).toBeGreaterThan(0.005);

    // Stop moving: momentum smoothly carries through past 160ms (never snapped to 0) and feeds into dangle.
    let still = 0;
    for (let i = 0; i < 12; i++) {
      still += 16;
      spring = stepCarrySpring(spring, 0, 0, still, 16, false);
    }
    expect(still).toBeGreaterThan(160);
    expect(Math.abs(spring.swayVelocity) + Math.abs(spring.limbVelocity)).toBeGreaterThan(0.5);

    // Continue stationary past DANGLE_AFTER_MS into autonomous gentle pendulum sway.
    for (let i = 0; i < 30; i++) {
      still += 16;
      spring = stepCarrySpring(spring, 0, 0, still, 16, false);
    }
    expect(still).toBeGreaterThan(DANGLE_AFTER_MS + 200);
    expect(Math.abs(spring.swayAngle) + Math.abs(spring.limbAngle)).toBeGreaterThan(0.1);

    // Reduce Motion cleanly zeroes all spring outputs.
    const reducedSpring = stepCarrySpring(spring, 640, -480, 0, 16, true);
    expect(reducedSpring).toEqual({
      swayAngle: 0,
      swayVelocity: 0,
      limbAngle: 0,
      limbVelocity: 0,
      stretchY: 0,
      stretchVelocity: 0,
      kickPhase: 0,
    });

    // CarriedCharacter mounts only 3 lean expression frames inside the continuous rig (down from 15 flipbook copies).
    const scene = buildScene(starterHome());
    const hero = scene.entities["character/0"];
    const slot = {
      ...emptyDragSlot(),
      id: hero.id,
      subject: hero,
      ready: true,
      phase: "dragging" as const,
      liftedAt: 1000,
      lag: 5.5,
      stretchY: 0.025,
    };
    const art = carryArticulation(slot, 1200, false);
    expect(art.skewDeg).toBeGreaterThan(2);
    expect(art.scaleY).toBeCloseTo(1.025, 4);
    expect(carryArticulation(slot, 1200, true)).toEqual({ skewDeg: 0, counterTiltDeg: 0, scaleX: 1, scaleY: 1 });

    const interaction = { slots: { value: [slot, emptyDragSlot()] }, clock: { value: 1200 } } as unknown as Interaction;
    let tree!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = TestRenderer.create(
        <CarriedCharacter entity={hero} index={0} interaction={interaction} reduced={false} renderCharacter={() => React.createElement("Body")} />
      );
    });
    expect(tree.root.findAllByProps({ testID: "carry-continuous-rig" })).toHaveLength(1);
    expect(tree.root.findAll((n) => typeof n.props?.testID === "string" && n.props.testID.startsWith("carry-face-"))).toHaveLength(3);
    await act(async () => tree.unmount());
  });

  it("renders live outcome hover previews for bed, chair seat, and tabletop surfaces", async () => {
    const state = starterHome();
    state.rooms.home.instances.push(instance("chair-preview", "chair", 6, 4), instance("table-preview", "table", 9, 5));
    const scene = buildScene(state);
    const bedTarget = scene.rooms.home.sockets.find((t) => t.base === "lie")!;
    const chairTarget = scene.rooms.home.sockets.find((t) => t.owner === "home/item/chair-preview")!;
    const tableTarget = scene.rooms.home.surfaces.find((t) => t.owner === "home/item/table-preview")!;
    const interaction = {
      restingFlags: { value: { dragTargets: [bedTarget.id, chairTarget.id, tableTarget.id] } },
    } as unknown as Interaction;

    let tree!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = TestRenderer.create(
        <>
          <TargetCue target={bedTarget} interaction={interaction} />
          <TargetCue target={chairTarget} interaction={interaction} />
          <TargetCue target={tableTarget} interaction={interaction} />
        </>
      );
    });
    expect(tree.root.findAllByProps({ testID: "bed-hover-silhouette" })).toHaveLength(1);
    expect(tree.root.findAllByProps({ testID: "bed-hover-zzz" })).toHaveLength(1);
    expect(tree.root.findAllByProps({ testID: "seat-hover-silhouette" })).toHaveLength(1);
    expect(tree.root.findAllByProps({ testID: "table-landing-spot" })).toHaveLength(1);
    await act(async () => tree.unmount());
  });

  it("expands actor grab forgiveness (22pt), prioritizes the character near furniture, and throttles hover ticks", () => {
    expect(ACTOR_GRAB_REACH_PT).toBe(22);
    const state = starterHome();
    const scene = buildScene(state);
    const hero = scene.entities["character/0"];
    const hits = prepareHits(scene).home;
    const movable: Record<string, boolean> = Object.fromEntries(
      Object.values(scene.rooms.home.entities).map((e) => [e.id, !!e.character || !!e.body?.portable])
    );
    // Touch 18 screen points outside the character's painted torso silhouette still grabs the character.
    const heroFallback = hits.find((h) => h.id === hero.id && h.fallback && h.shape.kind === "box")!;
    const box = heroFallback.shape as { kind: "box"; left: number; top: number; width: number; height: number };
    const nearEdge = roomPoint(box.left - 18, box.top + box.height * 0.45);
    expect(pickEntity(hits, nearEdge, 1, movable)).toBe(hero.id);

    // Quiet magnet-enter hover tick enforces cooldown and respects Sound Off.
    const played: HomeSound[] = [];
    let now = 1000;
    const feedback = createFeedback({
      create: (sound) => ({ play: () => played.push(sound), seekTo: () => undefined, pause: () => {}, remove: () => {}, volume: 0.8 }),
      haptic: () => {},
      now: () => now,
    });
    expect(feedback.hoverTick()).toBe(false); // Sound off
    feedback.setLive(true);
    expect(feedback.hoverTick()).toBe(true);
    now += HOVER_TICK_COOLDOWN_MS - 10;
    expect(feedback.hoverTick()).toBe(false); // Cooldown suppresses chatter
    now += 20;
    expect(feedback.hoverTick()).toBe(true);
    expect(played).toEqual(["pick", "pick"]);
  });

  it("R1-02: keeps held items locked (0 drift) to the transformed hand across species, facings, reversals, vertical motion, bed/seat settle, and regrab", async () => {
    const state = starterHome();
    // Ensure all 3 species are standing in home room, and give hero a cup in hand for live DragOverlay check.
    const cup = instance("held-cup", "coconut-drink", 4, 5);
    state.rooms.home.instances.push(cup);
    state.rooms.home.characters[0].holding = cup.id;
    state.rooms.home.characters[0].socket = undefined;
    state.rooms.home.characters[0].pose = "stand";
    const scene = buildScene(state);
    const support = { left: 70, top: 234, width: 248, height: 110, base: 420 };
    const from = { x: 260, y: 120 };
    const to = { x: 122, y: 292 };

    // 1. Exhaustive deterministic geometry check across all 3 species × both facings.
    for (const id of ["character/0", "character/1", "character/2"] as const) {
      for (const facing of ["right", "left"] as const) {
        const baseEntity = { ...scene.entities[id], facing, children: ["cup"], action: "hold" as const };
        const carryAnchors = renderAnchors(baseEntity, true, 0, 0);
        const carryFrame = renderAnchors(
          baseEntity.character?.slot === 1 ? { ...baseEntity, children: [] } : baseEntity,
          true,
          0,
          0
        ).bounds;
        const pivotY = carryRigPivotY(carryFrame.top);
        const start = carryBinding(baseEntity, { x: 0, y: 0 });

        for (const targetBase of ["lie", "sit"] as const) {
          const destEntity = { ...baseEntity, base: targetBase, facing, action: "hold" as const };
          const destAnchors = renderAnchors(destEntity);
          const pose = {
            head: destAnchors.head,
            hand: destAnchors.hand,
            bottom: limbBottom(destEntity),
            angle: authoredTargetAngle(destEntity.character!.slot, targetBase, facing),
            lean: settleLeanAngle(targetBase, facing),
          };

          // A. Carry drag: forward, reversal, vertical lift/drop.
          for (const [lag, stretchY] of [
            [10, 0.04],
            [-10, -0.02],
            [6.5, 0.03],
          ] as const) {
            const dragSlot = {
              ...emptyDragSlot(),
              id,
              subject: baseEntity,
              ready: true,
              phase: "dragging" as const,
              lag,
              stretchY,
            };
            const a = carryArticulation(dragSlot, 1000, false);
            // Independent ground-truth RN transform order: rotate * skewX * scaleX * scaleY around (0, pivotY) + start.
            const rad = (a.counterTiltDeg * Math.PI) / 180;
            const skew = Math.tan((a.skewDeg * Math.PI) / 180);
            const sx = carryAnchors.hand.x * a.scaleX;
            const sy = (carryAnchors.hand.y - pivotY) * a.scaleY;
            const kx = sx + skew * sy;
            const expectedHand = {
              x: kx * Math.cos(rad) - sy * Math.sin(rad) + start.x,
              y: kx * Math.sin(rad) + sy * Math.cos(rad) + pivotY + start.y,
            };
            const prop = carriedPropPose(dragSlot, 1000, false, carryAnchors.hand, carryAnchors.head, pivotY, start, pose, true, support);
            expect(Math.hypot(prop.x - expectedHand.x, prop.y - expectedHand.y), `${id}/${facing} drag lag=${lag}`).toBeLessThan(1e-6);
            expect(prop.rotateDeg).toBeCloseTo(a.counterTiltDeg, 6);
          }

          // B. Settle (pre-swap, post-swap with support clamp, final arrival p=1) + mid-settle regrab pause.
          for (const [phase, elapsed, pausedElapsed] of [
            ["settling", 20, 0],   // pre-swap carry rotation
            ["settling", 100, 0],  // post-swap target rotation
            ["settling", 240, 0],  // final resting arrival
            ["pending", 0, 100],   // regrab paused mid-settle
          ] as const) {
            const settleSlot = {
              ...emptyDragSlot(),
              id,
              subject: baseEntity,
              ready: true,
              phase,
              settleAt: 1000,
              pausedElapsed,
              duration: 240,
              lag: 8,
              stretchY: 0.03,
              releaseX: from.x,
              releaseY: from.y,
              targetX: to.x,
              targetY: to.y,
            };
            const now = 1000 + elapsed;
            const effElapsed = phase === "pending" ? pausedElapsed : elapsed;
            const p = settleProgress(effElapsed, false, 240, 0);
            const handoff = poseHandoff(
              p,
              from,
              to,
              { x: carryAnchors.head.x + start.x, y: carryAnchors.head.y + start.y },
              pose.head,
              pose.bottom,
              pose.angle,
              support,
              pose.lean
            );
            const prop = carriedPropPose(settleSlot, now, false, carryAnchors.hand, carryAnchors.head, pivotY, start, pose, true, support);
            if (handoff.targetOpacity > 0) {
              const a = carryArticulation(settleSlot, now, false);
              const affine = targetSettleAffine(handoff, pose.angle, a, false);
              const expected = transformTargetPoint(pose.hand, pose.head, handoff.x, handoff.y, affine);
              expect(Math.hypot(prop.x - expected.x, prop.y - expected.y), `${id}/${facing}/${targetBase} post-swap`).toBeLessThan(1e-6);
              expect(prop.rotateDeg).toBeCloseTo(affine.outerRotateDeg + affine.innerRotateDeg, 6);
              if (p === 1) {
                expect(prop.x).toBeCloseTo(pose.hand.x, 6);
                expect(prop.y).toBeCloseTo(pose.hand.y, 6);
                expect(prop.rotateDeg).toBe(0);
              }
            } else {
              const a = carryArticulation(settleSlot, now, false);
              const rad = (a.counterTiltDeg * Math.PI) / 180;
              const skew = Math.tan((a.skewDeg * Math.PI) / 180);
              const sx = carryAnchors.hand.x * a.scaleX;
              const sy = (carryAnchors.hand.y - pivotY) * a.scaleY;
              const kx = sx + skew * sy;
              const bodyHand = {
                x: kx * Math.cos(rad) - sy * Math.sin(rad),
                y: kx * Math.sin(rad) + sy * Math.cos(rad) + pivotY,
              };
              const tx = start.x + (pose.head.x - carryAnchors.head.x - start.x) * p;
              const ty = start.y + (pose.head.y - carryAnchors.head.y - start.y) * p;
              const expected = transformAboutPivot(bodyHand, carryAnchors.head, handoff.carryRotation, tx, ty);
              expect(Math.hypot(prop.x - expected.x, prop.y - expected.y), `${id}/${facing}/${targetBase} pre-swap`).toBeLessThan(1e-6);
            }
          }
        }
      }
    }

    // 2. Verify live rendered <DragOverlay> CarriedProp matches the exact transformed hand during bed settle.
    const hero = scene.entities["character/0"];
    const cupEntity = scene.entities["home/item/held-cup"];
    const bed = Object.values(scene.rooms.home.entities).find((e) => e.item?.item === "bed")!;
    const bedSocket = scene.rooms.home.sockets.find((t) => t.owner === bed.id && t.base === "lie")!;
    const lieToken = poseToken("lie", bedSocket.facing, "hold");
    const slot = {
      ...emptyDragSlot(),
      id: hero.id,
      subject: hero,
      ready: true,
      painted: true,
      phase: "dragging" as const,
      lag: 10,
      stretchY: 0.04,
      releaseX: from.x,
      releaseY: from.y,
      targetX: bedSocket.contact.x,
      targetY: bedSocket.contact.y,
      proposal: {
        kind: "socket" as const,
        id: hero.id,
        room: "home" as const,
        attachment: bedSocket.attachment,
        contact: bedSocket.contact,
        base: "lie" as const,
        facing: bedSocket.facing,
        target: bedSocket.id,
        revision: scene.revision,
        reason: "bed",
        moves: [],
      },
    };
    const clock = { value: 1000 };
    const interaction = {
      slots: { value: [slot, emptyDragSlot()] },
      clock,
      camera: { value: { a: 1, d: 1, tx: 0, ty: 0 } },
      restingFlags: { value: restingFlagsOf([slot, emptyDragSlot()], []) },
      poseLayouts: { value: { [poseAckKey(hero.id, lieToken)]: 1 } },
      acknowledgePose: () => {},
      forgetPose: () => {},
      ready: () => {},
      unready: () => {},
    } as unknown as Interaction;

    let tree!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = TestRenderer.create(
        <DragOverlay
          scene={scene}
          pickups={[{ id: hero.id, slot: 0, scene, generation: 1, epoch: 0, grip: { x: 0, y: 0 } }]}
          interaction={interaction}
          building={buildingLayout(4)}
          reduced={false}
        />
      );
    });
    const propView = tree.root.findByProps({ testID: `carried-prop-${cupEntity.id}` });
    const dragStyle = propView.props.style[1].evaluate();
    const expectedDrag = carriedPropPose(
      slot,
      1000,
      false,
      renderAnchors(hero, true, 0, 0).hand,
      renderAnchors(hero, true, 0, 0).head,
      carryRigPivotY(renderAnchors(hero, true, 0, 0).bounds.top),
      carryBinding(hero, { x: 0, y: 0 }),
      {
        head: renderAnchors({ ...hero, base: "lie", facing: bedSocket.facing }).head,
        hand: renderAnchors({ ...hero, base: "lie", facing: bedSocket.facing }).hand,
        bottom: limbBottom({ ...hero, base: "lie", facing: bedSocket.facing }),
        angle: authoredTargetAngle(hero.character!.slot, "lie", bedSocket.facing),
        lean: settleLeanAngle("lie", bedSocket.facing),
      },
      true
    );
    expect(dragStyle.transform[0].translateX).toBeCloseTo(expectedDrag.x, 5);
    expect(dragStyle.transform[1].translateY).toBeCloseTo(expectedDrag.y, 5);
    expect(dragStyle.transform[2].rotate).toBe(`${expectedDrag.rotateDeg}deg`);
    await act(async () => tree.unmount());
  });

  it("R1-03: deduplicates pickup and landing cues by capture/settle identity token (delayed drag >200ms, two-finger play, delayed commit >600ms)", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(1000);
    const scene = buildScene(starterHome());
    const hero = scene.entities["character/0"];
    const pip = scene.entities["character/1"];
    let api!: ReturnType<typeof useDelight>;
    function Host() {
      api = useDelight({ soundOn: true, reduced: false, cue: () => {}, getScene: () => scene, cook: () => {} });
      return null;
    }
    let tree!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = TestRenderer.create(<Host />);
    });

    // 1. Pending touch (cancelAction only) + wait 250ms (>140ms) + drag pickup + duplicate token call => EXACTLY ONE lift!
    const tokenA = { generation: 1, epoch: 0 };
    await act(async () => {
      api.cancelAction(hero.id);
    });
    expect(hoisted.play.mock.calls).toEqual([]);
    vi.advanceTimersByTime(250);
    await act(async () => {
      api.pickedUp(hero, tokenA);
    });
    vi.advanceTimersByTime(250);
    await act(async () => {
      api.pickedUp(hero, tokenA);
    });
    expect(hoisted.play.mock.calls).toEqual([["lift"]]);
    expect(hoisted.haptic.mock.calls).toEqual([["pickup"]]);

    hoisted.play.mockClear();
    hoisted.haptic.mockClear();

    // 2. Two-finger simultaneous drags & settleContacts before either JS commit, PLUS delayed JS commit >600ms!
    const tokenB = { generation: 2, epoch: 0 };
    const pa = resolve(scene.rooms.home, hero, roomPoint(400, 500), { scale: 1, floorOnly: true, release: true });
    const pb = resolve(scene.rooms.home, pip, roomPoint(600, 500), { scale: 1, floorOnly: true, release: true });
    await act(async () => {
      api.pickedUp(pip, tokenB);
      api.settleContact(pa, hero, tokenA);
      api.settleContact(pb, pip, tokenB);
    });
    const afterContacts = hoisted.play.mock.calls.length;
    expect(hoisted.play.mock.calls).toEqual([["lift"], ["cloth"], ["cloth"]]);

    // Delay JS commits by 1200ms (far past the old 500ms wall-clock window) and commit both slots.
    vi.advanceTimersByTime(1200);
    await act(async () => {
      api.landed(pa, hero, scene, scene, hero.id, tokenA);
      api.landed(pb, pip, scene, scene, pip.id, tokenB);
    });
    // Zero duplicate landing sounds!
    expect(hoisted.play.mock.calls.length).toBe(afterContacts);

    // 3. Even legacy token-less two-slot settleContact calls don't clobber each other.
    hoisted.play.mockClear();
    await act(async () => {
      api.settleContact(pa, hero);
      api.settleContact(pb, pip);
    });
    const legacyBefore = hoisted.play.mock.calls.length;
    vi.advanceTimersByTime(900);
    await act(async () => {
      api.landed(pa, hero, scene, scene);
      api.landed(pb, pip, scene, scene);
    });
    expect(hoisted.play.mock.calls.length).toBe(legacyBefore);

    await act(async () => tree.unmount());
  });

  it("R1-04: triggers settle-contact at exact supportEntry (outside, inside, varied angles, Reduce Motion) and never on cancelled bed restore", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(10000);
    const state = starterHome();
    state.rooms.home.characters.forEach((c, idx) => {
      c.socket = undefined;
      c.pose = "stand";
      c.x = idx === 0 ? 6 : 12 + idx;
      c.y = idx === 0 ? 8 : 9;
    });
    const scene = buildScene(state);
    const building = buildingLayout(4);
    const homeOrigin = roomOrigin(roomIds.indexOf("home"), building);
    const bed = Object.values(scene.rooms.home.entities).find((e) => e.item?.item === "bed")!;
    const bedSocket = scene.rooms.home.sockets.find((t) => t.owner === bed.id && t.base === "lie" && !t.pet)!;
    const box = bedSocket.activation ?? bedSocket.core;
    const bedFootprint = {
      left: box.left + homeOrigin.x,
      top: box.top + homeOrigin.y,
      width: box.width,
      height: box.height,
    };
    const bedDest = { x: homeOrigin.x + bedSocket.contact.x, y: homeOrigin.y + bedSocket.contact.y };
    const bedProposal = {
      kind: "socket" as const,
      id: "character/0",
      room: "home" as const,
      attachment: bedSocket.attachment,
      contact: bedSocket.contact,
      base: "lie" as const,
      facing: bedSocket.facing,
      target: bedSocket.id,
      revision: scene.revision,
      reason: "bed",
      moves: [],
    };

    // 1. Pure threshold matches supportEntry from every approach direction & inside-mattress drop.
    const approaches = [
      { name: "above", from: { x: bedFootprint.left + bedFootprint.width / 2, y: bedFootprint.top - 120 } },
      { name: "below", from: { x: bedFootprint.left + bedFootprint.width / 2, y: bedFootprint.top + bedFootprint.height + 120 } },
      { name: "left", from: { x: bedFootprint.left - 140, y: bedFootprint.top + bedFootprint.height / 2 } },
      { name: "right", from: { x: bedFootprint.left + bedFootprint.width + 140, y: bedFootprint.top + bedFootprint.height / 2 } },
      { name: "inside", from: { x: bedFootprint.left + bedFootprint.width / 2, y: bedFootprint.top + bedFootprint.height / 2 } },
    ];
    for (const a of approaches) {
      const expected = supportEntry(a.from, bedDest, bedFootprint);
      const actual = settleContactThreshold(a.from, bedDest, bedProposal, scene.rooms.home, scene.entities, homeOrigin);
      expect(actual, a.name).toBeCloseTo(expected, 6);
      if (a.name === "inside") expect(actual).toBe(0);
      else expect(actual).toBeGreaterThan(0);
    }

    // 2. Drive real useInteraction frame-by-frame for outside approach, inside release, cancelled bed restore, and Reduce Motion.
    const mountInteraction = async (reduced: boolean) => {
      const feelEvents: FeelEvent[] = [];
      let runtime!: Interaction;
      const viewport = { width: 800, height: 600 };
      const initialCamera = focusCamera(roomIds.indexOf("home"), viewport, building);
      function Host() {
        runtime = useInteraction({
          scene,
          building,
          viewport,
          initialCamera,
          reduced,
          designing: false,
          onCameraChange: () => {},
          onPickup: () => {},
          onCommit: () => {},
          onTap: () => {},
          onClear: () => {},
          onFeelEvent: (e) => feelEvents.push(e),
        });
        return null;
      }
      let tree!: TestRenderer.ReactTestRenderer;
      await act(async () => {
        tree = TestRenderer.create(<Host />);
      });
      const stepFrame = (ms: number) => {
        vi.advanceTimersByTime(ms);
        const now = Date.now();
        for (const cb of hoisted.frameCallbacks) {
          if (cb.active) cb.fn({ timestamp: now, timeSincePreviousFrame: ms });
        }
      };
      return { runtime, feelEvents, stepFrame, unmount: () => act(async () => tree.unmount()) };
    };

    // 2a. Outside-mattress approach: threshold > 0.65 (well past old 0.55); silent before entry, fires once at entry.
    {
      const h = await mountInteraction(false);
      const outsideFrom = { x: bedFootprint.left + bedFootprint.width / 2, y: bedFootprint.top - 220 };
      const expectedEntry = supportEntry(outsideFrom, bedDest, bedFootprint);
      expect(expectedEntry).toBeGreaterThan(0.7);
      h.runtime.animateProposal(bedProposal, undefined, outsideFrom);
      // Mark slot ready and kick settleAt on frame 1 (elapsed = 0).
      h.runtime.ready(0, "character/0", undefined, h.runtime.slots.get()[0].generation);
      h.stepFrame(16);
      // Advance until progress is ~0.60 (past old hardcoded 0.55, but BEFORE actual mattress entry >0.70!).
      let ticks = 0;
      const dur = h.runtime.slots.get()[0].duration ?? 240;
      while (ticks < 40) {
        const s = h.runtime.slots.get()[0];
        const p = settleProgress(Date.now() - s.settleAt, false, dur, 0);
        if (p >= 0.58) break;
        h.stepFrame(8);
        ticks++;
      }
      const pBefore = settleProgress(Date.now() - h.runtime.slots.get()[0].settleAt, false, dur, 0);
      expect(pBefore).toBeGreaterThanOrEqual(0.55);
      expect(pBefore).toBeLessThan(expectedEntry);
      expect(h.feelEvents.filter((e) => e.type === "settle-contact")).toHaveLength(0);

      // Continue ticking past expectedEntry -> fires EXACTLY ONCE with capture token.
      for (let i = 0; i < 60; i++) h.stepFrame(8);
      const contacts = h.feelEvents.filter((e) => e.type === "settle-contact");
      expect(contacts).toHaveLength(1);
      expect(contacts[0].type === "settle-contact" && contacts[0].token.generation).toBe(h.runtime.slots.get()[0].generation);
      await h.unmount();
    }

    // 2b. Inside-mattress release (supportEntry === 0): fires IMMEDIATELY on first settle frame!
    {
      const h = await mountInteraction(false);
      const insideFrom = { x: bedFootprint.left + bedFootprint.width / 2, y: bedFootprint.top + bedFootprint.height / 2 };
      h.runtime.animateProposal(bedProposal, undefined, insideFrom);
      h.runtime.ready(0, "character/0", undefined, h.runtime.slots.get()[0].generation);
      // First frame sets settleAt = now (elapsed = 0, progress = 0 >= contactThreshold 0)!
      h.stepFrame(16);
      const contacts = h.feelEvents.filter((e) => e.type === "settle-contact");
      expect(contacts).toHaveLength(1);
      await h.unmount();
    }

    // 2c. Cancelled bed drag restore: hovering over bed then cancelling NEVER fires settle-contact!
    {
      const h = await mountInteraction(false);
      const hero = scene.entities["character/0"];
      const cam = h.runtime.camera.get();
      const toScreen = (pt: { x: number; y: number }) => ({ x: pt.x * cam.a + cam.tx, y: pt.y * cam.d + cam.ty });
      const startPt = toScreen({ x: homeOrigin.x + hero.contact.x, y: homeOrigin.y + hero.contact.y - 40 });
      const bedPt = toScreen(bedDest);
      const manager = { activate: () => {}, end: () => {} };
      hoisted.gestureHandlers.onTouchesDown?.({ changedTouches: [{ id: 1, x: startPt.x, y: startPt.y }], allTouches: [{ id: 1 }] }, manager);
      hoisted.gestureHandlers.onTouchesMove?.({ changedTouches: [{ id: 1, x: bedPt.x, y: bedPt.y }], numberOfTouches: 1 });
      const slotDuringDrag = h.runtime.slots.get()[0];
      expect(slotDuringDrag.id).toBe(hero.id);
      expect(slotDuringDrag.proposal?.attachment.kind).toBe("socket");
      h.runtime.ready(0, hero.id, undefined, slotDuringDrag.generation);
      // Cancel the drag (restore to source) instead of releasing onto the bed.
      hoisted.gestureHandlers.onTouchesCancelled?.({ changedTouches: [{ id: 1, x: bedPt.x, y: bedPt.y }] }, manager);
      const restoredSlot = h.runtime.slots.get()[0];
      expect(restoredSlot.phase).toBe("settling");
      expect(restoredSlot.acceptedRelease).toBe(false);
      expect(restoredSlot.proposal).toBeUndefined();
      // Step through the full restore animation: ZERO settle-contact events!
      for (let i = 0; i < 40; i++) h.stepFrame(16);
      expect(h.feelEvents.filter((e) => e.type === "settle-contact")).toHaveLength(0);
      await h.unmount();
    }

    // 2d. Reduce Motion bed release: fires settle-contact immediately once!
    {
      const h = await mountInteraction(true);
      const hero = scene.entities["character/0"];
      const cam = h.runtime.camera.get();
      const toScreen = (pt: { x: number; y: number }) => ({ x: pt.x * cam.a + cam.tx, y: pt.y * cam.d + cam.ty });
      const startPt = toScreen({ x: homeOrigin.x + hero.contact.x, y: homeOrigin.y + hero.contact.y - 40 });
      const bedPt = toScreen(bedDest);
      const manager = { activate: () => {}, end: () => {} };
      hoisted.gestureHandlers.onTouchesDown?.({ changedTouches: [{ id: 2, x: startPt.x, y: startPt.y }], allTouches: [{ id: 2 }] }, manager);
      hoisted.gestureHandlers.onTouchesMove?.({ changedTouches: [{ id: 2, x: bedPt.x, y: bedPt.y }], numberOfTouches: 1 });
      h.runtime.ready(0, hero.id, undefined, h.runtime.slots.get()[0].generation);
      hoisted.gestureHandlers.onTouchesUp?.({ changedTouches: [{ id: 2, x: bedPt.x, y: bedPt.y }] }, manager);
      h.stepFrame(16);
      expect(h.feelEvents.filter((e) => e.type === "settle-contact")).toHaveLength(1);
      await h.unmount();
    }
  });

  it("R2-01: preserves the full carry affine transform seamlessly across the opaque pose swap (0° jump & 0 prop drift at supportEntry=0 and outside approach)", async () => {
    // Generic RN 2x2 matrix composer from evaluated style.transform arrays (right-to-left).
    type Mat2 = [number, number, number, number]; // [a, b, c, d] => [a*x + b*y, c*x + d*y]
    const mul = (m1: Mat2, m2: Mat2): Mat2 => [
      m1[0] * m2[0] + m1[1] * m2[2],
      m1[0] * m2[1] + m1[1] * m2[3],
      m1[2] * m2[0] + m1[3] * m2[2],
      m1[2] * m2[1] + m1[3] * m2[3],
    ];
    const rotMat = (deg: number): Mat2 => {
      const r = (deg * Math.PI) / 180;
      return [Math.cos(r), -Math.sin(r), Math.sin(r), Math.cos(r)];
    };
    const parseDeg = (v: string) => Number.parseFloat(v.replace("deg", ""));
    const linearOf = (transforms: Record<string, unknown>[]): Mat2 => {
      let m: Mat2 = [1, 0, 0, 1];
      for (const t of transforms) {
        if (typeof t.rotate === "string") m = mul(m, rotMat(parseDeg(t.rotate)));
        else if (typeof t.skewX === "string") m = mul(m, [1, Math.tan((parseDeg(t.skewX) * Math.PI) / 180), 0, 1]);
        else if (typeof t.scaleX === "number") m = mul(m, [t.scaleX, 0, 0, 1]);
        else if (typeof t.scaleY === "number") m = mul(m, [1, 0, 0, t.scaleY]);
      }
      return m;
    };
    const applyRenderedTransform = (
      point: { x: number; y: number },
      origin: { x: number; y: number },
      transforms: Record<string, unknown>[]
    ) => {
      let tx = 0, ty = 0;
      for (const t of transforms) {
        if (typeof t.translateX === "number") tx += t.translateX;
        if (typeof t.translateY === "number") ty += t.translateY;
      }
      const m = linearOf(transforms);
      const dx = point.x - origin.x, dy = point.y - origin.y;
      return { x: origin.x + m[0] * dx + m[1] * dy + tx, y: origin.y + m[2] * dx + m[3] * dy + ty };
    };
    const verticalAxisDeg = (m: Mat2) => (Math.atan2(-m[1], m[3]) * 180) / Math.PI;

    const state = starterHome();
    const cup = instance("r2-cup", "coconut-drink", 4, 5);
    state.rooms.home.instances.push(cup);
    state.rooms.home.characters[0].holding = cup.id;
    state.rooms.home.characters.forEach((c) => { c.socket = undefined; c.pose = "stand"; });
    const scene = buildScene(state);
    const bed = Object.values(scene.rooms.home.entities).find((e) => e.item?.item === "bed")!;
    const bedSocket = scene.rooms.home.sockets.find((t) => t.owner === bed.id && t.base === "lie" && !t.pet)!;
    const building = buildingLayout(4);
    const planes = buildSupportPlanes(scene, building);
    const bedPlane = planes[`${bed.id}:${bedSocket.attachment.kind === "socket" ? bedSocket.attachment.socket : ""}`];

    // Check human, Pip, and Crab × right/left × lie/sit × inside-mattress (supportEntry=0) & outside-approach!
    for (const id of ["character/0", "character/1", "character/2"] as const) {
      for (const facing of ["front", "left"] as const) {
        for (const base of ["lie", "sit"] as const) {
          const source = { ...scene.entities[id], facing };
          const destination = { ...source, base, facing };
          const token = poseToken(base, facing, destination.action);
          const insideFrom = { x: bedPlane.left + bedPlane.width / 2, y: bedPlane.top + bedPlane.height / 2 };
          const outsideFrom = { x: bedPlane.left + bedPlane.width / 2, y: bedPlane.top - 140 };
          const to = { x: bedPlane.left + bedPlane.width / 2, y: bedPlane.top + bedPlane.height / 2 };

          for (const [label, from, elapsed] of [
            ["inside-entry-0", insideFrom, 0],
            ["outside-mid-settle", outsideFrom, 96],
            ["arrival-p1", outsideFrom, 240],
          ] as const) {
            const slot = {
              ...emptyDragSlot(),
              id: source.id,
              subject: source,
              ready: true,
              painted: true,
              phase: "settling" as const,
              settleAt: 1000,
              duration: 240,
              lag: 10,
              stretchY: 0.04,
              releaseX: from.x,
              releaseY: from.y,
              targetX: to.x,
              targetY: to.y,
              proposal: {
                kind: "socket" as const,
                id: source.id,
                room: "home" as const,
                attachment: bedSocket.attachment,
                contact: bedSocket.contact,
                base,
                facing,
                target: bedSocket.id,
                revision: scene.revision,
                reason: "r2-01",
                moves: [],
              },
            };
            const clock = { value: 1000 + elapsed };
            const interaction = {
              slots: { value: [slot, emptyDragSlot()] },
              clock,
              poseLayouts: { value: { [poseAckKey(source.id, token)]: 1 } },
              acknowledgePose: () => {},
              forgetPose: () => {},
            } as unknown as Interaction;

            let tree!: TestRenderer.ReactTestRenderer;
            await act(async () => {
              tree = TestRenderer.create(
                <SettleArt
                  source={source}
                  destination={destination}
                  interaction={interaction}
                  index={0}
                  reduced={false}
                  supportPlanes={planes}
                  renderCharacter={() => React.createElement("Body")}
                />
              );
            });

            // Evaluate the ACTUAL rendered style arrays of Carry (from * carry-continuous-rig) vs TargetPose!
            const animatedViews = tree.root.findAllByType("AnimatedView" as never);
            const fromView = animatedViews[0];
            const rigView = tree.root.findByProps({ testID: "carry-continuous-rig" });
            const targetViews = animatedViews.slice(-8);
            const activeTarget = targetViews.find((v) => v.props.style[1].evaluate().opacity === 1);

            const fromStyle = fromView.props.style[1].evaluate();
            const rigStyle = rigView.props.style[1].evaluate();
            const p = settleProgress(elapsed, false, 240, 0);
            const intrinsic = authoredTargetAngle(source.character!.slot, base, facing);

            if (activeTarget) {
              const targetStyle = activeTarget.props.style[1].evaluate();
              const targetWorldMat = mul(linearOf(targetStyle.transform), rotMat(intrinsic));
              if (label === "arrival-p1") {
                expect(targetStyle.transform[2].rotate).toBe("0deg");
                expect(linearOf(targetStyle.transform)).toEqual([1, 0, 0, 1]);
              } else {
                // Compose what Carry's world matrix is at this exact same progress p (using sample.carryRotation).
                const a = carryArticulation(slot, clock.value, false);
                const head = renderAnchors(source, true).head;
                const start = carryBinding(source, { x: 0, y: 0 });
                const destAnchors = renderAnchors(destination);
                const sample = poseHandoff(
                  p,
                  from,
                  to,
                  { x: head.x + start.x, y: head.y + start.y },
                  destAnchors.head,
                  limbBottom(destination),
                  intrinsic,
                  bedPlane,
                  settleLeanAngle(base, facing)
                );
                const carryWorldMat = mul(rotMat(sample.carryRotation), linearOf(rigStyle.transform));
                // Verify both orientation AND full 2x2 affine matrix match with zero discontinuity!
                expect(
                  Math.abs(verticalAxisDeg(targetWorldMat) - verticalAxisDeg(carryWorldMat)),
                  `${id}/${facing}/${base} ${label}`
                ).toBeLessThan(1e-6);
                for (let k = 0; k < 4; k++) {
                  expect(targetWorldMat[k], `${id}/${facing}/${base} ${label} mat[${k}]`).toBeCloseTo(carryWorldMat[k], 6);
                }
                // Specifically verify inside-entry-0 preserves the nonzero ~-10.4° carry lean (not snapping to 0°)!
                if (label === "inside-entry-0") {
                  expect(Math.abs(a.skewDeg)).toBeGreaterThan(5);
                  expect(Math.abs(verticalAxisDeg(targetWorldMat))).toBeGreaterThan(9);
                }
              }
            } else {
              // Pre-swap: Carry is visible and Target is hidden; verify fromView is opaque.
              expect(fromStyle.opacity).toBe(1);
            }
            await act(async () => tree.unmount());
          }
        }
      }
    }

    // Also verify held-prop drift on rendered <DragOverlay> at supportEntry=0 with lag=10, stretchY=0.04!
    const hero = scene.entities["character/0"];
    const cupEntity = scene.entities["home/item/r2-cup"];
    const insidePt = { x: bedPlane.left + bedPlane.width / 2, y: bedPlane.top + bedPlane.height / 2 };
    const lieToken = poseToken("lie", bedSocket.facing, "hold");
    const slot = {
      ...emptyDragSlot(),
      id: hero.id,
      subject: hero,
      ready: true,
      painted: true,
      phase: "settling" as const,
      settleAt: 1000,
      duration: 240,
      lag: 10,
      stretchY: 0.04,
      releaseX: insidePt.x,
      releaseY: insidePt.y,
      targetX: insidePt.x,
      targetY: insidePt.y,
      proposal: {
        kind: "socket" as const,
        id: hero.id,
        room: "home" as const,
        attachment: bedSocket.attachment,
        contact: bedSocket.contact,
        base: "lie" as const,
        facing: bedSocket.facing,
        target: bedSocket.id,
        revision: scene.revision,
        reason: "r2-01-prop",
        moves: [],
      },
    };
    const interaction = {
      slots: { value: [slot, emptyDragSlot()] },
      clock: { value: 1000 },
      camera: { value: { a: 1, d: 1, tx: 0, ty: 0 } },
      restingFlags: { value: restingFlagsOf([slot, emptyDragSlot()], []) },
      poseLayouts: { value: { [poseAckKey(hero.id, lieToken)]: 1 } },
      acknowledgePose: () => {},
      forgetPose: () => {},
      ready: () => {},
      unready: () => {},
    } as unknown as Interaction;
    let tree!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = TestRenderer.create(
        <DragOverlay
          scene={scene}
          pickups={[{ id: hero.id, slot: 0, scene, generation: 1, epoch: 0, grip: { x: 0, y: 0 } }]}
          interaction={interaction}
          building={building}
          reduced={false}
        />
      );
    });
    const propStyle = tree.root.findByProps({ testID: `carried-prop-${cupEntity.id}` }).props.style[1].evaluate();
    const destHero = { ...hero, base: "lie" as const, facing: bedSocket.facing, action: "hold" as const };
    const destAnchors = renderAnchors(destHero);
    const heroOverlay = tree.root.findByProps({ nativeID: `drag-overlay-${hero.id}` });
    const activeTargetView = heroOverlay
      .findAllByType("AnimatedView" as never)
      .find((v) => {
        const s = v.props.style?.[1]?.evaluate?.();
        return s && s.opacity === 1 && typeof s.transform?.[3]?.skewX === "string";
      });
    expect(activeTargetView).toBeDefined();
    const tStyle = activeTargetView!.props.style[1].evaluate();
    const renderedTargetHand = applyRenderedTransform(destAnchors.hand, destAnchors.head, tStyle.transform);
    expect(
      Math.hypot(propStyle.transform[0].translateX - renderedTargetHand.x, propStyle.transform[1].translateY - renderedTargetHand.y)
    ).toBeLessThan(1e-6);
    await act(async () => tree.unmount());
  });

  it("R2-02: keeps landing deduplication identity stable through a pending regrab after contact (exactly one landing cue)", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(10000);
    const state = starterHome();
    state.rooms.home.characters.forEach((c, idx) => {
      c.socket = undefined;
      c.pose = "stand";
      c.x = idx === 0 ? 6 : 12 + idx;
      c.y = idx === 0 ? 8 : 9;
    });
    const scene = buildScene(state);
    const building = buildingLayout(4);
    const homeOrigin = roomOrigin(roomIds.indexOf("home"), building);
    const hero = scene.entities["character/0"];
    const viewport = { width: 800, height: 600 };
    const initialCamera = focusCamera(roomIds.indexOf("home"), viewport, building);

    const contactTokens: { generation: number; epoch: number; landing?: number }[] = [];
    const commitTokens: { generation: number; epoch: number; landing?: number }[] = [];
    let runtime!: Interaction;
    let delightApi!: ReturnType<typeof useDelight>;

    function Host() {
      delightApi = useDelight({ soundOn: true, reduced: false, cue: () => {}, getScene: () => scene, cook: () => {} });
      runtime = useInteraction({
        scene,
        building,
        viewport,
        initialCamera,
        reduced: false,
        designing: false,
        onCameraChange: () => {},
        onPickup: () => {},
        onCommit: (_slot, proposal, _at, token) => {
          commitTokens.push(token);
          delightApi.landed(proposal, hero, scene, scene, hero.id, token);
        },
        onTap: () => {},
        onClear: () => {},
        onFeelEvent: (event) => {
          if (event.type === "settle-contact") {
            contactTokens.push(event.token);
            delightApi.settleContact(event.proposal, event.subject, event.token);
          }
        },
      });
      return null;
    }

    let tree!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = TestRenderer.create(<Host />);
    });
    const stepFrame = (ms: number) => {
      vi.advanceTimersByTime(ms);
      const now = Date.now();
      for (const cb of hoisted.frameCallbacks) {
        if (cb.active) cb.fn({ timestamp: now, timeSincePreviousFrame: ms });
      }
    };

    // 1. Start accepted zero-distance floor settle (contactThreshold === 0) and present contact.
    const floorProposal = resolve(scene.rooms.home, hero, hero.contact, { scale: 1, floorOnly: true, release: true });
    const startHouse = { x: homeOrigin.x + hero.contact.x, y: homeOrigin.y + hero.contact.y };
    runtime.animateProposal(floorProposal, undefined, startHouse);
    runtime.ready(0, hero.id, undefined, runtime.slots.get()[0].generation);
    await act(async () => { stepFrame(16); });
    expect(contactTokens).toHaveLength(1);
    expect(contactTokens[0].landing).toBeDefined();
    expect(hoisted.play.mock.calls).toEqual([["cloth"]]);

    // 2. Touch the still-settling actor (increments generation!) and release WITHOUT moving (resumes same settle).
    const cam = runtime.camera.get();
    const heroPt = { x: startHouse.x * cam.a + cam.tx, y: (startHouse.y - 40) * cam.d + cam.ty };
    const manager = { activate: () => {}, end: () => {} };
    await act(async () => {
      hoisted.gestureHandlers.onTouchesDown?.({ changedTouches: [{ id: 1, x: heroPt.x, y: heroPt.y }], allTouches: [{ id: 1 }] }, manager);
    });
    expect(runtime.slots.get()[0].generation).toBeGreaterThan(contactTokens[0].generation);
    expect(runtime.slots.get()[0].phase).toBe("pending");
    await act(async () => {
      hoisted.gestureHandlers.onTouchesUp?.({ changedTouches: [{ id: 1, x: heroPt.x, y: heroPt.y }] }, manager);
    });
    expect(runtime.slots.get()[0].phase).toBe("settling");

    // 3. Advance through commit -> commit has NEW generation, SAME landing token, and ZERO duplicate cloth!
    await act(async () => {
      for (let i = 0; i < 40; i++) stepFrame(16);
    });
    expect(commitTokens).toHaveLength(1);
    expect(commitTokens[0].generation).toBeGreaterThan(contactTokens[0].generation);
    expect(commitTokens[0].landing).toBe(contactTokens[0].landing);
    expect(hoisted.play.mock.calls).toEqual([["cloth"]]);

    await act(async () => tree.unmount());
  });

  it("R2-03: resolves visual pose handoff and contact feedback from the exact same pet & human socket support planes on multi-socket bunk bed", () => {
    const state = starterHome();
    state.rooms.home.instances.push(instance("test-bunk", "bunk-bed", 9, 4), instance("test-chair-pet", "chair", 13, 6));
    const scene = buildScene(state);
    const building = buildingLayout(4);
    const homeOrigin = roomOrigin(roomIds.indexOf("home"), building);
    const planes = buildSupportPlanes(scene, building);

    const bunkId = "home/item/test-bunk";
    const bunkSockets = scene.rooms.home.sockets.filter((t) => t.owner === bunkId);
    expect(bunkSockets.some((t) => t.pet && t.attachment.kind === "socket" && t.attachment.socket === "pet-upper")).toBe(true);
    expect(bunkSockets.some((t) => t.pet && t.attachment.kind === "socket" && t.attachment.socket === "pet-lower")).toBe(true);

    // Every socket on the bunk bed (human upper/lower AND pet pet-upper/pet-lower) and chair (human + pet) must agree bit-for-bit.
    const testTargets = [
      ...bunkSockets,
      ...scene.rooms.home.sockets.filter((t) => t.owner === "home/item/test-chair-pet"),
    ];
    for (const target of testTargets) {
      if (target.attachment.kind !== "socket") continue;
      const key = `${target.attachment.item}:${target.attachment.socket}`;
      const renderedPlane = planes[key];
      expect(renderedPlane, `missing plane for ${key}`).toBeDefined();

      const contactBounds = socketSupportBounds(
        target.attachment.item,
        target.attachment.socket,
        target.id,
        scene.rooms.home,
        scene.entities,
        homeOrigin
      );
      expect(contactBounds, `missing contactBounds for ${key}`).toEqual({
        left: renderedPlane.left,
        top: renderedPlane.top,
        width: renderedPlane.width,
        height: renderedPlane.height,
      });

      const dest = { x: homeOrigin.x + target.contact.x, y: homeOrigin.y + target.contact.y };
      const fromAbove = { x: dest.x, y: dest.y - 240 };
      const proposal = {
        kind: "socket" as const,
        id: target.pet ? "character/1" : "character/0",
        room: "home" as const,
        attachment: target.attachment,
        contact: target.contact,
        base: target.base,
        facing: target.facing,
        target: target.id,
        revision: scene.revision,
        reason: key,
        moves: [],
      };
      const visualThreshold = supportEntry(fromAbove, dest, renderedPlane);
      const feedbackThreshold = settleContactThreshold(fromAbove, dest, proposal, scene.rooms.home, scene.entities, homeOrigin);
      expect(feedbackThreshold, `threshold sync for ${key}`).toBe(visualThreshold);
    }
  });
});
