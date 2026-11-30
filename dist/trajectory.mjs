const SAMPLE_INTERVAL = 0.002;
const PHASES = [
  [1 / 8, 1],
  [1 / 8, 0],
  [1 / 8, -1],
  [1 / 4, 0],
  [1 / 8, -1],
  [1 / 8, 0],
  [1 / 8, 1],
];

function integrate([position, velocity, acceleration], jerk, time) {
  return [
    position + velocity * time + acceleration * time ** 2 / 2 + jerk * time ** 3 / 6,
    velocity + acceleration * time + jerk * time ** 2 / 2,
    acceleration + jerk * time,
  ];
}

let phaseStart = 0;
let initial = [0, 0, 0];
const phases = PHASES.map(([span, jerk]) => {
  const phase = { start: phaseStart, end: phaseStart + span, initial, jerk };
  phaseStart = phase.end;
  initial = integrate(initial, jerk, span);
  return phase;
});
const normalization = 1 / initial[0];

function sampleProgress(from, to, duration, position, velocity, acceleration, jerk) {
  const dqScale = velocity / duration;
  const ddqScale = acceleration / duration ** 2;
  const dddqScale = jerk / duration ** 3;
  const result = { q: [], dq: [], ddq: [], dddq: [] };
  for (let i = 0; i < from.length; i += 1) {
    const delta = to[i] - from[i];
    result.q.push(position === 1 ? to[i] : from[i] + delta * position);
    result.dq.push(dqScale * delta);
    result.ddq.push(ddqScale * delta);
    result.dddq.push(dddqScale * delta);
  }
  return result;
}

function normalizedTime(time, duration) {
  if (!Number.isFinite(time) || !Number.isFinite(duration) || duration <= 0) {
    throw new RangeError('Trajectory time must be finite and duration must be positive.');
  }
  return time / duration;
}

// Seven jerk-limited phases on a common time base for all four joints.
export function sampleSCurve(from, to, time, duration) {
  const u = normalizedTime(time, duration);
  if (u < 0) return sampleProgress(from, to, duration, 0, 0, 0, 0);
  if (u > 1) return sampleProgress(from, to, duration, 1, 0, 0, 0);
  if (u === 1) return sampleProgress(from, to, duration, 1, 0, 0, normalization);
  const phase = phases.find(({ end }) => u < end);
  const [s, ds, dds] = integrate(phase.initial, phase.jerk, u - phase.start);
  return sampleProgress(from, to, duration,
    s * normalization, ds * normalization, dds * normalization, phase.jerk * normalization);
}

export function sampleCubic(from, to, time, duration) {
  const u = normalizedTime(time, duration);
  if (u < 0) return sampleProgress(from, to, duration, 0, 0, 0, 0);
  if (u > 1) return sampleProgress(from, to, duration, 1, 0, 0, 0);
  return sampleProgress(from, to, duration,
    u ** 2 * (3 - 2 * u), 6 * u * (1 - u), 6 * (1 - 2 * u), -12);
}

function measureProfile(sample, times, from, to, duration, payload, effort, exactScale) {
  const samples = [];
  const metrics = from.map((position, axis) => ({
    peakSampledJerk: 0,
    peakExactJerk: position === to[axis] ? 0 : exactScale * Math.abs(to[axis] - position) / duration ** 3,
    peakEffort: 0,
    boundaryEffortStep: 0,
    work: 0,
  }));

  for (const time of times) {
    const motion = sample(from, to, time, duration);
    const forces = effort(motion.q, motion.dq, motion.ddq, payload);
    const previous = samples.at(-1);
    const dt = previous ? time - previous.time : 0;
    const sampledJerk = motion.ddq.map((value, axis) => (
      previous ? (value - previous.ddq[axis]) / dt : 0
    ));

    for (const [axis, metric] of metrics.entries()) {
      const input = forces[axis];
      metric.peakEffort = Math.max(metric.peakEffort, Math.abs(input));
      metric.peakSampledJerk = Math.max(metric.peakSampledJerk, Math.abs(sampledJerk[axis]));
      if (!previous) continue;
      metric.work += dt * (Math.abs(input * motion.dq[axis])
        + Math.abs(previous.effort[axis] * previous.dq[axis])) / 2;
      if (time === 0 || time > duration) {
        const jump = Math.abs(input - previous.effort[axis]);
        metric.boundaryEffortStep = Math.max(metric.boundaryEffortStep, jump);
      }
    }
    samples.push({ time, ...motion, effort: forces, sampledJerk });
  }
  return { samples, metrics };
}

// Add one resting sample at either end to include the cubic acceleration jumps.
export function compareTrajectories({ from, to, duration, payload, effort }) {
  normalizedTime(0, duration);
  if (from?.length !== 4 || to?.length !== 4
    || ![...from, ...to].every(Number.isFinite)
    || !Number.isFinite(payload) || payload < 0 || typeof effort !== 'function') {
    throw new TypeError('Comparison requires four finite start and end coordinates, payload and effort.');
  }
  const intervalCount = Math.max(4, Math.ceil(duration / SAMPLE_INTERVAL));
  const step = duration / intervalCount;
  const times = [-step, ...Array.from({ length: intervalCount }, (_, i) => i * step), duration, duration + step];

  return {
    times,
    step,
    cubic: measureProfile(sampleCubic, times, from, to, duration, payload, effort, Infinity),
    sCurve: measureProfile(sampleSCurve, times, from, to, duration, payload, effort, normalization),
  };
}
