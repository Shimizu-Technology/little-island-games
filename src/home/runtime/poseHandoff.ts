import { rigSlot, type FamilySlot } from "../family";
import type { Bounds, CharacterBase, RoomIndex, SceneEntity } from "../scene/types";
import type { DropProposal } from "../scene/resolve";
export type Point = { x: number; y: number };
export type SupportPlane = Bounds & { base: number };

/**
 * Intrinsic authored rotation (degrees) of a rig pose relative to its upright
 * carry drawing, derived directly from each species' authored rig geometry:
 * - Human (`rigSlot 0`): `lie` is authored rotated ±90°; `sit`, `bathe`, `stand` are upright (0°).
 * - Pip (`rigSlot 1`): `lie` is authored rotated ±18° (companionPoint -18° mirrored for left); others 0°.
 * - Crab (`rigSlot 2`): rests upright (0°) across all poses.
 */
export function authoredTargetAngle(slot: FamilySlot, base: CharacterBase, facing: string): number {
  "worklet";
  if (base !== "lie") return 0;
  const rig = rigSlot(slot);
  if (rig === 0) return facing === "left" ? 90 : -90;
  if (rig === 1) return facing === "left" ? 18 : -18;
  return 0;
}

/**
 * Optional symmetric settle lean flourish (degrees) applied equally to BOTH
 * carry and target poses (0° at release and arrival, smooth peak mid-settle),
 * giving seated/bathing settles gentle articulation with zero angular jump at swap.
 */
export function settleLeanAngle(base: CharacterBase, facing: string): number {
  "worklet";
  if (base === "sit") return facing === "left" ? 5 : -5;
  if (base === "bathe") return facing === "left" ? 6 : -6;
  return 0;
}

/** Rotate `point` around `pivot` by `degrees` (matching RN/CSS rotate) and add translation `(tx, ty)`. */
export function transformAboutPivot(
  point: Point,
  pivot: Point,
  degrees: number,
  tx: number,
  ty: number
): Point {
  "worklet";
  if (degrees === 0) return { x: point.x + tx, y: point.y + ty };
  const rad = (degrees * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = point.x - pivot.x;
  const dy = point.y - pivot.y;
  return {
    x: pivot.x + dx * cos - dy * sin + tx,
    y: pivot.y + dx * sin + dy * cos + ty,
  };
}

/** First contact with the drawn support footprint, including a release already
 * inside it. A scalar threshold makes the swap irreversible during the glide. */
export function supportEntry(from: Point, to: Point, footprint: Bounds): number {
  "worklet";
  let enter = 0, exit = 1;
  for (const [start, end, low, high] of [
    [from.x, to.x, footprint.left, footprint.left + footprint.width],
    [from.y, to.y, footprint.top, footprint.top + footprint.height],
  ]) {
    const d = end - start;
    if (Math.abs(d) < .0001) { if (start < low || start > high) return 1; continue; }
    const a = (low - start) / d, b = (high - start) / d;
    enter = Math.max(enter, Math.min(a, b)); exit = Math.min(exit, Math.max(a, b));
  }
  return enter <= exit ? Math.max(0, Math.min(1, enter)) : 1;
}

/** Exact house-space support footprint for one socket target (human or pet). */
export function socketFootprint(
  target: { activation?: Bounds; core: Bounds },
  roomOffset: Point
): Bounds {
  "worklet";
  const box = target.activation ?? target.core;
  return {
    left: box.left + roomOffset.x,
    top: box.top + roomOffset.y,
    width: box.width,
    height: box.height,
  };
}

/**
 * Shared socket-keyed support footprint lookup for BOTH human and pet sockets.
 * Used identically by `settleContactThreshold` and `DragOverlay`'s `supportPlanes`
 * so visual pose handoff and contact feedback always share bit-for-bit identical bounds.
 */
export function socketSupportBounds(
  item: string,
  socket: string | undefined,
  targetId: string | undefined,
  roomIndex: RoomIndex | undefined,
  entities: Record<string, SceneEntity> | undefined,
  roomOffset: Point
): Bounds | undefined {
  "worklet";
  if (roomIndex) {
    for (const t of roomIndex.sockets) {
      if (
        (targetId && t.id === targetId) ||
        (t.attachment.kind === "socket" && t.attachment.item === item && t.attachment.socket === socket)
      ) {
        return socketFootprint(t, roomOffset);
      }
    }
    let minL = Infinity, minT = Infinity, maxR = -Infinity, maxB = -Infinity;
    for (const t of roomIndex.sockets) {
      if (t.owner !== item) continue;
      const fp = socketFootprint(t, roomOffset);
      minL = Math.min(minL, fp.left);
      minT = Math.min(minT, fp.top);
      maxR = Math.max(maxR, fp.left + fp.width);
      maxB = Math.max(maxB, fp.top + fp.height);
    }
    if (Number.isFinite(minL)) {
      return { left: minL, top: minT, width: maxR - minL, height: maxB - minT };
    }
  }
  const owner = entities?.[item];
  if (owner) {
    return {
      left: owner.contact.x + owner.bounds.left + roomOffset.x,
      top: owner.contact.y + owner.bounds.top + roomOffset.y,
      width: owner.bounds.width,
      height: owner.bounds.height,
    };
  }
  return undefined;
}

/**
 * Shared visual contact progress threshold for settle audio/haptics.
 * For socket supports (bed, chair, tub, including pet sockets), this uses the exact
 * same `socketSupportBounds` + `supportEntry` slab intersection that drives `poseHandoff`'s
 * pose swap and blanket tuck (including `0` when released already inside the support).
 * For non-socket drops, contact occurs on arrival touchdown (`0` if already in place,
 * else `0.9` matching landing squash peak).
 */
export function settleContactThreshold(
  from: Point,
  to: Point,
  proposal: DropProposal,
  roomIndex: RoomIndex | undefined,
  entities: Record<string, SceneEntity> | undefined,
  roomOffset: Point
): number {
  "worklet";
  if (proposal.attachment.kind === "socket") {
    const footprint = socketSupportBounds(
      proposal.attachment.item,
      proposal.attachment.socket,
      proposal.target,
      roomIndex,
      entities,
      roomOffset
    );
    if (footprint) return supportEntry(from, to, footprint);
    return 0.35;
  }
  const dist = Math.hypot(to.x - from.x, to.y - from.y);
  return dist < 1 ? 0 : 0.9;
}

/**
 * Actor alpha stays binary (never double-ghosted), while orientation articulates
 * continuously from upright carry into the target posture across the full settle.
 * `angle` is the target drawing's intrinsic authored orientation relative to carry;
 * `leanAngle` is an optional symmetric mid-settle flourish (0° at p=0 and p=1).
 * At `p === swap`, carry world orientation (`angle * eased + lean`) equals target
 * world orientation (`angle + angle * (eased - 1) + lean`), yielding a 0° jump.
 */
export function poseHandoff(p: number, from: Point, to: Point, startHead: Point,
  head: Point, lowestLimb: number, angle: number, support?: SupportPlane, leanAngle = 0) {
  "worklet";
  const clamped = Math.max(0, Math.min(1, p));
  const swap = support ? supportEntry(from, to, support) : .35;
  const target = clamped >= swap;
  const eased = clamped * clamped * (3 - 2 * clamped);
  const x = (startHead.x - head.x) * (1 - clamped);
  let y = (startHead.y - head.y) * (1 - clamped);
  if (support && target) {
    // Authored limb hull, including shoes/stroke, rather than only a
    // foot joint. The front occluder still paints above the supported actor.
    const contactY = from.y + (to.y - from.y) * clamped;
    y = Math.min(y, support.base - contactY - lowestLimb);
  }
  const lean = leanAngle === 0 || clamped === 0 || clamped === 1 ? 0 : Math.sin(Math.PI * clamped) * leanAngle;
  const rawCarry = (eased === 0 || angle === 0 ? 0 : angle * eased) + lean;
  const rawTarget = (eased === 1 || angle === 0 ? 0 : angle * (eased - 1)) + lean;
  const carryRotation = rawCarry === 0 ? 0 : rawCarry;
  const rotation = rawTarget === 0 ? 0 : rawTarget;
  return {
    carryOpacity: target ? 0 : 1,
    targetOpacity: target ? 1 : 0,
    x,
    y,
    rotation,
    carryRotation,
  };
}
