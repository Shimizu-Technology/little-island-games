import type { Save } from './validation';
import { familyLearners, recordLearning } from '../learn/learners';
import { validPracticeSettings, type PracticeSettings } from '../practice/types';
import { playableArcade, validLevelId, type ArcadeId, type LevelId } from '../arcade/types';

/** One cleared arcade learning level's result: the level's skill, and whether the round was helped. */
export type ArcadeLearningCredit = { game: ArcadeId; level: LevelId; round: string; skill: string; helped: boolean; config: PracticeSettings };
/** The arcade finish the store accepted last, kept in memory only. A credit must name exactly this round. */
export type AcceptedArcadeFinish = { epoch: number; owner: string; game: ArcadeId; level: LevelId | 'endless'; round: string; cleared: boolean };
/** The learning note item an arcade learning round writes, next to `warmup-<n>` and `arcade-chest`. */
export const arcadeLearningItem = 'arcade-level';
const SKILL = /^(num|read)\.[a-z0-9-]{1,40}$/;

/**
 * Records one learning result for a cleared arcade learning level, under the same practice game and stage the
 * three-question warmup uses. It is separate from `applyWarmup`, whose three-result rule protects the real panel.
 * The round must be the arcade finish the store accepted last, for the active learner and this restore generation,
 * cleared, on a learning level. Each round is credited at most once. No completion reward is added here: the
 * cleared level's stars already earn its arcade (and subject) badge credit through `rewardTransitions`.
 */
export function applyArcadeLearning(save: Save, credit: ArcadeLearningCredit, finish: AcceptedArcadeFinish | null, expectedEpoch: number, epoch: number): Save {
  const owner = save.learning?.active ?? 'family';
  const { game, level, round, skill, helped, config } = credit;
  if (expectedEpoch !== epoch || !finish || finish.epoch !== epoch || finish.owner !== owner || !finish.cleared) return save;
  if (finish.round !== round || finish.game !== game || finish.level !== level) return save;
  if (!playableArcade(game) || !validLevelId(level) || !level.startsWith('learn-') || typeof helped !== 'boolean' || typeof skill !== 'string' || !SKILL.test(skill) || !validPracticeSettings(config)) return save;
  // The accepted finish is also in the saved arcade progress: the round is finished and the level holds stars.
  const people = save.arcade?.people, person = people && Object.hasOwn(people, owner) ? people[owner] : undefined;
  if (!person || !person.rounds.includes(round) || !person.games[game]?.stars[level]) return save;
  // A save from before learners existed reads as the family learner, as recordLearning itself does.
  const learner = (save.learning ?? familyLearners()).people.find(p => p.id === owner);
  const item = `${round}:${arcadeLearningItem}`;
  if (!learner || Object.values(learner.notes).some(note => note.items.includes(item))) return save;
  const math = skill.startsWith('num.');
  const stage = math ? config.mathStage ?? (config.limit === 10 ? 'easy' : 'medium') : config.readingStage ?? 'easy';
  const learning = recordLearning(save.learning, owner, math ? 'quick-practice' : 'which-one', stage, skill, arcadeLearningItem, round, helped);
  return learning === save.learning ? save : { ...save, learning };
}
