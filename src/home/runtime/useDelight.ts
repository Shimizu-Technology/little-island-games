import { isEntitySwimming, isInWaterZone, waterSurfaceMinY } from "../waterZone";
import { isRestingSleeper } from "./expressions";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { RoomId } from "../catalogMore";
import { capabilityOf } from "../world";
import { anchorsFor } from "../scene/species";
import type { DropProposal } from "../scene/resolve";
import type { Scene, SceneEntity } from "../scene/types";
import type { StagePiece } from "../art/Stage";
import { attaches, tapExpression, burps, COOK_MS, cookingIds, greeters, landingSound, materialOf } from "./delight";
import { effectLength, type Effect, type EffectKind } from "./Effects";
import { pieceSound, type Poke } from "./SetPieces";
import { useHomeFeedback } from "./homeSound";
import type { CueKind, HomeMood } from "./delight";
import type { CaptureToken } from "./useInteraction";

function contactTokenKey(token: CaptureToken | undefined): string | undefined {
  if (!token) return undefined;
  if (token.landing !== undefined && token.epoch !== undefined) return `landing:${token.epoch}:${token.landing}`;
  if (token.generation !== undefined && token.epoch !== undefined) return `token:${token.epoch}:${token.generation}`;
  return undefined;
}

const MAX_TOKEN_CACHE = 32;
function rememberToken(set: Set<string>, key: string) {
  if (set.has(key)) set.delete(key);
  set.add(key);
  while (set.size > MAX_TOKEN_CACHE) {
    const oldest = set.values().next().value;
    if (oldest !== undefined) set.delete(oldest);
    else break;
  }
}

const tubs = new Set(["bathtub", "bubble-bath"]);
/** Where to put an effect on a friend: the mouth or the top of the head, in room units. */
function friendPoint(entity: SceneEntity, at: "mouth" | "head") {
  const a = anchorsFor(entity.character!.slot, entity.base, entity.facing, entity.action);
  const p = at === "mouth" ? a.mouth : a.head;
  return { x: entity.contact.x + p.x, y: entity.contact.y + p.y - (at === "head" ? 18 : 0) };
}
export const AFTER_EAT_MS = 760;
export const GREET_MOOD_MS = 900;

/**
 * H4: every delight on Island Home in one place. The screen calls it at its existing moments
 * (pickup, commit, eating, tap); it answers with sound, a light haptic, a short expression, a
 * resting cue on the UI thread, or a small effect. Cooking (HD-07) is the only one that
 * changes the world, through the reducer's `cook` step.
 */
export function useDelight({ soundOn, reduced, cue, clearCue = () => {}, getScene, cook, isHeld = () => false }: {
  soundOn: boolean;
  reduced: boolean;
  cue: (id: string, kind: CueKind, dir?: number) => void;
  /** Fix round 2: end `id`'s reaction now (a newer action takes over). */
  clearCue?: (id: string) => void;
  getScene: () => Scene;
  cook: (id: string, room: RoomId) => void;
  /** Fix round 1: whether a finger has captured this entity right now (not settling). */
  isHeld?: (id: string) => boolean;
}) {
  const feedback = useHomeFeedback(soundOn);
  // The screen passes fresh closures each render; reading them through a ref keeps every
  // callback below stable, so memoized screen callbacks and effects don't churn.
  const outside = useRef({ cue, clearCue, getScene, cook, isHeld });
  useLayoutEffect(() => { outside.current = { cue, clearCue, getScene, cook, isHeld }; });
  const cueOn = useCallback((id: string, kind: CueKind, dir?: number) => outside.current.cue(id, kind, dir), []);
  const sceneNow = useCallback(() => outside.current.getScene(), []);
  const cookNow = useCallback((id: string, room: RoomId) => outside.current.cook(id, room), []);
  const heldNow = useCallback((id: string) => outside.current.isHeld(id), []);
  const [moods, setMoods] = useState<Record<string, HomeMood>>({});
  const [effects, setEffects] = useState<Effect[]>([]);
  const [poke, setPoke] = useState<Poke>();
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const later = useCallback((ms: number, run: () => void) => {
    const timer = setTimeout(() => { timers.current.delete(timer); run(); }, ms);
    timers.current.add(timer);
  }, []);
  useEffect(() => () => { for (const timer of timers.current) clearTimeout(timer); }, []);
  const serial = useRef(0);
  const effect = useCallback((kind: EffectKind, room: RoomId, x: number, y: number, waterline?: boolean) => {
    const key = `${kind}-${++serial.current}`;
    setEffects((current) => [...current.slice(-11), { key, kind, room, x, y, ...(waterline ? { waterline: true } : {}) }]);
    later(effectLength[kind] + 80, () => setEffects((current) => current.filter((e) => e.key !== key)));
  }, [later]);
  const moodTokens = useRef<Record<string, number>>({});
  const mood = useCallback((id: string, face: HomeMood, ms: number) => {
    const token = ++serial.current;
    moodTokens.current[id] = token;
    setMoods((current) => ({ ...current, [id]: face }));
    later(ms, () => {
      if (moodTokens.current[id] !== token) return;
      setMoods((current) => { const next = { ...current }; delete next[id]; return next; });
    });
  }, [later]);
  const taps = useRef<Record<string, number>>({});
  const meals = useRef<Record<string, number>>({});
  // Fix round 1: one action token per friend. Every delayed flourish checks it when it fires,
  // so a newer meal, a pickup or a tap always wins over an older meal's crumbs, smile or burp.
  // Fix round 2: a newer action also ends whatever mood and reaction are showing right now.
  const actions = useRef<Record<string, number>>({});
  const newAction = useCallback((id: string) => {
    const token = ++serial.current;
    actions.current[id] = token;
    if (moodTokens.current[id] !== undefined) {
      moodTokens.current[id] = token;
      setMoods((current) => { if (!(id in current)) return current; const next = { ...current }; delete next[id]; return next; });
    }
    outside.current.clearCue(id);
    return token;
  }, []);
  const current = useCallback((id: string, token: number) => actions.current[id] === token, []);

  const consumedPickups = useRef(new Set<string>());
  const consumedContacts = useRef(new Set<string>());
  const recentNudge = useRef<{ id: string; at: number }>({ id: "", at: -Infinity });

  const pickedUp = useCallback((subject?: SceneEntity, token?: CaptureToken) => {
    if (token) {
      const key = `${token.epoch}:${token.generation}:${subject?.id ?? ""}`;
      if (consumedPickups.current.has(key)) return;
      rememberToken(consumedPickups.current, key);
    }
    if (subject?.character) newAction(subject.id);
    feedback.haptic("pickup");
    feedback.play(subject?.character ? "lift" : "pick");
  }, [feedback, newAction]);

  /** Presentation-synced quiet magnet-enter tick with built-in cooldown so hover never chatters. */
  const magnetEntered = useCallback(() => {
    feedback.hoverTick();
  }, [feedback]);

  /** Gentle tactile feedback when Play-mode fixed furniture wiggles on a short nudge. */
  const nudged = useCallback((entity?: SceneEntity) => {
    if (!entity?.item) return;
    const now = Date.now();
    if (recentNudge.current.id === entity.id && now - recentNudge.current.at < 260) return;
    recentNudge.current = { id: entity.id, at: now };
    feedback.play(materialOf(entity.item.item));
  }, [feedback]);

  /** Presentation-synced visual settle contact cue (fires on contact frame, before JS commit). */
  const settleContact = useCallback((proposal: DropProposal, subject?: SceneEntity, token?: CaptureToken) => {
    if (proposal.kind === "mouth" || proposal.kind === "staging" || proposal.kind === "transfer") return;
    const key = contactTokenKey(token) ?? `proposal:${proposal.id}:${proposal.kind}:${proposal.target ?? ""}`;
    if (consumedContacts.current.has(key)) return;
    rememberToken(consumedContacts.current, key);
    const made = subject ?? (proposal.item ? ({ item: proposal.item } as SceneEntity) : undefined);
    if (proposal.discard) {
      feedback.play("plop");
      feedback.haptic("attach");
      return;
    }
    if (proposal.kind === "socket" && proposal.base === "lie") {
      // Soft cloth bed-tuck rustle right on visual mattress contact, followed by a gentle cozy breath settle.
      feedback.play("rustle");
      feedback.haptic("attach");
      later(220, () => { feedback.play("cloth"); });
      return;
    }
    const sound = landingSound(made, proposal, sceneNow());
    if (sound) feedback.play(sound);
    if (attaches(proposal) || proposal.kind === "floor") feedback.haptic("attach");
  }, [feedback, later, sceneNow]);

  const landed = useCallback((proposal: DropProposal, subject: SceneEntity | undefined, before: Scene, after: Scene, landedId?: string, token?: CaptureToken) => {
    // A catalog piece has no scene entity yet; its instance says what it is made of.
    const made = subject ?? (proposal.item ? ({ item: proposal.item } as SceneEntity) : undefined);
    const tokenKey = contactTokenKey(token);
    const proposalKey = `proposal:${proposal.id}:${proposal.kind}:${proposal.target ?? ""}`;
    let alreadyPlayed = false;
    if (tokenKey && consumedContacts.current.has(tokenKey)) {
      consumedContacts.current.delete(tokenKey);
      alreadyPlayed = true;
    } else if (!tokenKey && consumedContacts.current.has(proposalKey)) {
      consumedContacts.current.delete(proposalKey);
      alreadyPlayed = true;
    }
    if (proposal.discard) {
      if (!alreadyPlayed) { feedback.play('plop'); feedback.haptic('attach'); }
      effect('sparkle', proposal.room, proposal.contact.x, proposal.contact.y - 28);
    }
    if (!alreadyPlayed) {
      if (proposal.kind === "socket" && proposal.base === "lie") {
        feedback.play("rustle");
        feedback.haptic("attach");
        later(220, () => { feedback.play("cloth"); });
      } else {
        const sound = proposal.discard ? undefined : landingSound(made, proposal, before);
        if (sound) feedback.play(sound);
        if (attaches(proposal) || proposal.kind === "floor") feedback.haptic("attach");
      }
    }
    if (proposal.kind === "socket" && proposal.base === "bathe") {
      effect("bubbles", proposal.room, proposal.contact.x, proposal.contact.y - 10);
      effect("splash", proposal.room, proposal.contact.x, proposal.contact.y);
    }
    if (made?.item?.item === "snorkel-set" && (proposal.kind === "hand" || isInWaterZone(proposal.room, proposal.contact))) {
      effect("bubbles", proposal.room, proposal.contact.x, proposal.contact.y - 24);
      effect("sparkle", proposal.room, proposal.contact.x, proposal.contact.y - 18);
    }
    if (proposal.attachment.kind === "surface") {
      const parent = before.entities[proposal.attachment.parent]?.item;
      if (parent?.item === "sink-counter" && parent.powered) effect("splash", proposal.room, proposal.contact.x, proposal.contact.y);
    }
    const afterEntity = landedId ? after.entities[landedId] : undefined;
    if (subject?.item?.empty && afterEntity?.item && !afterEntity.item.empty) {
      feedback.play("splash");
      effect("splash", proposal.room, proposal.contact.x, proposal.contact.y - 12);
      effect("sparkle", proposal.room, proposal.contact.x, proposal.contact.y - 24);
    }
    // HD-06: friends close by turn to greet a friend set down beside them, and both smile.
    const landed = landedId ? after.entities[landedId] : undefined;
    const friend = landed?.item?.item === "swim-ring" && landed.attachment.kind === "hand" ? after.entities[landed.attachment.character] : landed;
    if (friend?.character?.socket?.socketId.replace(/^pet-/, "") === "chef") { cueOn(friend.id, "stir"); mood(friend.id, "happy", GREET_MOOD_MS); }
    if (friend?.character && proposal.kind !== "staging" && isEntitySwimming(friend, after)) {
      const minSurface = waterSurfaceMinY(proposal.room);
      const surfaceY = Math.max(friend.contact.y, minSurface);
      const prior = before.entities[friend.id];
      if (prior && prior.room === proposal.room && isEntitySwimming(prior, before) &&
        Math.hypot(friend.contact.x - prior.contact.x, friend.contact.y - prior.contact.y) >= 24) {
        // Clamp wake Y to at least the arriving waterline so downward/diagonal swims never drop wake droplets into the arriving face.
        effect(
          "splash",
          proposal.room,
          (prior.contact.x + friend.contact.x) / 2,
          Math.max((prior.contact.y + friend.contact.y) / 2, surfaceY),
          true
        );
      }
      // Emit waterline-constrained particles so complete trajectories stay strictly below mouths & eyes for all 6 slots.
      effect("splash", proposal.room, friend.contact.x, surfaceY, true);
      effect("bubbles", proposal.room, friend.contact.x, surfaceY, true);
      effect("sparkle", proposal.room, friend.contact.x, surfaceY, true);
      feedback.play("splash");
      cueOn(friend.id, "hop");
      mood(friend.id, "happy", GREET_MOOD_MS);
    }
    if (friend?.character && proposal.kind !== "staging" && !isRestingSleeper(friend)) {
      const near = greeters(after, friend).filter(g => !isRestingSleeper(after.entities[g.id]));
      for (const g of near) { cueOn(g.id, "greet", g.dir); mood(g.id, "happy", GREET_MOOD_MS); }
      if (near.length) mood(friend.id, "happy", GREET_MOOD_MS);
    }
  }, [cueOn, effect, feedback, later, mood]);

  /** HD-05: a bite or a sip, crumbs, then a happy wiggle; now and then a small burp. */
  const ate = useCallback((owner: SceneEntity, consume: "eat" | "drink") => {
    feedback.play(consume === "eat" ? "munch" : "bubbles");
    const id = owner.id, token = newAction(id);
    // Positions are read when each part is shown, from the friend as they are then.
    const now = () => { const latest = sceneNow().entities[id]; return current(id, token) && latest?.character ? latest : undefined; };
    if (consume === "eat") later(180, () => { const f = now(); if (f) { const m = friendPoint(f, "mouth"); effect("crumbs", f.room, m.x, m.y); } });
    const meal = (meals.current[id] ?? 0) + 1;
    meals.current[id] = meal;
    later(AFTER_EAT_MS, () => {
      const f = now();
      if (!f) return;
      if (consume === "eat" && burps(meal)) {
        mood(id, "surprised", 260);
        cueOn(id, "burp");
        later(200, () => {
          const currentFriend = now();
          if (!currentFriend) return;
          const point = friendPoint(currentFriend, "mouth");
          effect("burp", currentFriend.room, point.x, point.y);
          feedback.play("burp");
          mood(id, "happy", 700);
        });
      } else {
        const head = friendPoint(f, "head");
        effect("sparkle", f.room, head.x, head.y);
        mood(id, "happy", 800);
        cueOn(id, "happy");
      }
    });
  }, [cueOn, current, effect, feedback, sceneNow, later, mood, newAction]);

  /** A touch on something in the room. Toggles have already been dispatched by the screen. */
  const tapped = useCallback((entity: SceneEntity, sleeping: Record<string, boolean>) => {
    // A bed, seat or tub with a friend in it: the touch is for the friend, who is mostly under
    // the blanket. The furniture never tilts out from under them.
    const occupant = entity.item ? entity.children.map((id) => sceneNow().entities[id]).find((e) => e?.character) : undefined;
    if (occupant) entity = occupant;
    if (entity.character) {
      if (isEntitySwimming(entity, sceneNow())) {
        newAction(entity.id);
        const surfaceY = Math.max(entity.contact.y, waterSurfaceMinY(entity.room));
        effect("splash", entity.room, entity.contact.x, surfaceY, true);
        effect("bubbles", entity.room, entity.contact.x, surfaceY, true);
        effect("sparkle", entity.room, entity.contact.x, surfaceY, true);
        feedback.play("splash");
        cueOn(entity.id, "hop");
        mood(entity.id, "cheer", GREET_MOOD_MS);
        return;
      }
      if (sleeping[entity.id] || isRestingSleeper(entity)) {
        // HD-09: a sleeping friend stirs and settles back to sleep.
        cueOn(entity.id, "stir");
        const head = friendPoint(entity, "head");
        effect("zzz", entity.room, head.x, head.y);
        feedback.play("rustle");
      } else {
        // Rule 42: a short greeting. It never changes where the friend is. It is the newest action.
        newAction(entity.id);
        const count = taps.current[entity.id] ?? 0;
        taps.current[entity.id] = count + 1;
        const expression = tapExpression(count);
        const face = expression;
        cueOn(entity.id, expression === 'proud' || expression === 'yum' ? 'happy' : 'hop');
        mood(entity.id, face, 900);
        const head = friendPoint(entity, 'head');
        effect('bubbles', entity.room, head.x, head.y + 12);
        feedback.play(expression === 'sleepy' ? 'rustle' : 'lift');
      }
      return;
    }
    const item = entity.item!;
    const toggle = capabilityOf(item.item).toggle;
    if (toggle) {
      // Read after the toggle: `item` is the state the child just changed from.
      const on = !(item.powered ?? item.state === "active");
      if (item.item === "stove") feedback.play("knob");
      else if (item.item === "sandcastle") {
        feedback.play("shell");
        effect("sparkle", entity.room, entity.contact.x, entity.contact.y - 54);
        cueOn(entity.id, "hop");
      } else if (item.item === "treasure-chest") {
        feedback.play(on ? "shell" : "wood");
        if (on) effect("sparkle", entity.room, entity.contact.x, entity.contact.y - 52);
        cueOn(entity.id, on ? "hop" : "tap");
      } else if (toggle === "water") {
        feedback.play(on ? "splash" : "pick");
        if (on) effect("splash", entity.room, entity.contact.x + 8, entity.contact.y - 108);
      } else feedback.play(toggle === "open" ? "wood" : "pick");
      return;
    }
    if (item.item === "sea-turtle") {
      effect("bubbles", entity.room, entity.contact.x, entity.contact.y - 34);
      effect("sparkle", entity.room, entity.contact.x, entity.contact.y - 44);
      cueOn(entity.id, "happy");
      feedback.play("bubbles");
      return;
    }
    if (item.item === "snorkel-set") {
      effect("bubbles", entity.room, entity.contact.x, entity.contact.y - 24);
      cueOn(entity.id, "tap");
      feedback.play("bubbles");
      return;
    }
    if (tubs.has(item.item)) {
      effect("bubbles", entity.room, entity.contact.x, entity.contact.y - 96);
      feedback.play("bubbles");
      return;
    }
    // HC-01: nothing that looks touchable stays silent. A small wiggle and its own sound; a
    // table or shelf holding things answers with the sound alone, so nothing slides off it.
    if (!entity.children.length) cueOn(entity.id, "tap");
    feedback.play(materialOf(item.item));
  }, [cueOn, effect, feedback, mood, newAction, sceneNow]);

  const touchedPiece = useCallback((room: RoomId, piece: StagePiece) => {
    setPoke((current) => ({ id: piece.id, serial: (current?.serial ?? 0) + 1 }));
    feedback.play(pieceSound[piece.kind]);
    if (piece.kind === "sink") later(120, () => effect("splash", room, piece.pivot.x, piece.pivot.y + 32));
  }, [effect, feedback, later]);

  /** HD-07 (rule 49): raw food in the pan of a lit stove cooks after COOK_MS. Taking it off,
   * or turning the stove off first, stops it; nothing cooks twice. */
  const cooking = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const watchCooking = useCallback((scene: Scene) => {
    // Fix round 1: food a child has picked up is off the heat, even before it's set down.
    const ids = cookingIds(scene).filter((id) => !heldNow(id));
    for (const id of Object.keys(cooking.current)) {
      if (ids.includes(id)) continue;
      clearTimeout(cooking.current[id]);
      delete cooking.current[id];
      if (!Object.keys(cooking.current).length) feedback.stop("sizzle");
    }
    for (const id of ids) {
      if (cooking.current[id]) continue;
      const food = scene.entities[id];
      effect("steam", food.room, food.contact.x, food.contact.y - 20);
      feedback.play("sizzle");
      cooking.current[id] = setTimeout(() => {
        delete cooking.current[id];
        const latest = sceneNow().entities[id];
        // Picked up during the wait: no cooking. The next watch (on release) starts it again.
        if (!latest?.item || heldNow(id) || !cookingIds(sceneNow()).includes(id)) { feedback.stop("sizzle"); return; }
        cookNow(latest.item.id, latest.room);
        effect("steam", latest.room, latest.contact.x, latest.contact.y - 24);
        cueOn(id, "hop");
      }, COOK_MS);
    }
  }, [cookNow, cueOn, effect, feedback, heldNow, sceneNow]);
  useEffect(() => () => { for (const timer of Object.values(cooking.current)) clearTimeout(timer); }, []);

  const refilled = useCallback((entity: SceneEntity) => {
    feedback.play("splash");
    feedback.haptic("attach");
    effect("splash", entity.room, entity.contact.x, entity.contact.y - 12);
    effect("sparkle", entity.room, entity.contact.x, entity.contact.y - 24);
    cueOn(entity.id, "hop");
  }, [cueOn, effect, feedback]);

  const restocked = useCallback((entity: SceneEntity) => {
    feedback.play("shell");
    feedback.haptic("attach");
    effect("sparkle", entity.room, entity.contact.x, entity.contact.y - 160);
  }, [effect, feedback]);

  const palmShaken = useCallback((room: RoomId, x: number, y: number, dropped: boolean) => {
    feedback.play("rustle");
    if (dropped) feedback.play("plop");
    feedback.haptic("attach");
    effect("sparkle", room, x, y);
  }, [effect, feedback]);

  return { moods, effects, poke, cancelAction: newAction, pickedUp, magnetEntered, settleContact, nudged, landed, ate, tapped, refilled, restocked, palmShaken, touchedPiece, watchCooking, reduced };
}
