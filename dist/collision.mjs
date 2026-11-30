function pointToSegment(x, y, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const lengthSquared = dx * dx + dy * dy;
  const t = lengthSquared === 0 ? 0 : Math.min(1, Math.max(0,
    ((x - ax) * dx + (y - ay) * dy) / lengthSquared));
  return Math.hypot(x - ax - t * dx, y - ay - t * dy);
}

function robotVolumes([shoulder, elbow, slide], { H0, L1, L2, L4 }, carrying) {
  const ex = L1 * Math.cos(shoulder);
  const ey = L1 * Math.sin(shoulder);
  const wx = ex + L2 * Math.cos(shoulder + elbow);
  const wy = ey + L2 * Math.sin(shoulder + elbow);
  const wristZ = H0 - slide;
  const tipZ = wristZ - L4;

  // Conservative horizontal envelopes around the geometry of the rendered robot.
  // Each row is [start x, start y, end x, end y, radius, lower z, upper z].
  return [
    [0, 0, 0, 0, 0.073, 0, H0],
    [0, 0, ex, ey, 0.056, H0 - 0.012, H0 + 0.056],
    [ex, ey, wx, wy, 0.043, H0 + 0.040, H0 + 0.095],
    [wx, wy, wx, wy, 0.029, H0 + 0.026, H0 + 0.098],
    [wx, wy, wx, wy, 0.018, wristZ - 0.006, wristZ + 0.218],
    [wx, wy, wx, wy, 0.035, tipZ - (carrying ? 0.016 : 0.002), wristZ + 0.003],
  ];
}

export function robotSweepBounds(geometry) {
  // Straight links maximize radial reach. A fully retracted slide maximizes height.
  const volumes = robotVolumes([0, 0, 0], geometry, true);
  return {
    radius: Math.max(...volumes.map(([ax, ay, bx, by, radius]) =>
      Math.max(Math.hypot(ax, ay), Math.hypot(bx, by)) + radius)),
    top: Math.max(...volumes.map((volume) => volume[6])),
  };
}

export function obstacleClearance(q, obstacles, geometry, carrying = false) {
  if (obstacles.length === 0) return { distance: Infinity, obstacle: null };
  const parts = robotVolumes(q, geometry, carrying);

  let distance = Infinity;
  let obstacle = null;
  for (const cylinder of obstacles) {
    for (const [ax, ay, bx, by, radius, zMin, zMax] of parts) {
      const side = pointToSegment(cylinder.x, cylinder.y, ax, ay, bx, by) - radius - cylinder.radius;
      const vertical = Math.max(zMin - cylinder.height, -zMax);
      const gap = side > 0 || vertical > 0
        ? Math.hypot(Math.max(0, side), Math.max(0, vertical))
        : Math.max(side, vertical);
      if (gap < distance) {
        distance = gap;
        obstacle = cylinder;
      }
    }
  }
  return { distance, obstacle };
}
