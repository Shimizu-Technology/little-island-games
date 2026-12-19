/**
 * The link between the Pause sheet's fixture control and the solo Free Play round under it. The round offers
 * the fixture while it is on screen in a test build, and the control shows only while something is offered, so
 * a release build, a level and a two-player match never show it.
 */
export type FixtureOffer = { readonly start: () => void; readonly started: boolean };

let offered: FixtureOffer | null = null;
const listeners = new Set<() => void>();

export const fixtureOffer = () => offered;

/** Offers the fixture until the returned function takes it back. */
export function offerFixture(offer: FixtureOffer): () => void {
  offered = offer;
  for (const tell of [...listeners]) tell();
  return () => {
    if (offered !== offer) return;
    offered = null;
    for (const tell of [...listeners]) tell();
  };
}

export function onFixtureOffer(tell: () => void): () => void {
  listeners.add(tell);
  return () => {
    listeners.delete(tell);
  };
}
