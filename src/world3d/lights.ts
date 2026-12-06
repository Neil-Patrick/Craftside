import * as THREE from 'three';
import { ISLAND } from '../data/island';

type Source = keyof typeof ISLAND.lights.groups.sources;

interface Group {
  source: Source;
  sum: THREE.Vector3;
  count: number;
}

/** World-space vertex positions of every mesh whose material name contains `part`. */
function vertices(root: THREE.Object3D, part: string, out: (p: THREE.Vector3) => void): void {
  const p = new THREE.Vector3();
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (![obj.material].flat().some((m: THREE.Material) => m.name.includes(part))) return;
    const pos = obj.geometry.getAttribute('position');
    for (let i = 0; i < pos.count; i++) out(p.fromBufferAttribute(pos, i).applyMatrix4(obj.matrixWorld));
  });
}

/** Greedy grouping: a point joins the first group whose center is within `radius`, else starts one. */
function addTo(groups: Group[], source: Source, p: THREE.Vector3, radius: number): void {
  const center = new THREE.Vector3();
  for (const g of groups) {
    if (g.source !== source) continue;
    if (center.copy(g.sum).divideScalar(g.count).distanceTo(p) <= radius) {
      g.sum.add(p);
      g.count++;
      return;
    }
  }
  groups.push({ source, sum: p.clone(), count: 1 });
}

/** Centers of light-block groups, largest first: where the few point lights go. */
export function lightGroups(root: THREE.Object3D, flames: THREE.Object3D[]): { source: Source; position: THREE.Vector3; size: number }[] {
  const { radius } = ISLAND.lights.groups;
  const groups: Group[] = [];
  vertices(root, 'sea_lantern', (p) => addTo(groups, 'sea_lantern', p, radius));
  vertices(root, 'end_rod', (p) => addTo(groups, 'end_rod', p, radius));
  const w = new THREE.Vector3();
  for (const f of flames) addTo(groups, 'candle', f.getWorldPosition(w), radius);
  // Vertex counts differ per source (a lantern cube has 24, a flame counts 1): rank by blocks, roughly.
  const perBlock: Record<Source, number> = { sea_lantern: 24, end_rod: 24, candle: 1 };
  return groups
    .map((g) => ({ source: g.source, position: g.sum.divideScalar(g.count), size: g.count / perBlock[g.source] }))
    .sort((a, b) => b.size - a.size);
}

/** Things that never cast or receive shadows: see-through materials, the floating effects, and the bobbing
 * decor (its motion is in the vertex shader, which the shadow pass does not run). */
const NO_SHADOW = /stained_glass|portal|glyph|flame|fx_book/;
const noShadow = (name: string) => NO_SHADOW.test(name) || ISLAND.float.materials.test(name);

/**
 * Moon shadows over the whole island: blocks and plants cast and receive (cut-out leaves cast leaf-shaped
 * shadows), the shadow camera is fitted around the island's bounds as seen from the moon.
 */
function castMoonShadows(scene: THREE.Scene, root: THREE.Object3D, moon: THREE.DirectionalLight): void {
  const S = ISLAND.shadows;
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const on = !([obj.material].flat() as THREE.Material[]).some((m) => noShadow(m.name));
    obj.castShadow = on;
    obj.receiveShadow = on;
  });
  const sphere = new THREE.Box3().setFromObject(root).getBoundingSphere(new THREE.Sphere());
  const toMoon = new THREE.Vector3(...ISLAND.lights.moon.position).normalize();
  moon.position.copy(sphere.center).addScaledVector(toMoon, sphere.radius * 2);
  moon.target.position.copy(sphere.center);
  scene.add(moon.target);
  moon.castShadow = true;
  const cam = moon.shadow.camera;
  Object.assign(cam, { left: -sphere.radius, right: sphere.radius, top: sphere.radius, bottom: -sphere.radius, near: 0.5, far: sphere.radius * 4 });
  cam.updateProjectionMatrix();
  moon.shadow.mapSize.set(S.mapSize, S.mapSize);
  moon.shadow.bias = S.bias;
  moon.shadow.normalBias = S.normalBias;
}

/**
 * Moon (the main light; casts shadows when `shadows`), night-sky fill, the table and portal lights, and a
 * capped number of point lights at light blocks. Returns the number of lights.
 */
export function addLights(
  scene: THREE.Scene,
  root: THREE.Object3D,
  at: { book?: THREE.Vector3; portal?: THREE.Vector3 },
  flames: THREE.Object3D[],
  shadows: boolean,
): number {
  const L = ISLAND.lights;
  const moon = new THREE.DirectionalLight(L.moon.color, L.moon.intensity);
  moon.position.set(...L.moon.position);
  scene.add(moon, new THREE.HemisphereLight(L.ambient.sky, L.ambient.ground, L.ambient.intensity));
  if (shadows) castMoonShadows(scene, root, moon);
  let count = 2;

  const point = (color: string, intensity: number, distance: number, p: THREE.Vector3) => {
    const light = new THREE.PointLight(color, intensity, distance, 2);
    light.position.copy(p);
    scene.add(light);
    count++;
  };
  if (at.book) point(L.table.color, L.table.intensity, L.table.distance, at.book.clone().setY(at.book.y + L.table.offsetY));
  if (at.portal) point(L.portal.color, L.portal.intensity, L.portal.distance, at.portal);

  for (const g of lightGroups(root, flames).slice(0, L.groups.max)) {
    const s = L.groups.sources[g.source];
    point(s.color, s.intensity, s.distance, g.position);
  }
  return count;
}
