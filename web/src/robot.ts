import * as THREE from "three";
import { SVGLoader } from "three/addons/loaders/SVGLoader.js";

/** public/hurzeka.svg ikonunun üç boyutlu hâli. Ölçüler ikonun 500x500 çizim alanındadır; dış hatlar ikonla aynıdır. */
const HEAD = "M449.96,266.44c0,28.24-3.36,58.02-5.42,73.63-3.12,23.62-14.46,45.52-32.45,61.14-17.23,14.95-39.72,23.99-64.32,23.99H151.87c-24.6,0-47.09-9.04-64.32-23.99-17.99-15.62-29.34-37.53-32.45-61.15-2.06-15.61-5.41-45.39-5.41-73.62s3.35-58.02,5.41-73.63c3.11-23.62,14.46-45.53,32.45-61.15,17.23-14.95,39.71-24,64.32-24h195.9c24.6,0,47.09,9.05,64.32,24,18,15.62,29.34,37.53,32.46,61.16C446.6,208.43,449.96,238.21,449.96,266.44Z";
const TAIL = "M272.52,425.2l-63.66,54.26c-9.37,7.99-23.88,3.08-26.48-8.95l-9.79-45.31L160,350H285Z";
const EAR = "M67.59,266.44c0,44.12-7.26,91.72-7.26,91.72-14.61-5.28-46.75-24.53-46.75-91.73s32.13-86.43,46.75-91.71C60.33,174.72,67.59,222.32,67.59,266.44Z";
const S = 0.0088, C = 250;
const X = (x: number) => (x - C) * S, Y = (y: number) => (C - y) * S;

/** Dış hattın, merkezden her yöne uzaklığı. */
function radial(path: string, cx: number, cy: number) {
  const sub = new SVGLoader().parse(`<svg xmlns="http://www.w3.org/2000/svg"><path d="${path}"/></svg>`).paths[0].subPaths[0], pts = sub.getPoints(24);
  return (a: number) => {
    const dx = Math.cos(a), dy = Math.sin(a); let best = 0;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], q = pts[(i + 1) % pts.length], ex = q.x - p.x, ey = q.y - p.y, det = ex * dy - ey * dx;
      if (Math.abs(det) < 1e-9) continue;
      const px = p.x - cx, py = p.y - cy, t = (ex * py - ey * px) / det, u = (dx * py - dy * px) / det;
      if (u >= -1e-6 && u <= 1 + 1e-6 && t > best) best = t;
    }
    return best;
  };
}
/** Dış hattı koruyarak şişirilmiş, önü hafif düz gövde. n büyüdükçe ön yüz düzleşir. */
function inflate(path: string, cx: number, cy: number, depth: number, n: number, around = 192, rings = 72) {
  const r = radial(path, cx, cy), R = Array.from({ length: around }, (_, i) => r((i / around) * Math.PI * 2));
  const pos = [X(cx), Y(cy), depth * S], idx: number[] = [];
  for (let j = 1; j < rings; j++) {
    const f = (j / rings) * Math.PI, s = Math.sin(f) ** (2 / n), z = Math.sign(Math.cos(f)) * Math.abs(Math.cos(f)) ** (2 / n) * depth * S;
    for (let i = 0; i < around; i++) { const a = (i / around) * Math.PI * 2; pos.push(X(cx + Math.cos(a) * R[i] * s), Y(cy + Math.sin(a) * R[i] * s), z); }
  }
  const last = pos.length / 3; pos.push(X(cx), Y(cy), -depth * S);
  const at = (j: number, i: number) => 1 + (j - 1) * around + (i % around);
  for (let i = 0; i < around; i++) {
    idx.push(0, at(1, i + 1), at(1, i), last, at(rings - 1, i), at(rings - 1, i + 1));
    for (let j = 1; j < rings - 1; j++) idx.push(at(j, i), at(j, i + 1), at(j + 1, i), at(j, i + 1), at(j + 1, i + 1), at(j + 1, i));
  }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return { g, z: (x: number, y: number) => { const q = Math.hypot(x - cx, y - cy) / r(Math.atan2(y - cy, x - cx)); return depth * Math.max(0, 1 - q ** n) ** (1 / n) * S; } };
}

export function makeRobot() {
  const root = new THREE.Group(), trash: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(x: T) => { trash.push(x); return x; };
  const shell = (color: string) => keep(new THREE.MeshPhysicalMaterial({ color, roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.16 }));
  const blue = shell("#4873b9"), deep = shell("#3c62ae");
  const white = keep(new THREE.MeshPhysicalMaterial({ color: "#fff", roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.1, emissive: "#fff", emissiveIntensity: 0.28 }));
  const add = (g: THREE.BufferGeometry, m: THREE.Material, to: THREE.Object3D = root) => { const x = new THREE.Mesh(keep(g), m); to.add(x); return x; };

  const head = inflate(HEAD, 249.8, 266.4, 150, 2.7);
  add(head.g, blue); add(inflate(TAIL, 212, 415, 62, 2.3, 144, 48).g, blue);
  const ear = inflate(EAR, 48, 266.4, 84, 2.3, 120, 48).g;
  add(ear, deep);
  const mirrored = add(ear.clone(), deep); mirrored.rotation.y = Math.PI; mirrored.position.x = 2 * X(249.82); // ikonun dikey ekseni

  // Anten: ikondaki yan hattın kendi ekseni etrafında döndürülmüşü.
  const antenna = new THREE.Group(); antenna.position.set(X(249.8), Y(122), 0); root.add(antenna);
  const side: THREE.Vector2[] = [];
  for (let i = 0; i <= 40; i++) { const a = (i / 40) * Math.PI * 0.76; side.push(new THREE.Vector2(Math.sin(a) * 37.2, 75.5 + Math.cos(a) * 37.2)); }
  const end = side[side.length - 1], neck = new THREE.CubicBezierCurve(end, new THREE.Vector2(end.x - 5.5, end.y - 5.8), new THREE.Vector2(17.5, 37), new THREE.Vector2(17.5, 29));
  side.push(...neck.getPoints(16).slice(1), new THREE.Vector2(17.5, -22));
  add(new THREE.LatheGeometry(side.reverse().map(p => p.multiplyScalar(S)), 64), deep, antenna);

  // Yüz, kafanın eğimli yüzeyine oturur.
  const normal = (x: number, y: number) => new THREE.Vector3(-(head.z(x + 1, y) - head.z(x - 1, y)) / (2 * S), (head.z(x, y + 1) - head.z(x, y - 1)) / (2 * S), 1).normalize();
  const ball = keep(new THREE.SphereGeometry(1, 48, 32)), front = new THREE.Vector3(0, 0, 1);
  const eyes = [156.4, 343.24].map(x => {
    const e = new THREE.Mesh(ball, white); e.position.set(X(x), Y(251.58), head.z(x, 251.58)); e.quaternion.setFromUnitVectors(front, normal(x, 251.58));
    e.scale.set(36.7 * S, 39.6 * S, 13 * S); root.add(e); return e;
  });
  const smile = new THREE.CubicBezierCurve(new THREE.Vector2(181.2, 322), new THREE.Vector2(214, 342.6), new THREE.Vector2(285.6, 342.6), new THREE.Vector2(318.4, 322)).getPoints(40)
    .map(p => new THREE.Vector3(X(p.x), Y(p.y), head.z(p.x, p.y) + 1.5 * S));
  add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(smile), 80, 7.35 * S, 20), white);
  for (const p of [smile[0], smile[40]]) { const c = new THREE.Mesh(ball, white); c.position.copy(p); c.scale.setScalar(7.35 * S); root.add(c); }

  return { root, antenna, blink: (open: number) => eyes.forEach(e => { e.scale.y = 39.6 * S * Math.max(0.07, open); }), dispose: () => trash.forEach(x => x.dispose()) };
}
