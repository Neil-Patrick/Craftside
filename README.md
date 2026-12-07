# Craftside

A 2D side-scrolling website: choose a character, start on a stone spawn platform and walk across grassy plains under a sky that follows the time of day in the Philippines (sun by day, moon and stars by night), in front of painted parallax layers (clouds, mountains, forest), to a Nether portal (and, a little further, a red Brewing Guide portal that is coming soon). A few blocks past the portal the world fades into black. Stepping through the portal leads to a 3D floating island, lit by the time of day in the Philippines, with an enchanting setup (bookshelves, floating glyphs and candles, amethyst, a glowing portal), where your character walks around in third person.

> **NOT AN OFFICIAL MINECRAFT PRODUCT. NOT APPROVED BY OR ASSOCIATED WITH MOJANG OR MICROSOFT.** Craftside is an unofficial fan project. Minecraft textures and sounds are **not included** in this repository; you extract them from your own Minecraft installation.

## How to Play

1. Every load starts with a short loading screen: the Craftside logo builds itself block by block (any key or click skips it). The title screen then shows over the 2D world's sky (the camera drifts slowly up there). Press **Play**, choose a character (only the avatars are shown) and press **Enter the World**: the camera glides down from the sky to your character. **How to Play**, **Settings** and **About** open panels; the disclaimer is at the bottom of the title screen.
2. You start on the spawn platform between two lanterns; the time (Philippine Time, "PHT") is at the top left. Walk with **A**/**D** or the arrow keys; hold **Shift** to sprint. On touch screens, hold the arrow buttons and use the **Sprint** toggle.
3. Above the Nether portal floats an enchanted book under an animated **Lapis and Lore** sign. At the portal, press **E**, tap the prompt, click the portal itself, or press the sign (from anywhere: when the portal is off screen, the sign waits at the edge). The screen goes black and shows how to play while the 3D island loads. Once it has loaded (and at least 4 seconds have passed, or sooner with any key or tap), the instructions shrink into the **?** button at the top right, the title "Lapis and Lore" shows for a moment, and your character steps out of the portal. The island's time (Philippine Time, "PHT") is at the top left.
4. On the island, walk with **W A S D** or the arrow keys (on touch screens, the arrow pad), relative to the camera, sprint with **Shift** (or the **Sprint** toggle) and jump with **Space** (on touch screens, the **Jump** button; hold it to keep hopping). Stairs and slabs are walked up; full blocks need a jump. The character never walks off the island. Turn the camera by dragging with the mouse or a finger; zoom with the mouse wheel, pinch or **+** / **−**. Turning the camera has no keyboard keys (a deliberate choice): keyboard-only players can walk and jump but not turn the view.
5. At the enchanting table (when its book opens), press **E**, click the table, or use the **Enchant** button over it. A guide opens over the blurred island: pick an item and its material, set the bookshelves around the table (0 to 15) and your level, and it shows the table's three offers (their lapis and level costs, and whether you can take them) and which enchantments are possible now (up to which level), with how many bookshelves and which level the rest need, and which come from an anvil only or never from the table. It follows Minecraft Java Edition 26.3. **Q**, or the book button at the top right, opens the same guide anywhere in the world or on the island, without going to the table. The pages scroll with the wheel, touch or keys, or the arrow under them. The book has two spreads, switched with the square tabs above the pages, like the creative inventory's (a small enchanting table and an anvil, drawn in 3D with CSS from the game's block textures), or the page-turn arrows under the pages: **Enchanting Table** (pages 1 and 2) and **Anvil Order** (pages 3 and 4): pick the enchantments you want on the item from page 1 (and its Prior Work, and whether to save XP or levels), and it shows the cheapest order to combine their books on an anvil (with the item's and the enchanted books' icons), step by step with each step's cost, the totals, and any step that would be Too Expensive (40 levels or more). **Q**, **Esc**, the **×** or a click outside closes it.
6. Come back by walking into the island's portal or with **Esc** (which first closes an open panel): you stand in the portal again.
7. In the 2D world and on the island, the icon buttons at the top right are **Main Menu** (house: back to the title screen), **Enchanting Guide** (book, or **Q**), **How to Play** (**?**) and **Settings** (gear: sound on/off, volume, reduce motion, island shadows). Settings and the last character are remembered on this device.

Keyboard users can also Tab to the **Lapis and Lore** sign over the portal, which works from anywhere in the world. With reduced motion turned on in the system or in Settings, parallax, the title screen's drift, the loading screen's build, the glide down from the sky, the portal book's bob, the portal swirl, particles, the fades, the title animations and the island's glyph and flame animation, the character's idle sway and all camera easing are switched off.

## Stack

- [Phaser 4](https://phaser.io/) for the game world (landscape, player, portal, particles, camera)
- [three.js](https://threejs.org/) for the 3D island behind the portal (glTF model, orbit camera, bloom), loaded only when the portal is entered
- Plain HTML and CSS for the character select screen, HUD and overlay screens, so they work with keyboards and screen readers
- [Vite](https://vite.dev/) + TypeScript
- ESLint, Playwright (UI checks)

## Setup

Requirements: Node.js 22.12 or newer, and a local Minecraft Java Edition install with version 26.3 downloaded.

```sh
npm install
npm run textures   # copies the needed textures and sounds from your Minecraft install
npm run dev
```

### Textures and sounds

`npm run textures` reads your local Minecraft install and copies only the textures and sounds listed in `scripts/textures.json` into `public/assets/mc/`. That folder is gitignored: **never commit Minecraft assets.** Textures come from the version jar; sounds come from the launcher's assets folder (`.minecraft/assets`, found next to the jar's `versions` folder).

- Default jar location: `%APPDATA%\.minecraft\versions\26.3\26.3.jar` on Windows (`~/Library/Application Support/minecraft/...` on macOS, `~/.minecraft/...` on Linux). Play 26.3 once in the launcher if it is not downloaded yet.
- Use a jar somewhere else by setting `CRAFTSIDE_MC_JAR`:
  - PowerShell: `$env:CRAFTSIDE_MC_JAR="D:\path\to\26.3.jar"; npm run textures`
  - bash: `CRAFTSIDE_MC_JAR=/path/to/26.3.jar npm run textures`
- The 3D island (`public/models/island.gltf`, exported from Blender as glTF Separate) refers to its textures as one flat folder, `public/assets/mc/block/`. Textures from other folders (the enchanting book, the `sga_*` glyphs) are listed under `flatten` in `scripts/textures.json` and copied there under their file name.
- Use an assets folder somewhere else (the one containing `indexes/` and `objects/`) by setting `CRAFTSIDE_MC_ASSETS` the same way.
- To add a sound, add its path (relative to `minecraft/sounds/`, without `.ogg`) to `sounds` in `scripts/textures.json`, then name it in `src/game/sounds.ts` (2D world) or `src/world3d/sounds.ts` (island).
- To add a texture, add its path (relative to `assets/minecraft/textures/`, without `.png`) to `files` in `scripts/textures.json`, or a `*` pattern to `patterns`, then run `npm run textures` again.
- `npm run build` checks first that the extracted textures and sounds are complete and stops with a message if they are not, so a build without textures is never deployed by accident.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Start the dev server |
| `npm run textures` | Copy the listed Minecraft textures and sounds from your install into `public/assets/mc/` |
| `npm run characters` | Regenerate the player sprite sheets from `scripts/make-characters.mjs` |
| `npm run ground` | Redraw the ground tileset `public/assets/world/ground.png` from `scripts/make-ground.mjs` (add `-- --preview <file.png>` for an enlarged preview) |
| `npm run brewing-portal` | Recolor our portal art into the red Brewing Guide portal (`brewing-frame.png`, `brewing-swirl.png` in `public/assets/portal/`, from `scripts/make-brewing-portal.mjs`) |
| `npm run moon` | Redraw the moon `public/assets/background/bg-moon.png` from `scripts/make-moon.mjs` (add `-- --preview <file.png>` for an enlarged preview) |
| `npm run build` | Check textures, typecheck, and build to `dist/` |
| `npm run preview` | Serve the built `dist/` locally on port 4173 |
| `npm run check` | Typecheck only |
| `npm run lint` | ESLint |
| `npm run test:ui` | Playwright UI checks against the production build |

## Build and deploy

```sh
npm run build     # checks textures, typechecks, builds to dist/
npm run preview   # serve dist/ at http://127.0.0.1:4173 to check it
npm run deploy    # build and deploy to Vercel (production)
```

**Vercel** (`scripts/deploy.mjs`): Vercel cannot build from the repo (no textures there), so the site is built on your machine and uploaded prebuilt. Link the folder once with `npx vercel login` and `npx vercel link` (`.vercel/` and its `.env.local` are gitignored), then `npm run deploy`. `npm run deploy -- --preview` deploys to a preview URL; `-- --dry-run` builds and packages without uploading. In the Vercel project, set Settings → Git → Ignored Build Step to `exit 0` so pushes do not start failing builds.

Deploy by uploading the contents of `dist/` to any static host. Paths are relative (`base: './'`), so it also works from a subfolder. No server code or environment variables are needed. Hosting: Vercel (above).

Note: `dist/` contains the Minecraft textures and sounds extracted on your machine. They are never committed, but uploading a build publishes them, so check [Mojang's usage guidelines](https://www.minecraft.net/en-us/usage-guidelines) before going public.

## Testing

`npm run test:ui` builds the site, starts the preview server on port 4173 (or reuses one already running there, so stop stale servers first) and runs the Playwright checks in `e2e/` in Chromium, on a desktop and a phone profile: layout at 320 to 1440 px (no sideways scroll, 44 px touch targets), keyboard-only use, focus handling, reduced motion, touch controls, and no console errors or requests to other sites. Screenshots go to `test-results/screenshots/`. First run: `npx playwright install chromium`.

## Architecture

- **Phaser draws the world** (landscape, player, portal, particles, camera). The world is built from `src/data/world.json`: tile layers (each baked into one texture) and props. The ground is our own Terraria-like tileset (`public/assets/world/ground.png`, drawn by `scripts/make-ground.mjs`: three grass tops, three dirt tiles, and the spawn platform's stone bricks, lantern post and lantern; new frames are appended so the existing ones keep their numbers); legend entries are `{ "sheet", "frame" }`. A `deco` layer holds the lanterns behind the player. The 2D world loads no Minecraft textures. Pixel art stays crisp: the game renders at native size and the canvas is enlarged by a whole-number CSS zoom.
- **Backdrop**: our own painted images in `public/assets/background/` (480x160, ground line at y = 112), listed under `backdrop` in `world.json`: clouds (0.1, still: only parallax moves them), far mountains (0.2), the mountain (0.35) and the forest (0.6) repeat sideways as TileSprites. Screens taller than the world show more sky above it, never more ground.
- **Sky by the time of day** (`src/game/sky.ts`, data in `src/data/sky.ts`): it follows the same clock as the island (Philippine time, `?time=HH:MM` overrides; `src/time.ts`). A dithered gradient, a seeded star field (a few stars twinkle, still under reduced motion), the sun (`bg-sun.png`) by day and our moon (`bg-moon.png`, drawn by `scripts/make-moon.mjs`) by night on an arc behind the clouds and hills, tints on the backdrop and ground, and a warm glow on the lanterns at night. Blended between keyframes at the island's times; redrawn only when the minute changes.
- **The world's end** (`endFade` in `world.json`, `src/game/end-fade.ts`): the last tiles fade into black in front of everything, and it is solid black beyond; the player can walk `walkable` tiles into the fade.
- **Parallax**: every backdrop and tile layer has a scroll factor: the ground (`main`) 1, the backdrop as above (a layer above 1 would pass in front of the player). All layers line up at the left edge of the world. With reduced motion turned on, every layer moves together.
- **The portal** (`src/game/portal.ts`) is our own art from `public/assets/portal/` (paths in the portal prop in `world.json`): a stone archway drawn over an 8-frame swirl (10 fps; frame 0 only under reduced motion), plus a glow and capped particles. It uses a shared `Proximity` helper (`src/game/interactable.ts`) for the "Press E" prompt. On top of the arch floats an enchanted book (our own pixel art, drawn by `scripts/make-portal-book.mjs`, `npm run book`), and above it the **Lapis and Lore** sign: an HTML button (`#portal-sign`, styles in `src/styles/hud.css`, letters and glint from `src/ui/title-effects.ts`) placed every frame from the `portal:anchor` bridge event, and kept at the screen's edge when the portal is off screen. A second portal, the **Brewing Guide** (`soon: true` in `world.json`, red recolor of the same art), is coming soon: it never opens (E, a click or its prompt only play a soft sound and shake its non-interactive red "Coming Soon" sign, `#brewing-sign`, which hides while the portal is off screen).
- **HTML and CSS draw the interface** (character select, prompt, touch controls, the screen behind the portal) on top of the canvas, so it works with keyboards, screen readers and zoom.
- **Game and interface talk through events** in `src/bridge.ts` (`interactable:near`, `prompt`, `interact`, `portal:enter`, `portal:return`), not by reaching into each other.
- **Content is data.** Prompt texts live in `src/content/interactables.ts`. Design values live in `src/styles/tokens.css`.
- **The 3D island** (`src/world3d/`) is separate from the Phaser game: it has its own canvas inside `#portal-screen` and is loaded (three.js and the model) only when the portal is entered. Meanwhile the Phaser game sleeps; going back disposes the island and frees its GPU memory. The two never import each other: `src/main.ts` opens the island on `portal:enter` and closes it before `portal:return`.
- **What the glTF export cannot carry is code and data** (`src/data/island.ts`): material fixes by name (solid, cut-out or see-through; crisp nearest-neighbour pixels; grass tint; emissive caps), lights (natural light by the time of day: one directional light is the sun by day and the moon by night and casts soft shadows on desktop, phones and tablets skip them; a sky fill; the table, portal and at most 6 point lights at groups of light blocks as small colored accents, weaker by day; blocks are made matte, as the export makes stone, obsidian and amethyst glossy), bloom, glyphs and flames that face the camera, the animated portal texture, and particles.
- **The enchanting table comes alive** (`src/world3d/book.ts`, `effects.ts`, `float.ts`; settings in `src/data/island.ts`): the book stays closed until the character comes within a few blocks, then opens and turns to face them, as in Minecraft. While the book is open, runes fly from the bookshelves into it and vanish there, then start again from a shelf; when it closes, the runes in the air finish their trip and no new ones start. The candles, end rods and glass panes hanging in the air bob, drift in a small loop, sway and slowly turn, each column in its own rhythm; those standing on a block (the candles on the shelves) stay put, judged by a grid of the blocks under them. They are merged into one mesh per material in the export, so the motion is done per piece in the vertex shader, and each flame follows its candle. Under reduced motion everything holds still and the book opens at once.
- **The island's portal leads back:** walking up into its opening fades to portal purple and returns to the 2D world, standing in the portal there (as with **Main Menu** or **Esc**).
- **Time of day** (`src/world3d/time-of-day.ts`, keyframes in `src/data/island.ts`; the clock itself, shared with the 2D world, is `src/time.ts`): the island reads the clock in the Philippines (Asia/Manila, UTC+8) and blends between night, dawn, day and dusk keyframes (sky color, sun or moon color, strength and direction, sky fill, bloom, lamp strength), checked once a minute. Sunrise and sunset times are approximate (the same all year). Add `?time=HH:MM` to the URL to preview another time. The time is shown at the top left ("6:42 PM PHT"), and the view's screen-reader description follows the phase. The 2D world's sky and clock follow the same time.
- **Title screen and places** (`src/main.ts`): the page opens on a loading screen (`src/ui/loader.ts`, `src/styles/loader.css`: the logo from `public/favicon.svg` inlined in `index.html`, so it paints before any script; it leaves after 2 s once the world has booted, at the latest after 8 s; blocks bounce in with a puff of dust, a glow, a glint, sparkles and a shooting star; its styles are linked in `<head>` so nothing shows unstyled first), then the title screen. Phaser starts at once behind it with no player (`WorldScene.setCharacter(null)`): the camera sits one view above the world, in the sky (the gradient runs up to a darker zenith, stars cover it, the sun and moon sink slowly as the camera comes down), and pans slowly. Choosing a character spawns it and glides the camera down to it (`menu.glideMs` in `world.json`); the HUD shows when the glide ends. `#ui[data-place]` (title, select, world, island) says where the player is; the guide shows the matching rows. **Main Menu** removes the player again and puts the camera back in the sky.
- **Shared panels** (`src/ui/panels.ts`, markup in `index.html`, styles in `src/styles/panels.css`): How to Play, Settings and About, opened by any `[data-panel]` button; one at a time; focus moves into the panel and back; Esc, the close button or a click outside closes it. Opening a panel moves focus to its title for screen readers; titles focused that way show no focus ring (buttons and fields keep theirs). The island's intro and title card are in `src/ui/island-hud.ts` (the title holds for `--duration-title-hold`, 5 s, then fades out with its letters and sparkles); the animated titles (letters, glint, sparkles) in `src/ui/title-effects.ts` and `src/styles/title.css`.
- **Settings** (`src/settings.ts`): sound on/off, volume, reduce motion, island shadows and the last character, typed and kept in `localStorage`, with change listeners. `src/motion.ts` combines the system's reduced-motion preference with the setting and mirrors it as `<html data-motion="reduce">`; the CSS reduces motion through that attribute, not a media query, so both sources apply. Shadows switch live (one short shader recompile).
- **Sprint**: Shift or the touch toggle sets `virtualInput.sprint` (`src/input-state.ts`); speed × `sprintFactor` (`world.json` `player`, `ISLAND.character`), with a faster walk animation and footsteps.
- **Enchanting table guide**: the data (`src/data/enchanting.ts`: enchantments with weights, max levels and cost ranges, which items get them from the table or an anvil only, treasure-only ones, exclusive sets, enchantability per material) is taken from Java 26.3's own game data (`data/minecraft/enchantment/`, including each enchantment's `anvil_cost`, and the enchantable item tags) and, for enchantability, the Minecraft Wiki. The rules are pure functions in `src/enchanting.ts` (offer levels by bookshelves, the modified level with enchantability and the ±15 % roll, which level each roll gives, and what it takes to reach the best one); "possible" means on some roll, not how likely. The anvil order (`src/anvil.ts`, pages in `src/ui/anvil.ts`; item icons shared with page 1 in `src/ui/item-icon.ts`) follows Java's anvil rules: each side's Prior Work penalty (2^n − 1), each transferred enchantment's level times its anvil cost (halved, at least 1, from a book), 1 per conflicting enchantment, and Too Expensive at 40; the best order is found by a search over subsets of the books and their Prior Work (checked against a brute force over every merge order), ranked by fewest Too Expensive steps, then least XP (each step's levels counted from level 0) or fewest levels. The dialog (`src/ui/enchanting.ts`, `src/styles/enchanting.css`) is a native `<dialog>` (modal: focus stays in it, the island behind is inert and blurred), styled as an open book in the spirit of a book and quill (our own CSS: a leather cover with stepped corners, paper pages numbered at the top, the choices on the left page and the results on the right with a spine between, flourishes at the bottom corners; one page with red stitching and a folded corner on narrow screens; the pages scroll inside the fixed cover without a scrollbar, and an arrow at the bottom scrolls them down, then back to the top; the book's colors are tokens in `src/styles/tokens.css`, remapped onto the shared panel tokens inside `.enchanting`); the island reports when the character is near the table and where it is on the view (`onTableNear`, `tableOnView`, `onTable` for a click). Item icons are Minecraft textures, extracted like the rest (`item/` in `scripts/textures.json`); undyed leather armor is tinted in code as the game does.
- **Island sounds** (`src/world3d/sounds.ts`, three.js audio, no extra library): footsteps by the block underfoot (grass, wood or stone; a louder step on landing), the book's page flip and close, the portal's hum near it (3D, fades with distance) and its trigger sound, and now and then an amethyst chime or a candle crackle somewhere near its block. Sounds load in the background and are skipped (one console warning) if `npm run textures` has not copied them. The portal's hum and trigger sounds are kept quiet (hum 0.2, trigger 0.25). By day, quiet wind in the dry grass and leaf rustles; at night, firefly bushes, crickets and insects (one-shots around the character, `ISLAND.sounds.ambience`; dawn and dusk mix both, by the island's clock).
- **UI sounds** (`src/ui/ui-sound.ts`, Web Audio, no extra library): one delegated listener plays Minecraft's button click on every button, switch, choice and slider, and the enchanting guide plays a page turn when it opens. It follows the Sound and Volume settings and stays silent (one console warning) if the sound files are missing. With `?e2e` it counts plays on `window.__craftsideUiSound`.
- **Walking on the island:** `src/world3d/blocks.ts` rebuilds a solid grid from the model when it loads, in half blocks (so stairs and slabs are exact). The export merges faces into large quads, so every triangle is sampled across its whole area and marks the half-cells just behind it; the surface has no holes, so the character can never drop into the hollow inside of the island. The character (`src/world3d/character.ts`, its model from `src/data/characters.ts`) walks up half a block (stairs, slabs), jumps about 1.25 blocks (Space), falls with gravity (settings in `src/data/island.ts`), and stops at walls and at the island's edge; leaves block walking, plants do not. The island's keys are listened to on the whole document while it is open, and the 3D view takes focus when dragged, so a click never loses the keys. The camera keeps the distance the player picks, even when blocks come between it and the character; once most of the character is hidden (80 %; it goes again below 70 %, fading in and out), it shows through them as a thin light outline around the hidden parts, like Minecraft's Glowing effect (`src/world3d/outline.ts`: `OutlineGate` casts 15 rays from the camera to points over the body through a block grid (`BlockGrid.segmentBlocked`, an exact grid walk) to measure the hidden share; the outline itself is a mask of the character tested against the scene's depth, then an edge pass drawn after bloom and tone mapping, skipped entirely while it is off; thresholds in `ISLAND.camera.outline`). Only the first view is chosen clear of blocks.
- **Committed vs. not:** the model (`public/models/`) and the flame texture (`public/assets/fx/fx_flame.png`) are our own and committed; the Minecraft textures they use are not (extracted by `npm run textures`).
- **Phaser loads only after a character is chosen**, so the select screen is small and fast.

```
src/
  main.ts            wires the interface and the game together
  bridge.ts          game <-> interface events
  content/           prompt texts (data)
  data/              world.json, island.ts (3D settings), characters
  game/              Phaser: scene, player, portal, parallax, textures, sounds
  world3d/           three.js island: loading, camera, bloom, materials, lights, effects, block grid, character
  ui/                select screen, touch controls, shared panels, island intro and title, title effects
  styles/            tokens, base, panel, panels, select, hud, island, title
scripts/             texture extractor, character sprite generator
public/models/       the 3D island (glTF + bin) and character models (.glb), committed
e2e/                 Playwright checks
```

### Adding something to use in the world

1. Add its prop to `src/data/world.json` (and its type in `src/data/world.ts`).
2. Add its prompt texts to `src/content/interactables.ts`.
3. Give it a `Proximity` (`src/game/interactable.ts`) for the "Press E" prompt, like `src/game/portal.ts`, and handle its `interact` event in `src/game/WorldScene.ts`.

## Credits

- Headings use [Monocraft](https://github.com/IdreesInc/Monocraft) by Idrees Hassan (SIL Open Font License 1.1), subset to Latin characters. License: `public/assets/fonts/Monocraft-OFL.txt`.
- The background art (`public/assets/background/`) and the ground tileset (`public/assets/world/`) are original art made for this project. So is the portal art (`public/assets/portal/`). The 2D world uses no Minecraft textures; the 3D island does.
- Player characters are original pixel art made for this project: `public/assets/characters/skin-*.png` (64x64 source skins), the 2D sprite sheets `craftside-*.png` and the 3D models `public/models/character-*.glb`. The older generated sheets `builder-*.png` come from `scripts/make-characters.mjs`.
