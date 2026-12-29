/**
 * order p2.07 (issue #518): Number Stand leaves World 1 exactly as it was. Its stored proofs (order/proved.ts) and the
 * plan of every served seed (order/plan.ts, as the difficulty table reads it) are digested here and compared with the
 * digests taken on `program/4.0` at 8c36f063 (re-taken there after Phase 1's p1.18-p1.24 changed World 1's fruit), before Number Stand's engine hunks. A bot round on W1-1 and W1-8, Helper
 * off and on, is digested too (every sight and finger place, frame by frame), so the engine's new branch changes nothing a World 1 round does.
 */
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { levelRound } from '../src/arcade/games/tall-order/order/difficulty';
import { orderLevels } from '../src/arcade/games/tall-order/order/levels';
import { provedLevels, provedSeeds } from '../src/arcade/games/tall-order/order/proved';
import { runBot } from '../src/arcade/games/tall-order/order/prove';

const digest = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex');

/** Taken at program/4.0 8c36f063, with this test file alone added. */
const AT_BASE = {
  proofs: 'e1503cd6040bd88afd1540229eac6ea3a2a8416e6845073bf61981186ed67f49',
  plans: 'f015ec36cfaf98244aa4418c5887c9bcc62d8b23b7b8990dca6333adc1c5eae8',
  rounds: '46bc8978fed875240097d05d303606cf7122e98de00e6aa324887465d4c41f01',
};

describe('World 1 is unchanged by Number Stand', () => {
  it('its stored proofs are byte-identical', () => {
    expect(digest({ levels: provedLevels, seeds: provedSeeds() })).toBe(AT_BASE.proofs);
  });

  it('every served seed plans exactly the same drops and orders', () => {
    expect(digest(orderLevels.map(level => level.seeds.map(seed => levelRound(level, seed))))).toBe(AT_BASE.plans);
  });

  it('a bot round on W1-1 and W1-8, Helper off and on, ends exactly as before', () => {
    // Every sight and finger place of each round, frame by frame, and what it scored.
    const rounds = [orderLevels[0], orderLevels[7]].flatMap(level => [false, true].map(helper => runBot(level, level.seeds[0], { helper, record: true })));
    expect(digest(rounds)).toBe(AT_BASE.rounds);
  }, 120_000);
});
