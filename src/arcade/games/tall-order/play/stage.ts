/**
 * Which picture a Tall Order round draws (order p1.09). True draws the 3D beach on the shared arcade 3D kit; false keeps
 * the plain stand-in board the rules were first built on. Both draw the same engine on the same loop, with the same
 * touches, keys and pauses, so switching between them never changes a round (tests/order-board-3d.test.tsx).
 */
export const ORDER_3D: boolean = true;
