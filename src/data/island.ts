// The 3D enchanting island behind the portal: the model (exported from Blender as glTF Separate)
// and everything the export does not carry (lights, bloom, particles, camera limits).
// Names here must match node and material names in public/models/island.gltf.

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
    walkThrough: /grass(?!_block)|petals|candle|amethyst|end_rod|glyph|flame|fx_book/,
    /** Emissive strengths from Blender (flame 12, end rod 6, sea lantern 4) are tuned for Eevee's bloom; capped here. */
    maxEmissive: 1.6,
    /** Grayscale in vanilla, tinted in code. (short_grass and tall_grass_* are already tinted in the export.) */
    tint: { grass_block_top: '#9ef26b' },
  },

  /** Nether portal texture: 32 frames stacked vertically, one per game tick. */
  portalFrames: 32,
  portalFps: 20,

  /** The chosen character (public/models/character-*.glb: ~2 blocks tall, facing +Z, "Idle" and "Walk"). */
  character: {
    /** Arrives this many blocks in front of the portal (on the island side), facing the table. */
    spawnFromPortal: 4,
    speed: 4.3, // blocks per second (about Minecraft's walking speed)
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
    /** Camera collision: checks along the view line in these steps; stops this far before a block, never nearer than collisionNear. */
    collisionStep: 0.2,
    collisionMargin: 0.35,
    collisionNear: 0.8,
    /** + / -: zoom factor per press. (Turning is by dragging only.) */
    zoomStep: 1.2,
  },

  lights: {
    moon: { color: '#b9c6ff', intensity: 1.4, position: [-25, 40, 15] },
    ambient: { sky: '#40467e', ground: '#1b1026', intensity: 0.9 },
    table: { color: '#a75cff', intensity: 18, distance: 10, offsetY: 0.6 },
    portal: { color: '#8a3ff0', intensity: 14, distance: 9 },
    /** Point lights at groups of light blocks. Each light costs on every pixel: keep this small. */
    groups: {
      max: 6,
      radius: 3, // blocks closer than this share one light
      sources: {
        sea_lantern: { color: '#c8f0ff', intensity: 10, distance: 9 },
        end_rod: { color: '#fff2e0', intensity: 6, distance: 7 },
        candle: { color: '#ffb066', intensity: 6, distance: 6 }, // placed at the flames
      },
    },
  },

  bloom: { strength: 0.45, radius: 0.35, threshold: 0.9 },

  particles: {
    /** Amethyst sparkles: rise slowly from the amethyst blocks. */
    sparkles: { count: 36, color: '#e4c8ff', size: 0.12, life: 3.5, rise: 0.25 },
    /** Portal particles: drift in front of the portal surface. */
    portal: { count: 40, color: '#b57bff', size: 0.1, life: 2.5, rise: 0.4 },
  },
} as const;
