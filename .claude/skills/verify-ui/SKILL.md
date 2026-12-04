---
name: verify-ui
description: Verify the Datassentials UI in a real headless browser with Playwright before calling a UI task done. Checks build, lint, unit and UI tests, console errors, layout at several widths (no horizontal scroll, 44px touch targets), keyboard focus, reduced motion, and screenshots. Use after any change to components, styles, copy, or layout, or when asked to "verify", "check the UI", or "test at different widths".
---

# verify-ui

Checks the built site in headless Chromium using the Playwright already in this project (`@playwright/test`, configured in `playwright.config.ts`). Adds no dependencies. Follows the Testing section of `CLAUDE.md`: never claim a check passed unless it ran, and say what could not be checked.

## How the setup works

- `npm run test:ui` runs `playwright test`. The `webServer` in `playwright.config.ts` runs `npm run build && npm run start -- -p 3100` and tests against that **production build** (the Web Worker bundles differently in dev).
- Two projects: `desktop` (Desktop Chrome) and `mobile` (Pixel 7). Tests that need a keyboard are skipped on mobile.
- `reuseExistingServer` is on outside CI. If something is already listening on port 3100 (an old `npm run start`), Playwright reuses it and **tests run against stale code**. Stop it first, or confirm nothing is on 3100.
- Specs live in `e2e/`, fixtures in `e2e/fixtures/`. Output goes to `test-results/` and `playwright-report/` (both gitignored).
- Known locator rules in this repo: Next.js adds its own `role="alert"` route announcer, so filter alerts by text; there are two `role="status"` regions (`.first()` is the analysis status); use `getByLabel(..., { exact: true })` when labels share words.

## Steps

Run in order and stop on the first failure to report it.

1. **Static checks**
   - `npx tsc --noEmit`
   - `npm run lint`
   - `npm run test` (Vitest unit tests)
2. **Build**: `npm run build`. Note any warnings, not only errors.
3. **UI tests**: `npm run test:ui`. Record passed, failed, skipped, and flaky counts per project.
4. **Targeted checks** for the change being verified. `e2e/ui-checks.spec.ts` already automates widths, touch targets, section overlap, keyboard order and focus rings, reduced motion, console errors and screenshots (light and dark) on the full tool; it runs as part of `npm run test:ui`. Extend it when a change adds a new state or control it does not reach, or write a new spec in `e2e/` (ask first if the change is beyond the task's scope):
   - **Console errors**: collect `page.on("console")` messages of type `error` and `page.on("pageerror")` during the flow, and assert none.
   - **Widths**: at 320, 375, 768, 1024, and 1440 px wide, assert `document.documentElement.scrollWidth <= window.innerWidth` (no page-level horizontal scroll). Wide tables may scroll inside their own labeled container only.
   - **Touch targets**: every visible `button`, `a`, `input`, `select`, `textarea`, `summary`, and `[role=button]` has a bounding box at least 44 × 44 px, or a 44px hit area through padding or its label. Report any exceptions by accessible name.
   - **No overlap**: at each width, key regions (drop zone, status, form, report, export, profile table) do not overlap: compare bounding boxes.
   - **Keyboard**: Tab through the page from the top. Focus reaches every control in a logical order, the drop zone opens the file picker with Enter or Space, focus is always visible (non-zero outline or ring), and nothing traps focus.
   - **Reduced motion**: with `page.emulateMedia({ reducedMotion: "reduce" })`, computed `transition-duration` and `animation-duration` on animated elements are effectively zero (or the animation is removed).
   - **Status never by color alone**: pass, warn, and fail show an icon and a word.
   - **Screenshots**: full-page screenshots at each width into `test-results/screenshots/<name>-<width>.png`. Look at them; do not just save them.
5. **Privacy spot check** when the change touches loading, the report, or export: no request leaves the page origin (see `e2e/export.spec.ts`), and nothing is written to localStorage, sessionStorage, IndexedDB, or cookies.

## What this cannot check

Say so in the report when relevant:

- Firefox and Safari (WebKit), since only Chromium is installed. Installing them needs approval.
- Real devices, screen readers, and actual touch input.
- WCAG contrast. Check token pairs by calculation, or by hand.

## Report format

```
verify-ui: <PASS | FAIL>
- tsc: ok | <errors>
- lint: ok | <errors>
- unit: <n> passed
- build: ok | <errors/warnings>
- ui: desktop <p>/<f>/<s>, mobile <p>/<f>/<s>
- widths 320/375/768/1024/1440: no h-scroll | <offenders>
- touch targets: ok | <list>
- keyboard/focus: ok | <issues>
- reduced motion: ok | <issues>
- console errors: none | <messages, without dataset values>
- screenshots: test-results/screenshots/
- not checked: <list>
```

Never paste dataset cell values into reports or logs.
