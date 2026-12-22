/**
 * PP1.17: Palm Patrol's one arcade entry. The product owner accepted the full 3D game in the gate build, so the old
 * 2D game, its board, engine, certified pools and the `PALM_3D` switch are gone: every world, Number Grove and
 * Endless play the 3D grove from the bot's proved seeds, with their own cards, goals, lessons, words, headers,
 * notes and Pause meter. These are the checks the switch's file made of the shipped game (PP1.06 to PP1.16),
 * kept for the one entry there is now, read against the 3D game's own modules and words.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import ts from 'typescript';
import React, { Suspense } from 'react';
import { act, create } from 'react-test-renderer';
import { describe, expect, it, vi } from 'vitest';

vi.mock('react-native', () => ({ View: 'View' }));
vi.mock('../src/arcade/games/reef-builder/View', () => ({ ReefBoard: () => null }));
vi.mock('../src/arcade/games/shell-song/View', () => ({ SongBoard: () => null }));
vi.mock('../src/arcade/games/canoe-cargo/Art', () => ({ CargoScene: () => null }));
vi.mock('../src/arcade/games/canoe-cargo/View', () => ({ CargoBoard: () => null }));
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
vi.mock('../src/arcade/action/Art', () => ({ Scene: function Scene() { return null; } }));
vi.mock('../src/arcade/action/Teaching', () => ({ Demo: function Demo() { return null; }, actionInstruction: () => 'Beach' }));
vi.mock('../src/arcade/action/Playfield', () => ({ BeachBoard: function BeachBoard() { return null; } }));
vi.mock('../src/arcade/games/palm-patrol/play/Board', () => ({ PatrolBoard: function PatrolBoard() { return null; } }));
vi.mock('../src/arcade/games/palm-patrol/play/PauseMeter', () => ({ PalmPauseMeter: function PalmPauseMeter() { return null; } }));
vi.mock('../src/arcade/games/palm-patrol/play/GroveBoard', () => ({ NumberGroveBoard: function NumberGroveBoard() { return null; } }));

const { arcadePlays } = await import('../src/arcade/plays');
const entry = await import('../src/arcade/games/palm-patrol/play/entry');
const { PatrolBoard3D, PalmPauseMeter3D, NumberGroveBoard3D, PalmLesson3D } = entry;
const grove3D = await import('../src/arcade/games/palm-patrol/play/numberGrove');
const { groveLevel, groveLevels } = await import('../src/arcade/games/palm-patrol/patrol/numberGrove');
const { provedGrove } = await import('../src/arcade/games/palm-patrol/patrol/numberGroveProved');
const { NumberGroveBoard } = await import('../src/arcade/games/palm-patrol/play/GroveBoard');
const { provedPatrol } = await import('../src/arcade/games/palm-patrol/patrol/proved');
const { patrolLevel, patrolLevels } = await import('../src/arcade/games/palm-patrol/patrol/levels');
const { patrolServedSeed, provedPool } = await import('../src/arcade/games/palm-patrol/play/seeds');
const { PatrolBoard } = await import('../src/arcade/games/palm-patrol/play/Board');
const { PalmPauseMeter } = await import('../src/arcade/games/palm-patrol/play/PauseMeter');
const { resetPalmTally } = await import('../src/arcade/games/palm-patrol/play/meter');
const { palmWorldNote } = await import('../src/arcade/games/palm-patrol/play/notes');
const words = await import('../src/arcade/games/palm-patrol/play/words');
const { groveFraming } = await import('../src/arcade/games/palm-patrol/three/view');
const { patrolTones } = await import('../src/arcade/games/palm-patrol/play/reactions');
const { palmWorlds } = await import('../src/arcade/registry');
const { Scene: ActionScene } = await import('../src/arcade/action/Art');

type El = { type: unknown; props: Record<string, unknown> };
/** The lazily loaded 3D component inside the Suspense boundary the entry wraps it in. */
function lazy3D(el: unknown, component: unknown) {
  const outer = el as El;
  expect(outer.type).toBe(Suspense);
  expect(outer.props.fallback).toBeNull();
  const inner = outer.props.children as El;
  expect(inner.type).toBe(component);
  return inner;
}
const shipped = arcadePlays['palm-patrol'];
type Entry = typeof shipped;
const call = (c: unknown, p: Record<string, unknown>) => (c as (p: Record<string, unknown>) => El)(p);
const helperOf = (e: Entry) => e.helperDetail as (learning: boolean, level?: unknown) => string;
const props = (level: unknown, over: Record<string, unknown> = {}) => ({
  level, seed: 12345, helper: false, active: true, outfit: 'sunhat', onResult: vi.fn(), onEnd: vi.fn(), onTone: () => {}, onSay: () => false, debug: false,
  width: 390, height: 700, overlayTop: 48, family: { mode: 'solo', strength: 'gentle', names: ['Tavi', 'Bibi'] }, scores: [], ...over,
});
const PHONE = { width: 390, height: 844, players: 1 as const };
const SHORT = { width: 667, height: 375, players: 1 as const };
const ARCADE_WORLDS = ['w1', 'w2', 'w3', 'w4', 'w5', 'w6'] as const;
/** The level names the game has always had (spec: "Kept unchanged"), by value. */
const NAMES = ['Marching visitors', 'Husk toss', 'Leafy shelter', 'Quick nets', 'Grove keepers', 'Swoop & scoop', 'Palm party', 'The crowned visitor'];
const GROVE_NAMES = ['Little sums', 'One more', 'Make five', 'Take away', 'Make ten', 'Double up', 'Ten and more', 'Math grove'];

/** Every field `ArcadePlay` declares, read from its type in plays.tsx. */
function arcadePlayFields() {
  const src = readFileSync('src/arcade/plays.tsx', 'utf8');
  const body = src.slice(src.indexOf('export type ArcadePlay = {'), src.indexOf('\n};', src.indexOf('export type ArcadePlay = {')));
  return new Set([...body.matchAll(/^ {2}([A-Za-z]+)\??:/gm)].map(m => m[1]));
}

describe('one entry, as it ships', () => {
  it('is the 3D entry in plays.tsx, with no switch left anywhere in the app', () => {
    const plays = readFileSync('src/arcade/plays.tsx', 'utf8');
    expect(plays).toMatch(/"palm-patrol": palmPlay\(\{/);
    expect(plays).not.toMatch(/withPalm3D|PalmBoard|palm-patrol\/engine|palm-patrol\/play\/(switch|choose)/);
    for (const f of ['play/switch.ts', 'play/choose.ts', 'engine.ts', 'certified.ts', 'illustrated.ts']) expect(existsSync(`src/arcade/games/palm-patrol/${f}`), f).toBe(false);
    for (const dir of ['src', 'scripts']) {
      const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(`${d}/${e.name}`) : [`${d}/${e.name}`]));
      for (const f of walk(dir).filter(f => /\.(ts|tsx|mjs)$/.test(f))) expect(readFileSync(f, 'utf8'), f).not.toMatch(/\bPALM_3D\b|playsPalm3D|palm3DLevel/);
    }
  });

  it('sets only fields ArcadePlay has, and the arcade\'s own title, backdrop and learning credit', () => {
    const fields = arcadePlayFields();
    for (const k of Object.keys(shipped)) expect(fields.has(k), k).toBe(true);
    expect(Object.keys(shipped).sort()).toEqual(['Board', 'PauseExtra', 'Scene', 'Teach', 'clearedTitle', 'goal', 'headerMode', 'helperDetail', 'helperDetailInFreePlay', 'heroWithIslander',
      'learningSkill', 'level', 'levels', 'onMap', 'speech', 'teachingDetail', 'worldNote']);
    for (const k of ['startSpeech', 'islanderAlone', 'familyMatch'] as const) expect(shipped[k], k).toBeUndefined();
    expect(shipped.clearedTitle).toBe('Happy palms!');
    const scene = call(shipped.Scene, { game: 'palm-patrol', world: 'w2', active: true });
    expect(scene.type).toBe(ActionScene);
    expect(scene.props).toEqual({ palm: true, game: 'palm-patrol', world: 'w2', active: true });
    for (const level of shipped.levels) expect(shipped.learningSkill(level)?.skill, level.id).toBe(level.index === 4 || level.index >= 7 ? 'num.subtract-within-20' : 'num.add-within-20');
  });

  it('keeps every level id and name, and Number Grove\'s fact counts and goals, by value', () => {
    expect(shipped.levels.map(l => l.id)).toEqual([...ARCADE_WORLDS.flatMap(w => NAMES.map((_, i) => `${w}-${i + 1}`)), ...GROVE_NAMES.map((_, i) => `learn-${i + 1}`)]);
    for (const level of shipped.levels) {
      expect(shipped.level(level.id), level.id).toBe(level);
      expect(level.name, level.id).toBe(level.world === 'learn' ? GROVE_NAMES[level.index - 1] : NAMES[level.index - 1]);
    }
    for (const level of groveLevels) {
      const facts = [3, 3, 4, 4, 4, 5, 5, 5][level.index - 1];
      expect(level.facts, level.id).toBe(facts);
      expect(level.goals, level.id).toEqual([`Match ${facts} math facts`, 'At most 1 wrong answer', 'Every answer right first time']);
    }
  });

  it('plays every arcade level, every Number Grove level and Endless in 3D, with their own cards, goals, lessons, headers, notes and meter', () => {
    let arcade = 0, learn = 0;
    for (const level of shipped.levels) {
      const lesson = lazy3D(call(shipped.Teach, { learning: false, together: false, goal: '', onTone: () => {}, outfit: 'sunhat', active: true, level }), PalmLesson3D);
      expect(lazy3D(call(shipped.PauseExtra, { level }), PalmPauseMeter3D).props, level.id).toEqual({ level });
      for (const view of [PHONE, SHORT]) expect(shipped.headerMode!(level, view), level.id).toBe(view === PHONE ? 'controls' : 'side');
      expect(level.goals.join(' '), level.id).not.toMatch(/under \d+ ?s\b|second/);
      expect(shipped.heroWithIslander!(level.world), level.id).toBe(true);
      for (const together of [false, true]) {
        if (level.world === 'learn') expect(shipped.goal!(level, together), level.id).toBe(grove3D.GROVE_GOAL);
        else expect(shipped.goal!(level, together), level.id).toBe(words.PATROL_GOAL);
      }
      if (level.world === 'learn') {
        learn++;
        expect(level, level.id).toBe(groveLevel(level.id));
        lazy3D(shipped.Board(props(level) as never), NumberGroveBoard3D);
        expect(lesson.props, level.id).toEqual({ learning: true, outfit: 'sunhat', active: true });
        for (const learning of [false, true]) expect(shipped.teachingDetail!(learning, false, level), level.id).toBe(words.GROVE_TEACHING);
        expect(helperOf(shipped)(true, level), level.id).toBe(grove3D.GROVE_HELPER);
        expect(shipped.speech(true, false, level), level.id).toBe(words.GROVE_SPEECH);
      } else {
        arcade++;
        expect(level, level.id).toBe(patrolLevel(level.id));
        const board = lazy3D(shipped.Board(props(level) as never), PatrolBoard3D);
        expect(board.props.level, level.id).toBe(level);
        expect(board.props.scenery, level.id).toEqual([level.world]);
        expect(lesson.props, level.id).toEqual({ learning: false, outfit: 'sunhat', active: true });
        for (const learning of [false, true]) expect(shipped.teachingDetail!(learning, false, level), level.id).toBe(words.PATROL_TEACHING);
        expect(helperOf(shipped)(false, level), level.id).toBe(words.PATROL_HELPER);
        for (const together of [false, true]) expect(shipped.speech(false, together, level), level.id).toBe(words.PATROL_SPEECH);
      }
    }
    expect([arcade, learn]).toEqual([48, 8]);
    expect(groveLevels).toHaveLength(8);
    // Endless: the 3D board moving through all six worlds' scenery, its goal, meter, lesson, header and Free Play line.
    const endless = lazy3D(shipped.Board(props('endless') as never), PatrolBoard3D);
    expect(endless.props.level).toBe('endless');
    expect(endless.props.scenery).toEqual(['w1', 'w2', 'w3', 'w4', 'w5', 'w6']);
    expect(shipped.goal!('endless', false)).toBe(words.PATROL_GOAL);
    lazy3D(call(shipped.PauseExtra, { level: 'endless' }), PalmPauseMeter3D);
    expect(lazy3D(call(shipped.Teach, { learning: false, level: 'endless', outfit: 'starlight', active: false }), PalmLesson3D).props).toEqual({ learning: false, outfit: 'starlight', active: false });
    for (const view of [PHONE, SHORT]) expect(shipped.headerMode!('endless', view)).toBe(view === PHONE ? 'controls' : 'side');
    expect(shipped.helperDetailInFreePlay).toBe(true);
    for (const learning of [false, true]) expect(helperOf(shipped)(learning, 'endless')).toBe(words.PATROL_FREE_PLAY_HELPER);
    expect(words.PATROL_FREE_PLAY_HELPER).toMatch(/no level stars/i);
    expect(words.PATROL_FREE_PLAY_HELPER).not.toMatch(/same stars/i);
    expect(shipped.heroWithIslander!('endless')).toBe(true);
    expect(shipped.teachingDetail!(false, false, 'endless')).toBe(words.PATROL_TEACHING);
    expect(shipped.speech(false, false, 'endless')).toBe(words.PATROL_SPEECH);
  });

  it('with no level, speaks, words and teaches the lesson `learning` picks, and gives Helper the shared screen\'s own line', () => {
    expect([words.PATROL_SPEECH, words.GROVE_SPEECH]).toEqual(['arcade-palm-intro-3d', 'arcade-palm-math-3d']);
    for (const together of [false, true]) {
      expect(shipped.speech(false, together)).toBe(words.PATROL_SPEECH);
      expect(shipped.speech(true, together)).toBe(words.GROVE_SPEECH);
      expect(shipped.teachingDetail!(false, together)).toBe(words.PATROL_TEACHING);
      expect(shipped.teachingDetail!(true, together)).toBe(words.GROVE_TEACHING);
    }
    for (const learning of [false, true]) expect(lazy3D(call(shipped.Teach, { learning, outfit: 'island', active: true }), PalmLesson3D).props).toEqual({ learning, outfit: 'island', active: true });
    expect(helperOf(shipped)(false)).toBe(grove3D.SCREEN_HELPER);
    // The shared screen's own line, word for word, which the entry gives back when the screen asks with no level.
    expect(readFileSync('src/arcade/ArcadeScreen.tsx', 'utf8')).toContain(`play.helperDetail ?? "${grove3D.SCREEN_HELPER}"`);
  });

  it('shows each later world\'s 3D note on the level map, and the registry\'s own for Coconut Cove and Number Grove', () => {
    for (const w of ['w2', 'w3', 'w4', 'w5', 'w6'] as const) {
      const note = shipped.worldNote!(w);
      expect(note, w).toBe(palmWorldNote(w));
      expect(note, w).toBeTruthy();
      expect(note, w).not.toBe(palmWorlds.find(x => x.id === w)!.detail);
    }
    for (const w of ['w1', 'learn'] as const) expect(shipped.worldNote!(w), w).toBeUndefined();
  });
});

describe('the words a child reads', () => {
  it('teaches the Islander moving and Coco launching, never "move Coco" or a time limit', () => {
    // PP1.15's final words: the thumb on the sand below the Islander, hold to toss, the leaf shields and the gentle net.
    expect(words.PATROL_TEACHING).toMatch(/thumb on the sand below your Islander and slide/);
    expect(words.PATROL_TEACHING).toMatch(/Hold to keep tossing/);
    expect(words.PATROL_TEACHING).toMatch(/Leaf shields bounce diving beetles/);
    expect(words.PATROL_TEACHING).toMatch(/wrapped gently/);
    expect(words.PATROL_TEACHING).not.toMatch(/Coco|Tap to toss/);
    // The words under Show me never contradict the goal line above them.
    expect(words.PATROL_GOAL).toMatch(/Hold to toss/);
    expect(words.GROVE_TEACHING).toMatch(/Tap the beetle wearing the answer/);
    expect(words.GROVE_TEACHING).not.toMatch(/\bCoco\b|dive|second/i);
    expect(grove3D.GROVE_GOAL).not.toMatch(/heart|dive|under \d|second/i);
    expect(grove3D.GROVE_HELPER).not.toMatch(/heart|dive|time|second/i);
    for (const level of [...shipped.levels, 'endless' as const]) for (const learning of [false, true]) {
      const tag = level === 'endless' ? level : level.id;
      for (const line of [shipped.goal!(level, false), shipped.teachingDetail!(learning, false, level), helperOf(shipped)(learning, level)]) {
        expect(line, tag).not.toMatch(/move Coco|under \d+ ?s\b/i);
      }
    }
  });

  it('writes the Number Grove result line: facts matched and retries, never hearts, dives or a time limit', () => {
    const r = { cleared: true, outcome: 'cleared' as const, stars: 2 as const, score: 400, detail: 'x', facts: { aim: 0 }, helped: true };
    expect(grove3D.groveTerminal(r, 4, 1)).toEqual({ cleared: true, outcome: 'cleared', stars: 2, score: 400, detail: 'Facts matched 4 · 1 retry', facts: { aim: 0 } });
    expect(grove3D.groveDetail(3, 0)).toBe('Facts matched 3 · 0 retries');
    expect(grove3D.groveDetail(5, 2)).toBe('Facts matched 5 · 2 retries');
    expect(grove3D.groveDetail(5, 2)).not.toMatch(/heart|dive|\ds\b|second|aim/i);
  });
});

describe('the boards', () => {
  it('serves only the bot\'s proved seeds', () => {
    for (const level of patrolLevels) {
      const pool = provedPatrol.levels[level.id];
      expect(pool?.length, level.id).toBeGreaterThan(0);
      expect(provedPool(level)).toBe(pool);
      for (let entropy = 0; entropy < 40; entropy += 3) expect(pool).toContain(patrolServedSeed(level, entropy * 7919));
    }
    for (let entropy = 0; entropy < 20; entropy++) expect(provedPatrol.endless.seeds).toContain(patrolServedSeed('endless', entropy));
    // A level with no proved seeds in the arcade pool is never played on the arcade board: Number Grove has its own pool.
    expect(provedPool({ id: 'learn-1' })).toEqual([]);
    expect(() => patrolServedSeed({ id: 'learn-1' }, 1)).toThrow(/no proved seeds/);
    // Nothing in Palm Patrol reads certified pools: the proved pools are the only seeds there are.
    for (const dir of ['play', 'patrol', 'three']) for (const f of readdirSync(`src/arcade/games/palm-patrol/${dir}`)) {
      expect(readFileSync(`src/arcade/games/palm-patrol/${dir}/${f}`, 'utf8'), `${dir}/${f}`).not.toMatch(/certified/);
    }
  });

  it('plays an arcade level and Endless on the 3D board with every prop the screen gives it', () => {
    for (const level of [shipped.level('w1-1'), shipped.level('w3-4'), shipped.level('w6-8'), 'endless' as const]) {
      const p = props(level, { atmosphere: { timeOfDay: 'night', weather: 'rain' } }), el = lazy3D(shipped.Board(p as never), PatrolBoard3D);
      expect(el.props).toEqual({
        level: level === 'endless' ? 'endless' : patrolLevel(level.id), seed: 12345, helper: false, active: true, outfit: 'sunhat',
        atmosphere: { timeOfDay: 'night', weather: 'rain' }, onResult: p.onResult, onEnd: p.onEnd, onTone: p.onTone, overlayTop: 48, width: 390, height: 700, best: null,
        scenery: level === 'endless' ? ['w1', 'w2', 'w3', 'w4', 'w5', 'w6'] : [level.world],
      });
    }
  });

  it('plays Number Grove on its own 3D board, from its own proved seeds only', () => {
    for (const own of groveLevels) {
      const p = props(own);
      const el = lazy3D(shipped.Board(p as never), NumberGroveBoard3D);
      expect(el.props).toEqual({ level: own, seed: 12345, helper: false, active: true, outfit: 'sunhat', atmosphere: undefined, onResult: p.onResult, onEnd: p.onEnd, onTone: p.onTone, overlayTop: 48, width: 390, height: 700 });
      const pool = provedGrove.levels[own.id];
      expect(pool.length).toBe(8);
      expect(grove3D.groveProvedPool(own)).toBe(pool);
      for (let entropy = 0; entropy < 40; entropy++) expect(pool).toContain(grove3D.groveServedSeed(own, entropy * 7919));
    }
    expect(() => grove3D.groveServedSeed({ id: 'w1-1' }, 1)).toThrow(/no proved seeds/);
  });

  it('cheers for the chosen player name\'s own saved Endless best, and for no best when that name has none', () => {
    const scores = [{ game: 'palm-patrol', name: 'Tavi', score: 480 }, { game: 'crab-crossing', name: 'Mele', score: 900 }];
    const el = (name: string) => lazy3D(shipped.Board(props('endless', { scores, family: { mode: 'solo', strength: 'gentle', names: [name, 'Bibi'] } }) as never), PatrolBoard3D);
    expect(el('Tavi').props.best).toBe(480);
    expect(el('Mele').props.best).toBeNull();
    expect(el('Nobody').props.best).toBeNull();
  });

  it('draws under the slim controls bar, and in the side margins on a short landscape phone', () => {
    for (const level of [shipped.level('w1-2'), shipped.level('w6-1'), shipped.level('learn-1'), 'endless' as const]) {
      expect(shipped.headerMode!(level, PHONE)).toBe('controls');
      expect(shipped.headerMode!(level, { width: 1180, height: 820, players: 1 })).toBe('controls');
      expect(shipped.headerMode!(level, SHORT)).toBe('side');
      expect(shipped.headerMode!(level, { width: 932, height: 430, players: 1 })).toBe('side');
      expect(shipped.headerMode!(level, { width: 844, height: 450, players: 1 })).toBe('side');
      expect(shipped.headerMode!(level, { width: 844, height: 451, players: 1 })).toBe('controls');
      // A short window that is square or portrait keeps the bar, as the grove's own framing does.
      for (const view of [{ width: 450, height: 450 }, { width: 400, height: 450 }, { width: 375, height: 440 }, { width: 300, height: 300 }]) {
        expect(shipped.headerMode!(level, { ...view, players: 1 }), `${view.width}x${view.height}`).toBe('controls');
        expect(groveFraming(view.width, view.height).sideHud).toBe(false);
      }
      for (const view of [SHORT, { width: 451, height: 450, players: 1 as const }]) expect(groveFraming(view.width, view.height).sideHud).toBe(true);
    }
    // The shared screen is not changed for Palm Patrol: the header comes from the entry's own choice.
    expect(readFileSync('src/arcade/ArcadeScreen.tsx', 'utf8')).not.toMatch(/palm-patrol|playsPalm3D|PALM_3D/);
  });

  it('puts the frame meter on the Pause sheet and resets it on the level map', () => {
    expect(lazy3D(call(shipped.PauseExtra, { level: shipped.level('w1-1') }), PalmPauseMeter3D).props).toEqual({ level: shipped.level('w1-1') });
    expect(shipped.onMap).toBe(resetPalmTally);
  });

  it('loads the 3D boards and the Pause meter only when a round first shows them', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    for (const [el, component] of [
      [shipped.Board(props(shipped.level('w1-1')) as never), PatrolBoard],
      [shipped.Board(props(shipped.level('learn-2')) as never), NumberGroveBoard],
      [call(shipped.PauseExtra, { level: 'endless' }), PalmPauseMeter],
    ] as const) {
      let tree: ReturnType<typeof create> | undefined;
      await act(async () => { tree = create(el as React.ReactElement); });
      expect(tree!.root.findAllByType(component as never)).toHaveLength(1);
      await act(async () => tree!.unmount());
    }
    vi.unstubAllGlobals();
  });
});

describe('importing the entry starts nothing', () => {
  /**
   * Every module the files in `starts` load at run time (type-only imports excluded), resolved inside the
   * repo, never walking into `skip`; with `lazy`, also what a start's own `import()` loads later, when a 3D
   * round first shows its board.
   */
  function graph(starts: string[], skip: string[] = [], lazy = false) {
    const roots = starts.map(f => resolve(f)), skipped = new Set(skip.map(f => resolve(f)));
    const seen = new Map<string, ts.SourceFile>(), todo = [...roots];
    while (todo.length) {
      const f = todo.pop()!;
      if (seen.has(f) || skipped.has(f)) continue;
      const sf = ts.createSourceFile(f, readFileSync(f, 'utf8'), ts.ScriptTarget.Latest, true, f.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
      seen.set(f, sf);
      for (const st of sf.statements) {
        if (!(ts.isImportDeclaration(st) || ts.isExportDeclaration(st)) || !st.moduleSpecifier || !ts.isStringLiteral(st.moduleSpecifier)) continue;
        if ((ts.isImportDeclaration(st) && st.importClause?.isTypeOnly) || (ts.isExportDeclaration(st) && st.isTypeOnly)) continue;
        const spec = st.moduleSpecifier.text;
        if (!spec.startsWith('.')) continue;
        const base = resolve(dirname(f), spec);
        const file = [`${base}.tsx`, `${base}.ts`, base, `${base}/index.ts`].find(c => /\.tsx?$/.test(c) && existsSync(c));
        if (file) todo.push(file);
      }
      // Only the entry's own `import()` (the 3D board): other screens' lazy modules load as they do today.
      if (lazy && roots.includes(f)) {
        const later = (n: ts.Node): void => {
          if (ts.isCallExpression(n) && n.expression.kind === ts.SyntaxKind.ImportKeyword && ts.isStringLiteral(n.arguments[0])) {
            const base = resolve(dirname(f), n.arguments[0].text);
            const file = [`${base}.tsx`, `${base}.ts`].find(c => existsSync(c));
            if (file) todo.push(file);
          }
          ts.forEachChild(n, later);
        };
        later(sf);
      }
    }
    return seen;
  }
  const PLAYS = 'src/arcade/plays.tsx';
  /** Run-time imports of `file`, resolved: package names as they are, repo files relative to the repo. */
  const importsOf = (file: string, sf: ts.SourceFile) => sf.statements
    .filter((st): st is ts.ImportDeclaration => ts.isImportDeclaration(st) && ts.isStringLiteral(st.moduleSpecifier) && !st.importClause?.isTypeOnly)
    .map(st => (st.moduleSpecifier as ts.StringLiteral).text)
    .map(spec => (spec.startsWith('.') ? relative(process.cwd(), resolve(dirname(file), spec)) : spec));
  // Every way plays.tsx reaches into the 3D Palm Patrol folder is walked as Palm Patrol's own, so nothing Palm Patrol
  // loads with the arcade hides in the rest of the arcade's graph.
  const ROOTS = importsOf(PLAYS, graph([PLAYS]).get(resolve(PLAYS))!)
    .filter(f => f.startsWith('src/arcade/games/palm-patrol/'))
    .map(f => [`${f}.tsx`, `${f}.ts`].find(c => existsSync(c))!);
  const before = graph([PLAYS], ROOTS);
  const eager = [...graph(ROOTS).entries()].filter(([f]) => !before.has(f));
  const withArcade = eager.map(([f]) => relative(process.cwd(), f));
  const mine = graph(ROOTS, [], true);
  // The platform variants of the touch surface load in place of Surface.tsx in the app.
  for (const f of ['Surface.native.tsx', 'Surface.web.tsx']) mine.set(resolve(`src/arcade/games/palm-patrol/play/${f}`), ts.createSourceFile(f, readFileSync(`src/arcade/games/palm-patrol/play/${f}`, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX));
  const added = [...mine.entries()].filter(([f]) => !before.has(f));
  /** Values a module may build as it loads: empty collections, scratch maths and plain constants. */
  // `React.lazy` makes a component that loads its module the first time it renders, not before.
  // `Array.from` builds plain data, such as patrol/levels.ts's list of the 48 level descriptors.
  const PURE = /^(Set|Map|WeakMap|WeakSet|Vector3|Quaternion|Euler|Matrix4|Color|Math\.\w+|Object\.freeze|Array\.from|ticksOf|emptyTally|memo|React\.lazy|.+\.(map|flatMap|filter))$/;

  it('loads none of the 3D board, three or the GL surface with the arcade: only the entry, header, levels, words and tallies', () => {
    expect(ROOTS.sort()).toEqual(['src/arcade/games/palm-patrol/play/entry.tsx']);
    for (const f of ['play/entry.tsx', 'play/header.ts', 'play/allLevels.ts', 'play/numberGrove.ts', 'three/view.ts', 'patrol/levels.ts', 'patrol/tuning.ts', 'patrol/numberGrove.ts', 'patrol/numberGroveProved.ts']) {
      expect(withArcade).toContain(`src/arcade/games/palm-patrol/${f}`);
    }
    // The arcade levels' proved pools come with the 3D board, the only module that serves them.
    for (const f of ['play/seeds.ts', 'patrol/proved.ts']) {
      expect(withArcade).not.toContain(`src/arcade/games/palm-patrol/${f}`);
      expect(added.map(([a]) => relative(process.cwd(), a))).toContain(`src/arcade/games/palm-patrol/${f}`);
    }
    for (const [file, sf] of eager) {
      const f = relative(process.cwd(), file);
      expect(f).toMatch(/^src\/arcade\/games\/palm-patrol\//);
      expect(f).not.toMatch(/\/(Board|PauseMeter|scene|Surface|controller|GroveWorld|pieces|batches)\.tsx?$/);
      // A type-only `three` import (the grove's camera type in three/view.ts) loads nothing and is allowed.
      for (const spec of importsOf(file, sf)) expect(spec, f).not.toMatch(/^(three|expo-gl|expo-constants)(\/|$)|\/(GLStage|Board|PauseMeter|scene|Surface|controller|GroveWorld)$/);
    }
  });

  it('adds only Palm Patrol\'s own modules to the app when a 3D round loads its board', () => {
    expect(added.length).toBeGreaterThan(10);
    expect(added.map(([f]) => relative(process.cwd(), f))).toContain('src/arcade/games/palm-patrol/play/Board.tsx');
    expect(added.map(([f]) => relative(process.cwd(), f))).toContain('src/arcade/games/palm-patrol/play/GroveBoard.tsx');
    // The planning bot, its proofs and the old game's frozen numbers are the scripts' and the tests', never the app's.
    for (const f of ['patrol/numberGroveBot.ts', 'patrol/prove.ts', 'patrol/retired.ts']) expect(added.map(([a]) => relative(process.cwd(), a))).not.toContain(`src/arcade/games/palm-patrol/${f}`);
    for (const [f] of added) expect(relative(process.cwd(), f)).toMatch(/^src\/arcade\/games\/palm-patrol\//);
  });

  it('loads no sound or asset and starts no engine when the module loads', () => {
    // Everything Palm Patrol loads with the arcade is checked here too, not only what the 3D board loads.
    for (const f of withArcade) expect(added.map(([a]) => relative(process.cwd(), a))).toContain(f);
    const packages = new Set<string>();
    for (const [f, sf] of added) {
      const name = relative(process.cwd(), f);
      for (const st of sf.statements) {
        if (ts.isImportDeclaration(st) && ts.isStringLiteral(st.moduleSpecifier)) {
          // A bare import runs a module only for what it does on load.
          expect(st.importClause, `${name} imports ${st.moduleSpecifier.text} for its side effects`).toBeDefined();
          if (!st.importClause!.isTypeOnly && !st.moduleSpecifier.text.startsWith('.')) packages.add(st.moduleSpecifier.text);
          expect(st.moduleSpecifier.text, name).not.toMatch(/(^|\/)audio$|\.(wav|mp3|png|jpg|webp|glb|json)$/);
        }
        // Nothing runs at the top of a module: no call, no start-up, no timer.
        expect(ts.isExpressionStatement(st), `${name}: ${st.getText().slice(0, 60)}`).toBe(false);
        if (ts.isVariableStatement(st)) for (const d of st.declarationList.declarations) {
          const visit = (n: ts.Node): void => {
            if (ts.isArrowFunction(n) || ts.isFunctionExpression(n) || ts.isClassExpression(n)) return;
            if (ts.isCallExpression(n) || ts.isNewExpression(n)) expect(n.expression.getText(), name).toMatch(PURE);
            ts.forEachChild(n, visit);
          };
          if (d.initializer) visit(d.initializer);
        }
      }
      // No asset is pulled in at run time either, and only the entry loads a module later (the 3D board).
      expect(sf.getText(), name).not.toMatch(/\brequire\(/);
      if (!name.endsWith('play/entry.tsx')) expect(sf.getText(), name).not.toMatch(/\bimport\(/);
    }
    // Packages: React and React Native, the build's constants, the gesture handler and its worklets (which
    // Rail Parade's surface already loads), and three, which draws nothing until a board makes a renderer.
    for (const pkg of packages) expect(pkg).toMatch(/^(react|react-native|expo-constants|react-native-gesture-handler|react-native-worklets|three)$/);
  });

  // PP1.09: the 3D grove's own sounds load inside the arcade's audio, never in Palm Patrol's modules.
  it('plays its own palm- sounds, each a kit tone the arcade loads only for Palm Patrol, or the shared clear tone', () => {
    const audio = readFileSync('src/arcade/audio.ts', 'utf8');
    const tones = patrolTones();
    expect(tones.length).toBeGreaterThan(10);
    for (const t of tones) {
      if (t.tone === 'clear') { expect(audio).toMatch(/\bclear: require\("\.\.\/\.\.\/assets\/arcade\/clear\.wav"\)/); continue; }
      expect(t.tone).toMatch(/^palm-[a-z0-9-]+$/);
      expect(audio, t.tone).toContain(`"${t.tone}": () => require("../../assets/arcade/kit/${t.tone}.wav")`);
    }
    // The table loads only for Palm Patrol: no audio waits at module level.
    expect(audio).toMatch(/game === 'palm-patrol' \? palm3DTones\n/);
  });
});

describe('modules', () => {
  it('keeps effects, scenery, launchers, Number Grove and the 3D cards and copy in their own modules', () => {
    const files = readdirSync('src/arcade/games/palm-patrol/play');
    for (const f of ['effects.ts', 'scenery.ts', 'launchers.ts', 'numberGrove.ts', 'words.ts', 'allLevels.ts', 'header.ts', 'entry.tsx']) expect(files).toContain(f);
    for (const f of ['switch.ts', 'choose.ts']) expect(files).not.toContain(f);
  });

  it('runs no orientation lock', () => {
    const dir = 'src/arcade/games/palm-patrol/play';
    for (const f of readdirSync(dir)) expect(readFileSync(`${dir}/${f}`, 'utf8'), f).not.toMatch(/screen-orientation|ScreenOrientation|lockAsync/);
  });
});
