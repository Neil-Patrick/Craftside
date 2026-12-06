import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ISLAND, type DayPhase } from '../data/island';
import { onReducedMotionChange, prefersReducedMotion } from '../motion';
import { getSetting, onSettingChange } from '../settings';
import { asset } from '../ui/dom';
import { BlockGrid } from './blocks';
import { Book } from './book';
import { Character, type MoveInput } from './character';
import { Effects } from './effects';
import { Floaters } from './float';
import { addLights } from './lights';
import { fixMaterials } from './materials';
import { CharacterOutline, OutlineGate } from './outline';
import { IslandSounds } from './sounds';
import { islandMinutes, lightingAt } from './time-of-day';

export interface IslandView {
  /** One key step: zoom (+1 = closer). */
  zoom(steps: number): void;
  /** Where the enchanting table's book is on the view (CSS pixels from its top left); false when off view. */
  tableOnView(out: { x: number; y: number }): boolean;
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
  /** The island's clock (minutes since midnight) and phase: at the start and whenever the minute changes. */
  onTime?: (time: { minutes: number; phase: DayPhase }) => void;
  /** The character came near the enchanting table (where its book opens) or left it. */
  onTableNear?: (near: boolean) => void;
  /** The enchanting table was clicked or tapped (not dragged). */
  onTable?: () => void;
}

/** A press that moves less than this (CSS pixels) is a click, not a camera drag. */
const CLICK_SLOP = 6;

/** Small screens: bloom at half resolution (it is blurred anyway) to spare phone GPUs. */
const SMALL_SCREEN_PX = 900;
/** How often the island's clock is read (the light and the shown time change by the minute). */
const CLOCK_CHECK_MS = 5_000;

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

/** Meshes the character can stand on (for the footstep sound's surface). */
function groundMeshes(root: THREE.Object3D): THREE.Object3D[] {
  const out: THREE.Object3D[] = [];
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh && !([obj.material].flat() as THREE.Material[]).every((m) => ISLAND.materials.walkThrough.test(m.name))) out.push(obj);
  });
  return out;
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
export async function openIsland(container: HTMLElement, { characterModel, input, onProgress, onPortal, onTime, onTableNear, onTable }: Options): Promise<IslandView> {
  const missing: string[] = [];
  const manager = new THREE.LoadingManager();
  manager.onProgress = (_url, loaded, total) => onProgress?.(total ? loaded / total : 0);
  manager.onError = (url) => missing.push(url.split('/').pop() ?? url);

  const loader = new GLTFLoader(manager);
  const [gltf, characterGltf] = await Promise.all([loader.loadAsync(asset(ISLAND.model)), loader.loadAsync(asset(characterModel))]);
  const island = gltf.scene;
  island.updateMatrixWorld(true);

  const scene = new THREE.Scene();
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
  // Sun and moon shadows: a setting (off by default on touch devices, to stay smooth), switchable live.
  let shadows = getSetting('shadows');
  const lights = addLights(scene, island, { book: target, portal: portalCenter }, flames, shadows);
  // Sparkles rise from the amethyst; runes fly from the bookshelves into the book.
  const amethyst = pointsOf(island, 'amethyst', 8);
  const effects = new Effects(scene, glyphs, flames, portal, amethyst, {
    shelves: pointsOf(island, 'bookshelf', 1),
    book: book ? target : undefined,
  });
  // Only decor hanging in the air floats: what stands on a block (not on other floating decor) stays put.
  const M = ISLAND.materials;
  const support = new BlockGrid(island, (name) => !M.walkThrough.test(name) && !ISLAND.float.materials.test(name));
  const floaters = new Floaters(island, flames, support);
  const bookMotion = book ? new Book(book) : null;
  if (bookMotion?.missingHalves) console.warn(`Craftside: ${N.book} has no FX_BookHalf children; it cannot open and close.`);

  // Walking stops at every block but small and flat things.
  const grid = new BlockGrid(island, (name) => !M.walkThrough.test(name));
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
  // Shadows are drawn once per frame (by the main pass), not again by the outline's mask.
  renderer.shadowMap.autoUpdate = false;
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

  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType }));
  composer.addPass(new RenderPass(scene, camera));
  // The character's outline where blocks hide it (src/world3d/outline.ts): its mask after the scene, drawn after the composer.
  const outline = new CharacterOutline(scene, camera, character.root, C.outline);
  composer.addPass(outline);
  // It shows only while most of the character is hidden: rays through what can hide it (no plants or effects).
  const occluders = new BlockGrid(island, (name) => !C.outline.ignore.test(name));
  const outlineGate = new OutlineGate(occluders, ISLAND.character.body, C.outline);
  outline.setStrength(0);
  // Bloom: only the brightest parts glow (emissive glyphs, flames, portal, lanterns).
  const B = ISLAND.bloom;
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0, B.radius, B.threshold);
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

  // Light by the time of day (Philippine time); the clock is read every few seconds, the light changes
  // when the minute does.
  let minutes = -1;
  let phase: DayPhase = 'night';
  const applyTime = () => {
    const now = islandMinutes();
    if (now === minutes) return;
    minutes = now;
    const lighting = lightingAt(minutes);
    lights.apply(lighting, bloom);
    phase = lighting.phase;
    onTime?.({ minutes, phase });
  };
  applyTime();
  let lastClock = 0;

  // Sounds load in the background: the island shows without waiting for them.
  const sounds = new IslandSounds(scene, camera, {
    ground: groundMeshes(island),
    book: book ? target : undefined,
    portal: portalCenter,
    amethyst,
    candles: flames.map((f) => f.getWorldPosition(new THREE.Vector3())),
  });
  sounds.resume();
  void sounds.load();

  // Switching shadows recompiles the materials that receive them (a short pause, once).
  const stopShadows = onSettingChange('shadows', (on) => {
    shadows = on;
    renderer.shadowMap.enabled = on;
    lights.setShadows(on);
    scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) for (const m of [obj.material].flat() as THREE.Material[]) m.needsUpdate = true;
    });
  });

  const timer = new THREE.Timer();
  let frames = 0;
  const follow = new THREE.Vector3();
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
      sounds.portalTrigger();
      onPortal?.();
    }
  };
  // The enchanting table: clicked (a press without a drag) by a ray from the camera.
  const tableMeshes: THREE.Object3D[] = [];
  island.traverse((o) => {
    if (o instanceof THREE.Mesh && [o.material].flat().some((m: THREE.Material) => /enchanting_table/.test(m.name))) tableMeshes.push(o);
  });
  if (book) tableMeshes.push(book);
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let pressX = 0;
  let pressY = 0;
  const onPress = (e: PointerEvent) => {
    pressX = e.clientX;
    pressY = e.clientY;
  };
  const onRelease = (e: PointerEvent) => {
    if (!onTable || Math.hypot(e.clientX - pressX, e.clientY - pressY) > CLICK_SLOP) return;
    const rect = canvas.getBoundingClientRect();
    pointer.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    if (raycaster.intersectObjects(tableMeshes, true).length) onTable();
  };
  canvas.addEventListener('pointerdown', onPress);
  canvas.addEventListener('pointerup', onRelease);
  const onView = new THREE.Vector3();

  const cues = { feet: character.position, stepping: false, sprinting: false, landing: 0, bookNear: false, phase: phase as DayPhase };
  renderer.setAnimationLoop((time) => {
    timer.update(time);
    const dt = Math.min(timer.getDelta(), 0.1); // a hidden tab must not make particles jump
    if (time - lastClock > CLOCK_CHECK_MS) {
      lastClock = time;
      applyTime();
    }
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
    effects.update(dt, camera, (bookMotion?.openness ?? 0) > 0.5);
    cues.stepping = character.stepping;
    cues.sprinting = character.sprinting;
    cues.landing = character.landing;
    const near = bookMotion?.near ?? false;
    if (near !== cues.bookNear) onTableNear?.(near);
    cues.bookNear = near;
    cues.phase = phase;
    sounds.update(dt, cues);
    renderer.shadowMap.needsUpdate = shadows;
    outline.setStrength(outlineGate.update(dt, camera.position, character.root.position, reduced));
    composer.render(dt);
    outline.draw(renderer);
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

  // Start behind the character, looking past it toward the table. Portrait screens see less sideways: further back.
  // The first view must be clear (the portal stands right behind the arrival): look from higher up, or
  // else come closer. After that the camera keeps whatever distance the player picks.
  const narrow = THREE.MathUtils.clamp(1 / camera.aspect, 1, 1.6);
  const probe = new THREE.Vector3();
  const clearView = (theta: number, phi: number, radius: number) => {
    offset.setFromSpherical(spherical.set(radius, phi, theta)).divideScalar(radius);
    for (let t = 0.5; t <= radius; t += 0.25) {
      probe.copy(controls.target).addScaledVector(offset, t);
      if (grid.solidAt(probe.x, probe.y, probe.z)) return false;
    }
    return true;
  };
  const startView = (theta: number) => {
    for (let radius = C.distance * narrow; radius >= C.minDistance; radius -= 0.5) {
      for (let phi = C.startPolar; phi >= C.minPolar; phi -= 0.05) if (clearView(theta, phi, radius)) return { phi, radius };
    }
    return { phi: C.startPolar, radius: C.distance * narrow };
  };
  const start = startView(spawn.facing + Math.PI);
  place(spawn.facing + Math.PI, start.phi, start.radius);

  // Automated UI checks (?e2e) read the island's state.
  const e2e = new URLSearchParams(window.location.search).has('e2e');
  const hook = window as unknown as {
    __craftsideIsland?: {
      state: () => unknown;
      teleport: (x: number, y: number, z: number) => void;
      view: (theta: number, phi: number, radius: number) => void;
    };
  };
  if (e2e) {
    hook.__craftsideIsland = {
      state: () => ({
        missingTextures: missing,
        notFound,
        glyphs: glyphs.length,
        flames: flames.length,
        lights: lights.count,
        shadows,
        particles: effects.particleCount,
        glyphsFlying: effects.glyphsFlying,
        floating: floaters.floating,
        resting: floaters.resting,
        book: bookMotion ? { near: bookMotion.near, open: bookMotion.openness } : null,
        portalArmed,
        damping: controls.enableDamping,
        frames,
        cameraAzimuth: current().theta,
        cameraDistance: current().radius,
        blocks: grid.size,
        sprinting: character.sprinting,
        character: {
          x: character.position.x,
          y: character.position.y,
          z: character.position.z,
          animation: character.animation,
          airborne: character.airborne,
        },
        bookAt: { x: target.x, y: target.y, z: target.z },
        portalAt: portalCenter ? { x: portalCenter.x, y: portalCenter.y, z: portalCenter.z } : null,
        timeOfDay: { minutes, phase },
        silhouette: outline.enabled,
        hiddenShare: outlineGate.hiddenShare,
        runesVisible: glyphs.reduce((n, g) => n + (g.visible ? 1 : 0), 0),
        sounds: { ...sounds.debugState(), ambience: phase },
      }),
      teleport: (x, y, z) => character.place(x, y, z),
      // The camera around the character: azimuth and polar angle (radians), distance (clamped like the player's).
      view: (theta, phi, radius) => place(theta, phi, radius),
    };
  }

  return {
    zoom: (steps) => {
      const s = current();
      place(s.theta, s.phi, s.radius / C.zoomStep ** steps);
    },
    tableOnView(out) {
      if (!book) return false;
      onView.copy(target).project(camera);
      if (onView.z > 1 || Math.abs(onView.x) > 1 || Math.abs(onView.y) > 1) return false;
      out.x = ((onView.x + 1) / 2) * canvas.clientWidth;
      out.y = ((1 - onView.y) / 2) * canvas.clientHeight;
      return true;
    },
    dispose() {
      renderer.setAnimationLoop(null);
      canvas.removeEventListener('pointerdown', takeFocus);
      canvas.removeEventListener('pointerdown', onPress);
      canvas.removeEventListener('pointerup', onRelease);
      character.dispose();
      sounds.dispose();
      observer.disconnect();
      stopMotion();
      stopShadows();
      controls.dispose();
      effects.dispose();
      outline.dispose();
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
