import test from 'node:test';
import assert from 'node:assert/strict';
import { createSimulation, forwardKinematics } from '../dist/simulation.mjs';
import { parseTeachProgram } from '../dist/teaching-panel.mjs';

test('the program editor parses moves and waits with line numbers for taught points', () => {
  const first = [0.28, -0.13, 0.22, 0];
  const second = [0.32, -0.10, 0.20, 0.2];
  const points = { P001: first, P002: second };
  const code = '# Kiểm tra chuyển động\nMOVJ P001 V=30\nWAIT 0.5\nMOVJ P002\nEND';
  const program = parseTeachProgram(code, points);
  assert.deepEqual(program.map(({ kind, line }) => [kind, line]), [
    ['move', 2], ['wait', 3], ['move', 4], ['end', 5],
  ]);
  assert.deepEqual(program[0].pose, first);
  assert.equal(program[0].speed, 30);
  assert.equal(program[1].seconds, 0.5);
  assert.equal(program[2].speed, 50);
  assert.throws(() => parseTeachProgram('# Sai điểm\nMOVJ P009', points), (error) => error.line === 2);
  assert.throws(() => parseTeachProgram('MOVJ P001 V=101', points), (error) => error.line === 1);
});

test('Teaching moves smoothly point to point and can resume automatic feed from the taught pose', () => {
  const sim = createSimulation({ visionEnabled: true, feedMode: 'buffered', visionSeed: 3 });
  const { state } = sim;
  const before = [...state.tcp];
  const target = [0.32, -0.10, 0.20, 0.2];
  const elbow = Math.sign(state.q[1]);
  assert.ok(sim.beginTeaching());
  assert.ok(sim.beginTeachingMove(target, 50));
  assert.equal(sim.startAutoFeed(), false);
  assert.equal(sim.moveTcp(before), false);
  assert.ok(sim.tickTeaching(0.1));
  assert.notDeepEqual(state.tcp, before);
  assert.notDeepEqual(state.tcp, target);
  assert.equal(state.teachingMoving, true);
  for (let i = 0; i < 500 && state.teachingMoving; i += 1) sim.tickTeaching(0.01);
  assert.equal(state.teachingMoving, false);
  assert.equal(state.encoder, 0);
  assert.equal(state.elapsed, 0);
  assert.equal(Math.sign(state.q[1]), elbow);
  state.tcp.forEach((value, axis) => assert.ok(Math.abs(value - target[axis]) < 1e-8));
  assert.ok(sim.endTeaching());
  assert.ok(sim.startAutoFeed());
  state.tcp.forEach((value, axis) => assert.ok(Math.abs(value - target[axis]) < 1e-8));
});

test('Teaching rejects blocked motion and emergency stop leaves the robot at its current pose', () => {
  const sim = createSimulation();
  const { state } = sim;
  assert.ok(sim.configure({ obstaclePreset: 'one' }));
  assert.ok(sim.beginTeaching());
  const before = [...state.q];
  const targetAcrossObstacle = forwardKinematics([-2, -0.2, 0.03, 0]);
  assert.equal(sim.beginTeachingMove(targetAcrossObstacle, 60), false);
  assert.deepEqual(state.q, before);
  assert.match(state.events.at(-1).message, /khoảng hở với trụ/);
  sim.endTeaching();
  assert.ok(sim.configure({ obstaclePreset: 'none' }));
  assert.ok(sim.beginTeaching());
  assert.ok(sim.beginTeachingMove([0.32, -0.10, 0.20, 0], 50));
  sim.tickTeaching(0.1);
  const stopped = [...state.q];
  assert.ok(sim.inject('estop'));
  assert.equal(state.teaching, false);
  assert.equal(state.teachingMoving, false);
  assert.equal(sim.tickTeaching(1), false);
  assert.deepEqual(state.q, stopped);
});
