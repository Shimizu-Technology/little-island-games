import { afterEach, expect, it, vi } from 'vitest';
import { playSongLesson } from '../src/arcade/games/shell-song/play/lesson';
import { SONG3D_FADE_MS, SONG3D_READER_REST_MS } from '../src/arcade/games/shell-song/song/timing';

afterEach(() => vi.useRealTimers());

it('sings the real two-note pattern, lights its dots and taps it back with #612 lead times', () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  const shown: { lit: number | null; filled: number }[] = [];
  const hands: { shell: number | null; time: number }[] = [];
  const resting = vi.fn();
  const speech: { line: string; time: number }[] = [];
  const notes: { key: string; time: number; end?: number }[] = [];
  const lesson = playSongLesson(Object.assign(() => {}, {
    hold: (key: string) => {
      const note: typeof notes[number] = { key, time: performance.now() };
      notes.push(note);
      return { release: (fade = SONG3D_FADE_MS) => { note.end = performance.now() + fade; } };
    },
  }), {
    dots: ({ lit, filled }) => shown.push({ lit, filled }),
    tap: shell => hands.push({ shell, time: performance.now() }),
    resting,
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
    expect(hands).toEqual([
      { shell: pattern[0], time: notes[2].time - 300 },
      { shell: pattern[1], time: notes[3].time - 300 },
      { shell: null, time: notes[3].time + 180 + 250 },
    ]);
    expect(notes[3].time - notes[2].time).toBe(600);
    expect(notes.map(n => n.key)).toEqual([...pattern, ...pattern].map(slot => `song3d-voice-${slot}`));
    expect(resting).toHaveBeenCalledExactlyOnceWith(true);
    expect(speech.map(s => s.line)).toEqual(['Listen, 2 notes', 'The hand plays it back.', 'That is the song!']);
    expect(notes[0].time - speech[0].time).toBe(2400);
    expect(notes[2].time - speech[1].time).toBe(SONG3D_READER_REST_MS);
    expect(speech[1].time).toBeGreaterThanOrEqual(notes[1].end!);
    expect(speech[2].time).toBeGreaterThanOrEqual(notes[3].end!);
  } finally {
    lesson.close();
  }
});

it('rests for two seconds, loops the same song, and cancels a pending loop on close', () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  const rests: { resting: boolean; time: number }[] = [];
  const tone = vi.fn();
  const lesson = playSongLesson(tone, {
    dots: () => {}, tap: () => {}, reader: () => false, announce: () => {},
    resting: resting => rests.push({ resting, time: performance.now() }),
  });
  try {
    const first = lesson.run;
    vi.advanceTimersByTime(9000);
    expect(lesson.run).not.toBe(first);
    expect(lesson.run.engine.round.pattern).toEqual(first.engine.round.pattern);
    expect(lesson.frame().clock).toBeGreaterThanOrEqual(first.frame().clock);
    expect(rests.map(event => event.resting)).toEqual([true, false]);
    expect(rests[1].time - rests[0].time).toBe(2000);
    while (rests.length < 3 && performance.now() < 17000) vi.advanceTimersByTime(40);
    expect(rests.map(event => event.resting)).toEqual([true, false, true]);
    const restingRun = lesson.run;
    lesson.close();
    expect(vi.getTimerCount()).toBe(0);
    tone.mockClear();
    vi.advanceTimersByTime(6500);
    expect(lesson.run).toBe(restingRun);
    expect(tone).not.toHaveBeenCalled();
  } finally {
    lesson.close();
  }
});
