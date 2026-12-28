/**
 * SS1.16 (issue #615): Shell Song's own entry wrapper, `"shell-song": withSong3D({ … })`, against the four own-entry
 * wrapper rules and the hub's slot conditions:
 * - (a) with `SONG_3D` empty, the entry is today's exact 2D entry unchanged (`===`), and `plays.tsx`'s 2D entry text is
 *   unchanged byte for byte;
 * - (b) every swapped field (`Board`, `levels`, `level`, `goal`, `helperDetail`, `helperDetailInFreePlay`, `headerMode`,
 *   `ownWeather`, `PauseExtra`, `onMap`, `quietDuringPlay`, `heroWithIslander`) decides by level, verified with mixed
 *   switches;
 * - (c) nothing in the wiring runs when it loads, and loading `plays.tsx` loads no store, UI kit, three, GL stage,
 *   board or Pause part until the first 3D round;
 * - (d) only existing `ArcadePlay` fields, read against the `ArcadePlay` type itself: no `lockUpright`, no
 *   `lockSideways`, no `edgeToEdge`, and `headerMode` never returns `"hidden"`.
 * Also unit-tests `meter.ts` (frame tally, 33 ms threshold, 59.6 s rounding, pause chain break, screen vs JS timing).
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type React from 'react';
import ts from 'typescript';
import { describe, expect, it, vi } from 'vitest';
import { SONG_3D } from '../src/arcade/games/shell-song/play/choose';
import { withSong3D } from '../src/arcade/games/shell-song/play/entry';
import {
  describeSong3DTally,
  emptySong3DTally,
  resetSong3DTally,
  showSong3DFrameMeter,
  SONG3D_RESUME_MS,
  SONG3D_SLOW_MS,
  Song3DFrameClock,
  song3DTally,
  tallySong3DFrame,
} from '../src/arcade/games/shell-song/play/meter';
import {
  SONG2D_HELPER_DEFAULT,
  SONG2D_HELPER_FREE_PLAY,
  SONG3D_CLEARED_TITLE,
  SONG3D_GOAL_SHORE,
  SONG3D_HELPER_FREE_PLAY,
  SONG3D_HELPER_WORLDS,
} from '../src/arcade/games/shell-song/play/words';
import { song3DLevel } from '../src/arcade/games/shell-song/song/levels3d';
import { songLevel, songLevels } from '../src/arcade/games/shell-song/engine';
import type { ArcadeBoardProps, ArcadePlay } from '../src/arcade/plays';
import type { ArcadeLevel } from '../src/arcade/types';
import { edgesOf } from './helpers/import-graph';

// Let the AST assertion report a planted eager import before React Native can load.
vi.mock('../src/arcade/games/shell-song/play/ShowMe', () => ({ SongLesson: () => null }));

const PLAY = 'src/arcade/games/shell-song/play';
const pauseOf = (p: ArcadePlay, level: ArcadeLevel | 'endless') =>
  (p.PauseExtra as (props: { level: ArcadeLevel | 'endless' }) => React.ReactElement | null)({ level });
const all = [...songLevels, 'endless' as const];
const idOf = (l: ArcadeLevel | 'endless') => (l === 'endless' ? l : l.id);
/** The 2D entry exactly as `plays.tsx` gives it to `withSong3D` on `program/4.0` at f3fa34e3 (sha-256). */
const ENTRY_AT_F3FA34E3 = '7acb1a2ec4cd3379f672f50a6b604a9669b2a8b69e089adfd0b88e91bf3bd36b';

/** A stand-in 2D entry with distinct sentinel values, and stand-in 3D parts that record what they were asked to draw. */
function parts() {
  const drawn: string[] = [];
  const Board2D = (p: ArcadeBoardProps) => { drawn.push(`2d:${idOf(p.level)}`); return null as never; };
  const Board3D = (p: ArcadeBoardProps) => { drawn.push(`3d:${idOf(p.level)}`); return null as never; };
  const Pause3D = () => null;
  const entry: ArcadePlay = {
    levels: songLevels,
    level: songLevel,
    speech: learning => (learning ? 'arcade-song-word' : 'arcade-song-intro'),
    goal: level => (level !== 'endless' && level.world === 'learn' ? '2d-learn-goal' : '2d-shore-goal'),
    clearedTitle: SONG3D_CLEARED_TITLE,
    learningSkill: () => null,
    Board: Board2D,
  };
  return { drawn, entry, Board2D, Board3D, Pause3D };
}

describe('(a) with SONG_3D empty, today\'s exact 2D entry unchanged (real withSong3D, no stubs)', () => {
  it('plays.tsx gives withSong3D f3fa34e3\'s exact 2D entry, byte for byte, and Phase 1 enables only World 1 and Free Play', () => {
    expect([...SONG_3D]).toEqual(['w1', 'endless']);
    const plays = readFileSync('src/arcade/plays.tsx', 'utf8');
    const at = plays.indexOf('"shell-song": withSong3D({');
    const end = plays.indexOf('}),\n  "canoe-cargo"', at);
    expect(at).toBeGreaterThan(0);
    expect(end).toBeGreaterThan(at);
    const text = plays.slice(at + '"shell-song": withSong3D('.length, end + 1);
    expect(createHash('sha256').update(text).digest('hex')).toBe(ENTRY_AT_F3FA34E3);
  });

  it('returns the exact same object reference with identical keys and values, with an explicit empty switch', () => {
    const { entry, Board3D, Pause3D } = parts();
    for (const wrapped of [
      withSong3D(entry, { on: new Set() }),
      withSong3D(entry, { on: new Set(), Board3D, Pause3D }),
    ]) {
      expect(wrapped).toBe(entry);
      expect(Object.keys(wrapped).sort()).toEqual(Object.keys(entry).sort());
      for (const k of Object.keys(entry) as (keyof ArcadePlay)[]) expect(wrapped[k], k).toBe(entry[k]);
    }
  });
});

describe('(b) every swapped field decides by level (mixed switch)', () => {
  it('gates all 40 later cards, names, Helper and speech on each individual world', () => {
    const { entry } = parts();
    const worlds = ['w2', 'w3', 'w4', 'w5', 'w6'] as const;
    for (const on of worlds) {
      const mixed = withSong3D(entry, { on: new Set([on]) });
      const helper = mixed.helperDetail as (learning: boolean, level: ArcadeLevel) => string;
      for (const flat of songLevels) {
        const level = mixed.level(flat.id);
        expect(mixed.levels.find(l => l.id === flat.id)).toBe(level);
        if (flat.world !== on) {
          expect(level, flat.id).toBe(flat);
          expect(helper(false, level), flat.id).toBe(SONG2D_HELPER_DEFAULT);
          continue;
        }
        const goal = on === 'w2' ? 'Repeat 3 growing songs'
          : on === 'w4' ? 'Echo 4 new songs'
            : on === 'w5' ? `Echo ${flat.index === 8 ? 4 : 3} songs that repeat`
              : `Repeat ${on === 'w6' && flat.index > 4 ? 5 : 4} growing songs`;
        expect(level.goals, flat.id).toEqual([goal, 'Finish with 1 slip or fewer', 'Finish with no slips']);
        const name = on === 'w5' ? `Songs that repeat · ${flat.index}` : flat.name;
        expect(level.name, flat.id).toBe(name.replace(' · ', '\u00a0·\u00a0'));
        expect(level.world, flat.id).toBe(flat.world);
        expect(helper(false, level), flat.id).toBe('Shorter, slower songs and a longer look at the right shell. Same stars.');
        expect(mixed.startSpeech?.(false, false, level), flat.id).toBe('arcade-song-start-3d');
        expect(mixed.speech(false, false, level), flat.id).toBe('arcade-song-intro-3d');
      }
    }
  });

  it('World 1 on and every other world off: board, cards, controls, lesson and speech', () => {
    const { entry, drawn, Board3D, Pause3D } = parts();
    const mixed = withSong3D(entry, { on: new Set(['w1']), Board3D, Pause3D });
    const helper = mixed.helperDetail as (learning: boolean, at?: ArcadeLevel | 'endless') => string;
    for (const level of all) {
      const id = idOf(level), on = level !== 'endless' && level.world === 'w1';
      mixed.Board({ level } as ArcadeBoardProps);
      expect(drawn.at(-1), id).toBe(`${on ? '3d' : '2d'}:${id}`);
      expect(mixed.headerMode!(level, { width: 393, height: 852, players: 1 }), id).toBe(on ? 'controls' : undefined);
      expect(mixed.headerMode!(level, { width: 852, height: 393, players: 2 }), id).toBe(on ? 'controls' : undefined);
      expect(mixed.ownWeather!(level), id).toBe(on);
      expect(mixed.quietDuringPlay!(level), id).toBe(on);
      expect(mixed.heroWithIslander!(level === 'endless' ? level : level.world), id).toBe(on);
      const learning = level !== 'endless' && level.world === 'learn';
      const speech2D = entry.speech(learning, false, level);
      expect(mixed.ownLesson?.(level), id).toBe(on);
      expect(mixed.speech(learning, false, level), id).toBe(on ? 'arcade-song-intro-3d' : speech2D);
      expect(mixed.startSpeech?.(learning, false, level), id).toBe(on ? 'arcade-song-start-3d' : speech2D);
      const pause = pauseOf(mixed, level);
      expect(pause?.type ?? null, id).toBe(on ? Pause3D : null);
      if (level === 'endless') {
        expect(mixed.goal!(level, false), id).toBe('2d-shore-goal');
        expect(helper(false, level), id).toBe(SONG2D_HELPER_FREE_PLAY);
        continue;
      }
      const shown = mixed.level(level.id), listed = mixed.levels.find(l => l.id === level.id)!;
      if (on) {
        expect(shown, id).toBe(song3DLevel(level.id));
        expect(listed, id).toBe(song3DLevel(level.id));
        const songs = level.index <= 4 ? 2 : 3;
        expect(shown.goals, id).toEqual([`Repeat ${songs} growing songs`, 'Finish with 1 slip or fewer', 'Finish with no slips']);
        expect({ id: shown.id, world: shown.world, index: shown.index, name: shown.name }, id)
          .toEqual({ id: level.id, world: level.world, index: level.index, name: level.name.replace(' · ', '\u00a0·\u00a0') });
        expect(mixed.goal!(level, false), id).toBe(SONG3D_GOAL_SHORE);
        expect(helper(false, level), id).toBe(SONG3D_HELPER_WORLDS);
      } else {
        expect(shown, id).toBe(level);
        expect(listed, id).toBe(level);
        expect(mixed.goal!(level, false), id).toBe(level.world === 'learn' ? '2d-learn-goal' : '2d-shore-goal');
        expect(helper(level.world === 'learn', level), id).toBe(SONG2D_HELPER_DEFAULT);
      }
    }
    expect(mixed.levels.map(l => l.id)).toEqual(songLevels.map(l => l.id));
    expect(mixed.helperDetailInFreePlay).toBe(true);
    expect(helper(false)).toBe(SONG2D_HELPER_DEFAULT);
    // Unswapped fields stay exact.
    for (const k of ['clearedTitle', 'learningSkill'] as const) expect(mixed[k], k).toBe(entry[k]);
    expect(mixed.clearedTitle).toBe('A song worth sharing');
  });

  it('World 1 and Free Play on: Free Play gets 3D board, controls bar, weather, Pause, quiet, pictures and Free Play Helper copy', () => {
    const { entry, drawn, Board3D, Pause3D } = parts();
    const checkpoint = withSong3D(entry, { on: new Set(['w1', 'endless']), Board3D, Pause3D });
    const helper = checkpoint.helperDetail as (learning: boolean, at?: ArcadeLevel | 'endless') => string;
    checkpoint.Board({ level: 'endless' } as ArcadeBoardProps);
    expect(drawn.at(-1)).toBe('3d:endless');
    expect(checkpoint.headerMode!('endless', { width: 393, height: 852, players: 1 })).toBe('controls');
    expect(checkpoint.ownWeather!('endless')).toBe(true);
    expect(checkpoint.quietDuringPlay!('endless')).toBe(true);
    expect(checkpoint.heroWithIslander!('endless')).toBe(true);
    expect(pauseOf(checkpoint, 'endless')!.type).toBe(Pause3D);
    expect(checkpoint.goal!('endless', false)).toBe(SONG3D_GOAL_SHORE);
    expect(helper(false, 'endless')).toBe(SONG3D_HELPER_FREE_PLAY);
    // World 2 stays 2D.
    checkpoint.Board({ level: songLevel('w2-1') } as unknown as ArcadeBoardProps);
    expect(drawn.at(-1)).toBe('2d:w2-1');
    expect(pauseOf(checkpoint, songLevel('w2-1'))).toBeNull();
    expect(checkpoint.level('w2-1')).toBe(songLevel('w2-1'));
    expect(helper(false, songLevel('w2-1'))).toBe(SONG2D_HELPER_DEFAULT);
  });

  it('uses one switch for every Sound a Word field', () => {
    const { entry, drawn, Board3D, Pause3D } = parts();
    const mixed = withSong3D(entry, { on: new Set(['w2', 'learn']), Board3D, Pause3D });
    const helper = mixed.helperDetail as (learning: boolean, at?: ArcadeLevel | 'endless') => string;
    const learn1 = songLevel('learn-1');
    mixed.Board({ level: learn1 } as unknown as ArcadeBoardProps);
    expect(drawn.at(-1)).toBe('3d:learn-1');
    expect(mixed.headerMode!(learn1, { width: 393, height: 852, players: 1 })).toBe('controls');
    expect(mixed.ownWeather!(learn1)).toBe(true);
    expect(mixed.quietDuringPlay!(learn1)).toBe(true);
    expect(mixed.heroWithIslander!('learn')).toBe(true);
    expect(pauseOf(mixed, learn1)).not.toBeNull();
    expect(mixed.level('learn-1')).toBe(song3DLevel('learn-1'));
    expect(mixed.levels.find(l => l.id === 'learn-1')).toBe(song3DLevel('learn-1'));
    expect(mixed.goal!(learn1, false)).toBe('Hear the sounds. Find their picture.');
    expect(helper(true, learn1)).toBe('The next shell glows. Same stars.');
    // Meanwhile w2-1 plays 3D, and `levels` is cached across reads for the same switch.
    mixed.Board({ level: songLevel('w2-1') } as unknown as ArcadeBoardProps);
    expect(drawn.at(-1)).toBe('3d:w2-1');
    expect(mixed.heroWithIslander!('w2')).toBe(true);
    expect(mixed.levels).toBe(mixed.levels);
  });

  it('onMap resets Shell Song\'s frame tally and still calls the entry\'s own onMap', () => {
    const { entry, Board3D } = parts(), own = vi.fn();
    const wrapped = withSong3D({ ...entry, onMap: own }, { on: new Set(['w1']), Board3D });
    song3DTally().frames = 14;
    wrapped.onMap!();
    expect(song3DTally().frames).toBe(0);
    expect(own).toHaveBeenCalledTimes(1);
    resetSong3DTally();
  });
});

describe('(c) zero import side effects and light loading from plays.tsx', () => {
  it('the entry, 3D round wrappers, Pause part and pure modules declare only imports, types, functions, classes and constants', () => {
    const declaration = /^(import |export type |type |export const [\w$]+(?::[^=]+)? = |const [\w$]+(?::[^=]+)? = |let [\w$]+(?::[^=]+)? = |export function |function |export class |class |export \{ )/;
    for (const file of ['entry.tsx', 'Round3D.tsx', 'RoundBoard.tsx', 'PauseExtra.tsx', 'PauseMeter.tsx', 'words.ts', 'meter.ts', 'choose.ts', 'dare.ts', 'whole.ts']) {
      const src = readFileSync(`${PLAY}/${file}`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
      const top = src.split('\n').filter(l => l.length && !/^\s/.test(l) && !/^[})\]]/.test(l));
      for (const line of top) expect(line, `${file}: ${line}`).toMatch(declaration);
      for (const line of top.filter(l => /^(export )?(const|let) /.test(l))) {
        expect(line, `${file}: ${line}`).toMatch(/= (\(|\{|"|'|`|\d|-|new (Set|Map)(<[^>]*>)?\(|React\.lazy\(\(\) => import\(|emptySong3DTally\(\)|\[)/);
      }
    }
  });

  /** AST-based classification: only `import(...)` call expressions count as dynamic; `require(...)` is static. */
  const runtimeEdgeKinds = (file: string) => {
    const tree = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
    const staticSpecs: string[] = [], dynamicSpecs: string[] = [];
    const visit = (n: ts.Node) => {
      if (ts.isImportDeclaration(n) && ts.isStringLiteralLike(n.moduleSpecifier)) {
        const clause = n.importClause, named = clause?.namedBindings;
        const allTypes = !!clause && (clause.isTypeOnly || (!clause.name && !!named && ts.isNamedImports(named) && named.elements.length > 0 && named.elements.every(e => e.isTypeOnly)));
        if (!allTypes) staticSpecs.push(n.moduleSpecifier.text);
      } else if (ts.isExportDeclaration(n) && n.moduleSpecifier && ts.isStringLiteralLike(n.moduleSpecifier)) {
        const named = n.exportClause;
        const allTypes = n.isTypeOnly || (!!named && ts.isNamedExports(named) && named.elements.length > 0 && named.elements.every(e => e.isTypeOnly));
        if (!allTypes) staticSpecs.push(n.moduleSpecifier.text);
      } else if (ts.isImportEqualsDeclaration(n) && ts.isExternalModuleReference(n.moduleReference) && ts.isStringLiteralLike(n.moduleReference.expression)) {
        if (!n.isTypeOnly) staticSpecs.push(n.moduleReference.expression.text);
      } else if (ts.isCallExpression(n) && n.arguments[0] && ts.isStringLiteralLike(n.arguments[0])) {
        if (n.expression.kind === ts.SyntaxKind.ImportKeyword) dynamicSpecs.push(n.arguments[0].text);
        else if (ts.isIdentifier(n.expression) && n.expression.text === 'require') staticSpecs.push(n.arguments[0].text);
      }
      ts.forEachChild(n, visit);
    };
    visit(tree);
    return { staticSpecs, dynamicSpecs };
  };
  const staticSpecs = (file: string) => runtimeEdgeKinds(file).staticSpecs;
  const loadedWith = (from: string): Set<string> => {
    const seen = new Set<string>([from]), queue = [from];
    for (let i = 0; i < queue.length; i++) {
      const eager = new Set(staticSpecs(queue[i]));
      for (const e of edgesOf('.', queue[i])) {
        if (!e.to || e.typeOnly || seen.has(e.to) || !eager.has(e.spec)) continue;
        seen.add(e.to); queue.push(e.to);
      }
    }
    return seen;
  };

  it('the registry wrapper has only the switch as an eager dependency', () => {
    const file = `${PLAY}/whole.ts`;
    expect(staticSpecs(file)).toEqual(['./choose']);
    expect([...loadedWith(file)].sort()).toEqual([`${PLAY}/choose.ts`, file]);
  });

  it('Round3D.tsx loads React and the round-cover context eagerly and the rest lazily', () => {
    const { staticSpecs: eager, dynamicSpecs: lazy } = runtimeEdgeKinds(`${PLAY}/Round3D.tsx`);
    expect(eager.sort()).toEqual(['../../../kit3d/firstFrame', 'react']);
    expect(lazy.sort()).toEqual(['./PauseExtra', './RoundBoard', './ShowMe']);
    const loaded = [...loadedWith(`${PLAY}/Round3D.tsx`)].map(f => path.normalize(f));
    const firstFrame = 'src/arcade/kit3d/firstFrame.ts';
    expect(loaded).toEqual([path.normalize(`${PLAY}/Round3D.tsx`), path.normalize(firstFrame)]);
    expect(runtimeEdgeKinds(firstFrame)).toEqual({ staticSpecs: ['react'], dynamicSpecs: [] });
  });

  it('entry.tsx statically loads no store, UI kit, three, expo-gl, expo-constants, GLStage, Stage3D, Board3D, PauseExtra or proved.ts', () => {
    const loaded = [...loadedWith(`${PLAY}/entry.tsx`)].map(f => path.normalize(f));
    expect(loaded).toContain(path.normalize(`${PLAY}/choose.ts`));
    expect(loaded).toContain(path.normalize(`${PLAY}/Round3D.tsx`));
    for (const f of loaded) {
      // `levels3d.ts` takes only `songWords` from `engine.ts` (already statically imported by `plays.tsx`);
      // no Store, storage, UI kit, scene, GL stage, 3D board, Pause part or proved seeds load at import.
      expect(f, `entry.tsx loads ${f}`).not.toMatch(/src\/state\/(?:Store|storage|profiles|validation|reefRecord)|src\/components\/|\/scene\/|GLStage|proved\.ts$|shell-song\/play\/(?:RoundBoard|Board3D|PauseExtra|PauseMeter|Buttons|ShowMe|lesson|Surface[\w.]*|run|a11y|keys|band|layout|gesture|touch|WordPictureCards|wordPictures)\.tsx?$/);
      for (const spec of staticSpecs(f)) expect(spec, `${f} imports ${spec}`).not.toMatch(/^(?:three|expo-gl|expo-constants|react-native)(?:\/|$)/);
    }
  });
});

describe('(d) only existing ArcadePlay fields, no holds and never "hidden"', () => {
  it('checks every key against ArcadePlay in plays.tsx, with no lockUpright, lockSideways, edgeToEdge or "hidden"', () => {
    const plays = readFileSync('src/arcade/plays.tsx', 'utf8');
    const body = plays.slice(plays.indexOf('export type ArcadePlay = {'), plays.indexOf('\n};', plays.indexOf('export type ArcadePlay = {')));
    const declared = new Set([...body.matchAll(/^ {2}(?:get )?([A-Za-z]\w*)\??[:(]/gm)].map(m => m[1]));
    const { entry, Board3D, Pause3D } = parts();
    const allowed = [
      'Board', 'levels', 'level', 'goal', 'headerMode', 'ownWeather',
      'PauseExtra', 'onMap', 'helperDetail', 'helperDetailInFreePlay', 'quietDuringPlay', 'heroWithIslander',
      'Teach', 'ownLesson', 'teachingDetail', 'speech', 'startSpeech',
    ];
    for (const on of [new Set<'w1' | 'endless'>(['w1', 'endless']), new Set<'w1'>(['w1']), new Set<never>()]) {
      const wrapped = withSong3D(entry, { on, Board3D, Pause3D });
      for (const k of Object.keys(wrapped)) expect(declared.has(k), k).toBe(true);
      const swapped = Object.keys(wrapped).filter(k => (wrapped as Record<string, unknown>)[k] !== (entry as Record<string, unknown>)[k]);
      for (const k of swapped) expect(allowed, k).toContain(k);
      expect(wrapped).not.toHaveProperty('edgeToEdge');
      expect(wrapped).not.toHaveProperty('lockUpright');
      expect(wrapped).not.toHaveProperty('lockSideways');
      if (wrapped.headerMode) {
        for (const lvl of all) for (const [width, height] of [[320, 568], [393, 852], [852, 393], [820, 1180], [1180, 820]]) for (const players of [1, 2] as const) {
          expect(wrapped.headerMode(lvl, { width, height, players })).not.toBe('hidden');
        }
      }
    }
  });
});

describe('SongPauseMeter frame tally (meter.ts)', () => {
  it('counts frames > 33 ms, ignores gaps > 1000 ms, breaks chains on pause and formats 59.6 s as 1 min 0 s', () => {
    const t = emptySong3DTally();
    tallySong3DFrame(t, 16);
    tallySong3DFrame(t, SONG3D_SLOW_MS);
    tallySong3DFrame(t, SONG3D_SLOW_MS + 1);
    tallySong3DFrame(t, SONG3D_RESUME_MS + 1);
    tallySong3DFrame(t, 0);
    tallySong3DFrame(t, NaN);
    expect(t).toEqual({ frames: 3, slow: 1, ms: 83 });
    expect(describeSong3DTally({ frames: 100, slow: 1, ms: 59_600 }).text).toBe('1 min 0 s measured · 1.0% of frames slower than 33 ms (JS timing)');
    expect(describeSong3DTally({ frames: 100, slow: 1, ms: 59_600, screen: true }).text).toBe('1 min 0 s measured · 1.0% of frames slower than 33 ms (screen)');
    expect(showSong3DFrameMeter({ extra: { lagoonMeasurement: true } })).toBe(true);
    expect(showSong3DFrameMeter({ extra: { lagoonMeasurement: false } })).toBe(false);
    expect(showSong3DFrameMeter(null)).toBe(false);

    const clock = new Song3DFrameClock(), tally = emptySong3DTally();
    clock.frame(100, true, tally);
    clock.frame(116, true, tally);
    clock.frame(160, true, tally);
    clock.frame(200, false, tally); // pause breaks the chain
    clock.frame(250, true, tally); // first frame after resume sets baseline only
    clock.frame(266, true, tally);
    expect(tally).toEqual({ frames: 3, slow: 1, ms: 16 + 44 + 16 });
  });
});

describe('SS1.16 review 2 NIT-B: the listen-only rule against the dare table', () => {
  it('picks out exactly Shell Song\'s listen-only dares, and nothing near them', async () => {
    const { arcadeDares, daresFor } = await import('../src/arcade/dares');
    const { isSong3DListenOnlyDare } = await import('../src/arcade/games/shell-song/play/dare');
    const listenOnly = arcadeDares.filter(isSong3DListenOnlyDare).map(d => d.slot).sort((a, b) => a - b);
    expect(listenOnly).toEqual([daresFor('shell-song', 'w1-6')[0].slot, daresFor('shell-song', 'w3-6')[0].slot].sort((a, b) => a - b));
    const w16 = daresFor('shell-song', 'w1-6')[0];
    expect(isSong3DListenOnlyDare({ ...w16, value: 1 })).toBe(false);
    expect(isSong3DListenOnlyDare({ ...w16, at: 'least' })).toBe(false);
    expect(isSong3DListenOnlyDare({ ...w16, fact: 'fish' })).toBe(false);
    expect(isSong3DListenOnlyDare(undefined)).toBe(false);
  });
});
