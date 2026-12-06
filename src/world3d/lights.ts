import * as THREE from 'three';
import { ISLAND } from '../data/island';
import type { Lighting } from './time-of-day';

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

/** Blocks and plants cast and receive shadows (cut-out leaves cast leaf-shaped ones); effects and glass do not. */
function castShadows(root: THREE.Object3D, light: THREE.DirectionalLight): void {
  const S = ISLAND.shadows;
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const on = !([obj.material].flat() as THREE.Material[]).some((m) => noShadow(m.name));
    obj.castShadow = on;
    obj.receiveShadow = on;
  });
  light.shadow.mapSize.set(S.mapSize, S.mapSize);
  light.shadow.bias = S.bias;
  light.shadow.normalBias = S.normalBias;
}

export interface IslandLights {
  /** Number of lights in the scene. */
  count: number;
  /** Sets the sky, the sun or moon, the sky fill, the lamps' strength and bloom for a time of day. */
  apply(lighting: Lighting, bloom: { strength: number }): void;
  /** Sun or moon shadows on or off (the renderer's shadow map must follow; see start.ts). */
  setShadows(on: boolean): void;
}

/**
 * The sun or moon (one directional light; casts shadows when `shadows`, switchable later), a sky fill, the table and portal
 * lights, and a capped number of point lights at light blocks. Their colors and strengths come from the
 * time of day (apply).
 */
export function addLights(
  scene: THREE.Scene,
  root: THREE.Object3D,
  at: { book?: THREE.Vector3; portal?: THREE.Vector3 },
  flames: THREE.Object3D[],
  shadows: boolean,
): IslandLights {
  const L = ISLAND.lights;
  const main = new THREE.DirectionalLight();
  const fill = new THREE.HemisphereLight();
  scene.add(main, main.target, fill);
  // The shadow camera covers the island's bounds from any direction (a sphere looks the same from all sides).
  const sphere = new THREE.Box3().setFromObject(root).getBoundingSphere(new THREE.Sphere());
  main.target.position.copy(sphere.center);
  // Shadows are prepared either way, so the setting can switch them on and off while the island is open.
  castShadows(root, main);
  const cam = main.shadow.camera;
  Object.assign(cam, { left: -sphere.radius, right: sphere.radius, top: sphere.radius, bottom: -sphere.radius, near: 0.5, far: sphere.radius * 4 });
  cam.updateProjectionMatrix();
  main.castShadow = shadows;

  const lamps: { light: THREE.PointLight; intensity: number }[] = [];
  const point = (color: string, intensity: number, distance: number, p: THREE.Vector3) => {
    const light = new THREE.PointLight(color, intensity, distance, 2);
    light.position.copy(p);
    scene.add(light);
    lamps.push({ light, intensity });
  };
  if (at.book) point(L.table.color, L.table.intensity, L.table.distance, at.book.clone().setY(at.book.y + L.table.offsetY));
  if (at.portal) point(L.portal.color, L.portal.intensity, L.portal.distance, at.portal);
  for (const g of lightGroups(root, flames).slice(0, L.groups.max)) {
    const s = L.groups.sources[g.source];
    point(s.color, s.intensity, s.distance, g.position);
  }

  return {
    count: 2 + lamps.length,
    apply(lighting, bloom) {
      scene.background = lighting.sky;
      main.color.copy(lighting.light.color);
      main.intensity = lighting.light.intensity;
      main.position.copy(sphere.center).addScaledVector(lighting.light.direction, sphere.radius * 2);
      fill.color.copy(lighting.ambient.sky);
      fill.groundColor.copy(lighting.ambient.ground);
      fill.intensity = lighting.ambient.intensity;
      for (const l of lamps) l.light.intensity = l.intensity * lighting.lamps;
      bloom.strength = lighting.bloom;
    },
    setShadows(on) {
      main.castShadow = on;
    },
  };
}
