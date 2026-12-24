/**
 * Step 2 of the off switch (the gate build) and a save that sits in the middle of the 2D game's Worlds 2 to 6 and
 * Number Canopy (the program lead's point on the step 2 PR). When every mode goes 3D, a child whose save was made by
 * the 2D game keeps every star, unlocked world and outfit, Endless best, sticker, waiting sticker chest and dare mark,
 * and the map's Continue level is the same level it was. Opening the save writes nothing; only a new flight adds.
 *
 * The save, `mid-worlds-4.0.0-21.json`, is the frozen 4.0.0 (21) save (tests/fixtures/flight-saves/README.md) with
 * more 2D-era rounds finished by 4.0.0 (21)'s own finish rule (tests/fixtures/crossing-saves/previous-rules.mjs), and
 * checked here byte for byte against that rule's output. Its learners have made-up names:
 *
 * - Nova clears to W6-3, so World 6 is open with W6-4 next, and clears Number Canopy's first three levels. Her sticker
 *   chest from W3-1 is still waiting.
 * - Pip stays in the middle of World 2 (W2-4 next) and clears Number Canopy's first two levels, which leaves a chest
 *   waiting.
 * - Wren clears W1-1 and Number Canopy's first four levels, with a chest waiting.
 * - Family is as frozen.
 *
 * Fruit Bat saves nothing in the middle of a flight (spec: "Score and saves"), so a waiting chest is the only thing a
 * save holds part way through a round; a Reef Builder session is the only saved round (progress.ts `session`).
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as previous from './fixtures/crossing-saves/previous-rules.mjs';
import type { LevelId } from '../src/arcade/types';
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
// The same React the Store loads, after each reset.
vi.mock('../src/components/Audio', async () => ({ AudioPreferences: (await import('react')).createContext({}) }));
// Every other game's boards are stand-ins; only Fruit Bat's level list is read here.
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
const sha = (text: string) => createHash('sha256').update(text).digest('hex');
const FROZEN = fixture('test-4.0.0-21.json'), MID = fixture('mid-worlds-4.0.0-21.json');
const LEARNERS = ['nova', 'pip', 'wren', 'family'] as const;
const FIFTEEN = 4048, TWENTY_EIGHT = 4049;
const EVERY = ['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn', 'endless'];

/** The 2D-era rounds the mid-world save adds to the frozen one, each finished by 4.0.0 (21)'s own rule. */
const PLAN: [id: string, levels: LevelId[], stars: 1 | 2 | 3][] = [
  ['nova', ['w4-5', 'w4-6', 'w4-7', 'w4-8', 'w5-1', 'w5-2', 'w5-3', 'w5-4', 'w5-5', 'w5-6', 'w5-7', 'w5-8'], 3],
  ['nova', ['w6-1', 'w6-2', 'w6-3'], 2],
  ['nova', ['learn-1', 'learn-2', 'learn-3'], 3],
  ['pip', ['learn-1', 'learn-2'], 2],
  ['wren', ['learn-1', 'learn-2', 'learn-3', 'learn-4'], 3],
];

/** The app's modules, loaded fresh: with the real switch as it ships (step 2), or with both switches emptied (the 2D game). */
async function loadIn(state: 'as it ships' | 'empty') {
  vi.resetModules();
  const sw = await import('../src/arcade/games/fruit-bat-flight/play/switch');
  if (state === 'as it ships') {
    expect([...sw.FLIGHT_3D]).toEqual(EVERY);
    expect([...sw.RIDE_LOOK]).toEqual(EVERY);
    expect(sw.flightWholeGame()).toBe(true);
  } else for (const set of [sw.FLIGHT_3D, sw.RIDE_LOOK] as Set<string>[]) set.clear();
  const React = await import('react');
  const renderer = await import('react-test-renderer');
  return {
    sw,
    React,
    renderer,
    choose: await import('../src/arcade/games/fruit-bat-flight/play/choose'),
    store: await import('../src/state/Store'),
    progress: await import('../src/arcade/progress'),
    presentation: await import('../src/arcade/presentation'),
    plays: (await import('../src/arcade/plays')).arcadePlays,
    saveAction: await import('../src/arcade/saveAction'),
    types: await import('../src/arcade/types'),
    learners: await import('../src/learn/learners'),
    profiles: await import('../src/state/profiles'),
    validation: await import('../src/state/validation'),
  };
}
type App = Awaited<ReturnType<typeof loadIn>>;

let unmount: (() => Promise<void>) | undefined;
/** Opens a stored save through the app's own Store, as a launch does. */
async function open(app: App, raw: string): Promise<Save> {
  db.raw = raw;
  let seen: ReturnType<typeof app.store.useStore> | undefined;
  function Probe() {
    const s = app.store.useStore();
    app.React.useLayoutEffect(() => { seen = s; }, [s]);
    return null;
  }
  const { act, create } = app.renderer.default;
  let root: { unmount(): void } | undefined;
  await act(async () => { root = create(app.React.createElement(app.store.StoreProvider, null, app.React.createElement(Probe))); });
  unmount = async () => { await act(async () => { root?.unmount(); }); };
  expect(seen!.ready).toBe(true);
  expect(seen!.recovery).toBeNull();
  return seen!.save;
}
beforeEach(() => { Object.assign(db, { raw: null, preserved: [], writes: 0 }); vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); });
afterEach(async () => { await unmount?.(); unmount = undefined; vi.unstubAllGlobals(); });

/** Everything a child sees of their Fruit Bat progress, and the map's Continue level. */
function seen(app: App, save: Save, id: string) {
  const person = app.progress.arcadeLearner(save.arcade, id), g = app.progress.gameProgress(person, 'fruit-bat-flight');
  const levels = app.plays['fruit-bat-flight'].levels;
  return {
    stars: g.stars, total: app.types.starCount(g.stars), openWorlds: g.openWorlds, best: g.best, outfit: g.outfit, outfits: g.unlockedOutfits,
    stickers: person.stickers, chest: person.chest, dares: [FIFTEEN, TWENTY_EIGHT].filter(slot => app.saveAction.dareMarked(save, id, slot)),
    continue: app.presentation.currentLevel(person, 'fruit-bat-flight', levels)?.id ?? null,
    open: levels.filter(l => app.progress.levelOpen(g, l.id)).map(l => l.id),
  };
}

describe('a save from the middle of the 2D game\'s Worlds 2 to 6 and Number Canopy', () => {
  it('is the frozen 4.0.0 (21) save with more rounds finished by that version\'s own rule, byte for byte', () => {
    expect(sha(FROZEN)).toBe('4efa8ba3cd59b2b253a71285eba15a543ea756ed49982c5004e7e51c40a62dde');
    expect(sha(MID)).toBe('bfa0c7da926b1d8789f1b0bde75dcf57cc68bb7c8ab1b11a13b8054895619e20');
    const before = JSON.parse(FROZEN);
    let arcade = before.arcade, n = 0;
    for (const [id, levels, stars] of PLAN) for (const level of levels) {
      const next = previous.arcadeTransition(arcade, id, { type: 'finish', game: 'fruit-bat-flight', level, stars, score: 10 + stars, round: `mid-world-${++n}`, name: 'Nova' });
      expect(next, `${id} ${level}`).not.toBe(arcade);
      arcade = next;
    }
    expect(previous.validArcade(arcade)).toBe(true);
    expect(JSON.stringify({ ...before, arcade })).toBe(MID);
    // What it holds: Nova part way through World 6 and Number Canopy, Pip through World 2 and Number Canopy, Wren
    // through Number Canopy, and a sticker chest waiting for each of them.
    const people = arcade.people as Record<string, { chest: { level: string } | null; games: Record<string, { stars: Record<string, number>; openWorlds: string[] }> }>;
    const fb = (id: string) => people[id].games['fruit-bat-flight'];
    expect(Object.keys(fb('nova').stars).filter(l => /^w[56]-|^learn-/.test(l))).toEqual(['w5-1', 'w5-2', 'w5-3', 'w5-4', 'w5-5', 'w5-6', 'w5-7', 'w5-8', 'w6-1', 'w6-2', 'w6-3', 'learn-1', 'learn-2', 'learn-3']);
    expect(fb('nova').openWorlds).toEqual(['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'learn']);
    expect(Object.keys(fb('pip').stars)).toContain('w2-3');
    expect(Object.keys(fb('pip').stars)).not.toContain('w2-4');
    expect(Object.keys(fb('wren').stars)).toEqual(['w1-1', 'learn-1', 'learn-2', 'learn-3', 'learn-4']);
    expect(['nova', 'pip', 'wren'].map(id => people[id].chest?.level)).toEqual(['w3-1', 'learn-1', 'learn-1']);
  });

  it('opens at step 2 (the real switch, every mode in the new game) with everything the 2D game shows, the same Continue level, and nothing written', async () => {
    const shown: Record<string, Record<string, ReturnType<typeof seen>>> = {};
    for (const state of ['empty', 'as it ships'] as const) {
      const app = await loadIn(state);
      Object.assign(db, { preserved: [], writes: 0 });
      const save = await open(app, MID);
      // Loading wrote nothing and kept nothing aside; what the app holds would save back as the very same bytes.
      expect(db, state).toEqual({ raw: MID, preserved: [], writes: 0 });
      expect(app.profiles.encodeSave(save), state).toBe(MID);
      shown[state] = Object.fromEntries(LEARNERS.map(id => [id, seen(app, save, id)]));
      if (state === 'as it ships') {
        // Every saved level and every Continue level is a level of the new game, by the same id.
        const play = app.plays['fruit-bat-flight'];
        for (const id of LEARNERS) {
          for (const level of [...Object.keys(shown[state][id].stars), shown[state][id].continue!] as LevelId[]) {
            const l = play.level(level);
            expect(l.id, `${id} ${level}`).toBe(level);
            expect(app.choose.playsFlight3D(l), `${id} ${level}`).toBe(true);
            expect(l.world === 'learn' ? app.choose.canopy3DLevel(l) : app.choose.flight3DLevel(l), `${id} ${level}`).not.toBeNull();
          }
        }
      }
      await unmount!();
      unmount = undefined;
    }
    expect(shown['as it ships']).toEqual(shown.empty);
    // The Continue levels: World 6's next for Nova (her World 4 and 5 are done), World 2's for Pip, World 1's for Wren.
    expect(LEARNERS.map(id => shown['as it ships'][id].continue)).toEqual(['w6-4', 'w2-4', 'w1-2', 'w1-5']);
    const nova = shown['as it ships'].nova, pip = shown['as it ships'].pip, wren = shown['as it ships'].wren;
    expect(nova).toMatchObject({ total: 84 + 12 * 3 + 3 * 2 + 3 * 3, best: 37, outfit: 'explorer', outfits: ['island', 'sunhat', 'explorer', 'starlight'], dares: [FIFTEEN, TWENTY_EIGHT] });
    expect(nova.stickers).toHaveLength(16);
    expect(nova.chest).toMatchObject({ game: 'fruit-bat-flight', level: 'w3-1', round: 'flight-17' });
    expect(pip).toMatchObject({ outfit: 'sunhat', dares: [FIFTEEN], chest: { level: 'learn-1' } });
    expect(wren).toMatchObject({ outfit: 'island', outfits: ['island', 'sunhat'], chest: { level: 'learn-1' } });
  });

  it('changes only when the child plays on at step 2: Continue levels in World 6 and Number Canopy add their stars and no field', async () => {
    const app = await loadIn('as it ships');
    const before = await open(app, MID);
    await unmount!();
    unmount = undefined;
    const finish = (save: Save, id: string, level: LevelId, stars: 1 | 2 | 3, round: string) => {
      const as = app.profiles.projectProfile(save, app.learners.selectLearner(save.learning!, id));
      const next = app.saveAction.applyArcadeAction(as, { type: 'finish', game: 'fruit-bat-flight', level, stars, score: 12, round, name: 'Nova' }, { epoch: 1, learner: id }, 1);
      expect(next.arcade, round).not.toBe(save.arcade);
      return next;
    };
    let save = finish(before, 'nova', 'w6-4', 2, 'step-2-a');
    save = finish(save, 'nova', 'learn-4', 3, 'step-2-b');
    save = finish(save, 'wren', 'learn-5', 1, 'step-2-c');
    const encoded = app.profiles.encodeSave(app.profiles.projectProfile(save, app.learners.selectLearner(save.learning!, 'nova'))), after = app.validation.parseSave(encoded);
    const was = (id: string) => seen(app, before, id), now = (id: string) => seen(app, after, id);
    expect(now('nova').stars).toEqual({ ...was('nova').stars, 'w6-4': 2, 'learn-4': 3 });
    expect(now('nova').continue).toBe('w6-5');
    expect(now('wren').stars).toEqual({ ...was('wren').stars, 'learn-5': 1 });
    for (const id of ['nova', 'wren']) {
      const { stars: _a, total: _b, continue: _c, ...rest } = now(id), { stars: _d, total: _e, continue: _f, ...kept } = was(id);
      expect(rest, id).toEqual(kept);
    }
    for (const id of ['pip', 'family']) expect(now(id), id).toEqual(was(id));
    // No field is added, and the previous version's own rules read the save.
    for (const id of LEARNERS) {
      const g = (s: Save) => Object.keys(app.progress.gameProgress(app.progress.arcadeLearner(s.arcade, id), 'fruit-bat-flight')).sort();
      expect(g(after), id).toEqual(g(before));
      expect(Object.keys(app.progress.arcadeLearner(after.arcade, id)).sort(), id).toEqual(Object.keys(app.progress.arcadeLearner(before.arcade, id)).sort());
    }
    expect(previous.validArcade(after.arcade)).toBe(true);
    expect(previous.migrateArcade(after.arcade!)).toBe(after.arcade);
  });
});
