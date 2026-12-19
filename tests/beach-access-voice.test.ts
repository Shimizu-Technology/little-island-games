/**
 * BB1.22 (issue #290), every way to play: what VoiceOver hears through whole real matches of the 3D Beach Ball, in
 * all six worlds, Counting Coast by twos and by fives, and Free Play, for one player and for two. Each line is
 * checked word for word against what the rules did on that frame, written out here and never read back from
 * play/voice.ts: the match start, every point, "Match point!", pause and resume, and the final result. Nothing is
 * said twice, and nothing the rules decided goes unsaid. It also checks that no file of the game can reach the
 * network. All names here are made up.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Mode, Seat } from '../src/arcade/games/beach-ball/play/controls';
import type { BeachPlayResult, Strength } from '../src/arcade/games/beach-ball/play/engine';
import { BeachRun } from '../src/arcade/games/beach-ball/play/run';
import { live } from '../src/arcade/games/beach-ball/play/state';
import { spokenNames } from '../src/arcade/games/beach-ball/play/voice';
import { childAt, MODES, ROUNDS, shownNames, type BeachRound } from './helpers/beach-rounds';

const FRAME = 1 / 60;
/** On this seed every match plays its Match point breath out. On others a second ball can win within 0.90 s, and the rules then show no ribbon. */
const SEED = 22;
const STRENGTHS: readonly Strength[] = ['gentle', 'steady', 'zippy'];
const BY = { 2: 'twos', 5: 'fives' } as const;

/** This is a match as the board runs it, with a screen reader on. `said` keeps each announcement as it was made. */
function match(round: BeachRound, mode: Mode, o: { strength?: Strength; reader?: boolean } = {}) {
  const run = new BeachRun({ level: round.id, seed: SEED, helper: false, mode, strength: o.strength ?? 'gentle', opening: 0, names: spokenNames(mode, shownNames(mode)) });
  const said: string[] = [], results: BeachPlayResult[] = [];
  const active = (on: boolean) => run.configure({ active: on, helper: false, onHud: () => {}, onEnd: () => {}, onDone: r => results.push(r), onSay: o.reader === false ? null : w => said.push(w) });
  active(true);
  return { run, said, results, active };
}

/** This is the opening line the spec asks for: the players, the mode and the target. */
function opening(round: BeachRound, mode: Mode, strength: string): string {
  const free = round.id === 'endless', target = round.target[mode];
  const kind = mode === 'solo' ? (free ? 'Solo Free Play' : 'Solo match') : free ? 'Two-player Free Play' : 'Two-player match';
  const who = mode === 'solo' ? `Wren Atoll against Bibi, ${strength}` : 'Wren Atoll against Juno Reef';
  if (target === null) return `${kind}. ${who}. Play as long as you like, then tap Finish.`;
  return `${kind}. ${who}. First to ${target * round.countBy} points${round.countBy === 1 ? '' : `, counting by ${BY[round.countBy]}`}.`;
}
/** This is the result line for a won match, with the winner's points first. */
function result(round: BeachRound, mode: Mode, winner: Seat, points: readonly [number, number]): string {
  const name = winner === 0 ? 'Wren Atoll' : mode === 'solo' ? 'Bibi' : 'Juno Reef';
  const score = `${points[winner] * round.countBy} to ${points[winner === 0 ? 1 : 0] * round.countBy}`;
  return `${name} wins the match, ${score}${mode === 'together' ? '! Great match!' : winner === 0 ? '! What a splash!' : '. Good match!'}`;
}

/**
 * This plays a match to its end through touches and returns what should have been said on every frame, worked out from
 * the rules' own points, cues and winner. `idle` leaves the child's paddle where it is, so Bibi wins.
 */
function playOut(m: ReturnType<typeof match>, round: BeachRound, mode: Mode, strength: string, idle = false) {
  const { run } = m, expected = [opening(round, mode, strength)];
  const names = ['Wren Atoll', mode === 'solo' ? 'Bibi' : 'Juno Reef'], counted: Record<string, number> = { points: 0, ribbons: 0 };
  run.touchDown(1, 180, 535);
  if (mode === 'together') run.touchDown(2, 180, 65);
  for (let f = 0; f < 60 * 400 && !m.results.length; f++) {
    const before = run.state;
    for (const seat of mode === 'solo' ? [0] as const : [0, 1] as const) {
      const x = idle ? null : childAt(before, seat);
      if (x !== null) run.touchMove(1 + seat, x, seat === 0 ? 535 : 65);
    }
    if (idle) run.touchMove(1, 43, 535);
    if (round.target[mode] === null && before.points[0] >= 5) run.finish();
    run.step(FRAME);
    const s = run.state, lines: string[] = [], tally: [number, number] = [before.points[0], before.points[1]];
    for (const seat of [0, 1] as const) while (tally[seat] < s.points[seat]) {
      tally[seat]++;
      counted.points++;
      const line = `${names[seat]} scores! ${tally[0] * round.countBy} to ${tally[1] * round.countBy}`;
      lines.push(round.countBy === 1 ? line : `${line}. Count by ${BY[round.countBy]}: ${tally[seat] * round.countBy}.`);
    }
    if (run.heard.some(e => e.cue === 'match')) {
      counted.ribbons++;
      lines.push('Match point!');
    }
    if (before.phase === 'play' && s.phase !== 'play') lines.push(s.phase === 'stopped' ? `Finished! Your score is ${s.score}.` : result(round, mode, s.winner!, s.points));
    if (lines.length) expected.push(lines.join(' '));
  }
  return { expected, counted };
}

describe('VoiceOver hears a whole match, word for word, in every world, Counting Coast and Free Play', () => {
  for (const round of ROUNDS) for (const mode of MODES) {
    it(`${round.tag}, ${mode === 'solo' ? 'one player' : 'two players'}`, () => {
      const m = match(round, mode), { expected, counted } = playOut(m, round, mode, 'Gentle');
      expect(m.said).toEqual(expected);
      const s = m.run.state, target = round.target[mode];
      expect(m.results).toHaveLength(1);
      expect(counted.points).toBe(s.points[0] + s.points[1]);
      expect(counted.points).toBeGreaterThanOrEqual(5);
      // Every round with a target reaches match point, and solo Free Play, which has none, never says it.
      if (target === null) expect([s.phase, counted.ribbons]).toEqual(['stopped', 0]);
      else {
        expect(s.points[s.winner!]).toBe(target);
        expect(counted.ribbons).toBeGreaterThanOrEqual(1);
      }
    });
  }

  it('names Bibi\'s strength once at the start, says her win kindly, and calls no number by its dots', () => {
    for (const round of ROUNDS) for (const strength of STRENGTHS) {
      const word = { gentle: 'Gentle', steady: 'Steady', zippy: 'Zippy' }[strength];
      const m = match(round, 'solo', { strength });
      if (round.target.solo === null) {
        m.run.step(FRAME);
        expect(m.said, `${round.tag} ${strength}`).toEqual([opening(round, 'solo', word)]);
        continue;
      }
      const { expected } = playOut(m, round, 'solo', word, true);
      expect(m.said, `${round.tag} ${strength}`).toEqual(expected);
      expect(m.run.state.winner, `${round.tag} ${strength}`).toBe(1);
      expect(m.said.at(-1), `${round.tag} ${strength}`).toMatch(/Bibi wins the match, \d+ to \d+\. Good match!$/);
      expect(m.said.join(' '), `${round.tag} ${strength}`).not.toMatch(/•/);
      expect(m.said.filter(w => w.includes(word)), `${round.tag} ${strength}`).toHaveLength(1);
    }
  });
});

describe('VoiceOver hears pause and resume in every world, Counting Coast and Free Play', () => {
  for (const round of ROUNDS) for (const mode of MODES) {
    it(`${round.tag}, ${mode === 'solo' ? 'one player' : 'two players'}`, () => {
      const m = match(round, mode), { run } = m;
      const heard = (act: () => void) => {
        const from = m.said.length;
        act();
        return m.said.slice(from);
      };
      const pause = () => heard(() => { m.active(false); run.step(0); });
      const resume = () => heard(() => { m.active(true); });
      run.step(FRAME);
      // The opening drop-in has no live ball, so play goes straight on.
      expect(pause()).toEqual(['Paused.']);
      expect(resume()).toEqual(['Back to the match.']);
      while (!run.state.balls.some(live)) run.step(FRAME);
      // A live ball waits for a tap, and the words say so. The tap and the 3, 2, 1 count then say nothing more.
      expect(pause()).toEqual(['Paused.']);
      expect(resume()).toEqual(['Back to the match. Tap to continue.']);
      expect(heard(() => {
        run.readerTap();
        while (run.state.hold !== 'none') run.step(FRAME);
      })).toEqual([]);
      // Turning the device mid-rally freezes it the same way, and says what to do next.
      expect(heard(() => run.hold())).toEqual(['Back to the match. Tap to continue.']);
      const target = round.target[mode];
      if (target === null) return;
      // During the celebration, pausing says so, and coming back opens the result card with nothing left to say.
      run.state = { ...run.state, hold: 'none', points: [target - 1, 0], balls: run.state.balls.map((b, i) => (i === 0 ? { ...b, y: -13.9, vx: 0, vy: -300 } : b)) };
      run.step(FRAME);
      expect(run.state.phase).toBe('celebrate');
      expect(m.said.at(-1)).toContain('Wren Atoll wins the match');
      expect(pause()).toEqual(['Paused.']);
      expect(resume()).toEqual([]);
      expect(m.results).toHaveLength(1);
    });
  }

  it('works nothing out and says nothing while no screen reader is on', () => {
    for (const round of ROUNDS) {
      const m = match(round, 'solo', { reader: false });
      playOut(m, round, 'solo', 'Gentle');
      expect(m.results, round.tag).toHaveLength(1);
      expect(m.said, round.tag).toEqual([]);
    }
  });
});

describe('offline', () => {
  it('has no way to reach the network anywhere in Beach Ball, its 2D board\'s files or the shared 3D kit', () => {
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const f of readdirSync(dir)) {
        const p = join(dir, f);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.tsx?$/.test(f)) files.push(p);
      }
    };
    for (const dir of ['src/arcade/games/beach-ball', 'src/arcade/action', 'src/arcade/kit3d']) walk(dir);
    expect(files.length).toBeGreaterThan(60);
    for (const f of files) expect(readFileSync(f, 'utf8'), f).not.toMatch(/\bfetch\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon|https?:\/\//);
  });
});
