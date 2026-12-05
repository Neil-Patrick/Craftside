import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ISLAND } from '../data/island';
import { onReducedMotionChange, prefersReducedMotion } from '../motion';
import { asset, cssVar } from '../ui/dom';
import { Effects } from './effects';
import { addLights } from './lights';
import { fixMaterials } from './materials';

export interface IslandView {
  /** One key step: turn around the table (+1 = right) and tilt (+1 = look from higher up). */
  look(turn: number, tilt: number): void;
  dispose(): void;
}

interface Options {
  /** 0..1 while the model and textures load. */
  onProgress?: (share: number) => void;
}

/** Small screens: bloom at half resolution (it is blurred anyway) to spare phone GPUs. */
const SMALL_SCREEN_PX = 900;

function findAll(root: THREE.Object3D, name: string): THREE.Object3D[] {
  const out: THREE.Object3D[] = [];
  // Blender names copies FX_Glyph.001; three.js drops the dot when loading (FX_Glyph001).
  const re = new RegExp(`^${name}([._]?\\d+)?$`);
  root.traverse((o) => {
    if (re.test(o.name)) out.push(o);
  });
  return out;
}

/** World positions of the amethyst blocks' vertices, thinned out: where sparkles start. */
function amethystPoints(root: THREE.Object3D): THREE.Vector3[] {
  const out: THREE.Vector3[] = [];
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (![obj.material].flat().some((m: THREE.Material) => m.name.includes('amethyst'))) return;
    const pos = obj.geometry.getAttribute('position');
    for (let i = 0; i < pos.count; i += 8) out.push(new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(obj.matrixWorld));
  });
  return out;
}

/**
 * Opens the 3D island in `container` (own canvas, separate from the Phaser game).
 * Resolves once the model and its textures are loaded and the render loop runs.
 */
export async function openIsland(container: HTMLElement, { onProgress }: Options = {}): Promise<IslandView> {
  const missing: string[] = [];
  const manager = new THREE.LoadingManager();
  manager.onProgress = (_url, loaded, total) => onProgress?.(total ? loaded / total : 0);
  manager.onError = (url) => missing.push(url.split('/').pop() ?? url);

  const gltf = await new GLTFLoader(manager).loadAsync(asset(ISLAND.model));
  const island = gltf.scene;
  island.updateMatrixWorld(true);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(cssVar('--color-island-bg'));
  scene.add(island);

  const unknownTints = fixMaterials(island);
  const N = ISLAND.nodes;
  const book = island.getObjectByName(N.book);
  const portal = island.getObjectByName(N.portal) as THREE.Mesh | undefined;
  const glyphs = findAll(island, N.glyph);
  const flames = findAll(island, N.flame);
  const notFound = [
    ...unknownTints.map((t) => `material ${t}`),
    ...(book ? [] : [N.book]),
    ...(portal ? [] : [N.portal]),
    ...(glyphs.length ? [] : [N.glyph]),
    ...(flames.length ? [] : [N.flame]),
  ];
  if (notFound.length) console.warn(`Craftside: not found in ${ISLAND.model}: ${notFound.join(', ')}. Renamed in Blender?`);
  if (missing.length) console.warn(`Craftside: ${missing.length} island textures are missing. Run "npm run textures" (see README).`);

  const target = book ? book.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3();
  const portalCenter = portal ? new THREE.Box3().setFromObject(portal).getCenter(new THREE.Vector3()) : undefined;
  const lightCount = addLights(scene, island, { book: target, portal: portalCenter }, flames);
  const effects = new Effects(scene, glyphs, flames, portal, amethystPoints(island));

  // Renderer and camera
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.domElement.classList.add('island-canvas');
  container.append(renderer.domElement);

  const C = ISLAND.camera;
  const camera = new THREE.PerspectiveCamera(C.fov, 1, 0.1, 400);
  camera.position.copy(target).addScaledVector(new THREE.Vector3(...C.from).normalize(), C.distance);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.copy(target);
  Object.assign(controls, {
    enablePan: false,
    minDistance: C.minDistance,
    maxDistance: C.maxDistance,
    minPolarAngle: C.minPolar,
    maxPolarAngle: C.maxPolar,
  });

  // Bloom: only the brightest parts glow (emissive glyphs, flames, portal, lanterns).
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const B = ISLAND.bloom;
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), B.strength, B.radius, B.threshold);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  const resize = () => {
    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    renderer.setSize(w, h, false);
    composer.setSize(w, h);
    const scale = Math.min(w, h) < SMALL_SCREEN_PX ? 0.5 : 1;
    bloom.resolution.set(w * scale, h * scale);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(container);
  resize();

  const setMotion = (reduced: boolean) => {
    controls.enableDamping = !reduced;
    effects.setReducedMotion(reduced);
  };
  setMotion(prefersReducedMotion());
  const stopMotion = onReducedMotionChange(setMotion);

  const timer = new THREE.Timer();
  let frames = 0;
  renderer.setAnimationLoop((time) => {
    timer.update(time);
    const dt = Math.min(timer.getDelta(), 0.1); // a hidden tab must not make particles jump
    controls.update(dt);
    effects.update(dt, camera);
    composer.render(dt);
    frames++;
  });

  const spherical = new THREE.Spherical();
  const offset = new THREE.Vector3();
  const orbit = (dAzimuth: number, dPolar: number) => {
    offset.copy(camera.position).sub(controls.target);
    spherical.setFromVector3(offset);
    spherical.theta += dAzimuth;
    spherical.phi = THREE.MathUtils.clamp(spherical.phi - dPolar, C.minPolar, C.maxPolar);
    camera.position.copy(controls.target).add(offset.setFromSpherical(spherical));
    controls.update();
  };

  // Portrait screens see less sideways: start further back, and higher so the trees in front don't block it.
  const narrow = THREE.MathUtils.clamp(1 / camera.aspect, 1, C.maxDistance / C.distance);
  camera.position.sub(target).multiplyScalar(narrow).add(target);
  orbit(0, (narrow - 1) * C.narrowTilt);

  // Automated UI checks (?e2e) read the island's state.
  const e2e = new URLSearchParams(window.location.search).has('e2e');
  const hook = window as unknown as { __craftsideIsland?: { state: () => unknown } };
  if (e2e) {
    hook.__craftsideIsland = {
      state: () => ({
        missingTextures: missing,
        notFound,
        glyphs: glyphs.length,
        flames: flames.length,
        lights: lightCount,
        particles: effects.particleCount,
        damping: controls.enableDamping,
        frames,
        cameraAzimuth: spherical.setFromVector3(offset.copy(camera.position).sub(controls.target)).theta,
      }),
    };
  }

  return {
    look: (turn, tilt) => orbit(turn * C.keyStep, tilt * C.keyStep),
    dispose() {
      renderer.setAnimationLoop(null);
      observer.disconnect();
      stopMotion();
      controls.dispose();
      effects.dispose();
      composer.dispose();
      const textures = new Set<THREE.Texture>();
      scene.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        obj.geometry.dispose();
        for (const m of [obj.material].flat() as THREE.MeshStandardMaterial[]) {
          for (const v of Object.values(m)) if (v instanceof THREE.Texture) textures.add(v);
          m.dispose();
        }
      });
      for (const t of textures) t.dispose();
      renderer.dispose();
      renderer.domElement.remove();
      if (e2e) delete hook.__craftsideIsland;
    },
  };
}
