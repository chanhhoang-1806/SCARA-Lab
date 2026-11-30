import { geometry } from './simulation.mjs';

const { H0, L1, L2, L4, lower, upper } = geometry;
const EPSILON = 1e-9;
const shoulderLimit = upper[0];
const elbowLimit = upper[1];
const backBearingGap = Math.PI - shoulderLimit;

// The elbow offset reaches the back bearing when the forearm circle
// intersects the ray at π minus the shoulder limit. Use the outer root.
const offsetFromRay = L1 * Math.sin(backBearingGap);
const fullCircleRadius = L1 * Math.cos(backBearingGap)
  + Math.sqrt(L2 * L2 - offsetFromRay * offsetFromRay);

export const workspaceBounds = Object.freeze({
  innerRadius: Math.hypot(L1 + L2 * Math.cos(elbowLimit), L2 * Math.sin(elbowLimit)),
  outerRadius: L1 + L2,
  zMin: H0 - L4 - upper[2],
  zMax: H0 - L4 - lower[2],
  fullCircleRadius,
});

const { innerRadius, outerRadius, zMin, zMax } = workspaceBounds;

// Half-angle around +X covered by the two elbow branches, in radians.
export function maxBearing(radius) {
  if (!Number.isFinite(radius) || radius < innerRadius - EPSILON || radius > outerRadius + EPSILON) {
    return Number.NaN;
  }
  if (radius <= fullCircleRadius + EPSILON) return Math.PI;
  if (radius >= outerRadius) return shoulderLimit;

  const cosElbow = (radius * radius - L1 * L1 - L2 * L2) / (2 * L1 * L2);
  const sinElbow = Math.sqrt(Math.max(0, 1 - cosElbow * cosElbow));
  const offset = Math.atan2(L2 * sinElbow, L1 + L2 * cosElbow);
  return Math.min(Math.PI, shoulderLimit + offset);
}

// Geometric TCP reach in the base coordinate system, using meters.
export function canReachPosition(x, y, z) {
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)
    || z < zMin - EPSILON || z > zMax + EPSILON) return false;
  const bearing = Math.abs(Math.atan2(y, x));
  return bearing <= maxBearing(Math.hypot(x, y)) + EPSILON;
}
