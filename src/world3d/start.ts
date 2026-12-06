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
import { BlockGrid } from './blocks';
import { Book } from './book';
import { Character, type MoveInput } from './character';
import { Effects } from './effects';
import { Floaters } from './float';
import { addLights } from './lights';
import { fixMaterials } from './materials';

export interface IslandView {
  /** One key step: zoom (+1 = closer). */
  zoom(steps: number): void;
  dispose(): void;
}

interface Options {
  /** The chosen character's 3D model (path relative to the site base). */
  characterModel: string;
  /** Held movement directions and jump, read every frame (keyboard and touch buttons write into it). */
  input: MoveInput;
  /** 0..1 while the models and textures load. */
  onProgress?: (share: number) => void;
  /** The character walked into the island's portal (called once). */
  onPortal?: () => void;
}

/** Small screens: bloom at half resolution (it is blurred anyway) to spare phone GPUs. */
const SMALL_SCREEN_PX = 900;
/** Moon shadows on desktop only: touch devices (phones, tablets) skip them to stay smooth. */
const wantShadows = () => !window.matchMedia('(pointer: coarse)').matches;

function findAll(root: THREE.Object3D, name: string): THREE.Object3D[] {
  const out: THREE.Object3D[] = [];
  // Blender names copies FX_Glyph.001; three.js drops the dot when loading (FX_Glyph001).
  const re = new RegExp(`^${name}([._]?\\d+)?$`);
  root.traverse((o) => {
    if (re.test(o.name)) out.push(o);
  });
  return out;
}

/** In front of the portal on the island side (the side nearer the book), facing the book. */
function spawnPoint(portal: THREE.Object3D | undefined, book: THREE.Vector3): { at: THREE.Vector3; facing: number } {
  if (!portal) return { at: book.clone(), facing: 0 };
  const box = new THREE.Box3().setFromObject(portal);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  // The portal is a thin plane: its normal is the thinnest axis, pointing toward the book.
  const normal = size.x < size.z ? new THREE.Vector3(Math.sign(book.x - center.x) || 1, 0, 0) : new THREE.Vector3(0, 0, Math.sign(book.z - center.z) || 1);
  const at = center.addScaledVector(normal, ISLAND.character.spawnFromPortal).setY(box.min.y);
  return { at, facing: Math.atan2(book.x - at.x, book.z - at.z) };
}

/** World positions of the vertices of meshes whose material name contains `part`, thinned out (every `step`th). */
function pointsOf(root: THREE.Object3D, part: string, step: number): THREE.Vector3[] {
  const out: THREE.Vector3[] = [];
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (![obj.material].flat().some((m: THREE.Material) => m.name.includes(part))) return;
    const pos = obj.geometry.getAttribute('position');
    for (let i = 0; i < pos.count; i += step) out.push(new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(obj.matrixWorld));
  });
  return out;
}

/**
 * Opens the 3D island in `container` (own canvas, separate from the Phaser game).
 * Resolves once the model and its textures are loaded and the render loop runs.
 */
export async function openIsland(container: HTMLElement, { characterModel, input, onProgress, onPortal }: Options): Promise<IslandView> {
  const missing: string[] = [];
  const manager = new THREE.LoadingManager();
  manager.onProgress = (_url, loaded, total) => onProgress?.(total ? loaded / total : 0);
  manager.onError = (url) => missing.push(url.split('/').pop() ?? url);

  const loader = new GLTFLoader(manager);
  const [gltf, characterGltf] = await Promise.all([loader.loadAsync(asset(ISLAND.model)), loader.loadAsync(asset(characterModel))]);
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
  const shadows = wantShadows();
  const lightCount = addLights(scene, island, { book: target, portal: portalCenter }, flames, shadows);
  // Sparkles rise from the amethyst; runes fly from the bookshelves into the book.
  const effects = new Effects(scene, glyphs, flames, portal, pointsOf(island, 'amethyst', 8), {
    shelves: pointsOf(island, 'bookshelf', 1),
    book: book ? target : undefined,
  });
  const floaters = new Floaters(island, flames);
  const bookMotion = book ? new Book(book) : null;
  if (bookMotion?.missingHalves) console.warn(`Craftside: ${N.book} has no FX_BookHalf children; it cannot open and close.`);

  // Walking stops at every block but small and flat things; the camera also sees through leaves.
  const M = ISLAND.materials;
  const grid = new BlockGrid(island, (name) => !M.walkThrough.test(name));
  const viewGrid = new BlockGrid(island, (name) => !M.cutout.test(name));
  const spawn = spawnPoint(portal, target);
  const character = new Character(characterGltf, grid, spawn.at, spawn.facing);
  scene.add(character.root);
  if (character.missingAnimations.length) console.warn(`Craftside: ${characterModel} has no ${character.missingAnimations.join(' / ')} animation.`);

  // Renderer and camera
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = shadows;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const canvas = renderer.domElement;
  canvas.classList.add('island-canvas');
  // Focusable, and focused when dragged: focus must never fall back to <body>, where the island's keys would be lost.
  canvas.tabIndex = -1;
  const takeFocus = () => canvas.focus({ preventScroll: true });
  canvas.addEventListener('pointerdown', takeFocus);
  container.append(canvas);

  const C = ISLAND.camera;
  const camera = new THREE.PerspectiveCamera(C.fov, 1, 0.1, 400);
  const lookAt = (out: THREE.Vector3) => out.copy(character.root.position).setY(character.root.position.y + C.lookHeight);

  // Third person: the camera orbits the character and follows it (drag to turn, wheel to zoom).
  const controls = new OrbitControls(camera, canvas);
  lookAt(controls.target);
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

  let reduced = false;
  const setMotion = (r: boolean) => {
    reduced = r;
    controls.enableDamping = !r;
    effects.setReducedMotion(r);
    character.setReducedMotion(r);
    floaters.setReducedMotion(r);
    bookMotion?.setReducedMotion(r);
  };
  setMotion(prefersReducedMotion());
  const stopMotion = onReducedMotionChange(setMotion);

  const timer = new THREE.Timer();
  let frames = 0;
  const follow = new THREE.Vector3();
  const wanted = new THREE.Vector3();
  const ray = new THREE.Vector3();
  const probe = new THREE.Vector3();
  // The island's portal: walking up into its opening (from either side) goes back, once the character has
  // stepped away from it. The opening starts a block above the grass (the frame's bottom row), so the body
  // only has to touch the opening's area, not stand inside the surface.
  const portalBox = portal ? new THREE.Box3().setFromObject(portal) : null;
  if (portalBox) {
    const size = portalBox.getSize(new THREE.Vector3());
    const reach = ISLAND.portalReach; // past the frame's base, on the thin side only
    portalBox.expandByVector(size.x < size.z ? new THREE.Vector3(reach, 0, 0) : new THREE.Vector3(0, 0, reach));
  }
  let portalArmed = false;
  let portalUsed = false;
  const bodyBox = new THREE.Box3();
  const { radius, height } = ISLAND.character.body;
  const checkPortal = () => {
    if (!portalBox || portalUsed) return;
    const p = character.position;
    bodyBox.min.set(p.x - radius, p.y, p.z - radius);
    bodyBox.max.set(p.x + radius, p.y + height, p.z + radius);
    if (!portalArmed) portalArmed = portalBox.distanceToPoint(p) > ISLAND.portalArmDistance;
    else if (portalBox.intersectsBox(bodyBox)) {
      portalUsed = true;
      onPortal?.();
    }
  };
  /** Keeps solid blocks out from between the character and the camera: moves the camera in front of them. */
  const avoidBlocks = () => {
    ray.copy(camera.position).sub(controls.target);
    const length = ray.length();
    ray.divideScalar(length);
    for (let t = C.collisionStep; t < length; t += C.collisionStep) {
      probe.copy(controls.target).addScaledVector(ray, t);
      if (viewGrid.solidAt(probe.x, probe.y, probe.z)) {
        camera.position.copy(controls.target).addScaledVector(ray, Math.max(C.collisionNear, t - C.collisionMargin));
        return;
      }
    }
  };
  renderer.setAnimationLoop((time) => {
    timer.update(time);
    const dt = Math.min(timer.getDelta(), 0.1); // a hidden tab must not make particles jump
    character.update(dt, input, camera);
    checkPortal();
    bookMotion?.update(dt, character.position);
    floaters.update(dt);
    // Move target and camera together, so the view keeps its angle while following.
    lookAt(follow).sub(controls.target);
    if (!reduced) follow.multiplyScalar(Math.min(1, C.follow * dt));
    controls.target.add(follow);
    camera.position.add(follow);
    controls.update(dt);
    // Draw from in front of any blocks in the way, but keep the chosen distance for the next frame.
    wanted.copy(camera.position);
    avoidBlocks();
    effects.update(dt, camera);
    composer.render(dt);
    camera.position.copy(wanted);
    frames++;
  });

  const spherical = new THREE.Spherical();
  const offset = new THREE.Vector3();
  const place = (theta: number, phi: number, radius: number) => {
    spherical.set(THREE.MathUtils.clamp(radius, C.minDistance, C.maxDistance), THREE.MathUtils.clamp(phi, C.minPolar, C.maxPolar), theta);
    camera.position.copy(controls.target).add(offset.setFromSpherical(spherical));
    controls.update();
  };
  const current = () => spherical.setFromVector3(offset.copy(camera.position).sub(controls.target));

  // Start behind the character, looking past it toward the table (blocks in between are avoided). Portrait screens see less sideways: further back.
  const narrow = THREE.MathUtils.clamp(1 / camera.aspect, 1, 1.6);
  place(spawn.facing + Math.PI, C.startPolar, C.distance * narrow);

  // Automated UI checks (?e2e) read the island's state.
  const e2e = new URLSearchParams(window.location.search).has('e2e');
  const hook = window as unknown as { __craftsideIsland?: { state: () => unknown; teleport: (x: number, y: number, z: number) => void } };
  if (e2e) {
    hook.__craftsideIsland = {
      state: () => ({
        missingTextures: missing,
        notFound,
        glyphs: glyphs.length,
        flames: flames.length,
        lights: lightCount,
        shadows,
        particles: effects.particleCount,
        glyphsFlying: effects.glyphsFlying,
        floating: floaters.pieces,
        book: bookMotion ? { near: bookMotion.near, open: bookMotion.openness } : null,
        portalArmed,
        damping: controls.enableDamping,
        frames,
        cameraAzimuth: current().theta,
        cameraDistance: current().radius,
        blocks: grid.size,
        character: {
          x: character.position.x,
          y: character.position.y,
          z: character.position.z,
          animation: character.animation,
          airborne: character.airborne,
        },
        bookAt: { x: target.x, y: target.y, z: target.z },
        portalAt: portalCenter ? { x: portalCenter.x, y: portalCenter.y, z: portalCenter.z } : null,
      }),
      teleport: (x, y, z) => character.place(x, y, z),
    };
  }

  return {
    zoom: (steps) => {
      const s = current();
      place(s.theta, s.phi, s.radius / C.zoomStep ** steps);
    },
    dispose() {
      renderer.setAnimationLoop(null);
      canvas.removeEventListener('pointerdown', takeFocus);
      character.dispose();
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
      canvas.remove();
      if (e2e) delete hook.__craftsideIsland;
    },
  };
}
