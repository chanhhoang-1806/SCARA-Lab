import { sortingTrays } from './vision.mjs';

const degrees = angle => angle * 180 / Math.PI;
const number = (value, digits = 1) => Number.isFinite(value) ? value.toLocaleString('vi-VN',
  { minimumFractionDigits: digits, maximumFractionDigits: digits }) : '—';

export function createVisionPanel({ onConfigure }) {
  const $ = id => document.getElementById(id);
  const canvas = $('vision-canvas');
  const context = canvas.getContext('2d');
  const buffer = document.createElement('canvas');
  const pixels = buffer.getContext('2d');
  let lastFrame = null, latest = null;
  const write = (id, value) => { if ($(id).textContent !== value) $(id).textContent = value; };
  $('vision-enabled').addEventListener('change', event => onConfigure({ visionEnabled: event.target.checked }));
  $('vision-shape').addEventListener('change', event => onConfigure({ visionShape: event.target.value }));
  $('vision-new-lot').addEventListener('click', () => onConfigure({ visionSeed: ((latest?.visionSeed ?? 137) + 7919) >>> 0 }));

  function draw(camera) {
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = '#182732'; context.fillRect(0, 0, canvas.width, canvas.height);
    if (!camera?.frame) {
      context.fillStyle = '#c7dce6'; context.font = '22px system-ui'; context.textAlign = 'center';
      context.fillText('Bật nhận dạng để xem ảnh', canvas.width / 2, canvas.height / 2);
      return;
    }
    const frame = camera.frame;
    buffer.width = frame.width; buffer.height = frame.height;
    pixels.putImageData(new ImageData(frame.data, frame.width, frame.height), 0, 0);
    context.imageSmoothingEnabled = false;
    context.drawImage(buffer, 0, 0, canvas.width, canvas.height);
    if (!camera.bounds) return;
    const c = frame.calibration;
    const x = (camera.x - c.minX) / (c.maxX - c.minX) * canvas.width;
    const y = (c.maxY - camera.y) / (c.maxY - c.minY) * canvas.height;
    const sx = canvas.width / frame.width, sy = canvas.height / frame.height;
    context.strokeStyle = '#c7fff2'; context.lineWidth = 2;
    context.setLineDash([8, 6]);
    const [x0, y0, x1, y1] = camera.bounds;
    context.strokeRect((x0 - 5) * sx, (y0 - 5) * sy, (x1 - x0 + 10) * sx, (y1 - y0 + 10) * sy);
    context.setLineDash([]);
    context.strokeStyle = '#ffffff';
    context.beginPath(); context.moveTo(x - 11, y); context.lineTo(x + 11, y);
    context.moveTo(x, y - 11); context.lineTo(x, y + 11); context.stroke();
    const ex = x + Math.cos(camera.yaw) * 85, ey = y - Math.sin(camera.yaw) * 85;
    context.strokeStyle = '#fff1ad'; context.lineWidth = 3;
    context.beginPath(); context.moveTo(x, y); context.lineTo(ex, ey);
    context.moveTo(ex - 14 * Math.cos(camera.yaw - .4), ey + 14 * Math.sin(camera.yaw - .4));
    context.lineTo(ex, ey); context.lineTo(ex - 14 * Math.cos(camera.yaw + .4), ey + 14 * Math.sin(camera.yaw + .4));
    context.stroke();
    context.fillStyle = '#102332dd'; context.fillRect(16, 16, 290, 38);
    context.fillStyle = '#e8fcff'; context.font = '600 19px Consolas, monospace'; context.textAlign = 'left';
    context.fillText('TOP VIEW / RGB / ' + frame.width + 'x' + frame.height, 28, 42);
    context.fillStyle = '#d4e8ef'; context.font = '20px Consolas, monospace';
    context.fillText('X+', canvas.width - 58, canvas.height - 20); context.fillText('Y+', 18, 86);
  }

  function render(state, ready) {
    latest = state;
    const enabled = state.visionEnabled;
    $('vision-enabled').checked = enabled;
    $('vision-enabled').disabled = !ready;
    $('vision-shape').value = state.visionShape;
    $('vision-shape').disabled = !ready || !enabled;
    $('vision-new-lot').disabled = !ready || !enabled;
    const camera = enabled ? state.camera : null;
    if (lastFrame !== camera?.frame) { lastFrame = camera?.frame; draw(camera); }
    const accepted = camera?.accepted;
    $('vision-status').dataset.state = !camera ? 'off' : accepted ? 'accepted' : 'rejected';
    write('vision-status', !enabled ? 'Gắp cơ bản' : !camera ? 'Chờ nhận dạng' : accepted ? 'Đã nhận dạng' : 'Sản phẩm lỗi');
    write('vision-shape-name', camera ? (camera.shape === 'l' ? 'Chữ L' : 'Chữ nhật') : '—');
    write('vision-center', camera ? number(1000 * camera.x) + ' / ' + number(1000 * camera.y) + ' mm' : '—');
    write('vision-angle', camera ? number(degrees(camera.yaw)) + '°' : '—');
    write('vision-color', camera ? (camera.color === 'cyan' ? 'Xanh' : 'Cam') : '—');
    write('vision-destination', accepted ? sortingTrays[camera.color].name : '—');
    write('vision-wrist', number(degrees(state.q[3])) + '°');
    write('vision-tcp-yaw', number(degrees(state.tcp[3])) + '°');
    write('vision-place-error', state.placementError ? number(degrees(state.placementError.yaw), 2) + '°' : '—');
    write('vision-bin-a', String(state.bins.cyan)); write('vision-bin-b', String(state.bins.orange));
    write('vision-frame-caption', enabled ? (state.liveFeed ? 'Ảnh tại điểm quét' : 'Ảnh đầu chu kỳ ' + state.cycle)
      + ' · góc vàng là hướng vật nhận dạng' : 'Ảnh camera giả lập');
    write('vision-motion', !enabled ? 'Bật nhận dạng ở trạng thái sẵn sàng.'
      : !camera ? 'Camera sẽ nhận dạng vật khi đi qua điểm quét.'
        : !accepted ? 'Robot bỏ qua vật lỗi để băng tải đưa vật tới đầu ra.'
        : state.vacuumOn ? 'q4 đang căn hướng vật về 0° trước khi hạ vào khay.'
          : state.object.status === 'placed' ? 'Đã kiểm tra vị trí và góc đặt trong khay.'
            : 'Tâm và góc từ ảnh được dùng để lập quỹ đạo gắp.');
  }
  draw(null);
  return { render };
}
