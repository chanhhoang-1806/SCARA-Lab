import { createSimulation } from './simulation.mjs?v=autonomous-line';
import { createTelemetry } from './telemetry.mjs?v=charts-only';

const $ = (id) => document.getElementById(id);
const sim = createSimulation({ feedMode: 'buffered', visionEnabled: true, visionSeed: 3 });
const { state } = sim;
const telemetry = createTelemetry($('telemetry-canvas'), { historySeconds: Infinity });
const startButton = $('trace-start');
const startLabel = startButton.querySelector('span');
const downloadButton = $('download-trace');
const status = $('trace-status');
const legend = $('trace-legend');
const jointLegend = legend.innerHTML;
const metricButtons = [...document.querySelectorAll('[data-metric]')];
const sampleCount = 12;
let frame = 0;
let lastTime = null;

function renderControls() {
  const label = state.running ? 'Tạm dừng' : state.batchComplete ? 'Chạy lại'
    : state.liveFeed ? 'Chạy tiếp' : 'Chạy mô phỏng';
  if (startLabel.textContent !== label) startLabel.textContent = label;
  startButton.disabled = Boolean(state.fault);
  downloadButton.disabled = state.elapsed <= 0;
  const appearance = state.fault ? 'fault' : state.running ? 'running'
    : state.liveFeed && !state.batchComplete ? 'paused' : 'ready';
  if (status.dataset.state !== appearance) status.dataset.state = appearance;
  const text = state.fault?.message ?? (state.running ? 'Đang ghi dữ liệu'
    : state.batchComplete ? `Đã ghi xong lô ${sampleCount} vật`
      : state.liveFeed ? 'Đã tạm dừng' : 'Sẵn sàng');
  if (status.textContent !== text) status.textContent = text;
}

function animate(now) {
  if (lastTime !== null) sim.tick(Math.min(.10, (now - lastTime) / 1000));
  lastTime = now;
  telemetry.push(state);
  telemetry.render();
  renderControls();
  if (state.running) frame = requestAnimationFrame(animate);
  else lastTime = null;
}

function reset() {
  cancelAnimationFrame(frame);
  lastTime = null;
  sim.reset();
  telemetry.clear();
  renderControls();
}

function toggleRun() {
  if (state.running) {
    sim.pause();
    cancelAnimationFrame(frame);
    lastTime = null;
  } else {
    if (state.batchComplete) reset();
    const started = state.liveFeed ? sim.start() : sim.startProduction(sampleCount);
    if (started) frame = requestAnimationFrame(animate);
  }
  renderControls();
}

for (const button of metricButtons) {
  button.addEventListener('click', () => {
    const { metric } = button.dataset;
    for (const item of metricButtons) item.setAttribute('aria-pressed', String(item === button));
    telemetry.setMetric(metric);
    legend.innerHTML = metric === 'tracking'
      ? '<span><i></i>Sai số TCP · mm</span><span><i></i>Sai số vận tốc với băng · mm/s</span>'
      : jointLegend;
  });
}

startButton.addEventListener('click', toggleRun);
$('trace-reset').addEventListener('click', reset);
downloadButton.addEventListener('click', () => telemetry.download());
telemetry.render();
renderControls();

if (new URLSearchParams(location.search).get('run') === '1') toggleRun();
