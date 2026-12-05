# Markas Rebrand, Lively 3D Office, and Dynamic Divisions Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebrand the app to **Markas** with a new logo and favicon, bring the 3D isometric office to life with lightweight agent walking/activities and organic randomized courtyard/interior details, and generalize the 3-room hardcode to a dynamic single-row division architecture with a 4th demo division (`riset`) and `bun run seed`.

**Architecture:** Centralize division definitions (`id`, `label`, `rug`, `floor`, `theme`) in `lib/rooms.ts` so backend validation, CLI, Svelte UI, Three.js scene geometry, and camera bounds derive from one list. Isolate procedural scatter (`mulberry32` PRNG) and collision-safe agent movement/pose math in a pure `src/scene/activity.ts` module tested with `bun test`, then wire it into the throttled Three.js render loop in `src/scene/office.ts` using shared geometries and `reducedMotion` guards.

**Tech Stack:** TypeScript, Bun (`bun:test`, `@libsql/client`), Svelte 5, Vite, Three.js (`OrbitControls`), SVG.

**Spec:** `docs/superpowers/specs/2026-12-03-markas-rebrand-life-divisions-design.md`

## Global Constraints

- Brand name is **Markas**; UI copy remains Indonesian with no em-dashes (`—`).
- Brand palette stays `#211f33` (dark indigo), `#fffaf3` (warm ivory), and `#e4572e` (active beacon orange).
- 3D scene keeps `renderer.shadowMap.enabled = false`, shared geometries, cached materials, throttled loop (30fps mobile / 60fps desktop), and full `prefers-reduced-motion: reduce` support.
- `Room` stays string-compatible with existing SQLite rows in `db/schema.sql` (`bizdev`, `keuangan`, `studio`, plus new `riset`).
- Agents never walk through desk footprints (`SEAT_LAYOUT`); labels continue projecting over actual agent world positions.

## Review Focus

- **Unknown or malformed room slugs:** `registerAgent` with invalid room characters (spaces, `!`, empty) must throw a clear error, while valid slugs from `lib/rooms.ts` (including `riset`) succeed.
- **Dynamic camera bounds with N divisions:** Adding or changing `ROOMS.length` must scale `PAN_LIMITS` and `roomPreset('all').width` so outermost rooms are never clipped or unreachable via pan.
- **Courtyard tree & prop clearance:** Randomized exterior trees/shrubs/rocks must never spawn inside the building footprint or over front entrance pavers.
- **Reduced motion & offline stillness:** When `reducedMotion` is true or `agent.status === 'offline'`, agents remain seated at `chairWorld` without walking or bobbing.
- **Idempotent demo seed:** Running `bun run seed` multiple times must not create duplicate agents, duplicate tasks, or fail on unique constraints.

---

### Task 1: Centralize Divisions in `lib/rooms.ts` & Unblock `Room` Type

**Files:**
- Create: `lib/rooms.ts`
- Create: `lib/rooms.test.ts`
- Modify: `lib/types.ts:1`
- Modify: `lib/agents.ts:1-10,85-106`
- Modify: `lib/agents.test.ts`
- Modify: `cli/index.ts:14-42,77-94`

**Interfaces:**
- Produces: `RoomTheme`, `RoomDefinition`, `ROOM_WIDTH`, `ROOMS`, `ROOM_IDS`, `isValidRoomSlug(room: string): boolean`, `getRoom(id: string): RoomDefinition | undefined` from `lib/rooms.ts`.

- [ ] **Step 1: Write failing tests in `lib/rooms.test.ts` and `lib/agents.test.ts`**

Test that `ROOMS` includes `bizdev`, `keuangan`, `studio`, and `riset` with symmetric `x` coordinates spaced by `ROOM_WIDTH = 8`, `isValidRoomSlug` accepts `'riset'` and rejects `'bad room!'` / `''`, and `registerAgent` accepts `'riset'` while rejecting `'bad room!'`.

- [ ] **Step 2: Run tests to verify failure**

Run: `bun test lib/rooms.test.ts lib/agents.test.ts`
Expected: FAIL (missing `lib/rooms.ts` and missing slug validation).

- [ ] **Step 3: Implement `lib/rooms.ts` and update `lib/types.ts`, `lib/agents.ts`, `cli/index.ts`**

- `lib/rooms.ts`: export `ROOM_WIDTH = 8`, `RoomTheme = 'lounge' | 'board' | 'espresso' | 'lab'`, `ROOMS` array built from 4 base configs (`bizdev`, `keuangan`, `studio`, `riset`) with computed `x = (index - (total - 1) / 2) * ROOM_WIDTH`, `ROOM_IDS`, `isValidRoomSlug`, and `getRoom`.
- `lib/types.ts`: change `export type Room = string`.
- `lib/agents.ts`: normalize/validate `room` with `isValidRoomSlug` in `registerAgent`, keeping default `'studio'`.
- `cli/index.ts`: import `ROOM_IDS` from `../lib/rooms.ts` instead of hardcoding `['bizdev', 'keuangan', 'studio']`, and update CLI usage help text.

- [ ] **Step 4: Run tests to verify pass**

Run: `bun test lib/rooms.test.ts lib/agents.test.ts`
Expected: PASS

---

### Task 2: Adaptive Layout & Camera Bounds for N Divisions

**Files:**
- Modify: `src/scene/layout.ts`
- Modify: `src/scene/layout.test.ts`
- Modify: `src/scene/camera.ts`
- Modify: `src/scene/camera.test.ts`

**Interfaces:**
- Consumes: `ROOMS`, `ROOM_WIDTH`, `RoomDefinition` from `lib/rooms.ts`.
- Produces: `ROOMS`, `RoomConfig`, `totalOfficeWidth()`, `roomDividerPositions()`, `boardRoomId()` from `src/scene/layout.ts`; dynamic `panBounds()`, `clampPanTarget()`, `roomPreset()` from `src/scene/camera.ts`.

- [ ] **Step 1: Update tests in `src/scene/layout.test.ts` and `src/scene/camera.test.ts`**

Add assertions verifying all 4 rooms (`bizdev`, `keuangan`, `studio`, `riset`) have unique seats inside room bounds, `roomDividerPositions()` returns 3 divider X positions (`[-8, 0, 8]`), `roomPreset('all').width` covers `totalOfficeWidth()`, and `clampPanTarget` allows panning to outer rooms (`x = ±12` or wider).

- [ ] **Step 2: Run tests to verify failure**

Run: `bun test src/scene/layout.test.ts src/scene/camera.test.ts`
Expected: FAIL

- [ ] **Step 3: Update `src/scene/layout.ts` and `src/scene/camera.ts`**

- `src/scene/layout.ts`: re-export `ROOMS` (from `lib/rooms.ts`), add `totalOfficeWidth()` (`ROOMS.length * ROOM_WIDTH`), `roomDividerPositions()` (midpoints between adjacent rooms), and `boardRoomId()` (room with `theme === 'board'`, fallback `ROOMS[0].id`).
- `src/scene/camera.ts`: derive `panLimits()` from `totalOfficeWidth()` (`halfSpan = totalOfficeWidth() / 2 + 4`), set `roomPreset('all').width = totalOfficeWidth() + 7.6`, and keep single-room preset centered on `room.x`.

- [ ] **Step 4: Run tests to verify pass**

Run: `bun test src/scene/layout.test.ts src/scene/camera.test.ts`
Expected: PASS

---

### Task 3: Rebrand to Markas (Logo, Favicon, Title & UI Room Bindings)

**Files:**
- Modify: `public/favicon.svg`
- Modify: `index.html`
- Modify: `src/App.svelte`
- Modify: `src/pages/Office.svelte`

**Interfaces:**
- Consumes: `ROOMS` from `src/scene/layout.ts`.

- [ ] **Step 1: Replace `public/favicon.svg` and update `index.html`**

Create crisp isometric cube + `#e4572e` active beacon SVG in `public/favicon.svg` (`#211f33` background, `#fffaf3` geometric cube mark, `#e4572e` beacon circle). Update `index.html` `<title>Markas</title>`.

- [ ] **Step 2: Update `src/App.svelte` brand logo and title**

Replace house SVG in `.brand-mark` with the matching 20x20 Markas isometric cube + beacon SVG (`fill`/`stroke` crisp at small size) and change `<strong>Kantor AI</strong>` to `<strong>Markas</strong>`.

- [ ] **Step 3: Update `src/pages/Office.svelte` for dynamic first room & copy**

Use `ROOMS[0]?.id ?? 'bizdev'` instead of hardcoded `'bizdev'` for mobile initial room, update screen-reader text to `"Kantor isometrik Markas. Pilih agen untuk melihat detail."`, and verify `roomLabel` falls back cleanly.

- [ ] **Step 4: Typecheck**

Run: `bunx tsc --noEmit`
Expected: 0 errors

---

### Task 4: Pure Procedural Courtyard Scatter & Safe Agent Activity State (`src/scene/activity.ts`)

**Files:**
- Create: `src/scene/activity.ts`
- Create: `src/scene/activity.test.ts`

**Interfaces:**
- Consumes: `AgentStatus`, `Room` from `../../lib/types.ts`, `ROOMS`, `ROOM_DEPTH`, `ROOM_WIDTH` from `../../lib/rooms.ts` / `./layout.ts`.
- Produces:
  - `mulberry32(seed: number): () => number`
  - `CourtyardProp`: `{ kind: 'tree' | 'shrub' | 'rock' | 'lamp'; x: number; z: number; scale: number; rotation: number; tint: string }`
  - `generateCourtyardProps(totalWidth: number, seed?: number): CourtyardProp[]`
  - `AgentActivityPose`: `{ x: number; z: number; facingY: number; walking: boolean; walkCycle: number; prop: 'none' | 'paper' | 'mug'; mood: AgentStatus }`
  - `computeAgentActivity(input: { status: AgentStatus; room: Room; seatX: number; seatZ: number; chairX: number; chairZ: number; isOrchestrator: boolean; phase: number; time: number; still: boolean }): AgentActivityPose`

- [ ] **Step 1: Write failing unit tests in `src/scene/activity.test.ts`**

Test:
1. `generateCourtyardProps(32, 42)` is deterministic across calls and places zero props inside the building footprint (`|x| <= totalWidth / 2 + 0.9` and `z` inside `[-4.9, 4.8]`) or entrance pavers (`|x| < 3.0 && z > 4.4`).
2. `computeAgentActivity` with `still: true` or `status: 'offline'` returns `{ x: chairX, z: chairZ, walking: false }` and `facingY: 0`.
3. `computeAgentActivity` with `status: 'idle'` or `'reviewing'` cycles between chair and safe corridor/lounge/board waypoints inside room bounds (`|x - roomX| <= 3.6`, `-4.0 <= z <= 3.9`).

- [ ] **Step 2: Run test to verify failure**

Run: `bun test src/scene/activity.test.ts`
Expected: FAIL

- [ ] **Step 3: Implement `src/scene/activity.ts`**

- Deterministic `mulberry32` PRNG.
- `generateCourtyardProps`: rings left, right, back, and front-flank zones around `[-totalWidth/2 - 1.1 .. totalWidth/2 + 1.1]`, mixing multi-tone trees, shrubs, rocks, and garden lamps with collision checks against building & entrance deck.
- `computeAgentActivity`: deterministic periodic cycle (`cycleLen ~ 14-18s` shifted by `phase`) with safe aisle waypoint (`z = 0.05` or `z = 3.15` for lounge/espresso, `z = -3.4` for board) so agents step back from chair, walk smoothly along aisle, pause with coffee/paper, and return to desk.

- [ ] **Step 4: Run test to verify pass**

Run: `bun test src/scene/activity.test.ts`
Expected: PASS

---

### Task 5: Wire Lively Animations, Organic Props & Multi-Division Scene (`src/scene/office.ts`)

**Files:**
- Modify: `src/scene/office.ts`

**Interfaces:**
- Consumes: `ROOMS`, `ROOM_WIDTH`, `totalOfficeWidth`, `roomDividerPositions`, `boardRoomId` from `./layout.ts`; `generateCourtyardProps`, `computeAgentActivity` from `./activity.ts`.

- [ ] **Step 1: Generalize office shell, dividers, windows, and theme furniture**

- Compute `totalWidth = totalOfficeWidth()`, `plinthWidth = totalWidth + 5.4`, `floorWidth = totalWidth + 2.0`, `wallWidth = totalWidth + 2.5`.
- Build side walls at `±(totalWidth / 2 + 1.15)` and dividers at `roomDividerPositions()`.
- Place back windows on every room where `room.id !== boardId`, and Mission Board on `boardRoomId()` (`x = boardRoom.x`).
- Render room furniture by `room.theme` (`'lounge'`, `'board'`, `'espresso'`, `'lab'` with workbench/server-rack/holo-screen accent for `riset`), plus pillows on sofas and colorful spines in cabinets.

- [ ] **Step 2: Render randomized courtyard props & swaying indoor plants**

- Replace hardcoded 7-tree loop with `generateCourtyardProps(totalWidth)` rendering trees, shrubs, stones, garden lamps, and an outdoor bench.
- Keep references to indoor plant leaf crowns for ultra-light sinusoidal sway when `!still`.

- [ ] **Step 3: Upgrade `AgentVisual`, desk micro-life & orchestrator pin**

- Add lightweight `steamMesh` (subtle rising translucent puff above desk mug when `status === 'working'`), subtle monitor brightness pulse, and small gold orchestrator lapel pin when `view.isOrchestrator` (pass `isOrchestrator` in `DeskView` from `src/scene/layout.ts`).
- Update `poseAgent` & `updateDesksAndAgents` to position `state.group` at `computeAgentActivity(...)`, animate walking leg/arm swing when `pose.walking`, turn `state.group.rotation.y = pose.facingY`, and show/hide the seated chair mesh cleanly (or keep chair at `chairWorld` attached to desk while agent walks independently!).
  - *Crucial detail:* Currently `chair` is a child of `agent.group` AND `desk` also calls `addChair`! Let's inspect `office.ts:502` and `office.ts:670` — right now there's a chair on the desk AND a chair inside `agent.group`. Moving/removing the duplicate chair inside `agent.group` ensures the desk chair stays at the desk when the agent stands up to walk!
- Add subtle `Orkestrator` marker on the HTML label pill for orchestrators.

- [ ] **Step 4: Run tests & typecheck**

Run: `bun test && bunx tsc --noEmit`
Expected: all tests pass, 0 type errors.

---

### Task 6: Add Demo Seed Script (`scripts/seed.ts`) & Full Verification

**Files:**
- Create: `scripts/seed.ts`
- Modify: `package.json` (add `"seed": "bun scripts/seed.ts"`)

**Interfaces:**
- Consumes: `createDb`, `migrate` from `../lib/db.ts`; `registerAgent`, `setAgentStatus` from `../lib/agents.ts`; `addTask`, `assignTask`, `addDependency`, `setTaskStatus` from `../lib/tasks.ts`; `addCalendarEvent` from `../lib/calendar.ts`; `addNote` from `../lib/events.ts`.

- [ ] **Step 1: Write idempotent `scripts/seed.ts` & wire `package.json` `"seed"`**

Register 1 orchestrator (`bos` in `keuangan`) + workers across all 4 divisions (`bizdev`, `keuangan`, `studio`, `riset`), seed sample tasks (with dependencies and varied statuses including `doing`, `review`, `blocked`, `todo`, `done`), calendar events, and shared notes only when DB has no agents (or upsert agents + skip duplicate seed marker so re-running `bun run seed` is safe).

- [ ] **Step 2: Run unit tests, typecheck, build, and seed verification**

Run:
- `bun test`
- `bunx tsc --noEmit`
- `bun run build`
- `bun run seed` (twice against a test/local DB to verify idempotency)

- [ ] **Step 3: Live browser verification**

Start the app server, open `/` in the in-app browser, verify:
- Title is `Markas`, favicon loads, header shows new Markas SVG logo + `Markas`.
- 4 divisions (`Bizdev`, `Keuangan`, `Studio`, `Riset`) appear in room pills and in the 3D scene.
- Agents animate (walking, desk pulse, courtyard trees/props visible), orchestrator badge shows, zero console errors, zero horizontal overflow on desktop & mobile.

- [ ] **Step 4: Commit**

Commit clean changes if requested or report verified state.
