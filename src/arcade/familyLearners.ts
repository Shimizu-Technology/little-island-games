/**
 * Saved learners as Player 2 in a family match. This is the pure lookup behind a play entry's
 * `familyLearners` opt-in: it never imports a screen, so any two-player game can share it.
 *
 * Player 2 gets a saved learner's Islander only from a picked chip (by learner ID) or from a typed
 * full name that matches exactly one saved learner. Every other case, a remembered name included,
 * gets the neutral coral Islander, so Player 2 never borrows another child's profile by accident.
 */
import { defaultLook, type IslanderLook } from "../islander/look";
import { familyLearners as starterLearners, type Learner } from "../learn/learners";
import { personFor } from "../personalization/model";
import type { Save } from "../state/validation";

/** The longest saved learner name, counted in code points the way `src/learn/learners.ts` counts it. */
export const LEARNER_NAME_MAX = 24;

/** The neutral Islander that Player 2 shows when no single saved learner is chosen. */
export const coralIslander: IslanderLook = Object.freeze({ ...defaultLook, outfit: "polo-shorts", palette: "coral" });

/** Typed text cut to 24 code points, so accented letters and emoji count once each, as they do in a saved name. */
export function clipLearnerName(raw: string): string {
  const points = [...raw];
  return points.length > LEARNER_NAME_MAX ? points.slice(0, LEARNER_NAME_MAX).join("") : raw;
}

/** The form saved and typed names are compared in: trimmed, with runs of spaces collapsed to one, ignoring case. */
export const nameKey = (name: string) => name.trim().replace(/\s+/g, " ").toLocaleLowerCase();

/** The saved learners Player 2 can pick from, in their saved order. */
export const savedLearners = (save: Pick<Save, "learning">): readonly Learner[] => (save.learning ?? starterLearners()).people;

/**
 * What Player 2 has chosen in Family Setup. The text is the full typed name and stays unset until Player 2 types
 * or picks a chip, so a remembered name never picks a profile by itself. The learner is a picked chip's learner ID,
 * and typing clears it.
 */
export type PartnerChoice = { text?: string; learner?: string };

/**
 * Player 2's resolved learner ID (null for the neutral coral Islander) and the look to draw. A game that keeps
 * Player 2's Islander across rounds holds this learner ID rather than working it out again from a name.
 */
export type FamilyPartner = { learner: string | null; look: IslanderLook };

/**
 * The saved learners offered as Player 2 chips. The active learner is already Player 1, and the shared family profile
 * is nobody in particular, so neither gets a chip. A typed name is still looked up among every saved learner.
 */
export const partnerChips = (save: Save, owner: string): readonly Learner[] => savedLearners(save).filter(p => p.id !== owner && p.id !== "family");

/**
 * Player 2's learner and look. A picked chip gives exactly that learner, and the neutral coral Islander once that
 * learner is no longer saved, so a deleted pick never falls through to another child with the same name. With no
 * chip picked, the full typed name is compared with every saved name, before and apart from the 16-character cut
 * that `newMatch` makes, and it matches only when exactly one saved learner has that name. Player 1's look is never
 * read or changed here.
 */
export function partnerFor(save: Save, choice: PartnerChoice): FamilyPartner {
  const people = savedLearners(save);
  if (choice.learner !== undefined) return people.some(p => p.id === choice.learner) ? { learner: choice.learner, look: personFor(save, choice.learner).look } : { learner: null, look: coralIslander };
  const key = choice.text === undefined ? "" : nameKey(choice.text);
  const matches = key ? people.filter(p => nameKey(p.name) === key) : [];
  return matches.length === 1 ? { learner: matches[0].id, look: personFor(save, matches[0].id).look } : { learner: null, look: coralIslander };
}
