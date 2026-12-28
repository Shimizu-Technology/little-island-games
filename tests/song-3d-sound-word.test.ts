/**
 * The pure 3D Sound a Word rules (SS1.05; spec: "Sound a Word (the learning world)", "Score, stars,
 * saves and dares", "Helper", "Pausing, leaving and turning", "Sound, light and access", Testing
 * Decisions 8, 10, 11 and 12). Every test uses synthetic words and picture pools, never copied from
 * any word list.
 */
import { describe, expect, it } from 'vitest';
import {
  song3DCanOpenParts, song3DCanReplay, song3DGuided, song3DIdle, song3DLit, song3DReduce, song3DResult, song3DStars,
  type Song3DEngine, type Song3DEvent, type Song3DInput,
} from '../src/arcade/games/shell-song/song/engine';
import {
  SONG3D_WORD_HUD_AGAIN, SONG3D_WORD_HUD_PICK, createSong3DWordEngine, song3DWordBlendText, song3DWordChoices,
  song3DWordChoicesOf, song3DWordFaded, song3DWordHighlighted, song3DWordHud, song3DWordLitPositions, song3DWordNextCue, song3DWordNextGlow,
  song3DWordRestMs,
} from '../src/arcade/games/shell-song/song/soundWord';
import { validSong3DState } from '../src/arcade/games/shell-song/song/state';
import { SONG3D_READER_REST_MS, SONG3D_WORD_PACE } from '../src/arcade/games/shell-song/song/timing';
import { cancel, down, run, step, toTurn, up } from './helpers/song-3d-drive';

/** Synthetic example words and pool, not from any word list. */
const WORD = 'zog';
const POOL = ['zog', 'mip', 'vek', 'bup', 'dax', 'fom', 'gip'] as const;
const SEED = 7071;

const PAUSE: Song3DInput = { type: 'pause' };
const RESUME: Song3DInput = { type: 'resume' };
const ROTATE: Song3DInput = { type: 'rotate' };
const REPLAY: Song3DInput = { type: 'replay' };
const HEAR: Song3DInput = { type: 'hear-word' };
const SHOW: Song3DInput = { type: 'show' };
const helperTo = (on: boolean): Song3DInput => ({ type: 'helper', on });
const readerTo = (on: boolean): Song3DInput => ({ type: 'screen-reader', on });
const pick = (word: string): Song3DInput => ({ type: 'picture', word });

const of = <K extends Song3DEvent['kind']>(events: readonly Song3DEvent[], kind: K) =>
  events.filter((e): e is Extract<Song3DEvent, { kind: K }> => e.kind === kind);
const kinds = (events: readonly Song3DEvent[]) => events.map(e => e.kind);

/** Taps the three sounds [0, 1, 2] cleanly to reach the picture screen. */
function tapAllSounds(e: Song3DEngine, events: Song3DEvent[] = [], from = 100): Song3DEngine {
  let x = e;
  for (let i = x.round.cursor; i < 3; i++) {
    const id = from + i;
    const r = run(x, [down([id, i]), step(60), up(id), step(240)]);
    x = r.engine;
    events.push(...r.events);
  }
  return x;
}

const wrongPictures = (e: Song3DEngine) => song3DWordChoicesOf(e).filter(w => w !== WORD);

describe('Sound a Word board setup and playback', () => {
  it('draws three distinct picture choices including the word, deterministically across seeds', () => {
    const positions = new Set<number>();
    for (let seed = 0; seed < 40; seed++) {
      const choices = song3DWordChoices(WORD, POOL, seed);
      expect(choices).toHaveLength(3);
      expect(new Set(choices).size).toBe(3);
      expect(choices).toContain(WORD);
      expect(song3DWordChoices(WORD, POOL, seed)).toEqual(choices);
      positions.add(choices.indexOf(WORD));
    }
    expect(positions).toEqual(new Set([0, 1, 2]));
    // Works with the minimum two distractors and deduplicates repeated entries in the pool.
    const minimal = song3DWordChoices(WORD, [WORD, 'mip', 'mip', 'vek'], 9);
    expect(new Set(minimal)).toEqual(new Set([WORD, 'mip', 'vek']));
    // Rejects invalid words or pools that cannot supply two distinct distractors.
    expect(() => song3DWordChoices('ab', POOL, 1)).toThrow(RangeError);
    expect(() => song3DWordChoices('ZOG', POOL, 1)).toThrow(RangeError);
    expect(() => song3DWordChoices(WORD, [WORD, 'mip'], 1)).toThrow(RangeError);
    expect(() => song3DWordChoices(WORD, [WORD, 'mip', 'mip'], 1)).toThrow(RangeError);
  });

  it('uses pattern [0, 1, 2], 3,200 ms step / 1,900 ms lit / 1,300 ms dark with and without Helper, no clock, no hearts, no idle glow', () => {
    expect(SONG3D_WORD_PACE).toEqual({ step: 3200, lit: 1900, dark: 1300 });
    for (const helper of [false, true]) {
      const e = createSong3DWordEngine(WORD, POOL, SEED, { helper });
      expect(validSong3DState(e.round)).toBe(true);
      expect(e.round).toMatchObject({ pattern: [0, 1, 2], shortFrom: null, slips: 0, lives: null, helper, helped: false });
      expect(song3DWordChoicesOf(e)).toHaveLength(3);
      expect(new Set(song3DWordChoicesOf(e)).size).toBe(3);
      expect(song3DWordChoicesOf(e)).toContain(WORD);

      const events: Song3DEvent[] = [];
      const turn = toTurn(e, events);
      expect(events).toEqual([
        { kind: 'onset', at: 2400, shell: 0, by: 'song', dot: 0 },
        { kind: 'fade', at: 4300, shell: 0 },
        { kind: 'dark', at: 4300, shell: 0 },
        { kind: 'onset', at: 5600, shell: 1, by: 'song', dot: 1 },
        { kind: 'fade', at: 7500, shell: 1 },
        { kind: 'dark', at: 7500, shell: 1 },
        { kind: 'onset', at: 8800, shell: 2, by: 'song', dot: 2 },
        { kind: 'fade', at: 10700, shell: 2 },
        { kind: 'dark', at: 10700, shell: 2 },
        { kind: 'turn', at: 12000 },
      ]);
      expect(validSong3DState(turn.round)).toBe(true);
      expect(song3DCanReplay(turn)).toBe(true);
      expect(song3DCanOpenParts(turn)).toBe(false);
      // Helper lights the next shell softly on the turn without engaging the 2-slip guide.
      expect(song3DWordNextGlow(turn)).toBe(helper ? 0 : null);
      expect(song3DGuided(turn)).toBeNull();
      // No clock and no idle glow even after an hour.
      const waited = run(turn, [step(3_600_000)]);
      expect(waited.events).toEqual([]);
      expect(song3DIdle(waited.engine)).toBe(false);
      expect(waited.engine.stage.kind).toBe('turn');
    }
  });
});

describe('out-of-order tap timeline and credit tracking', () => {
  it('runs 0 ms tap, 150 ms narration-cut + 80 ms fallback fade, 230 ms hmm, 480 ms right shell lit 1,900 ms, then turn + "Next: <letter>" cue; never a slip, never restarts', () => {
    for (const helper of [false, true]) {
      const turn = toTurn(createSong3DWordEngine(WORD, POOL, SEED, { helper })), t = turn.now;
      // Tap shell 2 when shell 0 ('z') is expected, holding finger down past 150 ms.
      const tapped = run(turn, [down([1, 2])]);
      expect(tapped.events).toEqual([{ kind: 'onset', at: t, shell: 2, by: 'child', dot: null }]);
      expect(tapped.engine.round).toMatchObject({ slips: 0, cursor: 0, phase: 'repeat', replays: 0, helped: false });
      expect(validSong3DState(tapped.engine.round)).toBe(true);
      expect(song3DCanReplay(tapped.engine)).toBe(false);
      expect(song3DLit(tapped.engine)).toBe(2);

      // Nothing cuts at 149 ms; at 150 ms narration-cut (no fade), fallback fade (80 ms), and dark fire.
      const beforeCut = run(tapped.engine, [step(149)]);
      expect(beforeCut.events).toEqual([]);
      expect(song3DLit(beforeCut.engine)).toBe(2);
      const atCut = run(beforeCut.engine, [step(1)]);
      expect(atCut.events).toEqual([
        { kind: 'narration-cut', at: t + 150, shell: 2 },
        { kind: 'fade', at: t + 150, shell: 2 },
        { kind: 'dark', at: t + 150, shell: 2 },
      ]);
      expect(song3DLit(atCut.engine)).toBeNull();

      // At 230 ms, soft "hmm" (250 ms).
      const atHmm = run(atCut.engine, [step(79), step(1)]);
      expect(atHmm.events).toEqual([{ kind: 'hmm', at: t + 230, ms: 250 }]);

      // At 480 ms, right shell (0) lights for 1,900 ms and plays once.
      const atShow = run(atHmm.engine, [step(249), step(1)]);
      expect(atShow.events).toEqual([{ kind: 'onset', at: t + 480, shell: 0, by: 'song', dot: 0 }]);
      expect(song3DLit(atShow.engine)).toBe(0);
      expect(song3DWordLitPositions(atShow.engine)).toEqual([0]);
      // "Next: z" MUST NOT fire while the lit shell is still speaking/lit.
      const stillLit = run(atShow.engine, [step(1899)]);
      expect(stillLit.events).toEqual([]);
      expect(song3DLit(stillLit.engine)).toBe(0);
      expect(stillLit.engine.stage.kind).toBe('prompt');

      // At 480 + 1,900 = 2,380 ms, the lit shell ends and the child's turn resumes with "Next: z".
      const resumed = run(stillLit.engine, [step(1)]);
      expect(resumed.events).toEqual([
        { kind: 'fade', at: t + 2380, shell: 0 },
        { kind: 'dark', at: t + 2380, shell: 0 },
        { kind: 'turn', at: t + 2380 },
        { kind: 'cue', at: t + 2380, text: song3DWordNextCue(WORD, 0), shell: 0 },
      ]);
      expect(of(resumed.events, 'cue')[0].text).toBe('Next: z');
      expect(resumed.engine.stage.kind).toBe('turn');
      expect(resumed.engine.round).toMatchObject({ slips: 0, cursor: 0, phase: 'repeat', replays: 0, helped: false });
      expect(song3DLit(resumed.engine)).toBeNull();
      expect(of(resumed.events, 'slip')).toEqual([]);

      // Child taps shell 0 and continues cleanly to sound 1 ('o').
      const cont = run(resumed.engine, [down([2, 0]), step(60), up(2), step(60)]);
      expect(cont.engine.round).toMatchObject({ cursor: 1, phase: 'repeat', slips: 0, helped: false });
      expect(song3DWordNextGlow(cont.engine)).toBe(helper ? 1 : null);
    }
  });

  it('continues from the current sound (position 1 and position 2) without restarting the song', () => {
    const turn = toTurn(createSong3DWordEngine(WORD, POOL, SEED));
    // Tap sound 0 right.
    const after0 = run(turn, [down([1, 0]), step(60), up(1), step(60)]).engine;
    expect(after0.round.cursor).toBe(1);
    // Out-of-order tap at position 1 (tap 0 instead of 1): right shell 1 lights, then "Next: o".
    const p1 = run(after0, [down([2, 0]), step(2380)]);
    expect(of(p1.events, 'onset').map(o => [o.shell, o.by, o.dot])).toEqual([[0, 'child', null], [1, 'song', 1]]);
    expect(of(p1.events, 'cue')).toEqual([{ kind: 'cue', at: after0.now + 2380, text: 'Next: o', shell: 1 }]);
    expect(p1.engine.round).toMatchObject({ cursor: 1, slips: 0, replays: 0, helped: false });
    // Tap 1 right, then out-of-order at position 2 (tap 1 instead of 2): right shell 2 lights, then "Next: g".
    const after1 = run(p1.engine, [down([3, 1]), step(60), up(3), step(60)]).engine;
    const p2 = run(after1, [down([4, 1]), step(2380)]);
    expect(of(p2.events, 'cue')).toEqual([{ kind: 'cue', at: after1.now + 2380, text: 'Next: g', shell: 2 }]);
    expect(p2.engine.round).toMatchObject({ cursor: 2, slips: 0, replays: 0, helped: true });
    expect(song3DWordLitPositions(p2.engine)).toEqual([1, 2]);
  });

  it('counts distinct lit sound positions: two wrong taps on one sound count once and keep helped false; two distinct positions set helped true', () => {
    const turn = toTurn(createSong3DWordEngine(WORD, POOL, SEED));
    // Two wrong taps on sound position 0 (shell 1 then shell 2): counts as 1 position -> helped stays false.
    let e = run(turn, [down([1, 1]), step(2380), down([2, 2]), step(2380)]).engine;
    expect(song3DWordLitPositions(e)).toEqual([0]);
    expect(e.round.helped).toBe(false);
    // Finish the word and pick the right picture: still independent reading (helped: false) and 3 stars!
    const pic = tapAllSounds(e);
    const done = run(pic, [pick(WORD), step(1200)]).engine;
    expect(song3DResult(done)).toEqual({ cleared: true, outcome: 'cleared', stars: 3, score: 130, helped: false, facts: { replays: 0 } });
    expect(validSong3DState(done.round)).toBe(true);

    // Now test 2 distinct positions (0 and 2): helped becomes true, still 3 stars.
    let e2 = run(turn, [down([10, 1]), step(2380)]).engine;
    expect(e2.round.helped).toBe(false);
    e2 = run(e2, [down([11, 0]), step(60), up(11), step(60), down([12, 1]), step(60), up(12), step(60)]).engine;
    e2 = run(e2, [down([13, 0]), step(2380)]).engine;
    expect(song3DWordLitPositions(e2)).toEqual([0, 2]);
    expect(e2.round.helped).toBe(true);
    const done2 = run(tapAllSounds(e2), [pick(WORD), step(1200)]).engine;
    expect(song3DResult(done2)).toEqual({ cleared: true, outcome: 'cleared', stars: 3, score: 130, helped: true, facts: { replays: 0 } });
  });

  it('ignores shell taps during the entire out-of-order sequence (0–480 ms and 480–2,380 ms), tracking nothing so lift/cancel do nothing', () => {
    const turn = toTurn(createSong3DWordEngine(WORD, POOL, SEED));
    const started = run(turn, [down([1, 2])]).engine;

    const checkpoints: [string, number][] = [
      ['10 ms (before narration-cut)', 10],
      ['150 ms (at narration-cut)', 150],
      ['300 ms (during hmm)', 300],
      ['480 ms (lit shell onset)', 480],
      ['1,000 ms (mid lit window)', 1000],
      ['2,379 ms (1 ms before turn resumes)', 2379],
    ];

    for (const [label, offset] of checkpoints) {
      const at = run(started, [step(offset)]).engine;
      expect(at.stage.kind, label).toBe('prompt');
      for (const shell of [0, 1, 2]) {
        const tapAttempt = song3DReduce(at, down([50 + shell, shell]));
        expect(tapAttempt.events, `${label} shell ${shell} down`).toEqual([]);
        expect(tapAttempt.engine, `${label} shell ${shell} down`).toBe(at);
        const liftAttempt = song3DReduce(tapAttempt.engine, up(50 + shell));
        expect(liftAttempt.events, `${label} shell ${shell} up`).toEqual([]);
        expect(liftAttempt.engine, `${label} shell ${shell} up`).toBe(at);
        const cancelAttempt = song3DReduce(tapAttempt.engine, cancel(50 + shell));
        expect(cancelAttempt.events, `${label} shell ${shell} cancel`).toEqual([]);
        expect(cancelAttempt.engine, `${label} shell ${shell} cancel`).toBe(at);
      }
    }
  });
});

describe('picture screen: wrong picks, hear-word, show, score and stars', () => {
  it('opens after the 3rd sound with score 30 and HUD "Which picture?"', () => {
    const events: Song3DEvent[] = [];
    const pic = tapAllSounds(toTurn(createSong3DWordEngine(WORD, POOL, SEED)), events);
    expect(pic.round).toMatchObject({ phase: 'picture', cursor: 3, score: 30, slips: 0, helped: false });
    expect(pic.stage).toEqual({ kind: 'picture' });
    expect(of(events, 'picture')).toHaveLength(1);
    expect(of(events, 'wave')).toEqual([]);
    expect(song3DWordHud(pic)).toBe(SONG3D_WORD_HUD_PICK);
    expect(song3DWordFaded(pic)).toEqual([]);
    expect(song3DWordHighlighted(pic)).toBeNull();
    expect(song3DCanReplay(pic)).toBe(false);
    expect(validSong3DState(pic.round)).toBe(true);
    // No clock on the picture screen.
    expect(run(pic, [step(3_600_000)]).events).toEqual([]);
  });

  it('wrong picture fades that choice, sets helped true, keeps slips 0, sets HUD "Hear it again.", and never highlights or shows "Blend it"', () => {
    const pic = tapAllSounds(toTurn(createSong3DWordEngine(WORD, POOL, SEED)));
    const [w1, w2] = wrongPictures(pic);
    const r1 = song3DReduce(pic, pick(w1));
    expect(r1.events).toEqual([{ kind: 'picture-fade', at: pic.now, word: w1 }]);
    expect(r1.engine.round).toMatchObject({ phase: 'picture', slips: 0, helped: true, score: 30 });
    expect(song3DWordFaded(r1.engine)).toEqual([w1]);
    expect(song3DWordHud(r1.engine)).toBe(SONG3D_WORD_HUD_AGAIN);
    expect(song3DWordHighlighted(r1.engine)).toBeNull();
    expect(validSong3DState(r1.engine.round)).toBe(true);

    // Picking an already-faded picture or unknown word does nothing.
    expect(song3DReduce(r1.engine, pick(w1)).engine).toBe(r1.engine);
    expect(song3DReduce(r1.engine, pick('zzz')).engine).toBe(r1.engine);

    // Picking the second wrong picture fades it too; still no highlight or Blend it line.
    const r2 = song3DReduce(r1.engine, pick(w2));
    expect(song3DWordFaded(r2.engine)).toEqual([w1, w2]);
    expect(song3DWordHighlighted(r2.engine)).toBeNull();
    expect(song3DWordHud(r2.engine)).toBe(SONG3D_WORD_HUD_AGAIN);

    // Picking the right picture clears with 3 stars and +100 (score 130).
    const r3 = run(r2.engine, [pick(WORD), step(1200)]);
    expect(kinds(r3.events)).toEqual(['ending', 'end']);
    expect(song3DResult(r3.engine)).toEqual({ cleared: true, outcome: 'cleared', stars: 3, score: 130, helped: true, facts: { replays: 0 } });
    expect(song3DStars(r3.engine.round)).toBe(3);
    expect(validSong3DState(r3.engine.round)).toBe(true);
  });

  it('hear-word plays the whole word and sets helped true, without highlighting or showing "Blend it"', () => {
    const turn = toTurn(createSong3DWordEngine(WORD, POOL, SEED));
    // Refused before the picture screen.
    expect(song3DReduce(turn, HEAR).engine).toBe(turn);
    const pic = tapAllSounds(turn);
    const r = song3DReduce(pic, HEAR);
    expect(r.events).toEqual([{ kind: 'hear-word', at: pic.now, word: WORD }]);
    expect(r.engine.round.helped).toBe(true);
    expect(song3DWordHighlighted(r.engine)).toBeNull();
    expect(song3DWordHud(r.engine)).toBe(SONG3D_WORD_HUD_PICK);
    expect(validSong3DState(r.engine.round)).toBe(true);
  });

  it('show as the first help on a clean picture screen sets helped true, highlights the right picture, and shows "Blend it: <word>."', () => {
    const pic = tapAllSounds(toTurn(createSong3DWordEngine(WORD, POOL, SEED)));
    expect(pic.round.helped).toBe(false);
    const r = song3DReduce(pic, SHOW);
    expect(r.events).toEqual([{ kind: 'show', at: pic.now, word: WORD }]);
    expect(r.engine.round.helped).toBe(true);
    expect(song3DWordHighlighted(r.engine)).toBe(WORD);
    expect(song3DWordHud(r.engine)).toBe(song3DWordBlendText(WORD));
    expect(validSong3DState(r.engine.round)).toBe(true);
    const done = run(r.engine, [pick(WORD), step(1200)]).engine;
    expect(song3DResult(done)).toEqual({ cleared: true, outcome: 'cleared', stars: 3, score: 130, helped: true, facts: { replays: 0 } });
  });

  it('lets the child show the picture again after a wrong pick clears the hint', () => {
    const turn = toTurn(createSong3DWordEngine(WORD, POOL, SEED));
    expect(song3DReduce(turn, SHOW).engine).toBe(turn);
    const pic = tapAllSounds(turn);
    const [w1, w2] = wrongPictures(pic);
    const afterWrong = run(pic, [pick(w1), HEAR]).engine;
    expect(song3DWordHighlighted(afterWrong)).toBeNull();
    expect(song3DWordHud(afterWrong)).toBe(SONG3D_WORD_HUD_AGAIN);

    const r = song3DReduce(afterWrong, SHOW);
    expect(r.events).toEqual([{ kind: 'show', at: afterWrong.now, word: WORD }]);
    expect(r.engine.round.helped).toBe(true);
    expect(song3DWordHighlighted(r.engine)).toBe(WORD);
    expect(song3DWordHud(r.engine)).toBe(`Blend it: ${WORD}.`);
    // Already-faded picture remains faded.
    expect(song3DWordFaded(r.engine)).toEqual([w1]);
    expect(validSong3DState(r.engine.round)).toBe(true);

    const wrongAfterShow = song3DReduce(r.engine, pick(w2));
    expect(wrongAfterShow.events).toEqual([{ kind: 'picture-fade', at: r.engine.now, word: w2 }]);
    expect(song3DWordHud(wrongAfterShow.engine)).toBe(SONG3D_WORD_HUD_AGAIN);
    expect(song3DWordHighlighted(wrongAfterShow.engine)).toBeNull();
    expect(song3DWordFaded(wrongAfterShow.engine)).toEqual([w1, w2]);
    expect(validSong3DState(wrongAfterShow.engine.round)).toBe(true);
    const shownAgain = song3DReduce(wrongAfterShow.engine, SHOW);
    expect(shownAgain.events).toEqual([{ kind: 'show', at: wrongAfterShow.engine.now, word: WORD }]);
    expect(song3DWordHud(shownAgain.engine)).toBe(`Blend it: ${WORD}.`);
    expect(song3DWordHighlighted(shownAgain.engine)).toBe(WORD);
    expect(shownAgain.engine.round.helped).toBe(true);
  });

  it('finishing with no help awards 3 stars, score 130, and helped: false', () => {
    const pic = tapAllSounds(toTurn(createSong3DWordEngine(WORD, POOL, SEED)));
    const done = run(pic, [pick(WORD), step(1200)]).engine;
    expect(song3DResult(done)).toEqual({ cleared: true, outcome: 'cleared', stars: 3, score: 130, helped: false, facts: { replays: 0 } });
  });

  it('refuses picture, hear-word and show while paused, during ending, and after ended', () => {
    const pic = tapAllSounds(toTurn(createSong3DWordEngine(WORD, POOL, SEED)));
    const paused = run(pic, [PAUSE]).engine;
    for (const input of [pick(WORD), HEAR, SHOW]) {
      const r = song3DReduce(paused, input);
      expect(r.engine, input.type).toBe(paused);
      expect(r.events, input.type).toEqual([]);
    }
    const ending = song3DReduce(pic, pick(WORD)).engine;
    const ended = run(ending, [step(1200)]).engine;
    for (const state of [ending, ended]) {
      for (const input of [pick(WORD), HEAR, SHOW]) {
        const r = song3DReduce(state, input);
        expect(r.engine, `${state.stage.kind} ${input.type}`).toBe(state);
        expect(r.events, `${state.stage.kind} ${input.type}`).toEqual([]);
      }
    }
  });
});

describe('turning the screen, Pause, and Helper in Sound a Word', () => {
  it('turning during the picture screen redraws in place, keeps faded pictures faded, and replays nothing', () => {
    const pic = tapAllSounds(toTurn(createSong3DWordEngine(WORD, POOL, SEED)));
    const [w1] = wrongPictures(pic);
    const faded = song3DReduce(pic, pick(w1)).engine;
    const turned = song3DReduce(faded, ROTATE);
    expect(turned.events).toEqual([]);
    expect(turned.engine).toBe(faded);
    expect(song3DWordFaded(turned.engine)).toEqual([w1]);
    expect(song3DWordHud(turned.engine)).toBe(SONG3D_WORD_HUD_AGAIN);

    // Pause -> rotate -> rotate -> resume on the picture screen also replays nothing and preserves state.
    const pausedTurn = run(faded, [PAUSE, ROTATE, ROTATE, RESUME]);
    expect(pausedTurn.events).toEqual([]);
    expect(pausedTurn.engine.stage).toEqual({ kind: 'picture' });
    expect(song3DWordFaded(pausedTurn.engine)).toEqual([w1]);
    expect(pausedTurn.engine.paused).toBe(false);
  });

  it('turning during playback, turn, or out-of-order prompt follows SS1.04 rest-and-replay, including paused-turn deferral', () => {
    // Mid-playback: stops sound (with narration-cut), rests 1.0 s, replays from sound 0.
    const playing = run(createSong3DWordEngine(WORD, POOL, SEED), [step(2500)]).engine;
    const rPlay = run(playing, [ROTATE, step(1000)]);
    expect(of(rPlay.events, 'narration-cut')).toEqual([{ kind: 'narration-cut', at: 2500, shell: 0 }]);
    expect(of(rPlay.events, 'rest')).toEqual([{ kind: 'rest', at: 2500, ms: 1000 }]);
    expect(of(rPlay.events, 'onset')).toEqual([{ kind: 'onset', at: 3500, shell: 0, by: 'song', dot: 0 }]);

    // Mid-turn after tapping sound 0: rests 1.0 s and replays from sound 0; slips and replays stay 0.
    const midTurn = run(toTurn(createSong3DWordEngine(WORD, POOL, SEED)), [down([1, 0]), step(60), up(1), step(60)]).engine;
    const rTurn = run(midTurn, [ROTATE, step(1000)]);
    expect(of(rTurn.events, 'rest')).toEqual([{ kind: 'rest', at: midTurn.now, ms: 1000 }]);
    expect(rTurn.engine.round).toMatchObject({ cursor: 0, phase: 'watch', slips: 0, replays: 0 });
    expect(of(rTurn.events, 'onset')).toEqual([{ kind: 'onset', at: midTurn.now + 1000, shell: 0, by: 'song', dot: 0 }]);

    // Mid-prompt (during right shell show): stops prompt, rests 1.0 s, replays from sound 0.
    const midPrompt = run(toTurn(createSong3DWordEngine(WORD, POOL, SEED)), [down([1, 2]), step(600)]).engine;
    expect(midPrompt.stage.kind).toBe('prompt');
    const rPrompt = run(midPrompt, [ROTATE, step(1000)]);
    expect(of(rPrompt.events, 'narration-cut')).toEqual([{ kind: 'narration-cut', at: midPrompt.now, shell: 0 }]);
    expect(of(rPrompt.events, 'rest')).toEqual([{ kind: 'rest', at: midPrompt.now, ms: 1000 }]);
    expect(of(rPrompt.events, 'onset')).toEqual([{ kind: 'onset', at: midPrompt.now + 1000, shell: 0, by: 'song', dot: 0 }]);

    // Paused-turn deferral: rotate under Pause emits nothing, and resume applies it once.
    const pausedOnly = run(midTurn, [PAUSE]).engine;
    const underPause = run(pausedOnly, [ROTATE, ROTATE]);
    expect(underPause.events).toEqual([]);
    const resumed = run(underPause.engine, [RESUME, step(1000)]);
    expect(of(resumed.events, 'rest')).toEqual([{ kind: 'rest', at: midTurn.now, ms: 1000 }]);
    expect(of(resumed.events, 'onset')).toEqual([{ kind: 'onset', at: midTurn.now + 1000, shell: 0, by: 'song', dot: 0 }]);
  });

  it('Pause mid-prompt replays the right shell show in full on resume and fires "Next: <letter>" only after the full 1,900 ms', () => {
    const turn = toTurn(createSong3DWordEngine(WORD, POOL, SEED));
    const showing = run(turn, [down([1, 2]), step(600)]).engine; // 120 ms into the 1,900 ms show
    expect(song3DWordLitPositions(showing)).toEqual([0]);
    const paused = run(showing, [PAUSE, step(5000)]);
    expect(of(paused.events, 'stop')).toEqual([{ kind: 'stop', at: showing.now, shell: 0 }]);
    expect(paused.engine.now).toBe(showing.now);

    const resumed = run(paused.engine, [RESUME]);
    expect(of(resumed.events, 'onset')).toEqual([{ kind: 'onset', at: showing.now, shell: 0, by: 'song', dot: 0 }]);
    // Distinct lit positions do not double-count on resume.
    expect(song3DWordLitPositions(resumed.engine)).toEqual([0]);
    expect(resumed.engine.round.helped).toBe(false);
    // Cue waits the full 1,900 ms from resume.
    const early = run(resumed.engine, [step(1899)]);
    expect(of(early.events, 'cue')).toEqual([]);
    const done = run(early.engine, [step(1)]);
    expect(of(done.events, 'cue')).toEqual([{ kind: 'cue', at: showing.now + 1900, text: 'Next: z', shell: 0 }]);
  });

  it('switching Helper from Pause lights the next shell without changing the word or hint credit', () => {
    const turn = toTurn(createSong3DWordEngine(WORD, POOL, SEED));
    const on = run(turn, [PAUSE, helperTo(true), RESUME]).engine;
    expect(on.round).toMatchObject({ helper: true, shortFrom: null, helped: false, pattern: [0, 1, 2] });
    expect(song3DWordNextGlow(on)).toBe(0);
    expect(validSong3DState(on.round)).toBe(true);
    const off = run(on, [PAUSE, helperTo(false), RESUME]).engine;
    expect(off.round).toMatchObject({ helper: false, shortFrom: null, helped: false, pattern: [0, 1, 2] });
    expect(song3DWordNextGlow(off)).toBeNull();
    expect(validSong3DState(off.round)).toBe(true);
  });
});

describe('screen-reader rest lengths (read strictly at rest start)', () => {
  it('Song 1 keeps 2.4 s whether screen reader is off or on, and toggling mid-opening changes nothing', () => {
    expect(SONG3D_READER_REST_MS).toBe(1800);
    expect(song3DWordRestMs('opening', false)).toBe(2400);
    expect(song3DWordRestMs('opening', true)).toBe(2400);
    for (const sr of [false, true]) {
      const e = createSong3DWordEngine(WORD, POOL, SEED, { screenReader: sr });
      const mid = run(e, [step(500), readerTo(!sr), step(1899)]);
      expect(of(mid.events, 'onset')).toEqual([]);
      expect(run(mid.engine, [step(1)]).events).toEqual([{ kind: 'onset', at: 2400, shell: 0, by: 'song', dot: 0 }]);
    }
  });

  it('Replay uses 0.5 s with screen reader off and 1.8 s with screen reader on, without mutating a running rest', () => {
    expect(song3DWordRestMs('replay', false)).toBe(500);
    expect(song3DWordRestMs('replay', true)).toBe(1800);

    // Reader OFF at Replay start, turned ON mid-rest: keeps 500 ms!
    const turnOff = toTurn(createSong3DWordEngine(WORD, POOL, SEED, { screenReader: false }));
    const rOff = run(turnOff, [REPLAY, step(100), readerTo(true), step(399)]);
    expect(of(rOff.events, 'onset')).toEqual([]);
    expect(run(rOff.engine, [step(1)]).events).toEqual([{ kind: 'onset', at: turnOff.now + 500, shell: 0, by: 'song', dot: 0 }]);

    // Reader ON at Replay start, turned OFF mid-rest: keeps 1,800 ms!
    const turnOn = toTurn(createSong3DWordEngine(WORD, POOL, SEED, { screenReader: true }));
    const rOn = run(turnOn, [REPLAY, step(100), readerTo(false), step(1699)]);
    expect(of(rOn.events, 'onset')).toEqual([]);
    expect(run(rOn.engine, [step(1)]).events).toEqual([{ kind: 'onset', at: turnOn.now + 1800, shell: 0, by: 'song', dot: 0 }]);
  });

  it('Pause, turn, and Helper-from-Pause 1.0 s rests become 1.8 s with screen reader on, and running rests never mutate', () => {
    expect(song3DWordRestMs('again', false)).toBe(1000);
    expect(song3DWordRestMs('again', true)).toBe(1800);

    for (const sr of [false, true]) {
      const expectedMs = sr ? 1800 : 1000;

      // 1. Pause mid-playback -> Resume.
      const play1 = run(createSong3DWordEngine(WORD, POOL, SEED, { screenReader: sr }), [step(2500)]).engine;
      const res1 = run(play1, [PAUSE, RESUME]);
      expect(of(res1.events, 'rest')).toEqual([{ kind: 'rest', at: 2500, ms: expectedMs }]);
      // Toggle reader mid-rest: must not mutate the running rest.
      const mid1 = run(res1.engine, [step(100), readerTo(!sr), step(expectedMs - 101)]);
      expect(of(mid1.events, 'onset')).toEqual([]);
      expect(run(mid1.engine, [step(1)]).events).toEqual([{ kind: 'onset', at: 2500 + expectedMs, shell: 0, by: 'song', dot: 0 }]);

      // 2. Helper switched from Pause mid-playback -> Resume.
      const play2 = run(createSong3DWordEngine(WORD, POOL, SEED, { screenReader: sr }), [step(2500)]).engine;
      const res2 = run(play2, [PAUSE, helperTo(true), RESUME]);
      expect(of(res2.events, 'rest')).toEqual([{ kind: 'rest', at: 2500, ms: expectedMs }]);
      expect(res2.engine.round).toMatchObject({ helper: true, shortFrom: null, helped: false });
      const onset2 = run(res2.engine, [step(expectedMs)]);
      expect(of(onset2.events, 'onset')).toEqual([{ kind: 'onset', at: 2500 + expectedMs, shell: 0, by: 'song', dot: 0 }]);

      // 3. Screen turn during child's turn.
      const turn3 = toTurn(createSong3DWordEngine(WORD, POOL, SEED, { screenReader: sr }));
      const res3 = run(turn3, [ROTATE]);
      expect(of(res3.events, 'rest')).toEqual([{ kind: 'rest', at: turn3.now, ms: expectedMs }]);
      const mid3 = run(res3.engine, [step(expectedMs - 1)]);
      expect(of(mid3.events, 'onset')).toEqual([]);
      expect(run(mid3.engine, [step(1)]).events).toEqual([{ kind: 'onset', at: turn3.now + expectedMs, shell: 0, by: 'song', dot: 0 }]);

      // 4. Pause -> turn -> Resume (reader toggled while paused takes effect when the rest begins on resume).
      const turn4 = toTurn(createSong3DWordEngine(WORD, POOL, SEED, { screenReader: !sr }));
      const res4 = run(turn4, [PAUSE, ROTATE, readerTo(sr), RESUME]);
      expect(of(res4.events, 'rest')).toEqual([{ kind: 'rest', at: turn4.now, ms: expectedMs }]);
    }
  });
});

describe('validSong3DState rejects tampered Sound a Word states', () => {
  it('accepts every reached phase and rejects tampered Sound a Word records', () => {
    const start = createSong3DWordEngine(WORD, POOL, SEED);
    const turn = toTurn(start);
    const pic = tapAllSounds(turn);
    const cleared = run(pic, [pick(WORD), step(1200)]).engine;

    for (const s of [start.round, turn.round, pic.round, cleared.round]) {
      expect(validSong3DState(s), s.phase).toBe(true);
    }

    const tampered: [string, unknown][] = [
      ['slips non-zero in picture phase', { ...pic.round, slips: 1 }],
      ['slips non-zero in cleared phase', { ...cleared.round, slips: 1 }],
      ['shortFrom set in Sound a Word', { ...turn.round, helper: true, shortFrom: 0 }],
      ['lives present in Sound a Word', { ...pic.round, lives: { hearts: 3, maxHearts: 3, invulnerable: 0, hit: 0 } }],
      ['cleared without +100 picture bonus', { ...cleared.round, score: 30 }],
      ['picture phase with +100 bonus too early', { ...pic.round, score: 130 }],
      ['picture phase with unfinished cursor', { ...pic.round, cursor: 2, score: 0 }],
      ['wrong pattern in Sound a Word', { ...turn.round, pattern: [0, 1, 0] }],
      ['over phase in Sound a Word', { ...pic.round, phase: 'over' }],
      ['stopped phase in Sound a Word', { ...pic.round, phase: 'stopped' }],
    ];
    for (const [label, state] of tampered) {
      expect(validSong3DState(state), label).toBe(false);
    }
  });
});
