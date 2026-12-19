/**
 * Spoken lines and their recordings (p1.12, issue #177). The words live in scripts/arcade-speech.json;
 * the clips in both voices were made from scripts/learn/arcade.json (tests/neural-audio.test.ts binds
 * the clips to that manifest). A line whose words changed is listed in src/arcade/unrecorded.ts and
 * stays quiet, so a child never hears the old words. When the lead records it, this test fails until
 * the list is emptied, and from then on every line must match its recording word for word.
 */
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, describe, expect, it, vi } from 'vitest';
import speech from '../scripts/arcade-speech.json';
import recorded from '../scripts/learn/arcade.json';
import { UNRECORDED } from '../src/arcade/unrecorded';

await vi.hoisted(async () => {
  const { default: Module } = await import('node:module');
  (Module as unknown as { _extensions: Record<string, (m: { exports: unknown }, path: string) => void> })._extensions['.wav'] = (m, path) => { m.exports = path; };
});
const spoken = vi.hoisted(() => [] as string[]);
vi.mock('expo-audio', () => ({
  createAudioPlayer: () => ({ play() {}, pause() {}, remove() {}, seekTo: async () => {}, addListener: () => ({ remove() {} }) }),
  useAudioPlayer: () => ({ play() {}, pause() {} }),
}));
vi.mock('../src/components/Audio', () => ({ useSoundControls: () => ({ play: (key: string) => { spoken.push(key); return true; }, stop() {} }) }));
vi.mock('react-native', () => ({ Platform: { OS: 'ios' } }));
vi.mock('react-native-reanimated', () => ({ useReducedMotion: () => false }));
vi.mock('expo-haptics', () => ({ impactAsync: async () => {}, notificationAsync: async () => {}, selectionAsync: async () => {}, ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));

const { useArcadeAudio } = await import('../src/arcade/audio');

const lines = speech as Record<string, string>, clips = recorded as Record<string, string>;
let tree: ReactTestRenderer | undefined;
afterEach(async () => {
  if (tree) await act(async () => tree!.unmount());
  tree = undefined;
  spoken.length = 0;
  vi.unstubAllGlobals();
});

describe('spoken lines and their recordings', () => {
  it('lists exactly the lines whose recordings speak other words', () => {
    for (const key of UNRECORDED) {
      expect(lines, key).toHaveProperty(key);
      // Recorded now? Then empty UNRECORDED in the same commit as the clips.
      expect(clips[key], `${key} has been recorded: remove it from src/arcade/unrecorded.ts`).not.toBe(lines[key]);
    }
    for (const [key, text] of Object.entries(lines)) if (!UNRECORDED.has(key)) expect(clips[key], key).toBe(text);
  });

  it('says Crab Crossing\'s intro in one or two short sentences, with no burrow and no arrows', () => {
    // The same keys as before (tests/arcade-plays.test.ts): the lead's recording replaces the clips in place.
    for (const key of ['arcade-crab-intro', 'arcade-crab-learn']) {
      const text = lines[key];
      expect(text, key).not.toMatch(/burrow|arrow/i);
      const sentences = text.split(/(?<=[.!?])\s+/);
      expect(sentences.length, key).toBeLessThanOrEqual(2);
      for (const s of sentences) expect(s.split(/\s+/).length, s).toBeLessThanOrEqual(14);
    }
  });

  it('never plays a clip that speaks old words; every other line plays as before', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    let say: (key: string) => boolean = () => false;
    function Probe() {
      say = useArcadeAudio('crab-crossing', { sound: true, effects: true } as never, false, true, true).say;
      return null;
    }
    await act(async () => { tree = create(<Probe/>); });
    for (const key of UNRECORDED) expect(say(key), key).toBe(false);
    // The list is usually empty, so list a line for a moment: it must go quiet, and speak again once it is off the list.
    expect(UNRECORDED.has('arcade-crab-learn')).toBe(false);
    (UNRECORDED as Set<string>).add('arcade-crab-learn');
    try { expect(say('arcade-crab-learn')).toBe(false); } finally { (UNRECORDED as Set<string>).delete('arcade-crab-learn'); }
    expect(spoken).toEqual([]);
    expect(say('arcade-crab-learn')).toBe(true);
    expect(spoken).toEqual(['arcade-crab-learn']);
  });

  it('speaks Rail Parade\'s new intro, recorded word for word', () => {
    // One spoken intro serves every Rail Parade world, so its words hold for the 3D parade and the old board alike.
    expect(lines['arcade-rail-intro']).toBe('Lead the chicks home. Swipe to turn. Watch for the edge, your parade, and the tree snake when he comes.');
    expect(lines['arcade-rail-intro']).not.toMatch(/arrow|tap|brown/i);
    expect(UNRECORDED.has('arcade-rail-intro')).toBe(false);
    expect(clips['arcade-rail-intro']).toBe(lines['arcade-rail-intro']);
  });

  it('speaks Clever Chicks\' new intro, recorded word for word', () => {
    // Clever Chicks plays in the 3D garden from p1.12: one swipe, one step, onto the answers in order.
    expect(lines['arcade-rail-learn']).toBe('One swipe, one step. Step onto the numbers in order, or spell the picture word. The parade waits for you.');
    expect(lines['arcade-rail-learn']).not.toMatch(/collect|arrow|tap|hurry/i);
    expect(UNRECORDED.has('arcade-rail-learn')).toBe(false);
    expect(clips['arcade-rail-learn']).toBe(lines['arcade-rail-learn']);
  });
});
