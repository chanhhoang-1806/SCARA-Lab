import * as THREE from './vendor/three.module.js';
import { createWorkspaceOverlay } from './workspace-overlay.mjs';
import { partOutline, sortingTrays } from './vision.mjs?v=autonomous-line';
import { ENCODER_PITCH, geometry } from './simulation.mjs?v=autonomous-line';

const TAU = Math.PI * 2;
const INITIAL_Q = [-1.139, 1.643, 0.030, 0.504];
const VIEWS = {
  overview: { focus: [0.24, 0.15, -0.07], azimuth: 0.64, polar: 1.01, distance: 1.17 },
  top: { focus: [0.19, 0.02, -0.038], azimuth: 0.05, polar: 0.055, distance: 1.20 },
  workspace: { focus: [0.035, 0.10, 0], azimuth: 0, polar: 0.045, distance: 1.58 },
  camera: { focus: [0.43, 0.16, -0.17], azimuth: 0.70, polar: 0.90, distance: 0.77 },
  buffer: { focus: [0.417, 0.128, -0.150], azimuth: -0.55, polar: 0.39, distance: 0.56 },
  burst: { focus: [0.347, 0.125, -0.150], azimuth: -2.80, polar: 0.51, distance: 0.77 },
  reject: { focus: [0.101, 0.098, -0.170], azimuth: -2.55, polar: 0.68, distance: 0.55 },
};

const metal = (color, metallic = 0.38, roughness = 0.42) =>
  new THREE.MeshStandardMaterial({ color, metalness: metallic, roughness });

function shapeBox(width, depth, radius) {
  const x = width / 2;
  const y = depth / 2;
  const s = new THREE.Shape();
  s.moveTo(-x + radius, -y);
  s.lineTo(x - radius, -y);
  s.quadraticCurveTo(x, -y, x, -y + radius);
  s.lineTo(x, y - radius);
  s.quadraticCurveTo(x, y, x - radius, y);
  s.lineTo(-x + radius, y);
  s.quadraticCurveTo(-x, y, -x, y - radius);
  s.lineTo(-x, -y + radius);
  s.quadraticCurveTo(-x, -y, -x + radius, -y);
  return s;
}

function mesh(parent, geometry, material, x = 0, y = 0, z = 0, shadows = true) {
  const object = new THREE.Mesh(geometry, material);
  object.position.set(x, y, z);
  object.castShadow = shadows;
  object.receiveShadow = shadows;
  parent.add(object);
  return object;
}

function group(parent, x = 0, y = 0, z = 0) {
  const object = new THREE.Group();
  object.position.set(x, y, z);
  parent.add(object);
  return object;
}

function block(parent, material, w, h, d, x = 0, y = 0, z = 0, shadows = true) {
  return mesh(parent, new THREE.BoxGeometry(w, h, d), material, x, y, z, shadows);
}

function plate(parent, material, w, h, d, r, x, y, z, bevel = 0.0015, shadows = true) {
  const geometry = new THREE.ExtrudeGeometry(shapeBox(w, d, r), {
    depth: h,
    steps: 1,
    curveSegments: 5,
    bevelEnabled: bevel > 0,
    bevelSegments: 2,
    bevelSize: bevel,
    bevelThickness: bevel,
  });
  geometry.rotateX(-Math.PI / 2);
  return mesh(parent, geometry, material, x, y, z, shadows);
}

function round(parent, material, radius, h, x, y, z, bottom = radius) {
  return mesh(parent, new THREE.CylinderGeometry(radius, bottom, h, 36), material, x, y, z);
}

function pipe(parent, material, radius, a, b) {
  const start = new THREE.Vector3(...a);
  const end = new THREE.Vector3(...b);
  const axis = end.clone().sub(start);
  const center = start.clone().lerp(end, 0.5);
  const part = mesh(parent, new THREE.CylinderGeometry(radius, radius, axis.length(), 18), material);
  part.position.copy(center);
  part.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.normalize());
  return part;
}

function horizontalRing(parent, material, radius, tube, x, y, z) {
  const ring = mesh(parent, new THREE.TorusGeometry(radius, tube, 8, 64), material, x, y, z, false);
  ring.rotation.x = -Math.PI / 2;
  return ring;
}

function lineSegments(parent, points, color, opacity = 1) {
  const coordinates = points.flatMap(point => point);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(coordinates, 3));
  const material = new THREE.LineBasicMaterial({ color, transparent: opacity < 1, opacity });
  const lines = new THREE.LineSegments(geometry, material);
  parent.add(lines);
  return lines;
}

function boltCircle(parent, steel, radius, centerX, height, count = 6, size = 0.0028) {
  const geometry = new THREE.CylinderGeometry(size, size, 0.0023, 6);
  for (let i = 0; i < count; i++) {
    const angle = i * TAU / count;
    mesh(parent, geometry, steel, centerX + radius * Math.cos(angle), height, radius * Math.sin(angle));
  }
}

function label(text, width, options = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 128;
  const context = canvas.getContext('2d');
  if (options.background) {
    context.fillStyle = options.background;
    context.fillRect(0, 0, canvas.width, canvas.height);
  }
  context.font = '700 ' + (options.size || 62) + 'px Consolas, monospace';
  context.textBaseline = 'middle';
  context.textAlign = 'center';
  context.fillStyle = options.color || '#cde7ef';
  context.fillText(text, canvas.width / 2, canvas.height / 2 + 3);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const material = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: !options.background,
    side: THREE.DoubleSide,
    depthWrite: Boolean(options.background),
    toneMapped: false,
  });
  return new THREE.Mesh(new THREE.PlaneGeometry(width, width / 6), material);
}

function shell(parent, minX, maxX, width0, width1, y, height, material) {
  const s = new THREE.Shape();
  const a = width0 / 2;
  const b = width1 / 2;
  s.moveTo(minX + 0.018, -a);
  s.lineTo(maxX - 0.022, -b);
  s.quadraticCurveTo(maxX, -b, maxX, 0);
  s.quadraticCurveTo(maxX, b, maxX - 0.022, b);
  s.lineTo(minX + 0.018, a);
  s.quadraticCurveTo(minX, a, minX, 0);
  s.quadraticCurveTo(minX, -a, minX + 0.018, -a);
  const geometry = new THREE.ExtrudeGeometry(s, {
    depth: height,
    bevelSegments: 3,
    bevelSize: 0.0035,
    bevelThickness: 0.0035,
    curveSegments: 12,
  });
  geometry.rotateX(-Math.PI / 2);
  return mesh(parent, geometry, material, 0, y, 0);
}

function makePlatform(scene, materials) {
  const root = group(scene, 0.17, 0, -0.026);
  const { structure, blueSteel, gunmetal, steel } = materials;
  plate(root, structure, 0.936, 0.012, 0.70, 0.016, 0, 0.006, 0);
  plate(root, blueSteel, 0.924, 0.004, 0.684, 0.013, 0, 0.019, 0);
  plate(root, gunmetal, 0.902, 0.001, 0.657, 0.014, 0, 0.024, 0, 0.0005);
  const spokes = [];
  for (let i = -6; i <= 6; i++) {
    spokes.push([i * 0.068, 0.0251, -0.323], [i * 0.068, 0.0251, 0.323]);
  }
  for (let i = -4; i <= 4; i++) {
    spokes.push([-0.439, 0.0251, i * 0.072], [0.439, 0.0251, i * 0.072]);
  }
  lineSegments(root, spokes, 0x5d8ba0, 0.20);
  for (const x of [-0.429, 0.429]) {
    for (const z of [-0.307, 0.307]) {
      round(root, steel, 0.004, 0.0015, x, 0.027, z);
    }
  }
  const id = label('EE3065  /  SCARA CELL', 0.24, { size: 49, color: '#86a8b9' });
  id.position.set(-0.259, 0.0258, 0.294);
  id.rotation.x = -Math.PI / 2;
  root.add(id);

}

function makeRobot(scene, m) {
  const { steel, black, gunmetal, blueSteel, orange, amber, cream, structure, cyan } = m;
  const base = group(scene);
  round(base, structure, 0.071, 0.013, 0, 0.034, 0);
  round(base, steel, 0.061, 0.004, 0, 0.043, 0);
  round(base, black, 0.047, 0.026, 0, 0.056, 0);
  round(base, blueSteel, 0.035, 0.197, 0, 0.166, 0, 0.042);
  round(base, gunmetal, 0.038, 0.006, 0, 0.263, 0);
  round(base, orange, 0.046, 0.018, 0, 0.279, 0, 0.039);
  round(base, black, 0.050, 0.007, 0, 0.290, 0);
  round(base, steel, 0.025, 0.005, 0, 0.296, 0);
  boltCircle(base, steel, 0.056, 0, 0.043, 6);
  plate(base, black, 0.046, 0.045, 0.054, 0.006, -0.018, 0.065, 0.024);
  const columnID = label('SCARA', 0.057, { size: 77, color: '#ecf5f4', background: '#1b3240' });
  columnID.position.set(0.006, 0.172, 0.0366);
  base.add(columnID);
  const head = group(base, 0, 0.300, 0);
  shell(head, -0.047, 0.282, 0.088, 0.057, -0.007, 0.025, black);
  shell(head, -0.047, 0.282, 0.081, 0.055, 0.019, 0.014, orange);
  plate(head, amber, 0.194, 0.001, 0.027, 0.012, 0.102, 0.0367, 0, 0.0006);
  round(head, gunmetal, 0.037, 0.011, 0, 0.041, 0);
  round(head, steel, 0.030, 0.003, 0, 0.0475, 0);
  boltCircle(head, black, 0.022, 0, 0.050, 6, 0.0026);
  round(head, gunmetal, 0.031, 0.012, 0.250, 0.033, 0);
  boltCircle(head, steel, 0.024, 0.250, 0.039, 5);
  const armText = label('RRPR', 0.090, { color: '#2a221d', size: 82 });
  armText.rotation.x = -Math.PI / 2;
  armText.position.set(0.137, 0.0384, 0);
  head.add(armText);

  const elbow = group(head, 0.250, 0, 0);
  round(elbow, steel, 0.021, 0.015, 0, 0.044, 0);
  shell(elbow, -0.034, 0.229, 0.061, 0.046, 0.044, 0.018, black);
  shell(elbow, -0.032, 0.229, 0.057, 0.045, 0.063, 0.013, cream);
  round(elbow, orange, 0.025, 0.008, 0, 0.082, 0);
  round(elbow, gunmetal, 0.018, 0.006, 0, 0.089, 0);
  boltCircle(elbow, steel, 0.0115, 0, 0.092, 4, 0.002);
  block(elbow, orange, 0.076, 0.0012, 0.0045, 0.113, 0.0798, -0.009);
  block(elbow, amber, 0.046, 0.0012, 0.0045, 0.128, 0.0798, 0.001);

  const sleeve = group(elbow, 0.200, 0, 0);
  round(sleeve, orange, 0.027, 0.055, 0, 0.055, 0);
  round(sleeve, steel, 0.022, 0.008, 0, 0.087, 0);
  round(sleeve, black, 0.019, 0.005, 0, 0.092, 0);
  boltCircle(sleeve, gunmetal, 0.018, 0, 0.093, 4, 0.0022);

  const wrist = group(sleeve);
  round(wrist, steel, 0.0108, 0.211, 0, 0.108, 0);
  round(wrist, black, 0.0118, 0.003, 0, 0.213, 0);
  round(wrist, steel, 0.0175, 0.010, 0, 0.002, 0);
  const tool = group(wrist);
  round(tool, black, 0.016, 0.011, 0, -0.008, 0);
  plate(tool, orange, 0.048, 0.019, 0.035, 0.005, 0, -0.032, 0);
  plate(tool, black, 0.046, 0.004, 0.031, 0.004, 0, -0.037, 0);
  round(tool, steel, 0.006, 0.005, 0, -0.042, 0);
  round(tool, black, 0.005, 0.007, 0, -0.047, 0, 0.0095);
  const vacuumLamp = block(tool, cyan, 0.008, 0.002, 0.001, 0, -0.029, 0.0180, false);
  const left = group(tool, -0.019, -0.041, 0);
  const right = group(tool, 0.019, -0.041, 0);
  for (const finger of [left, right]) {
    plate(finger, steel, 0.007, 0.010, 0.021, 0.002, 0, -0.006, 0, 0.0008);
    block(finger, black, 0.009, 0.003, 0.020, 0, -0.008, 0);
  }
  return { head, elbow, wrist, tool, left, right, vacuumLamp };
}

function makeBelt(scene, m) {
  const { structure, steel, blueSteel, black, gunmetal, yellow, rubber } = m;
  const belt = group(scene, 0, 0, -0.150);
  const { beltOutlet: minX, beltInlet: maxX } = geometry;
  const center = (minX + maxX) / 2;
  const length = maxX - minX;
  plate(belt, structure, length + 0.028, 0.019, 0.156, 0.012, center, 0.075, 0);
  plate(belt, gunmetal, length + 0.010, 0.006, 0.118, 0.008, center, 0.096, 0);
  plate(belt, rubber, length - 0.003, 0.004, 0.109, 0.007, center, 0.103, 0, 0.0005);
  const exitStart = geometry.rejectStation.x - 0.038;
  const exitEnd = geometry.rejectStation.x + 0.038;
  for (const z of [-0.065, 0.065]) {
    const railSections = z < 0 ? [[minX - 0.015, exitStart], [exitEnd, maxX + 0.015]]
      : [[minX - 0.015, maxX + 0.015]];
    for (const [start, end] of railSections) {
      const middle = (start + end) / 2;
      plate(belt, steel, end - start, 0.010, 0.014, 0.004, middle, 0.097, z, 0.0008);
      if (end - start > 0.018) {
        block(belt, blueSteel, end - start - 0.018, 0.002, 0.0015, middle, 0.095, z * 1.115, false);
      }
    }
    for (const x of [minX + 0.012, 0.165, 0.267, 0.372, 0.482, maxX - 0.012]) {
      if (z < 0 && x > exitStart && x < exitEnd) continue;
      round(belt, black, 0.0024, 0.0017, x, 0.1081, z);
    }
  }
  for (const x of [minX + 0.036, maxX - 0.039]) {
    for (const z of [-0.050, 0.050]) {
      block(belt, structure, 0.019, 0.053, 0.020, x, 0.052, z);
      plate(belt, blueSteel, 0.035, 0.002, 0.037, 0.003, x, 0.0265, z);
      round(belt, steel, 0.0024, 0.001, x, 0.0298, z);
    }
    block(belt, gunmetal, 0.016, 0.014, 0.114, x, 0.043, 0);
  }
  for (const x of [minX + 0.003, maxX - 0.003]) {
    pipe(belt, steel, 0.0085, [x, 0.101, -0.054], [x, 0.101, 0.054]);
    pipe(belt, black, 0.006, [x, 0.102, -0.056], [x, 0.102, 0.056]);
  }
  plate(belt, black, 0.046, 0.042, 0.044, 0.007, maxX - 0.015, 0.045, 0.094);
  pipe(belt, steel, 0.012, [maxX - 0.012, 0.074, 0.077], [maxX - 0.012, 0.074, 0.128]);
  round(belt, blueSteel, 0.010, 0.024, maxX - 0.012, 0.074, 0.125).rotation.x = Math.PI / 2;

  const pitch = 0.023;
  const treadShape = new THREE.BoxGeometry(0.001, 0.0004, 0.112);
  const treadMaterial = metal(0x557584, 0.09, 0.62);
  const matrix = new THREE.Matrix4();
  const seam = geometry.bufferStopX;
  const makeTreads = (start, end) => {
    const count = Math.ceil((end - start) / pitch);
    const tracks = new THREE.InstancedMesh(treadShape, treadMaterial, count);
    tracks.receiveShadow = true;
    tracks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    tracks.frustumCulled = false;
    belt.add(tracks);
    return (travel) => {
      const offset = ((travel + minX - start) % pitch + pitch) % pitch;
      for (let index = 0; index < count; index++) {
        const x = start + 0.004 + index * pitch + offset;
        if (x < end - 0.004) matrix.makeTranslation(x, 0.1077, 0);
        else matrix.makeScale(0, 0, 0);
        tracks.setMatrixAt(index, matrix);
      }
      tracks.instanceMatrix.needsUpdate = true;
    };
  };
  const updateInfeed = makeTreads(seam, maxX);
  const updatePick = makeTreads(minX, seam);
  block(belt, blueSteel, 0.003, 0.0007, 0.106, seam, 0.1063, 0, false);
  const update = (infeedTravel, pickTravel = infeedTravel) => {
    updateInfeed(infeedTravel);
    updatePick(pickTravel);
  };
  update(0);
  for (let i = 0; i < 5; i++) {
    const strip = block(belt, yellow, 0.0065, 0.0008, 0.017, minX + 0.016 + i * 0.016, 0.1087, 0.065);
    strip.rotation.y = 0.56;
  }
  const name = label('CONVEYOR  /  −X', 0.190, { size: 48, background: '#233948' });
  name.position.set(0.338, 0.084, 0.079);
  belt.add(name);
  return update;
}

function makePickWindow(scene) {
  const { bufferStopX: end, pickExitX: start = 0.16, visionMount: { scanY } } = geometry;
  const overlay = group(scene, 0, 0.1088, -scanY);
  const edge = new THREE.MeshBasicMaterial({ color: 0x63d3ee, toneMapped: false });
  for (const side of [-1, 1]) {
    const z = side * 0.0515;
    for (let x = start + 0.009; x < end - 0.006; x += 0.016) {
      block(overlay, edge, 0.008, 0.0005, 0.002, x, 0, z, false);
    }
    block(overlay, edge, 0.002, 0.0005, 0.012, start, 0, side * 0.046, false);
  }
  overlay.visible = false;
  return overlay;
}

function makeRejectStation(scene, m) {
  const { x, startY, pushY, chuteY: chuteStartY, binY, binZ } = geometry.rejectStation;
  const { gunmetal, steel, blueSteel, black, red } = m;
  const enamel = metal(0x9e303b, 0.25, 0.55);
  const stand = group(scene, x, 0, -startY);
  const height = 0.122;
  const rodAnchor = 0.014;
  block(stand, blueSteel, 0.047, 0.063, 0.035, 0, 0.058, 0.021);
  plate(stand, gunmetal, 0.054, 0.004, 0.046, 0.004, 0, 0.027, 0.022);
  block(stand, enamel, 0.039, 0.026, 0.047, 0, height, 0.036);
  block(stand, gunmetal, 0.044, 0.030, 0.004, 0, height, rodAnchor);
  block(stand, steel, 0.042, 0.029, 0.004, 0, height, 0.059);
  const lamp = round(stand, red, 0.004, 0.003, 0.011, height + 0.014, 0.040);

  const rod = round(stand, steel, 0.0045, 1, 0, height, 0);
  rod.rotation.x = Math.PI / 2;
  const paddle = group(stand, 0, height, 0);
  block(paddle, steel, 0.052, 0.021, 0.005, 0, 0, 0.0035);
  block(paddle, black, 0.048, 0.017, 0.002, 0, 0, 0.001);

  const chuteEndY = binY - 0.022;
  const chuteStartHeight = 0.107;
  const chuteEndHeight = binZ - 0.013;
  const chuteRun = chuteEndY - chuteStartY;
  const chuteDrop = chuteStartHeight - chuteEndHeight;
  const chuteLength = Math.hypot(chuteRun, chuteDrop);
  const chute = group(scene, x, (chuteStartHeight + chuteEndHeight) / 2, -(chuteStartY + chuteEndY) / 2);
  chute.rotation.x = -Math.atan2(chuteDrop, chuteRun);
  block(chute, steel, 0.068, 0.003, chuteLength);
  for (const side of [-1, 1]) block(chute, enamel, 0.004, 0.012, chuteLength, side * 0.035, 0.004, 0);

  const bin = group(scene, x, binZ - 0.014, -binY);
  plate(bin, gunmetal, 0.125, 0.005, 0.110, 0.008, 0, -0.006, 0, 0.0008);
  for (const side of [-1, 1]) {
    block(bin, enamel, 0.005, 0.024, 0.104, side * 0.059, 0.011, 0);
    block(bin, blueSteel, 0.013, 0.048, 0.075, side * 0.045, -0.026, -0.005);
  }
  block(bin, enamel, 0.120, 0.024, 0.008, 0, 0.011, -0.050);
  const labelPlate = label('KHAY LỖI', 0.104, { size: 63, color: '#ffe3e1', background: '#762d37' });
  labelPlate.position.set(0, 0.024, -0.043);
  labelPlate.rotation.set(-Math.PI / 2, 0, Math.PI);
  bin.add(labelPlate);

  return (stroke = 0) => {
    const travel = (pushY - startY) * stroke;
    const paddleZ = -travel;
    const rodEnd = paddleZ + 0.005;
    paddle.position.z = paddleZ;
    rod.position.z = (rodAnchor + rodEnd) / 2;
    rod.scale.y = rodAnchor - rodEnd;
    lamp.visible = stroke > 0;
  };
}

function makeBufferMarker(scene) {
  const { bufferX, buffer: { scanX, releaseX }, visionMount: { scanY } } = geometry;
  const marker = group(scene, 0, 0.1085, -scanY);
  const length = scanX - bufferX;
  const center = (scanX + bufferX) / 2;
  const width = 0.106;
  const color = 0xffc568;
  const fill = new THREE.MeshBasicMaterial({ color, opacity: 0.43, transparent: true, depthWrite: false, toneMapped: false });
  const edge = new THREE.MeshBasicMaterial({ color, toneMapped: false });
  const surface = mesh(marker, new THREE.PlaneGeometry(length, width), fill, center, 0, 0, false);
  surface.rotation.x = -Math.PI / 2;
  const stripe = new THREE.MeshBasicMaterial({ color: 0xffe9b0, toneMapped: false });
  for (const side of [-1, 1]) {
    block(marker, edge, length, 0.0008, 0.0025, center, 0.0005, side * width / 2, false);
    for (let x = bufferX + 0.012; x < scanX - 0.009; x += 0.020) {
      block(marker, stripe, 0.010, 0.0008, 0.002, x, 0.0006, side * 0.048, false).rotation.y = side * 0.65;
    }
    block(marker, stripe, 0.0025, 0.0008, 0.012, releaseX, 0.0006, side * 0.045, false);
  }
  return (visible, congested) => {
    marker.visible = visible;
    fill.color.setHex(congested ? 0xd52b38 : color);
    fill.opacity = congested ? 0.68 : 0.43;
    edge.color.setHex(congested ? 0xff7373 : color);
    stripe.color.setHex(congested ? 0xffa9a0 : 0xffe9b0);
  };
}

function makeBufferStation(scene, materials) {
  const { bufferX, bufferStopX, buffer: { releaseX }, visionMount: { scanY } } = geometry;
  const stop = group(scene, 0, 0.1085, -scanY);
  const glass = new THREE.MeshBasicMaterial({ color: 0x80d9ed, transparent: true, opacity: 0.40,
    depthWrite: false, toneMapped: false });
  const rim = new THREE.MeshBasicMaterial({ color: 0x9bebf9, toneMapped: false });
  const height = 0.038;
  const width = 0.109;
  const blade = group(stop, bufferStopX);
  block(blade, glass, 0.003, height, width, 0, height / 2, 0, false);
  block(blade, rim, 0.0045, 0.0025, width + 0.003, 0, height, 0, false);
  for (const side of [-1, 1]) {
    const edge = side * width / 2;
    block(blade, rim, 0.0045, height, 0.0028, 0, height / 2, edge, false);
    block(stop, materials.gunmetal, 0.021, 0.020, 0.013, bufferStopX, -0.003, edge, false);
    block(stop, materials.steel, 0.015, 0.004, 0.012, bufferStopX, 0.008, edge, false);
  }

  const photoeye = group(stop, bufferX, 0.009);
  const sensorLamp = new THREE.MeshBasicMaterial({ color: 0x41e0ab, toneMapped: false });
  const beamMat = new THREE.MeshBasicMaterial({ color: 0x48deda, transparent: true, opacity: 0.68,
    depthWrite: false, toneMapped: false });
  const beam = block(photoeye, beamMat, 0.0016, 0.0016, 1, 0, 0, 0, false);
  const halfBeam = 0.054;
  for (const side of [-1, 1]) {
    const z = side * 0.064;
    block(photoeye, materials.gunmetal, 0.015, 0.017, 0.012, 0, 0, z, false);
    block(photoeye, materials.steel, 0.020, 0.003, 0.014, 0, -0.009, z, false);
    block(photoeye, materials.cyan, 0.005, 0.005, 0.002, 0, 0, side * halfBeam, false);
    round(photoeye, sensorLamp, 0.0027, 0.0015, 0, 0.009, z);
  }

  const headX = bufferX + 0.025;
  const railX = (headX + releaseX) / 2;
  block(stop, materials.gunmetal, headX - releaseX + 0.024, 0.013, 0.132, railX, -0.021, 0, false);
  const carriage = group(stop);
  block(carriage, materials.amber, 0.010, 0.014, 0.016, 0, 0.006, 0, false);
  block(carriage, materials.gunmetal, 0.003, 0.009, 0.014, -0.005, 0.006, 0, false);

  return (visible, state) => {
    stop.visible = visible;
    if (!visible) return;
    const { bufferStopLift = 0, bufferSensor = false, bufferSensorY = 0.122,
      bufferPusher = 0, bufferPusherX = headX, bufferPusherY = scanY } = state;
    blade.position.y = -(height + 0.004) * (1 - bufferStopLift);
    sensorLamp.color.setHex(bufferSensor ? 0xff7c32 : 0x41e0ab);
    beamMat.color.setHex(bufferSensor ? 0xff7c32 : 0x48deda);
    const blockedAt = scanY - bufferSensorY + 0.010;
    beam.scale.z = bufferSensor ? THREE.MathUtils.clamp(halfBeam - blockedAt, 0, 2 * halfBeam) : 2 * halfBeam;
    beam.position.z = halfBeam - beam.scale.z / 2;
    carriage.position.set(bufferPusherX - bufferPusher, bufferPusher > 0 ? 0.001 : -0.015, scanY - bufferPusherY);
  };
}

function makeVision(scene, m) {
  const { structure, steel, gunmetal, black, cyan } = m;
  const { scanX, scanY, postY, footWidth, footDepth, footBevel,
    housingWidth, housingDepth, housingBevel, lensBottom } = geometry.visionMount;
  const root = group(scene, scanX, 0, -scanY);
  const postOffset = scanY - postY;
  const footZ = 0.026;
  const postBase = footZ + 0.008;
  const railZ = lensBottom + 0.041;
  plate(root, structure, footWidth, 0.008, footDepth, 0.005, 0, footZ, postOffset, footBevel);
  block(root, steel, 0.022, railZ - postBase, 0.022, 0, (railZ + postBase) / 2, postOffset);
  block(root, gunmetal, 0.018, 0.016, -postOffset + 0.022, 0, railZ, postOffset / 2);
  plate(root, black, housingWidth, 0.024, housingDepth, 0.006, 0, lensBottom + 0.009, 0, housingBevel);
  plate(root, gunmetal, 0.056, 0.007, 0.042, 0.005, 0, lensBottom + 0.034, 0);
  round(root, cyan, 0.012, 0.004, 0, lensBottom + 0.006, 0);
  round(root, black, 0.0075, 0.006, 0, lensBottom + 0.003, 0);
  for (const x of [-0.017, 0.017]) {
    round(root, steel, 0.0028, 0.002, x, lensBottom + 0.043, 0);
  }
  const id = label('VISION', 0.054, { size: 66, color: '#9cfff7' });
  id.position.set(0, lensBottom + 0.019, 0.025);
  root.add(id);
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0x4ef3e9, transparent: true, opacity: 0.14, side: THREE.DoubleSide, depthWrite: false,
  });
  const coords = new Float32Array([
    0, lensBottom, 0, 0, 0.1088, -0.048, 0, 0.1088, 0.048,
  ]);
  const beam = new THREE.BufferGeometry();
  beam.setAttribute('position', new THREE.BufferAttribute(coords, 3));
  mesh(root, beam, beamMat, 0, 0, 0, false);
  block(root, cyan, 0.0016, 0.0006, 0.106, 0, 0.109, 0, false);
  lineSegments(root, [
    [0, lensBottom, 0], [0, 0.107, -0.049],
    [0, lensBottom, 0], [0, 0.107, 0.049],
  ], 0x51ffdf, 0.30);
  return beamMat;
}

function makeOutput(scene, m) {
  const { gunmetal, blueSteel, steel } = m;
  return Object.entries(sortingTrays).map(([color, tray]) => {
  const root = group(scene, tray.pose[0], 0, -tray.pose[1]);
  plate(root, gunmetal, 0.119, 0.008, 0.116, 0.010, 0, 0.026, 0);
  for (const x of [-0.043, 0.043]) {
    for (const z of [-0.038, 0.038]) {
      block(root, blueSteel, 0.015, 0.064, 0.016, x, 0.067, z);
      round(root, steel, 0.003, 0.004, x, 0.103, z);
    }
  }
  plate(root, blueSteel, 0.110, 0.008, 0.105, 0.008, 0, 0.096, 0);
  plate(root, gunmetal, 0.098, 0.004, 0.090, 0.007, 0, 0.104, 0);
  const ink = color === 'cyan' ? 0x70e3dd : 0xf5ac63;
  const outline = partOutline(tray.shape).map(([x, y]) => [x * 1.2, .1105, -y * 1.2]);
  lineSegments(root, outline.flatMap((point, index) => [point, outline[(index + 1) % outline.length]]), ink, .85);
  lineSegments(root, [
    [-0.044, 0.1095, -0.032], [-0.032, 0.1095, -0.032],
    [-0.044, 0.1095, -0.032], [-0.044, 0.1095, -0.020],
    [0.044, 0.1095, 0.032], [0.031, 0.1095, 0.032],
    [0.044, 0.1095, 0.032], [0.044, 0.1095, 0.020],
  ], 0x71bdad, 0.65);
  const id = label(tray.id === 'A' ? 'A / L' : 'B / RECT', 0.093, { size: 64, color: color === 'cyan' ? '#9cfff7' : '#ffc990' });
  id.position.set(0, 0.099, 0.054);
  root.add(id);
  return root;
  });
}

function makeBeacon(scene, { steel, structure, black, amber, red, green }) {
  const lamp = group(scene, 0.58, 0.026, -0.29);
  plate(lamp, structure, 0.045, 0.004, 0.045, 0.004, 0, 0, 0);
  round(lamp, black, 0.010, 0.016, 0, 0.009, 0);
  round(lamp, steel, 0.005, 0.274, 0, 0.142, 0);
  round(lamp, black, 0.011, 0.004, 0, 0.279, 0);
  const sections = [green, amber, red].map((material, index) =>
    round(lamp, material, 0.010, 0.010, 0, 0.286 + index * 0.010, 0));
  round(lamp, black, 0.011, 0.004, 0, 0.313, 0);
  return sections;
}

function makeWorkpiece(scene, m) {
  const part = group(scene);
  const variants = {};
  for (const name of ['rectangle', 'l']) {
    const outline = partOutline(name);
    const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: .014, bevelEnabled: true,
      bevelSize: .0006, bevelThickness: .0005, bevelSegments: 2, steps: 1 });
    geometry.rotateX(-Math.PI / 2);
    variants[name] = mesh(part, geometry, m.packageCyan, 0, -.014, 0);
  }
  return { part, variants };
}

function makePart(scene, m) {
  const piece = makeWorkpiece(scene, m);
  const targetMat = new THREE.MeshBasicMaterial({
    color: 0x8fffea, transparent: true, opacity: 0.90, depthWrite: false,
  });
  const marker = horizontalRing(scene, targetMat, 0.023, 0.00080, 0, 0, 0);
  const stem = lineSegments(scene, [[0, 0, 0], [0, 0.08, 0]], 0x77ffd7, 0.62);
  return { ...piece, marker, stem };
}

function makeObstaclePosts(scene) {
  const steel = metal(0x512835, 0.42, 0.46);
  const paint = metal(0xa63349, 0.19, 0.50);
  const stripe = metal(0xf1d391, 0.10, 0.51);
  // The unit post is scaled to the planning cylinder's exact radius and height.
  const sections = [
    [0, 0.09, steel],
    [0.09, 0.70, paint],
    [0.70, 0.76, stripe],
    [0.76, 0.83, paint],
    [0.83, 0.89, stripe],
    [0.89, 1, paint],
  ];
  const posts = Array.from({ length: 2 }, (_, i) => {
    const post = group(scene);
    post.name = 'obstacle-post-' + (i + 1);
    post.visible = false;
    for (const [bottom, top, material] of sections) {
      round(post, material, 1, top - bottom, 0, (bottom + top) / 2, 0);
    }
    const marker = label(String(i + 1), 1.5, { size: 93, color: '#fff1d5' });
    marker.rotation.x = -Math.PI / 2;
    marker.position.y = 1.003;
    post.add(marker);
    return post;
  });

  return (obstacles) => {
    for (const [i, post] of posts.entries()) {
      const obstacle = obstacles?.[i];
      post.visible = Boolean(obstacle && obstacle.radius > 0 && obstacle.height > 0
        && [obstacle.x, obstacle.y, obstacle.radius, obstacle.height].every(Number.isFinite));
      if (!post.visible) continue;
      post.position.set(obstacle.x, 0, -obstacle.y);
      post.scale.set(obstacle.radius, obstacle.height, obstacle.radius);
    }
  };
}

function makeMaterials() {
  return {
    structure: metal(0x283e4a, 0.51, 0.43),
    blueSteel: metal(0x486772, 0.46, 0.38),
    gunmetal: metal(0x263640, 0.52, 0.36),
    steel: metal(0xaac1c5, 0.45, 0.31),
    black: metal(0x14212a, 0.21, 0.47),
    rubber: metal(0x1c313c, 0.11, 0.76),
    orange: metal(0xee742f, 0.24, 0.36),
    amber: metal(0xf7a24d, 0.12, 0.42),
    cream: metal(0xe0e4d7, 0.25, 0.40),
    yellow: new THREE.MeshBasicMaterial({ color: 0xf7bf66 }),
    cyan: new THREE.MeshBasicMaterial({ color: 0x4bddde, toneMapped: false }),
    green: new THREE.MeshBasicMaterial({ color: 0x37d6a0, toneMapped: false }),
    red: new THREE.MeshBasicMaterial({ color: 0xfa5960, toneMapped: false }),
    packageBlue: metal(0x238596, 0.20, 0.51),
    packageCyan: metal(0x70e3dd, 0.18, 0.35),
    packageOrange: metal(0xf1a356, 0.18, 0.35),
  };
}

export function createScene(canvas) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x142330);
  scene.fog = new THREE.FogExp2(0x142330, 0.30);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.34;
  const camera = new THREE.PerspectiveCamera(39, 1, 0.025, 11);
  const materials = makeMaterials();

  const hemisphere = new THREE.HemisphereLight(0xc8edff, 0x324a5c, 2.25);
  const key = new THREE.DirectionalLight(0xffe6bd, 3.0);
  key.position.set(-0.6, 1.5, 0.85);
  key.target.position.set(0.18, 0, -0.05);
  key.castShadow = true;
  key.shadow.mapSize.set(1536, 1536);
  Object.assign(key.shadow.camera, { left: -0.62, right: 0.62, top: 0.63, bottom: -0.63, near: 0.2, far: 4.5 });
  key.shadow.normalBias = 0.0016;
  key.shadow.bias = -0.00022;
  const rim = new THREE.DirectionalLight(0x96dbff, 2.2);
  rim.position.set(1.05, 0.60, -1.1);
  scene.add(hemisphere, key, key.target, rim);
  const floor = mesh(scene, new THREE.PlaneGeometry(8, 7), metal(0x1d2e38, 0.16, 0.8));
  floor.rotation.x = -Math.PI / 2;
  floor.castShadow = false;
  const grid = new THREE.GridHelper(5.8, 44, 0x3d5360, 0x3d5360);
  grid.position.y = 0.001;
  grid.material.transparent = true;
  grid.material.opacity = 0.29;
  scene.add(grid);
  makePlatform(scene, materials);
  const robot = makeRobot(scene, materials);
  const updateBelt = makeBelt(scene, materials);
  const pickWindow = makePickWindow(scene);
  const updateRejectStation = makeRejectStation(scene, materials);
  const updateBufferMarker = makeBufferMarker(scene);
  const updateBufferStation = makeBufferStation(scene, materials);
  const visionBeam = makeVision(scene, materials);
  const outputs = makeOutput(scene, materials);
  const beacon = makeBeacon(scene, materials);
  const tracking = makePart(scene, materials);
  const beltPieces = [];
  const placedPieces = [makeWorkpiece(scene, materials), makeWorkpiece(scene, materials)];
  const rejectedPiece = makeWorkpiece(scene, materials);
  const updateObstaclePosts = makeObstaclePosts(scene);
  const teachingAxes = new THREE.Group();
  const axes = [
    ['X', 0xff786b, new THREE.Vector3(1, 0, 0)],
    ['Y', 0x61dca4, new THREE.Vector3(0, 0, -1)],
    ['Z', 0x6db9ff, new THREE.Vector3(0, 1, 0)],
  ];
  const teachingLabels = axes.map(([name, color, direction]) => {
    const axis = new THREE.ArrowHelper(direction, new THREE.Vector3(), 0.068, color, 0.014, 0.008);
    const caption = label(name, 0.075, { size: 100, color: new THREE.Color(color).getStyle() });
    caption.position.copy(direction).multiplyScalar(0.079);
    teachingAxes.add(axis, caption);
    return caption;
  });
  teachingAxes.visible = false;
  scene.add(teachingAxes);
  let workspace;

  const view = {
    azimuth: VIEWS.overview.azimuth,
    polar: VIEWS.overview.polar,
    distance: VIEWS.overview.distance,
    focus: new THREE.Vector3(...VIEWS.overview.focus),
  };
  let selectedView = 'overview';
  let drag = null;
  let removed = false;

  function render() {
    if (removed) return;
    const aspectCorrection = camera.aspect < 1.30 ? 1 + (1.30 - camera.aspect) * 0.66 : 1;
    const offset = new THREE.Spherical(view.distance * aspectCorrection, view.polar, view.azimuth);
    camera.position.setFromSpherical(offset).add(view.focus);
    camera.lookAt(view.focus);
    if (teachingAxes.visible) {
      for (const caption of teachingLabels) caption.quaternion.copy(camera.quaternion);
    }
    renderer.render(scene, camera);
  }

  function setView(name) {
    const preset = VIEWS[name];
    if (!preset) return;
    selectedView = name;
    view.azimuth = preset.azimuth;
    view.polar = preset.polar;
    view.distance = preset.distance;
    view.focus.set(...preset.focus);
    render();
  }

  function setWorkspaceVisible(visible) {
    if (visible && !workspace) {
      workspace = createWorkspaceOverlay();
      scene.add(workspace);
    }
    if (workspace) workspace.visible = Boolean(visible);
    render();
  }

  function setTeachingAxesVisible(visible) {
    teachingAxes.visible = visible;
  }

  function resize() {
    const bounds = canvas.getBoundingClientRect();
    const width = Math.max(1, Math.round(bounds.width));
    const height = Math.max(1, Math.round(bounds.height));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    render();
  }

  function update(state = {}) {
    if (teachingAxes.visible && state.tcp) {
      teachingAxes.position.set(state.tcp[0], state.tcp[2], -state.tcp[1]);
    }
    updateObstaclePosts(state.obstacles);
    updateRejectStation(state.rejectPusher);
    const buffered = state.feedMode === 'buffered';
    const burstRunning = Boolean(state.overfeedPhase) && state.overfeedPhase !== 'complete';
    pickWindow.visible = burstRunning;
    updateBufferMarker(buffered, state.bufferCongested);
    updateBufferStation(buffered, state);
    const q = state.q || INITIAL_Q;
    robot.head.rotation.y = q[0];
    robot.elbow.rotation.y = q[1];
    robot.wrist.position.y = -q[2];
    robot.tool.rotation.y = -q[3];
    const [startX, startY, startZ] = geometry.objectStart;
    const object = state.object || { x: startX, y: startY, z: startZ, visible: true, status: 'incoming' };
    const closeSpan = (state.captureTime || 0) - (state.touchTime || 0);
    const closing = state.phase === 'tracking' && object.status === 'tracked' && closeSpan > 0;
    const grip = state.vacuumOn ? 1 : closing
      ? THREE.MathUtils.smoothstep(state.time, state.touchTime, state.captureTime)
      : 0;
    const jawPosition = THREE.MathUtils.lerp(0.0245, 0.020, grip);
    robot.left.position.x = -jawPosition;
    robot.right.position.x = jawPosition;
    robot.vacuumLamp.visible = Boolean(state.vacuumOn);
    const showPiece = (item, pose) => {
      item.part.visible = Boolean(pose) && pose.visible !== false && [pose.x, pose.y, pose.z].every(Number.isFinite);
      if (!item.part.visible) return;
      item.part.position.set(pose.x, pose.z, -pose.y);
      item.part.rotation.y = pose.yaw || 0;
      for (const [shape, body] of Object.entries(item.variants)) {
        body.visible = shape === (pose.shape || 'rectangle');
        body.material = pose.status === 'rejected' || pose.defective ? materials.red : pose.status === 'missed' ? materials.steel
          : pose.color === 'orange' ? materials.packageOrange : materials.packageCyan;
      }
    };
    showPiece(tracking, state.visionEnabled && object.status === 'placed' ? null : object);
    const items = state.beltItems ?? [];
    while (beltPieces.length < items.length) beltPieces.push(makeWorkpiece(scene, materials));
    beltPieces.forEach((piece, index) => showPiece(piece, items[index]));
    for (const [index, color] of ['cyan', 'orange'].entries()) {
      showPiece(placedPieces[index], state.visionEnabled ? state.placedItems?.findLast(piece => piece.color === color) : null);
    }
    showPiece(rejectedPiece, state.rejectTrayItem);
    outputs[1].visible = Boolean(state.visionEnabled);
    const target = state.target;
    const monitor = target && [target[0], target[1], target[2]].every(Number.isFinite)
      && state.running && ['approach', 'tracking', 'lower'].includes(state.phase);
    tracking.marker.visible = Boolean(monitor);
    tracking.stem.visible = Boolean(monitor);
    if (monitor) {
      tracking.marker.position.set(target[0], target[2] + 0.0028, -target[1]);
      tracking.stem.position.copy(tracking.marker.position);
    }
    const light = state.fault ? 2 : state.running ? 0 : 1;
    for (let i = 0; i < beacon.length; i++) {
      beacon[i].scale.x = beacon[i].scale.z = light === i ? 1.12 : 0.84;
    }
    visionBeam.opacity = state.fault ? 0.03 : state.running ? 0.11 : 0.05;
    const travel = Number.isFinite(state.beltTravel) ? state.beltTravel : geometry.beltDirection * (state.encoder || 0) * ENCODER_PITCH;
    updateBelt(travel, burstRunning ? state.pickBeltTravel : travel);
    render();
  }

  function pointerDown(event) {
    if (event.button === 2) return;
    drag = { x: event.clientX, y: event.clientY, id: event.pointerId };
    canvas.setPointerCapture?.(event.pointerId);
    canvas.classList.add('orbiting');
  }

  function pointerMove(event) {
    if (drag?.id !== event.pointerId) return;
    view.azimuth -= (event.clientX - drag.x) * 0.007;
    view.polar = THREE.MathUtils.clamp(view.polar - (event.clientY - drag.y) * 0.007, 0.04, 1.53);
    drag.x = event.clientX;
    drag.y = event.clientY;
    render();
  }

  function pointerUp(event) {
    if (drag?.id !== event.pointerId) return;
    drag = null;
    canvas.classList.remove('orbiting');
  }

  function wheel(event) {
    if (event.cancelable) event.preventDefault();
    view.distance = THREE.MathUtils.clamp(view.distance * Math.exp(event.deltaY * 0.0012), 0.42, 2.95);
    render();
  }

  function resetView() {
    setView(selectedView);
  }

  canvas.addEventListener('pointerdown', pointerDown);
  canvas.addEventListener('pointermove', pointerMove);
  canvas.addEventListener('pointerup', pointerUp);
  canvas.addEventListener('pointercancel', pointerUp);
  canvas.addEventListener('lostpointercapture', pointerUp);
  canvas.addEventListener('wheel', wheel, { passive: false });
  canvas.addEventListener('dblclick', resetView);
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();
  update();

  function dispose() {
    if (removed) return;
    removed = true;
    observer.disconnect();
    canvas.removeEventListener('pointerdown', pointerDown);
    canvas.removeEventListener('pointermove', pointerMove);
    canvas.removeEventListener('pointerup', pointerUp);
    canvas.removeEventListener('pointercancel', pointerUp);
    canvas.removeEventListener('lostpointercapture', pointerUp);
    canvas.removeEventListener('wheel', wheel);
    canvas.removeEventListener('dblclick', resetView);
    const geometries = new Set();
    const disposableMaterials = new Set();
    scene.traverse(object => {
      if (object.geometry) geometries.add(object.geometry);
      if (object.material) disposableMaterials.add(object.material);
    });
    for (const geometry of geometries) geometry.dispose();
    for (const material of disposableMaterials) {
      material.map?.dispose();
      material.dispose();
    }
    renderer.dispose();
  }

  return { update, setView, setWorkspaceVisible, setTeachingAxesVisible, resetView, resize, dispose };
}
