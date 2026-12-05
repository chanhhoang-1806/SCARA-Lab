import { inverseKinematics } from './simulation.mjs';

const storageKey = 'scara-teaching-v1';
const scale = [1000, 1000, 1000, 180 / Math.PI];
const samplePoints = {
  P001: [0.28, -0.13, 0.22, 0],
  P002: [0.31, 0.145, 0.215, 0],
  P003: [0.31, 0.145, 0.128, 0],
  P004: [0.19, -0.19, 0.215, 0],
  P005: [0.19, -0.19, 0.125, 0],
};
const pointNamePattern = /^P\d{3,}$/;
const format = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });
const formatCoordinate = (value) => format.format(Math.abs(value) < 0.005 ? 0 : value);
const readNumber = (value) => Number(value.replace(',', '.'));
const validPose = (pose) => Array.isArray(pose) && pose.length === 4 && [...pose].every(Number.isFinite);
const sampleSource = ([home, abovePick, pick, aboveTray, tray]) => [
  '# Diễn tập đường đi qua các điểm gắp–đặt',
  '# Tư thế chờ và tiếp cận băng tải',
  'MOVJ ' + home + ' V=50',
  'MOVJ ' + abovePick + ' V=60',
  '# Hạ xuống điểm gắp, chờ rồi nâng lên',
  'MOVJ ' + pick + ' V=25',
  'WAIT 0.30',
  'MOVJ ' + abovePick + ' V=35',
  '# Chuyển tới khay, hạ xuống điểm đặt',
  'MOVJ ' + aboveTray + ' V=55',
  'MOVJ ' + tray + ' V=25',
  'WAIT 0.20',
  '# Nâng lên và quay về điểm chờ',
  'MOVJ ' + aboveTray + ' V=35',
  'MOVJ ' + home + ' V=55',
  'END',
].join('\n');

function lineError(line, message) {
  const error = new SyntaxError('Dòng ' + line + ' · ' + message);
  error.line = line;
  return error;
}

export function parseTeachProgram(source, points = {}) {
  const commands = [];
  const lines = source.split(/\r?\n/);
  for (const [index, text] of lines.entries()) {
    const line = index + 1;
    const code = text.split('#', 1)[0].trim().toUpperCase();
    if (!code) continue;
    if (commands.at(-1)?.kind === 'end') throw lineError(line, 'Lệnh phải đặt trước END.');

    const move = /^MOVJ\s+(P\d{3,})(?:\s+VJ?\s*=\s*([+-]?(?:\d+(?:[.,]\d+)?|[.,]\d+)))?$/.exec(code);
    const wait = /^WAIT\s+([+-]?(?:\d+(?:[.,]\d+)?|[.,]\d+))$/.exec(code);
    if (move) {
      const point = move[1];
      const speed = move[2] ? readNumber(move[2]) : 50;
      if (!Object.hasOwn(points, point) || !validPose(points[point])) throw lineError(line, 'Chưa lưu điểm ' + point + '.');
      if (speed < 1 || speed > 100) throw lineError(line, 'Tốc độ V phải từ 1 đến 100%.');
      commands.push({ kind: 'move', line, point, pose: [...points[point]], speed });
    } else if (wait) {
      const seconds = readNumber(wait[1]);
      if (!Number.isFinite(seconds) || seconds < 0) throw lineError(line, 'Thời gian WAIT phải là số giây từ 0 trở lên.');
      commands.push({ kind: 'wait', line, seconds });
    } else if (code === 'END') {
      commands.push({ kind: 'end', line });
    } else {
      throw lineError(line, 'Dùng MOVJ P001 V=50, WAIT 0.5 hoặc END.');
    }
  }
  if (!commands.some(({ kind }) => kind !== 'end')) throw lineError(commands[0]?.line ?? 1, 'Hãy thêm ít nhất một lệnh MOVJ hoặc WAIT.');
  return commands;
}

function loadSaved() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (saved && typeof saved.source === 'string' && saved.points && typeof saved.points === 'object') {
      const points = Object.fromEntries(Object.entries(saved.points).filter(([name, pose]) => pointNamePattern.test(name) && validPose(pose)));
      return { points, source: saved.source, next: saved.next, loop: saved.loop === true };
    }
  } catch {
    // Teaching works for the current page even when the browser blocks local storage.
  }
  const ids = Object.keys(samplePoints);
  return { points: { ...samplePoints }, source: sampleSource(ids), next: ids.length + 1, loop: false };
}

function showText(node, text) {
  if (node.textContent !== text) node.textContent = text;
}

export function createTeachingPanel({ sim, onRefresh, onJog }) {
  const $ = (id) => document.getElementById('teach-' + id);
  const currentTcp = $('tcp');
  const form = $('point-form');
  const fields = ['x', 'y', 'z', 'yaw'].map($);
  const capture = $('capture');
  const save = $('save-point');
  const add = $('new-point');
  const go = $('go-point');
  const remove = $('remove');
  const jog = $('manual-link');
  const pointTable = $('points');
  const pointStatus = $('point-status');
  const source = $('source');
  const run = $('run');
  const step = $('step');
  const pause = $('pause');
  const stop = $('stop');
  const restore = $('reset-program');
  const loop = $('loop');
  const programStatus = $('program-status');
  const activeLine = $('active-line');
  const codeLines = $('lines');
  const saved = loadSaved();
  let points = saved.points;
  let nextId = Math.max(Number.isSafeInteger(saved.next) && saved.next > 0 ? saved.next : 1,
    ...Object.keys(points).map((id) => Number(id.slice(1)) + 1).filter(Number.isSafeInteger));
  let selected = null;
  let session = null;
  let shownLine = null;
  source.value = saved.source;
  loop.checked = saved.loop;

  function persist() {
    try {
      localStorage.setItem(storageKey, JSON.stringify({ points, source: source.value, next: nextId, loop: loop.checked }));
    } catch {
      // Current edits remain available in this page.
    }
  }

  function writeStatus(node, message, state = '') {
    showText(node, message);
    node.dataset.state = state;
  }

  function manualReady() {
    const { running, fault, vacuumOn, liveFeed, phase, teaching } = sim.state;
    return !teaching && !running && !fault && !vacuumOn && sim.state.codeCycle?.status !== 'running'
      && (!liveFeed || phase === 'feeding')
      && (phase === 'ready' || phase === 'feeding');
  }

  function putPose(pose) {
    fields.forEach((field, index) => { field.value = Number((pose[index] * scale[index]).toFixed(3)); });
  }

  function nextPointName() {
    const id = 'P' + String(nextId).padStart(3, '0');
    nextId += 1;
    return id;
  }

  function renderPoints() {
    const fragment = document.createDocumentFragment();
    for (const [name, pose] of Object.entries(points)) {
      const row = document.createElement('tr');
      row.dataset.selected = String(name === selected);
      const id = document.createElement('td');
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'teach-point-select';
      button.dataset.point = name;
      button.setAttribute('aria-pressed', row.dataset.selected);
      button.textContent = name;
      id.append(button);
      row.append(id);
      for (const [axis, value] of pose.entries()) {
        const cell = document.createElement('td');
        cell.textContent = formatCoordinate(value * scale[axis]);
        row.append(cell);
      }
      fragment.append(row);
    }
    if (!Object.keys(points).length) {
      const row = document.createElement('tr');
      const message = document.createElement('td');
      message.colSpan = 5;
      message.textContent = 'Chưa lưu điểm nào.';
      row.append(message);
      fragment.append(row);
    }
    pointTable.replaceChildren(fragment);
  }

  function storePoint(name, pose) {
    points[name] = [...pose];
    selected = name;
    putPose(pose);
    renderPoints();
    persist();
    writeStatus(pointStatus, 'Đã lưu ' + name + '.', 'success');
  }

  function revealSourceLine() {
    if (!shownLine || codeLines.hidden) return;
    const lineBox = shownLine.getBoundingClientRect();
    const container = codeLines.getBoundingClientRect();
    if (lineBox.top < container.top || lineBox.bottom > container.bottom) {
      codeLines.scrollTop += lineBox.top - container.top;
    }
  }

  function showSourceLine(line, isError = false) {
    if (shownLine) {
      shownLine.classList.remove('is-active', 'is-error');
      shownLine.removeAttribute('aria-current');
    }
    shownLine = line ? codeLines.children[line - 1] : null;
    if (shownLine) {
      shownLine.classList.add(isError ? 'is-error' : 'is-active');
      shownLine.setAttribute('aria-current', 'step');
      revealSourceLine();
    }
    showText(activeLine, line ? 'Dòng ' + line : '—');
  }

  function renderSource() {
    const fragment = document.createDocumentFragment();
    for (const text of source.value.split(/\r?\n/)) {
      const row = document.createElement('li');
      row.textContent = text || ' ';
      fragment.append(row);
    }
    codeLines.replaceChildren(fragment);
    shownLine = null;
    showSourceLine(null);
  }

  function latestEngineMessage(previous, fallback) {
    const latest = sim.state.events.at(-1);
    return latest && latest !== previous ? latest.message : fallback;
  }

  function startSession(settings, status) {
    const previous = sim.state.events.at(-1);
    if (!sim.beginTeaching()) {
      writeStatus(status, latestEngineMessage(previous, 'Tạm dừng dây chuyền và đưa đầu gắp về trạng thái sẵn sàng.'), 'error');
      return false;
    }
    session = settings;
    return true;
  }

  function finish(status, text, state) {
    if (sim.state.teaching) sim.endTeaching();
    session = null;
    writeStatus(status, text, state);
  }

  function setPause() {
    session.paused = true;
    writeStatus(programStatus, 'Đã tạm dừng.');
  }

  function launchNext() {
    const { commands, stepping, looped } = session;
    const command = commands[session.next++];
    if (command?.kind === 'end') showSourceLine(command.line);
    if (!command || command.kind === 'end') {
      if (!looped || stepping) {
        finish(programStatus, 'Đã hoàn thành chương trình.', 'success');
      } else {
        session.next = 0;
      }
      return;
    }

    session.current = command;
    showSourceLine(command.line);
    if (command.kind === 'wait') {
      session.remaining = command.seconds;
      writeStatus(programStatus, 'Dòng ' + command.line + ' · Chờ ' + format.format(command.seconds) + ' giây.');
      return;
    }

    const previous = sim.state.events.at(-1);
    if (!sim.beginTeachingMove(command.pose, command.speed)) {
      showSourceLine(command.line, true);
      finish(programStatus, 'Dòng ' + command.line + ' · ' + latestEngineMessage(previous, 'Không thực hiện được MOVJ.'), 'error');
      return;
    }
    writeStatus(programStatus, 'Dòng ' + command.line + ' · MOVJ đến ' + command.point + '.');
  }

  function runProgram(stepping) {
    if (session?.kind === 'program') {
      if (!session.paused) return;
      session.stepping = stepping;
      session.paused = false;
      writeStatus(programStatus, stepping ? 'Đang chạy một lệnh.' : 'Đang tiếp tục chương trình.');
      if (!session.current) launchNext();
      onRefresh();
      return;
    }

    try {
      const commands = parseTeachProgram(source.value, points);
      if (startSession({ kind: 'program', commands, next: 0, current: null, paused: false, stepping, looped: loop.checked }, programStatus)) launchNext();
    } catch (error) {
      showSourceLine(error.line, true);
      writeStatus(programStatus, error.message, 'error');
    }
    onRefresh();
  }

  pointTable.addEventListener('click', (event) => {
    const id = event.target.closest('button[data-point]')?.dataset.point;
    if (!id || session || sim.state.teaching) return;
    selected = id;
    putPose(points[id]);
    renderPoints();
    writeStatus(pointStatus, 'Đang chọn ' + id + '.');
    onRefresh();
  });

  add.addEventListener('click', () => {
    selected = null;
    putPose(sim.state.tcp);
    renderPoints();
    writeStatus(pointStatus, 'Nhập tọa độ và bấm Lưu tọa độ để thêm điểm.');
    onRefresh();
  });

  capture.addEventListener('click', () => {
    if (!manualReady()) return;
    storePoint(nextPointName(), sim.state.tcp);
    onRefresh();
  });

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (session || sim.state.teaching) return;
    const pose = fields.map((field, axis) => field.valueAsNumber / scale[axis]);
    if (!validPose(pose) || !inverseKinematics(pose, sim.state.q)) {
      writeStatus(pointStatus, 'Tọa độ không hợp lệ hoặc ngoài tầm với cơ khí.', 'error');
      return;
    }
    storePoint(selected ?? nextPointName(), pose);
    onRefresh();
  });

  remove.addEventListener('click', () => {
    if (!selected) return;
    const name = selected;
    delete points[name];
    selected = null;
    putPose(sim.state.tcp);
    renderPoints();
    persist();
    writeStatus(pointStatus, 'Đã xóa ' + name + '.');
    onRefresh();
  });

  go.addEventListener('click', () => {
    if (!selected || !startSession({ kind: 'point', name: selected }, pointStatus)) return;
    const previous = sim.state.events.at(-1);
    if (sim.beginTeachingMove(points[selected], 50)) {
      writeStatus(pointStatus, 'Đang di chuyển đến ' + selected + '.');
    } else {
      finish(pointStatus, latestEngineMessage(previous, 'Không thể đi đến điểm đã chọn.'), 'error');
    }
    onRefresh();
  });

  jog.addEventListener('click', () => onJog());
  run.addEventListener('click', () => runProgram(false));
  step.addEventListener('click', () => runProgram(true));
  pause.addEventListener('click', () => {
    if (session?.kind === 'program' && !session.paused) {
      setPause();
      onRefresh();
    }
  });

  stop.addEventListener('click', () => {
    const status = session?.kind === 'point' ? pointStatus : programStatus;
    finish(status, 'Đã dừng tại tư thế hiện tại.');
    onRefresh();
  });

  source.addEventListener('input', () => {
    renderSource();
    writeStatus(programStatus, '');
    persist();
  });

  loop.addEventListener('change', persist);
  restore.addEventListener('click', () => {
    const ids = Object.values(samplePoints).map((pose) => {
      const match = Object.keys(points).find((name) => points[name].every((value, axis) => Math.abs(value - pose[axis]) < 1e-9));
      if (match) return match;
      const name = nextPointName();
      points[name] = [...pose];
      return name;
    });
    source.value = sampleSource(ids);
    persist();
    renderPoints();
    renderSource();
    writeStatus(programStatus, 'Đã nạp chương trình mẫu.', 'success');
    onRefresh();
  });

  function render() {
    const values = sim.state.tcp.map((value, index) => formatCoordinate(value * scale[index]));
    showText(currentTcp, values.slice(0, 3).join(' / ') + ' mm · ' + values[3] + '°');
    const busy = Boolean(session) || sim.state.teaching;
    const available = manualReady();
    const executingProgram = session?.kind === 'program';
    const switchSource = source.hidden !== executingProgram;
    source.hidden = executingProgram;
    codeLines.hidden = !executingProgram;
    if (switchSource) revealSourceLine();
    const canRun = executingProgram ? session.paused : !busy && available;
    capture.disabled = busy || !available;
    add.disabled = save.disabled = restore.disabled = loop.disabled = busy;
    go.disabled = busy || !available || !selected;
    remove.disabled = busy || !selected;
    jog.disabled = busy;
    fields.forEach((field) => { field.disabled = busy; });
    pointTable.querySelectorAll('button[data-point]').forEach((button) => { button.disabled = busy; });
    source.readOnly = busy;
    showText(run, executingProgram && session.paused ? 'Chạy tiếp' : 'Chạy chương trình');
    run.disabled = step.disabled = !canRun;
    pause.disabled = !executingProgram || session.paused;
    stop.disabled = !busy;
  }

  function tick(dt) {
    if (!session) return false;
    if (sim.state.fault || !sim.state.teaching) {
      const status = session.kind === 'point' ? pointStatus : programStatus;
      finish(status, sim.state.fault?.message ?? 'Teaching đã ngừng.', 'error');
      return true;
    }
    if (session.paused || !Number.isFinite(dt) || dt <= 0) return false;

    if (session.kind === 'point') {
      const moved = sim.tickTeaching(dt);
      if (sim.state.teachingMoving) return moved;
      finish(pointStatus, 'Đã đến ' + session.name + '.', 'success');
      return true;
    }

    const current = session.current;
    if (!current) {
      launchNext();
      return true;
    }
    if (current.kind === 'move') {
      const moved = sim.tickTeaching(dt);
      if (sim.state.teachingMoving) return moved;
    } else {
      session.remaining -= dt;
      if (session.remaining > 0) return false;
    }

    session.current = null;
    if (session.stepping) setPause();
    return true;
  }

  putPose(sim.state.tcp);
  renderPoints();
  renderSource();
  render();
  return { render, tick };
}
