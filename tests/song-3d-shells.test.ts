/**
 * The 3D Shell Song shells, and the colour check this test alone owns (spec: "The shore, the shells
 * and the look", "A colour-blind child", ruling H15; Testing Decisions, "Colour check").
 *
 * The check recomputes the closest-pair CIEDE2000 between the shipped lit colours under typical
 * vision, protanopia, deuteranopia and tritanopia (Machado, Oliveira and Fernandes 2009, full
 * severity) over the 3-, 4-, 5- and 6-shell sets in slot order, and fails below 10. It also fails if
 * the 3- or 4-shell set holds more than two of green, red, yellow and blue. The guide's distance from
 * its unlit and lit colours, and the drawn lit-to-unlit luminance, belong to the scene test (SS1.10).
 */
import { describe, expect, it } from 'vitest';
import { apart, rgb, SIGHT_NAMES, type Sight } from './helpers/crossing-colour';
import { shellArts } from '../src/arcade/games/shell-song/illustrated';
import { SONG3D_MAX_SHELLS, SONG3D_MIN_SHELLS, SONG3D_SHELLS, song3DShellSet } from '../src/arcade/games/shell-song/song/shells';

/** The spec's table, copied: slot, id, shell, picture, lit, guide, unlit. */
const SPEC = [
  [0, 'lagoon', 'striped turban', 'diamond', '#5EBDDA', '#4793AA', '#2F6474'],
  [1, 'violet', 'auger spire', 'square', '#9C68F3', '#784FBD', '#513482'],
  [2, 'mint', 'sundial shell', 'star', '#99FBD4', '#76C4A5', '#508771'],
  [3, 'sunset', 'helmet conch', 'crescent', '#EF914D', '#BA703A', '#804B25'],
  [4, 'gold', 'top shell', 'triangle', '#F7D131', '#C0A224', '#846F15'],
  [5, 'coral', 'spotted cowrie', 'circle', '#EA5257', '#B63E42', '#7D282B'],
] as const;

const FLOOR = 10;
type Pair = { distance: number; between: string };
/** The closest two colours of a set, as one kind of sight sees them. */
function closest(colours: readonly { id: string; hex: string }[], sight: Sight): Pair {
  let best: Pair = { distance: Infinity, between: '' };
  for (let i = 0; i < colours.length; i++)
    for (let j = i + 1; j < colours.length; j++) {
      const distance = apart(rgb(colours[i].hex), rgb(colours[j].hex), sight);
      if (distance < best.distance) best = { distance, between: `${colours[i].id}/${colours[j].id}` };
    }
  return best;
}

/**
 * The four hues a leader's pads use, by HSL hue angle (design judgement, wide bands on the colour
 * wheel): red 345–15°, yellow 40–70°, green 75–170°, blue 175–250°. Orange and violet are none of them.
 */
type Hue = 'red' | 'yellow' | 'green' | 'blue';
function hueOf(hex: string): Hue | null {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255), max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  if (d === 0) return null;
  const h = (max === r ? 60 * (((g - b) / d) % 6) : max === g ? 60 * ((b - r) / d + 2) : 60 * ((r - g) / d + 4)) + 360;
  const deg = h % 360;
  return deg >= 345 || deg < 15 ? 'red' : deg >= 40 && deg < 70 ? 'yellow' : deg >= 75 && deg < 170 ? 'green' : deg >= 175 && deg < 250 ? 'blue' : null;
}

/** Every way a set of lit colours fails the check; empty when it passes. */
function colourCheck(order: readonly { id: string; hex: string }[]): string[] {
  const failures: string[] = [];
  for (let n = SONG3D_MIN_SHELLS; n <= Math.min(SONG3D_MAX_SHELLS, order.length); n++) {
    const set = order.slice(0, n);
    for (const sight of SIGHT_NAMES) {
      const { distance, between } = closest(set, sight);
      if (distance < FLOOR) failures.push(`${n} shells, ${sight}: ${between} ${distance.toFixed(1)}`);
    }
    const leaders = new Set(set.map(c => hueOf(c.hex)).filter(Boolean));
    if (n <= 4 && leaders.size > 2) failures.push(`${n} shells hold ${[...leaders].sort().join(', ')}`);
  }
  return failures;
}
const shipped = SONG3D_SHELLS.map(s => ({ id: s.id, hex: s.lit }));

describe('3D Shell Song shells', () => {
  it('are the six shells of the spec, in the new slot order, with their exact colours', () => {
    expect(SONG3D_SHELLS.map(s => [s.slot, s.id, s.shell, s.symbol, s.lit, s.guide, s.unlit])).toEqual(SPEC);
    expect(SONG3D_SHELLS.every(s => s.voice.length > 0)).toBe(true);
    expect(new Set(SONG3D_SHELLS.map(s => s.voice)).size).toBe(6);
  });

  it('keep each shell\'s 2D id and picture in the sand', () => {
    const twoD = new Map(shellArts.map(a => [a.id, a.symbol]));
    for (const s of SONG3D_SHELLS) expect(twoD.get(s.id), s.id).toBe(s.symbol);
    expect(new Set(SONG3D_SHELLS.map(s => s.id))).toEqual(new Set(twoD.keys()));
  });

  it('a smaller round uses the lowest slots, and only 3 to 6 shells exist', () => {
    expect(song3DShellSet(3).map(s => s.id)).toEqual(['lagoon', 'violet', 'mint']);
    expect(song3DShellSet(4).map(s => s.id)).toEqual(['lagoon', 'violet', 'mint', 'sunset']);
    expect(song3DShellSet(5).map(s => s.id)).toEqual(['lagoon', 'violet', 'mint', 'sunset', 'gold']);
    expect(song3DShellSet(6)).toEqual(SONG3D_SHELLS);
    for (const n of [2, 7, 4.5, NaN]) expect(() => song3DShellSet(n), String(n)).toThrow(RangeError);
  });
});

describe('the colour check (sole owner)', () => {
  it('names the shells\' hues as the check reads them', () => {
    expect(Object.fromEntries(SONG3D_SHELLS.map(s => [s.id, hueOf(s.lit)]))).toEqual({ lagoon: 'blue', violet: null, mint: 'green', sunset: null, gold: 'yellow', coral: 'red' });
  });

  it.each([3, 4, 5, 6])('the %i-shell set in slot order: closest pair at least 10 under every kind of sight', n => {
    const set = shipped.slice(0, n);
    for (const sight of SIGHT_NAMES) {
      const { distance, between } = closest(set, sight);
      expect(distance, `${n} shells, ${sight}, ${between}`).toBeGreaterThanOrEqual(FLOOR);
    }
  });

  it('matches the closest pairs the spec reports, set by set', () => {
    // Spec table "By set, in the new slot order": typical, protanopia, deuteranopia, tritanopia.
    const spec: Record<number, Record<Sight, number>> = {
      3: { normal: 27.6, protanopia: 21.5, deuteranopia: 16.5, tritanopia: 13.4 },
      4: { normal: 27.6, protanopia: 21.5, deuteranopia: 16.5, tritanopia: 13.4 },
      5: { normal: 26.2, protanopia: 16.6, deuteranopia: 11.7, tritanopia: 13.4 },
      6: { normal: 23.7, protanopia: 16.6, deuteranopia: 10.5, tritanopia: 12.3 },
    };
    const found = Object.fromEntries([3, 4, 5, 6].map(n => [n, Object.fromEntries(SIGHT_NAMES.map(s => [s, Math.round(closest(shipped.slice(0, n), s).distance * 10) / 10]))]));
    console.log('3D shells, closest lit pair by set and sight (CIEDE2000):', JSON.stringify(found));
    for (const n of [3, 4, 5, 6]) for (const s of SIGHT_NAMES) expect(found[n][s], `${n} shells, ${s}`).toBe(spec[n][s]);
  });

  it('the 3- and 4-shell sets hold at most two of green, red, yellow and blue', () => {
    for (const n of [3, 4]) expect(new Set(shipped.slice(0, n).map(c => hueOf(c.hex)).filter(Boolean)).size, `${n} shells`).toBeLessThanOrEqual(2);
  });

  it('passes the shipped colours with nothing to report', () => {
    expect(colourCheck(shipped)).toEqual([]);
  });

  it('fails a set whose closest pair is below 10', () => {
    // Today's 2D glows in today's 2D order: coral and sunset come within 10 under every sight.
    const failures = colourCheck(shellArts.map(a => ({ id: a.id, hex: a.glow })));
    expect(failures.some(f => /coral\/sunset/.test(f))).toBe(true);
    // One near twin is enough to fail, under typical vision too.
    const twin = [...shipped.slice(0, 3), { id: 'twin', hex: '#9A6AF1' }];
    expect(colourCheck(twin)).toContain(`4 shells, normal: violet/twin ${closest(twin, 'normal').distance.toFixed(1)}`);
  });

  it('fails a 3- or 4-shell set that holds more than two of the four hues', () => {
    const by = (ids: string[]) => ids.map(id => shipped.find(c => c.id === id)!);
    expect(colourCheck(by(['coral', 'gold', 'lagoon', 'violet', 'mint', 'sunset']))).toContain('3 shells hold blue, red, yellow');
    expect(colourCheck(by(['lagoon', 'mint', 'coral', 'violet', 'sunset', 'gold']))).toContain('3 shells hold blue, green, red');
    expect(colourCheck(by(['lagoon', 'violet', 'mint', 'coral', 'sunset', 'gold']))).toContain('4 shells hold blue, green, red');
    expect(colourCheck(by(['lagoon', 'violet', 'sunset', 'mint', 'gold', 'coral']))).toEqual([]);
  });
});
