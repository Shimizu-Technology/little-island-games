/**
 * RB1.01 (issue #575), spec R3: the saved-round check is frozen in `legacy/v2.ts`, so no change to the 2D or 3D level
 * tables can ever make a family save holding a half-built reef fail to open. These pins are permanent: the file is
 * never edited or deleted, not even when the 2D game retires.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as frozen from '../src/arcade/games/reef-builder/legacy/v2';
import * as today from '../src/arcade/games/reef-builder/engine';
import { validReefSession } from '../src/arcade/progress';

const FILE = 'src/arcade/games/reef-builder/legacy/v2.ts';
const sha = (text: string) => createHash('sha256').update(text).digest('hex');
/** The JSON of today's 56 `reefLevels` objects at 87da8bdd. */
const LEVELS_SHA = '7d34894a581a65d66faae50c5b6295501c66a91fd77c6527ca7a0f0d859fd0d9';
const FILE_SHA = '8ecc37aba50a09277fc4ba43abf9d0cf351fc71ace627b6ea7bbe5801b1b88bd';
/** Written once by the real 2D engine (tests/fixtures/reef-saves/README.md). */
const sessions = JSON.parse(readFileSync('tests/fixtures/reef-saves/v2-sessions.json', 'utf8')) as Record<string, unknown>;

describe('legacy/v2.ts, the frozen reef rules', () => {
  it('names no other module, not even for a type', () => {
    const text = readFileSync(FILE, 'utf8');
    expect(text).not.toMatch(/\bimport\b|\brequire\s*\(|\bexport\s+(?:\*|\{[^}]*\})\s+from\b/);
  });
  it('holds the 56 level objects of today, byte for byte, and its own bytes are pinned', () => {
    expect(frozen.reefLevels).toHaveLength(56);
    expect(sha(JSON.stringify(frozen.reefLevels))).toBe(LEVELS_SHA);
    // Recorded against today's table once: today's 2D levels still equal them.
    expect(sha(JSON.stringify(today.reefLevels))).toBe(LEVELS_SHA);
    expect(sha(readFileSync(FILE, 'utf8'))).toBe(FILE_SHA);
    expect(JSON.stringify(frozen.SHAPES)).toBe(JSON.stringify(today.SHAPES));
  });
  it('accepts the eight fixture sessions, one of every world, Make Ten Reef and Free Play, exactly as today does', () => {
    expect(Object.keys(sessions)).toEqual(['w1-3', 'w2-5', 'w3-2', 'w4-6', 'w5-4', 'w6-7', 'learn-3', 'endless']);
    expect(sha(readFileSync('tests/fixtures/reef-saves/v2-sessions.json', 'utf8'))).toBe('dcecde581b3bd22600baedac2e13c5a456660d91f42dc2c6a36708c927605136');
    for (const [id, state] of Object.entries(sessions)) {
      expect(today.validReef(state), id).toBe(true);
      expect(frozen.validReef(state), id).toBe(true);
      expect(frozen.migrateReef(state), id).toBe(state);
      const s = state as frozen.ReefState;
      expect(frozen.hasReefMove(s), id).toBe(today.hasReefMove(s as today.ReefState));
      expect(frozen.reefGoalValue(s), id).toBe(today.reefGoalValue(s as today.ReefState));
      expect(frozen.placementCells(s, s.pieces.find(p => p)!, 0, 0), id).toEqual(today.placementCells(s as today.ReefState, s.pieces.find(p => p)!, 0, 0));
      // The family save's session check now runs through the frozen copy.
      expect(validReefSession({ version: 1, game: 'reef-builder', round: `reef-${id}`, state }), id).toBe(true);
    }
  });
  it('refuses what today refuses, and migrates what today migrates', () => {
    const base = sessions['w1-3'] as frozen.ReefState;
    const broken = [
      { ...base, level: { ...(base.level as frozen.ReefLevel), greatMoves: 99 } },
      { ...base, moves: base.moves + 1 },
      { ...base, board: base.board.slice(1) },
      { ...base, helped: 'yes' },
      { ...base, status: 'stopped' },
    ];
    for (const v of broken) { expect(frozen.validReef(v)).toBe(false); expect(today.validReef(v)).toBe(false); }
    const { version: _v, appearance: _a, ...old } = base;
    expect(frozen.migrateReef(old)).toEqual(today.migrateReef(old));
    expect(frozen.migrateReef(old)).not.toBeNull();
  });
  it('keeps the trap shut: a changed level table elsewhere leaves every fixture session valid', () => {
    // A 3D level table, or a 2D retune, never reaches the frozen copy: changing the live table refuses nothing here.
    const live = today.reefLevels as today.ReefLevel[], first = live[2], saved = { ...first };
    try {
      Object.assign(first, { target: first.target + 5, greatMoves: 1 });
      for (const [id, state] of Object.entries(sessions)) expect(frozen.validReef(state), id).toBe(true);
      expect(today.validReef(sessions['w1-3'])).toBe(false);
      expect(validReefSession({ version: 1, game: 'reef-builder', round: 'reef-w1-3', state: sessions['w1-3'] })).toBe(true);
    } finally { Object.assign(first, saved); }
    expect(today.validReef(sessions['w1-3'])).toBe(true);
  });
});
