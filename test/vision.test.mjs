import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeCameraFrame, renderCameraFrame, orientationError, sortingTrays, workpieceFeedX } from '../dist/vision.mjs';
import { createSimulation, forwardKinematics, geometry } from '../dist/simulation.mjs';

test('RGB image moments recover the centroid, shape, color and orientation without source pose metadata', () => {
  for (const shape of ['rectangle', 'l']) for (const color of ['cyan', 'orange']) {
    for (const degrees of [-179, -140, -90, -65, -20, 0, 30, 64, 100, 155, 179]) {
      const object = { x: workpieceFeedX + .0013, y: .1487, yaw: degrees * Math.PI / 180, shape, color };
      const source = renderCameraFrame(object);
      const frame = { width: source.width, height: source.height, data: source.data, calibration: source.calibration };
      const found = analyzeCameraFrame(frame);
      assert.equal(found.shape, shape);
      assert.equal(found.color, color);
      assert.ok(Math.hypot(found.x - object.x, found.y - object.y) < .0005);
      assert.ok(orientationError(found.yaw, object.yaw, shape) < 1.2 * Math.PI / 180);
      assert.equal(found.tray, sortingTrays[color].shape === shape ? sortingTrays[color].id : null);
    }
  }
});

test('blank camera images have no detections and rectangle symmetry differs from an L', () => {
  const frame = renderCameraFrame({ x: workpieceFeedX, y: .15, yaw: 0, color: 'cyan', shape: 'rectangle', visible: false });
  assert.equal(analyzeCameraFrame(frame), null);
  assert.ok(orientationError(Math.PI, 0, 'rectangle') < 1e-12);
  assert.ok(Math.abs(orientationError(Math.PI, 0, 'l') - Math.PI) < 1e-12);
});

test('vision measurements drive IK and q4, and successive mixed parts reach the matching tray aligned', () => {
  const sim = createSimulation({ visionEnabled: true, visionSeed: 137 });
  const { state } = sim;
  assert.equal(state.camera.accepted, true);
  assert.deepEqual(state.pickPose, [state.camera.x, state.camera.y, state.camera.z, state.camera.yaw]);
  assert.ok(sim.start());
  let checkedTracking = false, previous = null, rigidSamples = 0;
  for (let k = 0; k < 4800 && state.placed < 6; k++) {
    sim.tick(.01);
    assert.equal(state.fault, null);
    assert.equal(state.running, true);
    if (state.phase === 'tracking') {
      const tcp = forwardKinematics(state.referenceQ);
      assert.ok(orientationError(tcp[3], state.camera.yaw, state.camera.shape) < 1e-9);
      assert.ok(Math.abs(state.referenceQ[0] + state.referenceQ[1] - state.referenceQ[3] - tcp[3]) < 1e-9);
      checkedTracking = true;
    }
    if (state.vacuumOn) {
      const relative = state.object.yaw - state.tcp[3];
      if (previous?.cycle === state.cycle) {
        assert.ok(Math.abs(Math.atan2(Math.sin(relative - previous.relative), Math.cos(relative - previous.relative))) < 1e-9);
        rigidSamples++;
      }
      previous = { cycle: state.cycle, relative };
    } else previous = null;
  }
  assert.equal(state.placed, 6);
  assert.ok(checkedTracking && rigidSamples > 100);
  assert.ok(state.bins.cyan > 0 && state.bins.orange > 0);
  assert.equal(state.bins.cyan + state.bins.orange, state.placed);
  assert.ok(new Set(state.placedItems.map(item => item.shape)).size === 2);
  for (const item of state.placedItems) {
    const tray = sortingTrays[item.color];
    assert.equal(item.tray, tray.id);
    assert.equal(item.shape, item.tray === 'A' ? 'l' : 'rectangle');
    assert.equal(item.color, item.tray === 'A' ? 'cyan' : 'orange');
    assert.ok(Math.hypot(item.x - tray.pose[0], item.y - tray.pose[1], item.z - tray.pose[2]) < .004);
    assert.ok(orientationError(item.yaw, tray.pose[3], item.shape) < 3 * Math.PI / 180);
  }
});

test('vision mode respects rate limits across arm speed, belt speed and interpolation profiles', () => {
  for (const speed of [.05, .14]) for (const armSpeed of [.8, 1.25]) for (const profile of ['quintic', 's-curve']) {
    const sim = createSimulation({ visionEnabled: true, visionSeed: 137 });
    assert.ok(sim.configure({ speed, armSpeed, profile }));
    assert.ok(sim.start());
    const { state } = sim;
    for (let k = 0; k < 1000 && state.placed === 0; k++) {
      sim.tick(.01);
      state.referenceDq.forEach((v, i) => assert.ok(Math.abs(v) < [2.5, 3, .4, 3.5][i] + 1e-7));
      state.referenceDdq.forEach((a, i) => assert.ok(Math.abs(a) < [12, 15, 4, 18][i] + 1e-7));
      assert.equal(state.fault, null);
    }
    assert.equal(state.placed, 1);
  }
});

test('defective products cannot increment either sorting tray and vision controls cannot change a running cycle', () => {
  const sim = createSimulation({ visionEnabled: true });
  const { state } = sim;
  const pose = [...state.q];
  assert.ok(sim.inject('reject'));
  assert.equal(state.camera.accepted, false);
  assert.ok(sim.configure({ speed: .05 }));
  assert.equal(state.rejected, 1);
  assert.ok(sim.start());
  assert.equal(sim.configure({ visionShape: 'l' }), false);
  while (state.time < state.duration - .02 && state.cycle === 1) {
    sim.tick(.01);
    assert.deepEqual(state.q, pose);
    assert.equal(state.vacuumOn, false);
  }
  assert.ok(Math.abs(state.object.x - geometry.rejectStation.x) < .003);
  assert.ok(state.object.y > geometry.rejectStation.pushY);
  assert.equal(state.placed, 0);
  assert.deepEqual(state.bins, { cyan: 0, orange: 0 });
  assert.equal(state.rejected, 1);
  for (let i = 0; i < 1000 && state.placed === 0; i += 1) sim.tick(.01);
  assert.equal(state.cycle, 2);
  assert.equal(state.placed, 1);
  assert.equal(state.rejectEjected, 1);
  assert.ok(state.events.some(({ kind }) => kind === 'rejectEjected'));
  assert.ok(sim.pause());
  assert.ok(sim.reset());
  assert.ok(sim.configure({ visionShape: 'l', visionSeed: 200 }));
  assert.equal(sim.state.camera.shape, 'l');
  assert.equal(sim.configure({ visionEnabled: 'true' }), false);
  assert.equal(sim.configure({ visionSeed: NaN }), false);
});
