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
  encoder: {
    label: 'Tính vị trí vật', anchor: 'const measuredX = x === undefined', range: [7, 5], emphasis: 2,
    description: 'Hệ thống dùng số xung encoder và vị trí đã đo để cập nhật vị trí vật trên băng.',
  },
  plan: {
    label: 'Quỹ đạo đón', anchor: 'let next = planProduct(baseSpeed, settings, conveyorSpeed);', range: [10, 7],
    description: 'Bộ lập quỹ đạo dùng tọa độ từ camera, xung encoder và tốc độ băng để tìm đường đến vật.',
  },
  control: {
    label: 'Điều khiển robot', anchor: 'const effort = control(state.q, state.dq, integral, ref, state.mode, h,', range: [2, 12], emphasis: 3,
    description: 'Bộ điều khiển tính lực và mô-men từ trạng thái hiện tại và quỹ đạo tham chiếu.',
  },
  approach: {
    label: 'Tiếp cận vật', anchor: "if (state.phase === 'approach') traceCodeStep('approach');", range: [4, 6],
    description: 'Mẫu quỹ đạo đưa đầu gắp đến vật. Bộ mô phỏng ghi mốc khi vào pha tiếp cận.',
  },
  tracking: {
    label: 'Đồng tốc', anchor: 'const q = inverseKinematics(conveyorPose(speed, t, plan.source), trackingStart, elbow);', range: [8, 8], emphasis: 2,
    description: 'Khi bám vật, động học ngược dùng vị trí vật trên băng tại thời điểm đang xét để tính góc khớp.',
  },
  pick: {
    label: 'Gắp vật', anchor: 'const aligned = state.captureError < 0.004', range: [5, 13], emphasis: 2,
    description: 'Giác hút giữ vật sau khi sai số vị trí, vận tốc và góc nằm trong giới hạn kiểm tra.',
  },
  transfer: {
    label: 'Chuyển đến khay', anchor: "if (state.phase === 'transfer' && state.vacuumOn) traceCodeStep('transfer');", range: [5, 6],
    description: 'Bộ mô phỏng ghi mốc chuyển đến khay khi tay gắp vẫn đang giữ vật.',
  },
  place: {
    label: 'Đặt vào khay', anchor: 'state.placed += 1;', range: [12, 6], emphasis: 2,
    description: 'Robot nhả vật, kiểm tra vị trí và hướng đặt rồi cập nhật bộ đếm của khay nhận.',
  },
  retreat: {
    label: 'Về vị trí chờ', anchor: "if (state.phase === 'retreat') traceCodeStep('retreat');", range: [7, 6],
    description: 'Bộ mô phỏng chuyển sang pha thu tay theo quỹ đạo trở về vị trí chờ.',
  },
  finish: {
    label: 'Hoàn tất', anchor: 'state.batchComplete = true;', range: [8, 8], emphasis: 2,
    description: 'Khi tay đã về tư thế chờ và băng tải đã hết vật, mô phỏng kết thúc lượt chạy.',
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
  transit: 'approach', approach: 'approach', tracking: 'tracking', lift: 'pick',
  transfer: 'pick', lower: 'place', release: 'place', retreat: 'retreat',
};

function recentScan(state) {
  const cameraEncoder = state.camera?.encoder;
  return Boolean(state.camera?.frame) && !state.camera.pickEncoder && Number.isFinite(cameraEncoder)
    && state.encoder >= cameraEncoder && state.encoder - cameraEncoder <= 150;
}

export function selectCodeStage(state) {
  if (state.fault) return 'safety';
  if (state.jogging) return 'manual';
  const trace = state.codeCycle;
  const latest = trace?.steps?.at(-1)?.stage;
  if (Object.hasOwn(stages, latest) && (trace.status === 'running' || state.elapsed === trace.finishedAt)) return latest;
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
  const sourceMode = $('source-mode');
  const sourceLabel = $('source-label');
  const source = $('source');
  const code = $('lines');
  const description = $('description');
  const events = $('events');
  const timeline = $('cycle-steps');
  const timelineStatus = $('cycle-trace-status');
  const previousStep = $('prev-step');
  const nextStep = $('next-step');
  const buttons = {};
  let snippets;
  let sourceLines = [];
  let fullRows;
  let highlightedRows = [];
  let displayedMode;
  let sourceStatus = 'idle';
  let current = 'idle';
  let selected = 'idle';
  let currentSingle = false;
  let selectedSingle = false;
  let renderedSource;
  let previousEvents = [];
  let currentTrace;
  let timelineButtons = [];
  let selectedStepIndex = -1;
  let visibleStepIndex = -1;

  function codeRow(number, text) {
    const row = document.createElement('span');
    row.className = 'trace-code-line';
    const lineNumber = document.createElement('span');
    lineNumber.className = 'trace-code-number';
    lineNumber.setAttribute('aria-hidden', 'true');
    lineNumber.textContent = String(number);
    const sourceText = document.createElement('span');
    sourceText.className = 'trace-code-text';
    sourceText.textContent = text || ' ';
    row.append(lineNumber, sourceText);
    return row;
  }

  function renderSource() {
    const key = selectedSingle ? 'singleGate' : selected;
    const mode = sourceMode?.value === 'excerpt' ? 'excerpt' : 'full';
    write(description, selectedSingle ? singleGate.description : stages[selected].description);
    const revision = `${sourceStatus}:${mode}:${key}`;
    if (revision === renderedSource) return;
    renderedSource = revision;

    const snippet = snippets?.[key];
    write(sourceLabel, snippet ? `simulation.mjs · dòng ${snippet.anchorLine} / ${sourceLines.length}` : 'simulation.mjs');
    if (sourceStatus !== 'ready' || (mode === 'excerpt' && !snippet)) {
      const message = sourceStatus === 'error' ? 'Không đọc được tệp simulation.mjs.'
        : sourceStatus === 'ready' ? 'Không tìm thấy đoạn mã của giai đoạn này.' : 'Đang tải mã nguồn…';
      write(code, message);
      displayedMode = undefined;
      return;
    }

    for (const row of highlightedRows) row.classList.remove('is-highlighted');
    const marked = snippet?.lines.filter((line) => line.highlighted) ?? [];
    if (mode === 'full') {
      fullRows ??= sourceLines.map((text, index) => codeRow(index + 1, text));
      if (displayedMode !== mode) code.replaceChildren(...fullRows);
      highlightedRows = marked.map((line) => fullRows[line.number - 1]);
      const anchor = highlightedRows[0];
      if (anchor && source.clientHeight > 0) {
        const viewportTop = source.getBoundingClientRect().top;
        source.scrollTop += anchor.getBoundingClientRect().top - viewportTop - source.clientHeight * 0.28;
      }
    } else {
      const rows = snippet.lines.map(({ number, text }) => codeRow(number, text));
      code.replaceChildren(...rows);
      highlightedRows = marked.map((line) => rows[line.number - snippet.lines[0].number]);
      source.scrollTop = 0;
    }
    for (const row of highlightedRows) row.classList.add('is-highlighted');
    displayedMode = mode;
  }

  async function loadSource() {
    sourceStatus = 'loading';
    try {
      const result = await fetch(new URL('./simulation.mjs', import.meta.url), { cache: 'no-cache' });
      if (!result.ok) throw new Error('Could not load simulation.mjs');
      const text = await result.text();
      sourceLines = text.split(/\r?\n/u);
      snippets = buildCodeSnippets(text);
      sourceStatus = text ? 'ready' : 'error';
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

  function renderTimelineSelection() {
    const index = follow.checked ? timelineButtons.length - 1 : selectedStepIndex;
    if (index !== visibleStepIndex) {
      const before = timelineButtons[visibleStepIndex];
      if (before) {
        before.removeAttribute('aria-current');
        before.setAttribute('aria-pressed', 'false');
      }
      const active = timelineButtons[index];
      if (active) {
        active.setAttribute('aria-current', 'step');
        active.setAttribute('aria-pressed', 'true');
      }
      visibleStepIndex = index;
    }
    if (previousStep) previousStep.disabled = timelineButtons.length === 0 || index === 0;
    if (nextStep) nextStep.disabled = timelineButtons.length === 0 || index === timelineButtons.length - 1;
  }

  function selectTimelineStep(index) {
    const step = currentTrace?.steps[index];
    if (!step || !Object.hasOwn(stages, step.stage)) return;
    follow.checked = false;
    selectedStepIndex = index;
    selectStage(step.stage);
    if (step.stage === 'gate') selectedSingle = true;
    renderSelection();
    renderTimelineSelection();
  }

  function syncTimeline(trace, running) {
    if (!timeline || !timelineStatus) return;
    if (trace !== currentTrace) {
      currentTrace = trace;
      timelineButtons = [];
      visibleStepIndex = selectedStepIndex = -1;
      timeline.replaceChildren();
      if (trace) follow.checked = true;
    }
    if (!trace?.steps.length && !timeline.firstElementChild) {
      const item = document.createElement('li');
      item.className = 'event-placeholder';
      item.textContent = 'Bấm Chạy 1 chu kỳ để ghi lại các bước.';
      timeline.append(item);
    }
    if (trace?.steps.length > timelineButtons.length) {
      if (timelineButtons.length === 0) timeline.replaceChildren();
      for (let index = timelineButtons.length; index < trace.steps.length; index += 1) {
        const step = trace.steps[index];
        const item = document.createElement('li');
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'trace-cycle-step';
        button.setAttribute('aria-pressed', 'false');
        const title = document.createElement('span');
        title.textContent = `${index + 1}. ${stages[step.stage]?.label ?? step.stage}`;
        const stamp = document.createElement('time');
        stamp.textContent = `${format(step.time, 3)} s`;
        button.append(title, stamp);
        button.addEventListener('click', () => selectTimelineStep(index));
        item.append(button);
        timeline.append(item);
        timelineButtons.push(button);
      }
    }
    const total = trace ? trace.steps.length : 0;
    let summary = 'Chưa ghi chu kỳ.';
    if (trace?.status === 'complete') {
      summary = `${total} mốc · Hoàn tất sau ${format(trace.finishedAt - trace.startedAt, 3)} s.`;
      if (Number.isFinite(trace.motionDuration)) summary += ` Tay gắp ${format(trace.motionDuration, 2)} s.`;
    } else if (trace?.status === 'failed') {
      summary = `${total} mốc · ${trace.message || 'Chu kỳ kết thúc sớm.'}`;
    } else if (trace) {
      summary = `${total} mốc · ${running ? 'Đang ghi một chu kỳ.' : 'Đã tạm dừng.'}`;
    }
    write(timelineStatus, summary);
    renderTimelineSelection();
  }

  const controls = document.createDocumentFragment();
  for (const [key, stage] of Object.entries(stages)) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'trace-stage';
    button.textContent = stage.label;
    button.addEventListener('click', () => {
      follow.checked = false;
      selectedStepIndex = -1;
      selectStage(key);
      renderSelection();
      renderTimelineSelection();
    });
    buttons[key] = button;
    controls.append(button);
  }
  stageList.replaceChildren(controls);

  follow.addEventListener('change', () => {
    selectedStepIndex = follow.checked ? -1 : visibleStepIndex;
    if (follow.checked) {
      selectStage(current);
      renderSelection();
    }
    renderTimelineSelection();
  });
  sourceMode?.addEventListener('change', renderSource);
  previousStep?.addEventListener('click', () => {
    selectTimelineStep(visibleStepIndex < 0 ? timelineButtons.length - 1 : visibleStepIndex - 1);
  });
  nextStep?.addEventListener('click', () => selectTimelineStep(visibleStepIndex + 1));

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
    const newTrace = state.codeCycle !== currentTrace;
    syncTimeline(state.codeCycle, state.running);
    const nextStage = selectCodeStage(state);
    const inGroup = ['filling', 'releasing', 'sorting'].includes(state.overfeedPhase);
    const nextSingle = state.feedMode === 'buffered' && !inGroup;
    const selectionChanged = newTrace || current !== nextStage || currentSingle !== nextSingle || renderedSource === undefined;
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
