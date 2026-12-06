import * as THREE from 'three';
import { ISLAND, type DayPhase } from '../data/island';
import { effectiveVolume, onVolumeChange } from '../settings';
import { asset } from '../ui/dom';

/**
 * Sounds on the island, from the local Minecraft install (`npm run textures` copies them into
 * public/assets/mc/sounds/; see scripts/textures.json). Each sound picks one of its variants at random,
 * like the game. Places in the world (book, portal, amethyst, candles) are heard in 3D: louder near them.
 */
const range = (base: string, n: number) => Array.from({ length: n }, (_, i) => `${base}${i + 1}`);
const VARIANTS = {
  grass: range('step/grass', 6),
  wood: range('step/wood', 6),
  stone: range('step/stone', 6),
  bookOpen: range('item/book/open_flip', 3),
  bookClose: range('item/book/close_put', 2),
  amethyst: range('block/amethyst/resonate', 4),
  candle: range('block/candle/ambient', 9),
  dayAmbience: [...range('block/dry_grass/wind', 12), ...range('block/poplar_leaves/ambient', 24)],
  nightAmbience: [...range('block/firefly_bush/firefly_bush', 11), 'block/deadbush/sandblock_version/crickets', 'block/deadbush/sandblock_version/insect1'],
  portalHum: ['portal/portal'],
  portalTrigger: ['portal/trigger'],
} as const;
type SoundName = keyof typeof VARIANTS;
type Surface = 'grass' | 'wood' | 'stone';

const RECENT = 12; // names kept for automated checks
const pick = <T>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)];

interface Places {
  /** Meshes the character walks on (for the footstep surface). */
  ground: THREE.Object3D[];
  book?: THREE.Vector3;
  portal?: THREE.Vector3;
  amethyst: THREE.Vector3[];
  candles: THREE.Vector3[];
}

export interface SoundCues {
  /** Feet position. */
  feet: THREE.Vector3;
  /** Walking on the ground this frame. */
  stepping: boolean;
  /** Sprinting: footsteps come quicker. */
  sprinting: boolean;
  /** Blocks dropped in a landing this frame (0 when none). */
  landing: number;
  /** The character is near the book (it opens). */
  bookNear: boolean;
  /** Phase of the island's clock: picks the day or night ambience. */
  phase: DayPhase;
}

export class IslandSounds {
  private readonly listener = new THREE.AudioListener();
  private readonly buffers = new Map<string, AudioBuffer>();
  private readonly missing = new Set<string>();
  private readonly recent: string[] = [];
  /** Footsteps and landings (not placed: they are where the listener's character is). */
  private readonly steps: THREE.Audio[];
  private readonly book: THREE.PositionalAudio;
  private readonly hum: THREE.PositionalAudio;
  private readonly voices: THREE.PositionalAudio[];
  private readonly nature: THREE.PositionalAudio[];
  private natureTimer = 0;
  private nextNature = 0;
  private naturePlays = 0;
  private natureSet: 'day' | 'night' | null = null;
  private readonly ray = new THREE.Raycaster();
  private readonly origin = new THREE.Vector3();
  private static readonly DOWN = new THREE.Vector3(0, -1, 0);
  private stepTimer = 0;
  private ambientTimer = 0;
  private bookNear = false;
  private nextStep = 0;
  private nextVoice = 0;
  private readonly stopMute: () => void;

  constructor(
    scene: THREE.Scene,
    camera: THREE.Camera,
    private readonly places: Places,
  ) {
    const S = ISLAND.sounds;
    camera.add(this.listener);
    const placed = (at: THREE.Vector3 | undefined, refDistance: number, maxDistance: number) => {
      const audio = new THREE.PositionalAudio(this.listener);
      audio.setDistanceModel('linear');
      audio.setRefDistance(refDistance);
      audio.setMaxDistance(maxDistance);
      audio.setRolloffFactor(1);
      if (at) audio.position.copy(at);
      scene.add(audio);
      return audio;
    };
    this.steps = [0, 1, 2].map(() => new THREE.Audio(this.listener));
    this.book = placed(places.book, S.book.refDistance, S.book.maxDistance);
    this.hum = placed(places.portal, S.portal.refDistance, S.portal.maxDistance);
    this.voices = Array.from({ length: S.ambient.voices }, () => placed(undefined, S.ambient.refDistance, S.ambient.maxDistance));
    const N = S.ambience;
    this.nature = Array.from({ length: N.voices }, () => placed(undefined, N.refDistance, N.maxDistance));
    this.ray.far = 0.8;

    // Muting and the volume (settings) set the listener's master volume.
    this.listener.setMasterVolume(effectiveVolume());
    this.stopMute = onVolumeChange((v) => this.listener.setMasterVolume(v));
    this.ambientTimer = this.ambientDelay();
    this.natureTimer = this.natureDelay();
  }

  /** Loads every variant (in the background; missing files are reported once and stay silent), then starts the portal's hum. */
  async load(): Promise<void> {
    const loader = new THREE.AudioLoader();
    const paths = Object.values(VARIANTS).flat();
    await Promise.all(
      paths.map(async (path) => {
        try {
          this.buffers.set(path, await loader.loadAsync(asset(`${ISLAND.sounds.folder}${path}.ogg`)));
        } catch {
          this.missing.add(path);
        }
      }),
    );
    if (this.missing.size) {
      console.warn(`Craftside: ${this.missing.size} island sounds are missing and stay silent. Run "npm run textures" (see README).`);
    }
    if (this.places.portal) this.start(this.hum, 'portalHum', ISLAND.sounds.portal.hum, true);
  }

  /** Browsers start audio suspended until the page has had a click or key; the portal was entered with one. */
  resume(): void {
    if (this.listener.context.state === 'suspended') void this.listener.context.resume();
  }

  private start(audio: THREE.Audio | THREE.PositionalAudio, name: SoundName, volume: number, loop = false, rate = 1): boolean {
    const buffer = this.buffers.get(pick(VARIANTS[name]));
    if (!buffer) return false;
    if (audio.isPlaying) audio.stop();
    audio.setBuffer(buffer);
    audio.setLoop(loop);
    audio.setVolume(volume);
    audio.setPlaybackRate(rate);
    audio.play();
    if (this.recent.length === RECENT) this.recent.shift();
    this.recent.push(name);
    return true;
  }

  /** The kind of block under the feet, from the material of the surface right below. */
  private surface(feet: THREE.Vector3): Surface {
    this.ray.set(this.origin.copy(feet).setY(feet.y + 0.3), IslandSounds.DOWN);
    const hit = this.ray.intersectObjects(this.places.ground, false)[0];
    if (!hit) return 'stone';
    const mats = [(hit.object as THREE.Mesh).material].flat() as THREE.Material[];
    const name = mats[hit.face?.materialIndex ?? 0]?.name ?? mats[0]?.name ?? '';
    const { surfaces } = ISLAND.sounds;
    return surfaces.wood.test(name) ? 'wood' : surfaces.grass.test(name) ? 'grass' : 'stone';
  }

  private step(feet: THREE.Vector3, volume: number): void {
    this.start(this.steps[this.nextStep], this.surface(feet), volume);
    this.nextStep = (this.nextStep + 1) % this.steps.length;
  }

  private ambientDelay(): number {
    const A = ISLAND.sounds.ambient;
    return THREE.MathUtils.lerp(A.minDelay, A.maxDelay, Math.random());
  }

  private natureDelay(): number {
    const N = ISLAND.sounds.ambience;
    return THREE.MathUtils.lerp(N.minDelay, N.maxDelay, Math.random());
  }

  /** One day or night sound (by the phase) at a random point around the listener. */
  private playNature(cues: SoundCues): void {
    const N = ISLAND.sounds.ambience;
    const night = Math.random() < N.nightShare[cues.phase];
    const voice = this.nature[this.nextNature];
    this.nextNature = (this.nextNature + 1) % this.nature.length;
    const angle = Math.random() * Math.PI * 2;
    const radius = THREE.MathUtils.lerp(N.minRadius, N.maxRadius, Math.random());
    voice.position.set(cues.feet.x + Math.cos(angle) * radius, cues.feet.y + 1 + Math.random() * 3, cues.feet.z + Math.sin(angle) * radius);
    if (this.start(voice, night ? 'nightAmbience' : 'dayAmbience', N.volume)) {
      this.naturePlays++;
      this.natureSet = night ? 'night' : 'day';
    }
  }

  update(dt: number, cues: SoundCues): void {
    const S = ISLAND.sounds;
    // Footsteps: the first right away, then one per interval; a landing plays one louder.
    if (cues.landing >= S.step.minFall) {
      this.step(cues.feet, S.step.landVolume);
      this.stepTimer = S.step.interval;
    } else if (cues.stepping) {
      this.stepTimer -= dt;
      if (this.stepTimer <= 0) {
        this.step(cues.feet, S.step.volume);
        this.stepTimer = S.step.interval / (cues.sprinting ? ISLAND.character.sprintFactor : 1);
      }
    } else {
      this.stepTimer = 0;
    }

    if (cues.bookNear !== this.bookNear && this.places.book) {
      this.start(this.book, cues.bookNear ? 'bookOpen' : 'bookClose', S.book.volume);
    }
    this.bookNear = cues.bookNear;

    this.natureTimer -= dt;
    if (this.natureTimer <= 0) {
      this.natureTimer = this.natureDelay();
      this.playNature(cues);
    }

    // Now and then, an amethyst chime or a candle crackle at one of their blocks.
    this.ambientTimer -= dt;
    if (this.ambientTimer <= 0) {
      this.ambientTimer = this.ambientDelay();
      const { amethyst, candles } = this.places;
      const useAmethyst = candles.length === 0 || (amethyst.length > 0 && Math.random() < 0.5);
      const at = useAmethyst ? pick(amethyst) : pick(candles);
      if (at) {
        const voice = this.voices[this.nextVoice];
        this.nextVoice = (this.nextVoice + 1) % this.voices.length;
        voice.position.copy(at);
        // Chimes ring at varied pitch, as in the game.
        this.start(voice, useAmethyst ? 'amethyst' : 'candle', S.ambient.volume, false, useAmethyst ? THREE.MathUtils.lerp(0.6, 1.5, Math.random()) : 1);
      }
    }
  }

  /** The character walked into the portal. */
  portalTrigger(): void {
    this.start(this.steps[this.nextStep], 'portalTrigger', ISLAND.sounds.portal.trigger);
  }

  debugState() {
    return {
      missing: this.missing.size,
      played: [...this.recent],
      volume: this.listener.getMasterVolume(),
      ambiencePlays: this.naturePlays,
      ambienceLast: this.natureSet,
    };
  }

  dispose(): void {
    this.stopMute();
    for (const a of [...this.steps, this.book, this.hum, ...this.voices, ...this.nature]) {
      if (a.isPlaying) a.stop();
      a.disconnect();
      a.removeFromParent();
    }
    this.listener.removeFromParent();
  }
}
