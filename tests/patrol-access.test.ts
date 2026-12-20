/**
 * PP1.14 (every way to play), without React: what a screen reader hears in the 3D grove's arcade worlds and
 * Endless, said through the round's own controller on the planning bot's real rounds; Helper's line on the card
 * and the Pause sheet against what Helper does to the rules; and Number Grove's Help, worked hint and "Try
 * another" kept whole on screen at the largest text on every screen, for every fact a served round can ask.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { LevelId } from '../src/arcade/types';
import { palmWorkedHint } from '../src/arcade/games/palm-patrol/engine';
import { createPatrol, patrolDiveSpeed, patrolSwaySpeed, type PatrolState } from '../src/arcade/games/palm-patrol/patrol/engine';
import { courseFor, patrolLevel, patrolLevels, type PatrolLevel } from '../src/arcade/games/palm-patrol/patrol/levels';
import { groveLevels, HOVER_Y, PICK_BOTTOM, PICK_TOP } from '../src/arcade/games/palm-patrol/patrol/numberGrove';
import { roundFacts } from '../src/arcade/games/palm-patrol/patrol/numberGroveBot';
import { provedGrove } from '../src/arcade/games/palm-patrol/patrol/numberGroveProved';
import { BREATHER_NOTICE, CROWN_NOTICE, patrolView, TAP_TO_CONTINUE } from '../src/arcade/games/palm-patrol/patrol/view';
import { TICKS_PER_SECOND } from '../src/arcade/games/palm-patrol/patrol/tuning';
import { PatrolRun } from '../src/arcade/games/palm-patrol/play/controller';
import { stageInsets } from '../src/arcade/games/palm-patrol/play/framing';
import {
  dotRows, dotsPerRow, DOTS_ROOMY, EDGE, groveHelpPlace, helpHeight, hintBottom, hintHeight, hintWidth, HELP_TEXT_MAX, HINT_END_Y, HINT_MAX_W, HINT_PAD, HINT_TEXT_MAX, DOT_TEXT_MAX,
  noticeHeight, sideStatsBottom,
} from '../src/arcade/games/palm-patrol/play/groveFit';
import { dotsLabel, GROVE_HELPER, groveSurfaceLabel, nextFactWords, SCREEN_HELPER, spokenPrompt } from '../src/arcade/games/palm-patrol/play/numberGrove';
import { DIVE_WORDS, heartWords, REPAIR_WORDS, REPEAT_TICKS, REST_WORDS, resultWords, TWIN_WORDS, waveWords, PatrolAnnouncer } from '../src/arcade/games/palm-patrol/play/voice';
import { PATROL_FREE_PLAY_HELPER, PATROL_HELPER, surfaceLabel } from '../src/arcade/games/palm-patrol/play/words';
import { SURFACE_ACTIONS } from '../src/arcade/games/palm-patrol/play/touchSurface';
import { screenBounds, shieldGeometry } from '../src/arcade/games/palm-patrol/three/pieces';
import { groveFraming, SHIELD_Y } from '../src/arcade/games/palm-patrol/three/view';
import { botRound, driveTicks } from './helpers/palm-drive';

type Said = { tick: number; words: string }[];

/** A round on the real controller with a screen reader on, fed the bot's inputs as a board feeds touches. */
async function readerRound(level: PatrolLevel | 'endless', bot: ReturnType<typeof botRound>, o: { helper?: boolean; until?: (s: PatrolState) => boolean; reader?: boolean } = {}) {
  const run = new PatrolRun(level, bot.seed, o.helper ?? false);
  const said: Said = [];
  run.configure({ active: true, helper: o.helper ?? false, onHud: () => {}, onCue: () => {}, onEnd: () => {}, onDone: () => {},
    onSay: o.reader === false ? null : (words) => said.push({ tick: run.state.tick, words }) });
  await driveTicks({
    tick: () => run.state.tick,
    done: () => ['cleared', 'over', 'stopped'].includes(run.state.phase),
    stamp: () => `${run.state.tick}:${run.state.phase}:${run.state.beat}`,
    frame: (n) => run.step(n / TICKS_PER_SECOND),
    input: (i) => {
      if (i.type === 'down') run.touchDown(i.id, i.x);
      else if (i.type === 'move') run.touchMove(i.id, i.x);
      else if (i.type === 'up') run.touchUp(i.id);
      else throw new Error(`no ${i.type} in a bot round`);
    },
  }, bot.inputs, { until: o.until ? () => o.until!(run.state) : undefined });
  return { run, said, all: said.map((x) => x.words).join(' ') };
}
const levelWith = (pred: (l: PatrolLevel) => boolean) => patrolLevels.find(pred)!;
const crownLevel = (l: PatrolLevel) => Array.from({ length: l.waves }, (_, i) => courseFor(l, 1).wave(i + 1)).some((w) => w.formation === 'crown');

describe('VoiceOver in the arcade worlds and Endless', () => {
  it('says each wave as it starts, once, and the result as the round ends', async () => {
    const level = patrolLevel('w3-4')!;
    const { run, said, all } = await readerRound(level, botRound(level, 0, false));
    expect(run.state.phase).toBe('cleared');
    const waves = said.filter((x) => /^Wave|\bWave \d/.test(x.words)).map((x) => x.words.match(/Wave \d+ of \d+\./)![0]);
    expect(waves).toEqual(Array.from({ length: level.waves }, (_, i) => waveWords(i + 1, level.waves)));
    expect(said[0].words).toBe('Wave 1 of 3.');
    expect(said[said.length - 1].words).toBe(resultWords({ end: 'cleared', stars: 3, score: run.state.score }, run.state.caught, false));
    expect(said[said.length - 1].words).toMatch(/^Level cleared! 3 stars\. \d+ beetles netted\.$/);
    // Nothing else is said in a calm, clean round: no hearts lost, nothing caught in World 3's first levels.
    expect(all).not.toMatch(/heart/i);
  });

  it('says the Crown Beetle\'s arrival, in the break before its wave', async () => {
    const level = levelWith((l) => l.id.startsWith('w1') && crownLevel(l));
    const { run, said } = await readerRound(level, botRound(level, 0, false));
    expect(run.state.phase).toBe('cleared');
    const crown = said.filter((x) => x.words.includes(CROWN_NOTICE));
    expect(crown).toHaveLength(1);
    // The Crown's own wave start comes after it, never before.
    const crownWave = said.findIndex((x) => x.words.includes(waveWords(level.waves, level.waves)));
    expect(said.indexOf(crown[0])).toBeLessThan(crownWave);
  });

  it('warns of dives without flooding: never two warnings within 2.5 s of play', async () => {
    const level = patrolLevel('w6-7')!;
    const { said } = await readerRound(level, botRound(level, 0, false));
    const dives = said.filter((x) => x.words.includes(DIVE_WORDS));
    expect(dives.length).toBeGreaterThan(3);
    for (let i = 1; i < dives.length; i++) expect(dives[i].tick - dives[i - 1].tick).toBeGreaterThanOrEqual(REPEAT_TICKS);
    // Each announcement is one short line: at most four sentences, however busy the frame.
    for (const x of said) expect(x.words.split(/[.!?](\s|$)/).filter((s) => s.trim()).length, x.words).toBeLessThanOrEqual(4);
  });

  it('says a lost heart with the hearts left, down to none, and then the result', async () => {
    // The bot leaves every diver alone, so they get past the missing leaf shield and reach the palms.
    const level = patrolLevel('w5-5')!;
    const bot = botRound(level, 0, false, { spare: () => true });
    const { run, said } = await readerRound(level, bot);
    expect(run.state.phase).toBe('over');
    const hearts = said.filter((x) => x.words.includes('Heart lost')).map((x) => x.words.match(/A beetle reached the palms\. Heart lost\. [^.]+\./)![0]);
    expect(hearts).toEqual([heartWords(2), heartWords(1), heartWords(0)]);
    expect(hearts[2]).toBe('A beetle reached the palms. Heart lost. No hearts left.');
    expect(said[said.length - 1].words).toMatch(/^Out of hearts\. \d+ beetles? netted\. Try again!$/);
  });

  it('says each power-up caught, Twin Toss and Leaf Repair', async () => {
    const level = patrolLevel('w5-3')!;
    const { run, said } = await readerRound(level, botRound(level, 0, false));
    expect(run.state.phase).toBe('cleared');
    expect(said.filter((x) => x.words.includes(TWIN_WORDS))).toHaveLength(1);
    expect(said.filter((x) => x.words.includes(REPAIR_WORDS))).toHaveLength(1);
  });

  it('says each Endless wave, each Crown and each Twin Toss caught, a catch never twice within 2.5 s', async () => {
    const bot = botRound('endless', 0, false, { until: (s) => s.wave > 12 });
    const { said, all } = await readerRound('endless', bot, { until: (s) => s.wave > 12 });
    expect(all).toContain(TWIN_WORDS);
    expect(said.filter((x) => x.words.includes(CROWN_NOTICE))).toHaveLength(2);
    expect(said.filter((x) => /Wave \d+\./.test(x.words)).map((x) => x.words.match(/Wave \d+\./)![0])).toEqual(Array.from({ length: 13 }, (_, i) => waveWords(i + 1, null)));
    // A catch said again within 2.5 s of play is left out.
    for (const kind of [TWIN_WORDS, REPAIR_WORDS]) {
      const at = said.filter((x) => x.words.includes(kind)).map((x) => x.tick);
      for (let i = 1; i < at.length; i++) expect(at[i] - at[i - 1]).toBeGreaterThanOrEqual(REPEAT_TICKS);
    }
  });

  it('says the breather\'s rest, "Tap to continue" after a pause mid-wave, and the Endless result on Finish', async () => {
    const run = new PatrolRun('endless', botRound('endless', 0, false, { maxTicks: 1 }).seed, false);
    const said: string[] = [];
    const configure = (active: boolean) => run.configure({ active, helper: false, onHud: () => {}, onCue: () => {}, onEnd: () => {}, onDone: () => {}, onSay: (w) => said.push(w) });
    configure(true);
    // No net for 15 s brings the breather.
    for (let t = 0; t < 15.1 * 60; t++) run.step(1 / 60);
    expect(run.state.stage).toBe('breather');
    expect(said).toContain(REST_WORDS);
    expect(REST_WORDS).toBe(`${BREATHER_NOTICE}.`);
    for (let t = 0; t < 3 * 60 && run.state.stage === 'breather'; t++) run.step(1 / 60);
    for (let t = 0; t < 30; t++) run.step(1 / 60);
    configure(false);
    configure(true);
    expect(run.state.phase).toBe('ready');
    run.step(1 / 60);
    expect(said[said.length - 1]).toBe(`${TAP_TO_CONTINUE}.`);
    run.finish();
    for (let t = 0; t < 60; t++) run.step(1 / 60);
    expect(said[said.length - 1]).toBe(`Endless finished. Score ${run.state.score}. 0 beetles netted.`);
  });

  it('works out and says nothing while no screen reader is on', async () => {
    const level = patrolLevel('w5-5')!;
    const { said, run } = await readerRound(level, botRound(level, 0, false, { spare: () => true }), { reader: false });
    expect(run.state.phase).toBe('over');
    expect(said).toEqual([]);
  });

  it('says a wave once even when a screen reader is turned on mid-wave, and nothing twice', () => {
    const a = new PatrolAnnouncer();
    const s = createPatrol(patrolLevel('w2-1')!, 1, false);
    const v = { ...patrolView(s), stage: 'fight' as const, phase: 'play' as const };
    expect(a.next([], v, 10)).toBe('Wave 1 of 2.');
    expect(a.next([], v, 11)).toBe('');
    expect(a.next(['dive', 'dive'], v, 12)).toBe(DIVE_WORDS);
    expect(a.next(['dive'], v, 12 + REPEAT_TICKS - 1)).toBe('');
    expect(a.next(['dive', 'heart'], { ...v, hearts: 2 }, 12 + REPEAT_TICKS)).toBe(`${DIVE_WORDS} ${heartWords(2)}`);
  });
});

describe('Helper\'s line on the card and the Pause sheet matches what Helper does', () => {
  it('says slower beetles and dives, longer dive warnings and five hearts in a 3D world and Endless, and the glow in Number Grove', () => {
    for (const line of [PATROL_HELPER, PATROL_FREE_PLAY_HELPER]) {
      expect(line).toMatch(/slower beetles and dives/i);
      expect(line).toMatch(/longer dive warnings/i);
      expect(line).toMatch(/five hearts/i);
    }
    // A level keeps its stars with Helper on; Endless (Free Play) never awards level stars, and says so.
    expect(PATROL_HELPER).toMatch(/same stars/i);
    expect(PATROL_FREE_PLAY_HELPER).toMatch(/no level stars in free play/i);
    expect(PATROL_FREE_PLAY_HELPER).not.toMatch(/same stars/i);
    expect(GROVE_HELPER).toMatch(/glows/i);
    expect(GROVE_HELPER).not.toMatch(/heart|dive|slower/i);
    expect(SCREEN_HELPER).not.toBe(PATROL_HELPER);
  });

  it('and the rules do exactly that, in every world and Endless: slower drift and dives, longer warnings, five hearts', () => {
    for (const level of [...['w1-3', 'w2-1', 'w3-5', 'w4-8', 'w5-5', 'w6-8'].map((id) => patrolLevel(id as LevelId)!), 'endless' as const]) {
      const off = createPatrol(level, 3, false), on = createPatrol(level, 3, true);
      expect([off.lives.maxHearts, on.lives.maxHearts]).toEqual([3, 5]);
      expect(patrolSwaySpeed(on)).toBeLessThan(patrolSwaySpeed(off));
      if (patrolDiveSpeed(off) > 0) expect(patrolDiveSpeed(on)).toBeLessThan(patrolDiveSpeed(off));
    }
    // Dive warnings: 0.60 s, 0.75 s with Helper, read from a real telegraph in a W2-1 round each way.
    for (const helper of [false, true]) {
      const bot = botRound(patrolLevel('w2-1')!, 0, helper, { keepStates: true });
      const tele = bot.states.flatMap((s) => s.beetles).find((b) => b.mode === 'tele');
      expect(tele?.total, `Helper ${helper}`).toBe(Math.round((helper ? 0.75 : 0.6) * TICKS_PER_SECOND));
    }
  });
});

describe('what a screen reader hears on the play area and Help', () => {
  it('names the moves that work with a reader on, and no touch move it would swallow; a browser has only the touch moves', () => {
    // Swiping up is "increment" and down is "decrement", as iOS and Android read an adjustable control.
    expect(Object.fromEntries(SURFACE_ACTIONS.map((a) => [a.name, a.label]))).toEqual({ activate: 'Toss', increment: 'Slide right', decrement: 'Slide left' });
    for (const endless of [false, true]) {
      expect(surfaceLabel(endless)).toMatch(/Swipe up to slide your Islander right, or down to slide left\. Double tap to toss a net\.$/);
      expect(surfaceLabel(endless, true)).toMatch(/Slide anywhere to move your Islander\. Hold to keep tossing nets\.$/);
      // Waiting after Pause, a double tap only starts the count, and during the count nothing moves.
      expect([surfaceLabel(endless, false, 'tap'), surfaceLabel(endless, true, 'tap'), surfaceLabel(endless, false, 'count')].map((l) => l.split('. ')[1]))
        .toEqual(['Double tap to keep playing.', 'Tap to keep playing.', 'Get ready.']);
      expect(surfaceLabel(endless)).toMatch(endless ? /^Palm grove, Free Play\. / : /^Palm grove\. /);
    }
    expect(groveSurfaceLabel()).toBe('Number Grove beach. Find the beetle with the answer, and double tap it.');
    expect(groveSurfaceLabel(true)).toContain('press to toss a net');
  });

  it('counts Help\'s dots in plain words, one or more', () => {
    expect([dotsLabel([true]), dotsLabel([true, true]), dotsLabel([false, false, true]), dotsLabel([false])]).toEqual(['1 object', '2 objects', '1 object, 2 crossed out', '0 objects, 1 crossed out']);
  });
});

/** Every screen the spec frames, its top and bottom safe areas, and the header's `overlayTop` there. */
const SCREENS = [
  { name: 'compact phone', w: 375, h: 667, top: 20, bottom: 0 },
  { name: 'standard phone', w: 390, h: 844, top: 47, bottom: 34 },
  { name: 'large phone', w: 430, h: 932, top: 59, bottom: 34 },
  { name: 'iPad mini portrait', w: 744, h: 1133, top: 24, bottom: 20 },
  { name: 'iPad mini landscape', w: 1133, h: 744, top: 24, bottom: 20 },
  { name: 'iPad 10.9" portrait', w: 820, h: 1180, top: 24, bottom: 20 },
  { name: 'iPad 10.9" landscape', w: 1180, h: 820, top: 24, bottom: 20 },
  { name: 'large phone landscape', w: 932, h: 430, top: 0, bottom: 21 },
  { name: 'standard phone landscape', w: 844, h: 390, top: 0, bottom: 21 },
  { name: 'compact phone landscape', w: 667, h: 375, top: 0, bottom: 0 },
  { name: 'small Android landscape', w: 640, h: 360, top: 0, bottom: 0 },
] as const;
const overlayTopOf = (s: (typeof SCREENS)[number]) => (s.w > s.h && s.h <= 450 ? 0 : s.top + 48);

/** Every worked hint a served Number Grove round can show: each fact of each proved seed of each level. */
function everyHint() {
  const seen = new Map<string, boolean[][]>();
  for (const level of groveLevels) for (const seed of provedGrove.levels[level.id]) for (const f of roundFacts(level, seed)) {
    if (!seen.has(f.prompt)) seen.set(f.prompt, palmWorkedHint({ prompt: f.prompt, answer: f.answer }).groups);
  }
  return seen;
}

/** The highest any leaf shield is drawn, read from its own model: above this line there is only sand. */
const SHIELDS_TOP = SHIELD_Y + Math.min(...([1, 2, 3] as const).map((wear) => { const g = shieldGeometry(wear), top = screenBounds(g).minY; g.dispose(); return top; }));

describe('Number Grove at the largest text (up to 2×), on every screen', () => {
  it('ends the hint above the drawn leaf shields', () => {
    expect(HINT_END_Y).toBeLessThanOrEqual(SHIELDS_TOP);
    expect(SHIELDS_TOP - HINT_END_Y).toBeLessThan(8);
  });

  const hints = everyHint();

  it('knows every hint a round can show, the tall subtraction ones included', () => {
    expect(hints.size).toBeGreaterThan(40);
    expect(hints.has('18 − 9 = ?') || [...hints.keys()].some((p) => /^1[5-9] − /.test(p))).toBe(true);
  });

  for (const s of SCREENS) {
    it(`keeps Help, every worked hint and "Try another" whole, on screen and clear of the beetles on the ${s.name} (${s.w}×${s.h})`, () => {
      const f = groveFraming(s.w, s.h, stageInsets(overlayTopOf(s)));
      const place = groveHelpPlace(f);
      // The board may run under the home indicator, so the hint keeps above it as well as above the edge.
      const bottom = s.h - Math.max(s.bottom, EDGE / 2);
      const at = (y: number) => f.boxTop + y * f.scale;
      // Help starts below the beetles' tap columns, and stays inside the grove.
      expect(place.help.top).toBeGreaterThanOrEqual(at(PICK_BOTTOM) - 1e-6);
      expect(place.help.left).toBeGreaterThanOrEqual(f.boxLeft);
      expect(place.help.left + place.help.width).toBeLessThanOrEqual(f.boxLeft + f.boxWidth + 1e-6);
      expect(place.help.top + helpHeight()).toBeLessThanOrEqual(bottom);
      // "Try another" sits under the beetles' badges and ends above Help, so it never covers the button.
      expect(place.notice.top).toBeGreaterThan(at(HOVER_Y));
      expect(place.notice.top + noticeHeight(f.sideHud)).toBeLessThanOrEqual(place.help.top);
      let worst = 0;
      for (const [prompt, groups] of hints) {
        const p = groveHelpPlace(f, groups);
        const end = hintBottom(p, groups);
        worst = Math.max(worst, end);
        expect(end, `${prompt} on the ${s.name}`).toBeLessThanOrEqual(bottom);
        if (!f.sideHud) {
          // On a tall screen, or an iPad on its side, the hint hides neither the leaf shields nor the launcher under them.
          expect(end, `${prompt} over the shields on the ${s.name}`).toBeLessThanOrEqual(at(SHIELDS_TOP));
        }
        // Every row holds ten, or what is left: up to ten dots never read as two numbers, and eighteen reads as ten and eight.
        for (const g of groups) expect(dotRows(g, dotsPerRow(hintWidth(p), p.grid)).map((r) => r.length), `${prompt} on the ${s.name}`).toEqual(g.length <= 10 ? [g.length] : [10, g.length - 10]);
        // Every row of dots fits inside the cream card, which is never wider than HINT_MAX_W (an iPad in portrait).
        const width = hintWidth(p), per = dotsPerRow(width, p.grid);
        expect(width).toBeLessThanOrEqual(Math.min((p.hint ?? p.help).width, HINT_MAX_W));
        const widest = Math.min(per, Math.max(...groups.map((g) => g.length)));
        expect(widest * p.grid.cell + (widest - 1) * p.grid.gap + 2 * HINT_PAD, `${prompt} on the ${s.name}`).toBeLessThanOrEqual(width + 1e-6);
      }
      if (f.sideHud) {
        // A short landscape phone: the hint sits in the right margin, under the side stats, inside the screen.
        expect(place.hint).not.toBeNull();
        expect(place.hint!.top).toBeGreaterThanOrEqual(sideStatsBottom());
        expect(place.hint!.left).toBeGreaterThanOrEqual(f.boxLeft + f.boxWidth);
        expect(place.hint!.left + place.hint!.width).toBeLessThanOrEqual(s.w - EDGE + 1e-6);
      } else expect(place.hint).toBeNull();
      expect(worst).toBeGreaterThan(place.help.top);
    });
  }

  it('fits the carried edge: 18 − 9 at 667×375 with the largest text keeps every dot on screen', () => {
    const f = groveFraming(667, 375, stageInsets(0));
    const place = groveHelpPlace(f);
    const groups = palmWorkedHint({ prompt: '18 − 9 = ?', answer: 9 }).groups;
    const perRow = dotsPerRow(place.hint!.width, place.grid);
    expect(dotRows(groups[0], perRow).length).toBe(Math.ceil(18 / perRow));
    expect(place.hint!.top + hintHeight(groups, place.hint!.width, place.grid)).toBeLessThanOrEqual(375 - EDGE / 2);
    // Before PP1.14 this hint stacked under Help in the grove's own column, which ran past the bottom edge.
    const stacked = place.help.top + helpHeight() + 6 + hintHeight(groups, place.help.width, place.grid);
    expect(stacked).toBeGreaterThan(375);
  });

  it('keeps 18 − 9 inside the hint card on an iPad in portrait, in two rows rather than one wide one', () => {
    for (const [w, h] of [[744, 1133], [820, 1180]] as const) {
      const f = groveFraming(w, h, stageInsets(72));
      const groups = palmWorkedHint({ prompt: '18 − 9 = ?', answer: 9 }).groups;
      const place = groveHelpPlace(f, groups);
      // Help's column is wider than the card here, and would hold all eighteen in one row: the card and the cap of ten make it two.
      expect(place.hint).toBeNull();
      expect(place.help.width).toBeGreaterThan(HINT_MAX_W + 100);
      expect(18 * DOTS_ROOMY.cell + 17 * DOTS_ROOMY.gap + 2 * HINT_PAD).toBeLessThanOrEqual(place.help.width);
      expect(hintWidth(place)).toBe(HINT_MAX_W);
      const per = dotsPerRow(hintWidth(place), place.grid);
      expect(per * place.grid.cell + (per - 1) * place.grid.gap + 2 * HINT_PAD).toBeLessThanOrEqual(HINT_MAX_W);
      expect(dotRows(groups[0], per).length).toBe(2);
      expect(hintBottom(place, groups)).toBeLessThanOrEqual(h - 20);
    }
  });

  it('reads every text at its largest size from the same caps the board uses', () => {
    expect([HELP_TEXT_MAX, HINT_TEXT_MAX, DOT_TEXT_MAX].every((m) => m > 1 && m <= 2)).toBe(true);
    expect(helpHeight()).toBeGreaterThanOrEqual(44);
  });

  it('says a prompt the way it reads, and the next fact after a right answer', () => {
    expect(spokenPrompt('3 + 2 = ?')).toBe('3 plus 2 equals what?');
    expect(spokenPrompt('18 − 9 = ?')).toBe('18 minus 9 equals what?');
    expect(nextFactWords('4 + 5 = ?')).toBe('Next: 4 plus 5 equals what?');
    expect(PICK_TOP).toBeLessThan(HOVER_Y);
  });
});

describe('offline', () => {
  it('has no way to reach the network anywhere in the 3D grove or the shared 3D kit', () => {
    const files: string[] = [];
    const walk = (dir: string) => { for (const f of readdirSync(dir)) { const p = join(dir, f); if (statSync(p).isDirectory()) walk(p); else if (/\.tsx?$/.test(f)) files.push(p); } };
    walk('src/arcade/games/palm-patrol');
    walk('src/arcade/kit3d');
    expect(files.length).toBeGreaterThan(40);
    for (const f of files) expect(readFileSync(f, 'utf8'), f).not.toMatch(/\bfetch\(|XMLHttpRequest|WebSocket|EventSource|https?:\/\//);
  });
});
