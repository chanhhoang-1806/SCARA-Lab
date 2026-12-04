const PALETTE = ['#e67847', '#3264a5', '#17967b', '#936bbf'];
const TO_DEG = 180 / Math.PI;
const DISPLAY_SCALE = [TO_DEG, TO_DEG, 1000, TO_DEG];
const SAMPLE_PERIOD = 0.08;
const HISTORY_SECONDS = 12;
const MAX_SAMPLES = 6000;
const GRID_ROWS = 4;

const METRICS = {
  position: { field: 'q', units: ['°', 'mm'], minimum: [20, 25] },
  velocity: { field: 'dq', units: ['°/s', 'mm/s'], minimum: [20, 25] },
  acceleration: { field: 'ddq', units: ['°/s²', 'mm/s²'], minimum: [50, 100] },
  tracking: { units: ['mm', 'mm/s'], minimum: [0.1, 0.1] },
};

const JOINT_SERIES = PALETTE.map((color, joint) => ({
  color,
  label: `J${joint + 1}`,
  axis: joint === 2 ? 1 : 0,
}));
const ERROR_SERIES = [
  { color: PALETTE[0], label: 'Sai số vị trí', axis: 0 },
  { color: PALETTE[1], label: 'Sai số vận tốc', axis: 1 },
];
const tickFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 3 });

export function createTelemetry(canvas, { historySeconds = HISTORY_SECONDS } = {}) {
  const ctx = canvas.getContext('2d');
  const samples = [];
  let metric = 'position';
  let dirty = true;
  let pixelRatio = 0;
  let pointer = null;
  let keyboardTime = null;

  function render() {
    const ratio = Math.min(3, window.devicePixelRatio || 1);
    if (!ctx || (!dirty && ratio === pixelRatio)) return;
    const { width, height } = canvas.getBoundingClientRect();
    if (width < 120 || height < 85) return;
    dirty = false;
    pixelRatio = ratio;
    const pixelWidth = Math.round(width * ratio);
    const pixelHeight = Math.round(height * ratio);
    if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
    if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.fillStyle = '#fbfaf7';
    ctx.fillRect(0, 0, width, height);

    const margin = width < 375 ? 39 : 53;
    const plot = { x: margin, y: 21, width: width - margin * 2, height: height - 54 };
    const end = Math.max(5, samples.at(-1)?.time ?? 0);
    const start = Math.max(0, end - historySeconds);
    const rows = windowSamples(samples, start).map((sample) => ({
      time: sample.time,
      values: metricValues(sample, metric),
    }));
    const options = METRICS[metric];
    const series = metric === 'tracking' ? ERROR_SERIES : JOINT_SERIES;
    const axes = options.units.map((_, axis) => {
      const indices = series.map((line, index) => (line.axis === axis ? index : -1)).filter((index) => index >= 0);
      return axisRange(rows, indices, options.minimum[axis]);
    });
    const xAt = (time) => plot.x + (time - start) * plot.width / (end - start);
    const yAt = (value, axis) => {
      const { low, high } = axes[axis];
      return plot.y + (high - value) * plot.height / (high - low);
    };

    drawAxes(ctx, plot, axes, options.units, start, end, xAt);
    if (rows.length === 0) {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#73808a';
      ctx.font = '12px system-ui, sans-serif';
      ctx.fillText('Chạy mô phỏng để ghi dữ liệu', width / 2, plot.y + plot.height / 2);
      return;
    }
    drawSignals(ctx, plot, rows, series, xAt, yAt);
    const selectedTime = pointer && isInPlot(pointer, plot)
      ? start + (pointer.x - plot.x) * (end - start) / plot.width
      : keyboardTime;
    if (selectedTime !== null) {
      const row = nearestRow(rows, Math.min(end, Math.max(start, selectedTime)));
      drawCursor(ctx, plot, row, series, options.units, xAt, yAt);
    }
  }

  function redraw() {
    dirty = true;
    render();
  }

  canvas.addEventListener('pointermove', (event) => {
    const rect = canvas.getBoundingClientRect();
    pointer = { x: event.clientX - rect.left, y: event.clientY - rect.top };
    keyboardTime = null;
    redraw();
  });
  canvas.addEventListener('pointerleave', () => {
    pointer = null;
    redraw();
  });
  canvas.addEventListener('blur', () => {
    keyboardTime = null;
    redraw();
  });
  canvas.addEventListener('keydown', (event) => {
    const latest = samples.at(-1)?.time;
    if (latest === undefined) return;
    if (event.key === 'Escape') {
      keyboardTime = null;
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      const direction = event.key === 'ArrowLeft' ? -1 : 1;
      const firstVisible = Math.max(0, latest - historySeconds);
      keyboardTime = Math.min(latest, Math.max(firstVisible, (keyboardTime ?? latest) + direction * SAMPLE_PERIOD * 2));
      pointer = null;
    } else {
      return;
    }
    event.preventDefault();
    redraw();
  });
  if (canvas.tabIndex < 0) canvas.tabIndex = 0;
  if (typeof ResizeObserver === 'function') {
    new ResizeObserver(redraw).observe(canvas);
  } else {
    window.addEventListener('resize', redraw);
  }

  function clear() {
    samples.length = 0;
    keyboardTime = null;
    redraw();
  }

  function push(state) {
    const time = state.elapsed;
    if (!Number.isFinite(time) || time < 0) return;
    const previous = samples.at(-1);
    if (previous && time < previous.time - 1e-8) {
      samples.length = 0;
      keyboardTime = null;
    }
    const last = samples.at(-1);
    const isSameTime = Boolean(last && Math.abs(time - last.time) < 1e-8);
    if (last && !isSameTime && state.running && state.phase === last.phase && time < last.time + SAMPLE_PERIOD - 1e-8) {
      return;
    }
    const phase = typeof state.phase === 'string' ? state.phase : '';
    const row = {
      time,
      phase,
      q: copyJoints(state.q),
      dq: copyJoints(state.dq),
      ddq: copyJoints(state.ddq),
      positionError: finiteOrNull(state.trackingError),
      speedError: finiteOrNull(state.velocityError),
    };
    if (isSameTime) {
      if (sameSample(row, last)) return;
      samples[samples.length - 1] = row;
    } else {
      samples.push(row);
      if (samples.length > MAX_SAMPLES) samples.splice(0, 125);
    }
    dirty = true;
  }

  function setMetric(name) {
    if (Object.hasOwn(METRICS, name) && name !== metric) {
      metric = name;
      redraw();
    }
  }

  function download() {
    if (samples.length === 0) return false;
    const headers = [
      'time_s', 'phase',
      'J1_deg', 'J2_deg', 'J3_mm', 'J4_deg',
      'J1_deg_s', 'J2_deg_s', 'J3_mm_s', 'J4_deg_s',
      'J1_deg_s2', 'J2_deg_s2', 'J3_mm_s2', 'J4_deg_s2',
      'position_error_mm', 'speed_error_mm_s',
    ];
    const lines = [headers.join(',')];
    for (const row of samples) {
      const phase = `"${row.phase.replaceAll('"', '""')}"`;
      const values = [
        ...metricValues(row, 'position'),
        ...metricValues(row, 'velocity'),
        ...metricValues(row, 'acceleration'),
        ...metricValues(row, 'tracking'),
      ].map(csvNumber);
      lines.push([csvNumber(row.time), phase, ...values].join(','));
    }
    const file = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'du-lieu-scara.csv';
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
  }

  render();
  return { push, render, setMetric, clear, download };
}

function finiteOrNull(value) {
  return Number.isFinite(value) ? value : null;
}

function copyJoints(values) {
  return Array.from({ length: 4 }, (_, index) => finiteOrNull(values?.[index]));
}

function sameSample(a, b) {
  return a.phase === b.phase && a.positionError === b.positionError && a.speedError === b.speedError
    && ['q', 'dq', 'ddq'].every((field) => a[field].every((value, joint) => value === b[field][joint]));
}

function csvNumber(number) {
  return number === null ? '' : String(Number(number.toPrecision(10)));
}

function metricValues(sample, key) {
  if (key === 'tracking') {
    return [sample.positionError, sample.speedError].map((value) => value === null ? null : value * 1000);
  }
  return sample[METRICS[key].field].map((value, joint) => value === null ? null : value * DISPLAY_SCALE[joint]);
}

function windowSamples(samples, start) {
  let first = samples.length;
  while (first > 0 && samples[first - 1].time >= start) first--;
  return samples.slice(Math.max(0, first - 1));
}

function axisRange(rows, indices, minimum) {
  let lowest = 0;
  let highest = 0;
  for (const row of rows) {
    for (const index of indices) {
      const value = row.values[index];
      if (value !== null) {
        lowest = Math.min(lowest, value);
        highest = Math.max(highest, value);
      }
    }
  }
  const target = Math.max(highest - lowest, minimum) / (GRID_ROWS - 1);
  const magnitude = 10 ** Math.floor(Math.log10(target));
  const normalized = target / magnitude;
  const step = magnitude * ([1, 2, 2.5, 5, 10].find((candidate) => candidate >= normalized) ?? 10);
  const low = Math.floor(lowest / step) * step;
  return { low, high: low + GRID_ROWS * step };
}

function drawAxes(ctx, plot, axes, units, start, end, xAt) {
  ctx.font = '11px system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 1;
  for (let i = 0; i <= GRID_ROWS; i++) {
    const proportion = i / GRID_ROWS;
    const y = plot.y + proportion * plot.height;
    line(ctx, plot.x, y, plot.x + plot.width, y, i === GRID_ROWS ? '#c8cfcc' : '#e6e8e2');
    ctx.fillStyle = '#65737c';
    axes.forEach(({ low, high }, axis) => {
      ctx.textAlign = axis === 0 ? 'right' : 'left';
      const x = axis === 0 ? plot.x - 8 : plot.x + plot.width + 8;
      ctx.fillText(tickFormat.format(high - proportion * (high - low)), x, y);
    });
  }
  const secondsPerTick = end - start > 8 ? 2 : 1;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#65737c';
  for (let second = Math.ceil(start / secondsPerTick) * secondsPerTick; second <= end; second += secondsPerTick) {
    const x = xAt(second);
    line(ctx, x, plot.y, x, plot.y + plot.height, '#e6e8e2');
    ctx.fillText(`${second}`, x, plot.y + plot.height + 14);
  }
  ctx.fillText('Thời gian (s)', plot.x + plot.width / 2, plot.y + plot.height + 28);
  ctx.textAlign = 'right';
  ctx.fillText(units[0], plot.x - 8, 8);
  ctx.textAlign = 'left';
  ctx.fillText(units[1], plot.x + plot.width + 8, 8);
}

function drawSignals(ctx, plot, rows, series, xAt, yAt) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(plot.x - 4, plot.y - 4, plot.width + 8, plot.height + 8);
  ctx.clip();
  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';
  for (const [index, config] of series.entries()) {
    ctx.beginPath();
    let connected = false;
    for (const row of rows) {
      const value = row.values[index];
      if (value === null) {
        connected = false;
        continue;
      }
      const x = xAt(row.time);
      const y = yAt(value, config.axis);
      if (connected) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
      connected = true;
    }
    ctx.strokeStyle = config.color;
    ctx.stroke();
    const latest = rows.at(-1);
    const value = latest.values[index];
    if (value !== null) dot(ctx, xAt(latest.time), yAt(value, config.axis), 3, config.color);
  }
  ctx.restore();
}

function isInPlot(pointer, plot) {
  return pointer.x >= plot.x && pointer.x <= plot.x + plot.width
    && pointer.y >= plot.y && pointer.y <= plot.y + plot.height;
}

function nearestRow(rows, time) {
  return rows.reduce((nearest, row) => Math.abs(time - row.time) < Math.abs(time - nearest.time) ? row : nearest);
}

function drawCursor(ctx, plot, row, series, units, xAt, yAt) {
  const x = Math.max(plot.x, xAt(row.time));
  ctx.save();
  ctx.setLineDash([3, 3]);
  line(ctx, x, plot.y, x, plot.y + plot.height, '#829295');
  ctx.setLineDash([]);
  for (const [index, config] of series.entries()) {
    const value = row.values[index];
    if (value !== null) dot(ctx, x, yAt(value, config.axis), 4, config.color);
  }

  const tooltipWidth = Math.min(171, plot.width);
  const tooltipHeight = 29 + series.length * 15;
  const right = plot.x + plot.width;
  const tooltipX = x + tooltipWidth + 10 <= right ? x + 10 : Math.max(plot.x, x - tooltipWidth - 10);
  const tooltipY = plot.y + 5;
  ctx.beginPath();
  ctx.roundRect(tooltipX, tooltipY, tooltipWidth, tooltipHeight, 8);
  ctx.fillStyle = '#172532';
  ctx.fill();
  ctx.textAlign = 'left';
  ctx.fillStyle = '#f3f5f5';
  ctx.font = '600 11px system-ui, sans-serif';
  ctx.fillText(`t = ${tickFormat.format(row.time)} s`, tooltipX + 11, tooltipY + 14);
  ctx.font = '11px system-ui, sans-serif';
  for (const [index, config] of series.entries()) {
    const value = row.values[index];
    const y = tooltipY + 32 + index * 15;
    const formatted = value === null ? '—' : `${tickFormat.format(value)} ${units[config.axis]}`;
    dot(ctx, tooltipX + 12, y, 2.5, config.color);
    ctx.fillStyle = '#f3f5f5';
    ctx.fillText(`${config.label}: ${formatted}`, tooltipX + 21, y, tooltipWidth - 28);
  }
  ctx.restore();
}

function line(ctx, x1, y1, x2, y2, color) {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.strokeStyle = color;
  ctx.stroke();
}

function dot(ctx, x, y, radius, color) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, 2 * Math.PI);
  ctx.fillStyle = color;
  ctx.fill();
}
