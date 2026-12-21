/**
 * Number Grove in 3D (spec: Number Grove, "Everything around the game"). A Number Grove level plays the 3D grove
 * only while the off switch holds Number Grove and the level has seeds the planning bot proved
 * (`patrol/numberGroveProved.ts`); every round plays one of those seeds and never an unproved one. This module
 * also holds the 3D Number Grove's own card line, Helper line and result line. It loads with the arcade, so it
 * starts nothing: the board itself loads only when a 3D round first shows it.
 */
import type { ArcadeLevel, ArcadeResult } from '../../../types';
import { groveLevel, type GroveLevel, type GroveResult } from '../patrol/numberGrove';
import { provedGrove } from '../patrol/numberGroveProved';

/** The proved seeds for a Number Grove level; empty when none are proved. */
export function groveProvedPool(level: Pick<ArcadeLevel, 'id'>): readonly number[] {
  return provedGrove.levels[level.id] ?? [];
}

/** The 3D Number Grove level for this one, or null when it has no proved seeds (today's 2D board plays it). */
export function numberGrove3D(level: Pick<ArcadeLevel, 'id' | 'world'>): GroveLevel | null {
  if (level.world !== 'learn') return null;
  const own = groveLevel(level.id);
  return own && groveProvedPool(own).length ? own : null;
}

/** The proved seed a round plays, chosen by the round's own entropy. */
export function groveServedSeed(level: Pick<ArcadeLevel, 'id'>, entropy: number): number {
  const pool = groveProvedPool(level);
  if (!pool.length) throw new Error(`${level.id} has no proved seeds`);
  return pool[(entropy >>> 0) % pool.length];
}

/** The goal line on a 3D Number Grove level card and at the start of its round. */
export const GROVE_GOAL = 'Tap the beetle with the answer, or slide under it and tap.';
/** What Helper does in the 3D Number Grove: no hearts, no timer, so only the glow. */
export const GROVE_HELPER = 'The beetle with the answer glows. Same stars.';
/**
 * The shared screen's own Helper line, which today's Palm Patrol entry leaves to the screen. Every level the
 * 3D Number Grove does not play keeps exactly this line.
 */
export const SCREEN_HELPER = 'Slower play. Five hearts. Same stars.';
/** The first-answer tip, gone once the round's first husk is tossed. */
export const GROVE_TIP = 'Tap a beetle, or slide and tap ↑';
/** What a screen reader hears on the beach: the beetles themselves are buttons, the one move it needs (in a browser, `web`, a press). */
export const groveSurfaceLabel = (web = false) => (web ? 'Number Grove beach. Slide to move your Islander, or press to toss a net.'
  : 'Number Grove beach. Find the beetle with the answer, and double tap it.');
/** A group of Help's dots as a screen reader says it: "5 objects", or "5 objects, 4 crossed out". */
export function dotsLabel(group: readonly boolean[]): string {
  const left = group.filter(Boolean).length, out = group.length - left;
  return `${left} ${left === 1 ? 'object' : 'objects'}${out ? `, ${out} crossed out` : ''}`;
}
/** A beetle button for a screen reader: "Beetle 1: 4". */
export const beetleLabel = (slot: number, value: number) => `Beetle ${slot + 1}: ${value}`;
/** A math prompt as a screen reader says it: "3 + 2 = ?" is "3 plus 2 equals what?". */
export const spokenPrompt = (prompt: string) => prompt.replace('= ?', 'equals what?').replace('+', 'plus').replace('−', 'minus');
/** Said as the next fact is asked, after a right answer. */
export const nextFactWords = (prompt: string) => `Next: ${spokenPrompt(prompt)}`;
/** Said as the last fact is matched. */
export const GROVE_DONE = 'Every fact matched!';
/** The fact line in the slim bar: "Fact 2/4". */
export const factLine = (matched: number, facts: number) => `Fact ${Math.min(facts, matched + 1)}/${facts}`;

/** The result line under the stars: facts matched and retries, never hearts, dives or a time limit. */
export function groveDetail(matched: number, misses: number) {
  return `Facts matched ${matched} · ${misses} ${misses === 1 ? 'retry' : 'retries'}`;
}
/** The shared screen's result from the rules', with the 3D result line and nothing the shared card doesn't read. */
export function groveTerminal(r: GroveResult, matched: number, misses: number): ArcadeResult {
  return { cleared: r.cleared, outcome: r.outcome, stars: r.stars, score: r.score, detail: groveDetail(matched, misses), ...(r.facts ? { facts: r.facts } : {}) };
}
