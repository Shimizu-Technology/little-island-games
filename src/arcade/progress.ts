import type { ReefState } from "./games/reef-builder/engine";
// The saved-round check is the frozen 2D one, so no change to the 2D level table can refuse a family save.
import { validReef } from "./games/reef-builder/legacy/v2";
import { type PracticeResult, type PracticeSettings, validPracticeSettings } from "../practice/types";
import { arcadeIds, allLevelIds, keptArcadeId, MAX_KEPT_ARCADE, playableArcade, playableArcadeIds, type ArcadeFacts, type ArcadeId, type LevelId, type Stars, type WorldId, validLevelId, worldIds, worldStars, starCount } from "./types";
import { arcadeDare } from "./dares";
import { validFacts } from "./terminal";
export const stickerIds = ["reef-fish", "singing-shell", "little-crab", "sea-turtle", "moon-canoe", "sun-coral", "rainbow-fish", "star-shell", "coconut", "flying-fox", "lagoon-ray", "island-flower", "tiny-rail", "hermit-home", "sea-star", "jelly-light"] as const;
export type StickerId = typeof stickerIds[number];
export const outfitIds = ["island", "sunhat", "explorer", "starlight"] as const;
export type OutfitId = typeof outfitIds[number];
export const outfitNames: Record<OutfitId, string> = { island: "Island friend", sunhat: "Sun hat", explorer: "Ocean explorer", starlight: "Starlight" };
export const outfitStars: Record<OutfitId, number> = { island: 0, sunhat: 12, explorer: 30, starlight: 60 };
/** `openWorlds` is historical derived metadata kept valid for old saves. Play never reads it (the family decision D1: every world, level and Endless is open). */
export type GameProgress = { stars: Partial<Record<LevelId, Stars>>; openWorlds: WorldId[]; best: number; outfit: OutfitId; unlockedOutfits: OutfitId[]; coached: boolean };
export type ChestOffer = { game: ArcadeId; level: LevelId; round: string; sticker: StickerId };
/** `dare` is the launch descriptor's chosen dare, kept so a resumed reef finishes the same attempt. */
export type ReefSession = { version: 1; game: "reef-builder"; round: string; state: ReefState; dare?: number };
/** Whether a saved reef round has used Helper: its saved switch, or the latched `helped` flag. */
export const reefSessionHelped = (session: ReefSession) => session.state.helper || !!session.state.helped;
/** The round's monotonic help record goes into the saved state, so a resume can never make it independent. */
export const withReefHelp = (state: ReefState, used: boolean): ReefState => used && !state.helped ? { ...state, helped: true } : state;
export function validReefSession(v: unknown): v is ReefSession {
  if (obj(v) && Object.hasOwn(v, "dare")) { const { dare, ...rest } = v; const d = typeof dare === "number" ? arcadeDare(dare) : undefined; return !!d && d.game === "reef-builder" && validReefSession(rest) && rest.state.level !== "endless" && rest.state.level.id === d.level; }
  return exact(v, ["version", "game", "round", "state"]) && v.version === 1 && v.game === "reef-builder" && roundId(v.round) && validReef(v.state) && v.state.status === "playing";
}
export type ArcadeLearner = { session?: ReefSession; helper: boolean; helperDefaultV2?: true; games: Partial<Record<ArcadeId, GameProgress>>; stickers: StickerId[]; rounds: string[]; chest: ChestOffer | null };
/** `unlockAll` is the retired grown-up unlock. Old values are preserved byte for byte; nothing sets or reads it. */
export type ArcadeSave = { version: 1; music: boolean; breakMinutes: 0 | 15 | 20 | 30 | 45; unlockAll: boolean; people: Record<string, ArcadeLearner>; recent: ArcadeId | null; scores: { game: ArcadeId; name: string; score: number }[] };
export type ArcadeAction =
  | { type: "save-round"; session: ReefSession }
  /** Starting a new Reef round drops the saved one: it deletes only the optional `session` key, which every build accepts. */
  | { type: "drop-round" }
  | { type: "visit"; game: ArcadeId }
  | { type: "helper"; value: boolean }
  | { type: "coached"; game: ArcadeId }
  | { type: "outfit"; game: ArcadeId; outfit: OutfitId }
  /** `dare` comes from the launch descriptor; `facts` and `helped` from the accepted terminal result. */
  | { type: "finish"; game: ArcadeId; level: LevelId | "endless"; stars: 0 | Stars; score: number; round: string; name: string; dare?: number; facts?: ArcadeFacts; helped?: boolean }
  | { type: "skip-chest"; round: string }
  | { type: "claim-chest"; round: string; result: PracticeResult; config: PracticeSettings }
  | { type: "preferences"; music?: boolean; breakMinutes?: ArcadeSave["breakMinutes"] };
export const emptyGameProgress = (): GameProgress => ({ stars: {}, openWorlds: ["w1", "learn"], best: 0, outfit: "island", unlockedOutfits: ["island"], coached: false });
export const emptyArcadeLearner = (): ArcadeLearner => ({ helper: false, helperDefaultV2: true, games: {}, stickers: [], rounds: [], chest: null });
/** The name a free-play score is saved under: control characters and extra spaces removed, 24 letters at most. */
export const boardName = (name: string) => [...name.replace(/[\u0000-\u001f]/g, " ").trim().replace(/\s+/g, " ")].slice(0, 24).join("") || "Family";
export const emptyArcade = (): ArcadeSave => ({ version: 1, music: false, breakMinutes: 0, unlockAll: false, people: {}, recent: null, scores: [] });
export const arcadeLearner = (arcade: ArcadeSave | undefined, owner = "family") => arcade && Object.hasOwn(arcade.people, owner) ? arcade.people[owner] : emptyArcadeLearner();
export const gameProgress = (person: ArcadeLearner, game: ArcadeId) => person.games[game] ?? emptyGameProgress();
export const openedWorlds = (stars: Partial<Record<LevelId, Stars>>) => worldIds.filter(id => starCount(stars) >= worldStars[id]);
export const openedOutfits = (stars: Partial<Record<LevelId, Stars>>) => outfitIds.filter(id => starCount(stars) >= outfitStars[id]);
/** D1: stars are achievements, never keys. Every valid level and Endless opens with zero stars. */
export const endlessOpen = (_p: GameProgress) => true;
export const levelOpen = (_p: GameProgress, id: LevelId) => validLevelId(id);
export function offeredSticker(person: ArcadeLearner, game: ArcadeId, level: LevelId): StickerId {
  const start = (arcadeIds.indexOf(game) * 7 + allLevelIds.indexOf(level)) % stickerIds.length;
  return Array.from({ length: stickerIds.length }, (_, i) => stickerIds[(start + i) % stickerIds.length]).find(id => !person.stickers.includes(id)) ?? stickerIds[start];
}
const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const exact = (v: unknown, keys: string[]): v is Record<string, unknown> => obj(v) && Object.keys(v).sort().join() === [...keys].sort().join();
const int = (v: unknown, max = 99999999): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= max;
/** Actions name only playable games. */
const gameId = (v: unknown): v is ArcadeId => playableArcade(v);
/** A save may name a playable game or a kept one; both get the same shape checks. */
const savedGameId = (v: unknown): v is ArcadeId => playableArcade(v) || keptArcadeId(v);
/** Room for five Free Play names in every known game and in 15 kept ones, the same with any game switched off. */
export const MAX_ARCADE_SCORES = (arcadeIds.length + MAX_KEPT_ARCADE) * 5;
const uniqueList = <T extends string>(v: unknown, ids: readonly T[]): v is T[] => Array.isArray(v) && v.length <= ids.length && new Set(v).size === v.length && v.every(id => ids.includes(id));
const roundId = (v: unknown): v is string => typeof v === "string" && /^[a-zA-Z0-9-]{1,80}$/.test(v);
function validGame(v: unknown, legacy = false): v is GameProgress {
  if (!exact(v, ["stars", "openWorlds", "best", "outfit", "unlockedOutfits", "coached"]) || !obj(v.stars) || !int(v.best) || typeof v.coached !== "boolean" || !Object.entries(v.stars).every(([id, stars]) => validLevelId(id) && int(stars, 3) && stars >= 1)) return false;
  const stars = v.stars as GameProgress["stars"];
  return uniqueList(v.openWorlds, worldIds) && (v.openWorlds.join() === openedWorlds(stars).join() || legacy && Object.keys(stars).every(id => !/^w[456]-/.test(id)) && v.openWorlds.join() === openedWorlds(stars).filter(id => !["w4", "w5", "w6"].includes(id)).join()) && uniqueList(v.unlockedOutfits, outfitIds) && v.unlockedOutfits.join() === openedOutfits(stars).join() && v.unlockedOutfits.includes(v.outfit as OutfitId);
}
export function validArcade(v: unknown): v is ArcadeSave {
  if (!exact(v, ["version", "music", "breakMinutes", "unlockAll", "people", "recent", "scores"]) || v.version !== 1 || typeof v.music !== "boolean" || typeof v.unlockAll !== "boolean" || ![0, 15, 20, 30, 45].includes(v.breakMinutes as number) || !(v.recent === null || savedGameId(v.recent)) || !obj(v.people) || Object.keys(v.people).length > 5 || !Array.isArray(v.scores) || v.scores.length > MAX_ARCADE_SCORES) return false;
  if (!v.scores.every(s => exact(s, ["game", "name", "score"]) && savedGameId(s.game) && typeof s.name === "string" && !!s.name.trim() && s.name === s.name.trim() && [...s.name].length <= 24 && !/[\u0000-\u001f]/.test(s.name) && int(s.score))) return false;
  if (new Set(v.scores.map(s => `${s.game}:${s.name}`)).size !== v.scores.length) return false;
  return Object.entries(v.people).every(([id, p]) => {
    if (!/^[a-z0-9-]{1,40}$/.test(id) || !obj(p) || !exact(p, ["helper", "games", "stickers", "rounds", "chest", ...(Object.hasOwn(p, "helperDefaultV2") ? ["helperDefaultV2"] : []), ...(Object.hasOwn(p, "session") ? ["session"] : [])]) || (Object.hasOwn(p, "helperDefaultV2") && p.helperDefaultV2 !== true) || (Object.hasOwn(p, "session") && !validReefSession(p.session)) || typeof p.helper !== "boolean" || !obj(p.games) || !Object.entries(p.games).every(([g, progress]) => savedGameId(g) && validGame(progress, gameId(g) && p.helperDefaultV2 === undefined)) || !uniqueList(p.stickers, stickerIds) || !Array.isArray(p.rounds) || p.rounds.length > 40 || new Set(p.rounds).size !== p.rounds.length || !p.rounds.every(roundId)) return false;
    if (p.session && p.rounds.includes((p.session as ReefSession).round)) return false;
    if (p.chest === null) return true;
    const c = p.chest;
    return exact(c, ["game", "level", "round", "sticker"]) && savedGameId(c.game) && Object.hasOwn(p.games, c.game) && validLevelId(c.level) && roundId(c.round) && p.rounds.includes(c.round) && stickerIds.includes(c.sticker as StickerId) && validGame(p.games[c.game], gameId(c.game) && p.helperDefaultV2 === undefined) && !!(p.games[c.game] as GameProgress).stars[c.level];
  });
}
/** Checked again at the Store boundary; stale epoch/learner callbacks never reach this reducer. */
export function arcadeTransition(before: ArcadeSave | undefined, owner: string, action: ArcadeAction): ArcadeSave {
  const a = before ? migrateArcade(before) : emptyArcade(), person = arcadeLearner(a, owner);
  if (!/^[a-z0-9-]{1,40}$/.test(owner)) return a;
  let next = a, p = person;
  if (action.type === "preferences") next = { ...a, music: action.music ?? a.music, breakMinutes: action.breakMinutes ?? a.breakMinutes };
  else if (action.type === "visit") { if (!gameId(action.game) || a.recent === action.game) return a; next = { ...a, recent: action.game }; }
  else if (action.type === "save-round") {
    if (!validReefSession(action.session) || person.rounds.includes(action.session.round) || person.session === action.session) return a;
    p = { ...person, session: action.session };
  }
  else if (action.type === "drop-round") {
    // No session to drop is a no-op, so it is refused.
    if (!Object.hasOwn(person, "session")) return a;
    const { session: _session, ...rest } = person;
    p = rest;
  }
  else if (action.type === "helper") p = { ...person, helper: action.value };
  else if (action.type === "skip-chest" || action.type === "claim-chest") {
    // Only a playable game's chest can be skipped or claimed: a kept game's waiting chest stays exactly as saved.
    if (!person.chest || !gameId(person.chest.game) || person.chest.round !== action.round) return a;
    if (action.type === "claim-chest" && (!validPracticeSettings(action.config) || !/^(num|read)\.[a-z0-9-]{1,40}$/.test(action.result.skill) || typeof action.result.helped !== "boolean")) return a;
    p = { ...person, chest: null, stickers: action.type === "claim-chest" ? [...new Set([...person.stickers, person.chest.sticker])] : person.stickers };
  } else {
    if (!gameId(action.game)) return a;
    const progress = gameProgress(person, action.game);
    let g = progress;
    if (action.type === "coached") g = { ...progress, coached: true };
    if (action.type === "outfit" && progress.unlockedOutfits.includes(action.outfit)) g = { ...progress, outfit: action.outfit };
    if (action.type === "finish") {
      const dare = action.dare === undefined ? null : arcadeDare(action.dare);
      if ((action.facts !== undefined && !validFacts(action.facts)) || (action.helped !== undefined && typeof action.helped !== "boolean") || (action.dare !== undefined && (!dare || dare.game !== action.game || dare.level !== action.level))) return a;
      if (!roundId(action.round) || person.rounds.includes(action.round) || !int(action.score) || !int(action.stars, 3) || (action.level !== "endless" && (!validLevelId(action.level) || !levelOpen(progress, action.level))) || (action.level === "endless" && !endlessOpen(progress))) return a;
      const stars = { ...progress.stars };
      if (action.level !== "endless" && action.stars) stars[action.level] = Math.max(stars[action.level] ?? 0, action.stars) as Stars;
      g = { ...progress, stars, openWorlds: openedWorlds(stars), unlockedOutfits: openedOutfits(stars), best: Math.max(progress.best, action.score) };
      // Oldest offer wins until explicit claim/skip, including its validation reference.
      const chest = person.chest ?? (action.level !== "endless" && action.stars ? { game: action.game, level: action.level, round: action.round, sticker: offeredSticker(person, action.game, action.level) } : null);
      const rounds = [...p.rounds, action.round].filter(id => id !== chest?.round).slice(chest ? -39 : -40);
      if (chest) rounds.unshift(chest.round);
      p = { ...p, rounds, chest };
      if (p.session?.round === action.round) { const { session: _session, ...rest } = p; p = rest; }
      if (action.level === "endless" && action.score > 0) {
        const name = boardName(action.name);
        const scores = [...a.scores.filter(s => s.game !== action.game || s.name !== name), { game: action.game, name, score: Math.max(action.score, ...a.scores.filter(s => s.game === action.game && s.name === name).map(s => s.score)) }].sort((x, y) => y.score - x.score);
        // Five local names per game, bounded independently so one game's scores cannot evict another's.
        // A kept game's rows aren't this build's to sort or cut: they follow, unchanged and in saved order.
        next = { ...a, scores: [...playableArcadeIds.flatMap(id => scores.filter(s => s.game === id).slice(0, 5)), ...a.scores.filter(s => !gameId(s.game))] };
      }
    }
    if (g === progress) return a;
    p = { ...p, games: { ...p.games, [action.game]: g } };
  }
  if (p !== person) next = { ...next, people: { ...a.people, [owner]: p } };
  return validArcade(next) ? next : a;
}

/** Call only after strict validation. Never mutates the saved/recovery original. */
export function migrateArcade(arcade: ArcadeSave): ArcadeSave {
  if (!validArcade(arcade)) return arcade;
  if (Object.values(arcade.people).every(p => p.helperDefaultV2 === true)) return arcade;
  return { ...arcade, people: Object.fromEntries(Object.entries(arcade.people).map(([id, p]) => [id, p.helperDefaultV2 ? p : {
    ...p, helper: false, helperDefaultV2: true as const,
    // A kept game is never rewritten: no build from before the newer Helper default wrote one, so it is already current.
    games: Object.fromEntries(Object.entries(p.games).map(([game, g]) => [game, gameId(game) ? { ...g, openWorlds: openedWorlds(g.stars) } : g])),
  }])) };
}
