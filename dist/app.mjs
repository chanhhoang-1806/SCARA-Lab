import { createSimulation, FAST_CYCLE_TIME, geometry } from './simulation.mjs?v=cycle-code';
import { createTelemetry } from './telemetry.mjs';
import { workspaceBounds } from './workspace.mjs';
import { createPlanningPanel } from './planning-panel.mjs';
import { createVisionPanel } from './vision-panel.mjs?v=reject-pusher';
import { createCodeProgressPanel } from './code-progress.mjs?v=cycle-code';
import { createTeachingPanel } from './teaching-panel.mjs?v=cycle-code';

const $ = (id) => document.getElementById(id);
const sim = createSimulation({ visionEnabled: true, visionSeed: 3, feedMode: 'buffered' });
const { state } = sim;
const telemetry = createTelemetry($('telemetry-canvas'));
const panels = {
  operation: $('operation-panel'),
  engineering: $('engineering-panel'),
  code: $('code-panel'),
  teaching: $('teaching-panel'),
};
const operationPanel = panels.operation;
const stage = $('view-stage');
const viewCard = stage.closest('.view-card');
const workcellGrid = viewCard.parentElement;
const teachingViewport = $('teaching-viewport');
const codeContent = $('code-content');
const codeHome = codeContent.parentElement;
const teachCycleHost = $('teach-cycle-host');
const teachTabs = [...document.querySelectorAll('[data-teach-panel]')];
const teachJogMode = $('teach-jog-mode');
const teachJogPad = $('teach-jog-pad');
const teachJogStatus = $('teach-jog-status');
const teachJogButtons = [...teachJogPad.querySelectorAll('[data-teach-axis]')];
const singleCycleButtons = [$('code-single'), $('teach-single')];
const teachCycleToggle = $('teach-cycle-toggle');
const startButton = $('start-pause');
const startButtons = [startButton, $('stage-start'), $('code-start'), teachCycleToggle];
const speed = $('belt-speed');
const armSpeed = $('arm-speed');
const armSpeedHelp = $('arm-speed-help');
const productCount = $('product-count');
const feedMode = $('feed-mode');
const bufferFocus = $('buffer-focus');
const bufferDemo = $('buffer-demo');
const rejectDemo = $('reject-demo');
const overfeedForm = $('overfeed-form');
const overfeedCount = $('overfeed-count');
const overfeedStart = $('overfeed-start');
const productionStart = $('production-start');
const productionDefects = $('production-defects');
const bufferPrev = $('buffer-prev');
const bufferNext = $('buffer-next');
const bufferPageSize = 24;
const congestionDemoSize = 18;
const mode = $('controller-mode');
const payload = $('payload');
const statePill = $('system-state');
const steps = [...$('pipeline').children];
const jogButtons = [...document.querySelectorAll('[data-axis]')];
const tcpJogForm = $('tcp-jog-form');
const tcpJogInputs = ['x', 'y', 'z', 'yaw'].map((axis) => $('tcp-jog-' + axis));
const tcpJogMove = $('tcp-jog-move');
const tcpJogCurrent = $('tcp-jog-current');
const tcpJogStatus = $('tcp-jog-status');
const tcpJogActual = $('tcp-jog-actual');
const tcpJogScale = [1000, 1000, 1000, 180 / Math.PI];
const viewButtons = [...document.querySelectorAll('[data-view]')];
const workspaceButton = $('workspace-toggle');
const showWorkspace = $('show-workspace');
const metricButtons = [...document.querySelectorAll('[data-metric]')];
const panelButtons = [...document.querySelectorAll('[data-panel]')];
const log = $('event-log');

const formats = [0, 1, 2, 3].map((digits) => new Intl.NumberFormat('vi-VN', {
  minimumFractionDigits: digits, maximumFractionDigits: digits,
}));
const format = (value, digits = 0) => formats[digits].format(value);
const phaseNames = {
  ready: ['Chờ lệnh', -1],
  feeding: ['Chờ vật vào vùng đón', -1],
  bypass: ['Đưa sản phẩm lỗi tới tay đẩy', -1],
  transit: ['Di chuyển tới băng', 0],
  approach: ['Hạ đầu gắp', 0],
  tracking: ['Đồng tốc với vật', 1],
  lift: ['Nâng vật', 2],
  transfer: ['Chuyển tới khay', 2],
  lower: ['Hạ tới vị trí thả', 3],
  release: ['Nhả vật', 3],
  retreat: ['Về vị trí chờ', 4],
};
const objectNames = {
  incoming: 'Chờ phát hiện', tracked: 'Đã phát hiện · OK', held: 'Đang được gắp',
  placed: 'Đã đặt vào khay', rejected: 'Sản phẩm lỗi',
};
const bufferFeedNames = {
  idle: 'Tay đẩy chờ vật', waiting: 'Giữ vật · Chờ robot',
  pushing: 'Đang cấp 1 vật', released: '1 vật đã qua chốt',
};
const groupFeedNames = {
  filling: 'Chờ đủ nhóm', releasing: 'Đang nhả cả nhóm', sorting: 'Chốt giữ nhóm sau',
};
const bufferFlowDescriptions = {
  single: 'Camera nhận dạng tại X bằng 530 mm. Vật dồn trong đoạn đệm 145 mm. Cảm biến tại chốt báo có vật để tay đẩy cấp từng chiếc sang vùng gắp.',
  group: 'Camera nhận dạng. Vật dồn trước chốt. Cả nhóm cùng chạy qua chốt vào vùng gắp.',
};
const jointLegend = $('trace-legend').innerHTML;
const query = new URLSearchParams(location.search);
const demo = query.get('demo');
const showCongestionDemo = demo === 'un-tac';
const showRejectDemo = demo === 'day-loi';
const showOverfeedDemo = demo === 'nhieu-vat';
const showProductionDemo = demo === 'san-xuat';
let lastEvent = null;
let scene = null;
let selectedView = showRejectDemo ? 'reject' : location.hash === '#buffer' || showCongestionDemo ? 'buffer' : 'overview';
let pauseAtCongestion = false;
let rejectDemoCount = null;
let showOverviewAt = null;
let bufferPage = 0;
let lastBufferView = '';
let workspaceVisible = false;
let lastFrame = null;
let lastReadout = 0;
let notice = '';
let teachingMode = 'program';
let jogDelay;
let jogRepeat;

function write(element, value) {
  if (element.textContent !== value) element.textContent = value;
}

function renderBufferQueue(onBelt, congested) {
  const awaitingFeed = state.pendingProducts;
  const waiting = onBelt + awaitingFeed;
  const pages = Math.max(1, Math.ceil(waiting / bufferPageSize));
  bufferPage = Math.min(bufferPage, pages - 1);
  const view = [onBelt, awaitingFeed, bufferPage, congested].join(',');
  if (view === lastBufferView) return;
  lastBufferView = view;

  write($('buffer-count'), format(waiting) + ' vật chờ gắp trong lô');
  const beltLabel = congested ? ' trên băng (ô đỏ) · ' : ' trên băng (ô vàng) · ';
  write($('buffer-queue-detail'), waiting > 0
    ? format(onBelt) + beltLabel + format(awaitingFeed) + ' chờ cấp vào băng'
    : 'Chưa có vật. Bấm Thêm sản phẩm để xếp hàng.');
  const offset = bufferPage * bufferPageSize;
  const slots = Array.from({ length: Math.min(bufferPageSize, waiting - offset) }, (_, index) => {
    const position = offset + index + 1;
    const onConveyor = position <= onBelt;
    const slot = document.createElement('li');
    slot.dataset.source = onConveyor ? 'belt' : 'inlet';
    slot.textContent = format(position);
    slot.setAttribute('aria-label', 'Vị trí ' + slot.textContent + (onConveyor ? ', trên băng' : ', chờ cấp vào băng'));
    return slot;
  });
  $('buffer-queue-items').replaceChildren(...slots);
  $('buffer-queue-pages').hidden = pages === 1;
  bufferPrev.disabled = bufferPage === 0;
  bufferNext.disabled = bufferPage >= pages - 1;
  write($('buffer-page-label'), 'Trang ' + format(bufferPage + 1) + ' / ' + format(pages));
}

function writeNumber(id, value) {
  const text = $(id).firstChild;
  const formatted = value + '\u00a0';
  if (text.data !== formatted) text.data = formatted;
}

function showArmPercent(percent) {
  const label = format(percent) + '%';
  write($('arm-speed-label'), label);
  if (armSpeed.getAttribute('aria-valuetext') !== label) armSpeed.setAttribute('aria-valuetext', label);
}

function syncArmSpeed() {
  armSpeed.value = String(Math.round(100 * (state.pendingArmSpeed ?? state.baseArmSpeed)));
  showArmPercent(armSpeed.valueAsNumber);
}

function renderEvents() {
  const latest = state.events.at(-1);
  if (lastEvent === latest) return;
  lastEvent = latest;
  const rows = state.events.slice(-10).reverse().map((event) => {
    const row = document.createElement('li');
    if (event.level === 'error') row.classList.add('danger-event');
    const stamp = document.createElement('time');
    stamp.textContent = format(event.time, 2) + ' s';
    const message = document.createElement('span');
    message.textContent = event.message;
    row.append(stamp, message);
    return row;
  });
  log.replaceChildren(...rows);
  log.scrollTop = 0;
}

function overfeedBlock() {
  if (state.codeCycle?.status === 'running') return 'Chờ chu kỳ đang ghi kết thúc trước khi chạy lô.';
  if (state.teaching) return 'Dừng chương trình Teaching trước khi chạy lô.';
  if (state.fault) return 'Khôi phục liên động trước khi chạy lô mới.';
  if (state.running || (state.liveFeed && !state.batchComplete)) return 'Chờ lô hiện tại hoàn tất để chạy lô mới.';
  if (state.batchComplete && (state.feedMode !== 'buffered' || !state.visionEnabled)) {
    return 'Đặt lại mô phỏng để chạy lô mới với vùng đệm và nhận dạng.';
  }
  return '';
}

function isOverfeedActive(phase) {
  return phase === 'filling' || phase === 'releasing' || phase === 'sorting';
}

function renderOverfeed(active) {
  const { overfeedPhase: phase, overfeedReport: report } = state;
  const blocked = overfeedBlock();
  overfeedStart.disabled = Boolean(blocked);
  productionStart.disabled = Boolean(blocked);
  overfeedCount.disabled = active;
  productionDefects.disabled = active;
  const note = $('overfeed-note');
  note.hidden = active || !blocked;
  write(note, blocked);
  $('overfeed-result').hidden = !report;
  if (!report) return;

  const { requested, cyan, orange, ejected, missed, remaining, peakPick } = report;
  const processed = requested - remaining;
  const counts = `${format(processed)}/${format(requested)} vật`;
  const onPickBelt = `${format(state.overfeedPickCount)} vật cùng trên băng gắp`;
  const status = $('overfeed-status');
  const production = report.mode === 'production';
  $('production-metrics').hidden = !production;
  if (production) {
    write($('production-elapsed'), `${format(report.elapsed, 2)} s`);
    write($('production-throughput'), `${format(report.goodPerMinute, 1)} vật/phút`);
    write($('production-utilization'), `${format(report.utilization * 100)}%`);
  }
  const allSorted = phase === 'complete' && missed === 0 && remaining === 0;
  status.dataset.state = allSorted ? 'success' : phase === 'complete' || state.fault ? 'caution' : 'running';
  let message;
  if (phase === 'complete') {
    message = allSorted ? `${production ? 'Sản xuất xong' : 'Đã phân loại đủ'} ${counts} · Không bỏ sót.`
      : `Đã kết thúc lô · ${format(cyan + orange + ejected)} vật vào khay.`;
  } else if (state.fault) message = `${state.fault.message} Đã xử lý ${counts}.`;
  else if (!state.running) message = `Đã tạm dừng · Đã xử lý ${counts}.`;
  else if (phase === 'filling') message = `Đang gom nhóm trước chốt · Đã xử lý ${counts}.`;
  else if (phase === 'releasing') message = `Đang nhả cả nhóm qua chốt · ${onPickBelt}.`;
  else message = `${onPickBelt} · Đã xử lý ${counts}.`;
  if (production && active && state.running) message = `Sản xuất tự động · ${message}`;
  write(status, message);
  write($('overfeed-cyan'), format(cyan));
  write($('overfeed-orange'), format(orange));
  write($('overfeed-ejected'), format(ejected));
  write($('overfeed-missed'), format(missed));
  write($('overfeed-remaining'), format(remaining));
  write($('overfeed-peak'), format(peakPick));
}

function renderUI() {
  const alarm = Boolean(state.fault);
  const bypassing = state.phase === 'bypass';
  const tracingCycle = state.codeCycle?.status === 'running';
  const ready = !state.running && !state.teaching && !state.liveFeed && state.time < 1e-7 && !alarm;
  const canAdjustObstacles = ready || state.fault?.kind === 'buffer';
  const batchComplete = state.batchComplete && state.pendingProducts === 0;
  const overfeedActive = isOverfeedActive(state.overfeedPhase);
  const inspect = !state.running && !state.teaching && !tracingCycle && !alarm && !state.vacuumOn
    && (!state.liveFeed || state.phase === 'feeding');
  const status = alarm ? 'Đang liên động' : state.running ? 'Đang chạy'
    : state.teaching ? 'Teaching' : batchComplete ? 'Đã xong lô' : ready || state.batchComplete ? 'Sẵn sàng' : 'Tạm dừng';
  statePill.dataset.state = alarm ? 'fault' : state.running ? 'running' : ready ? 'ready' : 'paused';
  write(statePill.querySelector('span'), status);
  write($('stage-status'), alarm ? 'LIÊN ĐỘNG' : state.running ? 'ĐANG CHẠY'
    : state.teaching ? 'TEACHING' : batchComplete ? 'ĐÃ XONG LÔ' : ready || state.batchComplete ? 'CHỜ BẮT ĐẦU' : 'TẠM DỪNG');
  $('stage-lamp').className = alarm ? 'fault' : state.running ? 'running' : '';
  writeNumber('cycle-clock', format(state.time, 2));
  const conveyorSpeed = overfeedActive ? state.pickBeltSpeed : state.beltSpeed;
  write($('readout-speed-label'), overfeedActive ? 'Băng gắp · −X' : 'Băng tải · −X');
  write($('readout-encoder-label'), overfeedActive ? 'Encoder băng gắp' : 'Xung encoder');
  writeNumber('readout-speed', format(state.running ? conveyorSpeed : 0, 3));
  writeNumber('readout-encoder', format(overfeedActive ? state.pickEncoder : state.encoder));
  writeNumber('readout-placed', format(state.placed));
  writeNumber('readout-error', Number.isFinite(state.velocityError) ? format(1000 * state.velocityError, 3) : '—');

  const startLabel = state.running ? 'Tạm dừng' : state.batchComplete || ready ? 'Chạy tự động' : 'Chạy tiếp';
  for (const button of startButtons) {
    write(button.querySelector('span'), startLabel);
    button.querySelector('use').setAttribute('href', state.running ? '#i-pause' : '#i-play');
    button.disabled = alarm || batchComplete || state.teaching;
  }
  teachCycleToggle.hidden = !tracingCycle;
  for (const button of singleCycleButtons) button.disabled = !sim.canStartCodeCycle();
  $('stage-start').hidden = !panels.teaching.hidden && !state.running;
  write($('control-description'), notice || (state.running
    ? (bypassing ? 'Băng tải đưa sản phẩm lỗi tới tay đẩy.' : 'Chu kỳ tự động đang chạy.')
    : alarm ? 'Khôi phục liên động để chạy tiếp.'
      : batchComplete ? 'Đã xử lý hết lô. Thêm sản phẩm để chạy tiếp.' : 'Khởi động chu kỳ gắp tự động.'));
  feedMode.disabled = !ready;
  feedMode.value = state.feedMode;
  const buffered = state.feedMode === 'buffered';
  $('buffer-guide').hidden = !buffered;
  const congested = state.bufferCongested;
  $('buffer-guide').dataset.congested = String(congested);
  const sensorStatus = $('buffer-sensor-state');
  sensorStatus.dataset.active = String(state.bufferSensor);
  write(sensorStatus, state.bufferSensor ? 'Cảm biến có vật' : 'Cảm biến trống');
  const feedStatus = $('buffer-pusher-state');
  feedStatus.dataset.active = String(state.bufferFeedPhase === 'pushing' || state.overfeedPhase === 'releasing');
  write(feedStatus, groupFeedNames[state.overfeedPhase] ?? bufferFeedNames[state.bufferFeedPhase] ?? bufferFeedNames.idle);
  write($('buffer-gate-mode'), overfeedActive ? 'Nhả theo nhóm' : 'Cấp từng vật');
  const flowDescription = overfeedActive ? bufferFlowDescriptions.group : bufferFlowDescriptions.single;
  const bufferFlow = $('buffer-flow');
  if (bufferFlow.getAttribute('aria-label') !== flowDescription) bufferFlow.setAttribute('aria-label', flowDescription);
  write($('buffer-release-count'), 'Đã cấp qua chốt ' + format(state.bufferReleased) + ' vật');
  bufferDemo.disabled = alarm || tracingCycle || pauseAtCongestion || overfeedActive;
  rejectDemo.disabled = alarm || rejectDemoCount !== null || !(ready || batchComplete);
  const groupCondition = state.overfeedPhase === 'releasing' ? 'Chốt mở để cả nhóm cùng vào vùng gắp.'
    : state.overfeedPhase === 'sorting' ? (state.pickBeltSpeed < state.beltSpeed
      ? 'Băng gắp giảm tốc để robot xử lý những vật đang chạy.' : 'Các vật đã qua chốt cùng chạy trên băng gắp.')
      : 'Vùng đệm gom nhiều vật để nhả trong cùng một lần mở chốt.';
  write($('buffer-condition'), congested ? 'VÙNG ĐỆM ĐẦY · ' + format(geometry.buffer.capacity) + ' vật dồn sát chốt.'
    : pauseAtCongestion ? 'Đang cấp ' + format(congestionDemoSize) + ' vật để tạo cảnh ùn tắc.'
      : overfeedActive ? groupCondition : 'Vật dồn trước một chốt. Cảm biến báo có vật, tay đẩy cấp từng chiếc khi robot sẵn sàng.');
  write($('feed-status'), !state.liveFeed ? 'Bấm Thêm sản phẩm để cấp vật.'
    : format(state.onBeltCount) + ' trên băng · ' + format(state.pendingProducts) + ' chờ cấp');
  const cycleInfo = state.lastCycleDuration !== null
    ? 'Chu kỳ gắp gần nhất ' + format(state.lastCycleDuration, 2) + ' s'
    : 'Chu kỳ mục tiêu ' + format(FAST_CYCLE_TIME, 2) + ' s';
  write($('pick-cycle-info'), cycleInfo);
  speed.disabled = !ready;
  armSpeed.disabled = alarm || tracingCycle;
  mode.disabled = !ready;
  payload.disabled = !ready;
  if (document.activeElement !== speed || speed.disabled) {
    speed.value = state.beltSpeed;
    write($('speed-label'), format(state.beltSpeed, 3) + ' m/s');
  }
  if (document.activeElement !== armSpeed || armSpeed.disabled) syncArmSpeed();
  const pendingSpeed = state.pendingArmSpeed != null;
  const boosted = state.armSpeed > state.baseArmSpeed + 1e-7;
  const effectiveSpeed = format(100 * state.armSpeed) + '%';
  armSpeedHelp.classList.toggle('is-pending', pendingSpeed || boosted);
  write(armSpeedHelp, pendingSpeed
    ? 'Tốc độ lượt này ' + effectiveSpeed + '. Mức cơ sở mới áp dụng từ lượt sau.'
    : boosted ? 'Tốc độ lượt này ' + effectiveSpeed + ' do hàng chờ tăng.'
      : 'Tốc độ lượt này ' + effectiveSpeed + '. Tự tăng khi có nhiều sản phẩm chờ.');
  mode.value = state.mode;
  payload.value = state.payload;

  const [phase, activeStep] = phaseNames[state.phase] ?? phaseNames.ready;
  write($('phase-count'), state.phaseIndex < 0 ? phase : 'Lượt ' + state.cycle + ' · ' + phase);
  steps.forEach((step, index) => {
    step.classList.toggle('current', index === activeStep);
    step.classList.toggle('past', index < activeStep);
    if (index === activeStep) step.setAttribute('aria-current', 'step');
    else step.removeAttribute('aria-current');
  });
  $('fault-indicator').classList.toggle('alarm', alarm);
  write($('fault-indicator'), alarm ? 'Có cảnh báo' : 'Bình thường');
  $('inject').disabled = alarm || tracingCycle;
  $('estop').disabled = alarm;
  $('acknowledge').disabled = !alarm && !state.pendingVacuum;
  $('fault-detail').hidden = !alarm;
  write($('fault-detail'), state.fault?.message ?? '');
  write($('object-state'), objectNames[state.object.status] ?? 'Chờ robot chọn vật');
  const tracked = state.beltItems.filter((item) => item.status === 'tracked').length;
  write($('queue-count'), format(state.queueLength + tracked));
  if (buffered) {
    write($('buffer-occupancy'), format(state.bufferOccupancy) + '/' + format(geometry.buffer.capacity) + ' vật trong vùng đệm');
    const incoming = state.beltItems.filter((item) => item.status === 'incoming').length;
    renderBufferQueue(tracked + incoming, congested);
  }
  write($('missed-count'), format(state.missed));
  write($('reject-count'), format(state.rejected));
  write($('reject-ejected-count'), format(state.rejectEjected));
  write($('reject-pusher-status'), state.rejectPusher > 0 ? 'Đang chạy chu kỳ đẩy' : 'Sẵn sàng');
  write($('camera-target'), state.camera?.accepted && !state.vacuumOn && state.object.status === 'tracked'
    ? format(state.target[0] * 1000, 1) + ' mm' : '—');
  renderOverfeed(overfeedActive);
  renderEvents();

  jogButtons.forEach((button) => { button.disabled = !inspect; });
  for (const input of tcpJogInputs) input.disabled = !inspect;
  tcpJogMove.disabled = !inspect;
  tcpJogCurrent.disabled = !inspect;
  const [tcpX, tcpY, tcpZ, tcpYaw] = state.tcp.map((value, axis) => format(value * tcpJogScale[axis], 1));
  write(tcpJogActual, `${tcpX} / ${tcpY} / ${tcpZ} mm · ${tcpYaw}°`);
  state.q.forEach((angle, axis) => {
    const value = axis === 2 ? 1000 * angle : 180 * angle / Math.PI;
    write($('joint-' + axis), format(value, 1) + (axis === 2 ? ' mm' : '°'));
  });
  const closeToSingularity = state.singularity.near;
  $('singularity-status').classList.toggle('warning', closeToSingularity);
  write($('singularity-status'), closeToSingularity ? 'Gần kỳ dị' : 'Jacobian đủ hạng');
  planner.render(state, canAdjustObstacles);
  vision.render(state, ready);
  if (!panels.code.hidden || (!panels.teaching.hidden && teachingMode === 'cycle')) {
    codeProgress.render(state, { phaseLabel: phase, notice });
  }
  if (!panels.teaching.hidden) {
    teaching.render();
    $('teach-estop').disabled = alarm;
    $('teach-recover').disabled = !alarm;
    teachJogMode.disabled = !inspect;
    for (const button of teachJogButtons) button.disabled = !inspect;
    write($('teach-io-belt'), state.running ? 'Đang chạy' : 'Đang dừng');
    write($('teach-io-camera'), state.camera ? (state.camera.accepted ? 'Đã nhận vật' : 'Sản phẩm lỗi') : 'Chờ vật');
    write($('teach-io-buffer'), state.bufferSensor ? 'Có vật' : 'Trống');
    write($('teach-io-vacuum'), state.vacuumOn ? 'Đang giữ vật' : 'Đã nhả');
    write($('teach-io-reject'), state.rejectPusher > 0 ? 'Đang đẩy' : 'Sẵn sàng');
    write($('teach-io-fault'), state.fault?.message ?? 'Bình thường');
  }
}

function draw() {
  if (!operationPanel.hidden || !panels.teaching.hidden) scene?.update(state);
  if (!operationPanel.hidden) telemetry.render();
}

function refresh() {
  renderUI();
  draw();
}

function toggleRun() {
  notice = '';
  pauseAtCongestion = false;
  rejectDemoCount = null;
  if (state.running) sim.pause();
  else if (!state.liveFeed && state.elapsed === 0) {
    if (!sim.startAutoFeed()) notice = 'Chưa thể bật chế độ cấp tự động.';
  } else if (!sim.start()) notice = 'Chưa có chuyển động hợp lệ từ tư thế hiện tại.';
  refresh();
}
for (const button of startButtons) button.addEventListener('click', toggleRun);

function startSingleCycle() {
  pauseAtCongestion = false;
  rejectDemoCount = null;
  showOverviewAt = null;
  notice = sim.startCodeCycle() ? '' : 'Đưa trạm về trạng thái sẵn sàng để chạy một chu kỳ.';
  refresh();
}
$('code-single').addEventListener('click', startSingleCycle);
$('teach-single').addEventListener('click', () => {
  openTeachingMode('cycle');
  startSingleCycle();
});

function addProducts() {
  notice = sim.addProducts(productCount.valueAsNumber) ? '' : 'Hãy nhập số lượng nguyên dương trong phạm vi cho phép.';
}

$('feed-form').addEventListener('submit', (event) => {
  event.preventDefault();
  addProducts();
  refresh();
});

bufferPrev.addEventListener('click', () => { bufferPage -= 1; renderUI(); });
bufferNext.addEventListener('click', () => { bufferPage += 1; renderUI(); });

function startCongestionDemo() {
  if (state.feedMode !== 'buffered' || state.fault || pauseAtCongestion) return;
  if (!sim.fillBufferForDemo(congestionDemoSize)) {
    notice = 'Không thể thêm lô thử vào hàng chờ hiện tại.';
    refresh();
    return;
  }
  if (!state.running) sim.start();
  pauseAtCongestion = state.running;
  rejectDemoCount = null;
  notice = '';
  chooseView('buffer');
  refresh();
}
bufferDemo.addEventListener('click', startCongestionDemo);

function startBatch(kind = 'test') {
  const blocked = overfeedBlock();
  if (blocked) {
    notice = blocked;
    refresh();
    return;
  }
  if (!overfeedForm.reportValidity()) {
    $('overfeed-test').scrollIntoView({ block: 'nearest' });
    return;
  }
  if (!state.liveFeed && (state.feedMode !== 'buffered' || !state.visionEnabled)) {
    sim.configure({ feedMode: 'buffered', visionEnabled: true });
  }
  const count = overfeedCount.valueAsNumber;
  const started = kind === 'production' ? sim.startProduction(count, { defects: productionDefects.checked })
    : sim.startOverfeedTest(count);
  if (!started) {
    notice = 'Không thể bắt đầu lô. Kiểm tra số vật và trạng thái băng tải.';
    refresh();
    return;
  }
  pauseAtCongestion = false;
  rejectDemoCount = null;
  showOverviewAt = Infinity;
  notice = '';
  chooseView('burst');
  refresh();
  $('overfeed-test').scrollIntoView({ block: 'start' });
}

overfeedForm.addEventListener('submit', (event) => {
  event.preventDefault();
  startBatch(event.submitter === overfeedStart ? 'test' : 'production');
});

function startRejectDemo() {
  if (state.running || state.fault || rejectDemoCount !== null || (state.liveFeed && !state.batchComplete)) return;
  if (!state.liveFeed) sim.configure({ feedMode: 'buffered', visionEnabled: true, visionShape: 'mixed' });
  if (!sim.addProducts(3)) return;
  sim.inject('reject');
  pauseAtCongestion = false;
  rejectDemoCount = state.running ? state.rejectEjected : null;
  notice = '';
  chooseView('reject');
  $('view-title').scrollIntoView({ block: 'nearest' });
  refresh();
}
rejectDemo.addEventListener('click', startRejectDemo);

$('reset').addEventListener('click', () => {
  if (!sim.reset()) return;
  bufferPage = 0;
  pauseAtCongestion = false;
  rejectDemoCount = null;
  showOverviewAt = null;
  notice = '';
  lastFrame = null;
  telemetry.clear();
  $('download-trace').disabled = true;
  useCurrentTcpPose();
  showTcpJogStatus('');
  refresh();
});

speed.addEventListener('input', () => write($('speed-label'), format(Number(speed.value), 3) + ' m/s'));
function reconfigure(options) {
  notice = sim.configure(options) ? '' : 'Không thể áp dụng thông số ở tư thế hiện tại.';
  speed.value = state.beltSpeed;
  write($('speed-label'), format(state.beltSpeed, 3) + ' m/s');
  refresh();
}
speed.addEventListener('change', () => reconfigure({ speed: Number(speed.value) }));
feedMode.addEventListener('change', () => {
  reconfigure({ feedMode: feedMode.value });
  if (state.feedMode === 'free' && selectedView === 'buffer') chooseView('overview');
});
armSpeed.addEventListener('input', () => showArmPercent(armSpeed.valueAsNumber));
armSpeed.addEventListener('change', () => {
  reconfigure({ armSpeed: armSpeed.valueAsNumber / 100 });
  syncArmSpeed();
});
mode.addEventListener('change', () => reconfigure({ mode: mode.value }));
payload.addEventListener('change', () => reconfigure({ payload: Number(payload.value) }));

$('inject').addEventListener('click', () => {
  const selectedFault = $('fault-menu').value;
  if (selectedFault === 'overfeed') {
    startBatch();
    return;
  }
  sim.inject(selectedFault);
  refresh();
});
function emergencyStop() {
  notice = '';
  sim.inject('estop');
  refresh();
}
function recoverStation() {
  sim.clearFault();
  refresh();
}
for (const id of ['estop', 'teach-estop']) $(id).addEventListener('click', emergencyStop);
for (const id of ['acknowledge', 'teach-recover']) $(id).addEventListener('click', recoverStation);

$('jog-controls').addEventListener('click', (event) => {
  const button = event.target.closest('button[data-axis]');
  if (!button) return;
  const axis = Number(button.dataset.axis);
  const step = axis === 2 ? .005 : 5 * Math.PI / 180;
  if (!sim.jog(axis, Number(button.dataset.direction) * step)) {
    write($('jog-help'), state.events.at(-1)?.message ?? 'Trạm chưa cho phép chạy tay.');
  } else {
    write($('jog-help'), 'Bước chạy tay 5° hoặc 5 mm cho khớp trượt.');
  }
  refresh();
});

function useCurrentTcpPose() {
  tcpJogInputs.forEach((input, axis) => {
    input.value = Number((state.tcp[axis] * tcpJogScale[axis]).toFixed(3));
  });
}

function showTcpJogStatus(message, kind = '') {
  tcpJogStatus.dataset.state = kind;
  write(tcpJogStatus, message);
}

tcpJogCurrent.addEventListener('click', () => {
  useCurrentTcpPose();
  showTcpJogStatus('Đã điền tọa độ hiện tại vào các ô.');
});
tcpJogForm.addEventListener('input', () => showTcpJogStatus(''));
tcpJogForm.addEventListener('submit', (event) => {
  event.preventDefault();
  if (tcpJogMove.disabled) return;
  const pose = tcpJogInputs.map((input, axis) => input.valueAsNumber / tcpJogScale[axis]);
  if (!pose.every(Number.isFinite)) {
    showTcpJogStatus('Nhập đủ X, Y, Z và góc đầu gắp.', 'error');
    return;
  }
  const latest = state.events.at(-1);
  const moved = sim.moveTcp(pose);
  const result = state.events.at(-1);
  const reason = result !== latest ? result?.message : null;
  showTcpJogStatus(moved ? 'Đã cập nhật vị trí và góc đầu gắp.'
    : reason ?? 'Trạm chưa cho phép chỉnh tay.', moved ? 'success' : 'error');
  refresh();
});

function chooseView(name) {
  selectedView = name;
  for (const button of viewButtons) {
    const active = button.dataset.view === name;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  }
  scene?.setView(name === 'top' && workspaceVisible ? 'workspace' : name);
}

function setWorkspaceVisible(visible) {
  workspaceVisible = visible;
  workspaceButton.classList.toggle('active', visible);
  workspaceButton.setAttribute('aria-pressed', String(visible));
  $('workspace-legend').hidden = !visible;
  scene?.setWorkspaceVisible(visible);
}

for (const button of viewButtons) button.addEventListener('click', () => {
  showOverviewAt = null;
  chooseView(button.dataset.view);
  if (button === bufferFocus) $('view-title').scrollIntoView({ block: 'nearest' });
});
workspaceButton.addEventListener('click', () => {
  setWorkspaceVisible(!workspaceVisible);
  if (selectedView === 'top') chooseView('top');
});

$('fullscreen').addEventListener('click', async () => {
  if (document.fullscreenElement) await document.exitFullscreen();
  else if (stage.requestFullscreen) await stage.requestFullscreen().catch(() => {});
});
function openPanel(name) {
  stopTeachJog();
  const inTeaching = name === 'teaching';
  if (inTeaching && viewCard.parentElement !== teachingViewport) teachingViewport.append(viewCard);
  if (!inTeaching && viewCard.parentElement !== workcellGrid) workcellGrid.prepend(viewCard);
  for (const [id, panel] of Object.entries(panels)) panel.hidden = name !== id;
  mountCodeContent();
  for (const button of panelButtons) {
    const active = button.dataset.panel === name;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  }
  scene?.setTeachingAxesVisible(inTeaching);
  if (!operationPanel.hidden || inTeaching) scene?.resize();
  refresh();
}
for (const button of panelButtons) button.addEventListener('click', () => openPanel(button.dataset.panel));

function mountCodeContent() {
  const host = !panels.teaching.hidden && teachingMode === 'cycle' ? teachCycleHost : codeHome;
  if (codeContent.parentElement !== host) host.append(codeContent);
}

function openTeachingMode(name) {
  teachingMode = name;
  for (const button of teachTabs) {
    const pane = button.dataset.teachPanel;
    const selected = pane === name;
    button.setAttribute('aria-pressed', String(selected));
    $('teach-pane-' + pane).hidden = !selected;
  }
  mountCodeContent();
  refresh();
}
for (const button of teachTabs) {
  button.addEventListener('click', () => openTeachingMode(button.dataset.teachPanel));
}

function labelTeachJog() {
  const axes = teachJogMode.value === 'tcp' ? ['X', 'Y', 'Z', 'Yaw'] : ['J1', 'J2', 'J3', 'J4'];
  for (const button of teachJogButtons) {
    const axis = axes[Number(button.dataset.teachAxis)];
    const sign = Number(button.dataset.teachDirection) < 0 ? '−' : '+';
    write(button.querySelector('span'), axis + ' ' + sign);
  }
}

function stopTeachJog() {
  clearTimeout(jogDelay);
  clearInterval(jogRepeat);
}

function stepTeachJog(button) {
  if (button.disabled || panels.teaching.hidden) return false;
  const axis = Number(button.dataset.teachAxis);
  const direction = Number(button.dataset.teachDirection);
  const tcpMode = teachJogMode.value === 'tcp';
  const step = direction * ((tcpMode ? axis < 3 : axis === 2) ? 0.005 : 5 * Math.PI / 180);
  const before = state.events.at(-1);
  const moved = tcpMode
    ? sim.moveTcp(state.tcp.map((value, index) => index === axis ? value + step : value))
    : sim.jog(axis, step);
  const after = state.events.at(-1);
  write(teachJogStatus, moved ? 'Đã cập nhật tư thế đầu gắp.'
    : after !== before ? after.message : 'Trạm chưa sẵn sàng để chạy tay.');
  refresh();
  return moved;
}

teachJogMode.addEventListener('change', () => {
  stopTeachJog();
  labelTeachJog();
  write(teachJogStatus, 'Bước chạy tay là 5 mm hoặc 5°.');
});
teachJogPad.addEventListener('pointerdown', (event) => {
  const button = event.target.closest('button[data-teach-axis]');
  if (!button || !event.isPrimary || event.button !== 0) return;
  stopTeachJog();
  if (!stepTeachJog(button)) return;
  button.setPointerCapture(event.pointerId);
  jogDelay = setTimeout(() => {
    jogRepeat = setInterval(() => { if (!stepTeachJog(button)) stopTeachJog(); }, 125);
  }, 300);
});
for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  teachJogPad.addEventListener(event, stopTeachJog);
}
window.addEventListener('blur', stopTeachJog);
teachJogPad.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-teach-axis]');
  if (button && event.detail === 0) stepTeachJog(button);
});
function openPlanner() {
  openPanel('engineering');
  $('planning').scrollIntoView({ block: 'start' });
  $('planning-title').focus({ preventScroll: true });
}
$('open-planner').addEventListener('click', openPlanner);
$('open-vision').addEventListener('click', () => $('vision').scrollIntoView({ block: 'start', behavior: 'smooth' }));
showWorkspace.addEventListener('click', () => {
  openPanel('operation');
  setWorkspaceVisible(true);
  chooseView('top');
  stage.scrollIntoView({ block: 'nearest' });
  workspaceButton.focus({ preventScroll: true });
});

for (const button of metricButtons) {
  button.addEventListener('click', () => {
    metricButtons.forEach((candidate) => candidate.setAttribute('aria-pressed', String(candidate === button)));
    const metric = button.dataset.metric;
    telemetry.setMetric(metric);
    $('trace-legend').innerHTML = metric === 'tracking'
      ? '<span><i></i>Sai số TCP · mm</span><span><i></i>Sai số vận tốc với băng · mm/s</span>'
      : jointLegend;
    telemetry.render();
  });
}
$('download-trace').addEventListener('click', () => telemetry.download());

async function loadView() {
  try {
    const { createScene } = await import('./scene.mjs?v=cycle-code');
    scene = createScene($('scene-canvas'));
    scene.setTeachingAxesVisible(!panels.teaching.hidden);
    setWorkspaceVisible(workspaceVisible);
    chooseView(selectedView);
    draw();
  } catch (error) {
    const info = $('scene-error');
    info.hidden = false;
    workspaceButton.disabled = true;
    bufferFocus.disabled = true;
    $('overfeed-view').disabled = true;
    showWorkspace.disabled = true;
    $('preview-path').disabled = true;
    write(info, 'Không mở được cảnh 3D. Thử trình duyệt hỗ trợ tăng tốc WebGL. Điều khiển và đồ thị vẫn hoạt động.');
    console.error('Không khởi tạo được cảnh SCARA', error);
  }
}

function animate(now) {
  const dt = lastFrame === null ? 0 : Math.min(.06, (now - lastFrame) / 1000);
  lastFrame = now;
  if (state.running && dt > 0) {
    sim.tick(dt);
    if (showOverviewAt !== null && state.overfeedPhase === 'sorting') {
      if (showOverviewAt === Infinity) showOverviewAt = state.elapsed + .70;
      if (state.elapsed >= showOverviewAt) {
        showOverviewAt = null;
        if (selectedView === 'burst') chooseView('overview');
      }
    }
    if (pauseAtCongestion && state.bufferCongested && state.bufferSensor) {
      sim.pause();
      pauseAtCongestion = false;
      notice = 'Đã tạm dừng khi hàng dồn đầy. Bấm Chạy tiếp để xem tay đẩy cấp một vật.';
      $('buffer-guide').scrollIntoView({ block: 'start' });
    } else if (pauseAtCongestion && !state.running) pauseAtCongestion = false;
    if (rejectDemoCount !== null && state.rejectPusher >= 0.92 && state.rejectEjected === rejectDemoCount) {
      sim.pause();
      rejectDemoCount = null;
      notice = 'Đã tạm dừng lúc tay đẩy đang đưa vật lỗi ra khỏi băng. Bấm Chạy tiếp để hoàn tất.';
      stage.scrollIntoView({ block: 'nearest' });
    } else if (rejectDemoCount !== null && (!state.running || state.rejectEjected > rejectDemoCount)) rejectDemoCount = null;
    telemetry.push(state);
    if (state.elapsed > .08) $('download-trace').disabled = false;
    draw();
  }
  if (dt > 0 && teaching.tick(dt)) {
    if (!state.teachingMoving && !panels.teaching.hidden) teaching.render();
    draw();
  }
  if (now - lastReadout > 82) {
    renderUI();
    lastReadout = now;
  }
  requestAnimationFrame(animate);
}

const planner = createPlanningPanel({
  onConfigure: reconfigure,
  onPreview() {
    openPanel('operation');
    chooseView('overview');
    stage.scrollIntoView({ block: 'nearest' });
  },
});
const vision = createVisionPanel({ onConfigure: reconfigure });
const codeProgress = createCodeProgressPanel();
const teaching = createTeachingPanel({
  sim,
  onRefresh: refresh,
  onJog() {
    useCurrentTcpPose();
    openPanel('operation');
    tcpJogForm.scrollIntoView({ block: 'center' });
    tcpJogInputs[0].focus({ preventScroll: true });
  },
});
labelTeachJog();
useCurrentTcpPose();
refresh();
const mm = (meters, digits) => format(1000 * meters, digits);
const limitsText = (min, minDigits, max, maxDigits) => mm(min, minDigits) + '–' + mm(max, maxDigits) + ' mm';
const { innerRadius, outerRadius, zMin, zMax, fullCircleRadius } = workspaceBounds;
write($('reach-radii'), limitsText(innerRadius, 1, outerRadius, 0));
write($('reach-height'), limitsText(zMin, 0, zMax, 0));
write($('reach-full'), limitsText(innerRadius, 1, fullCircleRadius, 1));
if (location.hash === '#workspace') {
  openPanel('engineering');
  requestAnimationFrame(() => $('workspace').scrollIntoView({ block: 'start' }));
}
if (location.hash === '#planning') requestAnimationFrame(openPlanner);
if (location.hash === '#code') openPanel('code');
if (location.hash === '#teaching') openPanel('teaching');
loadView();
if (showCongestionDemo) startCongestionDemo();
if (showRejectDemo) startRejectDemo();
if (showOverfeedDemo) startBatch();
if (showProductionDemo) {
  productionDefects.checked = query.get('loi') === '1';
  startBatch('production');
}
requestAnimationFrame(animate);
