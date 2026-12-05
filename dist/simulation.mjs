import { obstacleClearance } from './collision.mjs';
import { sampleSCurve } from './trajectory.mjs';
import { cameraScanX, cameraCalibration, workpieceFeedX, generateWorkpiece, renderCameraFrame, analyzeCameraFrame,
  orientationError, partOutline, sortingTrays } from './vision.mjs?v=autonomous-line';

const ZERO = Object.freeze([0, 0, 0, 0]);
const RAD = Math.PI / 180;
const EPS = 1e-9;
const MAX_STEP = 0.002;
export const ENCODER_PITCH = 0.0001;
const NORMAL_SPEED = 0.09;
const MIN_ARM_SPEED = 0.80;
const MAX_ARM_SPEED = 1.25;
const BUFFER_X = 0.385;
const FEED_SPACING = 0.060;
const BUFFER_LANES = Object.freeze([
  Object.freeze({ y: 0.122 }),
  Object.freeze({ y: 0.178 }),
]);
const BUFFER_LANE_CAPACITY = 3;
const BUFFER_CAPACITY = BUFFER_LANES.length * BUFFER_LANE_CAPACITY;
const bufferedCalibration = Object.freeze({ ...cameraCalibration,
  minY: 0.0875, maxY: 0.2125, height: 250 });
const BUFFER_STOP_X = 0.366;
const BUFFER_RELEASE_X = 0.320;
const BUFFER_PART_GAP = 0.003;
const BUFFER_SENSOR_RANGE = 0.004;
const BUFFER_GATE_TIME = 0.032;
const BUFFER_PUSH_TIME = 0.108;
const PICK_ENTRY_X = 0.39;
const PICK_EXIT_X = 0.16;
const OVERFEED_HOLD_TIME = 0.65;
const OVERFEED_PICK_DELAY = 0.38;
// Let the whole released batch advance without reaching the outlet before the arm can sort it.
const OVERFEED_PICK_SPEED = 0.006;
const OVERFEED_RELEASE_CLEARANCE = 0.009;
const PRODUCTION_PICK_MARGIN = 0.022;
const PRODUCTION_DEFECT_INTERVAL = 8;
const GUIDED_YAW_LIMIT = 35;
export const FAST_CYCLE_TIME = 1;
export const FAST_TRACK_TIME = 0.10;
const FAST_DWELL = 0.04;
const FAST_MAX_TOUCH = 0.56;
// Fast mode models a higher-bandwidth drive while the conveyor retains its own speed.
const FAST_MOTION_RATE = 3.5;
const FAST_STEP = MAX_STEP / FAST_MOTION_RATE;
const PICK_RETRY_DISTANCE = 0.010;
const PHASES = ['transit', 'approach', 'tracking', 'lift', 'transfer', 'lower', 'release', 'retreat'];

export const geometry = Object.freeze({
  H0: 0.3,
  L1: 0.25,
  L2: 0.2,
  L4: 0.05,
  lower: Object.freeze([-135 * RAD, -140 * RAD, 0, -Math.PI]),
  upper: Object.freeze([135 * RAD, 140 * RAD, 0.15, Math.PI]),
  objectStart: Object.freeze([workpieceFeedX, 0.15, 0.128, 0]),
  place: Object.freeze([0.19, -0.19, 0.125, 0]),
  home: Object.freeze([0.28, -0.13, 0.22, 0]),
  beltInlet: 0.572,
  beltOutlet: 0.052,
  beltDirection: -1,
  pickExitX: PICK_EXIT_X,
  bufferX: BUFFER_X,
  buffer: Object.freeze({ scanX: cameraScanX, feedX: workpieceFeedX,
    beltInlet: 0.572, capacity: BUFFER_CAPACITY, lanes: BUFFER_LANES, releaseX: BUFFER_RELEASE_X }),
  bufferStopX: BUFFER_STOP_X,
  rejectStation: Object.freeze({ x: 0.090, startY: 0.089, pushY: 0.235, chuteY: 0.202, binY: 0.283, binZ: 0.090 }),
  visionMount: Object.freeze({
    scanX: cameraScanX,
    scanY: 0.15,
    postY: 0.263,
    footWidth: 0.06,
    footDepth: 0.065,
    footBevel: 0.0015,
    housingWidth: 0.058,
    housingDepth: 0.044,
    housingBevel: 0.0015,
    lensBottom: 0.269,
  }),
});

const { H0, L1, L2, L4, lower, upper, objectStart, place, home, beltInlet, beltOutlet, beltDirection, rejectStation } = geometry;
const queuedForBuffer = (item) => item.bufferFrontX !== undefined && !item.bufferAdmitted;
const inBufferedZone = (item) => queuedForBuffer(item) && item.x >= BUFFER_X - EPS && item.x <= cameraScanX + EPS;
const REJECT_PUSH_TIME = 0.22;
const REJECT_RETURN_TIME = 0.16;
const REJECT_DURATION = REJECT_PUSH_TIME + REJECT_RETURN_TIME;
const NO_PICK_PLANNING = { selected: null, candidates: [] };
const VELOCITY_LIMIT = [2.5, 3, 0.4, 3.5];
const ACCELERATION_LIMIT = [12, 15, 4, 18];
const TRACK_TIME = 0.30;
const APPROACH_TIME = 0.48;
const LIFT_TIME = 0.55;
const RELEASE_DWELL = 0.16;
const GRAB_STROKE = [0, 0, home[2] - objectStart[2], 0];
const PLACE_STROKE = [0, 0, home[2] - place[2], 0];
const SAFE_ELBOW = 0.12;
const CLEARANCE_LIMIT = 0.005;
const PLAN_STEP = 0.004;

const obstacle = (id, x, y) => Object.freeze({ id, x, y, radius: 0.023, height: 0.370 });
const firstObstacle = obstacle('A', 0, -0.250);
export const obstaclePresets = Object.freeze({
  none: Object.freeze([]),
  one: Object.freeze([firstObstacle]),
  two: Object.freeze([firstObstacle, obstacle('B', 0.050, -0.310)]),
  blocked: Object.freeze([firstObstacle, obstacle('B', 0.175, -0.095)]),
});

const clamp = (value, lo, hi) => Math.max(lo, Math.min(hi, value));
const smoothStep = (value) => value * value * (3 - 2 * value);
const wrap = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle));
const inside = (q) => q.every((value, i) => value >= lower[i] - EPS && value <= upper[i] + EPS);
const angularTravel = (q, p) => Math.abs(q[0] - p[0]) + Math.abs(q[1] - p[1]) + Math.abs(q[3] - p[3]);
const validTcpPose = (pose) => Array.isArray(pose) && pose.length === 4 && [...pose].every(Number.isFinite);

export function forwardKinematics([a, b, d, wrist]) {
  const ab = a + b;
  return [L1 * Math.cos(a) + L2 * Math.cos(ab), L1 * Math.sin(a) + L2 * Math.sin(ab),
    H0 - d - L4, wrap(ab - wrist)];
}

export function inverseKinematics([x, y, z, yaw], previous = ZERO, elbow = 0) {
  const cosElbow = (x * x + y * y - L1 * L1 - L2 * L2) / (2 * L1 * L2);
  const slide = H0 - L4 - z;
  if (!Number.isFinite(cosElbow) || !Number.isFinite(yaw) || !Number.isFinite(slide)
      || Math.abs(cosElbow) > 1 + EPS || slide < -EPS || slide > upper[2] + EPS) {
    return null;
  }
  const c = clamp(cosElbow, -1, 1);
  let best = null;
  let distance = Infinity;
  for (const sign of elbow ? [elbow] : [1, -1]) {
    const b = Math.atan2(sign * Math.sqrt(Math.max(0, 1 - c * c)), c);
    const a = wrap(Math.atan2(y, x) - Math.atan2(L2 * Math.sin(b), L1 + L2 * c));
    const w = wrap(a + b - yaw);
    for (const angle of [w, w + 2 * Math.PI, w - 2 * Math.PI]) {
      const q = [a, b, slide, angle];
      const travel = angularTravel(q, previous);
      if (inside(q) && travel < distance) {
        best = q.map((value, i) => clamp(value, lower[i], upper[i]));
        distance = travel;
      }
    }
  }
  return best;
}

export function jacobian([a, b]) {
  const ab = a + b;
  const x2 = L2 * Math.cos(ab);
  const y2 = L2 * Math.sin(ab);
  return [[-L1 * Math.sin(a) - y2, -y2, 0, 0],
    [L1 * Math.cos(a) + x2, x2, 0, 0], [0, 0, -1, 0], [1, 1, 0, -1]];
}

function solvePlanar(J, vx, vy) {
  const d = J[0][0] * J[1][1] - J[0][1] * J[1][0];
  const a = (vx * J[1][1] - vy * J[0][1]) / d;
  const b = (-vx * J[1][0] + vy * J[0][0]) / d;
  return [a, b, 0, a + b];
}

function conveyorDerivatives(q, speed) {
  const J = jacobian(q);
  const dq = solvePlanar(J, beltDirection * speed, 0);
  const term1 = L1 * dq[0] ** 2;
  const term2 = L2 * (dq[0] + dq[1]) ** 2;
  const ddq = solvePlanar(J, term1 * Math.cos(q[0]) + term2 * Math.cos(q[0] + q[1]),
    term1 * Math.sin(q[0]) + term2 * Math.sin(q[0] + q[1]));
  return { q, dq, ddq };
}

function polynomial(start, end, duration) {
  return start.q.map((q0, i) => {
    const c1 = duration * start.dq[i];
    const c2 = duration ** 2 * start.ddq[i] / 2;
    const d = end.q[i] - q0 - c1 - c2;
    const v = duration * end.dq[i] - c1 - 2 * c2;
    const a = duration ** 2 * end.ddq[i] - 2 * c2;
    return [q0, c1, c2, 10 * d - 4 * v + a / 2, -15 * d + 7 * v - a, 6 * d - 3 * v + a / 2];
  });
}

function evaluate(coefficients, t, duration) {
  const u = clamp(t / duration, 0, 1);
  const result = { q: [], dq: [], ddq: [] };
  for (const [c0, c1, c2, c3, c4, c5] of coefficients) {
    result.q.push(c0 + u * (c1 + u * (c2 + u * (c3 + u * (c4 + u * c5)))));
    result.dq.push((c1 + u * (2 * c2 + u * (3 * c3 + u * (4 * c4 + u * 5 * c5)))) / duration);
    result.ddq.push((2 * c2 + u * (6 * c3 + u * (12 * c4 + u * 20 * c5))) / duration ** 2);
  }
  return result;
}

const resting = (q) => ({ q, dq: ZERO, ddq: ZERO });
const conveyorPose = (speed, time, source = objectStart) => [source[0] + beltDirection * speed * time, ...source.slice(1)];
const conveyorArrival = (sourceX, targetX, speed) => (targetX - sourceX) / (beltDirection * speed);
const lifted = ([x, y, , yaw]) => [x, y, home[2], yaw];

function samplePolynomial(segment, elapsed, duration) {
  const motion = evaluate(segment.coefficients, elapsed, duration);
  if (segment.lift) {
    const u = clamp(elapsed / duration, 0, 1);
    const a = u * (1 - u);
    const slope = 1 - 2 * u;
    motion.q[2] -= segment.lift * 64 * a ** 3;
    motion.dq[2] -= segment.lift * 192 * a ** 2 * slope / duration;
    motion.ddq[2] -= segment.lift * 384 * (a * slope ** 2 - a ** 2) / duration ** 2;
  }
  return motion;
}

function samplePlan(plan, time) {
  const { edges, segments, speed, elbow, trackingStart } = plan;
  const t = clamp(time, 0, edges.at(-1));
  let idx = edges.length - 2;
  for (let i = 1; i < edges.length - 1; i += 1) {
    if (t < edges[i] - EPS) {
      idx = i - 1;
      break;
    }
  }
  const phase = plan.phases?.[idx] ?? Math.min(idx, 7);
  const segment = segments[idx];
  if (!segment) {
    const q = inverseKinematics(conveyorPose(speed, t, plan.source), trackingStart, elbow);
    return { ...conveyorDerivatives(q, speed), phase };
  }
  const elapsed = t - edges[idx];
  const duration = edges[idx + 1] - edges[idx];
  const motion = segment.coefficients
    ? samplePolynomial(segment, elapsed, duration)
    : sampleSCurve(segment.from, segment.to, elapsed, duration);
  return { ...motion, phase };
}

function moveTime(nominal, armSpeed, displacement = ZERO, sCurve = false, motionRate = 1) {
  // Normalized rest-to-rest maxima give lower bounds on movement time.
  const peakVelocity = sCurve ? 1.6 : 1.875;
  const peakAcceleration = sCurve ? 6.4 : 10 / Math.sqrt(3);
  const velocityTimes = displacement.map((delta, i) => peakVelocity * Math.abs(delta) / (VELOCITY_LIMIT[i] * motionRate));
  const accelerationTimes = displacement.map((delta, i) => Math.sqrt(
    peakAcceleration * Math.abs(delta) / (ACCELERATION_LIMIT[i] * motionRate ** 2),
  ));
  return Math.max(nominal / armSpeed, ...velocityTimes, ...accelerationTimes);
}

function withinMotionLimits({ q, dq, ddq }, motionRate = 1) {
  return inside(q) && Math.abs(Math.sin(q[1])) >= SAFE_ELBOW
    && dq.every((value, i) => Math.abs(value) <= VELOCITY_LIMIT[i] * motionRate + EPS)
    && ddq.every((value, i) => Math.abs(value) <= ACCELERATION_LIMIT[i] * motionRate ** 2 + EPS);
}

function liftSegment(start, end, armSpeed) {
  // Capture starts this move at conveyor velocity, unlike other rest-to-rest moves.
  const minimum = moveTime(LIFT_TIME, armSpeed, GRAB_STROKE);
  for (let duration = minimum; duration <= minimum + 0.30 + EPS; duration += 0.025) {
    const coefficients = polynomial(start, end, duration);
    const steps = Math.ceil(duration / 0.004);
    let feasible = true;
    for (let k = 1; k <= steps && feasible; k += 1) {
      feasible = withinMotionLimits(evaluate(coefficients, duration * k / steps, duration));
    }
    if (feasible) return { duration, coefficients };
  }
  return null;
}

function planCandidate(speed, start, touchTime, elbow, armSpeed, approachTime, settings, diagnostics) {
  const captureTime = touchTime + TRACK_TIME;
  const source = settings.pickPose ?? objectStart;
  const destination = settings.placePose ?? place;
  const atTouch = conveyorPose(speed, touchTime, source);
  const atCapture = conveyorPose(speed, captureTime, source);
  if (atCapture[0] < PICK_EXIT_X - EPS) return null;
  const poses = [lifted(atTouch), atTouch, atCapture, lifted(atCapture), lifted(destination), destination, destination, lifted(destination), home];
  const knots = [resting(start)];
  for (const [i, pose] of poses.entries()) {
    const previous = knots.at(-1).q;
    const q = inverseKinematics(pose, previous, elbow);
    if (!q || Math.abs(q[3] - previous[3]) > Math.PI) return null;
    if (Math.abs(Math.sin(q[1])) < SAFE_ELBOW) {
      diagnostics.singularity = true;
      return null;
    }
    knots.push(i === 1 || i === 2 ? conveyorDerivatives(q, speed) : resting(q));
  }

  const transitTime = touchTime - approachTime;
  const sCurve = settings.profile === 's-curve';
  const diff = (i, j) => knots[i].q.map((value, axis) => value - knots[j].q[axis]);
  if (transitTime + EPS < moveTime(0, armSpeed, diff(0, 1), sCurve)) return null;
  const lift = liftSegment(knots[3], knots[4], armSpeed);
  if (!lift) return null;
  const afterLift = captureTime + lift.duration;
  const abovePlace = afterLift + moveTime(1.35, armSpeed, diff(4, 5), sCurve);
  const atPlace = abovePlace + moveTime(LIFT_TIME, armSpeed, PLACE_STROKE, sCurve);
  const releaseTime = atPlace + RELEASE_DWELL;
  const retreatEnd = releaseTime + moveTime(LIFT_TIME, armSpeed, PLACE_STROKE, sCurve);
  const duration = retreatEnd + moveTime(LIFT_TIME, armSpeed, diff(8, 9), sCurve);
  const edges = [0, transitTime, touchTime, captureTime, afterLift,
    abovePlace, atPlace, releaseTime, retreatEnd, duration];
  const segments = edges.slice(0, -1).map((t, i) => {
    if (i === 2) return null;
    if (i === 3) return { coefficients: lift.coefficients };
    if (sCurve && i !== 1) return { from: knots[i].q, to: knots[i + 1].q };
    return { coefficients: polynomial(knots[i], knots[i + 1], edges[i + 1] - t) };
  });
  const comparisonMove = { from: knots[4].q, to: knots[5].q, duration: abovePlace - afterLift };
  const plan = { speed, elbow, edges, segments, touchTime, captureTime, releaseTime, duration, source, destination,
    trackingStart: knots[2].q, comparisonMove };
  return assessPlan(plan, start, settings, diagnostics);
}

function assessPlan(plan, start, settings, diagnostics) {
  const { segments, edges } = plan;
  const motionRate = plan.compact ? FAST_MOTION_RATE : 1;
  let travel = 0;
  let energy = 0;
  let manipulability = L1 * L2 * Math.abs(Math.sin(start[1]));
  let clearance = Infinity;
  let previous = start;
  for (let i = 0; i < segments.length; i += 1) {
    const length = edges[i + 1] - edges[i];
    const steps = Math.ceil(length * motionRate / PLAN_STEP);
    const phase = plan.phases?.[i] ?? i;
    const carrying = phase >= 3 && phase <= 6;
    const payload = carrying ? settings.payload : 0;
    let previousPower = 0;
    for (let k = 0; k <= steps; k += 1) {
      const sample = samplePlan(plan, edges[i] + length * k / steps);
      const determinant = L1 * L2 * Math.abs(Math.sin(sample.q[1]));
      if (determinant < L1 * L2 * SAFE_ELBOW) diagnostics.singularity = true;
      if (!withinMotionLimits(sample, motionRate)) return null;
      if (settings.obstacles.length) {
        const gap = obstacleClearance(sample.q, settings.obstacles, geometry, carrying);
        clearance = Math.min(clearance, gap.distance);
        if (gap.distance < CLEARANCE_LIMIT) {
          diagnostics.obstacle = settings.obstacles.indexOf(gap.obstacle) + 1;
          return null;
        }
      }
      const effort = generalizedEffort(sample.q, sample.dq, sample.ddq, payload);
      if (plan.compact && effort.some((value, index) => Math.abs(value) > effortLimit[index] * motionRate ** 2 + EPS)) return null;
      const power = effort.reduce((sum, value, index) => sum + Math.abs(value * sample.dq[index]), 0);
      if (k > 0) {
        travel += angularTravel(sample.q, previous);
        energy += (previousPower + power) * 0.5 * length / steps;
      }
      previous = sample.q;
      previousPower = power;
      manipulability = Math.min(manipulability, determinant);
    }
  }
  return { ...plan, travel, energy, manipulability, clearance: Number.isFinite(clearance) ? clearance : null };
}

function fastMotionFits(segment, duration, obstacles, carrying, diagnostics) {
  const steps = Math.ceil(duration * FAST_MOTION_RATE / 0.012);
  for (let k = 0; k <= steps; k += 1) {
    const elapsed = duration * k / steps;
    const motion = segment.coefficients ? samplePolynomial(segment, elapsed, duration)
      : sampleSCurve(segment.from, segment.to, elapsed, duration);
    if (!withinMotionLimits(motion, FAST_MOTION_RATE)) return false;
    const gap = obstacleClearance(motion.q, obstacles, geometry, carrying);
    if (gap.distance < CLEARANCE_LIMIT) {
      diagnostics.obstacle = obstacles.indexOf(gap.obstacle) + 1;
      return false;
    }
  }
  return true;
}

function findFastBranch(speed, armSpeed, start, elbow, settings, diagnostics) {
  if (!start) return null;
  const { pickPose: source, placePose: destination, obstacles } = settings;
  const to = inverseKinematics(destination, start, elbow);
  const park = to && inverseKinematics(home, to, elbow);
  if (!park) return null;
  const sCurve = settings.profile === 's-curve';
  const minimumReturn = moveTime(0.14, armSpeed, park.map((angle, i) => angle - to[i]), sCurve, FAST_MOTION_RATE);
  const retreat = sCurve ? { from: to, to: park } : { coefficients: polynomial(resting(to), resting(park), minimumReturn) };
  if (!fastMotionFits(retreat, minimumReturn, obstacles, false, diagnostics)) return null;

  const firstTouch = Math.max(0.16 / armSpeed, conveyorArrival(source[0], PICK_ENTRY_X, speed));
  const lastTouch = Math.min(FAST_MAX_TOUCH, conveyorArrival(source[0], PICK_EXIT_X, speed) - FAST_TRACK_TIME);
  for (let touchTime = firstTouch; touchTime <= lastTouch + EPS; touchTime += 0.012) {
    const captureTime = touchTime + FAST_TRACK_TIME;
    const qTouch = inverseKinematics(conveyorPose(speed, touchTime, source), start, elbow);
    const qCapture = qTouch && inverseKinematics(conveyorPose(speed, captureTime, source), qTouch, elbow);
    if (!qCapture || Math.abs(qCapture[3] - to[3]) > Math.PI) continue;
    const approach = { coefficients: polynomial(resting(start), conveyorDerivatives(qTouch, speed), touchTime) };
    if (!fastMotionFits(approach, touchTime, obstacles, false, diagnostics)) continue;
    const atPlace = settings.cycleTarget - FAST_DWELL - minimumReturn;
    const transferTime = atPlace - captureTime;
    if (transferTime < 0.15) break;
    const transfer = { coefficients: polynomial(conveyorDerivatives(qCapture, speed), resting(to), transferTime), lift: 0.022 };
    if (!fastMotionFits(transfer, transferTime, obstacles, true, diagnostics)) continue;
    const releaseTime = atPlace + FAST_DWELL;
    const hold = { coefficients: polynomial(resting(to), resting(to), FAST_DWELL) };
    const duration = settings.cycleTarget;
    const plan = {
      speed, elbow, source, destination, touchTime, captureTime, releaseTime, duration, compact: true,
      edges: [0, touchTime, captureTime, atPlace, releaseTime, duration],
      phases: [1, 2, 4, 6, 7],
      segments: [approach, null, transfer, hold, retreat], trackingStart: qTouch,
      phaseTimes: [0, 0, touchTime, captureTime, captureTime, atPlace, atPlace, releaseTime, duration],
      comparisonMove: { from: qCapture, to, duration: transferTime },
    };
    const checked = assessPlan(plan, start, settings, diagnostics);
    if (checked) return checked;
  }
  return null;
}

function findBranch(speed, armSpeed, start, elbow, settings, diagnostics) {
  if (!start) return null;
  const preferredApproach = moveTime(APPROACH_TIME, armSpeed, GRAB_STROKE);
  const sourceX = (settings.pickPose ?? objectStart)[0];
  const lastTouch = conveyorArrival(sourceX, PICK_EXIT_X, speed) - TRACK_TIME;
  const entryTime = Math.max(0, conveyorArrival(sourceX, PICK_ENTRY_X, speed));
  // Fall back toward the nominal approach when the belt window or tracking derivatives constrain it.
  const adjustments = Math.ceil(Math.abs(APPROACH_TIME - preferredApproach) / 0.025);
  for (let j = 0; j <= adjustments; j += 1) {
    const approachTime = adjustments === 0 ? preferredApproach
      : preferredApproach + (APPROACH_TIME - preferredApproach) * j / adjustments;
    const firstTouch = entryTime + moveTime(1.05 - APPROACH_TIME, armSpeed) + approachTime;
    if (lastTouch + EPS < firstTouch) continue;
    const steps = Math.ceil((lastTouch - firstTouch) / 0.05);
    for (let i = 0; i <= steps; i += 1) {
      const touch = Math.min(firstTouch + i * 0.05, lastTouch);
      const plan = planCandidate(speed, start, touch, elbow, armSpeed, approachTime, settings, diagnostics);
      if (plan) return plan;
    }
  }
  return null;
}

function planIntercept(speed, armSpeed, start, settings) {
  const plans = [];
  const candidates = [1, -1].map((elbow) => {
    let reason = '';
    let plan;
    if (start && Math.abs(Math.sin(start[1])) < SAFE_ELBOW) {
      reason = 'Tư thế hiện tại ở gần điểm kỳ dị.';
    } else if (start && elbow !== Math.sign(start[1])) {
      reason = 'Tư thế hiện tại thuộc nhánh còn lại.';
    } else {
      const diagnostics = {};
      const initial = start ?? inverseKinematics(home, ZERO, elbow);
      plan = settings.cycleTarget ? findFastBranch(speed, armSpeed, initial, elbow, settings, diagnostics)
        : findBranch(speed, armSpeed, initial, elbow, settings, diagnostics);
      reason = plan ? 'Đạt giới hạn khớp và khoảng hở.'
        : diagnostics.obstacle ? 'Va chạm hoặc thiếu khoảng hở với trụ ' + diagnostics.obstacle + '.'
          : diagnostics.singularity ? 'Quỹ đạo thử đi gần điểm kỳ dị.'
            : 'Chưa tìm được quỹ đạo trong giới hạn khớp và cửa sổ đón.';
    }
    if (plan) plans.push(plan);
    const { travel = null, energy = null, manipulability = null, clearance = null } = plan ?? {};
    return { elbow, feasible: Boolean(plan), travel, energy, manipulability, clearance, reason };
  });
  const plan = plans.sort((a, b) => a[settings.objective] - b[settings.objective])[0] ?? null;
  return { plan, planning: { selected: plan?.elbow ?? null, candidates } };
}

function plantTerms(b, va, vb, payload) {
  const mw = 0.90 + payload;
  const inertia = 0.00035 + 0.00125 * payload;
  const h = L1 * (1.1 * 0.105 + mw * L2);
  const U = 1.45 * 0.115 ** 2 + 0.01 + (1.1 + mw) * L1 ** 2;
  const V = 1.1 * 0.105 ** 2 + mw * L2 ** 2 + 0.0055 + 0.00022 + inertia;
  const H = h * Math.cos(b);
  const hs = h * Math.sin(b);
  return { mw, inertia, m11: U + V + 2 * H, m12: V + H, m22: V,
    c1: -hs * (2 * va * vb + vb * vb), c2: hs * va ** 2, gravity: -mw * 9.81 };
}

function inverseDynamics(terms, [a, b, z, w]) {
  const { m11, m12, m22, inertia, mw, c1, c2, gravity } = terms;
  return [m11 * a + m12 * b - inertia * w + c1, m12 * a + m22 * b - inertia * w + c2,
    mw * z + gravity, inertia * (w - a - b)];
}

export function generalizedEffort(q, dq, ddq, payload = 0) {
  return inverseDynamics(plantTerms(q[1], dq[0], dq[1], payload), ddq);
}

function acceleration(terms, [a, b, z, w]) {
  const { m11, m12, m22, inertia, mw, c1, c2, gravity } = terms;
  const p = m11 - inertia;
  const q = m12 - inertia;
  const r = m22 - inertia;
  const d = p * r - q * q;
  const v1 = a - c1 + w;
  const v2 = b - c2 + w;
  const aa = (r * v1 - q * v2) / d;
  const ab = (p * v2 - q * v1) / d;
  return [aa, ab, (z - gravity) / mw, w / inertia + aa + ab];
}

const effortLimit = [30, 18, 85, 2.5];
const pid = [[310, 230, 7000, 8], [19, 12, 115, 0.16], [50, 40, 3500, 1]];
const ctc = [[625, 625, 6400, 625], [50, 50, 128, 50]];

function control(q, dq, integral, ref, mode, h, modeledPayload, motionRate) {
  const nominal = plantTerms(q[1], dq[0], dq[1], modeledPayload);
  const error = q.map((value, i) => ref.q[i] - value);
  const rateError = dq.map((value, i) => ref.dq[i] - value);
  const gain = motionRate ** 2;
  const raw = mode === 'pid'
    ? error.map((value, i) => gain * pid[0][i] * value + motionRate * pid[1][i] * rateError[i]
      + gain * motionRate * pid[2][i] * integral[i] + (i === 2 ? nominal.gravity : 0))
    : inverseDynamics(nominal, ref.ddq.map((a, i) => a + gain * ctc[0][i] * error[i] + motionRate * ctc[1][i] * rateError[i]));
  if (mode === 'pid') {
    for (let i = 0; i < 4; i += 1) {
      const limit = effortLimit[i] * gain;
      if (!((raw[i] > limit && error[i] > 0) || (raw[i] < -limit && error[i] < 0))) {
        integral[i] += h * error[i];
      }
    }
  }
  return raw.map((value, i) => clamp(value, -effortLimit[i] * gain, effortLimit[i] * gain));
}

function integrate(state, ref, h, integral) {
  const payload = state.vacuumOn ? state.payload : 0;
  const effort = control(state.q, state.dq, integral, ref, state.mode, h,
    state.compactCycle ? payload : 0, state.compactCycle ? FAST_MOTION_RATE : 1);
  const body = [...state.q, ...state.dq];
  const rhs = (v) => [...v.slice(4), ...acceleration(plantTerms(v[1], v[4], v[5], payload), effort)];
  const step = (k, scale) => body.map((value, i) => value + h * scale * k[i]);
  const k1 = rhs(body);
  const k2 = rhs(step(k1, 0.5));
  const k3 = rhs(step(k2, 0.5));
  const k4 = rhs(step(k3, 1));
  const next = body.map((value, i) => value + h * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]) / 6);
  state.q = next.slice(0, 4).map((value, i) => clamp(value, lower[i], upper[i]));
  state.dq = next.slice(4).map((value, i) => state.q[i] === next[i] ? value : 0);
  state.ddq = rhs([...state.q, ...state.dq]).slice(4);
  state.effort = effort;
}

const poseObject = ([x, y, z, yaw], status = 'incoming') => ({ x, y, z, yaw, status, visible: true });
const beltVelocityError = (q, dq, speed) => {
  const [x, y, z] = jacobian(q).slice(0, 3).map((row) => row.reduce((sum, value, i) => sum + value * dq[i], 0));
  return Math.hypot(x - beltDirection * speed, y, z);
};
const faultMessages = {
  estop: 'Đã dừng khẩn cấp.',
  vacuum: 'Giác hút mất áp suất. Chu kỳ đã dừng.',
  collision: 'Đã dừng mô phỏng vì robot chạm vùng của trụ.',
  buffer: 'Vật được giữ tại vùng đệm vì chưa có quỹ đạo gắp hợp lệ.',
};

export function createSimulation(initial = {}) {
  const state = {
    beltSpeed: NORMAL_SPEED, armSpeed: 1, baseArmSpeed: 1, pendingArmSpeed: null, mode: 'ctc', payload: 1.5, guardEnabled: true,
    obstaclePreset: 'none', obstacles: obstaclePresets.none, objective: 'travel', profile: 'quintic',
    running: false, time: 0, elapsed: 0, cycle: 1, cycleCount: 0,
    codeCycle: null,
    liveFeed: false, pendingProducts: 0, batchComplete: false, beltItems: [], missed: 0,
    feedMode: initial.feedMode === 'buffered' ? 'buffered' : 'free',
    compactCycle: false, lastCycleDuration: null,
    picked: 0, placed: 0, rejected: 0, encoder: 0, beltTravel: 0, events: [],
    rejectPusher: 0, rejectEjected: 0, rejectTrayItem: null,
    bufferPusher: 0, bufferPusherY: objectStart[1], bufferReleased: 0,
    overfeedPhase: null,
    get overfeedReport() { return overfeed?.result ?? (overfeed ? summarizeOverfeed() : null); },
    get productionMode() { return overfeed?.production === true; },
    get overfeedPickCount() {
      if (!isOverfeedActive()) return 0;
      return this.beltItems.filter(pastBufferGate).length + Number(!captured && pastBufferGate(this.object));
    },
    get pickBeltSpeed() {
      if (this.overfeedPhase === 'filling') return 0;
      if (this.overfeedPhase === 'releasing') {
        const { elapsed, duration } = overfeed.motion;
        return elapsed >= BUFFER_GATE_TIME && elapsed < BUFFER_GATE_TIME + duration ? this.beltSpeed : 0;
      }
      if (this.overfeedPhase === 'sorting' && (this.beltItems.some(waitingForOverfeedPick)
          || (!captured && waitingForOverfeedPick(this.object)))) return overfeed.pickSpeed;
      return this.beltSpeed;
    },
    get pickBeltTravel() { return isOverfeedActive() || (overfeed && this.batchComplete)
      ? overfeed.pickBeltTravel : this.beltTravel; },
    get pickEncoder() { return Math.round(Math.abs(this.pickBeltTravel) / ENCODER_PITCH); },
    get bufferPusherX() { return bufferMotion ? bufferMotion.startX + bufferMotion.item.bufferTail + 0.005 : undefined; },
    fault: null, jogging: false, teaching: false, teachingMoving: false,
    visionEnabled: initial.visionEnabled === true, visionSeed: (initial.visionSeed ?? 137) >>> 0,
    visionShape: 'mixed', bins: { cyan: 0, orange: 0 }, placedItems: [], placementError: null,
    get pendingVacuum() { return vacuumPending; },
    get onBeltCount() { return this.beltItems.length + Number(!captured && isOnBelt(this.object)); },
    get bufferOccupancy() {
      return this.feedMode === 'buffered' ? this.beltItems.filter(inBufferedZone).length : 0;
    },
    get bufferSensorY() { return this.feedMode === 'buffered' ? sensedBufferItem()?.y : undefined; },
    get bufferSensor() { return this.bufferSensorY !== undefined; },
    get bufferStopLift() {
      if (!this.liveFeed || this.feedMode !== 'buffered') return 0;
      const transfer = overfeed?.motion ?? bufferMotion;
      if (!transfer) return 1;
      const { elapsed, duration = BUFFER_PUSH_TIME } = transfer;
      return 1 - smoothStep(clamp(elapsed / BUFFER_GATE_TIME, 0, 1))
        + smoothStep(clamp((elapsed - BUFFER_GATE_TIME - duration) / BUFFER_GATE_TIME, 0, 1));
    },
    get bufferFeedPhase() {
      if (this.overfeedPhase === 'releasing') return 'bulk-release';
      if (bufferMotion) return 'pushing';
      if (this.bufferSensor) return 'waiting';
      return this.phase !== 'feeding' && this.bufferReleased > 0 ? 'released' : 'idle';
    },
    get bufferCongested() {
      return this.feedMode === 'buffered' && !bufferMotion && !overfeed?.motion && this.bufferOccupancy === BUFFER_CAPACITY
        && this.beltItems.filter(inBufferedZone).every(item => item.bufferWaiting);
    },
  };
  let plan;
  let beltTravel = 0;
  let pendingTime = 0;
  let vacuumPending = false;
  let rejectPending = false;
  let rejectMotion = null;
  let rejectReservation = null;
  let bufferMotion = null;
  let fillBufferFirst = false;
  let overfeed = null;
  let automaticFeed = false;
  let captured = false;
  let released = false;
  let started = false;
  let hasPickCycle = false;
  let nextPartId = 2;
  let integral = [...ZERO];
  let graspOffset = null;
  let teachingMove = null;

  function isOverfeedActive() {
    return state.overfeedPhase !== null && state.overfeedPhase !== 'complete';
  }

  function pastBufferGate(item) {
    return Boolean(item?.visible && item.bufferTail !== undefined && item.x >= PICK_EXIT_X - EPS
      && item.x + item.bufferTail <= BUFFER_STOP_X + EPS
      && item.status !== 'held' && item.status !== 'placed');
  }

  function waitingForOverfeedPick(item) {
    return item?.bulkReleased && item.status === 'tracked';
  }

  function makeWorkpiece(id, settings = state, yawLimit, visionShape = settings.visionShape) {
    return settings.visionEnabled
      ? { ...generateWorkpiece(settings.visionSeed, id, visionShape, yawLimit), status: 'incoming', visible: true }
      : { ...poseObject(objectStart), shape: sortingTrays.cyan.shape, color: 'cyan', id };
  }

  function prepareWorkpiece(cycle, settings = state) {
    const workpiece = makeWorkpiece(cycle, settings);
    const nominalPick = [workpiece.x, ...objectStart.slice(1)];
    if (!settings.visionEnabled) return { workpiece, pickPose: nominalPick, placePose: [...place],
      detection: null, cameraFrame: null };
    const cameraFrame = renderCameraFrame(workpiece, settings.feedMode === 'buffered' ? bufferedCalibration : cameraCalibration);
    const detection = analyzeCameraFrame(cameraFrame);
    // Only measured image features enter the IK planner and tray selection.
    return { workpiece, cameraFrame, detection,
      pickPose: detection?.tray ? [detection.x, detection.y, detection.z, detection.yaw] : nominalPick,
      placePose: detection?.tray ? [...sortingTrays[detection.color].pose] : [...place] };
  }

  function planWorkpiece(speed, armSpeed, start, settings, defective = false) {
    if (defective || (settings.visionEnabled && !settings.detection?.tray)) {
      return { bypass: true, plan: null, planning: NO_PICK_PLANNING };
    }
    return planIntercept(speed, armSpeed, start, settings);
  }

  function adaptiveArmSpeed(baseSpeed) {
    const waiting = state.pendingProducts
      + state.beltItems.filter((item) => item.status === 'incoming' || item.status === 'tracked').length;
    const boost = waiting >= 6 ? 0.25 : waiting >= 3 ? 0.10 : 0;
    return Math.min(MAX_ARM_SPEED, baseSpeed + boost);
  }

  function planProduct(baseSpeed, settings, conveyorSpeed = state.beltSpeed) {
    const speed = adaptiveArmSpeed(baseSpeed);
    const fastSettings = { ...settings, cycleTarget: FAST_CYCLE_TIME };
    const result = planIntercept(conveyorSpeed, speed, state.q, fastSettings);
    if (!result.plan && speed > baseSpeed + EPS) {
      return { ...planIntercept(conveyorSpeed, baseSpeed, state.q, fastSettings), armSpeed: baseSpeed };
    }
    return { ...result, armSpeed: speed };
  }

  function setActiveSpeed(armSpeed) {
    if (Math.abs(armSpeed - state.armSpeed) > EPS) {
      state.armSpeed = armSpeed;
      log('recipe', 'Tốc độ gắp của lượt này: ' + Math.round(armSpeed * 100) + '%.');
    }
  }

  function chooseInitialBufferBranch() {
    if (state.feedMode !== 'buffered' || !state.obstacles.length || state.jogging) return;
    const shapeFilter = state.overfeedPhase === 'filling' ? 'mixed' : state.visionShape;
    const destinations = state.visionEnabled
      ? Object.values(sortingTrays).filter(({ shape }) => shapeFilter === 'mixed' || shape === shapeFilter)
        .map(({ pose }) => pose)
      : [place];
    const armSpeed = state.pendingArmSpeed ?? state.baseArmSpeed;
    const conveyorSpeed = isOverfeedActive() ? OVERFEED_PICK_SPEED : state.beltSpeed;
    const samplePositions = isOverfeedActive() ? [0.205, 0.255, BUFFER_RELEASE_X] : [BUFFER_RELEASE_X];
    const homeElbow = Math.sign(state.q[1]);
    const score = (q, elbow) => {
      if (!q) return 0;
      let count = 0;
      for (const { y } of BUFFER_LANES) {
        for (const placePose of destinations) {
          for (const x of samplePositions) {
            const pickPose = [x, y, objectStart[2], 0];
            const settings = { ...state, pickPose, placePose, cycleTarget: FAST_CYCLE_TIME };
            if (findFastBranch(conveyorSpeed, armSpeed, q, elbow, settings, {})) count += 1;
          }
        }
      }
      return count;
    };
    const currentCoverage = score(state.q, homeElbow);
    if (currentCoverage === BUFFER_LANES.length * destinations.length * samplePositions.length) return;
    const otherHome = inverseKinematics(home, state.q, -homeElbow);
    // Choose an initial park pose before the first simulated motion. Later cycles keep their physical elbow branch.
    if (score(otherHome, -homeElbow) > currentCoverage) state.q = otherHome;
  }

  function traceCodeStep(stage, cycleTime = state.time) {
    const trace = state.codeCycle;
    if (trace?.status !== 'running' || trace.steps.some((step) => step.stage === stage)) return;
    trace.steps.push({ stage, time: state.elapsed - trace.startedAt, cycleTime });
  }

  function finishCodeCycle(status, message) {
    const trace = state.codeCycle;
    if (trace?.status !== 'running') return;
    if (status === 'complete') traceCodeStep('finish', trace.motionDuration);
    Object.assign(trace, { status, finishedAt: state.elapsed, message });
  }

  function canStartCodeCycle() {
    return !state.running && !state.fault && !state.teaching && !state.vacuumOn
      && state.codeCycle?.status !== 'running' && !state.pendingProducts && !state.beltItems.length
      && ((!started && !state.liveFeed && state.phase === 'ready') || (state.batchComplete && state.phase === 'feeding'));
  }

  function startCodeCycle() {
    if (!canStartCodeCycle()) return false;
    state.codeCycle = { status: 'running', startedAt: state.elapsed, finishedAt: null, motionDuration: null, steps: [] };
    return enqueueProducts(1);
  }

  function addProducts(count) {
    if (state.codeCycle?.status === 'running') return false;
    return enqueueProducts(count);
  }

  function enqueueProducts(count) {
    if (state.teaching || !Number.isSafeInteger(count) || count <= 0) return false;
    const pending = state.pendingProducts + count;
    if (!Number.isSafeInteger(pending)) return false;
    if (isOverfeedActive()) {
      const requested = overfeed.requested + count;
      if (!Number.isSafeInteger(requested)) return false;
      overfeed.requested = requested;
    }
    automaticFeed = false;
    if (!state.liveFeed) {
      state.liveFeed = true;
      nextPartId = started ? state.workpiece.id + 1 : state.workpiece.id;
      if (!started) {
        if (!state.fault && state.elapsed === 0) chooseInitialBufferBranch();
        if (state.phase === 'bypass') {
          state.rejected -= 1;
          rejectPending = true;
        }
        state.camera = null;
        waitForProducts();
      }
    }
    state.pendingProducts = pending;
    log('feed', 'Đã yêu cầu cấp ' + count + ' sản phẩm.');
    feedProduct();
    if (!state.running && !state.fault && (!started || state.batchComplete)) start();
    return true;
  }

  function startAutoFeed() {
    if (state.liveFeed || state.running || state.fault || !addProducts(1)) return false;
    automaticFeed = true;
    return true;
  }

  function fillBufferForDemo(count) {
    if (state.feedMode !== 'buffered' || state.fault || isOverfeedActive()
        || count < BUFFER_CAPACITY || !addProducts(count)) return false;
    fillBufferFirst = true;
    if (!state.running) start();
    return true;
  }

  function overfeedCounters() {
    return { placed: state.placed, cyan: state.bins.cyan, orange: state.bins.orange,
      ejected: state.rejectEjected, missed: state.missed, released: state.bufferReleased };
  }

  function summarizeOverfeed() {
    const { requested, baseline, peakBuffer, peakPick, lastReleasedGroup, releaseGroups } = overfeed;
    const current = overfeedCounters();
    const counts = Object.fromEntries(Object.keys(baseline).map(key => [key, current[key] - baseline[key]]));
    const remaining = requested - counts.placed - counts.ejected - counts.missed;
    const report = { requested, ...counts, remaining, peakBuffer, peakPick, lastReleasedGroup, releaseGroups };
    if (!overfeed.production) return report;
    const elapsed = state.elapsed - overfeed.startTime;
    return { ...report, mode: 'production', defectsEnabled: overfeed.defects, elapsed,
      goodPerMinute: elapsed > EPS ? 60 * counts.placed / elapsed : 0,
      utilization: elapsed > EPS ? clamp(overfeed.robotActiveTime / elapsed, 0, 1) : 0 };
  }

  function startGroupBatch(count, production, defects) {
    if (!Number.isSafeInteger(count) || count < 2 || state.feedMode !== 'buffered' || !state.visionEnabled
        || state.fault || state.running || state.teaching || state.codeCycle?.status === 'running'
        || (started && !state.batchComplete)) return false;
    overfeed = { requested: 0, baseline: overfeedCounters(), peakBuffer: 0, peakPick: 0,
      lastReleasedGroup: 0, releaseGroups: 0, pickBeltTravel: 0, packedSince: null, motion: null,
      pickFrom: 0, pickSpeed: OVERFEED_PICK_SPEED, firstPartId: state.liveFeed ? nextPartId : state.workpiece.id, result: null,
      production, defects, startTime: state.elapsed, robotActiveTime: 0 };
    state.overfeedPhase = 'filling';
    log('overfeed', production ? 'Bắt đầu lệnh sản xuất tự động ' + count + ' sản phẩm.'
      : 'Bắt đầu phép thử phân loại ' + count + ' sản phẩm đến dồn dập.');
    return addProducts(count);
  }

  function startOverfeedTest(count = 12) {
    return startGroupBatch(count, false, false);
  }

  function startProduction(count = 12, { defects = false } = {}) {
    return typeof defects === 'boolean' && startGroupBatch(count, true, defects);
  }

  function advanceOverfeedTest() {
    if (state.overfeedPhase === 'sorting' && !state.beltItems.some(item => item.bulkReleased)
        && nextOverfeedGroupSize() > 0) {
      state.overfeedPhase = 'filling';
      overfeed.packedSince = null;
    }
    if (state.overfeedPhase !== 'filling') return;
    const target = nextOverfeedGroupSize();
    overfeed.peakBuffer = Math.max(overfeed.peakBuffer, state.bufferOccupancy);
    if (target === 0 || state.bufferOccupancy < target || !state.bufferSensor
        || state.beltItems.some(item => queuedForBuffer(item) && (!inBufferedZone(item) || !item.bufferWaiting))) {
      overfeed.packedSince = null;
      return;
    }
    if (!overfeed.production) {
      overfeed.packedSince ??= state.elapsed;
      if (state.elapsed - overfeed.packedSince < OVERFEED_HOLD_TIME - EPS) return;
    }
    const items = state.beltItems.filter(inBufferedZone).map(item => ({ item, startX: item.x }));
    const lastEdge = Math.max(...items.map(({ item }) => item.x + item.bufferTail));
    const travel = lastEdge - (BUFFER_STOP_X - OVERFEED_RELEASE_CLEARANCE);
    overfeed.motion = { items, travel, duration: travel / state.beltSpeed, elapsed: 0, distance: 0 };
    state.overfeedPhase = 'releasing';
    log('overfeedReady', 'Hạ chốt để ' + items.length + ' sản phẩm cùng đi sang vùng gắp.');
  }

  function nextOverfeedGroupSize() {
    const remaining = overfeed.requested - (state.bufferReleased - overfeed.baseline.released);
    // With seven left, use five and two so the last release is still a group.
    const target = remaining === BUFFER_CAPACITY + 1 ? BUFFER_CAPACITY - 1 : Math.min(remaining, BUFFER_CAPACITY);
    return Math.max(target, state.beltItems.filter(queuedForBuffer).length);
  }

  function advanceOverfeedRelease(dt) {
    if (!overfeed?.motion) return;
    const motion = overfeed.motion;
    motion.elapsed += dt;
    const progress = clamp((motion.elapsed - BUFFER_GATE_TIME) / motion.duration, 0, 1);
    const distance = motion.travel * progress;
    overfeed.pickBeltTravel -= distance - motion.distance;
    motion.distance = distance;
    for (const { item, startX } of motion.items) item.x = startX - distance;
    if (motion.elapsed < motion.duration + 2 * BUFFER_GATE_TIME - EPS) return;

    for (const { item } of motion.items) {
      item.bufferAdmitted = true;
      item.bulkReleased = true;
      item.pickOriginX = item.x + item.camera.x - item.scanX;
      item.pickOriginEncoder = state.pickEncoder;
    }
    const groupSize = motion.items.length;
    state.bufferReleased += groupSize;
    overfeed.lastReleasedGroup = groupSize;
    overfeed.releaseGroups += 1;
    overfeed.peakPick = Math.max(overfeed.peakPick, state.overfeedPickCount);
    overfeed.motion = null;
    overfeed.pickSpeed = OVERFEED_PICK_SPEED;
    overfeed.pickFrom = state.elapsed + (overfeed.production ? 0 : OVERFEED_PICK_DELAY);
    state.overfeedPhase = 'sorting';
    log('overfeedRelease', 'Đã nhả đồng thời ' + groupSize + ' sản phẩm vào vùng gắp.');
  }

  function finishOverfeedTest() {
    if (state.overfeedPhase !== 'sorting') return;
    overfeed.result = Object.freeze(summarizeOverfeed());
    state.overfeedPhase = 'complete';
    const { requested, placed, ejected, missed, remaining } = overfeed.result;
    const label = overfeed.production ? 'Hoàn tất lệnh sản xuất với ' : 'Kết thúc phép thử với ';
    log('overfeedComplete', label + placed + '/' + requested + ' vật vào khay phân loại, '
      + ejected + ' vật vào khay loại, ' + missed + ' vật bỏ lỡ và ' + remaining + ' vật chưa xác nhận.',
    missed === 0 && remaining === 0 ? 'success' : 'warn');
  }

  function isOnBelt(item) {
    return Boolean(item?.visible && item.status !== 'held' && item.status !== 'placed');
  }

  function sensedBufferItem() {
    return state.beltItems.find(item => queuedForBuffer(item)
      && Math.abs(item.x - item.bufferFrontX) <= BUFFER_SENSOR_RANGE);
  }

  function packWorkpiece(item, lane) {
    const cos = Math.cos(item.yaw), sin = Math.sin(item.yaw);
    const longitudinal = partOutline(item.shape).map(([x, y]) => x * cos - y * sin);
    const nose = -Math.min(...longitudinal), tail = Math.max(...longitudinal);
    Object.assign(item, { bufferLane: lane, bufferNose: nose, bufferTail: tail, bufferAdmitted: false,
      bufferFrontX: Math.max(BUFFER_X, BUFFER_STOP_X + nose + BUFFER_PART_GAP / 2),
      y: BUFFER_LANES[lane].y + .18 * (item.y - objectStart[1]) });
  }

  function feedProduct() {
    if (state.pendingProducts === 0 || overfeed?.motion) return;
    const buffered = state.feedMode === 'buffered';
    const lane = buffered ? (nextPartId - 1) % BUFFER_LANES.length : undefined;
    const x = objectStart[0];
    const testFeeding = isOverfeedActive();
    if (testFeeding && state.beltItems.filter(queuedForBuffer).length >= nextOverfeedGroupSize()) return;
    const shape = testFeeding
      ? ((nextPartId - overfeed.firstPartId) % 2 === 0 ? sortingTrays.cyan.shape : sortingTrays.orange.shape)
      : state.visionShape;
    const item = makeWorkpiece(nextPartId, state, buffered ? GUIDED_YAW_LIMIT : undefined, shape);
    if (testFeeding && overfeed.defects && (nextPartId - overfeed.firstPartId + 1) % PRODUCTION_DEFECT_INTERVAL === 0) {
      item.defective = true;
    }
    item.x = x;
    if (buffered) {
      const row = state.beltItems.filter(part => queuedForBuffer(part) && part.bufferLane === lane);
      if (row.length >= BUFFER_LANE_CAPACITY) return;
      packWorkpiece(item, lane);
      const tail = row.at(-1);
      if (tail && x - tail.x < tail.bufferTail + item.bufferNose + BUFFER_PART_GAP) return;
    } else if ((state.beltItems.at(-1) && x - state.beltItems.at(-1).x < FEED_SPACING)
        || (!captured && isOnBelt(state.object) && x - state.object.x < FEED_SPACING)) {
      return;
    }
    nextPartId += 1;
    state.pendingProducts -= 1;
    state.beltItems.push(item);
    traceCodeStep('feed');
  }

  function scanProduct(item) {
    const calibration = state.feedMode === 'buffered' ? bufferedCalibration : cameraCalibration;
    const frame = state.visionEnabled ? renderCameraFrame(item, calibration) : null;
    const reading = frame ? analyzeCameraFrame(frame) : item;
    const accepted = !rejectPending && (!state.visionEnabled || Boolean(reading?.tray));
    rejectPending = false;
    item.camera = { ...(reading ?? item), frame, accepted, encoder: state.encoder };
    item.scanX = item.x;
    item.heldTravel = 0;
    item.status = accepted ? 'tracked' : 'rejected';
    traceCodeStep('vision');
    if (!accepted) {
      state.rejected += 1;
      log('reject', 'Sản phẩm #' + item.id + ' lỗi sẽ đi đến tay đẩy.', 'warn');
    }
    if (state.phase === 'feeding') state.camera = item.camera;
  }

  function missProduct(item) {
    item.status = 'missed';
    state.missed += 1;
    log('missed', 'Sản phẩm #' + item.id + ' vượt cửa sổ gắp hoặc không có quỹ đạo kịp thời.', 'warn');
  }

  function beginRejectPush(item) {
    const cos = Math.cos(item.yaw);
    const sin = Math.sin(item.yaw);
    const contactOffset = -Math.min(...partOutline(item.shape).map(([x, y]) => x * sin + y * cos)) + 0.0006;
    item.x = rejectStation.x;
    rejectMotion = { item, contactOffset, elapsed: 0, y: item.y, z: item.z };
    traceCodeStep('reject');
    log('rejectPush', 'Tay đẩy đang loại sản phẩm #' + item.id + '.');
  }

  function advanceRejectPush(dt) {
    if (!rejectMotion) return;
    rejectMotion.elapsed += dt;
    const { item, contactOffset, elapsed, y, z } = rejectMotion;
    const outward = smoothStep(clamp(elapsed / REJECT_PUSH_TIME, 0, 1));
    const inward = smoothStep(clamp((elapsed - REJECT_PUSH_TIME) / REJECT_RETURN_TIME, 0, 1));
    state.rejectPusher = outward * (1 - inward);
    const headY = rejectStation.startY + (rejectStation.pushY - rejectStation.startY) * outward;
    const pushedY = Math.max(y, headY + contactOffset);
    item.y = pushedY + (rejectStation.binY - pushedY) * inward;
    const slide = clamp((item.y - rejectStation.chuteY) / (rejectStation.binY - rejectStation.chuteY), 0, 1);
    item.z = z + (rejectStation.binZ - z) * slide;
    if (elapsed < REJECT_DURATION - EPS) return;

    Object.assign(item, { y: rejectStation.binY, z: rejectStation.binZ, visible: false });
    state.rejectPusher = 0;
    state.rejectTrayItem = { ...item, visible: true };
    state.rejectEjected += 1;
    const index = state.beltItems.indexOf(item);
    if (index >= 0) state.beltItems.splice(index, 1);
    if (rejectReservation === item) rejectReservation = null;
    rejectMotion = null;
    log('rejectEjected', 'Sản phẩm #' + item.id + ' đã vào khay loại.', 'success');
  }

  function advanceProducts(displacement, pickDisplacement) {
    const buffered = state.feedMode === 'buffered';
    const active = !captured && isOnBelt(state.object) ? state.object : null;
    const rowBackEdge = BUFFER_LANES.map(() => -Infinity);
    let precedingX = active?.x ?? -Infinity;
    const rejectEntry = rejectStation.x + FEED_SPACING;
    let spacingAtPusher = false;
    for (const item of state.beltItems) {
      if (buffered && queuedForBuffer(item)) {
        if (!bufferMotion && !overfeed?.motion) {
          const limit = Math.max(item.bufferFrontX, rowBackEdge[item.bufferLane] + item.bufferNose + BUFFER_PART_GAP);
          item.x = Math.min(item.x, Math.max(item.x + displacement, limit));
          item.bufferWaiting = item.x <= limit + EPS;
          if (item.status === 'incoming' && item.x <= cameraScanX) scanProduct(item);
        }
        rowBackEdge[item.bufferLane] = item.x + item.bufferTail;
        continue;
      }
      if (buffered && item.retryHeld) continue;
      if (item === rejectMotion?.item) {
        if (rejectMotion.elapsed < REJECT_PUSH_TIME) {
          precedingX = item.x;
          spacingAtPusher = true;
        }
        continue;
      }
      const travel = item.bulkReleased ? pickDisplacement : displacement;
      if (buffered && item.status === 'rejected' && item.x + travel <= rejectEntry + EPS) {
        rejectReservation ??= rejectMotion?.item ?? item;
        item.x = Math.min(item.x, Math.max(item.x + travel, rejectReservation === item ? rejectStation.x : rejectEntry));
      } else if (spacingAtPusher && !buffered) {
        const unimpededX = item.x + displacement;
        const limit = precedingX + FEED_SPACING;
        item.x = Math.min(item.x, Math.max(unimpededX, limit));
        // The encoder advances even when a piece waits behind the pusher.
        if (item.status === 'tracked') item.heldTravel = (item.heldTravel ?? 0) + item.x - unimpededX;
      } else item.x += travel;
      if (item.status === 'incoming' && item.x <= cameraScanX) scanProduct(item);
      if (item.status === 'rejected' && item.x <= rejectStation.x + EPS) {
        item.x = rejectStation.x;
        if (!rejectMotion) beginRejectPush(item);
        spacingAtPusher = true;
      }
      if (item.status === 'tracked' && item.x < PICK_EXIT_X) missProduct(item);
      precedingX = item.x;
    }
    for (let i = state.beltItems.length - 1; i >= 0; i -= 1) {
      if (state.beltItems[i].x < beltOutlet) state.beltItems.splice(i, 1);
    }
    if (!bufferMotion) feedProduct();
  }

  function waitForProducts() {
    plan = null;
    captured = false;
    released = false;
    graspOffset = null;
    integral = [...ZERO];
    Object.assign(state, {
      phase: 'feeding', phaseIndex: -1, time: 0, duration: 0, phaseTimes: [0],
      object: { status: 'idle', visible: false }, target: null, queueLength: 0, vacuumOn: false,
      touchTime: null, captureTime: null, releaseTime: null, comparisonMove: null, elbow: null,
      compactCycle: false,
      dq: [...ZERO], ddq: [...ZERO], effort: generalizedEffort(state.q, ZERO, ZERO),
    });
    updateTelemetry(resting(state.q));
  }

  function prepareFeedPick(item, x, conveyorSpeed = item.bulkReleased ? OVERFEED_PICK_SPEED : state.beltSpeed) {
    const heldTravel = item.heldTravel ?? 0;
    const bulk = Boolean(item.bulkReleased);
    const encoder = bulk ? state.pickEncoder : state.encoder;
    const originX = bulk ? item.pickOriginX : item.camera.x;
    const originEncoder = bulk ? item.pickOriginEncoder : item.camera.encoder;
    const measuredX = x === undefined ? originX + beltDirection * (encoder - originEncoder) * ENCODER_PITCH + heldTravel
      : x + item.camera.x - item.scanX;
    traceCodeStep('encoder');
    const camera = bulk || x !== undefined || heldTravel > EPS
      ? { ...item.camera, trackingX: measuredX, encoder, pickEncoder: bulk }
      : item.camera;
    const pickPose = [measuredX, camera.y, camera.z, camera.yaw];
    const placePose = state.visionEnabled ? sortingTrays[camera.color].pose : place;
    const settings = { ...state, pickPose, placePose };
    const baseSpeed = state.pendingArmSpeed ?? state.baseArmSpeed;
    let next = planProduct(baseSpeed, settings, conveyorSpeed);
    if (state.pendingArmSpeed !== null) {
      if (next.plan) state.baseArmSpeed = baseSpeed;
      else next = planProduct(state.baseArmSpeed, settings, conveyorSpeed);
      if (next.plan) state.pendingArmSpeed = null;
    }
    if (next.plan) traceCodeStep('plan');
    return { next, camera, pickPose, placePose };
  }

  function beginFeedPick(item, { next, camera, pickPose, placePose }) {
    const remaining = pendingTime;
    state.beltItems.splice(state.beltItems.indexOf(item), 1);
    if (hasPickCycle) state.cycleCount += 1;
    hasPickCycle = true;
    state.cycle = state.cycleCount + 1;
    Object.assign(state, { workpiece: item, pickPose, placePose, detection: camera, cameraFrame: camera.frame });
    loadPlan(next, true);
    if (state.codeCycle?.status === 'running') state.codeCycle.motionDuration = plan.duration;
    Object.assign(state, { camera, queueLength: 1 });
    state.object.status = 'tracked';
    setActiveSpeed(next.armSpeed);
    pendingTime = remaining;
  }

  function scheduleBufferedProduct() {
    if (bufferMotion || fillBufferFirst) return;
    const held = state.beltItems.find(item => item.retryHeld);
    const item = held ?? sensedBufferItem();
    if (!item || (!held && !item.bufferWaiting)) return;
    // Wait until the downstream section has cleared before feeding another piece.
    if (!held && state.beltItems.some(part => part.bufferAdmitted && part.x > BUFFER_RELEASE_X - FEED_SPACING)) return;
    const pick = item.status === 'tracked' ? prepareFeedPick(item, held ? item.x : BUFFER_RELEASE_X) : null;
    if (pick && !pick.next.plan) {
      state.planning = pick.next.planning;
      trip('buffer');
    } else if (held) {
      item.retryHeld = false;
      beginFeedPick(item, pick);
    } else {
      bufferMotion = { item, pick, startX: item.x, elapsed: 0 };
      state.bufferPusherY = item.y;
    }
  }

  function scheduleOverfeedProduct() {
    if (state.overfeedPhase !== 'sorting' || state.elapsed < overfeed.pickFrom - EPS) return;
    // The piece closest to the outlet has the earliest departure deadline.
    const ready = state.beltItems.filter(waitingForOverfeedPick).sort((a, b) => a.x - b.x || a.id - b.id);
    const item = ready[0];
    if (!item) return;
    const retryX = item.retryHeld ? item.x : undefined;
    let pick;
    if (overfeed.production) {
      // Respect the last safe interception time for each waiting part, not just the next pick.
      const speed = ready.reduce((limit, part, index) => Math.min(limit,
        (part.x - PICK_EXIT_X - PRODUCTION_PICK_MARGIN) / (index * FAST_CYCLE_TIME + FAST_MAX_TOUCH + FAST_TRACK_TIME)),
      state.beltSpeed);
      const speeds = [...new Set([Math.max(OVERFEED_PICK_SPEED, speed),
        Math.max(OVERFEED_PICK_SPEED, speed * .65), OVERFEED_PICK_SPEED])];
      for (const candidateSpeed of speeds) {
        pick = prepareFeedPick(item, retryX, candidateSpeed);
        if (pick.next.plan) {
          overfeed.pickSpeed = candidateSpeed;
          break;
        }
      }
    } else pick = prepareFeedPick(item, retryX);
    if (!pick.next.plan) {
      state.planning = pick.next.planning;
      trip('buffer');
      return;
    }
    item.retryHeld = false;
    beginFeedPick(item, pick);
  }

  function advanceBufferFeed(dt) {
    if (!bufferMotion) return;
    bufferMotion.elapsed += dt;
    const { item, pick, startX, elapsed } = bufferMotion;
    const stroke = smoothStep(clamp((elapsed - BUFFER_GATE_TIME) / BUFFER_PUSH_TIME, 0, 1));
    const retract = smoothStep(clamp((elapsed - BUFFER_GATE_TIME - BUFFER_PUSH_TIME) / BUFFER_GATE_TIME, 0, 1));
    item.x = startX + (BUFFER_RELEASE_X - startX) * stroke;
    state.bufferPusher = (startX - BUFFER_RELEASE_X) * stroke * (1 - retract);
    if (elapsed < 2 * BUFFER_GATE_TIME + BUFFER_PUSH_TIME - EPS) return;
    item.bufferAdmitted = true;
    bufferMotion = null;
    state.bufferPusher = 0;
    state.bufferReleased += 1;
    traceCodeStep('gate');
    log('bufferFeed', 'Cảm biến xác nhận và chốt đã cấp một sản phẩm #' + item.id + '.');
    if (pick) {
      pick.camera.encoder = state.encoder;
      beginFeedPick(item, pick);
    }
  }

  function scheduleProduct() {
    if (state.feedMode === 'buffered') {
      if (isOverfeedActive()) scheduleOverfeedProduct();
      else scheduleBufferedProduct();
      return;
    }
    for (const item of state.beltItems) {
      if (item.status !== 'tracked') continue;
      if (conveyorArrival(item.x, PICK_ENTRY_X, state.beltSpeed) > FAST_MAX_TOUCH) return;
      if (item.nextPlanX !== undefined && item.x > item.nextPlanX) continue;
      const pick = prepareFeedPick(item);
      if (pick.next.plan) {
        beginFeedPick(item, pick);
        return;
      }
      state.planning = pick.next.planning;
      // Free feeding keeps moving even when the current pose cannot meet the cycle target.
      item.nextPlanX = item.x - PICK_RETRY_DISTANCE;
    }
  }

  function moveHeldObject() {
    if (!state.visionEnabled || !graspOffset) {
      Object.assign(state.object, poseObject(state.tcp, 'held'));
      return;
    }
    const [x, y, z, yaw] = state.tcp;
    Object.assign(state.object, { x: x + Math.cos(yaw) * graspOffset.x - Math.sin(yaw) * graspOffset.y,
      y: y + Math.sin(yaw) * graspOffset.x + Math.cos(yaw) * graspOffset.y,
      z: z + graspOffset.z, yaw: wrap(yaw + graspOffset.yaw), status: 'held' });
  }

  function log(kind, message, level = 'info') {
    const entry = { time: state.elapsed, cycle: state.cycle, kind, message, level };
    state.events.push(entry);
    if (state.events.length > 160) state.events.shift();
    return entry;
  }

  function updateTelemetry(ref) {
    state.tcp = forwardKinematics(state.q);
    state.referenceQ = ref.q;
    state.referenceDq = ref.dq;
    state.referenceDdq = ref.ddq;
    state.referenceTcp = forwardKinematics(ref.q);
    const sin = Math.sin(state.q[1]);
    state.singularity = { determinant: L1 * L2 * sin, margin: Math.abs(sin), near: Math.abs(sin) < SAFE_ELBOW };
    state.trackingError = Math.hypot(...state.tcp.slice(0, 3).map((value, i) => value - state.referenceTcp[i]));
    state.velocityError = ref.phase === 2 ? beltVelocityError(state.q, state.dq, plan?.speed ?? state.beltSpeed) : null;
  }

  function loadPlan(result, preserveMotion = false, preserveReport = false, alreadyRejected = false) {
    plan = result.plan;
    if (!preserveReport || state.planning?.selected !== result.planning.selected) state.planning = result.planning;
    state.comparisonMove = plan?.comparisonMove ?? null;
    const idle = state.q ?? inverseKinematics(home, ZERO, 1);
    const ref = plan ? samplePlan(plan, 0) : resting(idle);
    pendingTime = 0;
    captured = false;
    released = false;
    graspOffset = null;
    const motion = preserveMotion ? { q: state.q, dq: state.dq } : { q: ref.q, dq: [...ZERO] };
    if (!preserveMotion) integral = [...ZERO];
    Object.assign(state, motion, {
      time: 0, phase: 'ready', phaseIndex: -1, jogging: false, ddq: [...ZERO], effort: [...ZERO],
      target: [...state.pickPose], object: { ...state.workpiece, status: state.visionEnabled ? 'tracked' : 'incoming', visible: true },
      camera: state.visionEnabled && state.detection
        ? { ...state.detection, frame: state.cameraFrame, time: 0, encoder: state.encoder, accepted: Boolean(state.detection.tray) } : null,
      queueLength: state.cameraFrame && state.detection?.tray ? 1 : 0, vacuumOn: false, placementError: null,
      touchTime: plan?.touchTime ?? null, captureTime: plan?.captureTime ?? null, releaseTime: plan?.releaseTime ?? null,
      duration: plan?.duration ?? 0, phaseTimes: plan?.phaseTimes ?? (plan ? [...plan.edges.slice(0, 8), plan.duration] : [0]),
      compactCycle: Boolean(plan?.compact),
      elbow: plan?.elbow ?? null,
      encoderPositionError: null, captureError: null,
    });
    updateTelemetry(ref);
    if (result.bypass) {
      bypassObject(alreadyRejected);
    } else if (state.camera?.accepted) log('vision', 'Ảnh đã nhận dạng ' + (state.detection.shape === 'l' ? 'vật chữ L' : 'vật chữ nhật')
      + ' · ' + (state.detection.color === 'cyan' ? 'xanh' : 'cam') + ' · góc '
      + (state.detection.yaw * 180 / Math.PI).toFixed(1) + '°. Đích: ' + sortingTrays[state.detection.color].name + '.', 'success');
  }

  function reset() {
    const armSpeed = state.pendingArmSpeed ?? state.baseArmSpeed;
    Object.assign(state, prepareWorkpiece(1));
    const next = planWorkpiece(state.beltSpeed, armSpeed, null, state);
    beltTravel = 0;
    vacuumPending = false;
    rejectPending = false;
    rejectMotion = null;
    rejectReservation = null;
    bufferMotion = null;
    fillBufferFirst = false;
    overfeed = null;
    automaticFeed = false;
    started = false;
    hasPickCycle = false;
    teachingMove = null;
    Object.assign(state, { running: false, elapsed: 0, cycle: 1, cycleCount: 0, picked: 0, placed: 0, rejected: 0,
      encoder: 0, beltTravel: 0, armSpeed, baseArmSpeed: armSpeed, pendingArmSpeed: null, fault: null, events: [],
      codeCycle: null,
      teaching: false, teachingMoving: false,
      rejectPusher: 0, rejectEjected: 0, rejectTrayItem: null,
      bufferPusher: 0, bufferPusherY: objectStart[1], bufferReleased: 0,
      overfeedPhase: null,
      liveFeed: false, pendingProducts: 0, batchComplete: false, beltItems: [], missed: 0,
      lastCycleDuration: null,
      bins: { cyan: 0, orange: 0 }, placedItems: [] });
    loadPlan(next);
    log('ready', next.plan || next.bypass ? 'Mô hình SCARA sẵn sàng vận hành.'
      : 'Hai nhánh đã kiểm tra đều thiếu quỹ đạo phù hợp.', next.plan || next.bypass ? 'info' : 'warn');
    return true;
  }

  function nextCycle() {
    const remaining = pendingTime;
    const specimen = prepareWorkpiece(state.cycle + 1);
    const settings = { ...state, ...specimen };
    const requestedArmSpeed = state.pendingArmSpeed;
    let next = planWorkpiece(state.beltSpeed, requestedArmSpeed ?? state.baseArmSpeed, state.q, settings, rejectPending);
    rejectPending = false;
    if (requestedArmSpeed !== null && !next.bypass) {
      if (next.plan) {
        state.baseArmSpeed = requestedArmSpeed;
        setActiveSpeed(requestedArmSpeed);
        log('recipe', 'Đã áp dụng tốc độ cánh tay cho chu kỳ mới.');
      } else {
        log('recipe', 'Tốc độ cánh tay đã chọn chưa có quỹ đạo phù hợp từ tư thế hiện tại.', 'warn');
        next = planIntercept(state.beltSpeed, state.baseArmSpeed, state.q, settings);
      }
      state.pendingArmSpeed = null;
    }
    Object.assign(state, specimen);
    state.cycle += 1;
    state.cycleCount += 1;
    if (!next.plan && !next.bypass) {
      state.running = false;
      loadPlan(next, true);
      log('guard', 'Không có quỹ đạo chu kỳ tiếp theo từ tư thế hiện tại.', 'warn');
      return false;
    }
    loadPlan(next, true, requestedArmSpeed === null && !state.visionEnabled);
    pendingTime = remaining;
    log('cycle', 'Cấp một phôi mới vào băng tải.');
    return true;
  }

  function start() {
    if (state.running || state.fault || state.teaching) return false;
    if (fillBufferFirst && state.bufferCongested) fillBufferFirst = false;
    if (state.jogging && state.phase !== 'bypass' && state.phase !== 'feeding'
        && !(state.duration > 0 && state.time >= state.duration - EPS)) {
      const next = planIntercept(state.beltSpeed, state.armSpeed, state.q, state);
      if (!next.plan) {
        state.planning = next.planning;
        state.comparisonMove = null;
        log('guard', 'Chưa có quỹ đạo đón vật hợp lệ từ tư thế JOG hiện tại.', 'warn');
        return false;
      }
      loadPlan(next);
    }
    if (!state.liveFeed) {
      if ((!plan && state.phase !== 'bypass') || (state.time >= state.duration - EPS && !nextCycle())) return false;
      hasPickCycle = true;
    } else if (state.batchComplete && state.beltItems.length === 0 && state.pendingProducts === 0) {
      return false;
    }
    started = true;
    state.batchComplete = false;
    state.jogging = false;
    state.running = true;
    if (state.phase === 'ready') {
      state.phase = PHASES[0];
      state.phaseIndex = 0;
    }
    log('start', state.time > EPS ? 'Tiếp tục chu kỳ.' : 'Bắt đầu chu kỳ tự động.');
    return true;
  }

  function pause() {
    if (!state.running) return false;
    state.running = false;
    pendingTime = 0;
    log('pause', 'Đã tạm dừng chu kỳ.');
    return true;
  }

  function trip(kind) {
    const message = kind === 'buffer' && state.overfeedPhase === 'sorting'
      ? 'Đã dừng băng gắp để giữ cả cụm vì chưa có quỹ đạo an toàn cho vật đầu.'
      : faultMessages[kind];
    state.fault = { kind, message, time: state.elapsed };
    state.running = false;
    pendingTime = 0;
    if (state.teaching) endTeaching();
    traceCodeStep('safety');
    finishCodeCycle('failed', message);
    log(kind, message, 'error');
  }

  function rejectObject(message) {
    if (state.object.status !== 'rejected') {
      state.object.status = 'rejected';
      state.rejected += 1;
    }
    state.queueLength = 0;
    traceCodeStep('reject');
    log('reject', message, 'warn');
  }

  function bypassObject(alreadyRejected = false) {
    if (!state.visionEnabled && !state.camera) {
      const { x, y, z, yaw } = state.object;
      state.camera = { x, y, z, yaw, time: state.time, encoder: state.encoder };
    }
    if (state.camera) state.camera.accepted = false;
    if (alreadyRejected) state.object.status = 'rejected';
    else rejectObject('Phát hiện sản phẩm lỗi. Robot bỏ qua và băng tải đưa vật tới tay đẩy.');

    // Cancel the pick and hold the robot at its current simulated pose.
    plan = null;
    integral = [...ZERO];
    const duration = conveyorArrival(state.workpiece.x, rejectStation.x, state.beltSpeed) + REJECT_DURATION;
    Object.assign(state, {
      phase: 'bypass', phaseIndex: -1, duration, phaseTimes: [0, duration],
      target: null, queueLength: 0, touchTime: null, captureTime: null, releaseTime: null,
      planning: NO_PICK_PLANNING, comparisonMove: null, elbow: null, encoderPositionError: null,
      dq: [...ZERO], ddq: [...ZERO], effort: generalizedEffort(state.q, ZERO, ZERO),
    });
    updateTelemetry(resting(state.q));
  }

  function updateObject() {
    const object = state.object;
    if (state.vacuumOn) {
      moveHeldObject();
      state.target = [...state.placePose];
      return;
    }
    if ((captured && released) || object.status === 'placed') return;
    const { x: startX, y: startY, z: startZ, yaw: startYaw } = state.workpiece;
    const source = [startX, startY, startZ, startYaw];
    const [x, y, z, yaw] = conveyorPose(plan?.speed ?? state.beltSpeed, state.time, source);
    if (state.phase === 'bypass') {
      if (!object.visible || rejectMotion?.item === object) return;
      object.x = x;
      if (x <= rejectStation.x + EPS && !rejectMotion) beginRejectPush(object);
      return;
    }
    Object.assign(object, { x, y, z, yaw, visible: x >= beltOutlet - EPS });
    state.target = [x, y, z, yaw];
    if (!state.visionEnabled && !state.camera && x <= cameraScanX + EPS) {
      state.camera = { x, y, z, yaw, time: state.time, encoder: state.encoder, accepted: true };
      state.queueLength = 1;
      object.status = 'tracked';
      log('camera', 'Camera chốt tọa độ phôi OK và đưa vào hàng đợi.', 'success');
    }
    if (state.camera?.accepted && object.status === 'tracked') {
      const encoder = state.camera.pickEncoder ? state.pickEncoder : state.encoder;
      const encoderDelta = encoder - state.camera.encoder;
      state.target = [(state.camera.trackingX ?? state.camera.x) + beltDirection * encoderDelta * ENCODER_PITCH,
        state.camera.y, state.camera.z, state.camera.yaw];
      state.encoderPositionError = state.target[0] - x;
    }
  }

  function updateEvents(sample) {
    if (state.phaseIndex !== sample.phase) {
      state.phase = PHASES[sample.phase];
      state.phaseIndex = sample.phase;
      if (state.phase === 'approach') traceCodeStep('approach');
      if (state.phase === 'tracking' && state.queueLength) {
        traceCodeStep('tracking');
        log('tracking', 'Đầu gắp đồng tốc với băng tải.');
      }
    }
    if (!captured && state.time >= plan.captureTime - EPS) {
      captured = true;
      if (state.queueLength) {
        state.queueLength = 0;
        state.captureError = Math.hypot(state.tcp[0] - state.object.x, state.tcp[1] - state.object.y, state.tcp[2] - state.object.z);
        const aligned = state.captureError < 0.004 && beltVelocityError(state.q, state.dq, plan.speed) < 0.035
          && (!state.visionEnabled || orientationError(state.tcp[3], state.object.yaw, state.object.shape) < 3 * RAD);
        traceCodeStep('pick');
        if (vacuumPending || !aligned) {
          vacuumPending = false;
          if (state.liveFeed && state.feedMode === 'buffered') {
            state.beltItems.push({ ...state.workpiece, ...state.object, status: 'tracked', retryHeld: true });
            state.beltItems.sort((a, b) => a.x - b.x);
            waitForProducts();
            log('retryPick', 'Đã giữ vật trên băng để gắp lại sau khi khôi phục.', 'warn');
          } else rejectObject(aligned ? 'Không xác nhận được áp suất hút tại điểm bắt.' : 'TCP chưa khớp với phôi ở thời điểm bắt.');
          trip('vacuum');
          return;
        }
        state.vacuumOn = true;
        state.picked += 1;
        const dx = state.object.x - state.tcp[0], dy = state.object.y - state.tcp[1], angle = state.tcp[3];
        graspOffset = { x: Math.cos(angle) * dx + Math.sin(angle) * dy,
          y: -Math.sin(angle) * dx + Math.cos(angle) * dy, z: state.object.z - state.tcp[2],
          yaw: wrap(state.object.yaw - angle) };
        moveHeldObject();
        state.target = [...state.placePose];
        log('capture', 'Đã xác nhận phôi trên giác hút.', 'success');
      }
    }
    if (state.phase === 'transfer' && state.vacuumOn) traceCodeStep('transfer');
    if (!released && state.time >= plan.releaseTime - EPS) {
      released = true;
      if (state.vacuumOn) {
        moveHeldObject();
        state.vacuumOn = false;
        if (state.visionEnabled) {
          const position = Math.hypot(state.object.x - state.placePose[0], state.object.y - state.placePose[1], state.object.z - state.placePose[2]);
          const yaw = orientationError(state.object.yaw, state.placePose[3], state.object.shape);
          state.placementError = { position, yaw };
          if (position > .004 || yaw > 3 * RAD) {
            rejectObject('Vật chưa nằm đúng vị trí hoặc hướng trong khay.');
            return;
          }
          state.bins[state.camera.color] += 1;
          state.placedItems.push({ ...state.object, status: 'placed', tray: state.camera.tray });
          if (state.placedItems.length > 8) state.placedItems.shift();
        }
        state.placed += 1;
        traceCodeStep('place');
        if (state.visionEnabled) state.object.status = 'placed';
        else Object.assign(state.object, poseObject(state.tcp, 'placed'));
        log('release', state.visionEnabled ? 'Đã đặt vật đúng hướng vào ' + sortingTrays[state.camera.color].name
          + ' · sai số góc ' + (state.placementError.yaw * 180 / Math.PI).toFixed(2) + '°.' : 'Đã thả phôi vào khay nhận.', 'success');
      }
    }
    if (state.phase === 'retreat') traceCodeStep('retreat');
  }

  function tick(dt) {
    if (!state.running || !Number.isFinite(dt) || dt <= 0) return state;
    pendingTime += Math.min(dt, 0.25);
    while (state.running && pendingTime >= MAX_STEP - EPS) {
      if (state.liveFeed) {
        if (automaticFeed && state.beltItems.length < 2 && state.pendingProducts === 0) {
          state.pendingProducts = 1;
          feedProduct();
        }
        if (state.phase !== 'feeding' && state.time >= state.duration - EPS) {
          if (plan) state.lastCycleDuration = plan.duration;
          waitForProducts();
        }
        if (state.phase === 'feeding') {
          if (!state.beltItems.length && state.pendingProducts === 0) {
            state.batchComplete = true;
            state.running = false;
            state.armSpeed = state.baseArmSpeed;
            pendingTime = 0;
            log('batchComplete', 'Băng tải đã hết sản phẩm.', 'success');
            finishOverfeedTest();
            if (state.codeCycle?.status === 'running') {
              if (state.codeCycle.steps.some((step) => step.stage === 'place')) finishCodeCycle('complete');
              else finishCodeCycle('failed', 'Vật không được đặt vào khay trong chu kỳ đã chọn.');
            }
            break;
          }
          advanceOverfeedTest();
          scheduleProduct();
          if (!state.running) break;
        } else if (isOverfeedActive() && overfeed.production && captured) advanceOverfeedTest();
      } else if (state.time >= state.duration - EPS && !nextCycle()) break;
      const nextEdge = plan?.edges.find((time) => time > state.time + EPS)
        ?? (state.phase === 'feeding' ? Infinity : state.duration);
      const scanTime = !state.visionEnabled && !state.camera && state.phase !== 'feeding'
        ? conveyorArrival(state.workpiece.x, cameraScanX, state.beltSpeed) : Infinity;
      const untilScan = scanTime > state.time + EPS ? scanTime - state.time : Infinity;
      const h = Math.min(state.compactCycle ? FAST_STEP : MAX_STEP, nextEdge - state.time, untilScan);
      if (plan) {
        const ref = samplePlan(plan, state.time);
        const previous = state.q;
        if (state.time <= EPS) traceCodeStep('control');
        integrate(state, ref, h, integral);
        if (state.obstacles.length && obstacleClearance(state.q, state.obstacles, geometry, state.vacuumOn).distance <= 0) {
          state.q = previous;
          state.dq = [...ZERO];
          state.ddq = [...ZERO];
          state.effort = [...ZERO];
          updateTelemetry(ref);
          trip('collision');
          break;
        }
      }
      if (state.phase !== 'feeding') state.time += h;
      if (plan && isOverfeedActive() && overfeed.production) overfeed.robotActiveTime += h;
      state.elapsed += h;
      const displacement = beltDirection * state.beltSpeed * h;
      const pickDisplacement = beltDirection * state.pickBeltSpeed * h;
      beltTravel += displacement;
      if (state.overfeedPhase === 'sorting') overfeed.pickBeltTravel += pickDisplacement;
      state.beltTravel = beltTravel;
      state.encoder = Math.round(Math.abs(beltTravel) / ENCODER_PITCH);
      pendingTime -= h;
      const nextRef = plan ? samplePlan(plan, state.time) : null;
      if (nextRef) updateTelemetry(nextRef);
      if (state.phase !== 'feeding') updateObject();
      if (nextRef) updateEvents(nextRef);
      if (state.liveFeed) advanceProducts(displacement, pickDisplacement);
      advanceBufferFeed(h);
      advanceOverfeedRelease(h);
      advanceRejectPush(h);
    }
    return state;
  }

  function queueArmSpeed(armSpeed) {
    if (Math.abs(armSpeed - state.baseArmSpeed) <= EPS) {
      if (state.pendingArmSpeed !== null) log('recipe', 'Đã hủy thay đổi tốc độ cánh tay.');
      state.pendingArmSpeed = null;
      return true;
    }
    if (state.pendingArmSpeed !== null && Math.abs(armSpeed - state.pendingArmSpeed) <= EPS) return true;
    if (!state.liveFeed) {
      const end = state.phase === 'bypass' ? state.q : inverseKinematics(home, state.q, state.elbow);
      if (!end) return false;
      const specimen = prepareWorkpiece(state.cycle + 1);
      const preview = planWorkpiece(state.beltSpeed, armSpeed, end, { ...state, ...specimen });
      if (!preview.plan && !preview.bypass) return false;
    }
    state.pendingArmSpeed = armSpeed;
    log('recipe', 'Tốc độ cánh tay đã chọn sẽ áp dụng từ chu kỳ kế tiếp.');
    return true;
  }

  function configure(options = {}) {
    if (state.teaching || state.codeCycle?.status === 'running' || !options || typeof options !== 'object') return false;
    if (state.fault?.kind === 'buffer' && Object.keys(options).every((key) => ['obstaclePreset', 'objective', 'profile'].includes(key))) {
      const { obstaclePreset = state.obstaclePreset, objective = state.objective, profile = state.profile } = options;
      if (!Object.hasOwn(obstaclePresets, obstaclePreset) || !['travel', 'energy'].includes(objective)
          || !['quintic', 's-curve'].includes(profile)) return false;
      const obstacles = obstaclePresets[obstaclePreset];
      if (obstacleClearance(state.q, obstacles, geometry).distance < CLEARANCE_LIMIT) return false;
      Object.assign(state, { obstaclePreset, obstacles, objective, profile });
      return true;
    }
    const armSpeed = Number(options.armSpeed ?? state.baseArmSpeed);
    if (!Number.isFinite(armSpeed) || armSpeed < MIN_ARM_SPEED - EPS || armSpeed > MAX_ARM_SPEED + EPS) return false;
    const changesArmSpeed = Object.hasOwn(options, 'armSpeed');
    if (state.liveFeed || state.running || (state.time > EPS && changesArmSpeed)) {
      if (!changesArmSpeed || Object.keys(options).length !== 1 || state.fault) return false;
      return queueArmSpeed(armSpeed);
    }
    const speed = Number(options.speed ?? state.beltSpeed);
    const mode = String(options.mode ?? state.mode).toLowerCase();
    const payload = Number(options.payload ?? state.payload);
    const obstaclePreset = String(options.obstaclePreset ?? state.obstaclePreset);
    const objective = String(options.objective ?? state.objective);
    const profile = String(options.profile ?? state.profile);
    const visionEnabled = options.visionEnabled ?? state.visionEnabled;
    const visionSeed = options.visionSeed ?? state.visionSeed;
    const visionShape = options.visionShape ?? state.visionShape;
    const feedMode = options.feedMode ?? state.feedMode;
    if (!Number.isFinite(speed) || speed < 0.05 - EPS || speed > 0.14 + EPS
        || !['pid', 'ctc'].includes(mode) || !Number.isFinite(payload) || payload < 0 || payload > 1.5
        || !Object.hasOwn(obstaclePresets, obstaclePreset) || !['travel', 'energy'].includes(objective)
        || !['quintic', 's-curve'].includes(profile) || typeof visionEnabled !== 'boolean'
        || !Number.isInteger(visionSeed) || visionSeed < 0 || visionSeed > 0xffffffff
        || !['mixed', 'rectangle', 'l'].includes(visionShape) || !['free', 'buffered'].includes(feedMode)
        || (options.guardEnabled !== undefined && typeof options.guardEnabled !== 'boolean')) return false;
    const differsArmSpeed = Math.abs(armSpeed - state.baseArmSpeed) > EPS;
    const differsPlanner = obstaclePreset !== state.obstaclePreset || objective !== state.objective
      || profile !== state.profile || visionEnabled !== state.visionEnabled || visionSeed !== state.visionSeed
      || visionShape !== state.visionShape || feedMode !== state.feedMode;
    if (Math.abs(speed - state.beltSpeed) > EPS || differsArmSpeed || differsPlanner || payload !== state.payload) {
      if (state.vacuumOn || state.fault || state.time > EPS) return false;
      const obstacles = obstaclePresets[obstaclePreset];
      const wasJogging = state.jogging;
      const keepPose = wasJogging || state.elapsed > EPS;
      if (keepPose && obstacleClearance(state.q, obstacles, geometry).distance < CLEARANCE_LIMIT) {
        log('guard', 'Tư thế hiện tại không đủ khoảng hở để đặt trụ này.', 'warn');
        return false;
      }
      const specimen = prepareWorkpiece(state.cycle, { visionEnabled, visionSeed, visionShape, feedMode });
      const alreadyRejected = state.phase === 'bypass';
      const next = planWorkpiece(speed, armSpeed, keepPose ? state.q : null,
        { ...specimen, visionEnabled, obstacles, objective, profile, payload }, alreadyRejected);
      Object.assign(state, specimen, { visionEnabled, visionSeed, visionShape });
      state.beltSpeed = speed;
      state.armSpeed = armSpeed;
      state.baseArmSpeed = armSpeed;
      state.obstaclePreset = obstaclePreset;
      state.obstacles = obstacles;
      state.objective = objective;
      state.profile = profile;
      loadPlan(next, keepPose, false, alreadyRejected);
      state.jogging = wasJogging;
      if (!next.bypass) log('recipe', next.plan ? 'Đã lập lại quỹ đạo theo thiết lập đã chọn.'
        : 'Chưa có nhánh khả thi cho thiết lập đã chọn.', next.plan ? 'info' : 'warn');
    }
    if (mode !== state.mode) integral = [...ZERO];
    state.mode = mode;
    state.feedMode = feedMode;
    state.payload = payload;
    if (options.guardEnabled !== undefined) state.guardEnabled = options.guardEnabled;
    return true;
  }

  function inject(request) {
    const names = { 'e-stop': 'estop', emergency: 'estop', camera: 'reject', ng: 'reject' };
    const kind = names[request] ?? request;
    if (state.teaching && kind !== 'estop') return false;
    if (kind === 'reject') {
      if (!captured && ['incoming', 'tracked'].includes(state.object.status)) {
        if (state.liveFeed) {
          rejectObject('Vật đang nhắm tới bị đánh dấu lỗi và sẽ đi đến tay đẩy.');
          state.beltItems.push(state.object);
          state.beltItems.sort((a, b) => a.x - b.x);
          if (state.camera) state.camera.accepted = false;
          waitForProducts();
        } else bypassObject();
      } else {
        rejectPending = true;
        log('rejectPending', 'Camera sẽ đánh dấu sản phẩm lỗi ở lượt kiểm tra tiếp theo.', 'warn');
      }
      return true;
    }
    if (!Object.hasOwn(faultMessages, kind) || state.fault) return false;
    if (kind === 'vacuum') {
      if (!state.vacuumOn) {
        vacuumPending = true;
        log('vacuumPending', 'Đã mô phỏng mất áp ở lần bật giác hút tiếp theo.', 'warn');
        return true;
      }
      state.vacuumOn = false;
      released = true;
      state.object.z = 0.03;
      rejectObject('Phôi rơi ngoài khay nhận do mất áp.');
    }
    trip(kind);
    return true;
  }

  function clearFault() {
    if (!state.fault && !vacuumPending) return false;
    state.fault = null;
    vacuumPending = false;
    log('resetFault', 'Đã xóa lỗi. Có thể chạy tiếp.', 'success');
    return true;
  }

  function canMoveManually() {
    return !state.teaching && !state.running && !state.fault && !state.vacuumOn
      && state.codeCycle?.status !== 'running' && (!state.liveFeed || state.phase === 'feeding');
  }

  function withinJogGuard(q) {
    const [x, y, z] = forwardKinematics(q);
    const lowBelt = x >= beltOutlet && x <= beltInlet && y >= 0.105 && y <= 0.195 && z < 0.113;
    const lowTray = x >= 0.11 && x <= (state.visionEnabled ? 0.39 : 0.27) && y >= -0.25 && y <= -0.13 && z < 0.11;
    return Math.abs(Math.sin(q[1])) >= SAFE_ELBOW && !lowBelt && !lowTray;
  }

  function applyManualPose(q) {
    state.q = q.map((value, i) => clamp(value, lower[i], upper[i]));
    state.dq = [...ZERO];
    state.ddq = [...ZERO];
    state.effort = [...ZERO];
    state.jogging = true;
    updateTelemetry(resting(state.q));
    if (state.planning.selected === null && !state.liveFeed && state.phase !== 'bypass') {
      const preview = planIntercept(state.beltSpeed, state.armSpeed, state.q, state);
      state.planning = preview.planning;
      state.comparisonMove = preview.plan?.comparisonMove ?? null;
    }
    return true;
  }

  function jog(axis, delta) {
    if (!canMoveManually() || !Number.isInteger(axis) || axis < 0 || axis > 3 || !Number.isFinite(delta) || !delta) return false;
    const q = state.q.map((value, i) => i === axis ? value + delta : value);
    if (!inside(q)) {
      log('guard', 'Lệnh JOG vượt giới hạn cơ khí của khớp.', 'warn');
      return false;
    }
    if (state.obstacles.length) {
      const steps = Math.max(12, Math.ceil(Math.abs(delta) / (axis === 2 ? 0.002 : 0.01)));
      for (let i = 1; i <= steps; i += 1) {
        const step = state.q.map((value, j) => j === axis ? value + delta * i / steps : value);
        if (obstacleClearance(step, state.obstacles, geometry).distance < CLEARANCE_LIMIT) {
          log('guard', 'Lệnh JOG bị chặn vì thiếu khoảng hở với trụ.', 'warn');
          return false;
        }
      }
    }
    if (state.guardEnabled) {
      if (axis === 1 && Math.sign(q[1]) !== Math.sign(state.q[1])) {
        log('guard', 'Lệnh JOG đi xuyên qua cấu hình kỳ dị.', 'warn');
        return false;
      }
      for (let i = 1; i <= 12; i += 1) {
        const step = state.q.map((value, j) => j === axis ? value + delta * i / 12 : value);
        if (!withinJogGuard(step)) {
          log('guard', 'Lệnh JOG bị chặn bởi vùng bảo vệ hoặc biên kỳ dị.', 'warn');
          return false;
        }
      }
    }
    return applyManualPose(q);
  }

  function moveTcp(pose) {
    const reject = (message) => {
      log('guard', message, 'warn');
      return false;
    };
    if (!canMoveManually()) return reject('Trạm chưa sẵn sàng để chạy tay đầu gắp.');
    if (!validTcpPose(pose)) {
      return reject('Nhập đầy đủ tọa độ X, Y, Z và góc đầu gắp.');
    }
    const elbow = Math.sign(state.q[1]) || 1;
    if (!inverseKinematics(pose, state.q, elbow)) {
      return reject('Đích nằm ngoài vùng làm việc của nhánh khuỷu hiện tại.');
    }

    const start = forwardKinematics(state.q);
    const delta = start.map((value, i) => pose[i] - value);
    delta[3] = wrap(delta[3]);
    const steps = Math.max(12, Math.ceil(Math.hypot(...delta.slice(0, 3)) / 0.002), Math.ceil(Math.abs(delta[3]) / 0.01));
    let previous = state.q;
    for (let i = 1; i <= steps; i += 1) {
      const tcp = start.map((value, axis) => value + delta[axis] * i / steps);
      const q = inverseKinematics(tcp, previous, elbow);
      // A wrapped IK angle can be valid on paper while crossing a hard stop on the path.
      if (!q || Math.abs(q[3] - previous[3]) > Math.PI) {
        return reject('Đường đi của đầu gắp vượt tầm với hoặc giới hạn khớp.');
      }
      if (obstacleClearance(q, state.obstacles, geometry).distance < CLEARANCE_LIMIT) {
        return reject('Đường đi của đầu gắp thiếu khoảng hở với trụ.');
      }
      if (state.guardEnabled && !withinJogGuard(q)) {
        return reject('Đường đi của đầu gắp chạm vùng bảo vệ hoặc quá gần điểm kỳ dị.');
      }
      previous = q;
    }
    return applyManualPose(previous);
  }

  function beginTeaching() {
    if (!canMoveManually() || !['ready', 'feeding'].includes(state.phase)) {
      log('guard', 'Teaching khả dụng khi robot sẵn sàng hoặc đang dừng chờ cấp vật.', 'warn');
      return false;
    }
    state.teaching = true;
    return true;
  }

  function beginTeachingMove(pose, speedPercent = 50) {
    if (!state.teaching || state.teachingMoving || state.fault) return false;
    const reject = (message) => {
      log('guard', message, 'warn');
      return false;
    };
    if (!validTcpPose(pose)) return reject('Điểm đích cần đủ tọa độ X, Y, Z và góc yaw.');
    if (!Number.isFinite(speedPercent) || speedPercent < 1 || speedPercent > 100) {
      return reject('Tốc độ MOVJ phải nằm trong khoảng 1–100%.');
    }

    const from = state.q;
    const elbow = Math.sign(from[1]) || 1;
    const goal = inverseKinematics(pose, from, elbow);
    if (!goal) return reject('Điểm đích vượt giới hạn làm việc của nhánh khuỷu hiện tại.');
    const travel = goal.map((value, axis) => value - from[axis]);
    const steps = Math.max(12, ...travel.map((value, axis) => Math.ceil(Math.abs(value) / (axis === 2 ? 0.002 : 0.01))));
    // Rest-to-rest quintic interpolation follows this same joint-space segment.
    for (let step = 0; step <= steps; step += 1) {
      const q = from.map((value, axis) => value + travel[axis] * (step / steps));
      if (obstacleClearance(q, state.obstacles, geometry).distance < CLEARANCE_LIMIT) {
        return reject('Đường đi MOVJ thiếu khoảng hở với trụ.');
      }
      if (state.guardEnabled && !withinJogGuard(q)) {
        return reject('Đường đi MOVJ chạm vùng bảo vệ hoặc quá gần điểm kỳ dị.');
      }
    }
    if (travel.every((value) => Math.abs(value) <= EPS)) return true;

    const rate = speedPercent / 100;
    const duration = moveTime(0.22, rate, travel, false, rate);
    teachingMove = { goal, duration, elapsed: 0, coefficients: polynomial(resting(from), resting(goal), duration) };
    state.teachingMoving = true;
    state.jogging = true;
    return true;
  }

  function finishTeachingMove(pose) {
    teachingMove = null;
    state.teachingMoving = false;
    applyManualPose(pose);
  }

  function tickTeaching(dt) {
    if (!teachingMove || !Number.isFinite(dt) || dt <= 0) return false;
    const move = teachingMove;
    move.elapsed += dt;
    if (move.elapsed >= move.duration) {
      finishTeachingMove(move.goal);
      return true;
    }
    const sample = evaluate(move.coefficients, move.elapsed, move.duration);
    Object.assign(state, sample);
    state.effort = generalizedEffort(sample.q, sample.dq, sample.ddq);
    updateTelemetry(sample);
    return true;
  }

  function endTeaching() {
    if (!state.teaching) return false;
    if (teachingMove) finishTeachingMove(state.q);
    state.teaching = false;
    return true;
  }

  reset();
  return { state, tick, start, startAutoFeed, fillBufferForDemo, startOverfeedTest, startProduction,
    pause, reset, configure, addProducts, inject, clearFault, jog, moveTcp,
    beginTeaching, beginTeachingMove, tickTeaching, endTeaching, canStartCodeCycle, startCodeCycle };
}
