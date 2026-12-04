const PI = Math.PI;
const wrap = angle => Math.atan2(Math.sin(angle), Math.cos(angle));

export const cameraScanX = 0.530;
export const workpieceFeedX = cameraScanX + 0.008;
export const cameraCalibration = Object.freeze({
  width: 240, height: 200, minX: cameraScanX - 0.060, maxX: cameraScanX + 0.060, minY: 0.100, maxY: 0.200,
});
export const partColors = Object.freeze({
  cyan: Object.freeze([68, 202, 200]), orange: Object.freeze([241, 154, 74]),
});
const defectColor = [218, 49, 71];
export const sortingTrays = Object.freeze({
  cyan: Object.freeze({ id: 'A', shape: 'l', name: 'Khay A · chữ L xanh', pose: Object.freeze([0.19, -0.19, 0.125, 0]) }),
  orange: Object.freeze({ id: 'B', shape: 'rectangle', name: 'Khay B · chữ nhật cam', pose: Object.freeze([0.32, -0.19, 0.125, 0]) }),
});

const width = 0.040, depth = 0.032, leg = 0.012;
const pieces = [
  { area: width * leg, x: 0, y: (-depth + leg) / 2, w: width, h: leg },
  { area: leg * (depth - leg), x: (-width + leg) / 2, y: leg / 2, w: leg, h: depth - leg },
];
const area = pieces.reduce((sum, p) => sum + p.area, 0);
const cx = pieces.reduce((sum, p) => sum + p.area * p.x, 0) / area;
const cy = pieces.reduce((sum, p) => sum + p.area * p.y, 0) / area;
const moment = (axis) => pieces.reduce((sum, p) => sum + p.area
  * ((p[axis] - (axis === 'x' ? cx : cy)) ** 2 + (axis === 'x' ? p.w : p.h) ** 2 / 12), 0) / area;
const cross = pieces.reduce((sum, p) => sum + p.area * (p.x - cx) * (p.y - cy), 0) / area;
const principal = Math.atan2(2 * cross, moment('x') - moment('y')) / 2;
const ca = Math.cos(principal), sa = Math.sin(principal);
const skew = pieces.reduce((sum, p) => {
  const mean = (p.x - cx) * ca + (p.y - cy) * sa;
  const variance = (p.w * ca) ** 2 / 12 + (p.h * sa) ** 2 / 12;
  return sum + p.area * (mean ** 3 + 3 * mean * variance);
}, 0) / area;

export const lShape = Object.freeze({ width, depth, leg, cx, cy, principal, skew });

export function partOutline(shape = 'rectangle') {
  if (shape !== 'l') return [[-.018, -.012], [.018, -.012], [.018, .012], [-.018, .012]];
  return [[-width / 2, -depth / 2], [width / 2, -depth / 2],
    [width / 2, -depth / 2 + leg], [-width / 2 + leg, -depth / 2 + leg],
    [-width / 2 + leg, depth / 2], [-width / 2, depth / 2]]
    .map(([x, y]) => [x - cx, y - cy]);
}

function insidePart(x, y, shape) {
  if (shape !== 'l') return Math.abs(x) <= .018 && Math.abs(y) <= .012;
  x += cx; y += cy;
  return x >= -width / 2 && x <= width / 2 && y >= -depth / 2 && y <= depth / 2
    && (x <= -width / 2 + leg || y <= -depth / 2 + leg);
}

export function generateWorkpiece(seed = 1, cycle = 1, mode = 'mixed', yawLimit = 65) {
  let value = (seed ^ Math.imul(cycle, 0x9e3779b1)) >>> 0;
  const random = () => {
    value = (value + 0x6d2b79f5) >>> 0;
    let n = Math.imul(value ^ value >>> 15, value | 1);
    n ^= n + Math.imul(n ^ n >>> 7, n | 61);
    return ((n ^ n >>> 14) >>> 0) / 4294967296;
  };
  const x = workpieceFeedX + (random() - .5) * .012;
  const y = .139 + .022 * random();
  const yaw = (2 * random() - 1) * yawLimit * PI / 180;
  const shape = mode === 'mixed' ? (random() < .5 ? 'l' : 'rectangle') : mode;
  return { x, y, z: .128, yaw, shape, color: shape === 'l' ? 'cyan' : 'orange', id: cycle };
}

// This creates an RGB camera image only. The detector below does not receive the source pose.
export function renderCameraFrame(object, calibration = cameraCalibration) {
  const { width: w, height: h, minX, maxX, minY, maxY } = calibration;
  const data = new Uint8ClampedArray(w * h * 4);
  const cosine = Math.cos(object.yaw), sine = Math.sin(object.yaw);
  const color = object.defective ? defectColor : partColors[object.color] ?? partColors.cyan;
  for (let row = 0; row < h; row++) {
    const dy = maxY - (row + .5) * (maxY - minY) / h - object.y;
    for (let col = 0; col < w; col++) {
      const dx = minX + (col + .5) * (maxX - minX) / w - object.x;
      const hit = object.visible !== false && insidePart(dx * cosine + dy * sine, -dx * sine + dy * cosine, object.shape);
      const i = (row * w + col) * 4;
      const grid = col % 20 === 0 || row % 20 === 0;
      data[i] = hit ? color[0] : grid ? 35 : 24;
      data[i + 1] = hit ? color[1] : grid ? 55 : 39;
      data[i + 2] = hit ? color[2] : grid ? 67 : 50;
      data[i + 3] = 255;
    }
  }
  return { width: w, height: h, data, calibration };
}

function pixelClass(data, i) {
  const r = data[4 * i], g = data[4 * i + 1], b = data[4 * i + 2];
  if (g > 110 && b > 110 && r < g * .65) return 'cyan';
  if (r > 150 && g > 65 && g < r * .85 && b < g * .80) return 'orange';
  return null;
}

export function analyzeCameraFrame(frame) {
  const { width: w, height: h, data, calibration: c = cameraCalibration } = frame;
  if (data.length !== w * h * 4) throw new RangeError('Invalid RGBA frame');
  const visited = new Uint8Array(w * h);
  let best = [];
  for (let first = 0; first < w * h; first++) {
    if (visited[first]) continue;
    visited[first] = 1;
    const color = pixelClass(data, first);
    if (!color) continue;
    const component = [first];
    for (let head = 0; head < component.length; head++) {
      const i = component[head], x = i % w, y = Math.floor(i / w);
      const neighbors = [];
      if (x) neighbors.push(i - 1);
      if (x < w - 1) neighbors.push(i + 1);
      if (y) neighbors.push(i - w);
      if (y < h - 1) neighbors.push(i + w);
      for (const next of neighbors) {
        if (!visited[next] && pixelClass(data, next) === color) {
          visited[next] = 1;
          component.push(next);
        }
      }
    }
    if (component.length > best.length) best = component;
  }
  if (best.length < 40) return null;
  const sx = (c.maxX - c.minX) / w, sy = (c.maxY - c.minY) / h;
  let x = 0, y = 0;
  for (const i of best) {
    x += c.minX + (i % w + .5) * sx;
    y += c.maxY - (Math.floor(i / w) + .5) * sy;
  }
  x /= best.length; y /= best.length;
  let xx = 0, yy = 0, xy = 0;
  const centered = best.map(i => [c.minX + (i % w + .5) * sx - x,
    c.maxY - (Math.floor(i / w) + .5) * sy - y]);
  for (const [dx, dy] of centered) { xx += dx * dx; yy += dy * dy; xy += dx * dy; }
  let angle = Math.atan2(2 * xy, xx - yy) / 2;
  const cosine = Math.cos(angle), sine = Math.sin(angle);
  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity, third = 0;
  for (const [dx, dy] of centered) {
    const u = dx * cosine + dy * sine, v = -dx * sine + dy * cosine;
    minU = Math.min(minU, u); maxU = Math.max(maxU, u);
    minV = Math.min(minV, v); maxV = Math.max(maxV, v);
    third += u ** 3;
  }
  const fill = best.length * sx * sy / ((maxU - minU + sx) * (maxV - minV + sy));
  const shape = fill < .83 ? 'l' : 'rectangle';
  if (shape === 'l') {
    // Third moments resolve the 180-degree PCA ambiguity of an asymmetric L.
    if (third * skew < 0) angle += PI;
    angle = wrap(angle - principal);
  }
  const color = pixelClass(data, best[0]);
  const bounds = [Math.min(...best.map(i => i % w)), Math.min(...best.map(i => Math.floor(i / w))),
    Math.max(...best.map(i => i % w)), Math.max(...best.map(i => Math.floor(i / w)))];
  return { x, y, z: .128, yaw: angle, shape, color, pixels: best.length, fill, bounds,
    symmetry: shape === 'rectangle' ? PI : 2 * PI,
    tray: sortingTrays[color].shape === shape ? sortingTrays[color].id : null };
}

export function orientationError(actual, target, shape = 'rectangle') {
  const delta = actual - target;
  return Math.abs(shape === 'rectangle' ? Math.atan2(Math.sin(2 * delta), Math.cos(2 * delta)) / 2 : wrap(delta));
}
