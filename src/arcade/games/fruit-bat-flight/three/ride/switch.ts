/**
 * PROTOTYPE (p1.21, design round only; never merges). A web-only look switch read from the page's URL:
 *
 *   ?ride=now   today's build: the Islander under the woven glider, Tavi alongside (the default).
 *   ?ride=A     the Islander rides Tavi, grown big enough to carry them; no Tavi alongside.
 *   ?ride=B     the Islander rides a bigger, plainer fruit bat; small Tavi still flies alongside.
 *   ?look=raised | now   World 1's raised light, foliage, trunks, fruit and effects (A and B default to raised).
 *   ?saddle=island | sunhat | explorer | starlight   force one saddle (A) or blanket (B) for the stills.
 *   ?oval=1     draw the touch oval over the rider, for the fit check.
 *
 * It changes only what is drawn: the rules, levels, proved data and the hit oval are untouched.
 * On a device (no `location`) everything reads as `now`.
 */
import type { OutfitId } from '../../../../progress';

export type RideKind = 'now' | 'A' | 'B';
export type RideSwitch = {
  readonly ride: RideKind;
  readonly raised: boolean;
  readonly saddle: OutfitId | null;
  readonly oval: boolean;
};

const SADDLES: readonly OutfitId[] = ['island', 'sunhat', 'explorer', 'starlight'];

export function readRideSwitch(search: string | null | undefined = (globalThis as { location?: { search?: string } }).location?.search): RideSwitch {
  const params = new URLSearchParams(search ?? '');
  const r = (params.get('ride') ?? 'now').toUpperCase();
  const ride: RideKind = r === 'A' ? 'A' : r === 'B' ? 'B' : 'now';
  const look = params.get('look');
  const raised = look === 'raised' ? true : look === 'now' ? false : ride !== 'now';
  const s = params.get('saddle') as OutfitId | null;
  return { ride, raised, saddle: s && SADDLES.includes(s) ? s : null, oval: params.get('oval') === '1' };
}

const KEY = 'little-island.proto.ride';
/**
 * The switch for this tab: read from the URL when it names one, kept in the tab's session storage so it
 * survives the app's own navigation (which drops the query), and read back from there otherwise.
 */
export function rideSwitch(): RideSwitch {
  const g = globalThis as { location?: { search?: string }; sessionStorage?: Storage };
  const search = g.location?.search ?? '';
  try {
    if (/[?&](ride|look|saddle|oval)=/.test(search)) {
      g.sessionStorage?.setItem(KEY, search);
      return readRideSwitch(search);
    }
    const kept = g.sessionStorage?.getItem(KEY);
    if (kept) return readRideSwitch(kept);
  } catch {
    // No storage: the URL alone.
  }
  return readRideSwitch(search);
}
