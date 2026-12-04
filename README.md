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

Requirements: Node.js 20.19 or newer, and a local Minecraft Java Edition install with version 1.21.9 downloaded.

```sh
npm install
npm run textures   # copies the needed textures from your Minecraft jar (added in step 2)
npm run dev
```

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Start the dev server |
| `npm run build` | Typecheck and build to `dist/` |
| `npm run preview` | Serve the built `dist/` locally on port 4173 |
| `npm run check` | Typecheck only |
| `npm run lint` | ESLint |
| `npm run test:ui` | Playwright UI checks against the production build |

## Credits

- Headings use [Monocraft](https://github.com/IdreesInc/Monocraft) by Idrees Hassan (SIL Open Font License 1.1), subset to Latin characters. License: `public/assets/fonts/Monocraft-OFL.txt`.
- Player characters are original art made for this project.
