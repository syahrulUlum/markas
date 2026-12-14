<script lang="ts">
  import { onMount } from 'svelte'
  import type { Room, Snapshot } from '../../lib/types.ts'
  import Badge from '../components/Badge.svelte'
  import BottomSheet from '../components/BottomSheet.svelte'
  import { relativeTime, statusLabel } from '../lib/format.ts'
  import { agentName, summary } from '../lib/tasks.ts'
  import { deskViews, ORCHESTRATOR_ROOM, orchestratorView, ROOMS } from '../scene/layout.ts'
  import type { OfficeHandle } from '../scene/office.ts'

  interface Props {
    snapshot: Snapshot
  }

  let { snapshot }: Props = $props()

  let canvas = $state<HTMLCanvasElement | undefined>(undefined)
  let labels = $state<HTMLDivElement | undefined>(undefined)
  let office = $state<OfficeHandle | null>(null)
  let failed = $state(false)
  let loading = $state(true)
  let selectedId = $state<string | null>(null)
  let mobile = $state(false)
  let activeRoom = $state<Room | 'all'>('all')
  let missionOpen = $state(true)

  const counts = $derived(summary(snapshot.agents, snapshot.tasks))
  const selected = $derived(snapshot.agents.find((agent) => agent.id === selectedId) ?? null)
  const missionTasks = $derived(
    snapshot.tasks
      .filter((task) => task.status !== 'done')
      .sort((a, b) => b.priority - a.priority || a.createdAt.localeCompare(b.createdAt))
      .slice(0, 4),
  )
  const fallbackRooms = $derived.by(() => {
    const boss = orchestratorView(snapshot)
    const rooms = ROOMS.map((room) => ({ room, agents: deskViews(snapshot, room.id) }))
    if (!boss) return rooms
    const hq = {
      id: ORCHESTRATOR_ROOM,
      label: 'Direksi',
      x: 0,
      width: 6,
      floor: '#f2e6d5',
      rug: '#f2b134',
      theme: 'board' as const,
    }
    return [{ room: hq, agents: [boss] }, ...rooms]
  })

  $effect(() => {
    if (selectedId && !selected) selectedId = null
  })

  function selectRoom(room: Room | 'all'): void {
    activeRoom = room
    office?.setRoom(room)
  }

  function taskTitle(taskId: string | null): string {
    const title = snapshot.tasks.find((task) => task.id === taskId)?.title
    return title && title.length > 48 ? `${title.slice(0, 47)}…` : title ?? 'Tanpa tugas'
  }

  function lastSeen(iso: string | null): string {
    return iso ? relativeTime(iso) : 'Belum pernah'
  }

  function assigneeColor(assignee: string | null): string {
    return snapshot.agents.find((agent) => agent.id === assignee)?.color ?? '#a49bb8'
  }

  function roomLabel(room: Room): string {
    if (room === ORCHESTRATOR_ROOM) return 'Direksi'
    return ROOMS.find((r) => r.id === room)?.label ?? room
  }

  function statusTone(status: string): 'good' | 'info' | 'warn' | 'danger' | 'neutral' {
    switch (status) {
      case 'working':
        return 'good'
      case 'reviewing':
        return 'info'
      case 'idle':
        return 'warn'
      case 'blocked':
        return 'danger'
      default:
        return 'neutral'
    }
  }

  const defaultRoom = ORCHESTRATOR_ROOM

  onMount(() => {
    const mobileQuery = window.matchMedia('(max-width: 767px)')
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    mobile = mobileQuery.matches
    if (mobile) {
      activeRoom = defaultRoom
      missionOpen = false
    }
    let disposed = false
    let cleanup = () => {}

    void import('../scene/office.ts')
      .then(({ createOffice }) => {
        if (disposed || !canvas) return
        office = createOffice(canvas, {
          mobile,
          reducedMotion,
          overlay: labels,
          onSelect: (id) => {
            selectedId = id
          },
        })
        office.setSnapshot(snapshot)
        office.setRoom(mobile && activeRoom === 'all' ? defaultRoom : activeRoom)
        loading = false

        const onResize = () => {
          const nextMobile = mobileQuery.matches
          if (nextMobile !== mobile) {
            mobile = nextMobile
            if (mobile) {
              if (activeRoom === 'all') activeRoom = defaultRoom
              missionOpen = false
            } else {
              activeRoom = 'all'
              missionOpen = true
            }
            office?.setRoom(activeRoom)
          }
          office?.resize()
        }
        window.addEventListener('resize', onResize)
        cleanup = () => window.removeEventListener('resize', onResize)
      })
      .catch(() => {
        if (disposed) return
        loading = false
        failed = true
      })

    return () => {
      disposed = true
      cleanup()
      office?.dispose()
      office = null
    }
  })

  $effect(() => {
    if (office) office.setSnapshot(snapshot)
  })
</script>

<div class="office">
  <h1 class="sr-only">Kantor</h1>
  {#if failed}
    <div class="fallback">
      <div class="fallback-head">
        <p class="eyebrow">Kantor</p>
        <h2>Tampilan 3D tidak tersedia</h2>
        <p>Berikut isi kantor dalam daftar ruangan.</p>
      </div>
      <div class="fallback-rooms">
        {#each fallbackRooms as { room, agents } (room.id)}
          <section class="fallback-room">
            <h3>
              <span class="room-swatch" style={`--swatch:${room.rug}`}></span>
              {room.label}
            </h3>
            {#if agents.length === 0}
              <p class="empty">Kosong</p>
            {:else}
              <ul>
                {#each agents as agent (agent.id)}
                  <li>
                    <button type="button" class="fallback-agent" onclick={() => (selectedId = agent.id)}>
                      <span class="dot" style={`--dot:${agent.color}`}></span>
                      <span class="name">{agent.name}</span>
                      <span class="state">{statusLabel(agent.status)}</span>
                    </button>
                  </li>
                {/each}
              </ul>
            {/if}
          </section>
        {/each}
      </div>
    </div>
  {:else}
    <div class="stage">
      <div class="frame">
        <canvas bind:this={canvas} aria-hidden="true"></canvas>
        <div class="labels" bind:this={labels}></div>
        <p class="sr-only">Kantor isometrik Markas. Pilih agen untuk melihat detail.</p>

        <div class="top-overlay">
          <div class="hud" aria-label="Ringkasan kantor">
            <span class="stat">
              <span class="stat-dot" style="--c: var(--teal)"></span>
              <b>{counts.active}</b> aktif
            </span>
            <span class="sep" aria-hidden="true"></span>
            <span class="stat">
              <span class="stat-dot" style="--c: var(--blue)"></span>
              <b>{counts.open}</b> tugas
            </span>
            <span class="sep" aria-hidden="true"></span>
            <span class="stat warn" data-warn={counts.blocked > 0}>
              <span class="stat-dot" style="--c: var(--orange)"></span>
              <b>{counts.blocked}</b> terhambat
            </span>
          </div>

          {#if mobile && activeRoom !== ORCHESTRATOR_ROOM}
            <button
              type="button"
              class="mission-toggle"
              aria-expanded={missionOpen}
              onclick={() => (missionOpen = !missionOpen)}
            >
              <span class="eyebrow">Mission</span>
              <span class="summary-count">{counts.open}</span>
            </button>
          {/if}
        </div>

        <div class="rooms" role="group" aria-label="Pilih ruangan">
          <button
            type="button"
            aria-pressed={activeRoom === 'all'}
            onclick={() => selectRoom('all')}
          >
            Semua
          </button>
          <button
            type="button"
            aria-pressed={activeRoom === ORCHESTRATOR_ROOM}
            onclick={() => selectRoom(ORCHESTRATOR_ROOM)}
          >
            <span class="room-dot" style="--c:#f2b134"></span>
            Direksi
          </button>
          {#each ROOMS as room (room.id)}
            <button
              type="button"
              aria-pressed={activeRoom === room.id}
              onclick={() => selectRoom(room.id)}
            >
              <span class="room-dot" style={`--c:${room.rug}`}></span>
              {room.label}
            </button>
          {/each}
        </div>

        <div class="zoom-controls" role="group" aria-label="Kontrol kamera kantor">
          <button type="button" aria-label="Perbesar" title="Perbesar" onclick={() => office?.zoomIn()}>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
              <path d="M12 5v14M5 12h14" />
            </svg>
          </button>
          <button type="button" aria-label="Perkecil" title="Perkecil" onclick={() => office?.zoomOut()}>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
              <path d="M5 12h14" />
            </svg>
          </button>
          <button type="button" aria-label="Atur ulang tampilan" title="Atur ulang tampilan" onclick={() => office?.resetView()}>
            <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
              <path d="M3 3v5h5" />
            </svg>
          </button>
        </div>

        {#if (!mobile || missionOpen) && activeRoom !== ORCHESTRATOR_ROOM}
          <section class="mission" aria-label="Mission Board">
            <header class="mission-head-bar">
              <button
                type="button"
                class="mission-head-btn"
                aria-expanded={missionOpen}
                onclick={() => (missionOpen = !missionOpen)}
              >
                <span class="mission-head">
                  <span class="eyebrow">Mission Board</span>
                  <span class="summary-count">{counts.open} terbuka</span>
                </span>
                <span class="chevron" class:open={missionOpen} aria-hidden="true">▾</span>
              </button>
            </header>
            {#if missionOpen}
              <div class="mission-body">
                <ul>
                  {#each missionTasks as task (task.id)}
                    <li>
                      <span class="dot" style={`--dot:${assigneeColor(task.assignee)}`}></span>
                      <span class="mission-title">{task.title}</span>
                      {#if task.status === 'blocked'}
                        <span class="mission-flag">!</span>
                      {/if}
                      <span class="mission-who">{agentName(snapshot.agents, task.assignee)}</span>
                    </li>
                  {/each}
                  {#if missionTasks.length === 0}
                    <li class="empty">Tidak ada tugas terbuka</li>
                  {/if}
                </ul>
                <a class="mission-link" href="#/tugas">Buka semua tugas →</a>
              </div>
            {/if}
          </section>
        {/if}

        {#if loading}
          <p class="loading" role="status">Menyiapkan kantor…</p>
        {/if}
      </div>
    </div>
  {/if}
</div>

<BottomSheet open={selected !== null} title={selected?.name ?? ''} onclose={() => (selectedId = null)}>
  {#if selected}
    <div class="sheet-hero">
      <span class="sheet-avatar" style={`--c:${selected.color}`}>
        {selected.name.slice(0, 1).toUpperCase()}
      </span>
      <div>
        <p class="sheet-role">{selected.role}</p>
        <div class="sheet-badges">
          <Badge
            label={statusLabel(selected.online ? selected.status : 'offline')}
            tone={statusTone(selected.online ? selected.status : 'offline')}
          />
          <Badge label={roomLabel(selected.isOrchestrator ? ORCHESTRATOR_ROOM : selected.room)} tone="neutral" />
          {#if selected.isOrchestrator}
            <Badge label="Orchestrator" tone="good" />
          {/if}
        </div>
      </div>
    </div>
    <dl class="detail">
      <div class="row">
        <dt>Tugas sekarang</dt>
        <dd>{taskTitle(selected.currentTaskId)}</dd>
      </div>
      <div class="row">
        <dt>Terakhir dilihat</dt>
        <dd>{lastSeen(selected.lastSeenAt)}</dd>
      </div>
    </dl>
  {/if}
</BottomSheet>

<style>
  .office {
    position: absolute;
    inset: 0 0 calc(58px + env(safe-area-inset-bottom));
    min-height: 0;
  }

  .stage,
  .frame {
    height: 100%;
  }

  .frame {
    position: relative;
    overflow: hidden;
    background: radial-gradient(120% 90% at 50% 10%, #f4f6f9 0%, #e7ecf2 62%, #dae2ec 100%);
  }

  canvas {
    display: block;
    width: 100%;
    height: 100%;
    touch-action: none;
    cursor: grab;
  }

  canvas:active {
    cursor: grabbing;
  }

  .labels {
    position: absolute;
    inset: 0;
    z-index: 4;
    overflow: hidden;
    pointer-events: none;
  }

  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
    white-space: nowrap;
    border: 0;
  }

  :global(.agent-label) {
    position: absolute;
    top: 0;
    left: 0;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    max-width: 210px;
    min-height: 34px;
    padding: 4px 10px 4px 8px;
    border: 1px solid rgb(27 23 41 / 12%);
    border-radius: 999px;
    background: rgb(255 255 255 / 95%);
    box-shadow: 0 4px 14px rgb(27 23 41 / 14%), 0 1px 3px rgb(27 23 41 / 8%);
    color: var(--ink);
    font-size: 0.75rem;
    font-weight: 700;
    line-height: 1.1;
    white-space: nowrap;
    pointer-events: auto;
    cursor: pointer;
    touch-action: manipulation;
    backdrop-filter: blur(8px);
    transition: box-shadow 0.15s ease, opacity 0.15s ease;
  }

  :global(.agent-label:hover) {
    box-shadow: 0 6px 18px rgb(27 23 41 / 20%);
  }

  :global(.agent-label[hidden]) {
    display: none;
  }

  :global(.agent-label[data-compact='true']) {
    gap: 5px;
    max-width: 120px;
    padding-right: 8px;
  }

  :global(.agent-label[data-compact='true'] .agent-what) {
    display: none;
  }

  :global(.agent-label[data-overview='true'] .agent-what) {
    display: none;
  }

  :global(.agent-label[data-status='offline'] .agent-what) {
    display: none;
  }

  :global(.agent-label[data-status='offline']) {
    opacity: 0.72;
  }

  :global(.agent-label[data-orchestrator='true']) {
    border-color: rgb(242 177 52 / 75%);
    box-shadow: 0 4px 14px rgb(242 177 52 / 24%), 0 1px 3px rgb(27 23 41 / 10%);
  }

  :global(.agent-label[data-orchestrator='true'] .agent-who::before) {
    content: '★';
    margin-right: 4px;
    color: #d99a14;
  }

  :global(.agent-dot) {
    flex: none;
    width: 9px;
    height: 9px;
    border-radius: 50%;
    background: var(--agent-color);
    box-shadow: 0 0 0 2px rgb(35 26 20 / 8%);
  }

  :global(.agent-who) {
    flex: none;
    text-transform: capitalize;
  }

  :global(.agent-what) {
    max-width: 104px;
    overflow: hidden;
    color: #6c5b4b;
    font-size: 0.75rem;
    font-weight: 500;
    text-overflow: ellipsis;
  }

  :global(.agent-alert) {
    display: grid;
    flex: none;
    place-items: center;
    width: 17px;
    height: 17px;
    border-radius: 50%;
    background: #e4572e;
    color: #fffaf3;
    font-size: 0.68rem;
    font-weight: 800;
    box-shadow: 0 2px 6px rgb(228 87 46 / 35%);
  }

  :global(.agent-alert[hidden]) {
    display: none;
  }

  .top-overlay {
    position: absolute;
    top: 14px;
    left: 16px;
    z-index: 5;
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .hud {
    display: inline-flex;
    align-items: center;
    gap: 9px;
    min-height: 38px;
    padding: 0 13px;
    border: 1px solid rgb(27 23 41 / 11%);
    border-radius: 999px;
    background: rgb(255 255 255 / 92%);
    box-shadow: 0 4px 16px rgb(27 23 41 / 9%);
    backdrop-filter: blur(8px);
  }

  .stat {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    color: var(--muted);
    font-size: 0.75rem;
    font-weight: 600;
    line-height: 1;
    white-space: nowrap;
  }

  .sep {
    width: 1px;
    height: 12px;
    background: var(--line);
  }

  .stat-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--c);
  }

  .stat b {
    color: var(--ink);
    font-size: 0.8rem;
    font-weight: 800;
    font-variant-numeric: tabular-nums;
  }

  .stat.warn[data-warn='true'] {
    color: #b43c19;
  }

  .stat.warn[data-warn='true'] b {
    color: #9c2f0f;
  }

  .mission-toggle {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 38px;
    padding: 0 12px;
    border: 1px solid rgb(27 23 41 / 11%);
    border-radius: 999px;
    background: rgb(255 255 255 / 92%);
    box-shadow: 0 4px 16px rgb(27 23 41 / 9%);
    cursor: pointer;
    backdrop-filter: blur(8px);
  }

  .rooms {
    position: absolute;
    top: 14px;
    right: 16px;
    z-index: 5;
    display: flex;
    gap: 4px;
    padding: 4px;
    border: 1px solid rgb(27 23 41 / 11%);
    border-radius: 999px;
    background: rgb(255 255 255 / 92%);
    box-shadow: 0 4px 16px rgb(27 23 41 / 9%);
    backdrop-filter: blur(8px);
  }

  .rooms button {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 36px;
    padding: 0 10px;
    border: 0;
    border-radius: 999px;
    background: transparent;
    color: var(--muted);
    font-size: 0.78rem;
    font-weight: 700;
    white-space: nowrap;
    cursor: pointer;
    transition: background-color 0.15s ease, color 0.15s ease;
  }

  .rooms button:hover {
    color: var(--ink);
  }

  .rooms button[aria-pressed='true'] {
    background: var(--navy);
    color: #ffffff;
  }

  .room-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--c);
  }

  .zoom-controls {
    position: absolute;
    right: 16px;
    bottom: 18px;
    z-index: 6;
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 4px;
    border: 1px solid rgb(27 23 41 / 12%);
    border-radius: 14px;
    background: rgb(255 255 255 / 92%);
    box-shadow: 0 8px 24px rgb(27 23 41 / 12%);
    backdrop-filter: blur(8px);
  }

  .zoom-controls button {
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    padding: 0;
    border: 0;
    border-radius: 10px;
    background: transparent;
    color: var(--ink);
    cursor: pointer;
    transition: background-color 0.15s ease, color 0.15s ease;
  }

  .zoom-controls button:hover {
    background: var(--surface-2);
    color: var(--orange);
  }

  .zoom-controls button:active {
    background: var(--surface-3);
  }

  .mission {
    position: absolute;
    bottom: 18px;
    left: 16px;
    z-index: 6;
    width: min(320px, calc(100% - 32px));
    border: 1px solid rgb(27 23 41 / 12%);
    border-radius: 16px;
    background: rgb(255 255 255 / 94%);
    box-shadow: 0 12px 32px rgb(27 23 41 / 14%);
    color: var(--ink);
    backdrop-filter: blur(10px);
  }

  .mission-head-bar {
    margin: 0;
  }

  .mission-head-btn {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    width: 100%;
    min-height: 44px;
    padding: 10px 14px;
    border: 0;
    border-radius: 16px;
    background: none;
    text-align: left;
    cursor: pointer;
  }

  .mission-head {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .chevron {
    color: var(--muted);
    font-size: 0.78rem;
    transition: transform 0.15s ease;
  }

  .chevron.open {
    transform: rotate(180deg);
  }

  .eyebrow {
    margin: 0;
    color: var(--orange);
    font-size: 0.75rem;
    font-weight: 800;
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }

  .summary-count {
    padding: 2px 7px;
    border-radius: 999px;
    background: var(--surface-2);
    border: 1px solid var(--line);
    color: var(--muted);
    font-size: 0.75rem;
    font-weight: 700;
  }

  .mission-body {
    padding: 4px 14px 12px;
    border-top: 1px solid var(--line);
  }

  .mission ul {
    display: grid;
    gap: 8px;
    margin: 8px 0 10px;
    padding: 0;
    list-style: none;
  }

  .mission li {
    display: flex;
    align-items: center;
    gap: 7px;
    min-width: 0;
    color: var(--ink);
    font-size: 0.76rem;
    font-weight: 500;
  }

  .mission-title {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .mission-flag {
    display: grid;
    place-items: center;
    flex: none;
    width: 16px;
    height: 16px;
    border-radius: 50%;
    background: var(--orange);
    color: #fff;
    font-size: 0.62rem;
    font-weight: 800;
  }

  .mission-who {
    flex: none;
    color: var(--muted);
    font-size: 0.75rem;
    text-transform: capitalize;
  }

  .dot {
    flex: none;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--dot, #a49bb8);
  }

  .mission-link {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    color: var(--orange);
    font-size: 0.78rem;
    font-weight: 700;
    text-decoration: none;
  }

  .mission-link:hover,
  .mission-link:focus-visible {
    text-decoration: underline;
  }

  .empty {
    color: var(--muted);
  }

  .loading {
    position: absolute;
    inset: 0;
    z-index: 6;
    display: grid;
    place-items: center;
    margin: 0;
    background: rgb(242 243 245 / 80%);
    color: var(--ink);
    font-size: 0.88rem;
    font-weight: 700;
    pointer-events: none;
  }

  .fallback {
    display: grid;
    gap: 18px;
    max-width: 1000px;
    margin: 0 auto;
    padding: 22px 16px;
    overflow-y: auto;
    height: 100%;
  }

  .fallback-head h2 {
    margin: 4px 0;
    font-size: 1.2rem;
  }

  .fallback-head p {
    margin: 0;
    color: var(--muted);
    font-size: 0.85rem;
  }

  .fallback-rooms {
    display: grid;
    gap: 12px;
    grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  }

  .fallback-room {
    padding: 14px;
    border: 1px solid var(--line);
    border-radius: 14px;
    background: var(--surface);
    box-shadow: var(--shadow-sm);
  }

  .fallback-room h3 {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 0 0 10px;
    font-size: 0.88rem;
  }

  .room-swatch {
    width: 10px;
    height: 10px;
    border-radius: 3px;
    background: var(--swatch);
  }

  .fallback-room ul {
    display: grid;
    gap: 6px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .fallback-agent {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    min-height: 44px;
    padding: 6px 10px;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--surface-2);
    cursor: pointer;
    text-align: left;
  }

  .fallback-room .name {
    font-weight: 700;
    text-transform: capitalize;
  }

  .fallback-room .state {
    margin-left: auto;
    color: var(--muted);
    font-size: 0.78rem;
  }

  .sheet-hero {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-bottom: 16px;
    padding-bottom: 14px;
    border-bottom: 1px solid var(--line);
  }

  .sheet-avatar {
    display: grid;
    place-items: center;
    flex: none;
    width: 44px;
    height: 44px;
    border-radius: 14px;
    background: var(--c);
    color: #fffaf3;
    font-size: 1.15rem;
    font-weight: 800;
  }

  .sheet-role {
    margin: 0 0 6px;
    color: var(--muted);
    font-size: 0.84rem;
    font-weight: 500;
  }

  .sheet-badges {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .detail {
    display: grid;
    gap: 10px;
    margin: 0;
  }

  .detail .row {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 6px 16px;
    padding: 10px 12px;
    border-radius: 10px;
    background: var(--surface-2);
    font-size: 0.84rem;
  }

  .detail dt {
    color: var(--muted);
  }

  .detail dd {
    margin: 0;
    font-weight: 600;
    text-align: right;
    overflow-wrap: anywhere;
  }

  @media (max-width: 767px) {
    .top-overlay {
      top: 10px;
      left: 10px;
      right: 10px;
      flex-wrap: wrap;
      justify-content: space-between;
    }

    .hud {
      min-height: 40px;
      padding: 0 10px;
      gap: 7px;
    }

    .stat {
      font-size: 0.75rem;
    }

    .stat b {
      font-size: 0.74rem;
    }

    .mission-toggle {
      min-height: 44px;
      padding: 0 12px;
    }

    .rooms {
      top: auto;
      right: auto;
      bottom: 12px;
      left: 50%;
      transform: translateX(-50%);
      width: max-content;
      max-width: calc(100% - 20px);
      flex-wrap: nowrap;
      justify-content: flex-start;
      overflow-x: auto;
      overscroll-behavior-x: contain;
      scrollbar-width: none;
    }

    .rooms::-webkit-scrollbar {
      display: none;
    }

    .rooms button {
      flex: none;
      min-height: 44px;
      padding: 0 10px;
      font-size: 0.75rem;
    }

    .zoom-controls {
      right: 10px;
      bottom: 70px;
    }

    .mission {
      top: 62px;
      bottom: auto;
      left: 10px;
      right: 10px;
      width: auto;
    }

    .mission-body {
      max-height: 32dvh;
      overflow: auto;
    }
  }

  @media (min-width: 768px) {
    .office {
      inset: 0;
    }
  }

  @media (pointer: coarse) {
    :global(.agent-label) {
      min-height: 44px;
    }
  }
</style>
