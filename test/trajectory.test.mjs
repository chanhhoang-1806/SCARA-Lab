import assert from 'node:assert/strict';
import test from 'node:test';
import { compareTrajectories, sampleCubic, sampleSCurve } from '../dist/trajectory.mjs';

const from = [0, 0.25, 0.02, 0];
const to = [1, -0.25, 0.12, 0];
const duration = 1;

const near = (actual, expected, tolerance = 1e-10) => {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} vs ${expected}`);
};

test('seven-phase S-curve reaches exact endpoints at rest and respects its jerk bound', () => {
  const first = sampleSCurve(from, to, 0, duration);
  const last = sampleSCurve(from, to, duration, duration);
  assert.deepEqual(first.q, from);
  assert.deepEqual(last.q, to);
  for (const sample of [first, last]) {
    sample.dq.forEach((value) => near(value, 0));
    sample.ddq.forEach((value) => near(value, 0));
  }

  let previous = first.q;
  for (let i = 1; i <= 100; i += 1) {
    const sample = sampleSCurve(from, to, i / 100, duration);
    assert.ok(sample.q[0] >= previous[0] && sample.q[1] <= previous[1]);
    assert.ok(Math.abs(sample.dddq[0]) <= 51.2 + 1e-8);
    previous = sample.q;
  }
  const middle = sampleSCurve(from, to, 0.5, duration);
  near(middle.q[0], 0.5);
  near(middle.dq[0], 1.6);
  near(sampleSCurve(from, to, 0.25, duration).ddq[0], 6.4);
  near(sampleSCurve(from, to, 0.03, duration).dddq[0], 51.2);
});

test('S-curve position, speed and acceleration match across every phase boundary', () => {
  for (const knot of [1 / 8, 1 / 4, 3 / 8, 5 / 8, 3 / 4, 7 / 8]) {
    const left = sampleSCurve(from, to, knot - 1e-7, duration);
    const right = sampleSCurve(from, to, knot + 1e-7, duration);
    for (const field of ['q', 'dq', 'ddq']) {
      left[field].forEach((value, axis) => near(value, right[field][axis], 1.1e-5));
    }
  }
});

test('comparison distinguishes sampled jerk from cubic acceleration jumps and measures effort', () => {
  const inertialEffort = (_q, _dq, ddq, payload) => ddq.map((value) => value * payload);
  const result = compareTrajectories({ from, to, duration, payload: 2, effort: inertialEffort });
  const [cubic] = result.cubic.metrics;
  const [sCurve] = result.sCurve.metrics;
  near(result.step, 0.002);
  assert.deepEqual(result.cubic.samples[0].q, from);
  result.cubic.samples[0].effort.forEach((value) => near(value, 0));
  near(sampleCubic(from, to, 0, duration).ddq[0], 6);
  near(sampleCubic(from, to, duration, duration).ddq[0], -6);
  assert.equal(cubic.peakExactJerk, Infinity);
  near(cubic.peakSampledJerk, 3000);
  near(sCurve.peakExactJerk, 51.2);
  near(sCurve.peakSampledJerk, 51.2, 1e-8);
  near(cubic.boundaryEffortStep, 12);
  near(sCurve.boundaryEffortStep, 0);
  assert.ok(sCurve.peakEffort > cubic.peakEffort);
  assert.ok(cubic.work > 0 && sCurve.work > 0);
  assert.equal(result.cubic.metrics[3].peakExactJerk, 0);
});
