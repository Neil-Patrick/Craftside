# Craftside

A 2D side-scrolling website: choose a character, walk around a blocky, Minecraft-style room, and use the enchanting table to open an accessible enchanting guide. The room is drawn in parallax layers for a sense of depth, with candles, floating end rods and amethyst around the enchanting table. A brewing stand and an anvil are planned as later stations.

> **Unofficial fan project.** Craftside is not affiliated with, endorsed by, or associated with Mojang Studios or Microsoft. Minecraft textures and sounds are **not included** in this repository; you extract them from your own Minecraft installation.

## How to play

1. Choose a character and press **Enter the room**. You come in through the door.
2. Walk with **A**/**D** or the arrow keys. On touch screens, hold the arrow buttons.
3. Near the enchanting table, press **E** or tap the prompt: the book opens, glyphs fly in from the bookshelves, and the guide opens.
4. Close the guide with **Esc**, the close button, or by walking away.
5. To leave, walk back to the door and press **E** (or tap the prompt), or use **Leave room** in the top bar. You return to character select.
6. The **Sound** button in the top bar turns sound effects (door, footsteps, enchanting, book) on or off. The choice is remembered on this device.

Keyboard users can also Tab to the **Enchanting guide** button, which works from anywhere in the room. With reduced motion turned on in the system, the glyphs, the glow pulse and the panel slide are switched off.

## Stack

- [Phaser 4](https://phaser.io/) for the game world (room, player, particles, camera)
- Plain HTML and CSS for the character select screen and guide panels, so they work with keyboards and screen readers
- [Vite](https://vite.dev/) + TypeScript
- ESLint, Playwright (UI checks)

## Setup

Requirements: Node.js 22.12 or newer, and a local Minecraft Java Edition install with version 1.21.9 downloaded.

```sh
npm install
npm run textures   # copies the needed textures and sounds from your Minecraft install
npm run dev
```

### Textures and sounds

`npm run textures` reads your local Minecraft install and copies only the textures and sounds listed in `scripts/textures.json` into `public/assets/mc/`. That folder is gitignored: **never commit Minecraft assets.** Textures come from the version jar; sounds come from the launcher's assets folder (`.minecraft/assets`, found next to the jar's `versions` folder).

- Default jar location: `%APPDATA%\.minecraft\versions\1.21.9\1.21.9.jar` on Windows (`~/Library/Application Support/minecraft/...` on macOS, `~/.minecraft/...` on Linux). Play 1.21.9 once in the launcher if it is not downloaded yet.
- Use a jar somewhere else by setting `CRAFTSIDE_MC_JAR`:
  - PowerShell: `$env:CRAFTSIDE_MC_JAR="D:\path\to\1.21.9.jar"; npm run textures`
  - bash: `CRAFTSIDE_MC_JAR=/path/to/1.21.9.jar npm run textures`
- Use an assets folder somewhere else (the one containing `indexes/` and `objects/`) by setting `CRAFTSIDE_MC_ASSETS` the same way.
- To add a sound, add its path (relative to `minecraft/sounds/`, without `.ogg`) to `sounds` in `scripts/textures.json`, then name it in `src/game/sounds.ts`.
- To add a texture, add its path (relative to `assets/minecraft/textures/`, without `.png`) to `files` in `scripts/textures.json`, or a `*` pattern to `patterns`, then run `npm run textures` again.
- `npm run build` checks first that the extracted textures and sounds are complete and stops with a message if they are not, so a build without textures is never deployed by accident.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Start the dev server |
| `npm run textures` | Copy the listed Minecraft textures and sounds from your install into `public/assets/mc/` |
| `npm run characters` | Regenerate the player sprite sheets from `scripts/make-characters.mjs` |
| `npm run build` | Check textures, typecheck, and build to `dist/` |
| `npm run preview` | Serve the built `dist/` locally on port 4173 |
| `npm run check` | Typecheck only |
| `npm run lint` | ESLint |
| `npm run test:ui` | Playwright UI checks against the production build |

## Build and deploy

```sh
npm run build     # checks textures, typechecks, builds to dist/
npm run preview   # serve dist/ at http://127.0.0.1:4173 to check it
```

Deploy by uploading the contents of `dist/` to any static host. Paths are relative (`base: './'`), so it also works from a subfolder. No server code or environment variables are needed. Hosting target: TBD.

Note: `dist/` contains the Minecraft textures and sounds extracted on your machine. They are never committed, but uploading a build publishes them, so check [Mojang's usage guidelines](https://www.minecraft.net/en-us/usage-guidelines) before going public.

## Testing

`npm run test:ui` builds the site, starts the preview server on port 4173 (or reuses one already running there, so stop stale servers first) and runs the Playwright checks in `e2e/` in Chromium, on a desktop and a phone profile: layout at 320 to 1440 px (no sideways scroll, 44 px touch targets), keyboard-only use, focus handling, reduced motion, touch controls, and no console errors or requests to other sites. Screenshots go to `test-results/screenshots/`. First run: `npx playwright install chromium`.

## Architecture

- **Phaser draws the world** (room, player, props, decor, particles, camera). The room is built from `src/data/room.json`: tile layers (each baked into one texture), props and decor. Pixel art stays crisp: the game renders at native size and the canvas is enlarged by a whole-number CSS zoom.
- **Parallax**: each layer in `room.json` has a scroll factor: the back wall moves slower than the player (0.85), the front pillars faster (1.2). All layers line up when the enchanting table is centered. With reduced motion turned on, every layer moves together (no parallax).
- **HTML and CSS draw the interface** (character select, prompts, touch controls, guide panel) on top of the canvas, so it works with keyboards, screen readers and zoom.
- **Game and interface talk through events** in `src/bridge.ts` (for example `interactable:near`, `interact`, `panel:open`, `room:leave`), not by reaching into each other.
- **Content is data.** Guide text lives in `src/content/` and is rendered as text (no HTML injection). Design values live in `src/styles/tokens.css`.
- **Phaser loads only after a character is chosen**, so the select screen is small and fast.

```
src/
  main.ts            wires the interface and the game together
  bridge.ts          game <-> interface events
  content/           guide text (data)
  data/              room.json, characters
  game/              Phaser: scene, player, door, enchanting table, decor, parallax, textures, sounds
  ui/                select screen, panel, guide renderer, touch controls
  styles/            tokens, base, panel, select, hud, guide
scripts/             texture extractor, character sprite generator
e2e/                 Playwright checks
```

### Adding a station (brewing stand, anvil)

1. Add its prop to `src/data/room.json` (its type to `PropDef` in `src/data/room.ts`).
2. Add its prompt text to `src/content/interactables.ts` and its guide content to `src/content/`.
3. Add a panel in `index.html` and open it with `createPanel` (`src/ui/panel.ts`), like the enchanting guide in `src/main.ts`.
4. Give it a `Proximity` (`src/game/interactable.ts`) for the "Press E" prompt, and its in-world effect next to `src/game/enchanting.ts`.

## Credits

- Headings use [Monocraft](https://github.com/IdreesInc/Monocraft) by Idrees Hassan (SIL Open Font License 1.1), subset to Latin characters. License: `public/assets/fonts/Monocraft-OFL.txt`.
- Player characters are original pixel art made for this project, generated by `scripts/make-characters.mjs` (edit the palettes and head maps there).
