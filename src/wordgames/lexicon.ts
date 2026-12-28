import { arcadeDares } from '../arcade/dares';
import { allArcadeGames } from '../arcade/registry';
import { arcadeIds, type ArcadeId } from '../arcade/types';
import { badgeInfo, tracks as badgeTracks, type BadgeId } from '../badges/engine';
import { catalog as boardCatalog } from '../board/index';
import { HABITATS, PLACES } from '../explore/activities';
import { TOPICS, WORLDS } from '../explore/content';
import { QUALITY_GUIDANCE } from '../explore/guidance';
import { games as classicGames } from '../games/index';
import { FLOAT_EXPERIMENTS } from '../learn/games/float-sink/stages';
import { tasks as scienceTasks, type Game as ScienceGame } from '../learn/games/weather-watch/model';
import { discoveryTracks } from '../learn/growth/discovery';
import { numberTracks } from '../learn/growth/numbers';
import { catalog } from '../library/catalog';
import { DISCOVERY_LABS } from '../library/labs/registry';
import { mysteryInstructions } from '../mystery/instructions';
import { PARTY_PACKS } from '../party/content';
import { headStarts, rivalFor } from '../playPolicies/rivals';
import { COURSES } from '../racer/courses';
import { legacyWordRescue } from '../../content/words/registry';

export interface TrieNode { children: Map<string, TrieNode>; word?: string }
export function buildTrie(words: ReadonlySet<string>): TrieNode {
  const root: TrieNode = { children: new Map() };
  for (const word of words) {
    let node = root;
    for (const letter of word) {
      let child = node.children.get(letter);
      if (!child) { child = { children: new Map() }; node.children.set(letter, child); }
      node = child;
    }
    node.word = word;
  }
  return root;
}
/**
 * Crab Crossing's world details as they were when children found words in them. A saved round is refused if
 * one of its words has left this list, and an earlier build refuses a word it never had. So these two stay
 * in the list word for word while the Arcade shows newer text.
 */
const FROZEN_DETAILS: Readonly<Record<string, string>> = {
  'crab-crossing/w3': 'Follow the moon to your burrow.',
  'crab-crossing/w6': 'Hop between small islands and moving logs.',
  'reef-builder/w4': 'Cross-currents leave rocky spaces to build around.',
  'reef-builder/w5': 'Sheltered fish need winding channels.',
  'reef-builder/w6': 'Plan around scattered reef islands.',
};
/**
 * Fruit Bat Flight's tagline as it was when children found words in it. The shelf shows a newer one once the
 * whole new game is on (src/arcade/registry.ts), so the list reads this copy whatever that switch says.
 */
const FROZEN_TAGLINES: Readonly<Record<string, string>> = {
  'fruit-bat-flight': 'Little wings. A glowing forest adventure.',
};
/**
 * The arcade games whose words are in the list: the nine 4.0.0 (21) had, which are the first nine of the append-only
 * `arcadeIds` (src/arcade/types.ts). A new game's name, tagline and world words, and turning a game on or off, never
 * change which saved Word Hunt and Anagrams rounds any build accepts. Each must have its entry: a missing one throws
 * rather than leave its words out, since a word that leaves the list refuses a child's saved round.
 */
export const FROZEN_ARCADE_IDS: readonly ArcadeId[] = arcadeIds.slice(0, 9);
/**
 * Dares whose words change with a game's switch, by slot (src/arcade/dares.ts), each title and detail as it read
 * when children found words in it. The list reads these copies whatever the switches say, so it keeps every word
 * of today's text and takes none from the new. Fruit Bat Flight's new ones (4048, 4049) say "golden fruit", and
 * GOLDEN was never in the list; Canoe Cargo's 3D hold (4064, 4065) words its details differently.
 */
const FROZEN_DARES: Readonly<Record<number, readonly [title: string, detail: string]>> = {
  4048: ['Collect 15 fruit', 'Fly through the fruit. Bumps are fine.'],
  4049: ['Collect 28 fruit', 'Fly through the fruit in the gusts. Bumps are fine.'],
  4064: ['Two canoes at once', 'Send two canoes with one piece.'],
  4065: ['Three canoes at once', 'Send three canoes with one piece.'],
};
let lexicon: ReadonlySet<string> | undefined;
let trie: TrieNode | undefined;
/** Existing human-facing Library, Explore, game help, Word Rescue, science and maths prose only.
 * Reading snapshots belong exclusively to their branded provenance boundary. Never read distractors, code or metadata. */
export function getWordLexicon(): ReadonlySet<string> {
  if (lexicon) return lexicon;
  const words = new Set<string>();
  const prose = (value: string) => {
    // Whole alphabetic tokens only: do not turn URLs, underscores, digits or contractions into answers.
    for (const token of value.replace(/https?:\/\/\S+/gi, '').split(/\s+|[.,!?;:()“”"/—–]+/u)) {
      const word = token.toUpperCase();
      if (/^[A-Z]{3,8}$/.test(word)) words.add(word);
    }
  };
  for (const tracks of [discoveryTracks, numberTracks])
    for (const stages of Object.values(tracks)) for (const stage of Object.values(stages)) {
      prose(stage.label); prose(stage.description);
      for (const question of stage.questions) {
        prose(question.prompt); if (question.context) prose(question.context); prose(question.explanation);
      }
    }
  const science = (game: ScienceGame) => {
    // Three authored variants cover the existing task text; no generated IDs, labels or answer choices are read.
    for (let level = 1; level <= 5; level++) for (let seed = 0; seed < 3; seed++)
      for (const task of scienceTasks(game, level, seed)) {
        // Gauge titles are abbreviated weekday chart labels, not prose.
        if (task.kind !== 'gauge') prose(task.title);
        prose(task.goal); prose(task.fact); prose(task.notice);
      }
  };
  science('weather-watch'); science('food-web'); science('space-station');
  for (const experiment of FLOAT_EXPERIMENTS) {
    prose(experiment.title); prose(experiment.question); prose(experiment.hint); prose(experiment.why);
  }
  legacyWordRescue.forEach(item => { prose(item[0]); prose(item[2]); });
  for (const entry of catalog) {
    prose(entry.title);
    if (entry.legacy) {
      prose(entry.legacy.short); prose(entry.legacy.deeper); prose(entry.legacy.question);
    }
    const item = entry.item;
    if (!item) continue;
    prose(item.label.text);
    if (item.type === 'topic') Object.values(item.layers).forEach(layer => layer.forEach(sentence => prose(sentence.text)));
    if (item.type === 'prayer') item.sentences.forEach(sentence => prose(sentence.text));
    if (item.type === 'book') item.pages.forEach(page => page.sentences.forEach(sentence => prose(sentence.text)));
  }
  for (const world of WORLDS) {
    prose(world.title); prose(world.invitation); prose(world.activity);
  }
  for (const topic of TOPICS) {
    prose(topic.title); prose(topic.short); prose(topic.deeper); prose(topic.question);
  }
  for (const [key, text] of Object.entries(QUALITY_GUIDANCE)) {
    // Skip phonetic pronunciation guides like "fight oh plank ton".
    if (!key.startsWith('term-')) prose(text);
  }
  for (const lab of DISCOVERY_LABS) {
    prose(lab.title); prose(lab.tagline); lab.searchTags.forEach(prose);
  }
  for (const info of Object.values(boardCatalog)) {
    prose(info.name); prose(info.description); prose(info.rule); prose(info.lesson);
  }
  for (const info of Object.values(classicGames)) {
    prose(info.name); prose(info.tag); prose(info.description); prose(info.help);
  }
  for (const course of COURSES) {
    prose(course.name); prose(course.subtitle); prose(course.lesson);
  }
  for (const text of Object.values(mysteryInstructions)) prose(text);
  for (const pack of PARTY_PACKS) {
    prose(pack.name); prose(pack.description);
    for (const entry of pack.words) prose(entry.word);
  }
  for (const id of FROZEN_ARCADE_IDS) {
    const game = allArcadeGames.find(g => g.id === id);
    if (!game) throw new Error(`Missing frozen arcade game: ${id}`);
    prose(game.name); prose(FROZEN_TAGLINES[game.id] ?? game.tagline);
    // A found word that leaves this list refuses a child's whole save, so new world text must keep every old word (FROZEN_DETAILS)
    // (tests/crossing-dares.test.ts checks against the words of 4.0.0 (21)).
    for (const world of game.worlds) { prose(world.name); prose(FROZEN_DETAILS[`${game.id}/${world.id}`] ?? world.detail); }
  }
  for (const dare of arcadeDares) {
    // Only the frozen games' dares: a later game's dares never add words.
    if (!FROZEN_ARCADE_IDS.includes(dare.game)) continue;
    // Crab Crossing's two dares change their words with the board that plays their level. A saved round is
    // checked against this list, so a word must not come or go with them. They add none of their own.
    if (dare.game === 'crab-crossing') continue;
    const [title, detail] = FROZEN_DARES[dare.slot] ?? [dare.title, dare.detail];
    prose(title); prose(detail);
  }
  for (const habitat of HABITATS) {
    prose(habitat.animal); prose(habitat.home); prose(habitat.why);
  }
  for (const place of PLACES) {
    prose(place.name); prose(place.clue); prose(place.fact);
  }
  for (const game of ['coconut-drop', 'fishing-nets', 'hidden-canoes', 'shell-pits', 'checkers'] as const) {
    for (const strength of ['gentle', 'growing', 'challenge'] as const) {
      const rival = rivalFor(game, strength);
      prose(rival.who); prose(rival.plays);
    }
    for (const edge of headStarts(game)) {
      prose(edge.label); prose(edge.detail);
    }
  }
  for (const track of badgeTracks) {
    if (track === 'chamoru') continue;
    for (const tier of [1, 2, 3, 4] as const) {
      const info = badgeInfo(`${track}-${tier}` as BadgeId);
      prose(info.name); prose(info.rule);
    }
  }
  lexicon = words;
  return lexicon;
}
export function getWordTrie() { return trie ??= buildTrie(getWordLexicon()); }
export function isValidPrefix(prefix: string) {
  let node = getWordTrie();
  for (const letter of prefix.toUpperCase()) { const next = node.children.get(letter); if (!next) return false; node = next; }
  return true;
}
