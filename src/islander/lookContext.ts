import { createContext, useContext } from 'react';
import { defaultLook, type IslanderLook } from './look';

/**
 * The look to draw for "you" in shared art (the Lagoon Run medallion). Screens provide the active
 * learner's look; art reads it here, so art files never import the store.
 */
export const IslanderLookContext = createContext<IslanderLook>(defaultLook);
export const useIslanderLook = () => useContext(IslanderLookContext);
