import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";
import { instance, starterHome } from "../src/home/model";
import { buildScene } from "../src/home/scene/graph";
import { resolve } from "../src/home/scene/resolve";
import { roomPoint } from "../src/home/scene/types";
import { buildingLayout } from "../src/home/camera";
import { surfacePoint } from "../src/home/geometry";
import { poseHandoff } from "../src/home/runtime/poseHandoff";
import { settleArticulationAngle } from "../src/home/runtime/SettleArt";
import { settleLateralEnvelope, settleProgress } from "../src/home/runtime/settle";
import { DANGLE_AFTER_MS, emptyCarrySpring, stepCarrySpring } from "../src/home/runtime/delight";
import { carryArticulation } from "../src/home/runtime/handFeel";
import { ACTOR_GRAB_REACH_PT, pickEntity, prepareHits } from "../src/home/runtime/pick";
import { createFeedback, HOVER_TICK_COOLDOWN_MS, type HomeSound } from "../src/home/runtime/homeSound";
import { DragOverlay } from "../src/home/runtime/DragOverlay";
import { CarriedCharacter } from "../src/home/runtime/CarriedCharacter";
import { TargetCue } from "../src/home/runtime/TargetCue";
import { emptyDragSlot, type Interaction } from "../src/home/runtime/useInteraction";
import { restingFlagsOf } from "../src/home/runtime/restingState";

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
  useSharedValue: (v: unknown) => React.useRef({ value: v, set(n: unknown) { this.value = n; }, get() { return this.value; } }).current,
  useDerivedValue: (fn: () => unknown) => ({ get value() { return fn(); } }),
  useAnimatedStyle: (fn: () => unknown) => ({ evaluate: fn }),
  useAnimatedProps: (fn: () => unknown) => ({ evaluate: fn }),
  useAnimatedReaction: () => {},
  useFrameCallback: () => React.useRef({ setActive: () => {} }).current,
  withTiming: (v: unknown) => v,
  cancelAnimation: () => {},
  runOnJS: (fn: unknown) => fn,
  runOnUI: (fn: unknown) => fn,
  Easing: { linear: (t: number) => t },
}));
vi.mock("react-native-gesture-handler", () => ({
  GestureDetector: "GestureDetector",
  Gesture: { Manual: () => new Proxy({}, { get: () => () => ({}) }) },
}));
vi.mock("../src/home/art/illustrated", () => ({
  illustratedProps: new Proxy({}, { get: () => () => 1 }),
  paintedProp: () => undefined,
}));

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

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

    // During hover over an empty bed, hoverFronts tracks incoming bed hover while SupportFront stays clear
    // of the carried character until release/settle tuck.
    const hoverFlags = restingFlagsOf(
      [{ ...settleSlot, phase: "dragging", settleAt: 0 }, emptyDragSlot()],
      []
    );
    expect(hoverFlags.hoverFronts).toContain(bed.id);
    (interaction.restingFlags as { value: typeof hoverFlags }).value = hoverFlags;
    expect(supportFront.props.style[1].evaluate().opacity).toBe(0);

    await act(async () => tree.unmount());
  });

  it("articulates poseHandoff continuously into bed/seat (not a binary 0° jump) with exact swap continuity", () => {
    const support = { left: 70, top: 234, width: 248, height: 110, base: 360 };
    const from = { x: 260, y: 120 };
    const to = { x: 122, y: 292 };
    const angle = settleArticulationAngle("lie", "front");
    expect(angle).toBe(-90);
    expect(Math.abs(settleArticulationAngle("sit", "front"))).toBeGreaterThan(0);
    expect(Math.abs(settleArticulationAngle("bathe", "left"))).toBeGreaterThan(0);

    // Mid-settle after entering the mattress (entry is at p ≈ 0.66): target rotation is strictly non-zero (not snapped to 0°).
    const mid = poseHandoff(0.75, from, to, { x: 0, y: -80 }, { x: -30, y: -10 }, 24, angle, support);
    expect(mid.targetOpacity).toBe(1);
    expect(mid.carryOpacity).toBe(0);
    expect(Math.abs(mid.rotation)).toBeGreaterThan(10);
    expect(Math.abs(mid.rotation)).toBeLessThan(90);

    // Continuous world-orientation match at any handoff progress: carryRotation === rotation + angle.
    for (const p of [0.2, 0.4, 0.5, 0.75]) {
      const sample = poseHandoff(p, from, to, { x: 0, y: -80 }, { x: -30, y: -10 }, 24, angle, support);
      expect(sample.carryRotation).toBeCloseTo(sample.rotation + angle, 5);
    }

    // Exact resting horizontal orientation at arrival.
    const end = poseHandoff(1, from, to, { x: 0, y: -80 }, { x: -30, y: -10 }, 24, angle, support);
    expect(end.rotation).toBe(0);
    expect(end.x).toBeCloseTo(0, 5);
    expect(end.y).toBeCloseTo(0, 5);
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

  it("expands actor grab forgiveness (22pt), prioritizes Stassie near furniture, and throttles hover ticks", () => {
    expect(ACTOR_GRAB_REACH_PT).toBe(22);
    const state = starterHome();
    const scene = buildScene(state);
    const hero = scene.entities["character/0"];
    const hits = prepareHits(scene).home;
    const movable: Record<string, boolean> = Object.fromEntries(
      Object.values(scene.rooms.home.entities).map((e) => [e.id, !!e.character || !!e.body?.portable])
    );
    // Touch 18 screen points outside Stassie's painted torso silhouette still grabs Stassie.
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
});
