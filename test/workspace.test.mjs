import test from 'node:test';
import assert from 'node:assert/strict';
import { forwardKinematics, geometry, inverseKinematics } from '../dist/simulation.mjs';
import { canReachPosition, maxBearing, workspaceBounds } from '../dist/workspace.mjs';

const { innerRadius, outerRadius, zMin, zMax, fullCircleRadius } = workspaceBounds;
const near = (a, b) => Math.abs(a - b) < 1e-10;

test('SCARA workspace uses the joint-limited inner radius and TCP height', () => {
  assert.ok(near(innerRadius, 0.1609209609967));
  assert.ok(near(outerRadius, 0.45));
  assert.ok(near(zMin, 0.10));
  assert.ok(near(zMax, 0.25));
  assert.equal(canReachPosition(0.16, 0, 0.175), false);
  assert.equal(canReachPosition(0.23, 0, 0.099), false);
  assert.equal(canReachPosition(0.23, 0, 0.251), false);
  assert.equal(canReachPosition(0.451, 0, 0.175), false);
  assert.equal(canReachPosition(NaN, 0, 0.175), false);
  assert.ok(Number.isNaN(maxBearing(innerRadius - 0.001)));
  assert.ok(Number.isNaN(maxBearing(outerRadius + 0.001)));
});

test('the shoulder limits narrow the large-radius band around the rear of the base', () => {
  assert.ok(near(fullCircleRadius, 0.2703181299660));
  assert.equal(maxBearing(fullCircleRadius), Math.PI);
  assert.equal(maxBearing(outerRadius), geometry.upper[0]);
  assert.equal(canReachPosition(-innerRadius, 0, zMin), true);
  assert.equal(canReachPosition(-fullCircleRadius, 0, zMax), true);
  assert.equal(canReachPosition(-fullCircleRadius - 0.001, 0, zMax), false);
  assert.equal(canReachPosition(-0.40, 0, 0.175), false);

  const edge = forwardKinematics([geometry.upper[0], 0.7, 0.05, 0]);
  assert.equal(canReachPosition(...edge), true);
  const r = Math.hypot(...edge.slice(0, 2));
  const outside = Math.atan2(edge[1], edge[0]) + 0.01;
  assert.equal(canReachPosition(r * Math.cos(outside), r * Math.sin(outside), edge[2]), false);
});

test('workspace geometry agrees with analytical IK across XY and all TCP heights', () => {
  for (const z of [zMin, 0.175, zMax]) {
    for (let i = -16; i <= 16; i += 1) {
      for (let j = -16; j <= 16; j += 1) {
        const x = i * 0.03;
        const y = j * 0.03;
        const position = [x, y, z];
        const solution = inverseKinematics([...position, 0]);
        assert.equal(canReachPosition(...position), solution !== null, position.join(', '));
      }
    }
  }
});
