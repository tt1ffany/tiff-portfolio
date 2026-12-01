const small = window.matchMedia('(max-width: 700px)').matches;

export const POND = {
  fishCount: small ? 3 : 6,
  fishLength: small ? 130 : 250,  // px on screen
  maxFood: 12,
  segments: 14,        // spine points per fish
  fleeRadius: 160,     // px around a tap
  lureRadius: 130,     // how far fish notice the cursor
  maxDpr: small ? 1.5 : 2,
};