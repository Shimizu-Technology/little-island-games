import React, { memo, useCallback, useEffect, useMemo, useState } from "react";
import { Platform, View } from "react-native";
import Animated, { runOnJS, useAnimatedReaction, useAnimatedStyle, useDerivedValue, withTiming } from "react-native-reanimated";
import { paintedBounds } from "../art/silhouettes";
import { locationIds as roomIds } from "../catalogMore";
import { roomOrigin, type Building } from "../camera";
import { renderAnchors, carryBinding, limbBottom } from "./rigGeometry";
import { settleProgress } from "./settle";
import { poseToken, poseVariants } from "./poseBank";
import { poseLaidOut } from "./poseAck";
import { authoredTargetAngle, settleLeanAngle, type SupportPlane } from "./poseHandoff";
import type { CharacterBase, Scene, SceneEntity } from "../scene/types";
import { groupIds, restingVisible } from "./group";
import { LandingPreview } from "./LandingPreview";
import { floorCueMask, floorCueHidden } from './floorCues';
import { SettleArt } from "./SettleArt";
import { EntityArt, artFrame, type CharacterRender } from "./EntityArt";
import { emptyDragSlot, zoneAt, type Interaction, type Pickup } from "./useInteraction";
import { capabilityOf } from "../world";
import { carriedPropPose, carryRigPivotY, pickupTransform, footprintShadow, landingSquash } from "./handFeel";
import { FRIEND_GIVE, materialGive, materialOf } from "./delight";

/** Bounded spring flourish; ends before the overlay hands back to resting art. */
export function pickupBounce(slot: ReturnType<typeof emptyDragSlot>, character: boolean, now: number, reduced: boolean) {
  'worklet';
  if (reduced || !character || !slot.ready) return 0;
  const t = Math.max(0, now - slot.liftedAt) / 1000;
  const spring = 1 - Math.exp(-15*t) * Math.cos(22*t);
  const settling = slot.phase === 'settling' && slot.settleAt > 0 || slot.phase === 'pending' && slot.pausedElapsed > 0;
  const elapsed = settling ? slot.phase === 'pending' ? slot.pausedElapsed : now - slot.settleAt : 0;
  const release = settling ? Math.max(0, 1 - elapsed / 140) : 1;
  return .04 * spring * release;
}
export type SocketBases = Record<string, readonly CharacterBase[]>;
/** Character bases each room's furniture offers; standing is always reachable. */
export function socketBasesOf(scene: Scene): SocketBases {
  return Object.fromEntries(Object.entries(scene.rooms).map(([room, index]) =>
    [room, [...new Set(index.targets.filter((t) => t.kind === "socket").map((t) => t.base))].sort()]));
}

function isLooseFood(entity?: SceneEntity): entity is SceneEntity {
  return !!entity?.body?.edible && entity.attachment.kind === "floor" && !entity.children.length;
}

function samePreparedFood(previous: Pickup, next: Pickup): boolean {
  if (previous.generation !== 0 || next.generation !== 0 || previous.id !== next.id) return false;
  const before = previous.scene.entities[previous.id];
  const after = next.scene.entities[next.id];
  return isLooseFood(before) && isLooseFood(after) && JSON.stringify(before) === JSON.stringify(after);
}

const OverlayGroup = memo(function OverlayGroup({
  pickup,
  interaction,
  building,
  reduced,
  renderCharacter,
  socketBases,
  supportPlanes,
  hidden = false,
}: {
  pickup: Pickup;
  interaction: Interaction;
  building: Building;
  reduced: boolean;
  renderCharacter?: CharacterRender;
  socketBases?: SocketBases;
  supportPlanes?: Record<string, { left: number; top: number; width: number; height: number; base: number }>;
  hidden?:boolean;
}) {
  const { scene, id } = pickup;
  const active = pickup.generation > 0;
  const unready = interaction.unready;
  useEffect(() => () => unready?.(id), [id, unready]);
  const original=scene.entities[id];
  // Idle landing/carry banks never play a resting friend's transient meal.
  // The live capture still uses its exact source and destination.
  const root=useMemo<SceneEntity>(()=>pickup.generation===0 && original.character
    ? {...original,action:original.children.length?'hold':null}:original,[original,pickup.generation]);
  const trackSocketOwner = active || !isLooseFood(root);
  const index = root.character ? pickup.slot : 0;
  const globalSlots = interaction.slots, globalClock = interaction.clock;
  const idle = useMemo(() => [emptyDragSlot(), emptyDragSlot()], []);
  // Publish only this actor's active channel. Hidden, pre-mounted characters do
  // not enqueue native prop updates for another child's drag.
  const channel = useDerivedValue(() => {
    if (root.character) return globalSlots.value[index].id === id
      ? globalSlots.value.map((s, i) => i === index ? { ...s } : idle[i]) : idle;
    const slot = globalSlots.value.find(s => s.id === id);
    return slot ? [{ ...slot }, idle[1]] : idle;
  });
  const channelClock = useDerivedValue(() => channel.value[index].id ? globalClock.value : 0);
  // HM-13: a friend keeps target poses mounted only for the rooms a drag can reach now.
  // Entering another room (edge pan or a room button) mounts its poses mid-carry.
  const [rooms, setRooms] = useState<readonly string[]>([root.room]);
  const reach = useCallback((room: string) => setRooms((current) => current.includes(room) ? current : [...current, room]), []);
  useAnimatedReaction(() => root.character ? channel.value[index].proposal?.room ?? "" : "", (room, previous) => {
    if (room && room !== previous) runOnJS(reach)(room);
  });
  const bases = useMemo(() => !root.character ? undefined : [...new Set<CharacterBase>(["stand", root.base,
    ...rooms.flatMap((room) => socketBases?.[room] ?? (["sit", "lie", "bathe"] as const))])], [root.character, root.base, rooms, socketBases]);
  const visualInteraction = { ...interaction, slots: channel, clock: channelClock } as Interaction;
  const { slots, camera, clock } = visualInteraction;
  const origin = roomOrigin(roomIds.indexOf(root.room), building);
  const fallbackPlanes = useMemo(() => {
    if (!root.character || supportPlanes) return supportPlanes ?? {};
    const planes: Record<string, { left: number; top: number; width: number; height: number; base: number }> = {};
    for (const entity of Object.values(scene.entities)) {
      if (!entity.item || !capabilityOf(entity.item.item).sockets?.length) continue;
      const frame = artFrame(entity), hull = paintedBounds(entity) ?? {
        left: entity.contact.x + frame.left, top: entity.contact.y + frame.top, width: frame.width, height: frame.height };
      const roomOffset = roomOrigin(roomIds.indexOf(entity.room), building);
      planes[entity.id] = { ...hull, left: hull.left + roomOffset.x, top: hull.top + roomOffset.y, base: hull.top + roomOffset.y + hull.height };
    }
    return planes;
  }, [scene, building, root.character, supportPlanes]);
  const ids = groupIds(scene, id);
  const destination =
    (pickup.destination &&
      pickup.destination.entities[pickup.committedId ?? pickup.identities?.[root.id] ?? root.id]) ??
    root;
  const entities = ids
    .map((key) => scene.entities[key])
    .filter((e) => restingVisible(e, scene, root.id))
    .sort((a, b) => a.depth - b.depth || a.id.localeCompare(b.id));
  const acknowledge = () => {
    const bounds = root.character ? renderAnchors(root, true).bounds : undefined;
    const binding = root.character ? carryBinding(root, pickup.grip ?? { x: 0, y: 0 }) : { x: 0, y: 0 };
    interaction.ready(interaction.slots.value.findIndex(s => s.id === id), id, bounds && { ...bounds, left: bounds.left + binding.x, top: bounds.top + binding.y }, pickup.generation);
  };
  // Only the shared value goes into the worklet; the interaction object holds the native recognizer.
  const dropZones = interaction.dropZones as Interaction["dropZones"] | undefined;
  const style = useAnimatedStyle(() => {
    const slot = slots.value[index];
    const motion = pickupTransform(slot, root, camera.value.a, clock.value, reduced);
    // Over a room button or the Friends button, the carried thing shrinks and rises above the
    // finger so the button can be seen taking it.
    const over = slot.phase === "dragging" && !slot.catalog && !!zoneAt(dropZones?.value ?? [], slot.absoluteX, slot.absoluteY);
    const k = over ? 0.62 : 1, rise = over ? -44 / Math.max(0.1, camera.value.a) : 0;
    const shrink = reduced ? k : withTiming(k, { duration: 120 }), up = reduced ? rise : withTiming(rise, { duration: 120 });
    return {
      opacity: slot.id === id && slot.ready && (slot.phase !== "pending" || slot.committed || slot.pausedElapsed > 0) ? 1 : 0,
      transformOrigin: [slot.gripX, slot.gripY, 0],
      transform: [
        { translateX: slot.x - origin.x - root.contact.x },
        {
          translateY:
            slot.y -
            origin.y -
            root.contact.y -
            motion.lift,
        },
        { translateY: up as unknown as number },
        { rotate: `${Math.max(-7, Math.min(7, motion.tilt))}deg` },
        { scaleX: motion.scaleX + pickupBounce(slot, root.character !== undefined, clock.value, reduced) },
        { scaleY: motion.scaleY + pickupBounce(slot, root.character !== undefined, clock.value, reduced) },
        { scale: shrink as unknown as number },
      ],
    };
  });
  // HD-02: squash about the contact (this view's origin), scaled by material and drop height.
  const give = root.character ? FRIEND_GIVE : materialGive[root.item ? materialOf(root.item.item) : "wood"];
  const squash = useAnimatedStyle(() => {
    const slot = slots.value[index];
    const s = slot.id === id ? landingSquash(slot, root, give, camera.value.a, clock.value, reduced) : { sx: 1, sy: 1 };
    return { transform: [{ scaleX: s.sx }, { scaleY: s.sy }] };
  });
  const footprint = footprintShadow(root);
  const floorMask=useMemo(()=>floorCueMask(scene),[scene]);
  const shadow = useAnimatedStyle(() => {
    const slot = slots.value[index];
    const p = slot.proposal,
      dest = p ? roomOrigin(roomIds.indexOf(p.room), building) : origin;
    let groundX = p ? dest.x + p.contact.x : slot.x,
      groundY = p ? dest.y + p.contact.y : slot.y;
    if (trackSocketOwner && p?.attachment.kind === "socket") {
      const owner = scene.entities[p.attachment.item];
      if (owner) {
        groundX = dest.x + owner.contact.x;
        groundY = dest.y + owner.contact.y;
      }
    }
    const lift = reduced
      ? 0
      : slot.phase === "settling" && slot.settleAt
        ? Math.max(0, 1 - (clock.value - slot.settleAt) / 140)
        : Math.max(0, Math.min(1, (clock.value - slot.liftedAt) / 90));
    const settling = slot.phase === "settling" && slot.settleAt > 0 || slot.phase === "pending" && slot.pausedElapsed > 0;
    const fade = settling ? 1 - settleProgress(slot.phase === "pending" ? slot.pausedElapsed : clock.value - slot.settleAt, reduced, slot.duration, slot.releaseProgressVel ?? 0) : 1;
    const aim={x:slot.x-dest.x+(root.visual?.x ?? root.bounds.left+root.bounds.width/2),y:slot.y-dest.y+(root.visual?.y ?? root.bounds.top+root.bounds.height/2)};
    const obscured=!root.character && p?.kind==='floor' && floorCueHidden(floorMask,root,p.room,p.contact,aim,camera.value.a,footprint);
    return {
      opacity: !obscured && p?.kind !== "mouth" && slot.id === id && slot.ready && (slot.phase !== "pending" || slot.committed || slot.pausedElapsed > 0) ? (0.18 - 0.06 * lift) * fade : 0,
      transform: [{ translateX: groundX - footprint.width / 2 }, { translateY: groundY - footprint.height / 2 }, { scale: 1 - 0.15 * lift }],
    };
  });
  return (
    <View testID={`meal-handoff-source-${id}`} pointerEvents="none" style={{position:"absolute",left:0,top:0,right:0,bottom:0,opacity:hidden?0:1}}>
      {active && <LandingPreview scene={scene} reduced={reduced} source={root} interaction={interaction}
        building={building} renderCharacter={renderCharacter} />}
      <Animated.View
        testID={`drag-shadow-${id}`}
        pointerEvents="none"
        style={[
          {
            position: "absolute",
            left: 0,
            top: 0,
            width: footprint.width,
            height: footprint.height,
            borderRadius: 30,
            backgroundColor: "#72503D",
          },
          shadow,
        ]}
      />
      <Animated.View
        testID={`drag-overlay-${index}`}
        nativeID={`drag-overlay-${id}`}
        collapsable={false}
        onLayout={acknowledge}
        pointerEvents="none"
        style={[
          {
            position: "absolute",
            left: origin.x + root.contact.x,
            top: origin.y + root.contact.y,
            width: 1,
            height: 1,
          },
          style,
        ]}
      >
        <View collapsable={false} onLayout={acknowledge}
          style={{ position: "absolute", opacity: 0, width: 1 + pickup.generation, height: 1 }} />
        <Animated.View pointerEvents="none" style={[{ position: "absolute", left: 0, top: 0, width: 1, height: 1, transformOrigin: [0, 0, 0] }, squash]}>
        {entities.map((entity) => {
          const frame = artFrame(entity, entity.id === root.id && !!root.character, entity.id === root.id);
          const dx = entity.contact.x - root.contact.x,
            dy = entity.contact.y - root.contact.y;
          if (root.character && entity.attachment.kind === "hand")
            return (
              <CarriedProp
                key={entity.id}
                entity={entity}
                root={root}
                destination={destination}
                pickup={pickup}
                interaction={visualInteraction}
                supportPlanes={fallbackPlanes}
                bases={bases}
                reduced={reduced}
              />
            );
          if (entity.id === root.id && root.character)
            return (
              <SettleArt
                key={entity.id}
                source={root}
                supportPlanes={fallbackPlanes}
                destination={destination}
                grip={pickup.grip}
                interaction={visualInteraction}
                index={index}
                reduced={reduced}
                renderCharacter={renderCharacter}
                bases={bases}
              />
            );
          return (
            <View
              key={entity.id}
              style={{
                position: "absolute",
                left: dx + frame.left,
                top: dy + frame.top,
                width: frame.width,
                height: frame.height,
              }}
            >
              <EntityArt
                entity={entity}
                carry={entity.id === root.id && !!root.character}
                standalone={entity.id === root.id}
                reduced={reduced}
                renderCharacter={renderCharacter}
              />
            </View>
          );
        })}
        {entities
          .filter(
            (entity) =>
              entity.item && capabilityOf(entity.item.item).sockets?.length
          )
          .map((entity) => (
            <Front key={`front-${entity.id}`} entity={entity} root={root} reduced={reduced} />
          ))}
        </Animated.View>
      </Animated.View>
    </View>
  );
}, (previous, next) => (previous.pickup === next.pickup || samePreparedFood(previous.pickup, next.pickup)) &&
  previous.hidden === next.hidden && previous.building === next.building && previous.socketBases === next.socketBases &&
  previous.supportPlanes === next.supportPlanes &&
  previous.reduced === next.reduced && previous.renderCharacter === next.renderCharacter &&
  previous.interaction.slots === next.interaction.slots && previous.interaction.camera === next.interaction.camera);

function CarriedProp({
  entity,
  root,
  destination,
  pickup,
  interaction,
  supportPlanes,
  bases,
  reduced,
}: {
  entity: SceneEntity;
  root: SceneEntity;
  destination: SceneEntity;
  pickup: Pickup;
  interaction: Interaction;
  supportPlanes?: Record<string, SupportPlane>;
  bases?: readonly CharacterBase[];
  reduced: boolean;
}) {
  const { slots, clock, poseLayouts } = interaction,
    index = pickup.slot;
  const frame = artFrame(entity),
    grip = pickup.grip ?? { x: 0, y: 0 },
    start = carryBinding(root, grip);
  const carryAnchors = renderAnchors(root, true, 0, 0);
  const carryFrame = renderAnchors(
    root.character?.slot === 1 ? { ...root, children: [] } : root,
    true,
    0,
    0
  ).bounds;
  const pivotY = carryRigPivotY(carryFrame.top);
  const variants = poseVariants({ ...root, action: destination.action });
  const mountedTokens = variants
    .filter((v) => !bases || bases.includes(v.base))
    .map((v) => poseToken(v.base, v.facing, v.action));
  const poses = Object.fromEntries(
    variants.map((v) => {
      const a = renderAnchors(v);
      return [
        poseToken(v.base, v.facing, v.action),
        {
          head: a.head,
          hand: a.hand,
          bottom: limbBottom(v),
          angle: authoredTargetAngle(v.character!.slot, v.base, v.facing),
          lean: settleLeanAngle(v.base, v.facing),
        },
      ];
    })
  );
  const actor = root.id;
  const style = useAnimatedStyle(() => {
    const s = slots.value[index];
    const base = s.proposal?.base ?? root.base;
    const facing = s.proposal?.facing ?? root.facing;
    const requested = poseToken(base, facing, destination.action);
    const pose = poses[requested] ?? poses[poseToken("stand", "front", destination.action)];
    const landed = mountedTokens.includes(requested) && poseLaidOut(poseLayouts?.value, actor, requested);
    const attachment = s.proposal?.attachment;
    const support =
      attachment?.kind === "socket"
        ? (supportPlanes?.[`${attachment.item}:${attachment.socket}`] ?? supportPlanes?.[attachment.item])
        : undefined;
    const sample = carriedPropPose(
      s,
      clock.value,
      reduced,
      carryAnchors.hand,
      carryAnchors.head,
      pivotY,
      start,
      pose,
      landed,
      support
    );
    return {
      transformOrigin: [-frame.left, -frame.top, 0],
      transform: [
        { translateX: sample.x },
        { translateY: sample.y },
        { rotate: `${sample.rotateDeg}deg` },
      ],
    };
  });
  return (
    <Animated.View
      testID={`carried-prop-${entity.id}`}
      style={[
        { position: "absolute", left: frame.left, top: frame.top, width: frame.width, height: frame.height },
        style,
      ]}
    >
      <EntityArt entity={entity} reduced={reduced} />
    </Animated.View>
  );
}

function Front({ entity, root, reduced }: { entity: SceneEntity; root: SceneEntity; reduced: boolean }) {
  const frame = artFrame(entity);
  return (
    <View
      style={{
        position: "absolute",
        left: entity.contact.x - root.contact.x + frame.left,
        top: entity.contact.y - root.contact.y + frame.top,
      }}
    >
      <EntityArt entity={entity} front reduced={reduced} />
    </View>
  );
}
/** This sibling follows BuildingTrim and every room clip. */
export function DragOverlay(props: {
  scene: Scene;
  activeRoom?: SceneEntity["room"];
  hiddenByMeal?:readonly string[];
  pickups: (Pickup | undefined)[];
  interaction: Interaction;
  building: Building;
  reduced: boolean;
  renderCharacter?: CharacterRender;
}) {
  const warm = useMemo(() => Object.values(props.scene.entities)
    .filter(e => e.item && e.body?.small && e.room === (props.activeRoom ?? "home") && e.attachment.kind !== "staging")
    .slice(0, 16).map(entity => ({ id: entity.id, slot: 0, scene: props.scene, generation: 0, epoch: 0 })),
    [props.scene, props.activeRoom]);
  // A stable identity unless a room's furniture offer changes.
  const basesKey = JSON.stringify(socketBasesOf(props.scene));
  const socketBases = useMemo(() => JSON.parse(basesKey) as SocketBases, [basesKey]);
  const supportPlanesKey = useMemo(() => {
    const planes: Record<string, { left: number; top: number; width: number; height: number; base: number }> = {};
    for (const entity of Object.values(props.scene.entities)) {
      if (!entity.item || !capabilityOf(entity.item.item).sockets?.length) continue;
      const frame = artFrame(entity), hull = paintedBounds(entity) ?? {
        left: entity.contact.x + frame.left, top: entity.contact.y + frame.top, width: frame.width, height: frame.height };
      const roomOffset = roomOrigin(roomIds.indexOf(entity.room), props.building);
      const base = hull.top + roomOffset.y + hull.height;
      const roomSockets = props.scene.rooms[entity.room]?.sockets.filter((t) => t.owner === entity.id && !t.pet) ?? [];
      let minL = Infinity, minT = Infinity, maxR = -Infinity, maxB = -Infinity;
      for (const target of roomSockets) {
        if (target.attachment.kind !== "socket") continue;
        const box = target.activation ?? target.core;
        const plane = {
          left: box.left + roomOffset.x,
          top: box.top + roomOffset.y,
          width: box.width,
          height: box.height,
          base,
        };
        planes[`${entity.id}:${target.attachment.socket}`] = plane;
        minL = Math.min(minL, plane.left);
        minT = Math.min(minT, plane.top);
        maxR = Math.max(maxR, plane.left + plane.width);
        maxB = Math.max(maxB, plane.top + plane.height);
      }
      planes[entity.id] = Number.isFinite(minL)
        ? { left: minL, top: minT, width: maxR - minL, height: maxB - minT, base }
        : { ...hull, left: hull.left + roomOffset.x, top: hull.top + roomOffset.y, base };
    }
    return JSON.stringify(planes);
  }, [props.scene, props.building]);
  const supportPlanes = useMemo(
    () => JSON.parse(supportPlanesKey) as Record<string, { left: number; top: number; width: number; height: number; base: number }>,
    [supportPlanesKey]
  );
  const items: Pickup[] = warm.map(p => props.pickups.find(active => active?.id === p.id) ?? p);
  for (const pickup of props.pickups) if (pickup && !pickup.scene.entities[pickup.id]?.character &&
    !items.some(p => p.id === pickup.id)) items.push(pickup);
  // Consumed food leaves the warm list before its meal is presented. Keep its
  // carry art in the same native position while the active pickup owns it.
  items.sort((a, b) => a.id.localeCompare(b.id));
  return (
    <View
      testID={Platform.OS === "web" ? "building-drag-overlay" : undefined}
      accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={{ position: "absolute", left: 0, top: 0, width: "100%", height: "100%" }}
    >
      {Object.values(props.scene.entities).filter((e) => e.character &&
        (e.room === (props.activeRoom ?? "home") || props.pickups.some((p) => p?.id === e.id))).map((entity) => {
        const pickup = props.pickups.find((p) => p?.id === entity.id) ??
          { id: entity.id, slot: 0, scene: props.scene, generation: 0, epoch: 0 };
        return <OverlayGroup key={entity.id} pickup={pickup} interaction={props.interaction} building={props.building} reduced={props.reduced} renderCharacter={props.renderCharacter} socketBases={socketBases} supportPlanes={supportPlanes} />;
      })}
      {items.map(pickup => <OverlayGroup key={pickup.id} hidden={props.hiddenByMeal?.includes(pickup.id)} pickup={pickup} interaction={props.interaction} building={props.building} reduced={props.reduced} renderCharacter={props.renderCharacter} />)}
      <SupportFronts scene={props.scene} interaction={props.interaction} building={props.building} reduced={props.reduced} />
    </View>
  );
}

/** The same pre-mounted furniture front replaces its room pass on the release
 * frame. It stays in house space, so the moving actor passes behind it naturally. */
function SupportFronts({ scene, interaction, building, reduced }: {
  scene: Scene; interaction: Interaction; building: Building; reduced: boolean;
}) {
  return <>{Object.values(scene.entities)
    .filter((entity) => entity.item && capabilityOf(entity.item.item).sockets?.length)
    .map((entity) => <SupportFront key={entity.id} entity={entity}
      interaction={interaction} building={building} reduced={reduced} />)}</>;
}
function SupportFront({ entity, interaction, building, reduced }: {
  entity: SceneEntity; interaction: Interaction; building: Building; reduced: boolean;
}) {
  const frame = artFrame(entity), origin = roomOrigin(roomIds.indexOf(entity.room), building);
  const { restingFlags } = interaction;
  const style = useAnimatedStyle(() => {
    const flags = restingFlags.value;
    const settling = flags?.fronts?.includes(entity.id) ?? false;
    return { opacity: settling ? 1 : 0 };
  });
  return <Animated.View testID={`support-front-${entity.id}`} pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
    style={[{ position: "absolute", left: origin.x + entity.contact.x + frame.left,
      top: origin.y + entity.contact.y + frame.top }, style]}>
    <EntityArt entity={entity} front incomingOccupied reduced={reduced} />
  </Animated.View>;
}
