---
name: verify-ui
description: Verify the Craftside UI in a real headless browser with Playwright before calling a UI task done. Checks typecheck, lint, build, UI tests, console errors, layout at several widths (no horizontal scroll, 44px touch targets), keyboard focus, reduced motion, and screenshots. Use after any change to the HTML overlay (select screen, panels, controls), styles, copy, or the game scene, or when asked to "verify", "check the UI", or "test at different widths".
---

# verify-ui

Checks the built site in headless Chromium using the Playwright already in this project (`@playwright/test`, configured in `playwright.config.ts`). Adds no dependencies. Follows the Testing section of `CLAUDE.md`: never claim a check passed unless it ran, and say what could not be checked.

## How the setup works

- `npm run test:ui` runs `playwright test`. The `webServer` in `playwright.config.ts` runs `npm run build && npm run preview -- --port 4173 --strictPort` and tests against that **production build** at `http://127.0.0.1:4173`.
- `npm run build` runs `prebuild` first, which needs extracted Minecraft textures. If it fails with "No textures found", run `npm run textures` (see README) and retry. Do not skip or weaken the check.
- The preview server is bound to `127.0.0.1` on purpose: on Windows, `localhost` can resolve to `::1` only and Chromium then cannot connect.
- Two projects: `desktop` (Desktop Chrome) and `mobile` (Pixel 7, touch). Tests that need a keyboard or set their own viewport are skipped on mobile.
- `reuseExistingServer` is on outside CI. If something is already listening on port 4173 (an old `npm run preview`), Playwright reuses it and **tests run against stale code**. Check first: `curl -s -o /dev/null -w "%{http_code}" http://127.0.0.1:4173/` should print `000`. On Windows, stopping a background `npx vite preview` task can leave its `node.exe` child running; find it by command line (`vite` + `preview` + this project path) and stop that process.
- Specs live in `e2e/`. Output goes to `test-results/` and `playwright-report/` (both gitignored; `test-results/` is wiped at the start of each run).
- Locator rules in this repo: character names overlap ("Male builder" is inside "Female builder"), so use `{ exact: true }` with `getByRole`/`getByText`. Radios are visually hidden; their cards are `label[for="char-<id>"]`.

## Steps

Run in order and stop on the first failure to report it.

1. **Static checks**
   - `npm run check` (tsc)
   - `npm run lint`
2. **Build**: `npm run build`. Note any warnings, not only errors.
3. **UI tests**: `npm run test:ui`. Record passed, failed, skipped, and flaky counts per project.
4. **Targeted checks** for the change being verified. `e2e/select.spec.ts` already automates these for the character select screen; extend the specs when a change adds a new screen, state, or control they do not reach (ask first if that is beyond the task's scope):
   - **Console errors**: collect `console` messages of type `error` and `pageerror` during the flow, and assert none.
   - **No external requests**: every request stays on `127.0.0.1` (fonts and textures are self-hosted).
   - **Widths**: at 320, 375, 768, 1024, and 1440 px wide, assert `document.documentElement.scrollWidth <= window.innerWidth` and that overlay screens do not scroll sideways. Also check a short landscape phone (740 x 360): screens scroll vertically and every control is reachable.
   - **Touch targets**: every visible `button`, `a`, `summary`, `label`, and `[role=button]` is at least 44 x 44 px. On-screen game controls (step 5 onward) are included. Report exceptions by accessible name.
   - **Keyboard**: Tab from the top. Focus reaches every control in a logical order, the focus ring is visible (computed `box-shadow` contains the yellow focus color `rgb(255, 222, 59)`), and nothing traps focus except an open panel, which must release it on Esc. In the room: E interacts, Esc closes, and the enchanting table can be opened without walking (its focusable button).
   - **Reduced motion**: with `page.emulateMedia({ reducedMotion: "reduce" })`, CSS animations are `none` and transitions are `0s`; in the room, no glyph particles are emitted and the panel appears without sliding.
   - **No endless motion**: decorative CSS loops stop by themselves within 5 seconds (WCAG 2.2.2).
   - **Pixel art**: sprites and the canvas use `image-rendering: pixelated` and whole-number scales.
   - **Screenshots**: save to `test-results/screenshots/<name>-<width>.png`. Look at them; do not just save them. Watch for mobile tap-highlight tints, clipped text, and low-contrast sprites.
5. **Repo hygiene** when textures or assets changed: `git status` shows nothing under `public/assets/mc/`.

## What this cannot check

Say so in the report when relevant:

- Firefox and Safari (WebKit), since only Chromium is installed. Installing them needs approval.
- Real devices, screen readers, and actual touch input (Playwright touch is emulated).
- WCAG contrast. Check token pairs by calculation (comments in `src/styles/tokens.css` record the ratios), or by hand.
- How animations feel at full speed; screenshots are single frames.

## Report format

```
verify-ui: <PASS | FAIL>
- tsc: ok | <errors>
- lint: ok | <errors>
- build: ok | <errors/warnings>
- ui: desktop <p>/<f>/<s>, mobile <p>/<f>/<s>
- widths 320/375/768/1024/1440 + 740x360: no h-scroll | <offenders>
- touch targets: ok | <list>
- keyboard/focus: ok | <issues>
- reduced motion: ok | <issues>
- console errors / external requests: none | <messages>
- screenshots: test-results/screenshots/ (looked at: <which>)
- not checked: <list>
```
