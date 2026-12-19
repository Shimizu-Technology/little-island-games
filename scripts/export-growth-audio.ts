/** Run with npm exec --yes --package=tsx@4.20.6 -- tsx scripts/export-growth-audio.ts */
import { existsSync, writeFileSync } from "node:fs";
import { levelSpeech } from "../src/learn/levelSpeech";
import { growthTracks } from "../src/learn/growth/content";
const speech: Record<string, string> = {
  ...levelSpeech,
  "voice-preview": "Let’s try this together. You can take your time. Tap Show me whenever you would like a little help.",
  "growth-help": "Read or hear the question, then choose an answer or put the pieces in order. Show me explains the idea. When you are ready, tap Next idea.",
};
for (const [game, stages] of Object.entries(growthTracks)) for (const [stage, track] of Object.entries(stages)) for (const q of track.questions) {
  const key = `growth-${game}-${stage}-${q.id}`;
  if (speech[`${key}-prompt`]) throw new Error(`Duplicate question ${key}`);
  speech[`${key}-prompt`] = [q.context, q.prompt].filter(Boolean).join(" ");
  speech[`${key}-explanation`] = q.explanation;
}
async function write() {
  // The private word check is left out of the public export, so there these lines are written unchecked.
  // Where scripts/words exists, a missing or broken check still stops the export.
  if (existsSync(new URL("./words", import.meta.url))) {
    const { admitGenerated } = await import("./words/generated-admission.mjs");
    admitGenerated(process.cwd(), "speech", Object.values(speech).flatMap(text => text.match(/\p{L}+/gu) ?? []));
  }
  writeFileSync("scripts/learn/growth.json", JSON.stringify(speech, null, 2) + "\n");
  console.log(`Exported ${Object.keys(speech).length} offline growth lines`);
}
void write();
