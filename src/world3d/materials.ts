import * as THREE from 'three';
import { ISLAND } from '../data/island';

type Textured = THREE.MeshStandardMaterial;
const TEXTURE_SLOTS = ['map', 'emissiveMap', 'normalMap', 'alphaMap', 'roughnessMap', 'metalnessMap'] as const;

const shortName = (name: string) => name.replace(/^minecraft_block-/, '');

/** Crisp texture pixels: nearest neighbour up close, nearest mipmap far away (no shimmering). */
function crisp(texture: THREE.Texture): void {
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestMipmapNearestFilter;
  texture.anisotropy = 1;
  texture.needsUpdate = true;
}

/** Same picture? (Blender exported some color images as their own normal maps.) */
const sameImage = (a: THREE.Texture, b: THREE.Texture | null) => !!b && (a.source === b.source || a.image === b.image);

/**
 * Fixes what the Blender export gets wrong or cannot carry, by material name (see ISLAND.materials):
 * almost every material arrives as "blend", which breaks depth sorting; solid blocks become opaque,
 * plants and glyphs cut out, only glass and the portal stay see-through. Blocks become matte.
 * Returns the names of tint targets that were not found, so a renamed export is noticed.
 */
export function fixMaterials(root: THREE.Object3D): string[] {
  const { blend, cutout, alphaTest, tint, maxEmissive, matte } = ISLAND.materials;
  const tintsFound = new Set<string>();
  const done = new Set<THREE.Material>();

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    for (const mat of [obj.material].flat() as Textured[]) {
      if (done.has(mat)) continue;
      done.add(mat);
      const name = shortName(mat.name);

      for (const slot of TEXTURE_SLOTS) {
        const tex = mat[slot];
        if (tex) crisp(tex);
      }
      if (mat.normalMap && mat.map && sameImage(mat.normalMap, mat.map)) mat.normalMap = null;

      if (blend.test(name)) {
        Object.assign(mat, { transparent: true, depthWrite: false, alphaTest: 0, side: THREE.DoubleSide });
      } else if (cutout.test(name)) {
        Object.assign(mat, { transparent: false, depthWrite: true, alphaTest, side: THREE.DoubleSide });
      } else {
        Object.assign(mat, { transparent: false, depthWrite: true, alphaTest: 0, side: THREE.FrontSide });
      }

      if (matte.test(name)) {
        mat.roughness = 1;
        mat.metalness = 0;
        if (mat instanceof THREE.MeshPhysicalMaterial) mat.specularIntensity = 0; // KHR_materials_specular
      }
      mat.emissiveIntensity = Math.min(mat.emissiveIntensity, maxEmissive);

      const color = tint[name as keyof typeof tint];
      if (color) {
        mat.color.set(color);
        tintsFound.add(name);
      }
      mat.needsUpdate = true;
    }
  });
  return Object.keys(tint).filter((n) => !tintsFound.has(n));
}
