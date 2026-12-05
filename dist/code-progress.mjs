const stages = {
  idle: {
    label: 'Điều phối', anchor: 'function tick(dt)', range: [1, 18],
    description: 'Bộ mô phỏng kiểm tra trạng thái chạy và điều phối bước tiếp theo của robot, băng tải và tay đẩy.',
  },
  feed: {
    label: 'Cấp vật', anchor: 'state.beltItems.push(item);', range: [14, 1],
    description: 'Vật được cấp vào băng khi còn đủ khoảng trống. Bộ đếm chờ giảm sau mỗi lần cấp.',
  },
  vision: {
    label: 'Camera', anchor: 'const reading = frame ? analyzeCameraFrame(frame) : item;', range: [3, 12], emphasis: 3,
    description: 'Camera đọc ảnh, kiểm tra loại sản phẩm và chốt số xung encoder ở thời điểm nhận dạng.',
  },
  gate: {
    label: 'Qua chốt', anchor: 'const distance = motion.travel * progress;', range: [5, 11], emphasis: 4,
    description: 'Chốt mở cho cả nhóm. Các vật dùng chung quãng đường dịch chuyển trên băng gắp.',
  },
  plan: {
    label: 'Quỹ đạo đón', anchor: 'let next = planProduct(baseSpeed, settings, conveyorSpeed);', range: [10, 7],
    description: 'Bộ lập quỹ đạo dùng tọa độ từ camera, xung encoder và tốc độ băng để tìm đường đến vật.',
  },
  tracking: {
    label: 'Đồng tốc', anchor: 'const q = inverseKinematics(conveyorPose(speed, t, plan.source), trackingStart, elbow);', range: [8, 8], emphasis: 2,
    description: 'Khi bám vật, động học ngược dùng vị trí vật trên băng tại thời điểm đang xét để tính góc khớp.',
  },
  pick: {
    label: 'Gắp vật', anchor: 'const aligned = state.captureError < 0.004', range: [5, 13], emphasis: 2,
    description: 'Giác hút giữ vật sau khi sai số vị trí, vận tốc và góc nằm trong giới hạn kiểm tra.',
  },
  place: {
    label: 'Đặt vào khay', anchor: 'state.bins[state.camera.color] += 1;', range: [8, 8],
    description: 'Robot nhả vật, kiểm tra vị trí và hướng đặt rồi cập nhật bộ đếm của khay nhận.',
  },
  reject: {
    label: 'Loại vật lỗi', anchor: 'state.rejectPusher = outward * (1 - inward);', range: [5, 12], emphasis: 5,
    description: 'Tay đẩy thực hiện hành trình ra và về, đưa vật lỗi xuống khay riêng.',
  },
  manual: {
    label: 'Chạy tay', anchor: 'state.jogging = true;', range: [5, 8], emphasis: 2,
    description: 'Lệnh chạy tay hợp lệ cập nhật góc khớp và tọa độ đầu gắp, với vận tốc bằng không tại tư thế mới.',
  },
  safety: {
    label: 'Liên động', anchor: 'state.fault = { kind, message, time: state.elapsed };', range: [5, 5], emphasis: 4,
    description: 'Khi phát hiện sự cố, bộ điều khiển dừng mô phỏng và lưu nguyên nhân cùng mốc thời gian.',
  },
};

const singleGate = {
  anchor: 'item.x = startX + (BUFFER_RELEASE_X - startX) * stroke;', range: [5, 10], emphasis: 2,
  description: 'Cảm biến xác nhận vật tại chốt, rồi cơ cấu cấp đưa từng vật sang băng gắp.',
};

const movementStages = {
  transit: 'plan', approach: 'plan', tracking: 'tracking', lift: 'pick',
  transfer: 'pick', lower: 'place', release: 'place', retreat: 'place',
};

function recentScan(state) {
  const cameraEncoder = state.camera?.encoder;
  return Boolean(state.camera?.frame) && !state.camera.pickEncoder && Number.isFinite(cameraEncoder)
    && state.encoder >= cameraEncoder && state.encoder - cameraEncoder <= 150;
}

export function selectCodeStage(state) {
  if (state.fault) return 'safety';
  if (state.jogging) return 'manual';
  if (state.batchComplete || state.phase === 'ready') return 'idle';
  if (state.phase === 'bypass' || state.rejectPusher > 0) return 'reject';
  if (state.overfeedPhase === 'releasing' || state.bufferFeedPhase === 'pushing') return 'gate';
  if (Object.hasOwn(movementStages, state.phase)) return movementStages[state.phase];
  if (state.phase === 'feeding') return recentScan(state) ? 'vision' : 'feed';
  return 'idle';
}

export function buildCodeSnippets(source) {
  const content = source.split(/\r?\n/u);
  const snippets = {};
  for (const [id, stage] of Object.entries({ ...stages, singleGate })) {
    const anchor = content.findIndex((line) => line.trimStart().startsWith(stage.anchor));
    if (anchor < 0) continue;
    const start = Math.max(0, anchor - stage.range[0]);
    const end = Math.min(content.length, anchor + stage.range[1] + 1);
    const lines = content.slice(start, end).map((text, index) => {
      const offset = start + index;
      return { number: offset + 1, text, highlighted: offset >= anchor && offset < anchor + (stage.emphasis ?? 1) };
    });
    snippets[id] = { anchorLine: anchor + 1, lines };
  }
  return snippets;
}

const formats = [0, 1, 2, 3].map((digits) => new Intl.NumberFormat('vi-VN', {
  minimumFractionDigits: digits, maximumFractionDigits: digits,
}));

function format(value, digits) {
  return Number.isFinite(value) ? formats[digits].format(value) : '—';
}

function phaseText(state, stage, phaseLabel) {
  if (state.fault) return `Liên động · ${state.fault.message ?? 'Đã dừng mô phỏng'}`;
  if (state.jogging) return 'Chạy tay';
  if (state.batchComplete) return 'Đã xong lô';
  if (state.phase === 'ready') return 'Sẵn sàng';
  const label = stage === 'gate' || stage === 'vision' || stage === 'reject'
    ? stages[stage].label : phaseLabel || stages[stage].label;
  return state.running ? label : `Tạm dừng · ${label}`;
}

function write(element, text) {
  if (element.textContent !== text) element.textContent = text;
}

export function createCodeProgressPanel() {
  const $ = (id) => document.getElementById('code-' + id);
  const status = $('phase');
  const time = $('time');
  const part = $('part');
  const encoder = $('encoder');
  const encoderLabel = $('encoder-label');
  const pose = $('pose');
  const capture = $('capture');
  const progress = $('progress-bar');
  const progressText = $('cycle-progress');
  const stageList = $('stages');
  const follow = $('follow');
  const sourceLabel = $('source-label');
  const source = $('source');
  const code = $('lines');
  const description = $('description');
  const events = $('events');
  const buttons = {};
  let snippets;
  let sourceStatus = 'idle';
  let current = 'idle';
  let selected = 'idle';
  let currentSingle = false;
  let selectedSingle = false;
  let renderedSource;
  let previousEvents = [];

  function renderSource() {
    const key = selectedSingle ? 'singleGate' : selected;
    write(description, selectedSingle ? singleGate.description : stages[selected].description);
    const revision = `${sourceStatus}:${key}`;
    if (revision === renderedSource) return;
    renderedSource = revision;

    const snippet = snippets?.[key];
    write(sourceLabel, snippet ? `simulation.mjs · dòng ${snippet.anchorLine}` : 'simulation.mjs');
    if (!snippet) {
      const message = sourceStatus === 'error' ? 'Không đọc được tệp simulation.mjs.'
        : sourceStatus === 'ready' ? 'Không tìm thấy đoạn mã của giai đoạn này.' : 'Đang tải mã nguồn…';
      write(code, message);
      return;
    }

    const fragment = document.createDocumentFragment();
    for (const { number, text, highlighted } of snippet.lines) {
      const row = document.createElement('span');
      row.className = highlighted ? 'trace-code-line is-highlighted' : 'trace-code-line';
      const lineNumber = document.createElement('span');
      lineNumber.className = 'trace-code-number';
      lineNumber.setAttribute('aria-hidden', 'true');
      lineNumber.textContent = String(number);
      const sourceText = document.createElement('span');
      sourceText.className = 'trace-code-text';
      sourceText.textContent = text || ' ';
      row.append(lineNumber, sourceText);
      fragment.append(row);
    }
    code.replaceChildren(fragment);
    source.scrollTop = 0;
    source.scrollLeft = 0;
  }

  async function loadSource() {
    sourceStatus = 'loading';
    try {
      const result = await fetch(new URL('./simulation.mjs', import.meta.url), { cache: 'no-cache' });
      if (!result.ok) throw new Error('Could not load simulation.mjs');
      snippets = buildCodeSnippets(await result.text());
      sourceStatus = Object.keys(snippets).length ? 'ready' : 'error';
    } catch {
      sourceStatus = 'error';
    }
    renderSource();
  }

  function renderSelection() {
    for (const [key, button] of Object.entries(buttons)) {
      button.classList.toggle('is-current', key === current);
      button.setAttribute('aria-pressed', String(key === selected));
      if (key === current) button.setAttribute('aria-current', 'step');
      else button.removeAttribute('aria-current');
    }
    renderSource();
  }

  function selectStage(key) {
    selected = key;
    selectedSingle = key === 'gate' && currentSingle;
  }

  const controls = document.createDocumentFragment();
  for (const [key, stage] of Object.entries(stages)) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'trace-stage';
    button.textContent = stage.label;
    button.addEventListener('click', () => {
      follow.checked = false;
      selectStage(key);
      renderSelection();
    });
    buttons[key] = button;
    controls.append(button);
  }
  stageList.replaceChildren(controls);

  follow.addEventListener('change', () => {
    if (!follow.checked) return;
    selectStage(current);
    renderSelection();
  });

  function renderEvents(log) {
    const recent = log?.slice(-6).reverse() ?? [];
    if (recent.length === previousEvents.length && recent.every((event, i) => event === previousEvents[i])) return;
    previousEvents = recent;
    const fragment = document.createDocumentFragment();
    for (const event of recent) {
      const row = document.createElement('li');
      row.dataset.level = event.level ?? 'info';
      if (event.level === 'error') row.className = 'danger-event';
      const stamp = document.createElement('time');
      stamp.textContent = `${format(event.time, 2)} s`;
      const message = document.createElement('span');
      message.textContent = event.message;
      row.append(stamp, message);
      fragment.append(row);
    }
    events.replaceChildren(fragment);
  }

  function render(state, { phaseLabel, notice } = {}) {
    if (sourceStatus === 'idle') void loadSource();
    const nextStage = selectCodeStage(state);
    const inGroup = ['filling', 'releasing', 'sorting'].includes(state.overfeedPhase);
    const nextSingle = state.feedMode === 'buffered' && !inGroup;
    const selectionChanged = current !== nextStage || currentSingle !== nextSingle || renderedSource === undefined;
    current = nextStage;
    currentSingle = nextSingle;
    if (follow.checked) selectStage(current);
    if (selectionChanged) renderSelection();

    write(status, phaseText(state, current, phaseLabel));
    const title = notice || '';
    if (status.title !== title) status.title = title;
    write(time, `${format(state.elapsed, 2)} s`);
    const object = state.object;
    write(part, object?.id != null && object.visible !== false && object.status !== 'idle'
      && !state.jogging && state.phase !== 'ready' ? `#${object.id}` : '—');
    const usingPickEncoder = Number.isFinite(state.pickEncoder)
      && (state.overfeedPhase === 'releasing' || state.overfeedPhase === 'sorting');
    if (encoderLabel) write(encoderLabel, usingPickEncoder ? 'Encoder băng gắp' : 'Encoder băng cấp');
    write(encoder, `${format(usingPickEncoder ? state.pickEncoder : state.encoder, 0)} xung`);
    const tcp = state.tcp;
    const xyz = [0, 1, 2].map((axis) => format(tcp?.[axis] * 1000, 1));
    write(pose, `${xyz.join(' / ')} mm · ${format(tcp?.[3] * 180 / Math.PI, 1)}°`);
    write(capture, Number.isFinite(state.captureError) ? `${format(state.captureError * 1000, 3)} mm` : '—');
    const duration = Number.isFinite(state.duration) && state.duration > 0 ? state.duration : 0;
    const cycleTime = duration && Number.isFinite(state.time) ? Math.max(0, Math.min(duration, state.time)) : 0;
    const fraction = state.batchComplete ? 1 : duration && !state.jogging ? cycleTime / duration : 0;
    if (progress.value !== fraction) progress.value = fraction;
    write(progressText, state.batchComplete ? 'Hoàn tất lô' : state.jogging ? 'Chạy tay'
      : duration ? `${format(cycleTime, 2)} / ${format(duration, 2)} s` : 'Chờ bắt đầu chu kỳ');
    renderEvents(state.events);
  }

  return { render };
}
