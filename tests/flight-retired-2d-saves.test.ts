/**
 * p1.13 (issue #197): retiring the 2D Fruit Bat Flight changes nothing a save holds. Each save below was written
 * before the change, and the app's real Store reads it exactly as the last build with the 2D game in it read it:
 * no star, unlocked world, Endless best, outfit open or chosen, sticker, waiting chest, dare mark, Free Play score
 * or Continue level is dropped, and the same bytes are stored.
 *
 * The saves are the five in tests/fixtures/flight-saves (README.md there): the 4.0.0 (21) test build's and the
 * 3.0.0 (28) family build's, both played by the 2D engine, the two where Nova chose Starlight, and the one from the
 * middle of the 2D game's Worlds 4 to 6 and Number Canopy. `read-before-p1.13.json` records what the Store read
 * from each on `program/4.0` at 41ba9205, the last commit with the 2D game. It was written once there by running
 * this file with FLIGHT_RECORD set to its path, and it is never regenerated.
 *
 * Opening a 4.0.0 save writes nothing. A 3.0.0 save gets 4.0's one envelope upgrade (one write, the original kept
 * aside first), as it did before; opening it again writes nothing.
 *
 * Fruit Bat saves nothing in the middle of a flight (spec: "Score and saves"): a Reef Builder session is the only
 * saved round (progress.ts `session`), so there is no 2D round in progress to carry over.
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Save } from '../src/state/validation';

const db = vi.hoisted(() => ({ raw: null as string | null, preserved: [] as string[], writes: 0 }));
vi.mock('../src/state/storage', () => ({
  storage: {
    get: async () => db.raw,
    set: async (raw: string) => { db.raw = raw; db.writes++; },
    preserve: async (raw: string) => { db.preserved.push(raw); },
    readDrafts: async () => [],
    writeDraft: async () => { db.writes++; },
    discardSession: async () => { db.writes++; },
  },
}));
vi.mock('react-native', () => ({ View: 'View', Platform: { OS: 'ios' }, AppState: { addEventListener: () => ({ remove() {} }) } }));
// This gives the Store the same React it loads.
vi.mock('../src/components/Audio', async () => ({ AudioPreferences: (await import('react')).createContext({}) }));
// Every game's boards are stand-ins; only Fruit Bat's level list is read here.
vi.mock('../src/arcade/games/canoe-cargo/play/Backdrop', () => ({ CargoScene: () => null }));
vi.mock('../src/arcade/games/reef-builder/View', () => ({ ReefBoard: () => null }));
vi.mock('../src/arcade/games/shell-song/View', () => ({ SongBoard: () => null }));
vi.mock('../src/arcade/games/scrolling/Art', () => ({ Scenery: () => null }));
vi.mock('../src/arcade/games/scrolling/Teaching', () => ({ Rehearsal: () => null }));
vi.mock('../src/arcade/games/scrolling/Board', () => ({ ScrollBoard: () => null }));
vi.mock('../src/arcade/games/rail-parade/play/Board', () => ({ ParadeBoard: () => null }));
vi.mock('../src/arcade/games/rail-parade/play/PauseMeter', () => ({ RailPauseMeter: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/Board', () => ({ CrossingBoard: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/PauseMeter', () => ({ CrossingPauseMeter: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/PauseExtra', () => ({ CrossingPauseExtra: () => null }));
vi.mock('../src/arcade/games/crab-crossing/play/ShowMe', () => ({ CrossingLesson: () => null }));
vi.mock('../src/arcade/games/grid/Art', () => ({ GridBackdrop: () => null }));
vi.mock('../src/arcade/action/Art', () => ({ Scene: () => null }));

const fixture = (name: string) => readFileSync(`tests/fixtures/flight-saves/${name}`, 'utf8');
const SAVES = ['test-4.0.0-21.json', 'family-3.0.0-28.json', 'chose-starlight-3.0.0-28.json', 'chose-starlight-4.0.0-21.json', 'mid-worlds-4.0.0-21.json'] as const;
const RECORD = 'read-before-p1.13.json';
/** The two Fruit Bat dares' slots: "Collect 15 fruit" and "Collect 28 fruit". */
const DARES = [4048, 4049];
const sha = (text: string) => createHash('sha256').update(text).digest('hex');
/** A save's revision id is made at random when 4.0 first upgrades an older envelope, so it is left out of every comparison. */
const lessRevision = (raw: string) => raw.replace(JSON.parse(raw).saveRevision, '');

const React = await import('react');
const renderer = (await import('react-test-renderer')).default;
const { StoreProvider, useStore } = await import('../src/state/Store');
const progress = await import('../src/arcade/progress');
const types = await import('../src/arcade/types');
const profiles = await import('../src/state/profiles');
const presentation = await import('../src/arcade/presentation');
const saveAction = await import('../src/arcade/saveAction');
const { arcadeGames } = await import('../src/arcade/registry');
const { arcadePlays } = await import('../src/arcade/plays');

let unmount: (() => Promise<void>) | undefined;
/** This opens a stored save through the app's own Store, as a launch does. */
async function open(raw: string): Promise<Save> {
  db.raw = raw;
  let seen: ReturnType<typeof useStore> | undefined;
  function Probe() {
    const s = useStore();
    React.useLayoutEffect(() => { seen = s; }, [s]);
    return null;
  }
  let root: { unmount(): void } | undefined;
  await renderer.act(async () => { root = renderer.create(React.createElement(StoreProvider, null, React.createElement(Probe))); });
  unmount = async () => { await renderer.act(async () => { root?.unmount(); }); };
  expect(seen!.ready).toBe(true);
  expect(seen!.recovery).toBeNull();
  return seen!.save;
}
async function close() { await unmount?.(); unmount = undefined; }
beforeEach(() => { Object.assign(db, { raw: null, preserved: [], writes: 0 }); vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); });
afterEach(async () => { await close(); vi.unstubAllGlobals(); });

/** This is everything the Store gives back for one save, what the child sees of it, and what it stores. */
async function read(name: string) {
  const raw = fixture(name), save = await open(raw);
  const upgrade = { writes: db.writes, preserved: db.preserved.length, storedUnchanged: db.raw === raw };
  const stored = db.raw!;
  const game = arcadeGames.find(g => g.id === 'fruit-bat-flight')!, closet = presentation.closetCopy(game);
  const levels = arcadePlays['fruit-bat-flight'].levels;
  const people = Object.keys(save.arcade!.people).sort();
  const flight = Object.fromEntries(people.map(id => {
    const person = progress.arcadeLearner(save.arcade, id), g = progress.gameProgress(person, 'fruit-bat-flight');
    return [id, {
      // This keeps the learner's whole Fruit Bat record, so a dropped or renamed field shows here by name.
      game: g,
      stars: types.starCount(g.stars),
      closet: { title: closet.title, chosen: closet.name(g.outfit), open: g.unlockedOutfits.map(o => closet.name(o)) },
      stickers: person.stickers,
      chest: person.chest,
      session: person.session ?? null,
      dares: DARES.filter(slot => saveAction.dareMarked(save, id, slot)),
      continue: presentation.currentLevel(person, 'fruit-bat-flight', levels)?.id ?? null,
      open: levels.filter(l => progress.levelOpen(g, l.id)).map(l => l.id),
    }];
  }));
  await close();
  // Opening what it stored again writes nothing and keeps nothing aside.
  Object.assign(db, { preserved: [], writes: 0 });
  expect(await open(stored)).toEqual(save);
  const reopened = { writes: db.writes, preserved: db.preserved.length, storedUnchanged: db.raw === stored };
  await close();
  return {
    flight,
    scores: save.arcade!.scores.filter(s => s.game === 'fruit-bat-flight'),
    players: save.players ?? null,
    // This keeps the whole save as the app holds it, and the bytes it stores, each without its revision id.
    held: sha(lessRevision(JSON.stringify(save))),
    encoded: sha(lessRevision(profiles.encodeSave(save))),
    stored: sha(lessRevision(stored)),
    upgrade,
    reopened,
  };
}

describe('saves from before the 2D Fruit Bat Flight was retired', () => {
  it('are read exactly as the last build with the 2D game read them', async () => {
    const got: Record<string, Awaited<ReturnType<typeof read>>> = {};
    for (const name of SAVES) {
      Object.assign(db, { raw: null, preserved: [], writes: 0 });
      got[name] = await read(name);
    }
    if (process.env.FLIGHT_RECORD) writeFileSync(process.env.FLIGHT_RECORD, `${JSON.stringify(got, null, 2)}\n`);
    expect(got).toEqual(JSON.parse(fixture(RECORD)));
  });

  it('write nothing on open: a 4.0.0 save is stored as it was read, and a 3.0.0 save gets its one envelope upgrade, then nothing', () => {
    const before = JSON.parse(fixture(RECORD)) as Record<string, { upgrade: { writes: number; preserved: number; storedUnchanged: boolean }; reopened: { writes: number; preserved: number; storedUnchanged: boolean } }>;
    for (const name of SAVES) {
      expect(before[name].upgrade, name).toEqual(name.includes('3.0.0') ? { writes: 1, preserved: 1, storedUnchanged: false } : { writes: 0, preserved: 0, storedUnchanged: true });
      expect(before[name].reopened, name).toEqual({ writes: 0, preserved: 0, storedUnchanged: true });
    }
  });

  it('hold the 2D-era stars, bests, outfits open and chosen, stickers, chests, dare marks and Continue levels that this compares', () => {
    type Learner = { stars: number; game: { best: number; outfit: string; unlockedOutfits: string[] }; stickers: unknown[]; chest: unknown; dares: number[]; continue: string | null };
    const before = JSON.parse(fixture(RECORD)) as Record<string, { flight: Record<string, Learner>; scores: unknown[] }>;
    for (const name of SAVES) {
      const learners = Object.values(before[name].flight);
      expect(learners.filter(l => l.stars > 0).length, name).toBe(4);
      expect(learners.some(l => l.game.best > 0), name).toBe(true);
      expect(learners.some(l => l.stickers.length > 0), name).toBe(true);
      expect(learners.some(l => l.chest !== null), name).toBe(true);
      expect(learners.every(l => l.continue !== null), name).toBe(true);
      expect(before[name].scores.length, name).toBeGreaterThan(0);
      if (name.includes('4.0.0')) expect(learners.flatMap(l => l.dares).length, name).toBeGreaterThan(0);
    }
    // Between them the saves hold one, two, three and four outfits open, and every outfit chosen.
    const counts = new Set(SAVES.flatMap(name => Object.values(before[name].flight).map(l => l.game.unlockedOutfits.length)));
    expect(counts).toEqual(new Set([1, 2, 3, 4]));
    const chosen = new Set(SAVES.flatMap(name => Object.values(before[name].flight).map(l => l.game.outfit)));
    expect(chosen).toEqual(new Set(['island', 'sunhat', 'explorer', 'starlight']));
  });
});
