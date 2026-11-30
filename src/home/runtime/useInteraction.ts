import { roomHopAt, roomPortalsClear } from "../roomHops";
import { expiredSlot, orphanedSlot, MAX_QUEUED_INPUTS } from "./liveness";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { Gesture } from "react-native-gesture-handler";
import { runOnJS, runOnUI, useFrameCallback, useSharedValue, type SharedValue, type FrameInfo } from "react-native-reanimated";
import { locationIds as roomIds, type RoomId } from "../catalogMore";
import { roomOrigin, type Building } from "../camera";
import { transition, idleController, type ControllerState, type ControllerEvent } from "../scene/controller";
import { screenToRoom, type CameraMatrix } from "../scene/camera";
import { resolve, type DropProposal } from "../scene/proposal";
import {
  housePoint,
  roomPoint,
  screenPoint,
  type Scene,
  type EntityId,
  type ScreenPoint,
  type SceneEntity,
  type Bounds,
} from "../scene/types";
import { capabilityOf } from "../world";
import {
  boundCamera,
  edgeVelocity,
  EDGE_BAND,
  cozyFocusCamera,
  panInertia,
  includeBounds,
  roomAtScreen,
  shoreAtScreen,
  zoomCamera,
  type Viewport,
} from "./CameraController";
import { translatedBounds } from "../scene/spatial";
import { carriedCentre } from "./carry";
import { ACTOR_GRAB_REACH_PT, prepareHits, pickEntity, onShapes, shapeDistance } from "./pick";
import { pickupScene, type PickupScene } from "./pickupScene";
import { layoutToken, restingLayoutReady } from "./layout";
import { acknowledgePoseIn, forgetPoseIn, poseLaidOut, type PoseAcks } from "./poseAck";
import { settleProgress, settleLateralEnvelope, canRevealResting } from "./settle";
import { settleContactThreshold } from "./poseHandoff";
import { releaseWindow, type ProbeFrame, type ProbeRelease, type ReleaseProbe } from "./frameProbe";
import { anchorsFor } from "../scene/species";
import { poseToken } from "./poseBank";
import type { TraceEvent } from "./trace";
import { cueLength, stepCarrySpring, watchersOf, type Cue, type CueKind, type Watcher } from "./delight";
import {
  emptyRestingFlags,
  emptyRestingMotion,
  restingFlagsOf,
  restingMotionOf,
  type RestingFlags,
  type RestingMotion,
} from "./restingState";

export type CaptureToken = { generation: number; epoch: number; landing?: number };
export type FeelEvent =
  | { type: "pickup"; entity: SceneEntity; token: CaptureToken }
  | { type: "magnet-enter"; target: string; kind: DropProposal["kind"]; base?: SceneEntity["base"] }
  | { type: "settle-contact"; proposal: DropProposal; subject?: SceneEntity; token: CaptureToken }
  | { type: "nudge"; entity: SceneEntity };
export const MAGNET_HOVER_COOLDOWN_MS = 180;
export const FIXED_FURNITURE_PAN_PT = 18;
export type DragSlot = CaptureToken & {
  id: EntityId;
  restId?: EntityId;
  settledId?: EntityId;
  subject?: SceneEntity;
  carryBounds?: Bounds;
  pointer: number;
  ready: boolean;
  painted: boolean;
  readyFrame: number;
  synthetic?: boolean;
  catalog?: boolean;
  /** HR-01: carried out of the friends drawer; the art starts under the finger, not in its room. */
  drawer?: boolean;
  /** HR-01: house point of the drawer button a carried friend waits on; a put-away lands there. */
  stagingAt?: { x: number; y: number };
  duration?: number;
  landedAt?: number;
  phase: "pending" | "dragging" | "settling";
  consumed: boolean;
  /** A consumed release stays painted until its meal SVG has presented. */
  mealPending?: boolean;
  absoluteX: number;
  absoluteY: number;
  x: number;
  y: number;
  sourceX: number;
  sourceY: number;
  releaseX: number;
  releaseY: number;
  targetX: number;
  targetY: number;
  gripX: number;
  gripY: number;
  pointerX: number;
  pointerY: number;
  tilt: number;
  lag: number;
  vx?: number;
  vy?: number;
  swayVelocity?: number;
  limbVelocity?: number;
  stretchY?: number;
  stretchVelocity?: number;
  kickPhase?: number;
  springActive?: boolean;
  releaseProgressVel?: number;
  releaseLateralX?: number;
  releaseLateralY?: number;
  acceptedRelease?: boolean;
  contactThreshold?: number;
  contactSignaled?: boolean;
  lastMagnetTarget?: string;
  lastMagnetAt?: number;
  lastMoveAt: number;
  liftedAt: number;
  edgeAt: number;
  settleAt: number;
  travelDelay: number;
  pausedElapsed: number;
  committed: boolean;
  revision: string;
  finished: boolean;
  commitRequested?: boolean;
  commitAt?: number;
  createdAt?: number;
  /** Resting art and overlay overlap for two presented ticks before clearing. */
  revealFrame?: number;
  /** Latched room drop target so a room switch never cascades or shifts drop destination under one finger. */
  latchedRoomZone?: LatchedRoomZone;
  proposal?: DropProposal;
};
export type Pickup = CaptureToken & {
  id: EntityId;
  slot: number;
  scene: PickupScene;
  grip?: { x: number; y: number };
  destination?: Scene;
  identities?: Record<string, string>;
  committedId?: string;
  /** True during pre-drag press preparation (`contact`), false/omitted once drag or synthetic move activates. */
  pending?: boolean;
};
export const ROOM_HOVER_MS = 300;
export const BACKGROUND_TAP_MS = 500;
export type LatchedRoomZone = { room: RoomId; x: number; y: number; width: number; height: number };
export type DropZone =
  | { kind: "room"; room: RoomId; x: number; y: number; width: number; height: number }
  | { kind: "drawer"; x: number; y: number; width: number; height: number };
export type RoomHover = { room: RoomId; since: number; progress: number; switched: boolean };
/** Window coordinates, as gesture absolute positions are. */
export function zoneAt(zones: readonly DropZone[], x: number, y: number): DropZone | undefined {
  "worklet";
  for (const zone of zones) if (x >= zone.x && x <= zone.x + zone.width && y >= zone.y && y <= zone.y + zone.height) return zone;
  return undefined;
}
/**
 * Keeps a room-arrow carry destination stable under the same finger after a room switch
 * reassigns that arrow to the next room, until the pointer leaves the target or drag ends.
 */
export function resolveDropZone(
  zones: readonly DropZone[],
  x: number,
  y: number,
  latched?: LatchedRoomZone
): { zone: DropZone | undefined; latched: LatchedRoomZone | undefined } {
  "worklet";
  const hit = zoneAt(zones, x, y);
  if (latched) {
    const insideLatched =
      x >= latched.x && x <= latched.x + latched.width && y >= latched.y && y <= latched.y + latched.height;
    const overlapsLatched =
      hit?.kind === "room" &&
      latched.x < hit.x + hit.width &&
      latched.x + latched.width > hit.x &&
      latched.y < hit.y + hit.height &&
      latched.y + latched.height > hit.y;
    if (insideLatched || overlapsLatched) {
      return { zone: { kind: "room", ...latched }, latched };
    }
  }
  if (hit?.kind === "room") {
    return {
      zone: hit,
      latched: { room: hit.room, x: hit.x, y: hit.y, width: hit.width, height: hit.height },
    };
  }
  return { zone: hit, latched: undefined };
}
export const CAMERA_EASE_MS = 180;
export const DOOR_MS = 180;
export const PLACE_FADE_MS = 200;
export type CameraTween = { from: CameraMatrix; to: CameraMatrix; since: number; duration: number; door: boolean; fade?: boolean };
/** Smooth ease for one room move; a door holds the old view, swaps under a full veil, then clears.
 * A cross-building place fade snaps the camera immediately to `to` while gently clearing the warm veil 1 -> 0. */
export function cameraTweenSample(tween: CameraTween, now: number): { camera: CameraMatrix; veil: number; done: boolean } {
  "worklet";
  const t = Math.max(0, Math.min(1, (now - tween.since) / tween.duration));
  if (tween.fade) {
    const ease = 1 - Math.pow(1 - t, 2);
    return { camera: tween.to, veil: t === 1 ? 0 : 1 - ease, done: t === 1 };
  }
  // The veil reaches full cover early, holds it across the swap, then clears: no frame shows a cut.
  if (tween.door) return { camera: t < 0.5 ? tween.from : tween.to, veil: Math.min(1, 1.8 * (1 - Math.abs(2 * t - 1))), done: t === 1 };
  // Ease out: most of the move happens at once, then it settles. No hesitation at the start.
  const p = 1 - Math.pow(1 - t, 3);
  const { from, to } = tween;
  return {
    camera: { ...to, a: from.a + (to.a - from.a) * p, d: from.d + (to.d - from.d) * p,
      tx: from.tx + (to.tx - from.tx) * p, ty: from.ty + (to.ty - from.ty) * p },
    veil: 0,
    done: t === 1,
  };
}
/** Each room's index (without the shared entity map) and its own entities, as one string. */
export function roomPayloadsOf(scene: Scene): Record<string, string> {
  const byRoom: Record<string, SceneEntity[]> = {};
  for (const entity of Object.values(scene.entities)) (byRoom[entity.room] ??= []).push(entity);
  return Object.fromEntries(Object.entries(scene.rooms).map(([id, index]) =>
    [id, JSON.stringify({ index: { ...index, entities: {} }, entities: byRoom[id] ?? [] })]));
}
/** Replaces only the sent rooms; every room index shares one entity map, as before. */
export function mergeRoomPayloads(previous: Scene, rooms: Record<string, string>, revision: string): Scene {
  "worklet";
  const entities: Scene["entities"] = {};
  const sent = Object.keys(rooms);
  for (const key in previous.entities) if (!sent.includes(previous.entities[key].room)) entities[key] = previous.entities[key];
  const indexes: Record<string, Scene["rooms"][keyof Scene["rooms"]]> = { ...previous.rooms };
  for (const id of sent) {
    const payload = JSON.parse(rooms[id]) as { index: Scene["rooms"][keyof Scene["rooms"]]; entities: SceneEntity[] };
    for (const entity of payload.entities) entities[entity.id] = entity;
    indexes[id] = payload.index;
  }
  for (const id in indexes) indexes[id] = { ...indexes[id], revision: indexes[id].revision, entities };
  return { revision, entities, rooms: indexes as Scene["rooms"] };
}
function eventTime(): number {
  "worklet";
  return Date.now();
}
export const emptyDragSlot = (): DragSlot => {
  "worklet";
  return {
    generation: 0,
    epoch: 0,
    landing: undefined,
    createdAt: eventTime(),
    consumed: false,
    absoluteX: 0,
    absoluteY: 0,
    id: "",
    pointer: -1,
    ready: false,
    painted: false,
    readyFrame: 0,
    phase: "dragging",
    x: 0,
    y: 0,
    sourceX: 0,
    sourceY: 0,
    releaseX: 0,
    releaseY: 0,
    targetX: 0,
    targetY: 0,
    gripX: 0,
    gripY: 0,
    pointerX: 0,
    pointerY: 0,
    tilt: 0,
    lag: 0,
    vx: 0,
    vy: 0,
    swayVelocity: 0,
    limbVelocity: 0,
    stretchY: 0,
    stretchVelocity: 0,
    kickPhase: 0,
    springActive: false,
    releaseProgressVel: 0,
    releaseLateralX: 0,
    releaseLateralY: 0,
    acceptedRelease: false,
    contactThreshold: undefined,
    contactSignaled: false,
    lastMagnetTarget: undefined,
    lastMagnetAt: 0,
    lastMoveAt: 0,
    liftedAt: 0,
    edgeAt: 0,
    settleAt: 0,
    travelDelay: 0,
    pausedElapsed: 0,
    committed: false,
    revision: "",
    finished: false,
  };
};

/** One recognizer owns raw contacts. No React state writes occur on pointer moves. */
export function useInteraction({
  scene,
  building,
  viewport,
  initialCamera,
  reduced,
  designing,
  overview = false,
  portalsEnabled = true,
  onCameraChange,
  onPickup,
  onCommit,
  onTap,
  onClear,
  onDestination,
  onFeelEvent,
  onFrameReport,
  onReleaseProbe,
  onTrace,
  viewportOffset,
  currentRoom,
  onRoomHover,
}: {
  scene: Scene;
  building: Building;
  viewport: Viewport;
  initialCamera: CameraMatrix;
  reduced: boolean;
  designing: boolean;
  overview?: boolean;
  portalsEnabled?: boolean;
  onCameraChange: (overview: boolean, index: number, outdoorWide?: boolean) => void;
  onPickup: (pickup: Pickup) => void;
  onCommit: (slot: number, proposal: DropProposal, at: { x: number; y: number }, token: CaptureToken) => void;
  onTap: (id: EntityId | undefined, point: ScreenPoint, now: number) => void;
  onClear: (slot: number, id?: string, reason?: "capacity" | "storage-capacity") => void;
  onDestination?: (slot: number, scene: Scene) => void;
  /** Presentation-timeline audio/haptic events (pickup, magnet hover tick, settle contact, furniture nudge). */
  onFeelEvent?: (event: FeelEvent) => void;
  onFrameReport?: (times: number[]) => void;
  onReleaseProbe?: (probe: ReleaseProbe) => void;
  /** Lab-only local log. Omitted everywhere else, including every family build. */
  onTrace?: (event: TraceEvent) => void;
  viewportOffset?: SharedValue<{ x: number; y: number }>;
  /** The room the child is looking at; a held room-button hover moves there (HM-14). */
  currentRoom?: RoomId;
  onRoomHover?: (room: RoomId) => void;
}) {
  const epoch = useSharedValue(0),
    captureSequence = useSharedValue(0),
    settleSequence = useSharedValue(0);
  const defaultOffset = useSharedValue({ x: 0, y: 0 });
  const offset = viewportOffset ?? defaultOffset;
  const camera = useSharedValue(initialCamera);
  const resolverScene = useMemo(
    () => ({
      ...scene,
      rooms: Object.fromEntries(
        Object.entries(scene.rooms).map(([id, index]) => [id, { ...index, entities: scene.entities }])
      ) as Scene["rooms"],
    }),
    [scene]
  );
  // Transfer strings, then materialize plain UI objects before a gesture.
  // Thousands of lazy shareable getters otherwise land on the first drag frame.
  // HM-13: one string per room, and only rooms whose contents changed are sent.
  const roomPayloads = useMemo(() => roomPayloadsOf(scene), [scene]);
  const sentRooms = useRef<Record<string, string>>({});
  const prepared = useSharedValue(resolverScene);
  const stagingContacts = useSharedValue<Record<string, { x: number; y: number }>>({});
  const externalSubjects = useSharedValue<Record<string, SceneEntity>>({});
  // HR-01: external pointers that began on a friends-drawer cell.
  const drawerPointers = useSharedValue<number[]>([]);
  const hits = useMemo(() => prepareHits(scene), [scene]);
  const hitTable = useSharedValue(hits);
  const renderedRevision = useSharedValue(scene.revision);
  const expectedLayout = useMemo(() => Object.fromEntries(Object.values(scene.entities).map((e) => [e.id, layoutToken(e)])), [scene]);
  const layoutTokens = useSharedValue(expectedLayout);
  const laidOut = useSharedValue<Record<string, string>>({});
  const poseLayouts = useSharedValue<PoseAcks>({});
  const overlayLayouts = useSharedValue<Record<string, { generation: number; bounds?: Bounds }>>({});
  /** F1: keyed by the overlay's actor and pose token; the value is the mount that laid it out. */
  const acknowledgePose = (actor: string, token: string, mount: number) => {
    poseLayouts.modify((current) => { "worklet"; return acknowledgePoseIn(current, actor, token, mount); });
  };
  /** R4/F1: an unmounted target pose is no longer laid out. It clears only its own acknowledgement. */
  const forgetPose = useCallback((actor: string, token: string, mount: number) => {
    poseLayouts.modify((current) => { "worklet"; return forgetPoseIn(current, actor, token, mount); });
  }, [poseLayouts]);
  const acknowledgeLayout = useCallback((id: string, token: string) => {
    laidOut.modify((current) => { "worklet"; current[id] = token; return current; });
  }, [laidOut]);
  const controller = useSharedValue<ControllerState>(idleController);
  const slots = useSharedValue<DragSlot[]>([emptyDragSlot(), emptyDragSlot()]);
  const frameTimes = useSharedValue<number[]>([]);
  const traceFrames = useSharedValue<number[]>([]);
  const catalogTimes = useSharedValue<number[]>([]);
  const probeRing = useSharedValue<ProbeFrame[]>([]);
  const probeCursor = useSharedValue(0);
  const probeLastAt = useSharedValue(0);
  const probePending = useSharedValue<ProbeRelease[]>([]);
  const frameCount = useSharedValue(0);
  const lastFrame = useSharedValue(0);
  const inertia = useSharedValue({ x: 0, y: 0, since: 0, lastMove: 0 });
  const revealPan = useSharedValue<{ from: CameraMatrix; to: CameraMatrix; since: number } | null>(null);
  // HM-12 / HR-02: explicit camera moves ease on the UI thread; a floor change dips through a veil.
  const cameraTween = useSharedValue<CameraTween | null>(null);
  // HM-14: window-space places a carried thing can be dropped on outside the room view.
  const dropZones = useSharedValue<DropZone[]>([]);
  const roomHover = useSharedValue<RoomHover | null>(null);
  const drawerHover = useSharedValue(false);
  const activeRoom = useSharedValue<string>(currentRoom ?? "");
  const veil = useSharedValue(0);
  const pinchMid = useSharedValue({ x: 0, y: 0 });
  const pinchDistance = useSharedValue(0);
  const suppressed = useSharedValue<number[]>([]);
  // HM-18: a second finger makes this touch sequence a two-finger gesture; it is never a tap.
  const multiTouch = useSharedValue(false);
  // Raw down/move/up events survive the JS commit interval, including a whole
  // fast grab/release. Replay before hiding the landing overlay, against the
  // acknowledged scene/identity. Never invalidate an in-flight transaction.
  const queuedInput = useSharedValue<ControllerEvent[]>([]);
  const fixtureNudges = useSharedValue<Record<string, number>>({});
  const hint = useSharedValue<{ id: string; at: number } | null>(null);
  // H4: short resting reactions (eat, greet, stir, tap) and the friends who can notice things.
  const cues = useSharedValue<Record<string, Cue>>({});
  const watchers = useSharedValue<Watcher[]>([]);
  const cameraGesture = useSharedValue(false);
  // HM-13: resting art reads these, never `slots`. They change only on meaningful edges.
  const restingFlags = useSharedValue<RestingFlags>(emptyRestingFlags());
  const restingMotion = useSharedValue<RestingMotion>(emptyRestingMotion());
  // The frame callback stops itself when nothing needs a frame; UI-thread input restarts it.
  const framesOn = useSharedValue(true);
  const frameId = useSharedValue(-1);
  const idleFrames = useSharedValue(0);
  // The first frame after a restart reports the whole stopped time; it is neither motion time nor a dropped frame.
  const restarted = useSharedValue(false);
  const wakeFrames = () => {
    "worklet";
    idleFrames.set(0);
    if (framesOn.value) return;
    // Start the probe at input wake, excluding stopped idle time while keeping
    // the real input-to-first-frame delay in the pickup window.
    probeLastAt.set(eventTime());
    framesOn.set(true);
    restarted.set(true);
    if (onTrace) runOnJS(onTrace)({ type: "frames-active", at: eventTime() });
    const registry = (globalThis as { _frameCallbackRegistry?: { manageStateFrameCallback: (id: number, on: boolean) => void } })._frameCallbackRegistry;
    if (registry && frameId.value >= 0) registry.manageStateFrameCallback(frameId.value, true);
  };


  useLayoutEffect(() => {
    const changed: Record<string, string> = {};
    for (const id of Object.keys(roomPayloads)) if (sentRooms.current[id] !== roomPayloads[id]) changed[id] = roomPayloads[id];
    sentRooms.current = roomPayloads;
    const changedHits = Object.fromEntries(Object.keys(changed).map((id) => [id, hits[id]]));
    runOnUI((rooms: Record<string, string>, revision: string, roomHits: typeof hits) => {
      "worklet";
      prepared.set(mergeRoomPayloads(prepared.value, rooms, revision));
      hitTable.modify((table) => { "worklet"; for (const id in roomHits) table[id] = roomHits[id]; return table; });
    })(changed, scene.revision, changedHits);
    renderedRevision.set(scene.revision);
    layoutTokens.set(expectedLayout);
    watchers.set(watchersOf(scene, building));
    const refreshed: number[] = [];
    slots.set((current) =>
      current.map((slot, index) => {
        if (!slot.id || !slot.committed || slot.revision === scene.revision) return slot;
        refreshed.push(index);
        const entity = scene.entities[slot.restId ?? slot.id];
        if (!entity) return { ...slot, consumed: true, revision: scene.revision };
        const origin = entity ? roomOrigin(roomIds.indexOf(entity.room), building) : { x: 0, y: 0 };
        const sameContact =
          Math.abs(origin.x + entity.contact.x - slot.targetX) < 0.01 &&
          Math.abs(origin.y + entity.contact.y - slot.targetY) < 0.01 &&
          entity.base === (slot.proposal?.base ?? slot.subject?.base);
        const restoredTray = entity?.attachment.kind === "staging";
        if (sameContact || restoredTray) return { ...slot, revision: scene.revision };
        // A later transaction may displace the landing or finish a held action.
        // Continue from the visible transform toward that authoritative resting state.
        return {
          ...slot,
          revision: scene.revision,
          releaseX: slot.x,
          releaseY: slot.y,
          targetX: origin.x + entity.contact.x,
          targetY: origin.y + entity.contact.y,
          travelDelay: slot.phase === "pending" ? slot.pausedElapsed : Math.max(0, eventTime() - slot.settleAt),
          finished: false,
          proposal: slot.proposal
            ? {
                ...slot.proposal,
                contact: entity.contact,
                room: entity.room,
                base: entity.base,
                facing: entity.facing,
                attachment: entity.attachment,
              }
            : undefined,
        };
      })
    );
    refreshed.forEach((index) => onDestination?.(index, scene));
  }, [scene, resolverScene, roomPayloads, hits, prepared, hitTable, renderedRevision, slots, building, onDestination, expectedLayout, layoutTokens, watchers]);

  useLayoutEffect(() => { activeRoom.set(currentRoom ?? ""); }, [currentRoom, activeRoom]);
  const movable = useSharedValue<Record<string, boolean>>({});
  useLayoutEffect(() => {
    movable.set(
      Object.fromEntries(
        Object.values(scene.entities).map((e) => [
          e.id,
          !e.item || designing || capabilityOf(e.item.item).moveInPlay === true,
        ])
      )
    );
  }, [scene, designing, movable]);
  const subjectFor = useCallback((id?: string) => {
    "worklet";
    const slot = slots.value.find((s) => s.id === id);
    return id
      ? (prepared.value.entities[slot?.restId ?? id] ??
          externalSubjects.value[id] ??
          (slot && !slot.consumed && !slot.committed ? slot.subject : undefined))
      : undefined;
  }, [prepared, slots, externalSubjects]);
  const originFor = useCallback((id?: string) => {
    "worklet";
    const entity = subjectFor(id);
    const p = entity ? roomOrigin(roomIds.indexOf(entity.room), building) : { x: 0, y: 0 };
    return housePoint(p.x, p.y);
  }, [subjectFor, building]);
  const proposalFor = useCallback((slot: DragSlot, release = false): DropProposal | undefined => {
    "worklet";
    const subject = subjectFor(slot.id);
    if (!subject) return undefined;
    const zone = slot.catalog
      ? undefined
      : resolveDropZone(dropZones.value, slot.absoluteX, slot.absoluteY, slot.latchedRoomZone).zone;
    if (zone?.kind === "room")
      // A room button is a destination: the open floor in front of that room.
      return resolve(prepared.value.rooms[zone.room], subject, roomPoint(400, 480), { scale: camera.value.a, floorOnly: true, release: true });
    // HR-01: only friends wait in the friends drawer; anything else over it just goes back.
    if (zone?.kind === "drawer" && subject.character)
      return resolve(prepared.value.rooms[subject.room], subject, subject.contact, { scale: camera.value.a, intent: "staging", release: true });
    const index = roomAtScreen(slot.pointerX, slot.pointerY, camera.value, building);
    if (index < 0) {
      // HM-15: the sand is not a place. A thing let go there drops onto the nearest open floor,
      // travelling there visibly. A beach shell let go on the sand goes back to its spot.
      const shore = shoreAtScreen(slot.pointerX, slot.pointerY, camera.value, building);
      if (shore >= 0) {
        if (subject.id.includes("/item/portion-") && subject.contact.y > 560) return undefined;
        const at = roomOrigin(shore, building);
        return resolve(prepared.value.rooms[roomIds[shore]], subject, roomPoint(slot.x - at.x, slot.y - at.y),
          { scale: camera.value.a, floorOnly: true, release: true });
      }
    }
    const destination = index < 0 ? subject.room : roomIds[index];
    const origin = roomOrigin(roomIds.indexOf(destination), building);
    // Gaps return visibly to the committed source instead of cancelling invisibly.
    const anchor = index < 0 ? subject.contact : roomPoint(slot.x - origin.x, slot.y - origin.y);
    const wholeHouse = building.place === undefined && camera.value.a <= Math.min(viewport.width / building.width, viewport.height / building.height) * 1.15;
    const hop = subject.character && !designing && !overview && !wholeHouse && portalsEnabled && destination === activeRoom.value && roomPortalsClear(prepared.value, destination) && index >= 0 ? roomHopAt(destination,
      screenToRoom(screenPoint(slot.pointerX, slot.pointerY), camera.value, housePoint(origin.x, origin.y))) : undefined;
    if (hop && prepared.value.rooms[hop.room]) {
      const proposal = resolve(prepared.value.rooms[hop.room], subject, roomPoint(350, 490), { scale: camera.value.a, floorOnly: true, release: true });
      if (proposal) return { ...proposal, kind: "transfer", reason: `Room ${hop.kind} to ${hop.room}` };
    }
    const carryBounds = subject.character ? anchorsFor(subject.character.slot, "carry", subject.facing, subject.children.length ? "hold" : null).bounds : subject.bounds;
    const carrySubject = subject.character ? { ...subject, bounds: carryBounds, visual: { x: carryBounds.left + carryBounds.width / 2, y: carryBounds.top + carryBounds.height / 2 } } : subject;
    const centre = index >= 0 ? carriedCentre(carrySubject, anchor.x, anchor.y, slot.gripX, slot.gripY, camera.value.a, reduced) : undefined;
    const reservations: Record<string, string> = {};
    for (let i = 0; i < 2; i++) {
      const other = slots.value[i];
      if (!other.id || other.id === slot.id) continue;
      if (other.proposal?.target) reservations[other.proposal.target] = other.id;
      for (const target of prepared.value.rooms[destination].targets) {
        let owner: string | undefined = target.owner;
        while (owner) {
          if (owner === other.id || owner === other.restId) {
            reservations[target.id] = other.id;
            break;
          }
          owner = prepared.value.entities[owner]?.parent;
        }
      }
    }
    const started = onTrace && slot.catalog ? eventTime() : undefined;
    const proposal = resolve(prepared.value.rooms[destination], subject, anchor, {
      scale: camera.value.a,
      aim: centre && roomPoint(centre.x, centre.y),
      contact: index >= 0 ? screenToRoom(screenPoint(slot.pointerX, slot.pointerY), camera.value, housePoint(origin.x, origin.y)) : undefined,
      avoidFurnitureOverlap: designing,
      catalog: slot.catalog,
      silhouette:
        index >= 0 && subject.character ? translatedBounds(slot.carryBounds ?? carryBounds, anchor) : undefined,
      previous: slot.proposal,
      pending: slot.proposal?.pending,
      now: eventTime(),
      release,
      reservations,
    });
    if (started !== undefined) catalogTimes.modify(times => { "worklet"; times.push(eventTime() - started); return times; });
    return proposal;
  }, [subjectFor, slots, prepared, camera, building, designing, reduced, onTrace, catalogTimes, dropZones, overview, portalsEnabled, viewport, activeRoom]);
  const isCurrent = (index: number, token: CaptureToken) => {
    const slot = slots.get()[index];
    return (
      !!slot.id &&
      !slot.consumed &&
      slot.phase === "settling" &&
      slot.generation === token.generation &&
      epoch.get() === token.epoch
    );
  };
  const finish = (
    index: number,
    committed: boolean,
    proposal?: DropProposal,
    revision?: string,
    destination?: Scene,
    token?: CaptureToken,
    identity?: string,
    mealPending = false
  ) => {
    if (token && !isCurrent(index, token)) return;
    const current = slots.get();
    const slot = current[index];
    if (!slot.id) return;
    const room = proposal ? roomOrigin(roomIds.indexOf(proposal.room), building) : { x: 0, y: 0 };
    // A friend put away on the drawer button lands there, not back at its old spot (HR-01).
    const origin = proposal?.kind === "staging" && slot.stagingAt
      ? { x: slot.stagingAt.x - proposal.contact.x, y: slot.stagingAt.y - proposal.contact.y } : room;
    const restEntity = destination && destination.entities[identity ?? proposal?.id ?? slot.restId ?? slot.id];
    const retargeted = committed && proposal && proposal.kind !== "mouth" && !(slot.synthetic && proposal.kind === "staging") &&
      (Math.abs(origin.x + proposal.contact.x - slot.targetX) > .01 || Math.abs(origin.y + proposal.contact.y - slot.targetY) > .01);
    const nextTargetX = committed && proposal ? (proposal.kind === "mouth" || (slot.synthetic && proposal.kind === "staging") ? slot.targetX : origin.x + proposal.contact.x) : slot.sourceX;
    const nextTargetY = committed && proposal ? (proposal.kind === "mouth" || (slot.synthetic && proposal.kind === "staging") ? slot.targetY : origin.y + proposal.contact.y) : slot.sourceY;
    slots.set(
      current.map((s, i) =>
        i !== index
          ? s
          : {
              ...s,
              phase: "settling",
              releaseX: s.settleAt && committed && !retargeted ? s.releaseX : s.x,
              releaseY: s.settleAt && committed && !retargeted ? s.releaseY : s.y,
              targetX: nextTargetX,
              targetY: nextTargetY,
              proposal: committed ? proposal : undefined,
              acceptedRelease: committed ? true : false,
              landing: committed ? s.landing : undefined,
              contactThreshold:
                committed && proposal
                  ? retargeted
                    ? settleContactThreshold(
                        { x: s.x, y: s.y },
                        { x: nextTargetX, y: nextTargetY },
                        proposal,
                        prepared.get().rooms[proposal.room],
                        prepared.get().entities,
                        room
                      )
                    : s.contactThreshold
                  : undefined,
              contactSignaled: committed ? s.contactSignaled : true,
              // A refused stationary mouth drop still travels back to its source.
              duration: !committed && s.duration === 0 ? undefined : s.duration,
              mealPending: committed && mealPending,
              consumed: s.catalog && !committed || committed && (proposal?.kind === "mouth" || !!proposal?.discard) && !restEntity,
              restId: restEntity?.id ?? (committed && proposal ? proposal.id : (s.restId ?? s.id)),
              subject: restEntity ?? s.subject,
              committed: true,
              revision: revision ?? renderedRevision.get(),
              settleAt: s.settleAt && committed && !retargeted ? s.settleAt : eventTime(),
              travelDelay: s.settleAt && committed && !retargeted ? s.travelDelay : 0,
              finished: committed && s.finished && !retargeted,
              landedAt: retargeted ? undefined : s.landedAt,
              revealFrame: undefined,
            }
      )
    );
  };
  const completeMealHandoff=useCallback((id:string,token:CaptureToken)=>{
    slots.modify(current=>{
      'worklet';
      for(const slot of current)if(slot.id===id && slot.generation===token.generation && slot.epoch===token.epoch)slot.mealPending=false;
      return current;
    });
  },[slots]);
  const unready = useCallback((id: string) => {
    overlayLayouts.modify(layouts => { "worklet"; delete layouts[id]; return layouts; });
  }, [overlayLayouts]);
  const ready = (index: number, id: string, carryBounds?: Bounds, generation?: number) => {
    overlayLayouts.modify((layouts) => { "worklet"; layouts[id] = { generation: generation ?? slots.get().find(s => s.id === id)?.generation ?? 0, bounds: carryBounds }; return layouts; });
    slots.modify((current) => { "worklet";
      const slot = current[index];
      if (slot?.id === id) {
        if (!slot.ready) {
          slot.liftedAt = eventTime();
          slot.readyFrame = 0;
          if (slot.phase === "settling") slot.settleAt = slot.synthetic ? 0 : eventTime();
        }
        slot.ready = true; slot.carryBounds = carryBounds;
      }
      return current;
    });
    if (onTrace) {
      onTrace({ type: "ready", at: Date.now(), id, slot: index });
      requestAnimationFrame(() => onTrace({ type: "painted", at: Date.now(), id, slot: index }));
    }
  };

  const publish = () => {
    "worklet";
    // Set only on change, so an unchanged frame triggers no mapper.
    // Returning the previous object with forceUpdate=false wakes nothing.
    restingFlags.modify((previous) => {
      "worklet";
      const next = restingFlagsOf(slots.value, controller.value.pointers, watchers.value);
      return next.key === previous.key ? previous : next;
    }, false);
    restingMotion.modify((previous) => {
      "worklet";
      const next = restingMotionOf(slots.value, renderedRevision.value, camera.value.a, eventTime(), reduced, fixtureNudges.value, hint.value, cues.value);
      return next.key === previous.key ? previous : next;
    }, false);
  };  const switchRoom = (room: RoomId) => {
    "worklet";
    if (activeRoom.value === room) return;
    const from = roomIds.indexOf(activeRoom.value as RoomId), to = roomIds.indexOf(room);
    const door = from >= 0 && Math.floor(from / building.columns) !== Math.floor(to / building.columns);
    activeRoom.set(room);
    const target = cozyFocusCamera(to, viewport, building);
    if (reduced) camera.set(target);
    else cameraTween.set({ from: camera.value, to: target, since: eventTime(), duration: door ? DOOR_MS : CAMERA_EASE_MS, door });
    if (onRoomHover) runOnJS(onRoomHover)(room);
  };
  const sendEvent = (event: ControllerEvent, replay = false) => {
    "worklet";
    if (!replay && event.type !== "settled" && (queuedInput.value.length ||
      slots.value.some((s) => s.id && s.commitRequested && !s.committed))) {
      if (queuedInput.value.length >= MAX_QUEUED_INPUTS) {
        queuedInput.set([]);
        controller.set(idleController);
      } else queuedInput.set([...queuedInput.value, event]);
      return;
    }
    if (replay && event.type === "down" && event.entity) {
      const id = event.entity, slot = slots.value.find((s) => !!s.id && (s.id === id || s.restId === id));
      if (slot) {
        const origin = originFor(slot.id);
        event = { ...event, entity: slot.id, contact: roomPoint(slot.x - origin.x, slot.y - origin.y) };
      }
    }
    if (replay && event.type === "up") {
      const pointer = event.pointer;
      const slot = slots.value.find((s) => s.id && s.pointer === pointer && s.phase !== "settling");
      const proposal = slot ? (proposalFor(slot, true) ?? slot.proposal) : undefined;
      if (onReleaseProbe && slot?.phase === "dragging")
        probePending.set([...probePending.value, { at: event.now, id: slot.id,
          kind: proposal?.kind ?? "restore", target: proposal?.target }]);
      event = { ...event, proposal };
    }
    const capture =
      event.type !== "settled" ? controller.value.pointers.find((p) => p.pointer === event.pointer) : undefined;
    let state = controller.value;
    if (event.type === "up" && event.proposal && capture?.entity && event.proposal.id !== capture.entity) {
      const slot = slots.value.find((s) => s.id === capture.entity && s.restId === event.proposal!.id);
      if (slot) {
        const canonical = event.proposal.id;
        state = {
          ...state,
          pointers: state.pointers.map((p) => (p.pointer === event.pointer ? { ...p, entity: canonical } : p)),
          reservations: Object.fromEntries(
            Object.entries(state.reservations).map(([key, owner]) => [
              key,
              owner === capture.entity ? canonical : owner,
            ])
          ),
        };
      }
    }
    const next = transition(
      state,
      event,
      camera.value,
      originFor(capture?.entity ?? (event.type === "down" ? event.entity : undefined))
    );
    controller.set(next.state);
    for (const effect of next.effects) {
      // Anchored furniture answers a tap or a nudge. It never needs a carry overlay.
      if ((effect.type === "contact" || effect.type === "pickup") && movable.value[effect.entity] === false) continue;
      if (effect.type === "contact") {
        const index = slots.value.findIndex((s) => s.id === effect.entity && !s.consumed);
        if (index >= 0) {
          const settling = slots.value[index].settledId;
          if (settling)
            controller.set(
              transition(controller.value, { type: "settled", entity: settling }, camera.value, housePoint(0, 0)).state
            );
          captureSequence.set(captureSequence.value + 1);
          slots.set(
            slots.value.map((s, i) =>
              i === index
                ? {
                    ...s,
                    generation: captureSequence.value,
                    epoch: epoch.value,
                    pointer: event.type === "down" ? event.pointer : s.pointer,
                    phase: "pending",
                    pausedElapsed: s.settleAt ? eventTime() - s.settleAt : 0,
                    settleAt: 0,
                    finished: false,
                  }
                : s
            )
          );
        }
      }
      if ((effect.type === "contact" && !slots.value.some((s) => s.id === effect.entity)) || effect.type === "pickup") {
        const entity = subjectFor(effect.entity);
        if (!entity) continue;
        const pointer = next.state.pointers.find((p) => p.entity === effect.entity)!;
        const existing = slots.value.findIndex((s) => s.id === effect.entity);
        const index = existing >= 0 ? existing : slots.value.findIndex((s) => !s.id);
        if (index < 0) continue;
        const origin = originFor(effect.entity);
        const visible = existing >= 0 ? slots.value[existing] : undefined;
        // HR-01: a friend carried out of the drawer starts under the finger, like a basket item.
        const fromDrawer = visible?.drawer ?? drawerPointers.value.includes(pointer.pointer);
        const start = screenToRoom(pointer.start, camera.value, housePoint(0, 0));
        const slot = {
          ...emptyDragSlot(),
          id: effect.entity,
          createdAt: eventTime(),
          generation: visible?.generation ?? captureSequence.value + 1,
          epoch: epoch.value,
          absoluteX: pointer.point.x + offset.value.x,
          absoluteY: pointer.point.y + offset.value.y,
          restId: visible?.restId,
          subject: entity,
          carryBounds: visible?.carryBounds ?? overlayLayouts.value[effect.entity]?.bounds,
          ready: visible?.ready ?? (!!entity.body?.small && overlayLayouts.value[effect.entity] !== undefined),
          painted: visible?.painted ?? false,
          readyFrame: visible?.readyFrame ?? 0,
          catalog: visible?.catalog ?? !!externalSubjects.value[effect.entity],
          drawer: fromDrawer,
          pointer: pointer.pointer,
          phase: effect.type === "contact" ? "pending" as const : "dragging" as const,
          x: visible?.x ?? (fromDrawer ? start.x - pointer.grip.x : entity.contact.x + origin.x),
          y: visible?.y ?? (fromDrawer ? start.y - pointer.grip.y : entity.contact.y + origin.y),
          sourceX:
            entity.attachment.kind === "staging" || fromDrawer
              ? start.x - pointer.grip.x
              : entity.contact.x + origin.x,
          sourceY:
            entity.attachment.kind === "staging" || fromDrawer
              ? start.y - pointer.grip.y
              : entity.contact.y + origin.y,
          gripX: pointer.grip.x,
          gripY: pointer.grip.y,
          pointerX: pointer.point.x,
          pointerY: pointer.point.y,
          liftedAt: effect.type === "pickup" && (visible?.ready || !!entity.body?.small && overlayLayouts.value[effect.entity] !== undefined) ? eventTime() : visible?.liftedAt ?? 0,
          edgeAt: 0,
        };
        captureSequence.set(Math.max(captureSequence.value, slot.generation));
        slots.set(slots.value.map((s, i) => (i === index ? slot : s)));
        if (onFeelEvent && effect.type === "pickup")
          runOnJS(onFeelEvent)({ type: "pickup", entity, token: { generation: slot.generation, epoch: slot.epoch } });
        if (onReleaseProbe && effect.type === "pickup") probePending.set([...probePending.value,
          {at:eventTime(),phase:"pickup",id:entity.id,kind:"pickup"}]);
        if (existing < 0 || !visible?.ready) runOnJS(onPickup)({
            id: effect.entity,
            slot: index,
            scene: pickupScene(prepared.value, entity),
            grip: { x: pointer.grip.x, y: pointer.grip.y },
            generation: slot.generation,
            epoch: slot.epoch,
            pending: effect.type === "contact",
          });
      } else if (effect.type === "drag") {
        const index = slots.value.findIndex((s) => s.id === effect.entity);
        if (index < 0) continue;
        const slot = slots.value[index],
          origin = originFor(effect.entity);
        const pointer = next.state.pointers.find((p) => p.entity === effect.entity)!;
        const now = eventTime(),
          x = effect.anchor.x + origin.x,
          y = effect.anchor.y + origin.y;
        const dt = Math.max(1, now - (slot.lastMoveAt || now - 16));
        const rawVx = ((x - slot.x) * camera.value.a * 1000) / dt;
        const rawVy = ((y - slot.y) * camera.value.d * 1000) / dt;
        const clampedVx = Math.max(-1800, Math.min(1800, rawVx));
        const clampedVy = Math.max(-1800, Math.min(1800, rawVy));
        const alpha = 1 - Math.exp(-dt / 45);
        const vx = (slot.vx ?? 0) + (clampedVx - (slot.vx ?? 0)) * alpha;
        const vy = (slot.vy ?? 0) + (clampedVy - (slot.vy ?? 0)) * alpha;
        const isChar = !!slot.subject?.character;
        const spring = isChar
          ? stepCarrySpring(
              {
                swayAngle: slot.tilt,
                swayVelocity: slot.swayVelocity ?? 0,
                limbAngle: slot.lag,
                limbVelocity: slot.limbVelocity ?? 0,
                stretchY: slot.stretchY ?? 0,
                stretchVelocity: slot.stretchVelocity ?? 0,
                kickPhase: slot.kickPhase ?? 0,
              },
              vx,
              vy,
              0,
              dt,
              reduced
            )
          : undefined;
        const nextSlot: DragSlot = {
          ...slot,
          x,
          y,
          vx,
          vy,
          lastMoveAt: now,
          pointerX: pointer.point.x,
          pointerY: pointer.point.y,
          absoluteX: pointer.point.x + offset.value.x,
          absoluteY: pointer.point.y + offset.value.y,
          tilt: reduced ? 0 : spring ? spring.swayAngle : slot.tilt + (Math.max(-7, Math.min(7, (vx / 500) * 7)) - slot.tilt) * alpha,
          lag: reduced ? 0 : spring ? spring.limbAngle : slot.lag + (Math.max(-10, Math.min(10, (-vx / 500) * 10)) - slot.lag) * alpha,
          swayVelocity: spring ? spring.swayVelocity : 0,
          limbVelocity: spring ? spring.limbVelocity : 0,
          stretchY: spring ? spring.stretchY : 0,
          stretchVelocity: spring ? spring.stretchVelocity : 0,
          kickPhase: spring ? spring.kickPhase : 0,
          springActive: isChar,
          edgeAt: pointer.point.x < EDGE_BAND || pointer.point.x > viewport.width - EDGE_BAND ? slot.edgeAt || now : 0,
        };
        const resolvedZone = nextSlot.catalog
          ? { zone: undefined, latched: undefined }
          : resolveDropZone(dropZones.value, nextSlot.absoluteX, nextSlot.absoluteY, nextSlot.latchedRoomZone);
        nextSlot.latchedRoomZone = resolvedZone.latched;
        nextSlot.proposal = proposalFor(nextSlot);
        const nextTarget = nextSlot.proposal?.target;
        const isSemanticHover = !!nextTarget && (
          nextSlot.proposal?.kind === "socket" ||
          nextSlot.proposal?.kind === "surface" ||
          nextSlot.proposal?.kind === "hand" ||
          nextSlot.proposal?.kind === "mouth"
        );
        if (isSemanticHover && nextTarget !== slot.lastMagnetTarget) {
          nextSlot.lastMagnetTarget = nextTarget;
          if (now - (slot.lastMagnetAt ?? 0) >= MAGNET_HOVER_COOLDOWN_MS) {
            nextSlot.lastMagnetAt = now;
            if (onFeelEvent) {
              runOnJS(onFeelEvent)({
                type: "magnet-enter",
                target: nextTarget,
                kind: nextSlot.proposal!.kind,
                base: nextSlot.proposal!.base,
              });
            }
          }
        } else if (!isSemanticHover) {
          nextSlot.lastMagnetTarget = undefined;
        }
        const zone = resolvedZone.zone;
        nextSlot.stagingAt = zone?.kind === "drawer" && nextSlot.proposal?.kind === "staging"
          ? screenToRoom(screenPoint(zone.x + zone.width / 2 - offset.value.x, zone.y + zone.height / 2 - offset.value.y), camera.value, housePoint(0, 0))
          : undefined;
        slots.set(slots.value.map((s, i) => (i === index ? nextSlot : s)));
      } else if (effect.type === "commit") {
        const index = slots.value.findIndex((s) => !!s.id && (s.id === effect.entity || s.restId === effect.entity));
        const slot = slots.value[index];
        if (!slot) continue;
        const origin = roomOrigin(roomIds.indexOf(effect.proposal.room), building);
        const at = effect.proposal.kind === "mouth" ? {x:slot.x,y:slot.y} : effect.proposal.kind === "staging" && slot.stagingAt ? slot.stagingAt
          : { x: origin.x + effect.proposal.contact.x, y: origin.y + effect.proposal.contact.y };
        let releaseProgressVel = 0, releaseLateralX = 0, releaseLateralY = 0;
        const dx = at.x - slot.x, dy = at.y - slot.y, dist = Math.hypot(dx, dy);
        if (!reduced && dist >= 6 && effect.proposal.kind !== "mouth") {
          const safeScale = Math.max(0.1, camera.value.a);
          const rvx = (slot.vx ?? 0) / safeScale;
          const rvy = (slot.vy ?? 0) / safeScale;
          const along = (rvx * dx + rvy * dy) / (dist * dist);
          releaseProgressVel = Math.max(-10, Math.min(24, along));
          if (Math.abs(dx) > 4 && Math.abs(dy) > 4) {
            const latX = rvx - along * dx;
            const latY = rvy - along * dy;
            const latMag = Math.hypot(latX, latY);
            const latCap = 260;
            const scaleLat = latMag > latCap ? latCap / latMag : 1;
            releaseLateralX = latX * scaleLat;
            releaseLateralY = latY * scaleLat;
          }
        }
        const landing = settleSequence.value + 1;
        settleSequence.set(landing);
        const contactThreshold = settleContactThreshold(
          { x: slot.x, y: slot.y },
          at,
          effect.proposal,
          prepared.value.rooms[effect.proposal.room],
          prepared.value.entities,
          origin
        );
        slots.set(
          slots.value.map((s, i) =>
            i === index ? { ...s, phase: "settling", proposal: effect.proposal, settledId: effect.entity,
              releaseX: s.x, releaseY: s.y,
              targetX: at.x, targetY: at.y,
              releaseProgressVel,
              releaseLateralX,
              releaseLateralY,
              landing,
              acceptedRelease: true,
              contactThreshold,
              contactSignaled: false,
              x: reduced ? at.x : s.x,
              y: reduced ? at.y : s.y,
              // A mouth release stays at its dropped point: there is no travel
              // to wait for. The meal's native presentation gate owns the handoff.
              duration: effect.proposal.kind === "mouth" ? 0 : s.duration,
              settleAt: eventTime(), travelDelay: 0, finished: false, commitRequested: false } : s
          )
        );
      } else if (effect.type === "restore") {
        const pending = slots.value.findIndex((s) => s.id === effect.entity && s.phase === "pending" && !s.committed);
        if (pending >= 0) {
          const s = slots.value[pending];
          if (s.proposal && s.acceptedRelease) {
            slots.set(slots.value.map((slot, i) => i === pending ? { ...slot, phase: "settling",
              settleAt: s.synthetic && !s.pausedElapsed ? 0 : eventTime() - s.pausedElapsed, commitRequested: false } : slot));
            continue;
          }
          slots.set(slots.value.map((s, i) => i === pending ? { ...s, id: "", ready: false } : s));
          runOnJS(onClear)(pending, effect.entity);
          continue;
        }
        const index = slots.value.findIndex((s) => s.id === effect.entity);
        if (index >= 0) {
          const s = slots.value[index];
          slots.set(
            slots.value.map((slot, i) =>
              i === index
                ? {
                    ...slot,
                    phase: "settling",
                    proposal: undefined,
                    landing: undefined,
                    acceptedRelease: false,
                    contactThreshold: undefined,
                    contactSignaled: true,
                    releaseX: s.x,
                    releaseY: s.y,
                    targetX: s.sourceX,
                    targetY: s.sourceY,
                    settleAt: eventTime(),
                    travelDelay: 0,
                    committed: true,
                    consumed: !!s.catalog && !prepared.value.entities[s.restId ?? s.id],
                    revision: renderedRevision.value,
                  }
                : slot
            )
          );
        }
      } else if (effect.type === "tap") {
        const identity = slots.value.find((s) => s.id === effect.entity)?.restId ?? effect.entity;
        runOnJS(onTap)(identity, capture!.point, eventTime());
      }
      else if (effect.type === "pan") {
        cameraGesture.set(true);
        const now = eventTime(),
          dt = Math.max(1, now - (inertia.value.lastMove || now - 16));
        camera.set(
          boundCamera(
            { ...camera.value, tx: camera.value.tx + effect.dx, ty: camera.value.ty + effect.dy },
            viewport,
            building
          )
        );
        inertia.set({
          x: Math.max(-1200, Math.min(1200, (effect.dx * 1000) / dt)),
          y: Math.max(-1200, Math.min(1200, (effect.dy * 1000) / dt)),
          since: 0,
          lastMove: now,
        });
      } else if (effect.type === "pinch") {
        cameraGesture.set(true);
        const [a, b] = effect.pointers;
        const distance = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinchDistance.value > 0)
          camera.set(
            zoomCamera(
              {
                ...camera.value,
                tx: camera.value.tx + (a.x + b.x) / 2 - pinchMid.value.x,
                ty: camera.value.ty + (a.y + b.y) / 2 - pinchMid.value.y,
              },
              distance / pinchDistance.value,
              (a.x + b.x) / 2,
              (a.y + b.y) / 2,
              viewport,
              building
            )
          );
        pinchDistance.set(distance);
        pinchMid.set({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
        controller.set({
          ...controller.value,
          pointers: controller.value.pointers.map((p) => (p.entity ? p : { ...p, phase: "camera" })),
        });
      }
    }
  };
  const send = (event: ControllerEvent, replay = false) => {
    "worklet";
    wakeFrames();
    sendEvent(event, replay);
    publish();
  };
  const capturedRelative = (id: string): boolean => {
    "worklet";
    for (const capture of controller.value.pointers) {
      if (!capture.entity) continue;
      let key: string | undefined = id;
      while (key) {
        if (key === capture.entity) return true;
        key = prepared.value.entities[key]?.parent;
      }
      key = capture.entity;
      while (key) {
        if (key === id) return true;
        key = prepared.value.entities[key]?.parent;
      }
    }
    return false;
  };
  const hit = (point: ScreenPoint): string | undefined => {
    "worklet";
    for (let i = 1; i >= 0; i--) {
      const s = slots.value[i];
      if (!s.id || s.consumed || s.phase !== "settling" || !s.subject || capturedRelative(s.restId ?? s.id)) continue;
      const c = camera.value;
      const pose = s.subject.character && s.proposal && s.finished
        ? anchorsFor(s.subject.character.slot, s.proposal.base, s.proposal.facing, s.subject.action)
        : undefined;
      const b = pose?.bounds ?? s.subject.bounds;
      const x = point.x / c.a - c.tx / c.a,
        y = point.y / c.a - c.ty / c.a;
      const shapes = pose?.shapes ?? s.subject.shapes;
      const actorReach = s.subject.character ? ACTOR_GRAB_REACH_PT / Math.max(0.1, c.a) : 0;
      const inShape = shapes
        ? (onShapes(shapes, x - s.x, y - s.y) || (actorReach > 0 && shapes.some((shape) => shapeDistance(shape, x - s.x, y - s.y) <= actorReach)))
        : (x >= s.x + b.left - actorReach && x <= s.x + b.left + b.width + actorReach && y >= s.y + b.top - actorReach && y <= s.y + b.top + b.height + actorReach);
      if (inShape) return s.id;
    }
    let index = roomAtScreen(point.x, point.y, camera.value, building);
    if (index < 0) index = shoreAtScreen(point.x, point.y, camera.value, building);
    if (index < 0) return undefined;
    const origin = roomOrigin(index, building);
    const p = screenToRoom(point, camera.value, housePoint(origin.x, origin.y));
    const free = hitTable.value[roomIds[index]].filter((proxy) => {
      if (capturedRelative(proxy.id)) return false;
      for (const slot of slots.value) {
        if (!slot.id) continue;
        let id: string | undefined = proxy.id;
        while (id) {
          if (id === slot.id || id === slot.restId) return false;
          id = prepared.value.entities[id]?.parent;
        }
        id = slot.restId ?? slot.id;
        while (id) {
          if (id === proxy.id) return false;
          id = prepared.value.entities[id]?.parent;
        }
      }
      return true;
    });
    return pickEntity(free, p, camera.value.a, movable.value);
  };
  const resumePending = (pointer: number) => {
    "worklet";
    const pending = slots.value.findIndex((s) => s.id && s.pointer === pointer && s.phase === "pending" && !s.committed);
    if (pending >= 0) {
      const paused = slots.value[pending];
      if (paused.proposal) {
        slots.set(slots.value.map((s, i) => i === pending ? { ...s, phase: "settling",
          settleAt: s.synthetic && !s.pausedElapsed ? 0 : eventTime() - s.pausedElapsed } : s));
        return;
      }
      slots.set(slots.value.map((s, i) => i === pending ? { ...s, id: "", ready: false } : s));
      runOnJS(onClear)(pending, paused.id);
      return;
    }
    slots.set(
      slots.value.map((s) =>
        s.id && s.pointer === pointer && s.phase === "pending"
          ? {
              ...s,
              phase: "settling",
              releaseX: s.committed ? s.releaseX : s.x,
              releaseY: s.committed ? s.releaseY : s.y,
              targetX: s.committed ? s.targetX : s.sourceX,
              targetY: s.committed ? s.targetY : s.sourceY,
              proposal: s.committed ? s.proposal : undefined,
              landing: s.committed ? s.landing : undefined,
              acceptedRelease: s.committed ? s.acceptedRelease : false,
              contactSignaled: s.committed ? s.contactSignaled : true,
              committed: true,
              revision: renderedRevision.value,
              settleAt: eventTime() - (s.committed ? s.pausedElapsed : 0),
              travelDelay: s.committed ? s.travelDelay : 0,
            }
          : s
      )
    );
  };
  const sweepOrphans = (zeroTouches = false) => {
    "worklet";
    let healed = false;
    for (const slot of slots.value) {
      if (zeroTouches && (slot.pointer < 0 || drawerPointers.value.includes(slot.pointer)) ||
        queuedInput.value.some(event => (event.type === "up" || event.type === "cancel") && event.pointer === slot.pointer) ||
        !orphanedSlot(slot, controller.value.pointers, zeroTouches)) continue;
      healed = true;
      send({ type: "cancel", pointer: slot.pointer, now: eventTime() });
      // A missing controller pointer produces no restore effect. Restore directly as well.
      slots.modify(current => {
        "worklet";
        for (const s of current) if (s.id === slot.id && s.phase !== "settling") {
          s.phase = "settling"; s.releaseX = s.x; s.releaseY = s.y;
          s.targetX = s.sourceX; s.targetY = s.sourceY; s.settleAt = eventTime();
          s.committed = true; s.commitRequested = false; s.mealPending = false;
          s.proposal = undefined; s.landing = undefined; s.acceptedRelease = false; s.contactThreshold = undefined; s.contactSignaled = true;
          s.revision = renderedRevision.value;
          s.consumed = !!s.catalog;
        }
        return current;
      });
    }
    // Queued releases and external recognizers retain their pointers and reservations
    // until their own up/cancel transitions run after the pending commit acknowledges.
    if (zeroTouches) suppressed.set([]);
    if (healed || zeroTouches) wakeFrames();
  };
  const finishCameraGesture = () => {
    "worklet";
    // A tap or non-camera cancel may navigate on JS. Never overwrite that navigation with a stale camera state.
    if (!cameraGesture.value) return;
    cameraGesture.set(false);
    const index = roomAtScreen(viewport.width / 2, viewport.height / 2, camera.value, building);
    const fitScale = Math.min(viewport.width / building.width, viewport.height / building.height);
    const overview = building.place === undefined && camera.value.a <= fitScale * 1.15;
    const outdoorWide = building.place !== undefined && camera.value.a <= fitScale * 1.05;
    runOnJS(onCameraChange)(overview, index, outdoorWide);
  };
  const gesture = Gesture.Manual()
    .onTouchesDown((event, manager) => {
      manager.activate();
      if (event.allTouches) {
        const present = event.allTouches.map(t => t.id);
        for (const p of controller.value.pointers) if (p.pointer >= 0 && !drawerPointers.value.includes(p.pointer) && !present.includes(p.pointer) &&
          !queuedInput.value.some(event => (event.type === "up" || event.type === "cancel") && event.pointer === p.pointer)) send({ type: "cancel", pointer: p.pointer, now: eventTime() });
        sweepOrphans();
      }
      if (!controller.value.pointers.length) cameraGesture.set(false);
      if (controller.value.pointers.length + event.changedTouches.length > 1 || suppressed.value.length) multiTouch.set(true);
      inertia.set({ x: 0, y: 0, since: 0, lastMove: 0 });
      revealPan.set(null);
      // A carried thing keeps an explicit room move running; a new hand on the room takes over.
      if (!controller.value.pointers.some((p) => !!p.entity) && cameraTween.value) {
        camera.set(cameraTween.value.to);
        cameraTween.set(null);
        veil.set(0);
      }
      for (const touch of event.changedTouches) {
        if (controller.value.pointers.length >= 2) {
          suppressed.set([...suppressed.value, touch.id]);
          continue;
        }
        const point = screenPoint(touch.x, touch.y);
        let entity = hit(point);
        // Furniture that stays put is scenery to a two-finger pinch.
        if (controller.value.pointers.length && entity && movable.value[entity] === false) entity = undefined;
        const fixed = controller.value.pointers.find((p) => p.entity && movable.value[p.entity] === false);
        if (fixed) send({ type: "to-camera", pointer: fixed.pointer, point: fixed.point });
        if (onTrace) runOnJS(onTrace)({ type: "pick", at: eventTime(), pointer: touch.id, x: touch.x, y: touch.y, entity });
        if (entity && controller.value.pointers.some((p) => !p.entity)) {
          suppressed.set([...suppressed.value, touch.id]);
          continue;
        }
        const first = controller.value.pointers.find((p) => p.entity && p.phase === "pending");
        // A pinch centred on one actor is a no-op. Different actors remain two captures.
        if (first && subjectFor(first.entity)?.character && (!entity || entity === first.entity)) {
          send({ type: "cancel", pointer: first.pointer, now: eventTime() });
          suppressed.set([...suppressed.value, first.pointer, touch.id]);
          continue;
        }
        if (!entity && controller.value.pointers.some((p) => p.entity)) {
          suppressed.set([...suppressed.value, touch.id]);
          continue;
        }
        send({
          type: "down",
          pointer: touch.id,
          point,
          entity,
          contact: entity
            ? (() => {
                const slot = slots.value.find((s) => s.id === entity && s.phase === "settling");
                if (slot) {
                  const origin = originFor(entity);
                  return roomPoint(slot.x - origin.x, slot.y - origin.y);
                }
                return subjectFor(entity)?.contact;
              })()
            : undefined,
          now: eventTime(),
        });
        const bg = controller.value.pointers.filter((p) => !p.entity);
        if (bg.length === 2) {
          pinchMid.set({ x: (bg[0].point.x + bg[1].point.x) / 2, y: (bg[0].point.y + bg[1].point.y) / 2 });
          pinchDistance.set(Math.hypot(bg[0].point.x - bg[1].point.x, bg[0].point.y - bg[1].point.y));
        }
      }
    })
    .onTouchesMove((event) => {
      if (event.numberOfTouches === 0) { sweepOrphans(true); return; }
      for (const touch of event.changedTouches) {
        if (suppressed.value.includes(touch.id)) continue;
        const capture = controller.value.pointers.find((p) => p.pointer === touch.id);
        if (capture?.entity && movable.value[capture.entity] === false) {
          // A gentle wiggle answers short Play-mode slips without abruptly sliding the room;
          // a sustained deliberate drag past FIXED_FURNITURE_PAN_PT still hands off to camera pan.
          const travel = Math.hypot(touch.x - capture.start.x, touch.y - capture.start.y);
          if (travel > 6) {
            const now = eventTime();
            const prevNudge = fixtureNudges.value[capture.entity] ?? 0;
            if (now - prevNudge >= 220) {
              if (!reduced) fixtureNudges.set({ ...fixtureNudges.value, [capture.entity]: now });
              if (onFeelEvent) {
                const nudgedEntity = subjectFor(capture.entity);
                if (nudgedEntity) runOnJS(onFeelEvent)({ type: "nudge", entity: nudgedEntity });
              }
            }
            if (travel > FIXED_FURNITURE_PAN_PT) {
              send({ type: "to-camera", pointer: touch.id, point: screenPoint(touch.x, touch.y) });
            }
          }
          continue;
        }
        send({ type: "move", pointer: touch.id, point: screenPoint(touch.x, touch.y) });
      }
    })
    .onTouchesUp((event, manager) => {
      for (const touch of event.changedTouches) {
        if (!suppressed.value.includes(touch.id)) {
          const capture = controller.value.pointers.find((p) => p.pointer === touch.id);
          if (capture?.phase === "dragging")
            send({ type: "move", pointer: touch.id, point: screenPoint(touch.x, touch.y) });
          const slotIndex = slots.value.findIndex((s) => s.pointer === touch.id && s.id && s.phase === "dragging");
          const slot = slotIndex >= 0 ? slots.value[slotIndex] : undefined;
          // Resolve immediately with release:true so rapid moves into a bed/seat/table never
          // fall back onto a stale 60 ms previous target.
          const proposal = slot ? (proposalFor(slot, true) ?? slot.proposal) : undefined;
          if (slot && proposal && proposal !== slot.proposal) {
            slots.modify((current) => {
              "worklet";
              if (current[slotIndex]?.id === slot.id) current[slotIndex].proposal = proposal;
              return current;
            });
          }
          if (onTrace && capture?.phase === "dragging" && slot) {
            const origin = originFor(slot.id);
            runOnJS(onTrace)({ type: "release", at: eventTime(), id: slot.id, kind: proposal?.kind ?? "restore", target: proposal?.target,
              finger: { x: touch.x, y: touch.y }, anchor: { x: slot.x - origin.x, y: slot.y - origin.y }, contact: proposal?.contact, room: proposal?.room });
          }
          const dropZone =
            slot && !slot.catalog
              ? resolveDropZone(dropZones.value, slot.absoluteX, slot.absoluteY, slot.latchedRoomZone).zone
              : undefined;
          if (dropZone?.kind === "room" && proposal) switchRoom(dropZone.room);
          if (onReleaseProbe && capture?.phase === "dragging" && slot)
            probePending.set([...probePending.value, { at: eventTime(), id: slot.id,
              kind: proposal?.kind ?? "restore", target: proposal?.target }]);
          // HM-18: only a short single-finger background touch is a tap (500 ms, like objects).
          if (capture && !capture.entity && capture.phase === "pending" && !multiTouch.value &&
            eventTime() - capture.startedAt <= BACKGROUND_TAP_MS)
            runOnJS(onTap)(undefined, screenPoint(touch.x, touch.y), eventTime());
          if (capture?.phase === "camera" && !capture.entity && pinchDistance.value === 0)
            inertia.set({ ...inertia.value, since: eventTime() });
          send({ type: "up", pointer: touch.id, now: eventTime(), proposal });
          resumePending(touch.id);
        }
        suppressed.set(suppressed.value.filter((id) => id !== touch.id));
      }
      if (event.numberOfTouches === 0) {
        sweepOrphans(true);
        multiTouch.set(false);
        pinchDistance.set(0);
        manager.end();
        finishCameraGesture();
      }
    })
    .onTouchesCancelled((event, manager) => {
      for (const touch of event.changedTouches) send({ type: "cancel", pointer: touch.id, now: eventTime() });
      sweepOrphans(true);
      suppressed.set([]);
      multiTouch.set(false);
      pinchDistance.set(0);
      manager.end();
      finishCameraGesture();
    });

  const frameCallback = useCallback((frame: FrameInfo) => {
    "worklet";
    const fresh = restarted.value;
    if (fresh) restarted.set(false);
    const dt = fresh ? 16.67 : frame.timeSincePreviousFrame ?? 16.67;
    if (onReleaseProbe) {
      const now = eventTime();
      const delta = Math.max(dt, probeLastAt.value ? now - probeLastAt.value : dt);
      probeLastAt.set(now);
      probeRing.modify((ring) => { "worklet"; ring[probeCursor.value % 180] = { at: now, delta }; return ring; });
      probeCursor.set(probeCursor.value + 1);
      const due = probePending.value.filter((p) => now >= p.at + 520);
      for (const release of due) runOnJS(onReleaseProbe)({ ...releaseWindow(release, probeRing.value),
        gates: slots.value.map((s, index) => {
          const entity = prepared.value.entities[s.restId ?? s.id];
          const pose = entity && poseToken(entity.base, entity.facing, entity.action);
          return { id: s.id, phase: s.phase, committed: s.committed, finished: s.finished,
            revisionReady: s.revision === renderedRevision.value,
            layoutReady: !!entity && restingLayoutReady(entity, laidOut.value, layoutTokens.value),
            poseReady: !!pose && poseLaidOut(poseLayouts.value, s.id, pose),
            pose, poseKeys: Object.keys(poseLayouts.value),
          };
        }),
      });
      if (due.length) probePending.set(probePending.value.filter((p) => now < p.at + 520));
    }
    const nudging = Object.values(fixtureNudges.value).some(at => lastFrame.value < at + 220) ||
      (!!hint.value && lastFrame.value < hint.value.at + 220) ||
      Object.values(cues.value).some(c => lastFrame.value < c.at + cueLength[c.kind]);
    if (slots.value.some(s => !!s.id) || nudging) lastFrame.set(eventTime());
    if (queuedInput.value.length && !slots.value.some((s) => s.id && s.commitRequested &&
      (!s.committed || s.revision !== renderedRevision.value))) {
      const events = queuedInput.value;
      queuedInput.set([]);
      for (const event of events) {
        send(event, true);
        if (event.type === "up") resumePending(event.pointer);
      }
    }
    sweepOrphans();
    if (cameraTween.value) {
      const tween = cameraTween.value;
      const sample = cameraTweenSample(tween, eventTime());
      camera.set(sample.camera);
      veil.set(sample.veil);
      if (sample.done) cameraTween.set(null);
    }
    if (revealPan.value && !controller.value.pointers.length) {
      const { from, to, since } = revealPan.value;
      const t = reduced ? 1 : Math.min(1, (eventTime() - since) / 200);
      const p = t * t * (3 - 2 * t);
      camera.set({ ...to, tx: from.tx + (to.tx - from.tx) * p, ty: from.ty + (to.ty - from.ty) * p });
      if (t === 1) revealPan.set(null);
    }
    if (onTrace) {
      if (!fresh) traceFrames.modify((times) => { "worklet"; times.push(dt); return times; });
      if (traceFrames.value.length >= 120 || (idleFrames.value >= 2 && traceFrames.value.length >= 12)) {
        const sorted = [...traceFrames.value].sort((a, b) => a - b), at = (q: number) => sorted[Math.floor(sorted.length * q)];
        runOnJS(onTrace)({ type: "frames", at: eventTime(), samples: sorted.length, p50: at(.5), p95: at(.95), p99: at(.99), max: sorted[sorted.length - 1], raw: sorted });
        traceFrames.set([]);
        if (catalogTimes.value.length) {
          const sorted = [...catalogTimes.value].sort((a, b) => a - b), at = (q: number) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))];
          runOnJS(onTrace)({ type: "catalog-resolve", at: eventTime(), samples: sorted.length, p50: at(.5), p95: at(.95), p99: at(.99), max: sorted[sorted.length - 1] });
          catalogTimes.set([]);
        }
      }
    }
    if (onFrameReport && frameCount.value < 3600) {
      frameTimes.modify((times) => { "worklet"; times.push(dt); return times; });
      frameCount.set(frameCount.value + 1);
    }
    if (frameCount.value === 3600 && onFrameReport) {
      frameCount.set(frameCount.value + 1);
      runOnJS(onFrameReport)(frameTimes.value);
    }
    if (inertia.value.since && !controller.value.pointers.length) {
      const v = inertia.value,
        elapsed = eventTime() - v.since;
      const x = panInertia(v.x, dt, elapsed, reduced),
        y = panInertia(v.y, dt, elapsed, reduced);
      const old = camera.value,
        next = boundCamera({ ...old, tx: old.tx + (x * dt) / 1000, ty: old.ty + (y * dt) / 1000 }, viewport, building);
      camera.set(next);
      inertia.set({ ...v, x: next.tx === old.tx ? 0 : x, y: next.ty === old.ty ? 0 : y, since: x || y ? v.since : 0 });
    }
    const edgeOwner = slots.value.find((s) => s.id && s.phase === "dragging" && s.edgeAt);

    if (edgeOwner) {
      const vx = edgeVelocity(edgeOwner.pointerX, viewport.width, eventTime() - edgeOwner.edgeAt);
      if (vx) {
        const before = camera.value;
        camera.set(boundCamera({ ...before, tx: before.tx + (vx * Math.min(32, dt)) / 1000 }, viewport, building));
      }
    }
    // Mutate the two fixed slots on the UI thread; no array/object copies per settle frame.
    if (slots.value[0].id || slots.value[1].id)
      slots.modify((current) => {
        "worklet";
        const now = eventTime();
        for (let i = 0; i < 2; i++) {
          const slot = current[i];
          if (!slot.id) continue;
          if (expiredSlot(slot, now)) {
            const cleared = slot.id;
            let recovered = { ...controller.value, pointers: controller.value.pointers.filter(p => p.pointer !== slot.pointer) };
            for (const id of [cleared, slot.restId, slot.settledId]) if (id)
              recovered = transition(recovered, { type: "settled", entity: id }, camera.value, housePoint(0, 0)).state;
            controller.set(recovered);
            if (slot.catalog) externalSubjects.modify(subjects => { "worklet"; delete subjects[cleared]; return subjects; });
            current[i] = emptyDragSlot();
            runOnJS(onClear)(i, cleared);
            continue;
          }
          if (slot.ready && !slot.painted) {
            if (slot.readyFrame > 0) slot.painted = true;
            else slot.readyFrame = now;
          }
          if (slot.phase === "dragging") {
            const stillMs = Math.max(0, now - Math.max(slot.lastMoveAt, slot.liftedAt));
            if (now - slot.lastMoveAt > 18) {
              const velDecay = Math.exp(-dt / 65);
              slot.vx = (slot.vx ?? 0) * velDecay;
              slot.vy = (slot.vy ?? 0) * velDecay;
            }
            if (slot.subject?.character) {
              const stepped = stepCarrySpring(
                {
                  swayAngle: slot.tilt,
                  swayVelocity: slot.swayVelocity ?? 0,
                  limbAngle: slot.lag,
                  limbVelocity: slot.limbVelocity ?? 0,
                  stretchY: slot.stretchY ?? 0,
                  stretchVelocity: slot.stretchVelocity ?? 0,
                  kickPhase: slot.kickPhase ?? 0,
                },
                slot.vx ?? 0,
                slot.vy ?? 0,
                stillMs,
                dt,
                reduced
              );
              slot.tilt = stepped.swayAngle;
              slot.swayVelocity = stepped.swayVelocity;
              slot.lag = stepped.limbAngle;
              slot.limbVelocity = stepped.limbVelocity;
              slot.stretchY = stepped.stretchY;
              slot.stretchVelocity = stepped.stretchVelocity;
              slot.kickPhase = stepped.kickPhase;
              slot.springActive = true;
            } else if (now - slot.lastMoveAt > 24 && (Math.abs(slot.tilt) > 0.01 || Math.abs(slot.lag) > 0.01)) {
              const factor = Math.exp(-dt / 55);
              slot.tilt *= factor;
              slot.lag *= factor;
            }
          }
          if (slot.phase === "dragging") {
            const pointerX = slot.absoluteX - offset.value.x;
            const pointerY = slot.absoluteY - offset.value.y;
            // CameraController only produces axis-aligned scale/translation matrices.
            const x = (pointerX - camera.value.tx) / camera.value.a - slot.gripX;
            const y = (pointerY - camera.value.ty) / camera.value.d - slot.gripY;
            if (
              Math.abs(slot.x - x) > 0.001 ||
              Math.abs(slot.y - y) > 0.001 ||
              slot.pointerX !== pointerX ||
              slot.pointerY !== pointerY
            ) {
              slot.x = x;
              slot.y = y;
              slot.pointerX = pointerX;
              slot.pointerY = pointerY;
              slot.proposal = proposalFor(slot);
            }
            if (!slot.catalog) {
              const resolvedZone = resolveDropZone(
                dropZones.value,
                slot.absoluteX,
                slot.absoluteY,
                slot.latchedRoomZone
              );
              if (
                slot.latchedRoomZone?.room !== resolvedZone.latched?.room ||
                Boolean(slot.latchedRoomZone) !== Boolean(resolvedZone.latched)
              ) {
                slot.latchedRoomZone = resolvedZone.latched;
                slot.proposal = proposalFor(slot);
              }
            }
          }
          const earlyLayout = overlayLayouts.value[slot.id];
          if (!slot.ready && earlyLayout && (earlyLayout.generation === slot.generation || slot.subject?.body?.small)) {
            slot.ready = true; slot.liftedAt = now; slot.readyFrame = 0; slot.carryBounds = earlyLayout.bounds;
            if (slot.phase === "settling") slot.settleAt = slot.synthetic ? 0 : now;
          }
          if (slot.phase === "dragging" && slot.proposal?.pending && now - slot.proposal.pending.since >= 60)
            slot.proposal = proposalFor(slot);
          if (slot.phase === "settling" && slot.ready && slot.synthetic && !slot.settleAt) {
            slot.settleAt = now;
            slot.liftedAt = now;
          }
          if (slot.phase === "settling" && slot.settleAt && slot.ready) {
            // Once travel has completed, a fresh commit clock must not replay that travel.
            const elapsed = now - slot.settleAt - slot.travelDelay;
            const progress = slot.finished && slot.commitRequested ? 1 : settleProgress(elapsed, reduced, slot.duration, slot.releaseProgressVel ?? 0);
            const lateral = slot.finished && slot.commitRequested ? 0 : settleLateralEnvelope(elapsed, reduced, slot.duration);
            slot.x = slot.releaseX + (slot.targetX - slot.releaseX) * progress + (slot.releaseLateralX ?? 0) * lateral;
            slot.y = slot.releaseY + (slot.targetY - slot.releaseY) * progress + (slot.releaseLateralY ?? 0) * lateral;
            if(slot.proposal?.kind !== "mouth")slot.tilt *= 1 - progress;
            slot.lag *= 1 - progress;
            slot.stretchY = (slot.stretchY ?? 0) * (1 - progress);
            slot.finished = progress === 1;
            // Sync landing/bed-tuck audio & haptics directly to the visual contact frame
            // (`supportEntry` for socket supports, arrival touchdown for floor/surface),
            // strictly for genuine accepted releases (never cancelled restores).
            if (
              slot.acceptedRelease &&
              !slot.contactSignaled &&
              slot.proposal &&
              (reduced || slot.finished || progress >= (slot.contactThreshold ?? 1))
            ) {
              slot.contactSignaled = true;
              if (onFeelEvent)
                runOnJS(onFeelEvent)({
                  type: "settle-contact",
                  proposal: slot.proposal,
                  subject: slot.subject,
                  token: { generation: slot.generation, epoch: slot.epoch, landing: slot.landing },
                });
            }
            if (slot.finished && slot.catalog && !slot.landedAt) slot.landedAt = now;
            // Motion and pose start at release on UI. Apply/save only after travel;
            // the pre-mounted target remains visible while JS/native acknowledge.
            if (slot.finished && !slot.committed && !slot.commitRequested && slot.proposal) {
              slot.commitRequested = true;
              slot.commitAt = now;
              slot.settleAt = now;
              runOnJS(onCommit)(i, slot.proposal, { x: slot.releaseX, y: slot.releaseY },
                { generation: slot.generation, epoch: slot.epoch, landing: slot.landing });
            }
            const entity = prepared.value.entities[slot.restId ?? slot.id];
            const nativeReady = slot.consumed || (entity && restingLayoutReady(entity, laidOut.value, layoutTokens.value) &&
              (!entity.character || poseLaidOut(poseLayouts.value, slot.id, poseToken(entity.base, entity.facing, entity.action))));
            if (!slot.mealPending && nativeReady && (!slot.catalog || reduced || !!slot.landedAt && now - slot.landedAt >= 160) && canRevealResting(slot, renderedRevision.value)) {
              if (entity?.character && !slot.consumed && slot.proposal) {
                const origin = roomOrigin(roomIds.indexOf(entity.room), building);
                const bounds = translatedBounds(
                  entity.bounds,
                  roomPoint(origin.x + entity.contact.x, origin.y + entity.contact.y)
                );
                const next = includeBounds(camera.value, bounds, viewport, building);
                if (next.tx !== camera.value.tx || next.ty !== camera.value.ty)
                  revealPan.set({ from: camera.value, to: next, since: now });
              }
              // Native opacity publication and removal need separate presented ticks.
              // Reveal the acknowledged resting tree before retiring the carry tree.
              if (slot.synthetic && !slot.consumed && entity?.attachment.kind !== "staging") {
                slot.revealFrame = (slot.revealFrame ?? 0) + 1;
                if (slot.revealFrame < 3) continue;
              }
              let settled = transition(
                controller.value,
                { type: "settled", entity: slot.id },
                camera.value,
                housePoint(0, 0)
              ).state;
              if (slot.restId && slot.restId !== slot.id)
                settled = transition(
                  settled,
                  { type: "settled", entity: slot.restId },
                  camera.value,
                  housePoint(0, 0)
                ).state;
              if (slot.settledId && slot.settledId !== slot.id && slot.settledId !== slot.restId)
                settled = transition(
                  settled,
                  { type: "settled", entity: slot.settledId },
                  camera.value,
                  housePoint(0, 0)
                ).state;
              controller.set(settled);
              if (slot.catalog) externalSubjects.modify((subjects) => { "worklet"; delete subjects[slot.id]; return subjects; });
              const cleared = slot.id;
              slot.id = "";
              slot.ready = false;
              runOnJS(onClear)(i, cleared);
            }
          }
        }
        return current;
      });
    let hovering: RoomId | undefined, overDrawer = false;
    for (const slot of slots.value) {
      if (!slot.id || slot.phase !== "dragging" || slot.catalog) continue;
      const zone = resolveDropZone(dropZones.value, slot.absoluteX, slot.absoluteY, slot.latchedRoomZone).zone;
      if (zone?.kind === "room") hovering = zone.room;
      if (zone?.kind === "drawer" && slot.proposal?.kind === "staging" && slot.subject?.character) overDrawer = true;
    }
    if (drawerHover.value !== overDrawer) drawerHover.set(overDrawer);
    const before = roomHover.value;
    if (!hovering) { if (before) roomHover.set(null); }
    else {
      const now = eventTime();
      const since = before?.room === hovering ? before.since : now;
      const progress = Math.min(1, (now - since) / ROOM_HOVER_MS);
      const switched = before?.room === hovering && before.switched;
      if (progress >= 1 && !switched) switchRoom(hovering);
      if (!before || before.room !== hovering || before.progress !== progress || (progress >= 1 && !switched))
        roomHover.set({ room: hovering, since, progress, switched: switched || progress >= 1 });
    }
    publish();
    const busy = !!slots.value[0].id || !!slots.value[1].id || queuedInput.value.length > 0 || !!revealPan.value || !!cameraTween.value ||
      !!inertia.value.since || nudging || probePending.value.length > 0 || controller.value.pointers.some((p) => !!p.entity);
    if (busy) idleFrames.set(0);
    else {
      idleFrames.set(idleFrames.value + 1);
      if (idleFrames.value >= 3 && framesOn.value) {
        framesOn.set(false);
        if (onTrace) runOnJS(onTrace)({ type: "frames-idle", at: eventTime() });
        const registry = (globalThis as { _frameCallbackRegistry?: { manageStateFrameCallback: (id: number, on: boolean) => void } })._frameCallbackRegistry;
        if (registry && frameId.value >= 0) registry.manageStateFrameCallback(frameId.value, false);
      }
    }
  // send/resumePending read these shared channels. Keeping their render-local
  // identities out of dependencies preserves the native callback clock.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onTrace, traceFrames, catalogTimes, onReleaseProbe, probeRing, probeCursor, probeLastAt, probePending, queuedInput, slots, prepared, renderedRevision, laidOut, layoutTokens,
    poseLayouts, overlayLayouts, fixtureNudges, cues, watchers, externalSubjects, lastFrame, revealPan, controller, reduced, camera, onFrameReport, frameCount, frameTimes, inertia,
    viewport, building, offset, proposalFor, onCommit, onClear, onFeelEvent]);
  const frames = useFrameCallback(frameCallback) as ReturnType<typeof useFrameCallback> | undefined;
  // A new callback registers active (in the hook's own effect, which runs first); tell the
  // UI side its id so it can stop and restart it.
  useEffect(() => {
    const id = frames?.callbackId ?? -1;
    runOnUI(() => {
      "worklet";
      frameId.set(id);
      framesOn.set(true);
      idleFrames.set(0);
    })();
  }, [frameCallback, frames, frameId, framesOn, idleFrames]);
  /** Cancel input and camera motion atomically on the UI thread. Never read a shared value on JS. */
  const cancelInput = () => {
    "worklet";
    const held = slots.value.some(slot => !!slot.id);
    cameraGesture.set(false);
    cameraTween.set(null);
    veil.set(0);
    revealPan.set(null);
    epoch.set(epoch.value + 1);
    controller.set(idleController);
    inertia.set({ x: 0, y: 0, since: 0, lastMove: 0 });
    queuedInput.set([]);
    externalSubjects.set({});
    drawerPointers.set([]);
    slots.set([emptyDragSlot(), emptyDragSlot()]);
    roomHover.set(null);
    restingFlags.set(emptyRestingFlags());
    restingMotion.set(emptyRestingMotion());
    if (held) { runOnJS(onClear)(0); runOnJS(onClear)(1); }
  };
  const cancelAll = () => { runOnUI(cancelInput)(); };
  /** `drawer`: carried out of the friends drawer; `below` puts the contact that far under the finger, in room units. */
  const externalDown = (pointer: number, id: string, point: ScreenPoint, subject?: SceneEntity, drawer?: { below: number }) => {
    "worklet";
    const begin = () => {
      "worklet";
    if (subject) externalSubjects.set({ ...externalSubjects.value, [id]: subject });
    if (drawer) drawerPointers.set([...drawerPointers.value.filter((p) => p !== pointer), pointer]);
    else if (drawerPointers.value.includes(pointer)) drawerPointers.set(drawerPointers.value.filter((p) => p !== pointer));
    const contact = screenToRoom(point, camera.value, originFor(id));
    send({
      type: "down",
      pointer,
      entity: id,
      point,
      contact: drawer ? { ...contact, y: contact.y + drawer.below } : contact,
      now: eventTime(),
    });
    };
    if (globalThis._WORKLET) begin(); else runOnUI(begin)();
  };
  const externalMove = (pointer: number, point: ScreenPoint) => {
    "worklet";
    send({ type: "move", pointer, point });
  };
  const externalUp = (pointer: number, cancel: boolean) => {
    "worklet";
    const slotIndex = slots.value.findIndex((s) => s.id && s.pointer === pointer && s.phase !== "settling");
    const slot = slotIndex >= 0 ? slots.value[slotIndex] : undefined;
    const proposal = !cancel && slot ? (proposalFor(slot, true) ?? slot.proposal) : slot?.proposal;
    if (slot && proposal && proposal !== slot.proposal) {
      slots.modify((current) => {
        "worklet";
        if (current[slotIndex]?.id === slot.id) current[slotIndex].proposal = proposal;
        return current;
      });
    }
    if (slot?.catalog && (cancel || !proposal || proposal.kind === "staging")) {
      controller.set(transition(controller.value, { type: "cancel", pointer, now: eventTime() }, camera.value, originFor(slot.id)).state);
      externalSubjects.modify((subjects) => { "worklet"; delete subjects[slot.id]; return subjects; });
      slots.set(slots.value.map((s, i) => i === slotIndex ? emptyDragSlot() : s));
      runOnJS(onClear)(slotIndex, slot.id, !cancel ? proposal?.refusal : undefined);
      return;
    }
    if (!cancel && slot && proposal && onTrace) runOnJS(onTrace)({ type: "release", at: eventTime(), id: slot.id,
      kind: proposal.kind, target: proposal.target, finger: { x: slot.pointerX, y: slot.pointerY },
      anchor: { x: slot.x, y: slot.y }, contact: proposal.contact, room: proposal.room });
    send({
      type: cancel ? "cancel" : "up",
      pointer,
      now: eventTime(),
      proposal,
    });
  };
  const externalDrop = (pointer: number, point: ScreenPoint, cancel: boolean) => {
    runOnUI(() => {
      "worklet";
      externalMove(pointer, point);
      externalUp(pointer, cancel);
    })();
  };
  /** Non-drag moves own a normal slot and the same commit/re-grab gates. */
  const animateProposal = (proposal: DropProposal, subjectOverride?: SceneEntity, start?: { x: number; y: number }, onAccepted?: (accepted: boolean) => void) => {
    const subject = subjectOverride ?? subjectFor(proposal.id);
    const current = slots.get();
    if (!subject || current.some(s => !!s.id && (s.id === subject.id || s.restId === subject.id))) return false;
    const index = current.findIndex(s => !s.id);
    if (index < 0) return false;
    const origin = roomOrigin(roomIds.indexOf(subject.room), building);
    const dest = roomOrigin(roomIds.indexOf(proposal.room), building);
    const staged = subject.attachment.kind === "staging" ? stagingContacts.get()[subject.id] : undefined;
    if (subject.attachment.kind === "staging" && !start && !staged) return false;
    const from = start ?? (staged ? screenToRoom(screenPoint(staged.x - offset.get().x, staged.y - offset.get().y), camera.get(), housePoint(0, 0)) : undefined) ?? { x: origin.x + subject.contact.x, y: origin.y + subject.contact.y };
    const end = proposal.kind === "staging"
      ? screenToRoom(screenPoint(112, viewport.height - 48), camera.get(), housePoint(0, 0))
      : { x: dest.x + proposal.contact.x, y: dest.y + proposal.contact.y };
    const requestedEpoch = epoch.get();
    // JS SharedValue writes are asynchronous on native. Allocate, publish, then
    // notify JS in one UI transaction so pickup cannot read an empty old slot.
    runOnUI(() => {
      "worklet";
      wakeFrames();
      if (epoch.value !== requestedEpoch) { if (onAccepted) runOnJS(onAccepted)(false); return; }
      const current = slots.value;
      const index = current.findIndex(s => !s.id);
      if (index < 0 || current.some(s => !!s.id && (s.id === subject.id || s.restId === subject.id))) {
        if (onAccepted) runOnJS(onAccepted)(false); return;
      }
      const generation = captureSequence.value + 1;
      captureSequence.set(generation);
      const landing = settleSequence.value + 1;
      settleSequence.set(landing);
      const warm = !subjectOverride && overlayLayouts.value[subject.id] !== undefined && (!!subject.body?.small || !!subject.character && index === 0);
      const now = eventTime();
      const contactThreshold = settleContactThreshold(
        from,
        end,
        proposal,
        prepared.value.rooms[proposal.room],
        prepared.value.entities,
        dest
      );
      const slot: DragSlot = { ...emptyDragSlot(), id: subject.id, subject, pointer: -1000 - index,
        generation, epoch: epoch.value, landing, phase: "settling", synthetic: true, catalog: !!subjectOverride,
        carryBounds: warm ? overlayLayouts.value[subject.id]?.bounds : undefined,
        ready: warm, liftedAt: warm ? now : 0,
        sourceX: from.x, sourceY: from.y, releaseX: from.x, releaseY: from.y, x: from.x, y: from.y,
        targetX: end.x, targetY: end.y,
        proposal, acceptedRelease: true, contactThreshold, contactSignaled: reduced,
        settleAt: 0, duration: Math.min(400, Math.max(240,
          Math.hypot(end.x - from.x, end.y - from.y) * camera.value.a * 1.2)),
      };
      slots.set(current.map((s, i) => i === index ? slot : s));
      if (onAccepted) runOnJS(onAccepted)(true);
      runOnJS(onPickup)({ id: subject.id, slot: index,
        scene: pickupScene(prepared.value, subject),
        generation, epoch: slot.epoch, grip: { x: 0, y: 0 } });
      if (reduced) {
        slots.modify(current => { "worklet";
          current[index] = { ...current[index], ready: warm, painted: false, finished: true,
            x: slot.targetX, y: slot.targetY, commitRequested: true, commitAt: now, settleAt: now };
          return current;
        });
        runOnJS(onCommit)(index, proposal, from, { generation, epoch: slot.epoch, landing });
      }
    })();
    return true;
  };
  /** HM-12: ease in 180 ms, veil another floor, or snap+fade across distinct place buildings. */
  const animateCamera = (to: CameraMatrix, door = false, immediate = false, cancel = false, fade = false) => {
    runOnUI(() => {
      "worklet";
      if (cancel) cancelInput();
      revealPan.set(null);
      inertia.set({ x: 0, y: 0, since: 0, lastMove: 0 });
      if (reduced || immediate) {
        if (!reduced && !cancel && cameraTween.value?.fade) {
          camera.set(to);
          cameraTween.set({ ...cameraTween.value, from: to, to });
          return;
        }
        cameraTween.set(null);
        veil.set(0);
        camera.set(to);
        return;
      }
      if (fade) {
        camera.set(to);
        veil.set(1);
        cameraTween.set({ from: to, to, since: eventTime(), duration: PLACE_FADE_MS, door: false, fade: true });
        wakeFrames();
        return;
      }
      cameraTween.set({ from: camera.value, to, since: eventTime(), duration: door ? DOOR_MS : CAMERA_EASE_MS, door });
      wakeFrames();
    })();
  };
  /** Each tap composes from the pending target, but glides from the currently presented camera. */
  const zoomBy = (ratio: number) => {
    runOnUI((factor: number) => {
      "worklet";
      if (!Number.isFinite(factor) || factor <= 0) return;
      const target = zoomCamera(cameraTween.value?.to ?? camera.value, factor,
        viewport.width / 2, viewport.height / 2, viewport, building);
      cancelInput();
      if (building.place !== undefined) {
        const fitScale = Math.min(viewport.width / building.width, viewport.height / building.height);
        runOnJS(onCameraChange)(false, building.place, target.a <= fitScale * 1.05);
      }
      if (reduced) { camera.set(target); return; }
      cameraTween.set({ from: camera.value, to: target, since: eventTime(), duration: CAMERA_EASE_MS, door: false });
      wakeFrames();
    })(ratio);
  };
  /** HR-02: one quiet wiggle on `id`. The frame callback runs only for its 180 ms. */
  const showHint = (id: string) => {
    runOnUI(() => {
      "worklet";
      if (controller.value.pointers.length || slots.value.some((s) => !!s.id)) return;
      hint.set({ id, at: eventTime() });
      wakeFrames();
    })();
  };
  /** H4: one resting reaction on `id`. The frame callback runs only while it plays. */
  const showCue = (id: string, kind: CueKind, dir = 0) => {
    // Under Reduce Motion the cue still plays, as a stationary dim (restingMotionOf).
    runOnUI((target: string, cueKind: CueKind, lean: number) => {
      "worklet";
      const now = eventTime();
      cues.modify((current) => {
        "worklet";
        for (const key in current) if (now - current[key].at > 2000) delete current[key];
        current[target] = { at: now, kind: cueKind, dir: lean };
        return current;
      });
      wakeFrames();
    })(id, kind, dir);
  };
  /** H4 fix round 2: a newer action on `id` ends its reaction now, before any new one starts. */
  const clearCue = (id: string) => {
    runOnUI((target: string) => {
      "worklet";
      if (!cues.value[target]) return;
      cues.modify((current) => {
        "worklet";
        delete current[target];
        return current;
      });
      wakeFrames();
    })(id);
  };
  const resetFrames = () => {
    frameTimes.set([]);
    frameCount.set(0);
  };
  return {
    isCurrent,
    animateProposal,
    stagingContacts,
    externalDrop,
    externalDown,
    externalMove,
    externalUp,
    resetFrames,
    gesture,
    camera,
    controller,
    slots,
    ready,
    unready,
    finish,
    completeMealHandoff,
    cancelAll,
    frameTimes,
    renderedRevision,
    acknowledgeLayout,
    acknowledgePose,
    forgetPose,
    poseLayouts,
    fixtureNudges,
    restingFlags,
    restingMotion,
    showHint,
    showCue,
    clearCue,
    watchers,
    animateCamera,
    zoomBy,
    veil,
    dropZones,
    roomHover,
    drawerHover,
    clock: lastFrame,
  };
}
export type Interaction = ReturnType<typeof useInteraction>;
