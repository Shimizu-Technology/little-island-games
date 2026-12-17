import React, { type ReactNode } from 'react';
import { useActiveIslanderLook } from './active';
import { IslanderLookContext } from './lookContext';

/** Shares the active learner's Islander look with art that must not import the store. */
export function ActiveLookProvider({ children }: { children: ReactNode }) {
  return <IslanderLookContext.Provider value={useActiveIslanderLook()}>{children}</IslanderLookContext.Provider>;
}
