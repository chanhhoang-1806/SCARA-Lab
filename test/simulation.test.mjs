import test from 'node:test';
import assert from 'node:assert/strict';
import { ENCODER_PITCH, FAST_CYCLE_TIME, FAST_TRACK_TIME, createSimulation, forwardKinematics, geometry,
  inverseKinematics, jacobian } from '../dist/simulation.mjs';
import { obstacleClearance, robotSweepRadius } from '../dist/collision.mjs';
import { sampleSCurve } from '../dist/trajectory.mjs';
import { partOutline } from '../dist/vision.mjs';

function advance(sim, seconds) {
  const steps = Math.round(seconds / 0.01);
  for (let i = 0; i < steps; i += 1) sim.tick(0.01);
}

const close = (actual, expected, eps = 1e-8) => assert.ok(Math.abs(actual - expected) <= eps, {
  actual, expected, eps,
});

test('standard-DH FK and both analytical IK branches reproduce the report example', () => {
  const deg = Math.PI / 180;
  const input = [30 * deg, -60 * deg, 0.08, 45 * deg];
  const pose = forwardKinematics(input);
  for (const [i, value] of [0.389711431703, 0.025, 0.17, -75 * deg].entries()) close(pose[i], value);
  for (const sign of [1, -1]) {
    const branch = inverseKinematics(pose, input, sign);
    assert.equal(Math.sign(branch[1]), sign);
    forwardKinematics(branch).forEach((value, i) => close(value, pose[i]));
  }
  assert.equal(inverseKinematics([0.46, 0, 0.15, 0]), null);
  const J = jacobian(input);
  close(J[0][0] * J[1][1] - J[0][1] * J[1][0], geometry.L1 * geometry.L2 * Math.sin(input[1]));
});

test('nominal cycle follows camera and encoder, synchronizes and repeats continuously', () => {
  const sim = createSimulation();
  const { state } = sim;
  assert.equal(state.phase, 'ready');
  assert.equal(state.camera, null);
  close(state.touchTime, 2.6944444444444446);
  close(state.captureTime - state.touchTime, 0.3);
  assert.ok(state.releaseTime > state.captureTime);
  assert.equal(state.phaseTimes.at(-1), state.duration);
  assert.ok(sim.start());
  advance(sim, 0.5);
  assert.ok(state.camera.accepted);
  close(state.camera.x, geometry.visionMount.scanX);
  assert.equal(state.queueLength, 1);
  close(state.encoder, 450, 1);
  close(state.object.x, geometry.objectStart[0] - state.beltSpeed * state.time);
  assert.ok(state.object.x < state.camera.x);
  close(state.target[0], state.camera.x - (state.encoder - state.camera.encoder) * ENCODER_PITCH);
  assert.ok(Math.abs(state.encoderPositionError) < ENCODER_PITCH);
  advance(sim, state.touchTime + 0.15 - state.time);
  assert.equal(state.phase, 'tracking');
  const planned = state.referenceTcp;
  const J = jacobian(state.referenceQ);
  close(planned[0], state.object.x);
  close(planned[1], state.object.y);
  close(planned[2], state.object.z);
  close(J[0].reduce((v, item, i) => v + item * state.referenceDq[i], 0), -state.beltSpeed);
  assert.ok(state.velocityError < 0.001);
  advance(sim, 0.2);
  assert.equal(state.picked, 1);
  assert.equal(state.object.status, 'held');
  assert.ok(state.captureError < 0.001);
  advance(sim, state.releaseTime + 0.05 - state.time);
  assert.equal(state.object.status, 'placed');
  assert.equal(state.placed, 1);
  const atRelease = [state.object.x, state.object.y, state.object.z];
  advance(sim, 0.4);
  assert.deepEqual([state.object.x, state.object.y, state.object.z], atRelease);
  advance(sim, state.duration - state.time - 0.02);
  const beforeRepeat = [...state.q];
  advance(sim, 0.04);
  assert.equal(state.cycle, 2);
  assert.equal(state.cycleCount, 1);
  assert.equal(state.object.status, 'incoming');
  assert.ok(state.q.every((value, i) => Math.abs(value - beforeRepeat[i]) < 0.005));
  advance(sim, state.releaseTime + 0.05 - state.time);
  assert.equal(state.placed, 2);
});

test('recipe speed replans across the full range and invalid input is ignored', () => {
  const sim = createSimulation();
  assert.equal(sim.configure({ speed: 0.2 }), false);
  assert.equal(sim.configure({ mode: 'unavailable' }), false);
  for (const speed of [0.05, 0.08, 0.11, 0.14]) {
    assert.ok(sim.configure({ speed, mode: 'PID', payload: 0 }));
    assert.equal(sim.state.mode, 'pid');
    assert.ok(sim.start());
    assert.equal(sim.configure({ speed: 0.09 }), false);
    advance(sim, sim.state.releaseTime + 0.05);
    assert.equal(sim.state.placed, 1);
    assert.equal(sim.state.fault, null);
    assert.ok(sim.state.captureError < 0.001);
    assert.ok(sim.reset());
  }
});

test('arm speed changes the robot timing while keeping encoder speed and synchronized capture', () => {
  const runs = [0.8, 1, 1.25].map((armSpeed) => {
    const sim = createSimulation();
    const { state } = sim;
    assert.ok(sim.configure({ armSpeed }));
    close(state.armSpeed, armSpeed);
    close(state.beltSpeed, 0.09);
    close(state.captureTime - state.touchTime, 0.30);
    assert.ok(sim.start());
    advance(sim, 0.5);
    close(state.beltTravel, -0.09 * state.elapsed);
    close(state.encoder, 450, 1);
    const encoderAtHalfSecond = state.encoder;
    advance(sim, state.touchTime + 0.15 - state.time);
    assert.equal(state.phase, 'tracking');
    const J = jacobian(state.referenceQ);
    close(J[0].reduce((speed, entry, index) => speed + entry * state.referenceDq[index], 0), -state.beltSpeed);
    for (let i = 0; i < 4; i += 1) {
      assert.ok(Math.abs(state.referenceDq[i]) <= [2.5, 3, 0.4, 3.5][i]);
      assert.ok(Math.abs(state.referenceDdq[i]) <= [12, 15, 4, 18][i]);
    }
    advance(sim, state.releaseTime + 0.05 - state.time);
    assert.ok(state.captureError < 0.004);
    assert.equal(state.placed, 1);
    assert.equal(state.fault, null);
    return { approach: state.touchTime, duration: state.duration, encoderAtHalfSecond };
  });
  assert.ok(runs.every((run) => run.encoderAtHalfSecond === runs[0].encoderAtHalfSecond));
  assert.ok(runs[0].approach > runs[1].approach && runs[1].approach > runs[2].approach);
  assert.ok(runs[0].duration > runs[1].duration && runs[1].duration > runs[2].duration);
});

test('arm speed edits during an active cycle only take effect in the next cycle', () => {
  const sim = createSimulation();
  const { state } = sim;
  assert.equal(sim.configure({ armSpeed: NaN }), false);
  assert.equal(sim.configure({ armSpeed: 0.79 }), false);
  assert.equal(sim.configure({ armSpeed: 1.26 }), false);
  assert.ok(sim.start());
  advance(sim, 0.70);
  const originalDuration = state.duration;
  assert.ok(sim.configure({ armSpeed: 0.80 }));
  close(state.pendingArmSpeed, 0.80);
  assert.ok(sim.configure({ armSpeed: 1 }));
  assert.equal(state.pendingArmSpeed, null);
  assert.ok(sim.pause());
  assert.ok(sim.configure({ armSpeed: 1.25 }));
  close(state.armSpeed, 1);
  close(state.pendingArmSpeed, 1.25);
  assert.ok(sim.start());
  advance(sim, state.releaseTime + 0.05 - state.time);
  close(state.armSpeed, 1);
  close(state.duration, originalDuration);
  close(state.beltTravel, -0.09 * state.elapsed);
  assert.equal(state.placed, 1);
  advance(sim, state.duration + 0.05 - state.time);
  assert.equal(state.cycle, 2);
  close(state.armSpeed, 1.25);
  assert.equal(state.pendingArmSpeed, null);
  assert.ok(state.duration < originalDuration);
  close(state.beltTravel, -0.09 * state.elapsed);
  advance(sim, state.releaseTime + 0.05 - state.time);
  assert.equal(state.placed, 2);
});

test('free feeding keeps one-second cycles while several products move on the belt', () => {
  assert.equal(FAST_CYCLE_TIME, 1);
  const sim = createSimulation({ visionEnabled: true, visionSeed: 3 });
  const { state } = sim;
  assert.ok(sim.configure({ obstaclePreset: 'two' }));
  for (const invalid of [0, -1, 1.5, Infinity, '6']) assert.equal(sim.addProducts(invalid), false);
  assert.ok(sim.addProducts(7));
  assert.equal(state.running, true);
  assert.equal(state.onBeltCount, 1);
  const inlet = state.beltItems[0].x;
  assert.equal(state.pendingProducts, 6);
  advance(sim, 1.5);
  assert.ok(state.onBeltCount >= 3);
  assert.ok(state.object.x < inlet);
  close(state.duration, FAST_CYCLE_TIME);
  assert.equal(state.armSpeed, 1.25);
  const nearby = state.beltItems[0];
  const xBefore = nearby.x;
  advance(sim, .1);
  close(nearby.x, xBefore - .009, .0002);
  for (let step = 0; step < 5500 && state.running; step += 1) {
    close(state.beltSpeed, 0.09);
    if (state.captureTime !== null) close(state.duration, FAST_CYCLE_TIME);
    if (state.phase === 'tracking') close(state.captureTime - state.touchTime, FAST_TRACK_TIME);
    sim.tick(.01);
  }
  assert.equal(state.pendingProducts, 0);
  assert.equal(state.onBeltCount, 0);
  assert.equal(state.batchComplete, true);
  assert.equal(state.running, false);
  assert.equal(state.fault, null);
  close(state.lastCycleDuration, FAST_CYCLE_TIME);
  assert.equal(state.placed, 7);
  assert.equal(state.missed, 0);
  assert.equal(state.bins.cyan + state.bins.orange, state.placed);
  assert.equal(sim.start(), false);
  const placed = state.placed;
  assert.ok(sim.addProducts(1));
  assert.equal(state.running, true);
  advance(sim, 8);
  assert.equal(state.placed, placed + 1);
  assert.equal(state.armSpeed, 1);
  assert.equal(state.batchComplete, true);
  assert.ok(sim.reset());
  assert.equal(state.liveFeed, false);
});

test('free feeding keeps one second with S-curve and lets unpickable parts exit', () => {
  for (const obstaclePreset of ['two', 'blocked']) {
    const sim = createSimulation({ visionEnabled: true, visionSeed: 3, feedMode: 'free' });
    const { state } = sim;
    assert.ok(sim.configure({ profile: 's-curve', mode: 'pid', speed: .14, obstaclePreset }));
    assert.ok(sim.addProducts(7));
    for (let i = 0; i < 3500 && state.running; i += 1) {
      if (state.captureTime !== null) close(state.duration, FAST_CYCLE_TIME);
      sim.tick(.01);
    }
    assert.equal(state.batchComplete, true);
    assert.equal(state.fault, null);
    assert.equal(state.placed + state.missed, 7);
    if (obstaclePreset === 'blocked') {
      assert.equal(state.missed, 7);
      assert.equal(state.lastCycleDuration, null);
    } else {
      assert.ok(state.placed > 0);
      close(state.lastCycleDuration, FAST_CYCLE_TIME);
    }
  }
});

test('cold buffered start chooses an elbow branch that serves both trays around the posts', () => {
  const sim = createSimulation({ visionEnabled: true, visionSeed: 1, feedMode: 'buffered' });
  const { state } = sim;
  assert.ok(sim.configure({ speed: .05, obstaclePreset: 'two' }));
  assert.ok(sim.addProducts(4));
  assert.equal(Math.sign(state.q[1]), -1);
  advance(sim, 12);
  assert.equal(state.fault, null);
  assert.equal(state.placed, 4);
  assert.ok(state.bins.cyan > 0 && state.bins.orange > 0);
  close(state.lastCycleDuration, FAST_CYCLE_TIME);
});

test('adding product keeps the ongoing trajectory and moves physical pieces under pause and reject', () => {
  const sim = createSimulation();
  const { state } = sim;
  assert.ok(sim.start());
  advance(sim, 1);
  const originalDuration = state.duration;
  assert.ok(sim.addProducts(1));
  assert.equal(state.onBeltCount, 2);
  assert.ok(sim.addProducts(5));
  assert.equal(state.pendingProducts, 5);
  close(state.armSpeed, 1);
  close(state.duration, originalDuration);
  advance(sim, .8);
  assert.equal(state.onBeltCount, 3);
  const positions = state.beltItems.map((item) => item.x);
  assert.ok(sim.pause());
  assert.ok(sim.addProducts(1));
  advance(sim, .4);
  assert.equal(state.running, false);
  assert.deepEqual(state.beltItems.map((item) => item.x), positions);
  assert.ok(sim.start());
  assert.ok(sim.inject('reject'));
  assert.equal(state.rejected, 1);
  assert.ok(state.beltItems.some((item) => item.status === 'rejected'));
  advance(sim, 50);
  assert.equal(state.placed + state.rejected + state.missed, 8);
  assert.equal(state.rejectEjected, 1);
  assert.equal(state.fault, null);
  assert.equal(state.batchComplete, true);
});

test('a full compact buffer senses waiting pieces and admits only one per push', () => {
  const batchSize = 15;
  const { capacity, lanes, scanX, releaseX } = geometry.buffer;
  assert.equal(capacity, 6);
  assert.equal(lanes.length, 2);
  close(scanX, geometry.visionMount.scanX);
  close(scanX - geometry.bufferX, .145);
  close(geometry.buffer.beltInlet, geometry.beltInlet);
  assert.ok(releaseX < geometry.bufferStopX && geometry.bufferStopX < geometry.bufferX);
  for (const [mode, speed, obstaclePreset] of [['ctc', .09, 'none'], ['pid', .14, 'two']]) {
    const sim = createSimulation({ visionEnabled: true, visionSeed: 3, feedMode: 'buffered' });
    const { state } = sim;
    assert.ok(sim.configure({ mode, speed, obstaclePreset }));
    assert.equal(state.bufferCongested, false);
    assert.equal(state.bufferOccupancy, 0);
    assert.equal(state.bufferStopLift, 0);
    assert.equal(state.bufferSensor, false);
    assert.ok(sim.fillBufferForDemo(batchSize));
    advance(sim, .25);
    assert.ok(state.camera.accepted);
    close(state.camera.x, geometry.buffer.scanX, .002);
    for (let i = 0; i < 600 && !state.bufferCongested; i += 1) sim.tick(.01);
    assert.equal(state.bufferCongested, true);
    assert.equal(state.bufferOccupancy, capacity);
    assert.equal(state.pendingProducts, batchSize - capacity);
    assert.equal(state.bufferReleased, 0);
    assert.equal(state.bufferStopLift, 1);
    assert.equal(state.bufferSensor, true);
    const stopped = state.beltItems.map(({ x, y, yaw, shape }) => {
      const sin = Math.sin(yaw), cos = Math.cos(yaw);
      const points = partOutline(shape).map(([u, v]) => [x + u * cos - v * sin, y + u * sin + v * cos]);
      const xs = points.map(([px]) => px), ys = points.map(([, py]) => py);
      return [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    });
    for (const [i, [minX, maxX, minY, maxY]] of stopped.entries()) {
      assert.ok(minX > geometry.bufferStopX);
      for (const [nextMinX, nextMaxX, nextMinY, nextMaxY] of stopped.slice(i + 1)) {
        assert.ok(maxX < nextMinX || nextMaxX < minX || maxY < nextMinY || nextMaxY < minY);
      }
    }
    const before = state.beltItems.map(item => item.x);
    const encoder = state.encoder;
    advance(sim, .25);
    assert.deepEqual(state.beltItems.map(item => item.x), before);
    assert.ok(state.encoder > encoder);
    assert.equal(state.bufferReleased, 0);
    assert.ok(sim.pause());
    assert.ok(sim.start());
    const startedCycles = new Map();
    const crossed = new Set();
    let previousRelease = 0;
    let strokeCount = 0;
    let locked = null;
    for (let i = 0; i < 6000 && state.running; i += 1) {
      if (state.captureTime !== null) {
        startedCycles.set(state.cycle, state.duration);
        close(state.captureTime - state.touchTime, .10);
      }
      if (state.bufferFeedPhase === 'pushing' && !locked) {
        locked = new Map(state.beltItems.map(item => [item.id, item.x]));
        strokeCount += 1;
        assert.equal(state.bufferSensor, true);
        assert.equal(state.phase, 'feeding');
      }
      if (locked && state.bufferFeedPhase === 'pushing') {
        const moving = state.beltItems.filter(item => Math.abs(item.x - locked.get(item.id)) > 1e-8);
        assert.ok(moving.length <= 1);
        for (const item of moving) if (item.x < geometry.bufferStopX) {
          crossed.add(item.id);
          if (item.x > releaseX + 1e-8) close(state.bufferStopLift, 0);
        }
      }
      if (state.bufferReleased !== previousRelease) {
        assert.equal(state.bufferReleased, previousRelease + 1);
        assert.equal(state.bufferReleased, strokeCount);
        assert.equal(state.bufferStopLift, 1);
        assert.ok(crossed.has(state.object.id));
        previousRelease = state.bufferReleased;
        locked = null;
      }
      sim.tick(.01);
    }
    assert.equal(crossed.size, batchSize);
    assert.equal(state.bufferReleased, batchSize);
    assert.equal(state.bufferCongested, false);
    assert.equal(state.bufferOccupancy, 0);
    assert.equal(state.bufferSensor, false);
    assert.deepEqual([...startedCycles.values()], Array(batchSize).fill(1));
    assert.equal(state.lastCycleDuration, 1);
    assert.equal(state.placed, batchSize);
    assert.equal(state.missed, 0);
    assert.equal(state.rejected, 0);
    assert.equal(state.onBeltCount, 0);
    assert.equal(state.fault, null);
    assert.equal(state.batchComplete, true);

    assert.ok(sim.reset());
    assert.ok(sim.configure({ feedMode: 'free' }));
    assert.ok(sim.addProducts(1));
    advance(sim, .25);
    assert.ok(state.camera.accepted);
    close(state.camera.x, .530, .002);
    assert.equal(state.bufferCongested, false);
    assert.equal(state.bufferOccupancy, 0);
  }
});

test('the overfeed test releases two groups of six and sorts all 12 items without pausing', () => {
  const sim = createSimulation({ visionEnabled: true, visionSeed: 3, feedMode: 'buffered' });
  const { state } = sim;
  const requested = 12;
  assert.equal(state.overfeedPhase, null);
  assert.equal(sim.startOverfeedTest(1), false);
  assert.equal(sim.startOverfeedTest(requested), true);
  assert.equal(sim.startOverfeedTest(requested), false);
  assert.equal(state.overfeedPhase, 'filling');
  let peakOccupancy = 0;
  let peakPick = 0;
  let sawSharedReleaseMotion = false;
  let sawSharedPickMotion = false;
  const groupSizes = [];
  const durationsByItem = new Map();
  for (let i = 0; i < 5000 && state.running; i += 1) {
    peakOccupancy = Math.max(peakOccupancy, state.bufferOccupancy);
    peakPick = Math.max(peakPick, state.overfeedPickCount);
    const phaseBefore = state.overfeedPhase;
    const releasedBefore = state.bufferReleased;
    const elapsedBefore = state.elapsed;
    const pickSpeedBefore = state.pickBeltSpeed;
    const pickEncoderBefore = state.pickEncoder;
    const before = new Map(state.beltItems.map(item => [item.id, item.x]));
    if (state.captureTime !== null) {
      assert.equal(state.overfeedPhase, 'sorting');
      durationsByItem.set(state.object.id, state.duration);
    }
    sim.tick(.01);
    if (state.bufferReleased > releasedBefore) {
      groupSizes.push(state.bufferReleased - releasedBefore);
      assert.equal(phaseBefore, 'releasing');
      const admitted = state.beltItems.filter(item => item.bufferAdmitted);
      assert.equal(admitted.length, geometry.buffer.capacity);
      assert.ok(admitted.every(item => item.x + item.bufferTail < geometry.bufferStopX));
      assert.equal(state.picked, state.placed);
    }
    if (phaseBefore === 'releasing' && state.overfeedPhase === 'releasing') {
      const movements = state.beltItems.filter(item => before.has(item.id))
        .map(item => item.x - before.get(item.id)).filter(dx => dx < -1e-8);
      assert.equal(state.bufferPusher, 0);
      if (movements.length) {
        assert.equal(movements.length, geometry.buffer.capacity);
        for (const dx of movements) close(dx, movements[0]);
        if (state.beltItems.some(item => item.x - item.bufferNose <= geometry.bufferStopX
            && item.x + item.bufferTail >= geometry.bufferStopX)) close(state.bufferStopLift, 0);
        sawSharedReleaseMotion = true;
      }
    }
    if (phaseBefore === 'sorting' && state.overfeedPhase === 'sorting'
        && state.pickBeltSpeed === pickSpeedBefore && pickSpeedBefore > 0 && pickSpeedBefore < state.beltSpeed) {
      const downstream = state.beltItems.filter(item => item.bufferAdmitted && before.has(item.id));
      if (downstream.length < 2) continue;
      const distance = pickSpeedBefore * (state.elapsed - elapsedBefore);
      for (const item of downstream) close(before.get(item.id) - item.x, distance, 0.00002);
      close((state.pickEncoder - pickEncoderBefore) * ENCODER_PITCH, distance, ENCODER_PITCH);
      sawSharedPickMotion = true;
    }
  }
  assert.equal(state.overfeedPhase, 'complete');
  assert.equal(state.batchComplete, true);
  assert.equal(state.fault, null);
  assert.deepEqual(groupSizes, [6, 6]);
  assert.equal(sawSharedReleaseMotion, true);
  assert.equal(sawSharedPickMotion, true);
  assert.equal(peakOccupancy, geometry.buffer.capacity);
  assert.equal(peakPick, geometry.buffer.capacity);
  assert.deepEqual([...durationsByItem.values()], Array(requested).fill(FAST_CYCLE_TIME));
  const { cyan, orange } = state.bins;
  assert.deepEqual([cyan, orange], [6, 6]);
  assert.deepEqual(state.overfeedReport, { requested, placed: requested, cyan, orange, ejected: 0,
    missed: 0, remaining: 0, released: requested, peakBuffer: geometry.buffer.capacity,
    peakPick: geometry.buffer.capacity, lastReleasedGroup: 6, releaseGroups: 2 });
  assert.equal(state.onBeltCount, 0);
  assert.equal(state.pendingProducts, 0);
});

test('the overfeed report excludes preceding batches and accounts for a rejected item', () => {
  const free = createSimulation();
  assert.equal(free.startOverfeedTest(12), false);
  const sim = createSimulation({ visionEnabled: true, visionSeed: 3, feedMode: 'buffered' });
  const { state } = sim;
  assert.equal(sim.addProducts(1), true);
  assert.equal(sim.startOverfeedTest(12), false);
  advance(sim, 6);
  assert.equal(state.placed, 1);
  assert.equal(state.batchComplete, true);

  assert.equal(sim.startOverfeedTest(2), true);
  assert.equal(sim.inject('reject'), true);
  advance(sim, 12);
  assert.equal(state.overfeedPhase, 'complete');
  const report = state.overfeedReport;
  assert.equal(report.cyan + report.orange, 1);
  assert.equal(report.placed, 1);
  assert.equal(report.ejected, 1);
  assert.equal(report.released, 2);
  assert.equal(report.peakBuffer, 2);
  assert.equal(report.peakPick, 2);
  assert.equal(report.lastReleasedGroup, 2);
  assert.equal(report.releaseGroups, 1);
  assert.equal(report.missed, 0);
  assert.equal(report.remaining, 0);
  assert.equal(state.placed, 2);

  assert.equal(sim.addProducts(1), true);
  advance(sim, 6);
  assert.equal(state.placed, 3);
  assert.deepEqual(state.overfeedReport, report);
});

test('adding products to an active overfeed test increases the reported batch size', () => {
  const sim = createSimulation({ visionEnabled: true, visionSeed: 3, feedMode: 'buffered' });
  const { state } = sim;
  assert.equal(sim.startOverfeedTest(2), true);
  for (let i = 0; i < 1000 && state.overfeedPhase !== 'sorting'; i += 1) sim.tick(.01);
  assert.equal(state.overfeedPhase, 'sorting');
  assert.equal(state.bufferReleased, 2);
  assert.equal(state.overfeedPickCount, 2);
  assert.equal(state.bufferPusher, 0);
  assert.equal(state.picked, 0);
  assert.equal(sim.addProducts(2), true);
  assert.equal(state.overfeedReport.requested, 4);
  advance(sim, 15);
  assert.equal(state.overfeedPhase, 'complete');
  assert.equal(state.overfeedReport.placed, 4);
  assert.equal(state.overfeedReport.lastReleasedGroup, 2);
  assert.equal(state.overfeedReport.releaseGroups, 2);
  assert.equal(state.overfeedReport.missed, 0);
  assert.equal(state.overfeedReport.remaining, 0);
});

test('automatic production sorts the same batch faster and synchronizes picks to changing belt speeds', () => {
  const initial = { visionEnabled: true, visionSeed: 3, feedMode: 'buffered' };
  const count = 12;
  const demonstration = createSimulation(initial);
  assert.equal(demonstration.startOverfeedTest(count), true);
  advance(demonstration, 25);
  assert.equal(demonstration.state.batchComplete, true);

  const sim = createSimulation(initial);
  const { state } = sim;
  assert.equal(sim.startProduction(0), false);
  assert.equal(sim.startProduction(count), true);
  assert.equal(sim.startProduction(count), false);
  assert.equal(state.productionMode, true);

  const durationsByItem = new Map();
  const trackingSpeeds = new Set();
  for (let i = 0; i < 3000 && state.running; i += 1) {
    if (state.captureTime !== null) durationsByItem.set(state.object.id, state.duration);
    if (state.phase === 'tracking') {
      const { pickBeltSpeed, referenceDq } = state;
      const [xRow] = jacobian(state.referenceQ);
      const velocity = xRow.reduce((sum, entry, axis) => sum + entry * referenceDq[axis], 0);
      close(velocity, -pickBeltSpeed, 0.001);
      assert.ok(pickBeltSpeed > 0 && pickBeltSpeed <= state.beltSpeed);
      trackingSpeeds.add(pickBeltSpeed.toFixed(6));
    }
    sim.tick(.01);
  }

  assert.equal(state.fault, null);
  assert.equal(state.batchComplete, true);
  assert.equal(state.overfeedPhase, 'complete');
  assert.deepEqual([...durationsByItem.values()], Array(count).fill(FAST_CYCLE_TIME));
  assert.ok(trackingSpeeds.size > 1);

  const report = state.overfeedReport;
  assert.equal(report.mode, 'production');
  assert.equal(report.requested, count);
  assert.equal(report.placed, count);
  assert.deepEqual([report.cyan, report.orange, report.ejected, report.missed, report.remaining], [6, 6, 0, 0, 0]);
  assert.ok(report.elapsed < demonstration.state.elapsed);
  close(report.elapsed, state.elapsed);
  close(report.goodPerMinute, 60 * count / report.elapsed);
  close(report.utilization, count * FAST_CYCLE_TIME / report.elapsed, 0.005);
});

test('production identifies prepared defects from the camera and ejects them without operator injection', () => {
  const sim = createSimulation({ visionEnabled: true, visionSeed: 3, feedMode: 'buffered' });
  const { state } = sim;
  const count = 24;
  assert.equal(sim.startProduction(count, { defects: true }), true);

  const rejectedByCamera = new Set();
  const ejected = new Set();
  const picked = new Set();
  for (let i = 0; i < 10000 && state.running; i += 1) {
    sim.tick(.01);
    for (const item of state.beltItems) {
      if (item.status === 'rejected' && item.camera?.accepted === false) rejectedByCamera.add(item.id);
    }
    if (state.rejectTrayItem) ejected.add(state.rejectTrayItem.id);
    if (state.vacuumOn) picked.add(state.object.id);
  }

  assert.equal(state.fault, null);
  assert.equal(state.batchComplete, true);
  assert.deepEqual([...rejectedByCamera].sort((a, b) => a - b), [8, 16, 24]);
  assert.deepEqual([...ejected].sort((a, b) => a - b), [8, 16, 24]);
  assert.ok([...ejected].every(id => !picked.has(id)));

  const report = state.overfeedReport;
  assert.equal(report.mode, 'production');
  assert.equal(report.defectsEnabled, true);
  assert.equal(report.requested, count);
  assert.equal(report.released, count);
  assert.deepEqual([report.cyan, report.orange, report.ejected, report.missed, report.remaining], [12, 9, 3, 0, 0]);
  assert.equal(report.placed, picked.size);
  close(report.goodPerMinute, 60 * report.placed / report.elapsed);
});

test('a blocked buffer retains its products until the obstacle layout is corrected', () => {
  const sim = createSimulation({ visionEnabled: true, visionSeed: 3, feedMode: 'buffered' });
  const { state } = sim;
  assert.ok(sim.configure({ obstaclePreset: 'blocked' }));
  assert.ok(sim.addProducts(3));
  advance(sim, 5);
  assert.equal(state.fault.kind, 'buffer');
  assert.equal(state.missed, 0);
  assert.equal(state.onBeltCount + state.pendingProducts, 3);
  assert.ok(sim.configure({ obstaclePreset: 'none' }));
  assert.ok(sim.clearFault());
  assert.ok(sim.start());
  advance(sim, 12);
  assert.equal(state.placed, 3);
  assert.equal(state.missed, 0);
});

test('a buffered piece is retained and picked when a failed grip is cleared', () => {
  const sim = createSimulation({ visionEnabled: true, visionSeed: 3, feedMode: 'buffered' });
  const { state } = sim;
  assert.ok(sim.addProducts(3));
  assert.ok(sim.inject('vacuum'));
  advance(sim, 6);
  assert.equal(state.fault.kind, 'vacuum');
  assert.equal(state.onBeltCount + state.pendingProducts, 3);
  assert.equal(state.rejected, 0);
  assert.ok(sim.clearFault());
  assert.ok(sim.start());
  advance(sim, 12);
  assert.equal(state.placed, 3);
  assert.equal(state.missed, 0);
});

test('emergency stop freezes the encoder and robot until reset and restart', () => {
  const sim = createSimulation();
  const { state } = sim;
  assert.ok(sim.start());
  advance(sim, 0.45);
  const ticking = [state.elapsed, state.encoder, ...state.q];
  assert.equal(sim.inject('gate'), false);
  assert.ok(sim.inject('estop'));
  assert.equal(state.fault.kind, 'estop');
  assert.equal(sim.start(), false);
  advance(sim, 0.25);
  assert.deepEqual([state.elapsed, state.encoder, ...state.q], ticking);
  assert.ok(sim.clearFault());
  assert.ok(sim.start());
  advance(sim, 0.15);
  assert.ok(state.encoder > ticking[1]);
  assert.ok(sim.inject('e-stop'));
  assert.equal(state.running, false);
  assert.equal(state.fault.kind, 'estop');
  assert.ok(sim.clearFault());
  assert.ok(sim.start());
  advance(sim, state.releaseTime + 0.05 - state.time);
  assert.equal(state.placed, 1);
});

test('rejecting a detected product cancels the approach and ejects it into the reject tray', () => {
  const rejected = createSimulation();
  assert.ok(rejected.start());
  const { state } = rejected;
  advance(rejected, state.touchTime - 0.2);
  assert.equal(state.phase, 'approach');
  assert.ok(state.camera.accepted);
  const pose = [...state.q];
  const part = state.object;
  const startX = part.x;
  const startY = part.y;
  const encoder = state.encoder;
  assert.ok(rejected.inject('reject'));
  assert.equal(state.camera.accepted, false);
  assert.equal(state.phase, 'bypass');
  assert.equal(state.queueLength, 0);
  assert.equal(state.target, null);
  let pushedSideways = false;
  for (let i = 0; i < 6000 && state.rejectEjected === 0; i += 1) {
    rejected.tick(.002);
    assert.deepEqual(state.q, pose);
    assert.equal(state.vacuumOn, false);
    if (state.rejectPusher > 0 && part.y > startY + .030) {
      close(part.x, geometry.rejectStation.x);
      pushedSideways = true;
    }
  }
  assert.ok(state.encoder > encoder);
  assert.ok(part.x < startX);
  assert.ok(pushedSideways);
  assert.equal(state.rejectEjected, 1);
  close(state.rejectTrayItem.x, geometry.rejectStation.x);
  close(state.rejectTrayItem.y, geometry.rejectStation.binY);
  close(state.rejectTrayItem.z, geometry.rejectStation.binZ);
  assert.equal(state.rejected, 1);
  assert.equal(state.picked, 0);
  assert.equal(state.placed, 0);
  assert.equal(state.events.filter(({ kind }) => kind === 'rejectEjected').length, 1);
  if (state.cycle === 1) rejected.tick(.01);
  advance(rejected, state.releaseTime + 0.05 - state.time);
  assert.ok(state.cycle >= 2);
  assert.equal(state.placed, 1);
});

test('the reject pusher pauses mid-stroke and clears rejected products in either feed mode', () => {
  for (const feedMode of ['buffered', 'free']) {
    const sim = createSimulation({ feedMode, visionEnabled: true, visionSeed: 3 });
    const { state } = sim;
    assert.ok(sim.inject('reject'));
    assert.ok(sim.addProducts(5));
    let product;
    for (let i = 0; i < 1100 && state.rejectPusher < .5; i += 1) {
      sim.tick(.01);
      product ??= state.beltItems.find(({ status }) => status === 'rejected');
    }
    assert.ok(product);
    assert.ok(state.rejectPusher >= .5);
    assert.ok(product.y > geometry.visionMount.scanY + .01);
    assert.equal(state.rejected, 1);
    assert.equal(state.rejectEjected, 0);
    assert.equal(state.rejectTrayItem, null);
    assert.ok(sim.pause());
    const snapshot = [state.rejectPusher, product.x, product.y, product.z, state.encoder];
    advance(sim, .5);
    assert.deepEqual([state.rejectPusher, product.x, product.y, product.z, state.encoder], snapshot);
    assert.ok(sim.start());
    advance(sim, 35);
    assert.equal(state.rejectPusher, 0);
    assert.equal(state.rejectEjected, 1);
    assert.equal(state.rejectTrayItem.id, product.id);
    assert.equal(state.rejectTrayItem.status, 'rejected');
    close(state.rejectTrayItem.y, geometry.rejectStation.binY);
    assert.ok(state.placed > 0);
    assert.equal(state.placed + state.missed + state.rejected, 5);
    assert.equal(state.bins.cyan + state.bins.orange, state.placed);
    assert.equal(state.fault, null);
    assert.equal(state.batchComplete, true);
    assert.ok(sim.reset());
    assert.equal(state.rejectPusher, 0);
    assert.equal(state.rejectEjected, 0);
    assert.equal(state.rejectTrayItem, null);
  }
});

test('consecutive rejects at maximum belt speed keep following products aligned with encoder tracking', () => {
  const sim = createSimulation({ feedMode: 'free', visionEnabled: true, visionSeed: 3 });
  const { state } = sim;
  assert.ok(sim.configure({ speed: .14 }));
  assert.ok(sim.inject('reject'));
  assert.ok(sim.addProducts(12));
  let injected = 1;
  for (let i = 0; i < 3500 && state.running; i += 1) {
    sim.tick(.01);
    if (injected < 3 && state.rejected === injected) {
      assert.ok(sim.inject('reject'));
      injected += 1;
    }
  }
  assert.equal(state.rejectEjected, 3);
  assert.equal(state.rejected, 3);
  assert.equal(state.fault, null);
  assert.ok(state.placed > 0);
  assert.equal(state.placed + state.missed + state.rejectEjected, 12);
  assert.equal(state.batchComplete, true);
});

test('paired rejects from both buffer lanes reach the shared pusher one at a time', () => {
  const sim = createSimulation({ feedMode: 'buffered', visionEnabled: true, visionSeed: 3 });
  const { state } = sim;
  assert.ok(sim.configure({ speed: .14 }));
  assert.ok(sim.inject('reject'));
  assert.ok(sim.addProducts(8));
  let requestedSecond = false;
  const ejected = [];
  for (let i = 0; i < 15000 && state.running; i += 1) {
    sim.tick(.002);
    if (!requestedSecond && state.rejected === 1) {
      assert.ok(sim.inject('reject'));
      requestedSecond = true;
    }
    if (state.rejectPusher > 0) {
      const atPusher = state.beltItems.filter((item) => item.status === 'rejected'
        && Math.abs(item.x - geometry.rejectStation.x) < .005);
      assert.equal(atPusher.length, 1);
    }
    if (state.rejectEjected > ejected.length) ejected.push(state.rejectTrayItem);
  }
  assert.deepEqual(ejected.map(({ id }) => id).sort(), [1, 2]);
  assert.deepEqual(ejected.map(({ bufferLane }) => bufferLane).sort(), [0, 1]);
  assert.equal(state.rejected, 2);
  assert.equal(state.rejectEjected, 2);
  assert.equal(state.placed, 6);
  assert.equal(state.missed, 0);
  assert.equal(state.fault, null);
  assert.equal(state.batchComplete, true);
});

test('vacuum failure cannot count as an accepted placement', () => {
  const vacuum = createSimulation();
  assert.ok(vacuum.start());
  assert.ok(vacuum.inject('vacuum'));
  advance(vacuum, vacuum.state.captureTime + 0.1);
  assert.equal(vacuum.state.fault.kind, 'vacuum');
  assert.equal(vacuum.state.rejected, 1);
  assert.equal(vacuum.state.picked, 0);
  assert.equal(vacuum.state.vacuumOn, false);
  assert.ok(vacuum.clearFault());
  assert.ok(vacuum.start());
  advance(vacuum, 3);
  assert.equal(vacuum.state.placed, 0);
});

test('manual jog enforces hard limits and optional singularity guard', () => {
  const sim = createSimulation();
  const { state } = sim;
  const before = [...state.q];
  assert.equal(sim.jog(2, 0.3), false);
  assert.equal(sim.jog(1, -state.q[1]), false);
  assert.deepEqual(state.q, before);
  assert.ok(sim.jog(0, 0.02));
  close(state.q[0], before[0] + 0.02);
  assert.ok(sim.start());
  assert.equal(sim.jog(0, 0.02), false);
  assert.ok(sim.pause());
  assert.ok(sim.configure({ guardEnabled: false }));
  assert.ok(sim.jog(1, -state.q[1]));
  assert.ok(state.singularity.near);
  assert.equal(sim.start(), false);
  assert.ok(sim.reset());
  assert.ok(sim.start());
});

test('Cartesian jog reaches the entered TCP and starts automatic feeding from that pose', () => {
  const sim = createSimulation({ visionEnabled: true, feedMode: 'buffered' });
  const { state } = sim;
  const elbow = Math.sign(state.q[1]);
  const target = [0.285, -0.13, 0.225, Math.PI / 36];
  const encoder = state.encoder;
  assert.ok(sim.moveTcp(target));
  state.tcp.forEach((value, axis) => close(value, target[axis]));
  assert.equal(Math.sign(state.q[1]), elbow);
  assert.equal(state.encoder, encoder);
  assert.equal(state.running, false);
  assert.ok(sim.configure({ speed: 0.10 }));
  const position = [...state.q];
  assert.ok(sim.startAutoFeed());
  assert.deepEqual(state.q, position);
  assert.equal(sim.moveTcp(target), false);
  advance(sim, 5);
  assert.ok(state.placed > 0);
  assert.equal(state.fault, null);
});

test('Cartesian jog rejects unreachable targets and blocked paths without altering the pose', () => {
  const sim = createSimulation();
  const { state } = sim;
  const position = [...state.q];
  assert.equal(sim.moveTcp([0.46, 0, 0.22, 0]), false);
  assert.equal(sim.moveTcp([0.4495, 0, 0.22, 0]), false);
  assert.equal(sim.moveTcp([0.28, 0.14, 0.102, 0]), false);

  const acrossWorkspaceHole = [-0.20, 0.10, 0.22, 0];
  assert.ok(inverseKinematics(acrossWorkspaceHole, position, Math.sign(position[1])));
  assert.equal(sim.moveTcp(acrossWorkspaceHole), false);
  assert.deepEqual(state.q, position);
  assert.match(state.events.at(-1).message, /Đường đi/);

  assert.ok(sim.inject('estop'));
  assert.equal(sim.moveTcp([0.285, -0.13, 0.225, 0]), false);
  assert.deepEqual(state.q, position);
});

test('changing the recipe after a Cartesian jog keeps the manual starting pose', () => {
  const sim = createSimulation({ visionEnabled: true, visionSeed: 3, feedMode: 'buffered' });
  const { state } = sim;
  const [x, y, z, yaw] = state.tcp;
  assert.ok(sim.moveTcp([x, y, z - 0.005, yaw]));
  const manualPose = [...state.q];
  assert.ok(sim.configure({ speed: 0.05, obstaclePreset: 'two' }));
  assert.ok(sim.startAutoFeed());
  assert.deepEqual(state.q, manualPose);
});

test('the two feasible IK branches are compared by the requested independent costs', () => {
  const sim = createSimulation();
  const { state } = sim;
  const [positive, negative] = state.planning.candidates;
  assert.deepEqual([positive.elbow, negative.elbow], [1, -1]);
  assert.ok(positive.feasible && negative.feasible);
  assert.ok(positive.travel < negative.travel);
  assert.ok(negative.energy < positive.energy);
  assert.ok(positive.manipulability >= geometry.L1 * geometry.L2 * 0.12);
  assert.equal(positive.clearance, null);
  assert.equal(state.planning.selected, 1);
  assert.ok(sim.configure({ objective: 'energy' }));
  assert.equal(state.planning.selected, -1);
  assert.ok(state.q[1] < 0);
  assert.ok(state.comparisonMove.duration > 0);
});

test('pausing a newly replanned JOG move retains the physical elbow branch', () => {
  const sim = createSimulation();
  assert.ok(sim.start());
  advance(sim, 0.25);
  assert.ok(sim.pause());
  assert.ok(sim.jog(0, 0.005));
  assert.ok(sim.start());
  assert.ok(sim.pause());
  assert.ok(sim.state.elapsed > 0);
  close(sim.state.time, 0);
  const before = [...sim.state.q];
  assert.ok(sim.configure({ objective: 'energy' }));
  assert.deepEqual(sim.state.q, before);
  assert.equal(sim.state.planning.selected, 1);
  assert.equal(sim.state.planning.candidates.find(({ elbow }) => elbow === -1).feasible, false);
});

test('one or two finite cylinders reject the interfering branch and the other completes consecutive cycles', () => {
  for (const [obstaclePreset, profile] of [['one', 'quintic'], ['two', 's-curve']]) {
    const sim = createSimulation();
    const { state } = sim;
    assert.ok(sim.configure({ obstaclePreset, profile }));
    const [rejected, feasible] = state.planning.candidates;
    assert.equal(state.planning.selected, -1);
    assert.equal(rejected.feasible, false);
    assert.match(rejected.reason, /trụ [12]/);
    assert.equal(feasible.feasible, true);
    assert.ok(feasible.clearance >= 0.005);
    assert.ok(sim.start());
    assert.equal(sim.configure({ obstaclePreset: 'none' }), false);
    advance(sim, state.phaseTimes[4] + 0.24);
    assert.equal(state.phase, 'transfer');
    if (profile === 's-curve') {
      const { from, to, duration } = state.comparisonMove;
      const expected = sampleSCurve(from, to, state.time - state.phaseTimes[4], duration);
      state.referenceQ.forEach((value, index) => close(value, expected.q[index]));
      state.referenceDdq.forEach((value, index) => close(value, expected.ddq[index]));
    }
    advance(sim, 9);
    assert.equal(state.placed, 2);
    assert.equal(state.fault, null);
    assert.ok(state.q[1] < 0);
    assert.equal(state.planning.selected, -1);
  }
});

test('the camera mount clears the full robot sweep and vision placement works with either post layout', () => {
  const { scanX, scanY, postY, footWidth, footDepth, footBevel,
    housingWidth, housingDepth, housingBevel } = geometry.visionMount;
  const sweepRadius = robotSweepRadius(geometry);
  const closestFootRadius = Math.hypot(scanX - footWidth / 2 - footBevel, postY - footDepth / 2 - footBevel);
  const closestCameraRadius = Math.hypot(scanX - housingWidth / 2 - housingBevel, scanY - housingDepth / 2 - housingBevel);
  assert.ok(closestFootRadius - sweepRadius > 0.02);
  assert.ok(closestCameraRadius - sweepRadius > 0.02);

  for (const obstaclePreset of ['one', 'two']) {
    for (const [visionShape, tray] of [['l', 'cyan'], ['rectangle', 'orange']]) {
      const sim = createSimulation({ visionEnabled: true, visionSeed: 3 });
      assert.ok(sim.configure({ obstaclePreset, visionShape }));
      assert.equal(sim.state.planning.selected, -1);
      assert.ok(sim.start());
      advance(sim, sim.state.duration + sim.state.releaseTime + 0.1);
      assert.equal(sim.state.fault, null);
      assert.equal(sim.state.placed, 2);
      assert.equal(sim.state.bins[tray], 2);
    }
  }
});

test('fully obstructed trajectories remain idle until the obstacle preset is changed', () => {
  const sim = createSimulation();
  assert.ok(sim.configure({ obstaclePreset: 'blocked', profile: 's-curve' }));
  assert.equal(sim.state.obstacles.length, 2);
  assert.equal(sim.state.planning.selected, null);
  assert.equal(sim.state.comparisonMove, null);
  assert.ok(sim.state.planning.candidates.every((candidate) => !candidate.feasible && /trụ/.test(candidate.reason)));
  assert.equal(sim.start(), false);
  advance(sim, 0.3);
  close(sim.state.elapsed, 0);
  assert.equal(sim.state.encoder, 0);
  assert.equal(sim.configure({ obstaclePreset: 'unavailable' }), false);
  assert.ok(sim.configure({ obstaclePreset: 'one' }));
  assert.ok(sim.start());
  advance(sim, sim.state.releaseTime + 0.2);
  assert.equal(sim.state.placed, 1);
});

test('cylinder overlap in XY is clear when its height stays below the arm', () => {
  const q = inverseKinematics(geometry.place, undefined, 1);
  const cylinder = { id: 'A', x: 0, y: -0.250, radius: 0.023, height: 0.37 };
  assert.ok(obstacleClearance(q, [cylinder], geometry).distance < 0);
  assert.ok(obstacleClearance(q, [{ ...cylinder, height: 0.20 }], geometry).distance > 0.07);
});
