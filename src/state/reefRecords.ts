/**
 * Unfinished 3D reefs, kept on this device and outside the family save (spec Q7, *Saves* items 4 and 5).
 *
 * Each learner has at most one record, under `reef-3d-v1:<learner id>`. A record is offered only to the learner named
 * by its key and its `learner` field, and only while its `seal` equals that learner's Reef `{ stars, best }` (or
 * `"none"`). On every load the records are checked again against the family save, in this order:
 * - one that can't be parsed, or fails the record's own shape, is unreadable;
 * - one whose round is already in `person.rounds`, whose dare fails or names another level, whose learner is gone,
 *   whose level id is unknown, or whose key, `learner` or seal doesn't match, is dropped;
 * - one that then fails the injected 3D state check is unreadable.
 * An unreadable record is ignored for play, its key is left exactly as it was, and its raw text is copied once to
 * `reef-3d-preserved-<learner id>-<hash>`. One that can't be read at all (it failed twice, or the 2 s Reef phase ran
 * out) is left untouched, nothing is kept aside, and that learner is marked unsure for the session.
 *
 * Every write and removal changes the in-memory copy first, then runs on one serial record queue for the whole app.
 * That queue is not the family save's queue and is never waited on by it: trouble here can only ever cost an
 * unfinished reef. Each operation is bounded at 2 s. A learner is marked unsure only by a failed read (spec Z5) or by
 * one of their record operations missing that bound (Z7). One that fails outright leaves the record on the device as
 * it was and marks nothing. Either way the next operation waits for it, so operations land in the order they were issued.
 */
import { arcadeDare } from '../arcade/dares';
import { arcadeLearner } from '../arcade/progress';
import { validLevelId, type LevelId, type Stars } from '../arcade/types';
import { familyLearners } from '../learn/learners';
import { sha256Hex } from '../puzzles/sha256';
import { exactKeys, plain, uint } from './saveBits';
import { REEF_PRESERVED_PREFIX, REEF_RECORD_PREFIX, reefPreservedOwner, reefRecordOwner, type ReefRecordStorage } from './reefRecordKeys';
import type { Save } from './validation';

/** A learner's Reef progress when their round started: exactly `{ stars, best }`, or `"none"` with no Reef progress. */
export type ReefSeal = 'none' | { stars: Partial<Record<LevelId, Stars>>; best: number };
/** `state` is the 3D round, checked by the injected state check; this file never reads inside it. */
export type ReefRecord = { version: 1; learner: string; round: string; level: LevelId | 'endless'; dare?: number; helped: boolean; seal: ReefSeal; state: unknown };
/** A record as stored: its own fields are well formed, but its level id is not yet checked against the levels. */
export type StoredReefRecord = Omit<ReefRecord, 'level'> & { level: string };
/** The 3D state check, given by the Store's owner. It must not throw; one that does counts as a refusal. */
export type ReefStateCheck = (state: unknown, record: ReefRecord) => boolean;
/** Until the 3D reef is wired (RB1.03), no state is valid, so no record is ever offered. */
export const rejectReefState: ReefStateCheck = () => false;
/** What a bound reports: the work's own result, or `ok: false` when its time ran out first. */
export type Bound = <T>(work: Promise<T>) => Promise<{ ok: true; value: T } | { ok: false }>;
/**
 * `unsure` gates Start for the session: a failed read (Z5) or an operation past its 2 s bound (Z7). `unread` is only
 * the learners whose key the load could not read (Z4), until a write or removal of this session decides that key.
 */
export type ReefView = { records: Readonly<Record<string, ReefRecord>>; unsure: readonly string[]; unread: readonly string[] };

export const reefRecordKey = (learner: string) => `${REEF_RECORD_PREFIX}${learner}`;
/** Named by the text it holds, so the same unreadable text is only ever kept once. */
export const reefPreservedKey = (learner: string, raw: string) => `${REEF_PRESERVED_PREFIX}${learner}-${sha256Hex(raw).slice(0, 16)}`;
/** Every learner in a save. The family profile is one even when the save names no learners. */
export const reefLearners = (save: Save) => (save.learning ?? familyLearners()).people.map(p => p.id);
export function reefSeal(save: Save, learner: string): ReefSeal {
  const people = save.arcade?.people, person = people && Object.hasOwn(people, learner) ? people[learner] : undefined;
  const progress = person && Object.hasOwn(person.games, 'reef-builder') ? person.games['reef-builder'] : undefined;
  // No Reef stars and no best is "none" too: coaching or an outfit makes that empty progress mid-round, and changes
  // neither stars nor best (R10), so a round begun with "none" keeps its records.
  return progress && (progress.best > 0 || Object.keys(progress.stars).length > 0) ? { stars: { ...progress.stars }, best: progress.best } : 'none';
}
function sameSeal(a: ReefSeal, b: ReefSeal) {
  if (a === 'none' || b === 'none') return a === b;
  const ids = Object.keys(a.stars).sort();
  return a.best === b.best && ids.join() === Object.keys(b.stars).sort().join() && ids.every(id => a.stars[id as LevelId] === b.stars[id as LevelId]);
}
const validSeal = (v: unknown) => v === 'none' || plain(v) && exactKeys(v, ['stars', 'best']) && uint(v.best, 99999999) && plain(v.stars) && Object.entries(v.stars).every(([id, n]) => validLevelId(id) && (n === 1 || n === 2 || n === 3));
const KEYS = ['version', 'learner', 'round', 'level', 'helped', 'seal', 'state'];
/** The record's own fields. Its level id, dare, learner and seal are checked against the save by `reefRecordFits`. */
export function reefRecordShape(v: unknown): v is StoredReefRecord {
  if (!plain(v) || !exactKeys(v, Object.hasOwn(v, 'dare') ? [...KEYS, 'dare'] : KEYS)) return false;
  return v.version === 1 && typeof v.learner === 'string' && /^[a-z0-9-]{1,40}$/.test(v.learner) && typeof v.round === 'string' && /^[a-zA-Z0-9-]{1,80}$/.test(v.round)
    && typeof v.level === 'string' && (!Object.hasOwn(v, 'dare') || uint(v.dare)) && typeof v.helped === 'boolean' && validSeal(v.seal);
}
/** Whether a well-formed record under `key` may still be offered with this save. One that may not is dropped. */
export function reefRecordFits(save: Save, key: string, record: StoredReefRecord): record is ReefRecord {
  const owner = reefRecordOwner(key);
  if (owner === null || record.learner !== owner || !reefLearners(save).includes(owner)) return false;
  if (record.level !== 'endless' && !validLevelId(record.level)) return false;
  if (record.dare !== undefined) {
    const dare = arcadeDare(record.dare);
    if (!dare || dare.game !== 'reef-builder' || dare.level !== record.level) return false;
  }
  if (arcadeLearner(save.arcade, owner).rounds.includes(record.round)) return false;
  return sameSeal(record.seal, reefSeal(save, owner));
}
const passes = (check: ReefStateCheck, record: ReefRecord) => { try { return check(record.state, record) === true; } catch { return false; } };
export type ReefRead = { kind: 'none' } | { kind: 'keep'; record: ReefRecord } | { kind: 'drop' } | { kind: 'unreadable'; raw: string };
/**
 * What one stored text is. Its shape is checked first, then the save's checks (a failure drops it), and the 3D
 * state check last, so the state check only ever sees a record with a known level id, learner, dare and seal.
 * Anything but a string from the store counts as no record.
 */
export function readReefRecord(save: Save, key: string, raw: unknown, check: ReefStateCheck): ReefRead {
  if (typeof raw !== 'string') return { kind: 'none' };
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { return { kind: 'unreadable', raw }; }
  if (!reefRecordShape(parsed)) return { kind: 'unreadable', raw };
  if (!reefRecordFits(save, key, parsed)) return { kind: 'drop' };
  return passes(check, parsed) ? { kind: 'keep', record: parsed } : { kind: 'unreadable', raw };
}
const learnerKey = (learner: string) => /^[a-z0-9-]{1,40}$/.test(learner);
const settledOf = <T,>(work: () => Promise<T>) => { try { return work(); } catch (error) { return Promise.reject(error); } };
/** A failed read is tried once more, as the Store does for the notices row. */
const twice = async <T,>(work: () => Promise<T>) => { try { return await settledOf(work); } catch { return settledOf(work); } };

// One serial record queue for the app, shared by every Store a test or a fast refresh mounts. It never rejects.
let tail: Promise<void> = Promise.resolve();
async function drained() {
  let seen: Promise<void>;
  do { seen = tail; await seen; } while (seen !== tail);
}

/** The in-memory copy, the unsure flags and the record queue. The Store owns one; `changed` hands it each new view. */
export class ReefRecords {
  private memory: Readonly<Record<string, ReefRecord>> = {};
  private unsure = new Set<string>();
  /** Learners whose key the last load could not read: it may hold a record this session knows nothing of (Z4). */
  private unread = new Set<string>();
  /** How many record writes and removals each learner has issued, so a deferred removal can tell it is stale. */
  private issued = new Map<string, number>();
  constructor(private storage: ReefRecordStorage, private bound: Bound, private allowed: () => boolean, private changed: (view: ReefView) => void) {}
  view(): ReefView { return { records: this.memory, unsure: [...this.unsure].sort(), unread: [...this.unread].sort() }; }
  private publish(memory: Readonly<Record<string, ReefRecord>>) { this.memory = memory; this.changed(this.view()); }
  private flag(learner: string) { if (!this.unsure.has(learner)) { this.unsure.add(learner); this.changed(this.view()); } }
  private issue(learner: string) { const n = (this.issued.get(learner) ?? 0) + 1; this.issued.set(learner, n); return n; }
  private without(learner: string) { if (!Object.hasOwn(this.memory, learner)) return this.memory; const { [learner]: _gone, ...rest } = this.memory; return rest; }
  /**
   * Runs `op` after every operation issued before it has really finished. With `gated`, missing the 2 s bound marks
   * `learner` unsure (Z7). A failure marks nothing: what is on the device stays as it was.
   */
  private enqueue(learner: string, op: () => Promise<void>, gated = true) {
    tail = tail.then(async () => {
      if (!this.allowed()) return;
      const landed = settledOf(op).then(() => true, () => false);
      const bounded = await this.bound(landed);
      if (!bounded.ok && gated) this.flag(learner);
      await landed;
    }).catch(() => {});
  }
  /** The whole Reef phase failed: each learner counts as a failed read (Z5), and keeps what memory already had. */
  failedLoad(learners: readonly string[]) {
    for (const id of learners) { this.unsure.add(id); this.unread.add(id); }
    this.changed(this.view());
  }
  /**
   * The launch's Reef phase: waits for the record queue to drain, then reads every learner's record, all inside one
   * 2 s bound. It never throws. A learner whose read doesn't settle in time keeps whatever this session already had
   * in memory, their key is left as it is and nothing is kept aside.
   */
  async load(save: Save, check: ReefStateCheck, live: () => boolean): Promise<void> {
    const learners = reefLearners(save), before = new Map(learners.map(id => [id, this.issued.get(id) ?? 0]));
    const reads = new Map<string, ReefRead>(), seen: { keys: string[] | null } = { keys: null };
    let open = true;
    const read = async (key: string, owner: string) => {
      if (!open) return;
      try { const result = readReefRecord(save, key, await twice(() => this.storage.get(key)), check); if (open) reads.set(owner, result); } catch { /* Failed twice: unsure. */ }
    };
    const phase = (async () => {
      await drained();
      // Past the bound, nothing more is read.
      if (!open) return;
      await Promise.all([
        ...learners.map(id => read(reefRecordKey(id), id)),
        (async () => {
          let keys: string[];
          try { keys = await twice(() => this.storage.keys()); } catch { return; }
          if (!open) return;
          seen.keys = keys;
          // A record whose learner is gone: read it too, so an unreadable one is kept rather than dropped.
          await Promise.all(keys.map(key => [key, reefRecordOwner(key)] as const).filter(([, owner]) => owner !== null && !learners.includes(owner)).map(([key, owner]) => read(key, owner!)));
        })(),
      ]);
    })().catch(() => {});
    await this.bound(phase);
    open = false;
    if (!live()) return;
    const memory: Record<string, ReefRecord> = {};
    for (const [id, record] of Object.entries(this.memory)) if (learners.includes(id)) memory[id] = record;
    const drops: string[] = [], keep: [string, string][] = [];
    for (const [owner, result] of reads) {
      // A write or removal issued since the phase began is newer than what it read.
      if (learners.includes(owner) && (this.issued.get(owner) ?? 0) !== before.get(owner)) continue;
      if (result.kind === 'keep') memory[owner] = result.record;
      else if (learners.includes(owner)) delete memory[owner];
      if (result.kind === 'drop') drops.push(owner);
      if (result.kind === 'unreadable' && !seen.keys?.includes(reefPreservedKey(owner, result.raw))) keep.push([owner, result.raw]);
    }
    for (const id of learners) if (!reads.has(id)) { this.unsure.add(id); this.unread.add(id); } else this.unread.delete(id);
    // Like memory, `unread` names only this save's learners: a gone learner has no Start or 2D save to remove a key.
    for (const id of [...this.unread]) if (!learners.includes(id)) this.unread.delete(id);
    // A record already in memory is checked against this save as well.
    for (const [id, record] of Object.entries(memory)) if (!reefRecordFits(save, reefRecordKey(id), record)) delete memory[id];
    this.publish(memory);
    // A gone learner has no Start to gate, and a kept copy is no record: neither marks anyone unsure.
    for (const owner of drops) { this.issue(owner); this.enqueue(owner, () => this.storage.remove(reefRecordKey(owner)), learners.includes(owner)); }
    for (const [owner, raw] of keep) this.enqueue(owner, async () => {
      const key = reefPreservedKey(owner, raw);
      if (await this.storage.get(key) !== raw) await this.storage.set(key, raw);
    }, false);
  }
  /** Writes one learner's record: refused, changing nothing, unless the save would offer it back to that learner. */
  write(save: Save, record: ReefRecord, check: ReefStateCheck): boolean {
    // Checked exactly as the next load will read it: the stored text, parsed back.
    let raw: string;
    try { raw = JSON.stringify(record); } catch { return false; }
    const learner = typeof record?.learner === 'string' ? record.learner : '';
    const read = readReefRecord(save, reefRecordKey(learner), raw, check);
    if (read.kind !== 'keep') return false;
    const key = reefRecordKey(learner);
    this.issue(learner); this.unread.delete(learner);
    this.publish({ ...this.memory, [learner]: read.record });
    this.enqueue(learner, () => this.storage.set(key, raw));
    return true;
  }
  /** Removes one learner's record, in memory now and from the device in queue order. */
  remove(learner: string) {
    if (!learnerKey(learner)) return;
    this.issue(learner); this.unread.delete(learner);
    this.publish(this.without(learner));
    this.enqueue(learner, () => this.storage.remove(reefRecordKey(learner)));
  }
  /** A restore, start-fresh or a removed learner: each learner's record and preserved copies go. Nothing waits on it. */
  removeAll(learners: readonly string[]) {
    const ids = [...new Set(learners)].filter(learnerKey);
    if (!ids.length) return;
    const memory: Record<string, ReefRecord> = { ...this.memory };
    for (const learner of ids) { delete memory[learner]; this.unread.delete(learner); }
    this.publish(memory);
    for (const learner of ids) {
      this.issue(learner);
      this.enqueue(learner, async () => {
        await this.storage.remove(reefRecordKey(learner));
        for (const key of await this.storage.keys()) if (reefPreservedOwner(key) === learner) await this.storage.remove(key);
      });
    }
  }
  /**
   * A finish was accepted for `round`: its record leaves memory at once. The device removal waits for `familyWrite`,
   * that finish's family-save write, and goes only if it landed. It is scoped to the round, and does nothing if any
   * newer record write or removal for that learner was issued since. The finish also decides that learner's unread key
   * (Z4): its round-scoped removal is the only one it gets, so no later Start or 2D save removes it before that write lands.
   */
  finished(learner: string, round: string, familyWrite: Promise<boolean>) {
    if (!learnerKey(learner)) return;
    const n = this.issue(learner), wasUnread = this.unread.delete(learner);
    if (this.memory[learner]?.round === round) this.publish(this.without(learner));
    else if (wasUnread) this.changed(this.view());
    const current = () => this.issued.get(learner) === n;
    void familyWrite.then(landed => {
      if (!landed || !current()) return;
      this.enqueue(learner, async () => {
        if (!current()) return;
        const key = reefRecordKey(learner), raw = await this.storage.get(key);
        let stored: unknown = null;
        try { stored = raw === null ? null : JSON.parse(raw); } catch { return; }
        if (reefRecordShape(stored) && stored.round === round) await this.storage.remove(key);
      });
    }, () => {});
  }
}
