import * as THREE from './vendor/three.module.js';
import { maxBearing, workspaceBounds } from './workspace.mjs';

const ARC_SEGMENTS = 120;
const SIDE_SEGMENTS = 56;
const HOLE_SEGMENTS = 96;
const TAU = Math.PI * 2;
const color = 0x68ddf4;

function polar(radius, angle) {
  return new THREE.Vector2(radius * Math.cos(angle), radius * Math.sin(angle));
}

function footprint() {
  const { innerRadius, outerRadius, fullCircleRadius } = workspaceBounds;
  const outerBearing = maxBearing(outerRadius);
  const outer = Array.from({ length: ARC_SEGMENTS + 1 }, (_, index) =>
    polar(outerRadius, -outerBearing + 2 * outerBearing * index / ARC_SEGMENTS));
  // At smaller radii both elbow branches together reach every bearing. Only
  // the outer annulus needs the two curved rear edges.
  const shoulderSide = Array.from({ length: SIDE_SEGMENTS - 1 }, (_, index) => {
    const radius = THREE.MathUtils.lerp(outerRadius, fullCircleRadius, (index + 1) / SIDE_SEGMENTS);
    return polar(radius, maxBearing(radius));
  });
  outer.push(...shoulderSide, new THREE.Vector2(-fullCircleRadius, 0));
  for (const point of shoulderSide.reverse()) outer.push(new THREE.Vector2(point.x, -point.y));
  const inner = Array.from({ length: HOLE_SEGMENTS }, (_, index) => polar(innerRadius, TAU * index / HOLE_SEGMENTS));
  return { outer, inner };
}

function border(points, height, opacity) {
  const geometry = new THREE.BufferGeometry().setFromPoints(points.map((p) => new THREE.Vector3(p.x, height, -p.y)));
  return new THREE.LineLoop(geometry, new THREE.LineBasicMaterial({
    color, opacity, transparent: true, depthWrite: false, toneMapped: false,
  }));
}

function walls(contours, base, top) {
  const vertices = [];
  for (const contour of contours) {
    for (let index = 0; index < contour.length; index++) {
      const a = contour[index];
      const b = contour[(index + 1) % contour.length];
      vertices.push(a.x, base, -a.y, b.x, base, -b.y, b.x, top, -b.y,
        a.x, base, -a.y, b.x, top, -b.y, a.x, top, -a.y);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  return geometry;
}

function transparentSurface(opacity) {
  return new THREE.MeshBasicMaterial({
    color, opacity, transparent: true, depthWrite: false, toneMapped: false,
    side: THREE.DoubleSide, forceSinglePass: true,
  });
}

export function createWorkspaceOverlay() {
  const { zMin, zMax, innerRadius, outerRadius, fullCircleRadius } = workspaceBounds;
  const { outer, inner } = footprint();
  const shape = new THREE.Shape(outer);
  shape.holes.push(new THREE.Path(inner));
  const capGeometry = new THREE.ShapeGeometry(shape);
  capGeometry.rotateX(-Math.PI / 2);
  const lower = new THREE.Mesh(capGeometry, transparentSurface(0.04));
  const upper = new THREE.Mesh(capGeometry, transparentSurface(0.08));
  lower.position.y = zMin;
  upper.position.y = zMax;
  const side = new THREE.Mesh(walls([outer, inner], zMin, zMax), transparentSurface(0.07));

  const guides = [polar(outerRadius, 0), polar(outerRadius, Math.PI / 2),
    polar(outerRadius, -Math.PI / 2), new THREE.Vector2(-fullCircleRadius, 0),
    ...[0, Math.PI / 2, Math.PI, -Math.PI / 2].map((angle) => polar(innerRadius, angle))];
  const guideGeometry = new THREE.BufferGeometry().setFromPoints(guides.flatMap((point) => [
    new THREE.Vector3(point.x, zMin, -point.y), new THREE.Vector3(point.x, zMax, -point.y),
  ]));
  const vertical = new THREE.LineSegments(guideGeometry, new THREE.LineBasicMaterial({
    color, transparent: true, opacity: 0.5, depthWrite: false, toneMapped: false,
  }));

  const overlay = new THREE.Group();
  overlay.name = 'TCP workspace';
  overlay.visible = false;
  overlay.add(lower, upper, side, vertical, border(outer, zMin, 0.50), border(inner, zMin, 0.50),
    border(outer, zMax, 0.92), border(inner, zMax, 0.92));
  return overlay;
}
