import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/addons/postprocessing/Pass.js';

export interface OutlineSettings {
  color: string;
  /** In CSS pixels (scaled by the device pixel ratio, so it stays crisp). */
  width: number;
  opacity: number;
  /** Materials (by name) that do not hide the character: plants and effects you see through. */
  ignore: RegExp;
}

/** The character's meshes are on this camera layer too; the mask is drawn from it alone. */
const LAYER = 1;
/** A character pixel this far (world units) behind the scene's surface counts as hidden. */
const HIDDEN_MARGIN = 0.02;
/** Animated limbs reach past the character's bounding box (taken once, at rest): the outline's area is padded. */
const BOUNDS_PAD = 0.4;

const MASK_PARS = /* glsl */ `
uniform sampler2D sceneDepth;
uniform float cameraNear;
uniform float cameraFar;
float viewZOf(float depth) {
  return (cameraNear * cameraFar) / ((cameraFar - cameraNear) * depth - cameraFar);
}
void main() {`;

// R: the character's nearest surface is hidden behind the scene here. G: the character is here at all.
const MASK_MAIN = /* glsl */ `
  float sceneZ = viewZOf(texelFetch(sceneDepth, ivec2(gl_FragCoord.xy), 0).r);
  gl_FragColor = vec4(viewZOf(gl_FragCoord.z) < sceneZ - ${HIDDEN_MARGIN.toFixed(3)} ? 1.0 : 0.0, 1.0, 0.0, 1.0);`;

// Outside the character only, where a hidden pixel lies within RADIUS (a square, for blocky corners).
const EDGE_VERTEX = /* glsl */ `
void main() {
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const EDGE_FRAGMENT = /* glsl */ `
uniform sampler2D mask;
uniform vec3 color;
uniform float opacity;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  if (texelFetch(mask, p, 0).g > 0.5) discard;
  ivec2 last = textureSize(mask, 0) - 1;
  float hidden = 0.0;
  for (int y = -RADIUS; y <= RADIUS; y++) {
    for (int x = -RADIUS; x <= RADIUS; x++) hidden = max(hidden, texelFetch(mask, clamp(p + ivec2(x, y), ivec2(0), last), 0).r);
  }
  if (hidden < 0.5) discard;
  gl_FragColor = vec4(color, opacity);
  #include <colorspace_fragment>
}`;

interface Swap {
  mesh: THREE.Mesh;
  own: THREE.Material | THREE.Material[];
  mask: THREE.Material | THREE.Material[];
}

/**
 * An outline around the parts of the character that blocks hide (like Minecraft's Glowing effect); nothing
 * when it is in full view. Two steps:
 * 1. As a composer pass right after the scene: the scene's depth without the character and without what
 *    `ignore` names (grass, petals, flames: you see through them) goes into its own depth texture; then
 *    the character alone is drawn into a mask (nearest surface wins), R = hidden (behind that depth), G = covered.
 * 2. `draw()` after the composer: on the screen, pixels outside the character (G = 0) within `width` of a
 *    hidden one (R = 1) get the outline color, limited to the character's screen area. Drawn after tone
 *    mapping and bloom, so the color is exactly the setting's.
 */
export class CharacterOutline extends Pass {
  private readonly target = new THREE.WebGLRenderTarget(1, 1, { generateMipmaps: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  private readonly uniforms = {
    sceneDepth: { value: null as THREE.Texture | null },
    cameraNear: { value: 0.1 },
    cameraFar: { value: 1 },
  };
  /** Depth of what can hide the character (no plants or effects). */
  private readonly occluders = new THREE.WebGLRenderTarget(1, 1, { generateMipmaps: false, depthTexture: new THREE.DepthTexture(1, 1) });
  private readonly depthOnly = new THREE.MeshBasicMaterial({ colorWrite: false });
  /** Meshes left out of the occluders' depth: the character and the ignored materials. */
  private readonly skip: THREE.Object3D[] = [];
  private readonly swaps: Swap[] = [];
  private readonly masks: THREE.Material[] = [];
  private readonly edge: THREE.ShaderMaterial;
  private readonly quad: FullScreenQuad;
  private radius = 0;
  // Reused every frame.
  private readonly clearColor = new THREE.Color();
  private readonly box = new THREE.Box3();
  private readonly corner = new THREE.Vector3();
  private readonly size = new THREE.Vector2();

  constructor(
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.Camera,
    private readonly character: THREE.Object3D,
    private readonly settings: OutlineSettings,
  ) {
    super();
    this.needsSwap = false;
    const byMaterial = new Map<THREE.Material, THREE.Material>();
    const maskOf = (m: THREE.Material) => {
      let mask = byMaterial.get(m);
      if (!mask) byMaterial.set(m, (mask = this.maskMaterial(m)));
      return mask;
    };
    character.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      obj.layers.enable(LAYER);
      const own = obj.material as THREE.Material | THREE.Material[];
      this.swaps.push({ mesh: obj, own, mask: Array.isArray(own) ? own.map(maskOf) : maskOf(own) });
    });
    this.masks.push(...byMaterial.values());
    this.skip.push(...this.swaps.map((s) => s.mesh));
    scene.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const mats = [obj.material].flat() as THREE.Material[];
      if (mats.length && mats.every((m) => settings.ignore.test(m.name))) this.skip.push(obj);
    });
    this.edge = new THREE.ShaderMaterial({
      defines: { RADIUS: 1 },
      uniforms: {
        mask: { value: this.target.texture },
        color: { value: new THREE.Color(settings.color) },
        opacity: { value: settings.opacity },
      },
      vertexShader: EDGE_VERTEX,
      fragmentShader: EDGE_FRAGMENT,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    this.quad = new FullScreenQuad(this.edge);
  }

  /** The character material's cut-out (alphaTest, map, side), with the mask's output instead of its colors. */
  private maskMaterial(source: THREE.Material): THREE.Material {
    const src = source as THREE.MeshStandardMaterial;
    const mask = new THREE.MeshBasicMaterial({ map: src.map ?? null, alphaTest: src.alphaTest, side: src.side, fog: false });
    mask.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.fragmentShader = shader.fragmentShader.replace('void main() {', MASK_PARS).replace('#include <dithering_fragment>', MASK_MAIN);
    };
    return mask;
  }

  setSize(width: number, height: number): void {
    // The composer's targets and the canvas truncate fractional sizes too: one mask pixel per screen pixel.
    this.target.setSize(Math.floor(width), Math.floor(height));
    this.occluders.setSize(Math.floor(width), Math.floor(height));
  }

  render(renderer: THREE.WebGLRenderer): void {
    const { scene, camera, uniforms } = this;
    uniforms.sceneDepth.value = this.occluders.depthTexture;
    if (camera instanceof THREE.PerspectiveCamera) {
      uniforms.cameraNear.value = camera.near;
      uniforms.cameraFar.value = camera.far;
    }
    // Without the sky: a colored background would fill the mask.
    const sky = scene.background;
    scene.background = null;
    renderer.getClearColor(this.clearColor);
    const clearAlpha = renderer.getClearAlpha();
    const autoClear = renderer.autoClear;

    // What can hide the character: depth only, without it and without plants and effects.
    for (const o of this.skip) o.visible = false;
    scene.overrideMaterial = this.depthOnly;
    renderer.setRenderTarget(this.occluders);
    renderer.clear();
    renderer.render(scene, camera);
    scene.overrideMaterial = null;
    for (const o of this.skip) o.visible = true;

    for (const s of this.swaps) s.mesh.material = s.mask;
    const layers = camera.layers.mask;
    camera.layers.set(LAYER);
    renderer.setRenderTarget(this.target);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.autoClear = false;
    renderer.render(scene, camera);
    renderer.autoClear = autoClear;
    renderer.setClearColor(this.clearColor, clearAlpha);
    camera.layers.mask = layers;
    scene.background = sky;
    for (const s of this.swaps) s.mesh.material = s.own;
  }

  /** The outline, onto the screen; call after the composer has rendered. */
  draw(renderer: THREE.WebGLRenderer): void {
    if (!this.enabled) return;
    const pixelRatio = renderer.getPixelRatio();
    const radius = Math.max(1, Math.round(this.settings.width * pixelRatio));
    if (radius !== this.radius) {
      this.radius = radius;
      this.edge.defines.RADIUS = radius;
      this.edge.needsUpdate = true;
    }
    // Only where the character (and its outline) can be: its box, projected.
    const { box, corner } = this;
    box.setFromObject(this.character).expandByScalar(BOUNDS_PAD);
    let x0 = 1;
    let y0 = 1;
    let x1 = -1;
    let y1 = -1;
    for (let i = 0; i < 8; i++) {
      corner.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).project(this.camera);
      if (Math.abs(corner.z) > 1) {
        // A corner at or behind the camera: the projection is meaningless; take the whole screen.
        [x0, y0, x1, y1] = [-1, -1, 1, 1];
        break;
      }
      x0 = Math.min(x0, corner.x);
      y0 = Math.min(y0, corner.y);
      x1 = Math.max(x1, corner.x);
      y1 = Math.max(y1, corner.y);
    }
    const { x: w, y: h } = renderer.getSize(this.size);
    const pad = (radius + 1) / pixelRatio;
    const left = Math.max(0, ((x0 + 1) / 2) * w - pad);
    const bottom = Math.max(0, ((y0 + 1) / 2) * h - pad);
    const right = Math.min(w, ((x1 + 1) / 2) * w + pad);
    const top = Math.min(h, ((y1 + 1) / 2) * h + pad);
    if (right <= left || top <= bottom) return; // off screen

    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setRenderTarget(null);
    renderer.setScissor(left, bottom, right - left, top - bottom);
    renderer.setScissorTest(true);
    this.quad.render(renderer);
    renderer.setScissorTest(false);
    renderer.autoClear = autoClear;
  }

  dispose(): void {
    this.target.dispose();
    this.occluders.depthTexture?.dispose();
    this.occluders.dispose();
    this.depthOnly.dispose();
    for (const m of this.masks) m.dispose();
    this.edge.dispose();
    this.quad.dispose();
  }
}
