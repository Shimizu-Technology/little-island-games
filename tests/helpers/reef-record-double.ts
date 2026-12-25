/**
 * A controllable stand-in for the device key-value store the unfinished-reef records live in. It holds Puzzles'
 * `cove-device-v1` row too, so a test can show that nothing a Reef record does ever reaches it.
 *
 * Every call can be made to fail, to take longer than the 2 s bound (`slow`), to never finish (`hang`), or to wait
 * until the test lets it go (`hold`). `settleAll` ends every call still waiting, so the app's one record queue drains
 * before the next test.
 */
import { reefOnly, type ReefRecordStorage } from '../../src/state/reefRecordKeys';

export type Method = 'get' | 'set' | 'remove' | 'keys';
export type Fault = 'fail' | 'slow' | 'hang' | 'hold';
/** Past the 2 s bound. */
export const SLOW_MS = 2_500;
type Waiting = { method: Method; key?: string; release: () => void; fail: () => void };

export function reefDouble() {
  const data = new Map<string, string>();
  const calls: { method: Method; key?: string }[] = [];
  const once: Record<Method, { fault: Fault; key?: string }[]> = { get: [], set: [], remove: [], keys: [] };
  const always: Partial<Record<Method, Fault>> = {};
  const waiting: Waiting[] = [];
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const call = async <T,>(method: Method, key: string | undefined, run: () => T): Promise<T> => {
    calls.push({ method, key });
    const at = once[method].findIndex(f => f.key === undefined || f.key === key);
    const fault = at >= 0 ? once[method].splice(at, 1)[0].fault : always[method];
    if (fault === 'fail') throw new Error('The device store could not do that.');
    if (fault) {
      let entry: Waiting | undefined;
      const outcome = await new Promise<boolean>((resolve) => {
        entry = { method, key, release: () => resolve(true), fail: () => resolve(false) };
        waiting.push(entry);
        if (fault === 'slow') { const t = setTimeout(() => { timers.delete(t); entry!.release(); }, SLOW_MS); timers.add(t); }
      });
      waiting.splice(waiting.indexOf(entry!), 1);
      if (!outcome) throw new Error('The device store gave up.');
    }
    return run();
  };
  const raw: ReefRecordStorage = {
    get: key => call('get', key, () => data.get(key) ?? null),
    set: (key, value) => call('set', key, () => { data.set(key, value); }),
    remove: key => call('remove', key, () => { data.delete(key); }),
    keys: () => call('keys', undefined, () => [...data.keys()]),
  };
  return {
    data, calls, waiting,
    /** What the app's adapter sees: the same guard the native and web stores use. */
    storage: reefOnly(raw),
    /** The next call of `method` gets `fault`; give several to queue several. */
    next(method: Method, ...faults: Fault[]) { once[method].push(...faults.map(fault => ({ fault }))); },
    /** The same, only for calls on `key`. */
    nextOn(key: string, method: Method, ...faults: Fault[]) { once[method].push(...faults.map(fault => ({ fault, key }))); },
    /** Every call of `method` gets `fault`, or none again with `undefined`. */
    always(method: Method, fault?: Fault) { always[method] = fault; },
    /** Lets every waiting call finish (or fail), and every slow one at once. */
    settleAll(fail = true) { for (const t of timers) clearTimeout(t); timers.clear(); for (const w of [...waiting]) (fail ? w.fail : w.release)(); },
    reset() {
      this.settleAll(); data.clear(); calls.length = 0;
      for (const m of Object.keys(once) as Method[]) { once[m] = []; delete always[m]; }
    },
    snapshot: () => Object.fromEntries([...data.entries()].sort(([a], [b]) => a.localeCompare(b))),
  };
}
export const double = reefDouble();
