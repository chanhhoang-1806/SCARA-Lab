import { geometry, generalizedEffort } from './simulation.mjs';
import { compareTrajectories } from './trajectory.mjs';

const $ = (id) => document.getElementById(id);
const num = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 3 });
const format = (value) => num.format(value);
const branchName = (elbow) => elbow < 0 ? 'Elbow-up' : 'Elbow-down';
const colors = ['#b85130', '#146e71'];
const joints = ['J1', 'J2', 'J3', 'J4'];

function write(el, value) {
  if (el.textContent !== value) el.textContent = value;
}

function metric(value, scale = 1, unit = '') {
  if (!Number.isFinite(value)) return '—';
  const shown = Math.abs(value * scale) < 1e-9 ? 0 : value * scale;
  return format(shown) + (unit ? ' ' + unit : '');
}

function row(cells, className) {
  const item = document.createElement('tr');
  if (className) item.className = className;
  cells.forEach((cell, index) => {
    const text = document.createElement(index === 0 ? 'th' : 'td');
    if (index === 0) text.scope = 'row';
    text.textContent = cell;
    item.append(text);
  });
  return item;
}

function curveEndpoints(state, segment) {
  const move = state.comparisonMove;
  if (!move) return null;
  if (segment !== 'lower') return move;
  const duration = state.phaseTimes?.[6] - state.phaseTimes?.[5];
  if (!(duration > 0)) return null;
  const to = [...move.to];
  to[2] = geometry.H0 - geometry.L4 - geometry.place[2];
  return { from: move.to, to, duration };
}

function drawCurves(canvas, comparison, axis, field) {
  const bounds = canvas.getBoundingClientRect();
  if (bounds.width < 170 || bounds.height < 120 || !comparison) return;
  const { width, height } = bounds;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.scale(dpr, dpr);
  const left = width > 300 ? 58 : 43;
  const top = 25;
  const w = width - left - 14;
  const h = height - top - 41;
  const profiles = [comparison.cubic.samples, comparison.sCurve.samples];
  const values = profiles.flatMap((points) => points.map((point) => point[field][axis]));
  let lo = Math.min(...values);
  let hi = Math.max(...values);
  const center = (lo + hi) / 2;
  const range = Math.max(hi - lo, Math.abs(center) * 0.08, 1e-5);
  lo = center - range * 0.59;
  hi = center + range * 0.59;
  const first = comparison.times[0];
  const last = comparison.times.at(-1);
  const x = (t) => left + (t - first) / (last - first) * w;
  const y = (value) => top + (hi - value) / (hi - lo) * h;
  const unit = field === 'ddq' ? (axis === 2 ? 'm/s²' : 'rad/s²') : (axis === 2 ? 'N' : 'N·m');
  const numberLabel = (n) => Math.abs(n) > 1e-8 && Math.abs(n) < .001 ? n.toExponential(1) : format(n);
  const duration = last - comparison.step;

  ctx.fillStyle = '#fbfcfa';
  ctx.fillRect(0, 0, width, height);
  ctx.font = '12px system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  for (let i = 0; i <= 4; i += 1) {
    const fraction = i / 4;
    const yLine = top + fraction * h;
    const tx = x(duration * fraction);
    ctx.strokeStyle = '#dae4e3';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(left, yLine);
    ctx.lineTo(left + w, yLine);
    ctx.moveTo(tx, top);
    ctx.lineTo(tx, top + h);
    ctx.stroke();
    ctx.fillStyle = '#506776';
    ctx.textAlign = 'right';
    ctx.fillText(numberLabel(hi - fraction * (hi - lo)), left - 6, yLine);
    ctx.textAlign = i === 4 ? 'right' : i === 0 ? 'left' : 'center';
    ctx.fillText(format(duration * fraction), tx, top + h + 11);
  }
  ctx.fillStyle = '#294b61';
  ctx.textAlign = 'left';
  ctx.fillText(joints[axis] + ' · ' + unit, left, 12);
  ctx.textAlign = 'center';
  ctx.fillText('Thời gian (s)', left + w / 2, height - 8);

  profiles.forEach((points, index) => {
    ctx.beginPath();
    ctx.strokeStyle = colors[index];
    ctx.lineWidth = 2.1;
    points.forEach((point, pointIndex) => {
      const px = x(point.time);
      const py = y(point[field][axis]);
      if (pointIndex === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();
  });
}

export function createPlanningPanel({ onConfigure, onPreview }) {
  const selectors = [
    [$('obstacle-preset'), 'obstaclePreset'],
    [$('planning-objective'), 'objective'],
    [$('planning-profile'), 'profile'],
  ];
  const candRows = $('planning-candidates');
  const status = $('planning-state');
  const segmentSelect = $('curve-segment');
  const axisSelect = $('curve-axis');
  const signalSelect = $('curve-signal');
  const canvas = $('curve-canvas');
  let current = null;
  let lastPlan;
  let lastMove;
  let lastPayload;
  let lastObstacles;
  let comparison;

  function paint() {
    const axis = Number(axisSelect.value);
    const field = signalSelect.value;
    const peak = $('curve-effort-peak');
    peak.hidden = !comparison || field !== 'effort';
    if (!peak.hidden) {
      const unit = axis === 2 ? 'N' : 'N·m';
      write(peak, 'Trị tuyệt đối cực đại ' + joints[axis] + ' · Bậc ba '
        + metric(comparison.cubic.metrics[axis].peakEffort, 1, unit)
        + ' · S-curve ' + metric(comparison.sCurve.metrics[axis].peakEffort, 1, unit));
    }
    drawCurves(canvas, comparison, axis, field);
  }

  function inspectCurve() {
    const move = current && curveEndpoints(current, segmentSelect.value);
    comparison = move ? compareTrajectories({ ...move, payload: current.payload, effort: generalizedEffort }) : null;
    $('curve-result').hidden = !comparison;
    write($('curve-status'), move
      ? 'Thời gian ' + metric(move.duration, 1, 's') + ' · Tải ' + metric(current.payload, 1, 'kg')
      : 'Chọn một bố trí có quỹ đạo hợp lệ để so sánh.');
    if (!comparison) return;
    const profiles = [comparison.cubic.metrics, comparison.sCurve.metrics];
    $('curve-metrics').replaceChildren(...joints.map((joint, axis) => {
      const jerkUnit = axis === 2 ? 'm/s³' : 'rad/s³';
      const effortUnit = axis === 2 ? 'N' : 'N·m';
      return row([
        joint,
        metric(profiles[0][axis].peakSampledJerk, 1, jerkUnit),
        metric(profiles[1][axis].peakExactJerk, 1, jerkUnit),
        ...profiles.map((profile) => metric(profile[axis].boundaryEffortStep, 1, effortUnit)),
      ]);
    }));
    write($('curve-method'), 'Đỉnh jerk bậc ba được ước lượng từ bước nhảy gia tốc với bước lấy mẫu '
      + metric(comparison.step, 1000, 'ms') + '. Giới hạn jerk S-curve được tính giải tích từ bảy pha.'
      + ' Độ rung cơ khí cần mô hình đàn hồi hoặc số đo thực nghiệm.');
    paint();
  }

  function render(state, editable) {
    current = state;
    for (const [select, key] of selectors) {
      select.disabled = !editable;
      if (state[key] && select.value !== state[key]) select.value = state[key];
    }
    const report = state.planning;
    const selected = report?.selected;
    const bypassing = state.phase === 'bypass';
    write($('planning-quick-summary'), bypassing ? 'Bỏ qua sản phẩm lỗi'
      : selected != null ? branchName(selected) : 'Chưa có quỹ đạo hợp lệ');
    const selectedLabel = bypassing ? 'Sản phẩm lỗi đi hết băng tải. Robot giữ vị trí.'
      : selected == null ? 'Cả hai nhánh không khả thi. Đổi bố trí trụ hoặc thông số để chạy.'
      : 'Chọn ' + branchName(selected) + ' · '
        + (state.objective === 'energy' ? 'Công cơ học nhỏ nhất trong các nhánh hợp lệ.' : 'Tổng góc quay nhỏ nhất trong các nhánh hợp lệ.');
    status.classList.toggle('warning', selected == null && !bypassing);
    write(status, selectedLabel + (editable ? '' : ' Đặt lại mô phỏng để đổi cấu hình.'));

    if (state.obstacles !== lastObstacles) {
      lastObstacles = state.obstacles;
      const obstacles = state.obstacles ?? [];
      $('obstacle-details').hidden = obstacles.length === 0;
      write($('obstacle-details'), obstacles.map(({ x, y, radius, height }, index) =>
        'Trụ ' + (index + 1) + ' tại (' + metric(x, 1000) + ', ' + metric(y, 1000) + ') mm, Ø'
        + metric(2 * radius, 1000) + ' × ' + metric(height, 1000) + ' mm').join(' · '));
    }
    if (report !== lastPlan) {
      lastPlan = report;
      candRows.replaceChildren(...(report?.candidates ?? []).map((candidate) =>
        row([
          branchName(candidate.elbow) + (candidate.elbow < 0 ? ' · q₂ < 0' : ' · q₂ > 0'),
          candidate.elbow === selected ? 'Được chọn' : candidate.feasible ? 'Khả thi' : candidate.reason ?? 'Không khả thi',
          metric(candidate.travel, 180 / Math.PI, '°'),
          metric(candidate.energy, 1, 'J'),
          metric(candidate.manipulability, 1, 'm²'),
          metric(candidate.clearance, 1000, 'mm'),
        ], candidate.elbow === selected ? 'selected' : candidate.feasible ? '' : 'blocked')));
    }
    if (state.comparisonMove !== lastMove || state.payload !== lastPayload) {
      lastMove = state.comparisonMove;
      lastPayload = state.payload;
      inspectCurve();
    }
  }

  for (const [select, key] of selectors) {
    select.addEventListener('change', () => onConfigure({ [key]: select.value }));
  }
  $('preview-path').addEventListener('click', onPreview);
  segmentSelect.addEventListener('change', () => {
    axisSelect.value = segmentSelect.value === 'lower' ? '2' : '0';
    inspectCurve();
  });
  axisSelect.addEventListener('change', paint);
  signalSelect.addEventListener('change', paint);
  new ResizeObserver(paint).observe(canvas);
  return { render };
}
