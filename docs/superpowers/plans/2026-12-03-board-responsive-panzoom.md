# Ruang v2 Board, Responsiveness & Office Pan/Zoom Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Polish the Kanban board visual design, fix responsive layouts across all breakpoints, and add smooth pan/zoom camera controls to the 3D office view.

**Architecture:** Extract pure camera zoom/pan clamping and room preset calculations into `src/scene/camera.ts` so they are unit-tested with `bun test`. Wire `OrbitControls` into `src/scene/office.ts` with clamped azimuth/polar angles, zoom limits, and pan bounds, then expose `zoomIn`, `zoomOut`, and `resetView` on `OfficeHandle`. Update `src/app.css`, `src/pages/Office.svelte`, `src/pages/Tasks.svelte`, `src/pages/Calendar.svelte`, and `src/components/BottomSheet.svelte` for the daylight studio palette and 3-tier responsive breakpoints.

**Tech Stack:** Svelte 5, TypeScript, Three.js (`OrbitControls`), Vite, Bun test.

**Spec:** `docs/superpowers/specs/2026-12-03-board-responsive-panzoom-design.md`

## Global Constraints

- No new npm dependencies; use `three/addons/controls/OrbitControls.js` already bundled in `three`.
- No em dash (`—`) in UI copy (antislop R-02); use `-` for empty field placeholders.
- Touch targets >= 44x44px for interactive controls on mobile and office overlays (antislop R-03).
- Zero horizontal page overflow (`body`) across 360px, 768px, and 1280px viewports.
- Support `prefers-reduced-motion`, keyboard focus indicators, and `cursor: pointer` on controls (antislop R-32, R-39).

## Review Focus

- Dragging/panning the 3D office canvas more than 8px must not accidentally trigger `onSelect` for an agent under the pointer.
- Pinch/wheel zooming past limits must clamp cleanly between `MIN_ZOOM` (0.65) and `MAX_ZOOM` (2.8) and keep agent labels aligned in `updateLabels()`.
- Panning far away must clamp target coordinates within diorama bounds (`x` in `[-16, 16]`, `z` in `[-8, 8]`) so the office cannot be lost off-screen.
- Tablet widths (`768px-1199px`) on Tasks and Calendar must neither squeeze 5-7 narrow columns nor leak horizontal scroll to `body`.
- Long task titles, agent names, and room filter pills on `360px` mobile screens must wrap or scroll cleanly inside their containers without clipping.

---

### Task 1: Camera Math & Bounds Helper

**Files:**
- Create: `src/scene/camera.ts`
- Test: `src/scene/camera.test.ts`

**Interfaces:**
- Produces:
  - `MIN_ZOOM: number` (`0.65`)
  - `MAX_ZOOM: number` (`2.8`)
  - `ZOOM_STEP: number` (`1.25`)
  - `clampZoom(zoom: number): number`
  - `clampPanTarget(x: number, y: number, z: number): { x: number; y: number; z: number }`
  - `roomPreset(mode: Room | 'all'): { target: { x: number; y: number; z: number }; offset: { x: number; y: number; z: number }; width: number; height: number }`

- [ ] **Step 1: Write failing unit tests in `src/scene/camera.test.ts`**

```ts
import { expect, test } from 'bun:test'
import { clampPanTarget, clampZoom, MAX_ZOOM, MIN_ZOOM, roomPreset } from './camera.ts'

test('clampZoom bounds zoom within min and max limits', () => {
  expect(clampZoom(0.1)).toBe(MIN_ZOOM)
  expect(clampZoom(1.4)).toBe(1.4)
  expect(clampZoom(99)).toBe(MAX_ZOOM)
  expect(clampZoom(Number.NaN)).toBe(1)
})

test('clampPanTarget keeps camera target inside diorama bounds', () => {
  expect(clampPanTarget(-50, 10, 40)).toEqual({ x: -16, y: 2.5, z: 8 })
  expect(clampPanTarget(50, -5, -40)).toEqual({ x: 16, y: 0, z: -8 })
  expect(clampPanTarget(3, 0.85, 0.25)).toEqual({ x: 3, y: 0.85, z: 0.25 })
})

test('roomPreset returns valid targets for all and each room', () => {
  const all = roomPreset('all')
  expect(all.target).toEqual({ x: 0, y: 0.85, z: 0.25 })
  expect(all.width).toBeGreaterThan(20)
  const bizdev = roomPreset('bizdev')
  expect(bizdev.target.x).toBe(-8)
  expect(bizdev.width).toBeLessThan(all.width)
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `bun test src/scene/camera.test.ts`
Expected: FAIL (module `./camera.ts` not found)

- [ ] **Step 3: Implement `src/scene/camera.ts`**

Create `src/scene/camera.ts` exporting `MIN_ZOOM`, `MAX_ZOOM`, `ZOOM_STEP`, `clampZoom`, `clampPanTarget`, and `roomPreset` using `ROOMS` from `./layout.ts`.

- [ ] **Step 4: Run test to verify it passes**

Run: `bun test src/scene/camera.test.ts`
Expected: PASS

---

### Task 2: Office Pan & Zoom Controls with `OrbitControls`

**Files:**
- Modify: `src/scene/office.ts:1-60, 550-600, 955-1134`

**Interfaces:**
- Consumes: `MIN_ZOOM`, `MAX_ZOOM`, `ZOOM_STEP`, `clampZoom`, `clampPanTarget`, `roomPreset` from `./camera.ts`
- Produces: Updated `OfficeHandle`:
  ```ts
  export interface OfficeHandle {
    setSnapshot(snapshot: Snapshot): void
    setRoom(room: Room | 'all'): void
    zoomIn(): void
    zoomOut(): void
    resetView(): void
    resize(): void
    dispose(): void
  }
  ```

- [ ] **Step 1: Import `OrbitControls` and camera helpers in `src/scene/office.ts`**

Import `OrbitControls` from `three/addons/controls/OrbitControls.js` and helpers from `./camera.ts`. Configure `controls` on `camera` and `canvas`:
- `enableDamping = !reducedMotion`, `dampingFactor = 0.08`
- `enableRotate = true`, `enableZoom = true`, `enablePan = true`
- `screenSpacePanning = false` (pans smoothly parallel to the office floor)
- `minZoom = MIN_ZOOM`, `maxZoom = MAX_ZOOM`
- Clamp polar angle (`minPolarAngle = Math.PI / 6`, `maxPolarAngle = Math.PI / 2.25`) and azimuth angle (`minAzimuthAngle = -Math.PI / 3`, `maxAzimuthAngle = Math.PI / 2.2`) so walls never occlude the rooms.
- Map left-click drag to pan (`THREE.MOUSE.PAN`), right/middle drag or two-finger twist to rotate (`THREE.MOUSE.ROTATE`), and `ONE: THREE.TOUCH.PAN`, `TWO: THREE.TOUCH.DOLLY_PAN` so dragging pans intuitively on both desktop and mobile!

- [ ] **Step 2: Wire `OrbitControls` change listener, render loop, and `applyFrustum` / `setRoom` / `zoomIn` / `zoomOut` / `resetView`**

- Clamp `controls.target` via `clampPanTarget` and clamp `camera.zoom` via `clampZoom` inside the `change` handler, then re-render and call `updateLabels()` even when `running` is false (e.g., reduced motion).
- Call `controls.update()` in `loop(time)` when damping is enabled.
- Update `applyFrustum(resetPose: boolean)` so `resize()` updates projection frustum without wiping user's current pan/zoom, while `setRoom()` and `resetView()` restore the preset target, camera offset, and `camera.zoom = 1`.
- Implement `zoomIn()`, `zoomOut()`, and `resetView()` on `OfficeHandle`, and call `controls.dispose()` in `dispose()`.
- Ensure `onPointerDown` only starts tap-selection tracking on primary pointer (`event.button === 0` or touch) and ignores drags (`dx*dx + dy*dy > 64`).

- [ ] **Step 3: Verify TypeScript and tests**

Run: `bun test`
Expected: All unit tests pass.

---

### Task 3: Office Page Visual Polish, Zoom Controls & Mobile Responsiveness

**Files:**
- Modify: `src/pages/Office.svelte`
- Modify: `src/components/BottomSheet.svelte:88-152`

**Interfaces:**
- Consumes: `office.zoomIn()`, `office.zoomOut()`, `office.resetView()` from `OfficeHandle`

- [ ] **Step 1: Update Office backdrop and add accessible Zoom/Reset controls in `src/pages/Office.svelte`**

- Replace `.frame` cream-brown gradient with clean daylight studio backdrop `radial-gradient(120% 90% at 50% 10%, #f4f6f9 0%, #e7ecf2 62%, #dae2ec 100%)`.
- Set `canvas { touch-action: none; cursor: grab; }` and `canvas:active { cursor: grabbing; }`.
- Add floating `.zoom-controls` (`+`, `-`, `Reset` icon/text buttons) with `min-width: 44px; min-height: 44px`, `aria-label` in Indonesian (`Perbesar`, `Perkecil`, `Atur ulang tampilan`), `cursor: pointer`, and clear focus ring.
- Position `.zoom-controls` at bottom-right (`right: 16px; bottom: 18px`) on desktop, and above the bottom room bar (`right: 10px; bottom: 68px`) on mobile so nothing overlaps.

- [ ] **Step 2: Fix mobile responsiveness on `Office.svelte` and `BottomSheet.svelte`**

- On `< 768px` in `Office.svelte`:
  - `.rooms` uses horizontal scroll (`overflow-x: auto; scrollbar-width: none;`) with `min-height: 44px` buttons so room pills never overflow the viewport or crowd below 44px tap size.
  - `.top-overlay` wraps gracefully (`flex-wrap: wrap`) on ultra-narrow viewports (`360px`).
- In `BottomSheet.svelte`:
  - Add `overflow-wrap: anywhere` on `.head h2`, and ensure `.row` inside `Office.svelte`, `Tasks.svelte`, `Calendar.svelte`, `Agents.svelte` handles long values cleanly on 360px screens.

- [ ] **Step 3: Run build check**

Run: `bun run build`
Expected: Vite build succeeds with no errors.

---

### Task 4: Daylight Studio Palette, Kanban Board Overhaul & App Responsiveness

**Files:**
- Modify: `src/app.css`
- Modify: `src/pages/Tasks.svelte`
- Modify: `src/pages/Calendar.svelte`

- [ ] **Step 1: Update global tokens and tablet topbar in `src/app.css`**

- Shift `:root` background tokens from faded cream (`#f6f4ef` / `#fffaf2`) to neutral daylight studio (`--bg: #f2f3f5`, `--bg-glow: #f8f9fb`, `--cream: #e8eaee`, `--surface: #ffffff`, `--surface-2: #f4f5f7`, `--surface-3: #e6e8ec`, `--line: rgb(27 23 41 / 10%)`, `--line-strong: rgb(27 23 41 / 18%)`).
- Update `body` background to clean `#f2f3f5` (subtle top highlight `#f8f9fb` fading smoothly to `#f2f3f5`).
- Add `cursor: pointer` rule on enabled interactive controls (`button:not(:disabled)`, `a[href]`, `summary`) in base CSS (antislop R-39).
- Refine `@media (min-width: 768px)` topbar spacing (`gap: 8px`, `.navlink { min-height: 40px; padding: 0 10px; font-size: 0.8rem; }`) so tablet `768px-1023px` never crowds brand/nav/connection pill.

- [ ] **Step 2: Redesign Kanban board & 3-state responsiveness in `src/pages/Tasks.svelte`**

- Replace `—` em dash in `priority()` and `dueAt` fallback with `-` (antislop R-02).
- Ensure `.agent-chip` and `.chip` both have `min-height: 44px` on mobile and wrap cleanly.
- Redesign `.kanban` and `.column`:
  - `.column` uses solid soft slate board surface (`background: #e6e8ec`, `border: 1px solid rgb(27 23 41 / 10%)`, `border-radius: 16px`, `padding: 12px`).
  - `.column-head` uses crisp status bar with dot, title, count pill, and subtle bottom separator, keeping high WCAG AA text contrast (`#1b1729`).
  - `.card` stays crisp `#ffffff` with subtle border + `var(--shadow-sm)` so cards pop cleanly off the `#e6e8ec` board background.
  - `.column-empty` uses subtle dashed border on `#eef0f3` instead of faint gray blob.
- Implement 3-tier responsive layout in `Tasks.svelte`:
  - `< 768px`: single-column `.list` with status filter `.chips`.
  - `768px - 1199px` (tablet / small laptop): show `.kanban` as a horizontally scrollable board (`display: flex; overflow-x: auto; scroll-snap-type: x mandatory; gap: 12px; padding-bottom: 8px;`) with `.column { flex: 0 0 264px; scroll-snap-align: start; }` and hide `.chips` / `.list` (or keep `.kanban` cleanly contained so `body` has zero horizontal scroll).
  - `>= 1200px`: 5-column CSS Grid (`grid-template-columns: repeat(5, minmax(0, 1fr))`).

- [ ] **Step 3: Fix 3-state responsiveness & em dash in `src/pages/Calendar.svelte`**

- Replace `—` em dash in `.column-empty` with `-` (and `–` en-dash range stays or becomes `-` for consistency).
- Ensure `.filter-btn` has `min-height: 44px` for mobile touch compliance.
- Tighten `.mobile-strip` (`padding: 8px 4px; gap: 2px;`) for `360px` viewports.
- Shift 7-column `.week` grid from `min-width: 1180px` to `min-width: 1200px`, keeping `640px-1199px` as a comfortable `repeat(auto-fill, minmax(220px, 1fr))` multi-column grid.

- [ ] **Step 4: Run tests and production build**

Run: `bun test && bun run build`
Expected: All tests pass and `vite build` succeeds cleanly.

---

### Task 5: Runtime Verification & Antislop Delivery Gate

**Files:**
- Verify live app in browser (`bun run dev` or `vite` + mock/API) across `375x812`, `820x1180`, `1280x800` viewports.

- [ ] **Step 1: Run `bun test` and `bun run build`**

Run: `bun test && bun run build`
Expected: 0 failures.

- [ ] **Step 2: Start app and verify interactively in browser**

Check every route (`#/kantor`, `#/tugas`, `#/kalender`, `#/agen`, `#/aktivitas`) across mobile (`375px`), tablet (`820px`), and desktop (`1280px`):
- Verify zero console errors.
- Verify zero horizontal overflow (`document.documentElement.scrollWidth <= window.innerWidth`).
- Verify pan (pointer drag), wheel/button zoom (`+`, `-`, `Reset`), and agent selection in `Office`.
- Verify Kanban board background contrast and responsive tablet scroll vs desktop 5-column grid in `Tasks`.

- [ ] **Step 3: Report Delivery Gate (Antislop Block 1-4) and summary**
