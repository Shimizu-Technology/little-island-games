import { afterEach, expect, it, vi } from 'vitest';
import { playSongLesson } from '../src/arcade/games/shell-song/play/lesson';
import { SONG3D_FADE_MS, SONG3D_READER_REST_MS } from '../src/arcade/games/shell-song/song/timing';

afterEach(() => vi.useRealTimers());

it('sings the real two-note pattern, lights its dots and taps it back with #612 lead times', () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  const shown: { lit: number | null; filled: number }[] = [];
  const tap = vi.fn();
  const done = vi.fn();
  const speech: { line: string; time: number }[] = [];
  const notes: { key: string; time: number; end?: number }[] = [];
  const lesson = playSongLesson(Object.assign(() => {}, {
    hold: (key: string) => {
      const note: typeof notes[number] = { key, time: performance.now() };
      notes.push(note);
      return { release: (fade = SONG3D_FADE_MS) => { note.end = performance.now() + fade; } };
    },
  }), {
    dots: ({ lit, filled }) => shown.push({ lit, filled }), tap, done,
    reader: () => true, announce: line => speech.push({ line, time: performance.now() }),
  });
  try {
    expect(lesson.run.engine.round.rules.shells).toBe(3);
    const pattern = lesson.run.engine.round.pattern;
    expect(pattern).toHaveLength(2);
    vi.advanceTimersByTime(9000);
    expect(lesson.run.engine.stage.kind).toBe('ended');
    expect(lesson.run.engine.round).toMatchObject({ phase: 'cleared', score: 20, slips: 0 });
    expect(shown.filter(d => d.lit !== null).map(d => d.lit)).toEqual([0, 1]);
    expect(shown.at(-1)?.filled).toBe(2);
    expect(tap.mock.calls.flat()).toEqual([pattern[0], null, pattern[1], null]);
    expect(notes.map(n => n.key)).toEqual([...pattern, ...pattern].map(slot => `song3d-voice-${slot}`));
    expect(done).toHaveBeenCalledTimes(1);
    expect(speech.map(s => s.line)).toEqual(['Listen, 2 notes', 'The hand plays it back.', 'That is the song!']);
    expect(notes[0].time - speech[0].time).toBe(2400);
    expect(notes[2].time - speech[1].time).toBe(SONG3D_READER_REST_MS);
    expect(speech[1].time).toBeGreaterThanOrEqual(notes[1].end!);
    expect(speech[2].time).toBeGreaterThanOrEqual(notes[3].end!);
  } finally {
    lesson.close();
  }
});
