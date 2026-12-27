/**
 * SS1.09 (issue #608): the minimal Shell Song test boards for `tests/song-saves.test.ts`. Neither is the real board.
 *
 * - `TestSongBoard3D` stands in for the 3D shore under a test-supplied switch. It plays a round of the pure 3D
 *   engines (SS1.04 `engine.ts`, SS1.05 `soundWord.ts`) by a fixed plan and reports the engine's own result through
 *   the screen's save path: `onEnd` with the fixed result when the ending begins, then `onResult` when it ends.
 * - `TestSongBoard2D` stands in for today's 2D board (`View.tsx`'s `SongBoard`) when a world plays 2D. It plays the
 *   2D engine from the `initial` state today's entry builds, and reports as `View.tsx` does: `onEnd`, then `onResult`.
 *
 * A plan says what the child does: `slips[k]` wrong taps on song k (in a world), the songs to finish before Finish
 * (in Free Play), Replay presses, or in Sound a Word the sound positions tapped out of order before the right one.
 */
import React from 'react';
import type { ArcadeBoardProps } from '../../src/arcade/plays';
import type { ArcadeResult } from '../../src/arcade/types';
import { createSong3DEngine, song3DReduce, song3DResult, type Song3DEngine, type Song3DEvent, type Song3DInput, type Song3DResult } from '../../src/arcade/games/shell-song/song/engine';
import { createSong3DWordEngine } from '../../src/arcade/games/shell-song/song/soundWord';
import { song3DLevel, song3DRules } from '../../src/arcade/games/shell-song/song/levels3d';
import { validSong3DState } from '../../src/arcade/games/shell-song/song/state';
import { songResult, songStep, songTransition, type SongState } from '../../src/arcade/games/shell-song/engine';

export type SongPlan = {
  /** Wrong taps on each song, by song index (worlds and Free Play). */
  slips?: Record<number, number>;
  /** Free Play: Finish once this many songs are finished. */
  songs?: number;
  /** Replay presses on the first song's turn. */
  replays?: number;
  /** Sound a Word: the sound positions (0, 1, 2) tapped out of order first, so the right shell has to light. */
  lit?: readonly number[];
};
export type Reported = { result: ArcadeResult; helped: boolean };
export type Played = { result: Song3DResult; events: Song3DEvent[]; states: unknown[] };

/** Synthetic picture choices beside the level's own word, as the SS1.05 tests use: never copied from any word list. */
const POOL = ['mip', 'vek', 'bup', 'dax'] as const;
const levelOf = (p: ArcadeBoardProps) => (p.level === 'endless' ? 'endless' : p.level.id);

/** A round of the pure 3D engine for this level, just after its level card closed. */
export function engine3D(level: ArcadeBoardProps['level'], seed: number, helper: boolean): Song3DEngine {
  if (level === 'endless') return createSong3DEngine(song3DRules('endless'), seed, { helper });
  const l = song3DLevel(level.id);
  if (l.kind === 'word') return createSong3DWordEngine(l.word!, [l.word!, ...POOL], seed, { helper });
  return createSong3DEngine(song3DRules(l), seed, { helper });
}

/** Plays a whole 3D round by `plan`, in 40 ms steps between the child's turns. Every state on the way is kept. */
export function play3D(start: Song3DEngine, plan: SongPlan): Played {
  let e = start, id = 1, replays = plan.replays ?? 0;
  const events: Song3DEvent[] = [], states: unknown[] = [e.round];
  const slipped: Record<number, number> = {}, lit = new Set<number>();
  const go = (...inputs: Song3DInput[]) => { for (const input of inputs) { const r = song3DReduce(e, input); e = r.engine; events.push(...r.events); states.push(e.round); } };
  const tap = (shell: number) => { const t = id++; go({ type: 'down', touches: [{ id: t, shell }] }, { type: 'step', ms: 60 }, { type: 'up', ids: [t] }, { type: 'step', ms: 60 }); };
  for (let guard = 0; e.stage.kind !== 'ended'; guard++) {
    if (guard > 200_000) throw new Error(`The 3D test board never finished (${e.stage.kind}).`);
    const r = e.round;
    if (e.stage.kind === 'picture' && r.rules.mode === 'word') { go({ type: 'picture', word: r.rules.word }); continue; }
    if (e.stage.kind !== 'turn') { go({ type: 'step', ms: 40 }); continue; }
    const expected = r.pattern[r.cursor];
    if (r.rules.mode === 'free' && plan.songs !== undefined && r.song >= plan.songs) { go({ type: 'finish' }); continue; }
    if (replays > 0) { replays--; go({ type: 'replay' }); continue; }
    if (r.rules.mode === 'word') {
      if (plan.lit?.includes(r.cursor) && !lit.has(r.cursor)) { lit.add(r.cursor); tap((expected + 1) % r.rules.shells); continue; }
      tap(expected); continue;
    }
    if ((slipped[r.song] ?? 0) < (plan.slips?.[r.song] ?? 0) && !e.guide) { slipped[r.song] = (slipped[r.song] ?? 0) + 1; tap((expected + 1) % r.rules.shells); continue; }
    tap(expected);
  }
  const result = song3DResult(e);
  if (!result) throw new Error('The 3D round ended with no result.');
  for (const s of states) if (!validSong3DState(s)) throw new Error('The 3D engine left a state its own check refuses.');
  return { result, events, states };
}
export const toArcade = (r: Song3DResult): ArcadeResult => ({ cleared: r.cleared, outcome: r.outcome, stars: r.stars, score: r.score, detail: 'A test song', facts: { replays: r.facts.replays } });

/** Plays a whole 2D round of today's engine by `plan`, from the state today's entry built. */
export function play2D(start: SongState, plan: SongPlan): { state: SongState; result: ArcadeResult } {
  let s = start, replays = plan.replays ?? 0, finished = 0;
  const slipped: Record<number, number> = {}, lit = new Set<number>();
  for (let guard = 0; s.phase === 'watch' || s.phase === 'repeat' || s.phase === 'picture'; guard++) {
    if (guard > 200_000) throw new Error('The 2D test board never finished.');
    if (s.phase === 'watch') { s = songStep(s, { type: 'tick' }, 1 / 30); continue; }
    if (s.phase === 'picture') { s = songTransition(s, { type: 'picture', word: (s.level as { word: string }).word }); continue; }
    if (s.level === 'endless' && plan.songs !== undefined && finished >= plan.songs) { s = songTransition(s, { type: 'finish' }); continue; }
    if (replays > 0) { replays--; s = songTransition(s, { type: 'replay' }); continue; }
    const expected = s.pattern[s.cursor], wrong = (expected + 1) % s.shells, word = s.level !== 'endless' && !!s.level.word;
    if (word && plan.lit?.includes(s.cursor) && !lit.has(s.cursor)) { lit.add(s.cursor); s = songTransition(s, { type: 'shell', index: wrong }); continue; }
    if (!word && (slipped[s.rounds] ?? 0) < (plan.slips?.[s.rounds] ?? 0)) { slipped[s.rounds] = (slipped[s.rounds] ?? 0) + 1; s = songTransition(s, { type: 'shell', index: wrong }); continue; }
    const before = s.rounds;
    s = songTransition(s, { type: 'shell', index: expected });
    if (s.rounds !== before) finished++;
  }
  const result = songResult(s);
  if (!result) throw new Error('The 2D round ended with no result.');
  return { state: s, result };
}

type Live = { level: string; board: '2d' | '3d'; props: ArcadeBoardProps; play: (plan: SongPlan) => Reported; report: () => void };
/** The board on screen now, and every board that mounted. */
export const boards = { live: null as Live | null, mounted: [] as { level: string; board: '2d' | '3d' }[], played: [] as Played[] };
export function resetBoards() { boards.live = null; boards.mounted = []; boards.played = []; }

/** Mounts as a board does; `play` plays the whole round at once and reports it, `report` reports it again. */
function useLive(board: '2d' | '3d', props: ArcadeBoardProps, run: (plan: SongPlan) => Reported) {
  const sent = React.useRef<Reported | null>(null), runRef = React.useRef(run);
  React.useLayoutEffect(() => {
    runRef.current = run;
    boards.live = {
      level: levelOf(props), board, props,
      play: plan => { const r = runRef.current(plan); sent.current = r; props.onEnd?.(r); props.onResult(r.result, r.helped); return r; },
      report: () => { if (sent.current) props.onResult(sent.current.result, sent.current.helped); },
    };
  });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  React.useEffect(() => { boards.mounted.push({ level: levelOf(props), board }); }, []);
}

export function TestSongBoard3D(p: ArcadeBoardProps) {
  useLive('3d', p, plan => {
    const played = play3D(engine3D(p.level, p.seed, p.helper), plan);
    boards.played.push(played);
    return { result: toArcade(played.result), helped: played.result.helped };
  });
  return React.createElement('View', { testID: 'test-song-board-3d', level: levelOf(p) });
}

/** Today's 2D board's props, as `plays.tsx` passes them. */
export type Board2DProps = Pick<ArcadeBoardProps, 'onResult' | 'onEnd' | 'helper' | 'active'> & { initial: SongState; level?: undefined };
export function TestSongBoard2D(p: Board2DProps) {
  const props = { ...p, level: p.initial.level, seed: p.initial.seed } as unknown as ArcadeBoardProps;
  useLive('2d', props, plan => { const r = play2D(p.initial, plan); return { result: r.result, helped: r.state.helped }; });
  return React.createElement('View', { testID: 'test-song-board-2d', level: levelOf(props) });
}
