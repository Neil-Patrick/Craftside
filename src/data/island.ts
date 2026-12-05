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
    cutout: /leaves|grass(?!_block)|petals|candle|amethyst|end_rod|glyph|flame|book/,
    alphaTest: 0.5,
    /** Emissive strengths from Blender (flame 12, end rod 6, sea lantern 4) are tuned for Eevee's bloom; capped here. */
    maxEmissive: 1.6,
    /** Grayscale in vanilla, tinted in code. (short_grass and tall_grass_* are already tinted in the export.) */
    tint: { grass_block_top: '#9ef26b' },
  },

  /** Nether portal texture: 32 frames stacked vertically, one per game tick. */
  portalFrames: 32,
  portalFps: 20,

  camera: {
    fov: 45,
    /** Start: direction from the book (normalized in code) and distance. */
    from: [0.55, 0.45, 1],
    distance: 20,
    minDistance: 7,
    maxDistance: 34,
    /** Polar angle limits (radians from straight up): never under the island. */
    minPolar: 0.2 * Math.PI,
    maxPolar: 0.47 * Math.PI,
    /** Portrait screens: extra tilt (radians) per unit of narrowness, to look over the trees in front. */
    narrowTilt: 0.35,
    /** Arrow keys / A, D, W, S: radians per press. */
    keyStep: Math.PI / 24,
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
