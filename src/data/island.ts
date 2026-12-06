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

  /** Floating decor bobs up and down, each piece in its own rhythm (on the GPU; still under reduced motion). */
  float: { materials: /end_rod|candle|stained_glass/, amplitude: 0.12, period: 3.5 },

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

  /**
   * Night lighting: the moon is the main light (soft white, casts shadows), a dim night-sky fill, and the
   * table, portal and light blocks as small colored accents. One preset, so a day/night cycle can add more.
   */
  lights: {
    moon: { color: '#c9d4ff', intensity: 2, position: [-22, 45, 18] },
    ambient: { sky: '#56628f', ground: '#1d1a2a', intensity: 1 }, // keeps shadows readable, never pitch black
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
   * Moon shadows, on desktop only (phones and small screens skip them to stay smooth). The shadow camera
   * is fitted to the island's bounds; bias values keep blocks free of shadow stripes.
   */
  shadows: { mapSize: 2048, bias: -0.0004, normalBias: 0.03 },

  bloom: { strength: 0.35, radius: 0.35, threshold: 0.9 },

  particles: {
    /** Amethyst sparkles: rise slowly from the amethyst blocks. */
    sparkles: { count: 36, color: '#e4c8ff', size: 0.12, life: 3.5, rise: 0.25 },
    /** Portal particles: drift in front of the portal surface. */
    portal: { count: 40, color: '#b57bff', size: 0.1, life: 2.5, rise: 0.4 },
  },
} as const;
