import React from "react";
import { TextInput, View } from "react-native";
import { Chip, Copy, styles } from "../components/ui";
import { newMatch, type Match } from "../games/match";
import type { Learner } from "../learn/learners";
import type { Strength } from "./games/beach-ball/play/state";
import { clipLearnerName, type FamilyPartner, type PartnerChoice } from "./familyLearners";
export type ArcadeFamily = {
  mode: "solo" | "together"; strength: Strength; names: [string, string];
  /**
   * Player 2's resolved learner and look in a two-player round of a level whose play entry turns on
   * `familyLearners`. It is absent in every other round, so today's games see the family they always did.
   */
  partner?: FamilyPartner;
};
/** Saved-learner choices for Player 2, given only when the play entry's `familyLearners` is on for this level. */
export type FamilySetupLearners = { people: readonly Pick<Learner, "id" | "name">[]; choice: PartnerChoice; onChoice: (choice: PartnerChoice) => void };
export function FamilySetup({ mode, strength, match, onMode, onStrength, onMatch, learners }: {
  mode: ArcadeFamily["mode"]; strength: Strength; match: Match;
  onMode: (mode: ArcadeFamily["mode"]) => void; onStrength: (strength: Strength) => void;
  onMatch: React.Dispatch<React.SetStateAction<Match>>;
  /** Leaving this out keeps today's two name inputs exactly as before. */
  learners?: FamilySetupLearners;
}) {
  const rename = (i: number, value: string) => onMatch(previous => {
    const next = newMatch(previous.names.map((n, j) => i === j ? value : n));
    return { ...next, names: next.names.map((n, j) => i === j ? value : n) as [string, string] };
  });
  const tidy = () => onMatch(previous => ({ ...previous, names: newMatch(previous.names).names }));
  return <View style={{ width: "100%", gap: 10 }}>
    <View style={{ flexDirection: "row", justifyContent: "center", gap: 8 }}>
      <Chip selected={mode === "solo"} onPress={() => onMode("solo")}>With Bibi</Chip>
      <Chip selected={mode === "together"} onPress={() => onMode("together")}>2 players</Chip>
    </View>
    {mode === "together" ? <>
      <Copy style={{ textAlign: "center" }}>Sit at opposite ends. Both paddles move at once.</Copy>
      {match.names.map((name, i) => learners && i === 1 ? <SavedPartner key={i} name={name} learners={learners} rename={rename} tidy={tidy}/> :
        <TextInput key={i} accessibilityLabel={`Player ${i + 1} name`} value={name} maxLength={16} style={styles.input}
          onChangeText={value => rename(i, value)} onEndEditing={tidy}/>)}
      <Copy style={{ textAlign: "center" }}>Family match · {match.wins[0]} : {match.wins[1]}</Copy>
    </> : <View style={{ flexDirection: "row", justifyContent: "center", flexWrap: "wrap", gap: 7 }}>
      {(["gentle", "steady", "zippy"] as const).map(value => <Chip key={value} selected={strength === value} onPress={() => onStrength(value)}>{value === "gentle" ? "• Gentle" : value === "steady" ? "•• Steady" : "••• Zippy"}</Chip>)}
    </View>}
  </View>;
}
/**
 * Player 2's name input and saved-learner chips. The input takes up to 24 code points, as a saved learner's name
 * does, so it never uses `maxLength`, which counts UTF-16 units on the web. Typing clears a picked chip, and picking
 * a chip fills the input with that learner's full name. Tapping the chip already picked changes nothing, and leaving
 * the input empty drops the choice, so the box shows the match's own Player 2 name again.
 */
function SavedPartner({ name, learners, rename, tidy }: { name: string; learners: FamilySetupLearners; rename: (i: number, value: string) => void; tidy: () => void }) {
  const { people, choice, onChoice } = learners;
  return <View style={{ width: "100%", gap: 8 }}>
    <TextInput accessibilityLabel="Player 2 name" value={choice.text ?? name} style={styles.input}
      onChangeText={value => { const text = clipLearnerName(value); onChoice({ text }); rename(1, text); }}
      onEndEditing={() => { if (choice.text !== undefined && !choice.text.trim()) onChoice({}); tidy(); }}/>
    {people.length > 0 && <>
      <Copy style={{ textAlign: "center" }}>Or pick Player 2:</Copy>
      <View style={{ flexDirection: "row", justifyContent: "center", flexWrap: "wrap", gap: 6 }}>
        {people.map(p => <Chip key={p.id} selected={choice.learner === p.id} label={`Player 2 is ${p.name}`} numberOfLines={1}
          onPress={() => { if (choice.learner === p.id) return; onChoice({ text: p.name, learner: p.id }); rename(1, p.name); tidy(); }}>{p.name}</Chip>)}
      </View>
    </>}
  </View>;
}
