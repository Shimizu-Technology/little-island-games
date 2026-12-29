/**
 * The 3D Shell Song level table and Free Play (spec: "Worlds and levels", "Free Play", "Score, stars,
 * saves and dares"). Every row below is copied from the spec's level table, not worked out by the
 * table's own formula. The 3D levels' `rulesVersion: 3` is pinned here (frozen-tests table).
 */
import { describe, expect, it } from 'vitest';
import { songLevels, songWords } from '../src/arcade/games/shell-song/engine';
import { song3DFreePlay, song3DLevel, song3DLevels, song3DRules } from '../src/arcade/games/shell-song/song/levels3d';
import { allLevelIds } from '../src/arcade/types';

type Row = readonly [id: string, shells: number, kind: string, units: number[], helper: number[], taps: number[], helperTaps: number[], name: string, goal: string];
const SPEC: readonly Row[] = [
  ['w1-1', 3, 'growing', [2, 3], [2, 2], [2, 3], [2, 2], 'Shoreline song · 1', 'Repeat 2 growing songs'],
  ['w1-2', 3, 'growing', [2, 3], [2, 2], [2, 3], [2, 2], 'Shoreline song · 2', 'Repeat 2 growing songs'],
  ['w1-3', 3, 'growing', [2, 3], [2, 2], [2, 3], [2, 2], 'Shoreline song · 3', 'Repeat 2 growing songs'],
  ['w1-4', 3, 'growing', [2, 3], [2, 2], [2, 3], [2, 2], 'Shoreline song · 4', 'Repeat 2 growing songs'],
  ['w1-5', 3, 'growing', [2, 3, 4], [2, 2, 3], [2, 3, 4], [2, 2, 3], 'Shoreline song · 5', 'Repeat 3 growing songs'],
  ['w1-6', 3, 'growing', [2, 3, 4], [2, 2, 3], [2, 3, 4], [2, 2, 3], 'Shoreline song · 6', 'Repeat 3 growing songs'],
  ['w1-7', 3, 'growing', [2, 3, 4], [2, 2, 3], [2, 3, 4], [2, 2, 3], 'Shoreline song · 7', 'Repeat 3 growing songs'],
  ['w1-8', 3, 'growing', [2, 3, 4], [2, 2, 3], [2, 3, 4], [2, 2, 3], 'Shoreline song · 8', 'Repeat 3 growing songs'],
  ['w2-1', 4, 'growing', [2, 3, 4], [2, 2, 3], [2, 3, 4], [2, 2, 3], 'Tide voices · 1', 'Repeat 3 growing songs'],
  ['w2-2', 4, 'growing', [2, 3, 4], [2, 2, 3], [2, 3, 4], [2, 2, 3], 'Tide voices · 2', 'Repeat 3 growing songs'],
  ['w2-3', 4, 'growing', [2, 3, 4], [2, 2, 3], [2, 3, 4], [2, 2, 3], 'Tide voices · 3', 'Repeat 3 growing songs'],
  ['w2-4', 4, 'growing', [2, 3, 4], [2, 2, 3], [2, 3, 4], [2, 2, 3], 'Tide voices · 4', 'Repeat 3 growing songs'],
  ['w2-5', 4, 'growing', [2, 3, 4], [2, 2, 3], [2, 3, 4], [2, 2, 3], 'Tide voices · 5', 'Repeat 3 growing songs'],
  ['w2-6', 4, 'growing', [2, 3, 4], [2, 2, 3], [2, 3, 4], [2, 2, 3], 'Tide voices · 6', 'Repeat 3 growing songs'],
  ['w2-7', 4, 'growing', [2, 3, 4], [2, 2, 3], [2, 3, 4], [2, 2, 3], 'Tide voices · 7', 'Repeat 3 growing songs'],
  ['w2-8', 4, 'growing', [2, 3, 4], [2, 2, 3], [2, 3, 4], [2, 2, 3], 'Tide voices · 8', 'Repeat 3 growing songs'],
  ['w3-1', 5, 'growing', [2, 3, 4, 5], [2, 2, 3, 4], [2, 3, 4, 5], [2, 2, 3, 4], 'Six-shell chorus · 1', 'Repeat 4 growing songs'],
  ['w3-2', 5, 'growing', [2, 3, 4, 5], [2, 2, 3, 4], [2, 3, 4, 5], [2, 2, 3, 4], 'Six-shell chorus · 2', 'Repeat 4 growing songs'],
  ['w3-3', 5, 'growing', [2, 3, 4, 5], [2, 2, 3, 4], [2, 3, 4, 5], [2, 2, 3, 4], 'Six-shell chorus · 3', 'Repeat 4 growing songs'],
  ['w3-4', 5, 'growing', [2, 3, 4, 5], [2, 2, 3, 4], [2, 3, 4, 5], [2, 2, 3, 4], 'Six-shell chorus · 4', 'Repeat 4 growing songs'],
  ['w3-5', 6, 'growing', [2, 3, 4, 5], [2, 2, 3, 4], [2, 3, 4, 5], [2, 2, 3, 4], 'Six-shell chorus · 5', 'Repeat 4 growing songs'],
  ['w3-6', 6, 'growing', [2, 3, 4, 5], [2, 2, 3, 4], [2, 3, 4, 5], [2, 2, 3, 4], 'Six-shell chorus · 6', 'Repeat 4 growing songs'],
  ['w3-7', 6, 'growing', [2, 3, 4, 5], [2, 2, 3, 4], [2, 3, 4, 5], [2, 2, 3, 4], 'Six-shell chorus · 7', 'Repeat 4 growing songs'],
  ['w3-8', 6, 'growing', [2, 3, 4, 5], [2, 2, 3, 4], [2, 3, 4, 5], [2, 2, 3, 4], 'Six-shell chorus · 8', 'Repeat 4 growing songs'],
  ['w4-1', 6, 'response', [2, 3, 4, 5], [2, 2, 3, 4], [2, 3, 4, 5], [2, 2, 3, 4], 'New phrases · 1', 'Echo 4 new songs'],
  ['w4-2', 6, 'response', [2, 3, 4, 5], [2, 2, 3, 4], [2, 3, 4, 5], [2, 2, 3, 4], 'New phrases · 2', 'Echo 4 new songs'],
  ['w4-3', 6, 'response', [2, 3, 4, 5], [2, 2, 3, 4], [2, 3, 4, 5], [2, 2, 3, 4], 'New phrases · 3', 'Echo 4 new songs'],
  ['w4-4', 6, 'response', [2, 3, 4, 5], [2, 2, 3, 4], [2, 3, 4, 5], [2, 2, 3, 4], 'New phrases · 4', 'Echo 4 new songs'],
  ['w4-5', 6, 'response', [3, 4, 5, 5], [2, 3, 4, 4], [3, 4, 5, 5], [2, 3, 4, 4], 'New phrases · 5', 'Echo 4 new songs'],
  ['w4-6', 6, 'response', [3, 4, 5, 5], [2, 3, 4, 4], [3, 4, 5, 5], [2, 3, 4, 4], 'New phrases · 6', 'Echo 4 new songs'],
  ['w4-7', 6, 'response', [3, 4, 5, 5], [2, 3, 4, 4], [3, 4, 5, 5], [2, 3, 4, 4], 'New phrases · 7', 'Echo 4 new songs'],
  ['w4-8', 6, 'response', [3, 4, 5, 5], [2, 3, 4, 4], [3, 4, 5, 5], [2, 3, 4, 4], 'New phrases · 8', 'Echo 4 new songs'],
  ['w5-1', 6, 'twins', [2, 3, 4], [2, 2, 3], [4, 6, 8], [4, 4, 6], 'Songs that repeat · 1', 'Echo 3 songs that repeat'],
  ['w5-2', 6, 'twins', [2, 3, 4], [2, 2, 3], [4, 6, 8], [4, 4, 6], 'Songs that repeat · 2', 'Echo 3 songs that repeat'],
  ['w5-3', 6, 'twins', [2, 3, 4], [2, 2, 3], [4, 6, 8], [4, 4, 6], 'Songs that repeat · 3', 'Echo 3 songs that repeat'],
  ['w5-4', 6, 'twins', [2, 3, 4], [2, 2, 3], [4, 6, 8], [4, 4, 6], 'Songs that repeat · 4', 'Echo 3 songs that repeat'],
  ['w5-5', 6, 'twins', [2, 3, 4], [2, 2, 3], [4, 6, 8], [4, 4, 6], 'Songs that repeat · 5', 'Echo 3 songs that repeat'],
  ['w5-6', 6, 'twins', [2, 3, 4], [2, 2, 3], [4, 6, 8], [4, 4, 6], 'Songs that repeat · 6', 'Echo 3 songs that repeat'],
  ['w5-7', 6, 'twins', [2, 3, 4], [2, 2, 3], [4, 6, 8], [4, 4, 6], 'Songs that repeat · 7', 'Echo 3 songs that repeat'],
  ['w5-8', 6, 'twins', [2, 3, 4, 5], [2, 2, 3, 4], [4, 6, 8, 10], [4, 4, 6, 8], 'Songs that repeat · 8', 'Echo 4 songs that repeat'],
  ['w6-1', 6, 'growing', [3, 4, 5, 6], [2, 3, 4, 5], [3, 4, 5, 6], [2, 3, 4, 5], 'Long finale · 1', 'Repeat 4 growing songs'],
  ['w6-2', 6, 'growing', [3, 4, 5, 6], [2, 3, 4, 5], [3, 4, 5, 6], [2, 3, 4, 5], 'Long finale · 2', 'Repeat 4 growing songs'],
  ['w6-3', 6, 'growing', [3, 4, 5, 6], [2, 3, 4, 5], [3, 4, 5, 6], [2, 3, 4, 5], 'Long finale · 3', 'Repeat 4 growing songs'],
  ['w6-4', 6, 'growing', [3, 4, 5, 6], [2, 3, 4, 5], [3, 4, 5, 6], [2, 3, 4, 5], 'Long finale · 4', 'Repeat 4 growing songs'],
  ['w6-5', 6, 'growing', [2, 3, 4, 5, 6], [2, 2, 3, 4, 5], [2, 3, 4, 5, 6], [2, 2, 3, 4, 5], 'Long finale · 5', 'Repeat 5 growing songs'],
  ['w6-6', 6, 'growing', [2, 3, 4, 5, 6], [2, 2, 3, 4, 5], [2, 3, 4, 5, 6], [2, 2, 3, 4, 5], 'Long finale · 6', 'Repeat 5 growing songs'],
  ['w6-7', 6, 'growing', [2, 3, 4, 5, 6], [2, 2, 3, 4, 5], [2, 3, 4, 5, 6], [2, 2, 3, 4, 5], 'Long finale · 7', 'Repeat 5 growing songs'],
  ['w6-8', 6, 'growing', [2, 3, 4, 5, 6], [2, 2, 3, 4, 5], [2, 3, 4, 5, 6], [2, 2, 3, 4, 5], 'Long finale · 8', 'Repeat 5 growing songs'],
  ['learn-1', 3, 'word', [3], [3], [3], [3], 'Sound a word · 1', 'Hear the three sounds'],
  ['learn-2', 3, 'word', [3], [3], [3], [3], 'Sound a word · 2', 'Hear the three sounds'],
  ['learn-3', 3, 'word', [3], [3], [3], [3], 'Sound a word · 3', 'Hear the three sounds'],
  ['learn-4', 3, 'word', [3], [3], [3], [3], 'Sound a word · 4', 'Hear the three sounds'],
  ['learn-5', 3, 'word', [3], [3], [3], [3], 'Sound a word · 5', 'Hear the three sounds'],
  ['learn-6', 3, 'word', [3], [3], [3], [3], 'Sound a word · 6', 'Hear the three sounds'],
  ['learn-7', 3, 'word', [3], [3], [3], [3], 'Sound a word · 7', 'Hear the three sounds'],
  ['learn-8', 3, 'word', [3], [3], [3], [3], 'Sound a word · 8', 'Hear the three sounds'],
];

describe('3D Shell Song levels', () => {
  it('are exactly the 56 levels of the spec table, in order', () => {
    expect(song3DLevels.map(l => [l.id, l.shells, l.kind, l.units, l.helperUnits, l.taps, l.helperTaps, l.name, l.goals[0]])).toEqual(SPEC);
    expect(song3DLevels.map(l => l.id)).toEqual(allLevelIds);
  });

  it('carry rulesVersion 3, world and index on every level', () => {
    for (const l of song3DLevels) {
      expect(l.rulesVersion, l.id).toBe(3);
      expect(`${l.world}-${l.index}`).toBe(l.id);
    }
  });

  it('give every level exactly three goal lines', () => {
    for (const l of song3DLevels)
      expect(l.goals, l.id).toEqual(l.world === 'learn' ? ['Hear the three sounds', 'Tap them in order', "Pick the word's picture"] : [SPEC.find(r => r[0] === l.id)![8], 'Finish with 1 slip or fewer', 'Finish with no slips']);
  });

  it('keep every 2D level name but World 5\'s', () => {
    for (const l of song3DLevels) {
      const twoD = songLevels.find(s => s.id === l.id)!.name;
      if (l.world === 'w5') expect(twoD, l.id).not.toBe(l.name);
      else expect(l.name, l.id).toBe(twoD);
    }
  });

  it('give Sound a Word today\'s eight words, one a level, and no word to a world level', () => {
    for (const l of song3DLevels) expect(l.word, l.id).toBe(l.world === 'learn' ? songWords[l.index - 1] : undefined);
    expect(new Set(song3DLevels.flatMap(l => (l.word ? [l.word] : []))).size).toBe(8);
  });

  it('set Free Play to 4 shells, a growing song from 2 notes, a 24-note window (23 with Helper) and 3 hearts (5 with Helper)', () => {
    expect(song3DFreePlay).toEqual({ shells: 4, kind: 'growing', startUnits: 2, window: 24, helperWindow: 23, hearts: 3, helperHearts: 5 });
  });

  it('build the rules a round carries from its level', () => {
    expect(song3DRules('endless')).toEqual({ mode: 'free', shells: 4, kind: 'growing' });
    expect(song3DRules(song3DLevel('w1-1'))).toEqual({ mode: 'level', shells: 3, kind: 'growing', units: [2, 3] });
    expect(song3DRules(song3DLevel('w4-5'))).toEqual({ mode: 'level', shells: 6, kind: 'response', units: [3, 4, 5, 5] });
    expect(song3DRules(song3DLevel('w5-8'))).toEqual({ mode: 'level', shells: 6, kind: 'twins', units: [2, 3, 4, 5] });
    expect(song3DRules(song3DLevel('learn-3'))).toEqual({ mode: 'word', shells: 3, kind: 'word', units: [3], word: songWords[2] });
    expect(() => song3DLevel('w7-1' as never)).toThrow(RangeError);
  });
});
