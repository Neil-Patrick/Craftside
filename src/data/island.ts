// The 3D enchanting island behind the portal: the model (exported from Blender as glTF Separate)
// and everything the export does not carry (lights, bloom, particles, camera limits).
// Names here must match node and material names in public/models/island.gltf.

export type DayPhase = 'night' | 'dawn' | 'day' | 'dusk';

export interface TimeKey {
  /** Minutes since midnight, island time. */
  at: number;
  phase: DayPhase;
  /** Scene background. */
  sky: string;
  /** The sun or moon: color, strength, and where it shines from (a direction; only its angle counts). */
  light: { color: string; intensity: number; position: readonly [number, number, number] };
  /** Sky and ground fill (hemisphere light). */
  ambient: { sky: string; ground: string; intensity: number };
  bloom: number;
  /** Strength of the table, portal and light-block lights (1 = full, at night). */
  lamps: number;
}

const MOON = [-22, 45, 18] as const;
/** Moonlight (soft white, casts shadows) and a dim night-sky fill that keeps shadows readable. */
const NIGHT = {
  phase: 'night',
  sky: '#0b0c22',
  light: { color: '#c9d4ff', intensity: 2, position: MOON },
  ambient: { sky: '#56628f', ground: '#1d1a2a', intensity: 1 },
  bloom: 0.35,
  lamps: 1,
} as const;
const DAY = {
  phase: 'day',
  sky: '#8ec5f0',
  light: { color: '#fff4e0', intensity: 2.6, position: [0, 60, -12] },
  ambient: { sky: '#b8d4f0', ground: '#4a4030', intensity: 1.6 },
  bloom: 0.15,
  lamps: 0.3,
} as const;

/** Material names, without the "minecraft_block-" prefix Blender adds. */
export const ISLAND = {
  model: 'models/island.gltf',

  /** Node names the effects look for (missing ones are reported in the console). */
  nodes: {
    book: 'FX_Book', // camera orbits around it (it floats above the enchanting table)
    portal: 'Portal_Surface',
    glyph: 'FX_Glyph', // 48 enchanting glyphs: face the camera
    flame: 'FX_Flame', // 48 candle flames: face the camera, flicker
  },

  /** How each material is drawn. Matched against the material name; first match wins; the rest are solid. */
  materials: {
    /** See-through, sorted, no depth write. */
    blend: /stained_glass|portal/,
    /** Cut out at alphaTest (pixel edges, no sorting problems), both sides. */
    cutout: /leaves|grass(?!_block)|petals|candle|amethyst|end_rod|glyph|flame|fx_book/,
    alphaTest: 0.5,
    /** Walking passes through these (small or flat things); everything else blocks, leaves included. */
    walkThrough: /grass(?!_block)|petals|candle|amethyst|end_rod|glyph|flame|fx_book|portal/,
    /** Matte like Minecraft blocks: roughness 1, no specular (the export makes stone, obsidian and amethyst glossy). Not glass or the portal. */
    matte: /^(?!.*(stained_glass|portal))/,
    /** Emissive strengths from Blender (flame 12, end rod 6, sea lantern 4) are tuned for Eevee's bloom; capped here. */
    maxEmissive: 1.6,
    /** Grayscale in vanilla, tinted in code. (short_grass and tall_grass_* are already tinted in the export.) */
    tint: { grass_block_top: '#7fb862' }, // a calmer green that reads as grass by moonlight
  },

  /** The enchanting book: closed until the character comes near, then opens and turns to face them. */
  book: {
    openDistance: 4, // blocks from the book (Minecraft: about 3)
    openSpeed: 3, // openness per second (0 closed .. 1 open)
    turnRate: 5, // how fast it turns toward the character (per second)
    closedGap: 0.08, // radians between the closed halves, so the covers never overlap
    bob: { height: 0.06, speed: 1.4 }, // gentle float, as in Minecraft
  },

  /** Runes fly from the bookshelves into the book, shrink away there, and start again from a shelf. */
  glyphFlight: { minDuration: 1.6, maxDuration: 2.6, arc: 0.6, grow: 0.15, shrinkFrom: 0.75 },

  /**
   * Floating decor: candles, end rods and glass that hang in the air (not those standing on a block) bob,
   * drift in a small loop, sway and slowly turn, each column in its own rhythm (on the GPU; still under
   * reduced motion). Lengths in blocks, angles in radians, periods in seconds.
   */
  float: {
    materials: /end_rod|candle|stained_glass/,
    bob: 0.14,
    bob2: 0.05, // a faster second wave (2.3x), so the bob is uneven
    period: 3.5,
    drift: 0.07,
    driftPeriod: 7,
    tilt: 0.07, // about 4 degrees
    tiltPeriod: 5,
    spinPeriod: 30, // one turn, give or take 30% per column, either way round
    speedRange: [0.75, 1.25], // each column's pace
  },

  /**
   * Walking up into the island's portal goes back to the 2D world: the opening's area reaches this far out
   * on both sides (blocks; the frame's base keeps the character about a block away), and only works once
   * the character has been portalArmDistance away from it (not right at the arrival).
   */
  portalReach: 1.2,
  portalArmDistance: 2,

  /** Nether portal texture: 32 frames stacked vertically, one per game tick. */
  portalFrames: 32,
  portalFps: 20,

  /** The chosen character (public/models/character-*.glb: ~2 blocks tall, facing +Z, "Idle" and "Walk"). */
  character: {
    /** Arrives this many blocks in front of the portal (on the island side), facing the table. */
    spawnFromPortal: 4,
    speed: 4.3, // blocks per second (about Minecraft's walking speed)
    sprintFactor: 1.4, // speed (and walk animation, footstep) multiplier while sprinting
    turnRate: 12, // how fast the model turns toward where it walks (per second)
    stepEase: 14, // how fast the model follows a step up stairs (per second)
    gravity: 32, // blocks per second², about Minecraft's
    jumpSpeed: 9, // blocks per second upward: a jump of about 1.25 blocks, onto one full block
    crossFade: 0.2, // seconds between Idle and Walk
    selfLight: 0.3, // the skin glows a little (emissive), so the character reads at night without an extra light
    body: { radius: 0.3, height: 1.8, stepUp: 0.5 }, // stepUp 0.5: stairs and slabs without jumping; full blocks need Space
  },

  camera: {
    fov: 45,
    /** Third person: the camera orbits a point this high above the character's feet. */
    lookHeight: 1.4,
    /** Start: behind the character (which faces the table), this far away. */
    distance: 9,
    startPolar: 0.42 * Math.PI,
    minDistance: 3,
    maxDistance: 26,
    /** Polar angle limits (radians from straight up): never under the island. */
    minPolar: 0.15 * Math.PI,
    maxPolar: 0.48 * Math.PI,
    /** How fast the camera catches up with the character (per second); instant under reduced motion. */
    follow: 10,
    /**
     * The camera keeps its distance even when blocks are in the way; the character then shows through them
     * as an outline only (like Minecraft's Glowing effect): around the hidden parts, nothing when it is in
     * full view. `width` in CSS pixels (crisp at any pixel ratio). It only shows while most of the character
     * is hidden (the share of rays from the camera to its body that blocks stop; OutlineGate in src/world3d/outline.ts).
     */
    outline: {
      color: '#e8eeff',
      width: 2,
      opacity: 0.9,
      ignore: /grass(?!_block)|petals|flame|glyph|fx_/,
      showAt: 0.8, // shows once 80% of the character is hidden...
      hideAt: 0.7, // ...and goes again below 70% (no flicker at the edge)
      smoothing: 10, // per second: how fast the hidden share follows the view
      fade: 0.2, // seconds in or out; none under reduced motion
    },
    /** + / -: zoom factor per press. (Turning is by dragging only.) */
    zoomStep: 1.2,
  },

  /**
   * The table, portal and light blocks: small colored point lights. Their strength is scaled by the time of
   * day (timeOfDay `lamps`). The sun or moon and the sky fill come from timeOfDay.
   */
  lights: {
    table: { color: '#a77ce8', intensity: 8, distance: 7, offsetY: 0.6 },
    portal: { color: '#9a6ae0', intensity: 6, distance: 6 },
    /** Point lights at groups of light blocks. Each light costs on every pixel: keep this small. */
    groups: {
      max: 6,
      radius: 3, // blocks closer than this share one light
      sources: {
        sea_lantern: { color: '#d6f2ff', intensity: 5, distance: 7 },
        end_rod: { color: '#fff2e0', intensity: 3, distance: 5 },
        candle: { color: '#ffb877', intensity: 3.5, distance: 5 }, // placed at the flames
      },
    },
  },

  /**
   * Lighting follows the time of day in the Philippines (Asia/Manila, UTC+8, no daylight saving), blended
   * between these keyframes (minutes since midnight). One directional light is the sun by day and the moon
   * by night; it fades almost out at dawn and dusk while it swaps, so the jump in direction is not seen.
   * Sunrise there is about 05:30-06:15 and sunset 17:30-18:30 through the year: approximate, not per date.
   * `?time=HH:MM` in the URL overrides the clock (tests and previews).
   */
  timeOfDay: {
    timeZone: 'Asia/Manila',
    keys: [
      { at: 0, ...NIGHT },
      { at: 5 * 60, ...NIGHT },
      { at: 5 * 60 + 35, phase: 'dawn', sky: '#2b2650', light: { color: '#9aa0d8', intensity: 0.2, position: MOON }, ambient: { sky: '#6a6496', ground: '#221d2e', intensity: 1.1 }, bloom: 0.3, lamps: 0.9 },
      { at: 5 * 60 + 50, phase: 'dawn', sky: '#6a4a72', light: { color: '#ff9a6a', intensity: 0.1, position: [50, 3, -8] }, ambient: { sky: '#8f7aa6', ground: '#2a2230', intensity: 1.2 }, bloom: 0.28, lamps: 0.8 },
      { at: 6 * 60 + 20, phase: 'dawn', sky: '#e8a98a', light: { color: '#ffb27a', intensity: 1.6, position: [45, 14, -8] }, ambient: { sky: '#c9a6b8', ground: '#3a2e2a', intensity: 1.4 }, bloom: 0.22, lamps: 0.55 },
      { at: 7 * 60 + 15, ...DAY, light: { ...DAY.light, position: [25, 60, -12] } },
      { at: 16 * 60 + 45, ...DAY, light: { ...DAY.light, position: [-25, 60, -12] } },
      { at: 17 * 60 + 45, phase: 'dusk', sky: '#e88a5c', light: { color: '#ff9a5a', intensity: 1.6, position: [-45, 14, -8] }, ambient: { sky: '#b08aa8', ground: '#35262a', intensity: 1.4 }, bloom: 0.22, lamps: 0.55 },
      { at: 18 * 60 + 10, phase: 'dusk', sky: '#5a3a64', light: { color: '#ff8a5a', intensity: 0.1, position: [-50, 3, -8] }, ambient: { sky: '#7a6496', ground: '#2a2030', intensity: 1.2 }, bloom: 0.28, lamps: 0.8 },
      { at: 18 * 60 + 30, phase: 'dusk', sky: '#231f45', light: { color: '#9aa0d8', intensity: 0.2, position: MOON }, ambient: { sky: '#5f5a8e', ground: '#1f1b2c', intensity: 1.05 }, bloom: 0.32, lamps: 0.95 },
      { at: 19 * 60 + 15, ...NIGHT },
    ] as readonly TimeKey[],
  },

  /**
   * Sounds on the island (Minecraft sounds from the player's own install: scripts/textures.json, never
   * committed). Positional sounds fade out linearly to silence at maxDistance.
   */
  sounds: {
    folder: 'assets/mc/sounds/',
    /** Footsteps: one every `interval` seconds while walking; landing plays the step louder. */
    step: { interval: 0.42, volume: 0.22, landVolume: 0.4, minFall: 0.6 },
    /** The block under the feet (material name) picks the step sound; anything else sounds like stone. */
    surfaces: { wood: /planks|_log|bookshelf/, grass: /grass|dirt|leaves|petals/ },
    book: { volume: 0.6, refDistance: 2, maxDistance: 14 },
    portal: { hum: 0.2, trigger: 0.25, refDistance: 2, maxDistance: 9 },
    /** Every minDelay..maxDelay seconds, an amethyst chime or a candle crackle somewhere near its block. */
    ambient: { minDelay: 3, maxDelay: 8, volume: 0.5, refDistance: 2, maxDistance: 12, voices: 4 },
    /**
     * Quiet nature sounds all around, by the time of day: wind and leaves by day, fireflies and crickets by
     * night. Every minDelay..maxDelay seconds one plays at a random point minRadius..maxRadius from the listener.
     * nightShare is the chance (0..1) that the night set is chosen, per phase (dawn and dusk blend the two).
     */
    ambience: {
      minDelay: 2.5,
      maxDelay: 6,
      volume: 0.2,
      refDistance: 4,
      maxDistance: 20,
      minRadius: 4,
      maxRadius: 14,
      voices: 3,
      nightShare: { night: 1, dawn: 0.4, day: 0, dusk: 0.6 },
    },
  },

  /**
   * Sun or moon shadows, on desktop only (phones and small screens skip them to stay smooth). The shadow camera
   * is fitted to the island's bounds; bias values keep blocks free of shadow stripes.
   */
  shadows: { mapSize: 2048, bias: -0.0004, normalBias: 0.03 },

  /** Bloom strength comes from timeOfDay. */
  bloom: { radius: 0.35, threshold: 0.9 },

  particles: {
    /** Amethyst sparkles: rise slowly from the amethyst blocks. */
    sparkles: { count: 36, color: '#e4c8ff', size: 0.12, life: 3.5, rise: 0.25 },
    /** Portal particles: drift in front of the portal surface. */
    portal: { count: 40, color: '#b57bff', size: 0.1, life: 2.5, rise: 0.4 },
  },
} as const;
