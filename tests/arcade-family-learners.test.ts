/**
 * Issue #278 (BB1.10): the pure Player 2 lookup behind a play entry's `familyLearners` opt-in. Player 2 gets a
 * saved learner's Islander only from a picked chip (by learner ID) or a typed full name that matches exactly one
 * saved learner, and every other case gets the neutral coral Islander. All names here are made up.
 */
import { describe, expect, it } from "vitest";
import { clipLearnerName, coralIslander, LEARNER_NAME_MAX, nameKey, partnerChips, partnerFor, savedLearners } from "../src/arcade/familyLearners";
import { cleanName, newMatch } from "../src/games/match";
import { defaultLook, type IslanderLook } from "../src/islander/look";
import { validLearners, type Learner, type Learners } from "../src/learn/learners";
import { personFor, starterPerson, withoutLearner } from "../src/personalization/model";
import { emptySave, type Save } from "../src/state/validation";

const learner = (id: string, name: string): Learner => ({ id, name, skills: {}, notes: {}, choices: {} });
const looks: Record<string, IslanderLook> = {
  family: { ...defaultLook },
  tester: { ...defaultLook, skinTone: "cocoa", hat: "cap" },
};
// Each made-up learner gets its own look, so a test can tell exactly whose Islander Player 2 got.
const lookFor = (id: string, i: number): IslanderLook => looks[id] ?? { ...defaultLook, hairColor: i % 2 ? "lagoon" : "plum", skinTone: i % 3 ? "sand" : "earth", accessory: i % 2 ? "glasses" : "backpack", hat: i % 4 ? "sunhat" : "none" };
function saveWith(...extra: [string, string][]): Save {
  const people = [learner("family", "Family practice"), learner("tester", "Tester"), ...extra.map(([id, name]) => learner(id, name))];
  const learning: Learners = { active: "tester", people };
  expect(validLearners(learning)).toBe(true);
  return { ...emptySave(), learning, personalization: { version: 1, catalogVersion: 1, people: Object.fromEntries(people.map((p, i) => [p.id, { ...starterPerson(p.id === "family"), look: lookFor(p.id, i) }])) } };
}
const lookOf = (save: Save, id: string) => personFor(save, id).look;

// A 24-code-point name with accents and emoji: 26 UTF-16 units, so a web `maxLength={24}` would cut it short.
const LONG = "Zoë Ångström 🌺🐠 Reef Kid";
// Two valid names: the shorter has 22 code points and 24 UTF-16 units, and the longer adds "XY".
const SHORT22 = "Shell Cove Tide 🌊🐚 Ali";
const LONG24 = `${SHORT22}XY`;

describe("the 24-code-point rule", () => {
  it("counts code points, not UTF-16 units", () => {
    expect([...LONG].length).toBe(LEARNER_NAME_MAX);
    expect(LONG.length).toBe(26);
    expect([[...SHORT22].length, SHORT22.length]).toEqual([22, 24]);
    expect([[...LONG24].length, LONG24.length]).toEqual([24, 26]);
    expect(clipLearnerName(LONG)).toBe(LONG);
    expect(clipLearnerName(LONG24)).toBe(LONG24);
    // A UTF-16 cut at 24 units would turn the longer name into the shorter one. The code-point cut never does.
    expect(LONG24.slice(0, 24)).toBe(SHORT22);
    expect(clipLearnerName(`${LONG}!`)).toBe(LONG);
    expect(clipLearnerName(`${LONG24}🌴🌴`)).toBe(LONG24);
  });

  it("normalises saved and typed names the same way", () => {
    expect(nameKey("  Coral   Bay ")).toBe("coral bay");
    expect(nameKey("Coral  Bay")).toBe(nameKey("coral bay"));
    expect(nameKey(LONG)).toBe(nameKey(` ${LONG.toUpperCase()} `));
  });
});

describe("Player 2's learner and look", () => {
  it("uses the neutral coral Islander until Player 2 types or picks", () => {
    const save = saveWith(["reef-kid", "Reef Kid"]);
    expect(coralIslander).toEqual({ ...defaultLook, outfit: "polo-shorts", palette: "coral" });
    expect(Object.isFrozen(coralIslander)).toBe(true);
    expect(partnerFor(save, {})).toEqual({ learner: null, look: coralIslander });
    expect(partnerFor(save, { text: "" })).toEqual({ learner: null, look: coralIslander });
    expect(partnerFor(save, { text: "   " })).toEqual({ learner: null, look: coralIslander });
  });

  it("finds a 24-character name with accents and emoji, by chip and typed", () => {
    const save = saveWith(["long-name", LONG]);
    expect(partnerFor(save, { text: LONG, learner: "long-name" })).toEqual({ learner: "long-name", look: lookOf(save, "long-name") });
    expect(partnerFor(save, { text: LONG })).toEqual({ learner: "long-name", look: lookOf(save, "long-name") });
    expect(partnerFor(save, { text: `  ${LONG.toLowerCase()} ` }).learner).toBe("long-name");
    // The match's own name is still cut to 16, and never used for the lookup.
    expect([...newMatch(["Tester", LONG]).names[1]].length).toBe(16);
    expect(partnerFor(save, { text: newMatch(["Tester", LONG]).names[1] }).learner).toBeNull();
  });

  it("never matches the shorter learner when the longer 24-character name is typed", () => {
    const save = saveWith(["short", SHORT22], ["long", LONG24]);
    expect(partnerFor(save, { text: LONG24 }).learner).toBe("long");
    expect(partnerFor(save, { text: clipLearnerName(LONG24) }).learner).toBe("long");
    expect(partnerFor(save, { text: SHORT22 }).learner).toBe("short");
    expect(partnerFor(save, { text: LONG24 }).look).toEqual(lookOf(save, "long"));
  });

  it("treats a double-spaced restored name as a duplicate of the single-spaced one", () => {
    const save = saveWith(["bay-one", "Coral  Bay"], ["bay-two", "Coral Bay"]);
    for (const text of ["Coral Bay", "Coral  Bay", "coral bay", " CORAL   BAY "]) expect(partnerFor(save, { text }), text).toEqual({ learner: null, look: coralIslander });
    expect(partnerFor(save, { text: "Coral  Bay", learner: "bay-one" })).toEqual({ learner: "bay-one", look: lookOf(save, "bay-one") });
    expect(partnerFor(save, { text: "Coral Bay", learner: "bay-two" })).toEqual({ learner: "bay-two", look: lookOf(save, "bay-two") });
  });

  it("never turns a remembered 16-character name into the shorter prefix learner", () => {
    const save = saveWith(["prefix", "abcdefghijklmnop"], ["longer", "abcdefghijklmnopq"]);
    const remembered = cleanName("abcdefghijklmnopq", "");
    expect(remembered).toBe("abcdefghijklmnop");
    // A remembered name fills the match, not the choice, so Player 2 stays coral.
    expect(newMatch(["Tester", remembered]).names[1]).toBe("abcdefghijklmnop");
    expect(partnerFor(save, {})).toEqual({ learner: null, look: coralIslander });
    expect(partnerFor(save, { text: "abcdefghijklmnopq" }).learner).toBe("longer");
    expect(partnerFor(save, { text: "abcdefghijklmnopq", learner: "longer" }).learner).toBe("longer");
  });

  it("gives coral for duplicate names typed, and the exact learner by chip", () => {
    const save = saveWith(["kid-a", "Reef Kid"], ["kid-b", "Reef Kid"]);
    expect(partnerFor(save, { text: "Reef Kid" })).toEqual({ learner: null, look: coralIslander });
    expect(partnerFor(save, { text: "Reef Kid", learner: "kid-a" })).toEqual({ learner: "kid-a", look: lookOf(save, "kid-a") });
    expect(partnerFor(save, { text: "Reef Kid", learner: "kid-b" })).toEqual({ learner: "kid-b", look: lookOf(save, "kid-b") });
    expect(lookOf(save, "kid-a")).not.toEqual(lookOf(save, "kid-b"));
  });

  it("gives coral for a name that matches nobody", () => {
    const save = saveWith(["reef-kid", "Reef Kid"]);
    expect(partnerFor(save, { text: "Sandy Shore" })).toEqual({ learner: null, look: coralIslander });
    expect(partnerFor(save, { text: "Reef" })).toEqual({ learner: null, look: coralIslander });
  });

  it("gives coral when a picked learner is no longer saved, never falling through to the typed name", () => {
    const save = saveWith(["reef-kid", "Reef Kid"]);
    expect(partnerFor(save, { text: "Reef Kid", learner: "gone" })).toEqual({ learner: null, look: coralIslander });
    expect(partnerFor(save, { text: "Sandy Shore", learner: "gone" })).toEqual({ learner: null, look: coralIslander });
  });

  it("never moves a deleted pick to another learner with the same name", () => {
    const before = saveWith(["kid-a", "Reef Kid"], ["kid-b", "Reef Kid"]);
    const choice = { text: "Reef Kid", learner: "kid-a" };
    expect(partnerFor(before, choice).learner).toBe("kid-a");
    const after = withoutLearner(before, "kid-a");
    expect(savedLearners(after).map(p => p.id)).toEqual(["family", "tester", "kid-b"]);
    expect(partnerFor(after, { text: "Reef Kid" }).learner).toBe("kid-b");
    expect(partnerFor(after, choice)).toEqual({ learner: null, look: coralIslander });
  });

  it("offers chips for every saved learner but the active one and the family profile", () => {
    const save = saveWith(["kid-a", "Reef Kid"], ["kid-b", "Coral Bay"]);
    expect(partnerChips(save, "tester").map(p => p.id)).toEqual(["kid-a", "kid-b"]);
    expect(partnerChips(save, "kid-a").map(p => p.id)).toEqual(["tester", "kid-b"]);
    expect(partnerChips(save, "family").map(p => p.id)).toEqual(["tester", "kid-a", "kid-b"]);
    expect(partnerChips(saveWith(), "tester")).toEqual([]);
    // The typed-name lookup still searches every saved learner.
    expect(partnerFor(save, { text: "Tester" }).learner).toBe("tester");
    expect(partnerFor(save, { text: "Family practice" }).learner).toBe("family");
  });

  it("lists the saved learners in order, and the starter family learner without a learning save", () => {
    expect(savedLearners(saveWith(["reef-kid", "Reef Kid"])).map(p => p.id)).toEqual(["family", "tester", "reef-kid"]);
    expect(savedLearners(emptySave()).map(p => p.id)).toEqual(["family"]);
    expect(partnerFor(emptySave(), { text: "Family practice" }).learner).toBe("family");
  });

  it("never changes Player 1's look, whatever Player 2 chooses", () => {
    const save = saveWith(["kid-a", "Reef Kid"], ["kid-b", "Reef Kid"], ["long-name", LONG]);
    const before = JSON.stringify(save), player1 = personFor(save).look;
    expect(player1).toEqual(looks.tester);
    const choices = [{}, { text: "Reef Kid" }, { text: "Reef Kid", learner: "kid-a" }, { text: LONG }, { text: "Tester" }, { text: "Nobody" }, { learner: "tester" }];
    for (const choice of choices) {
      partnerFor(save, choice);
      expect(personFor(save).look, JSON.stringify(choice)).toEqual(player1);
    }
    expect(JSON.stringify(save)).toBe(before);
  });
});
