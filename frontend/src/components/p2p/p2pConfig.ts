/**
 * P2P Visual Test-Mode Switch.
 * When `P2P_TEST_MODE = true`, the 3-column P2P Desk renders in read-only visual preview mode
 * wired to live FuelTrack Market Price feeds (`Physical (92)` / `Digital (211)`), with order execution disabled.
 * Flip this single constant to `false` when wiring the live escrow order-matching backend.
 */
export const P2P_TEST_MODE = true;
