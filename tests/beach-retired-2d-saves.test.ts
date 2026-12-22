/**
 * BB1.25 (issue #293): retiring the 2D Beach Ball changes nothing a save holds. Each save below was
 * written before the change, and the app's real Store reads it exactly as the last build with the 2D
 * game read it, with no star, best, paddle design, chosen design, sticker, chest, name or Free Play
 * score dropped, and with the same bytes stored.
 *
 * The saves are the 3.0.0 (28) family build's and the 4.0.0 (21) test build's, both played by the 2D
 * engine (tests/fixtures/beach-saves/README.md), and one that `program/4.0` at d1ed535c wrote after
 * new 3D matches. `read-before-bb1.25.json` records what that build's Store read from each. It was
 * written once on d1ed535c by running this file with BEACH_RECORD set to its path, and it is never
 * regenerated.
 *
 * The 2D game never kept a match in progress: an arcade learner's only session is Reef Builder's
 * (src/arcade/progress.ts, validReefSession), and the 2D engine's own validator was never part of the
 * save path. So there is no mid-round 2D session to carry over. This file shows that a save holding
 * one is still refused, as it was before.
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
vi.mock('react-native', () => ({ AppState: { addEventListener: () => ({ remove() {} }) } }));
// This gives the Store the same React it loads.
vi.mock('../src/components/Audio', async () => ({ AudioPreferences: (await import('react')).createContext({}) }));

const fixture = (name: string) => readFileSync(new URL(`./fixtures/beach-saves/${name}`, import.meta.url), 'utf8');
const SAVES = ['family-3.0.0-28.json', 'test-4.0.0-21.json', 'program-4.0-d1ed535c.json'] as const;
const RECORD = 'read-before-bb1.25.json';
const sha = (text: string) => createHash('sha256').update(text).digest('hex');
/** A save's revision id is made at random when 4.0 first upgrades an older envelope, so it is left out of every comparison. */
const lessRevision = (raw: string) => raw.replace(JSON.parse(raw).saveRevision, '');

const React = await import('react');
const renderer = (await import('react-test-renderer')).default;
const { StoreProvider, useStore } = await import('../src/state/Store');
const progress = await import('../src/arcade/progress');
const types = await import('../src/arcade/types');
const profiles = await import('../src/state/profiles');
const validation = await import('../src/state/validation');
const saveAction = await import('../src/arcade/saveAction');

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
beforeEach(() => { Object.assign(db, { raw: null, preserved: [], writes: 0 }); vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); });
afterEach(async () => { await unmount?.(); unmount = undefined; vi.unstubAllGlobals(); });

/** This is everything the Store gives back for one save, and what it stores. */
async function read(name: string) {
  const raw = fixture(name), save = await open(raw);
  const people = Object.keys(save.arcade!.people).sort();
  return {
    // This keeps each learner's whole Beach Ball record, so a dropped or renamed field shows here by name.
    beach: Object.fromEntries(people.map(id => {
      const person = progress.arcadeLearner(save.arcade, id), game = progress.gameProgress(person, 'beach-ball');
      return [id, { game, stars: types.starCount(game.stars), stickers: person.stickers, chest: person.chest, session: person.session ?? null }];
    })),
    scores: save.arcade!.scores.filter(s => s.game === 'beach-ball'),
    players: save.players ?? null,
    // This keeps the whole save as the app holds it, and the bytes it stores, each without its revision id.
    held: sha(lessRevision(JSON.stringify(save))),
    encoded: sha(lessRevision(profiles.encodeSave(save))),
    stored: sha(lessRevision(db.raw!)),
    storedUnchanged: db.raw === raw,
    writes: db.writes,
    preserved: db.preserved.length,
  };
}

describe('saves from before the 2D Beach Ball was retired', () => {
  it('are read exactly as the last build with the 2D game read them', async () => {
    const got: Record<string, Awaited<ReturnType<typeof read>>> = {};
    for (const name of SAVES) {
      Object.assign(db, { raw: null, preserved: [], writes: 0 });
      got[name] = await read(name);
      await unmount?.();
      unmount = undefined;
    }
    if (process.env.BEACH_RECORD) writeFileSync(process.env.BEACH_RECORD, `${JSON.stringify(got, null, 2)}\n`);
    expect(got).toEqual(JSON.parse(fixture(RECORD)));
  });

  it('hold the 2D-era stars, Free Play bests, paddle designs and chosen designs that this compares', () => {
    const before = JSON.parse(fixture(RECORD)) as Record<string, { beach: Record<string, { game: { best: number; outfit: string; unlockedOutfits: string[] }; stars: number }>; scores: unknown[] }>;
    for (const name of SAVES) {
      const learners = Object.values(before[name].beach);
      expect(learners.filter(l => l.stars > 0).length, name).toBeGreaterThanOrEqual(4);
      expect(learners.some(l => l.game.best > 0), name).toBe(true);
      expect(new Set(learners.map(l => l.game.outfit)), name).toEqual(new Set(['island', 'sunhat', 'explorer', 'starlight']));
      expect(learners.map(l => l.game.unlockedOutfits.length).sort(), name).toEqual([1, 2, 3, 4]);
      expect(before[name].scores.length, name).toBeGreaterThan(0);
    }
  });

  it('still refuse a Beach Ball match in progress, which the 2D game never stored', async () => {
    const raw = fixture('test-4.0.0-21.json'), whole = JSON.parse(raw);
    const comet = whole.arcade.people.comet;
    // This is shaped like a 2D Beach Ball round, with the fields its engine kept.
    const state = { level: 'w1-1', seed: 1, helper: false, mode: 'solo', strength: 'gentle', phase: 'play', time: 1, paddles: [180, 180], points: [0, 0] };
    const session = { version: 1, game: 'beach-ball', round: 'mid-match', state };
    const withSession = { ...whole, arcade: { ...whole.arcade, people: { ...whole.arcade.people, comet: { ...comet, session } } } };
    expect(progress.validArcade(withSession.arcade)).toBe(false);
    expect(() => validation.parseSave(JSON.stringify(withSession))).toThrow();
    const save = validation.parseSave(raw);
    expect(saveAction.applyArcadeAction(save, { type: 'save-round', session: session as never }, { epoch: 1, learner: 'comet' }, 1)).toBe(save);
  });
});
