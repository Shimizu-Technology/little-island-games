import { shapeDistance } from "../scene/hitShapes";
import { paintDepth, paintEntries, restingVisible } from "./group";
import type { Bounds, HitShape, RoomPoint, Scene } from "../scene/types";
import { itemFrontShapes, unionBounds } from "../art/silhouettes";
export { shapeDistance, onShapes } from "../scene/hitShapes";
/** `pan`: food seated in a stove's pan names that stove (HD-07). */
export type PickProxy = { id: string; shape: HitShape; depth: number; paintOrder: number; span: number; actor?: boolean; fallback?: boolean; occupantOf?: string; heldBy?: string; pan?: string };
export const ACTOR_GRAB_REACH_PT = 22;
function translated(shape: HitShape, x: number, y: number): HitShape {
  switch (shape.kind) {
    case "box":
      return { ...shape, left: shape.left + x, top: shape.top + y };
    case "ellipse":
      return { ...shape, x: shape.x + x, y: shape.y + y };
    case "capsule":
      return { ...shape, ax: shape.ax + x, ay: shape.ay + y, bx: shape.bx + x, by: shape.by + y };
    default:
      return { ...shape, points: shape.points.map((v, i) => v + (i % 2 ? y : x)) };
  }
}
/** Hull tables and paint order come from one place: what is drawn in front is what is touched. */
export function prepareHits(scene: Scene): Record<string, PickProxy[]> {
  return Object.fromEntries(
    Object.entries(scene.rooms).map(([room, index]) => [
      room,
      paintEntries(Object.values(index.entities).filter((e) => restingVisible(e, scene)), scene)
        .flatMap(({ entity: e, front }, paintOrder) => {
          const shapes: HitShape[] = front && e.item
            ? itemFrontShapes(e.item, e.bounds.width).map((s) => translated(s, e.contact.x, e.contact.y))
            : e.shapes?.length
              ? e.shapes.map((s) => translated(s, e.contact.x, e.contact.y))
              : index.hitProxies.filter((p) => p.id === e.id).map((p): HitShape => ({ kind: "box", ...p.bounds }));
          const outline: Bounds = unionBounds(shapes) ?? { left: 0, top: 0, width: 0, height: 0 };
          const depth = paintDepth(e, scene) + (front ? 2 : 0) - (e.item?.layer === "ground" ? 100000 : 0);
          const span = Math.min(outline.width, outline.height);
          const result: PickProxy[] = shapes.map(shape => ({
            id: e.id,
            shape,
            depth,
            paintOrder,
            span,
            actor: !!e.character,
            ...(e.attachment.kind === "hand" ? { heldBy: e.attachment.character } : {}),
            ...(e.pan ? { pan: e.pan } : {}),
          }));
          if (e.character && !front) {
            // Generous head/hair halo upward without bloating downward past feet onto furniture frames.
            const halo: Bounds = {
              left: outline.left - 4,
              top: outline.top - 10,
              width: outline.width + 8,
              height: outline.height + 10,
            };
            result.push({ id: e.id, shape: { kind: "box", ...halo }, depth, paintOrder, span, actor: true, fallback: true });
            if (e.attachment.kind === "socket") {
              const target = index.sockets.find(t => t.occupied === e.id);
              // Only the occupied cushion/blanket/water region proxies its occupant.
              // Empty furniture edges keep their appliance/design/pan semantics.
              const region = target?.activation ?? target?.core;
              if (region) result.push({ id: e.id, shape: { kind: "box", ...region }, depth, paintOrder, span,
                actor: true, fallback: true, occupantOf: e.attachment.item });
            }
          }
          return result;
        }),
    ])
  );
}
/**
 * The frontmost painted shape under the finger wins, and a prop only beats its neighbour on its
 * own paint. When that shape is something that stays put in Play, a nearby loose thing in front
 * of it may still take the touch through its 8 pt of forgiveness.
 *
 * HD-07: food seated in a pan is drawn behind the pan's rim. Where the frontmost shape is that
 * food's own stove and the food is the next thing painted under the finger, the food takes the
 * touch. Paint order is otherwise untouched: anything painted between them, or in front of the
 * stove, keeps its touch.
 */
export function pickEntity(proxies: readonly PickProxy[], point: RoomPoint, scale: number, movable?: Record<string, boolean>): string | undefined {
  "worklet";
  let exact: PickProxy | undefined;
  let near: PickProxy | undefined, nearDistance = Infinity;
  let nearActor: PickProxy | undefined, nearActorDistance = Infinity;
  const safeScale = Math.max(0.1, scale);
  for (const p of proxies) {
    const distance = shapeDistance(p.shape, point.x, point.y);
    if (distance === 0 && !p.fallback) {
      if (!exact || p.paintOrder > exact.paintOrder) exact = p;
      continue;
    }
    if (movable && movable[p.id] === false) continue;
    const reach = p.actor
      ? Math.min(ACTOR_GRAB_REACH_PT / safeScale, Math.max(18, p.span * 0.42))
      : Math.min(8 / safeScale, Math.max(0, 22 / safeScale - p.span / 2));
    if (distance > reach) continue;
    if (p.actor) {
      if (!nearActor || distance < nearActorDistance || (distance === nearActorDistance && p.paintOrder > nearActor.paintOrder)) {
        nearActor = p;
        nearActorDistance = distance;
      }
    }
    if (!near || distance < nearDistance || (distance === nearDistance && p.paintOrder > near.paintOrder)) {
      near = p;
      nearDistance = distance;
    }
  }
  let seated = false;
  if (exact) for (const p of proxies) if (p.pan === exact.id) { seated = true; break; }
  if (exact && seated) {
    let under: PickProxy | undefined;
    for (const p of proxies)
      if (p.id !== exact.id && (!under || p.paintOrder > under.paintOrder) && shapeDistance(p.shape, point.x, point.y) === 0) under = p;
    if (under && under.pan === exact.id && (!movable || movable[under.id] !== false)) return under.id;
  }
  // An exact foreground movable prop keeps a direct touch on its own painted shape.
  if (exact && (!movable || movable[exact.id] !== false)) return exact.id;
  if (exact) {
    const occupant = proxies.find(p => p.occupantOf === exact.id && shapeDistance(p.shape, point.x, point.y) === 0 && (!movable || movable[p.id] !== false));
    if (occupant) return occupant.id;
    // Slightly missing a free friend near fixed furniture still grabs the friend instead of panning,
    // while intentional touches well onto a furniture frame keep the furniture.
    if (nearActor && nearActorDistance <= 14 / safeScale && !proxies.some(p => p.id === nearActor!.id && p.occupantOf === exact!.id)) return nearActor.id;
  }
  // Near the character's body (not an exact hit on a held item), prioritize the character over a held item's reach halo.
  if (nearActor && near && near.heldBy === nearActor.id) return nearActor.id;
  const nearReachOk = !exact || !near?.actor || nearDistance <= 14 / safeScale;
  if (near && nearReachOk && (!exact || (near.paintOrder >= exact.paintOrder && !proxies.some(p => p.id === near!.id && p.occupantOf === exact!.id)))) return near.id;
  return exact?.id;
}
