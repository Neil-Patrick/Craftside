# Craftside

A 2D side-scrolling website: choose a character, walk around a blocky, Minecraft-style room, and use the enchanting table to open an accessible enchanting guide. A brewing stand and an anvil are in the room as decoration and will become interactive later.

> **Unofficial fan project.** Craftside is not affiliated with, endorsed by, or associated with Mojang Studios or Microsoft. Minecraft textures are **not included** in this repository; you extract them from your own Minecraft installation.

> Status: work in progress (v1 scaffold). This README is completed in the final v1 step.

## Stack

- [Phaser 4](https://phaser.io/) for the game world (room, player, particles, camera)
- Plain HTML and CSS for the character select screen and guide panels, so they work with keyboards and screen readers
- [Vite](https://vite.dev/) + TypeScript
- ESLint, Playwright (UI checks)

## Setup

Requirements: Node.js 22.12 or newer, and a local Minecraft Java Edition install with version 1.21.9 downloaded.

```sh
npm install
npm run textures   # copies the needed textures from your Minecraft jar
npm run dev
```

### Textures

`npm run textures` reads your local Minecraft jar and copies only the textures listed in `scripts/textures.json` into `public/assets/mc/`. That folder is gitignored: **never commit Minecraft assets.**

- Default jar location: `%APPDATA%\.minecraft\versions\1.21.9\1.21.9.jar` on Windows (`~/Library/Application Support/minecraft/...` on macOS, `~/.minecraft/...` on Linux). Play 1.21.9 once in the launcher if it is not downloaded yet.
- Use a jar somewhere else by setting `CRAFTSIDE_MC_JAR`:
  - PowerShell: `$env:CRAFTSIDE_MC_JAR="D:\path\to\1.21.9.jar"; npm run textures`
  - bash: `CRAFTSIDE_MC_JAR=/path/to/1.21.9.jar npm run textures`
- To add a texture, add its path (relative to `assets/minecraft/textures/`, without `.png`) to `files` in `scripts/textures.json`, or a `*` pattern to `patterns`, then run `npm run textures` again.
- `npm run build` checks first that the extracted textures are complete and stops with a message if they are not, so a build without textures is never deployed by accident.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Start the dev server |
| `npm run textures` | Copy the listed Minecraft textures from your jar into `public/assets/mc/` |
| `npm run build` | Check textures, typecheck, and build to `dist/` |
| `npm run preview` | Serve the built `dist/` locally on port 4173 |
| `npm run check` | Typecheck only |
| `npm run lint` | ESLint |
| `npm run test:ui` | Playwright UI checks against the production build |

## Credits

- Headings use [Monocraft](https://github.com/IdreesInc/Monocraft) by Idrees Hassan (SIL Open Font License 1.1), subset to Latin characters. License: `public/assets/fonts/Monocraft-OFL.txt`.
- Player characters are original art made for this project.
