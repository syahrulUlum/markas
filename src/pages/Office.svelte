<script lang="ts">
  import { onMount } from 'svelte'
  import type { Room, Snapshot } from '../../lib/types.ts'
  import BottomSheet from '../components/BottomSheet.svelte'
  import { relativeTime, statusLabel } from '../lib/format.ts'
  import { agentName, summary } from '../lib/tasks.ts'
  import { deskViews, ROOMS } from '../scene/layout.ts'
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
  let activeRoom = $state<Room>('bizdev')

  const counts = $derived(summary(snapshot.agents, snapshot.tasks))
  const doneCount = $derived(snapshot.tasks.filter((task) => task.status === 'done').length)
  const selected = $derived(snapshot.agents.find((agent) => agent.id === selectedId) ?? null)
  const missionTasks = $derived(
    snapshot.tasks
      .filter((task) => task.status !== 'done')
      .sort((a, b) => b.priority - a.priority || a.createdAt.localeCompare(b.createdAt))
      .slice(0, 4),
  )
  const fallbackRooms = $derived(
    ROOMS.map((room) => ({ room, agents: deskViews(snapshot, room.id) })),
  )

  $effect(() => {
    if (selectedId && !selected) selectedId = null
  })

  function selectRoom(room: Room): void {
    activeRoom = room
    office?.setRoom(room)
  }

  function taskTitle(taskId: string | null): string {
    const title = snapshot.tasks.find((task) => task.id === taskId)?.title
    return title && title.length > 42 ? `${title.slice(0, 41)}…` : title ?? 'Tanpa tugas'
  }

  function lastSeen(iso: string | null): string {
    return iso ? relativeTime(iso) : 'Belum pernah'
  }

  function assigneeColor(assignee: string | null): string {
    return snapshot.agents.find((agent) => agent.id === assignee)?.color ?? '#a49bb8'
  }

  onMount(() => {
    const mobileQuery = window.matchMedia('(max-width: 767px)')
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    mobile = mobileQuery.matches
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
        office.setRoom(mobile ? activeRoom : 'all')
        loading = false

        const onResize = () => {
          mobile = mobileQuery.matches
          office?.resize()
          office?.setRoom(mobile ? activeRoom : 'all')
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
  {#if failed}
    <div class="fallback">
      <div class="fallback-head">
        <p class="eyebrow">Kantor</p>
        <h2>Tampilan 3D tidak tersedia</h2>
        <p>Berikut isi kantor dalam daftar.</p>
      </div>
      <div class="fallback-rooms">
        {#each fallbackRooms as { room, agents } (room.id)}
          <section class="fallback-room">
            <h3>{room.label}</h3>
            {#if agents.length === 0}
              <p class="empty">Kosong</p>
            {:else}
              <ul>
                {#each agents as agent (agent.id)}
                  <li>
                    <span class="dot" style={`--dot:${agent.color}`}></span>
                    <span class="name">{agent.name}</span>
                    <span class="state">{statusLabel(agent.status)}</span>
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
        <p class="sr-only">Kantor isometrik tiga ruangan. Pilih agen untuk melihat detail.</p>

        <div class="hud" aria-label="Ringkasan kantor">
          <span class="stat"><b>{counts.active}</b> aktif</span>
          <span class="stat"><b>{counts.open}</b> tugas</span>
          <span class="stat warn" data-warn={counts.blocked > 0}><b>{counts.blocked}</b> terhambat</span>
        </div>

        <details class="mission" open={!mobile}>
          <summary>
            <span class="eyebrow">Mission Board</span>
            <span class="summary-count">{counts.open} terbuka</span>
          </summary>
          <div class="mission-body">
            <ul>
              {#each missionTasks as task (task.id)}
                <li>
                  <span class="dot" style={`--dot:${assigneeColor(task.assignee)}`}></span>
                  <span class="mission-title">{task.title}</span>
                  <span class="mission-who">{agentName(snapshot.agents, task.assignee)}</span>
                </li>
              {/each}
              {#if missionTasks.length === 0}
                <li class="empty">Tidak ada tugas terbuka</li>
              {/if}
            </ul>
            <div class="mission-stats">
              <span><b>{counts.active}</b><small>aktif</small></span>
              <span><b>{counts.open}</b><small>terbuka</small></span>
              <span><b>{doneCount}</b><small>selesai</small></span>
            </div>
            <a class="mission-link" href="#/tugas">Buka semua tugas</a>
          </div>
        </details>

        <div class="rooms" role="group" aria-label="Pilih ruangan">
          {#each ROOMS as room (room.id)}
            <button
              type="button"
              aria-pressed={activeRoom === room.id}
              onclick={() => selectRoom(room.id)}
            >
              {room.label}
            </button>
          {/each}
        </div>

        {#if loading}
          <p class="loading" role="status">Memuat kantor…</p>
        {/if}
      </div>
    </div>
  {/if}
</div>

<BottomSheet open={selected !== null} title={selected?.name ?? ''} onclose={() => (selectedId = null)}>
  {#if selected}
    <dl class="detail">
      <div class="row">
        <dt>Peran</dt>
        <dd>{selected.role}</dd>
      </div>
      <div class="row">
        <dt>Status</dt>
        <dd>{statusLabel(selected.online ? selected.status : 'offline')}</dd>
      </div>
      <div class="row">
        <dt>Tugas</dt>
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
    min-height: 0;
    height: calc(100dvh - 60px - 56px - env(safe-area-inset-bottom));
  }

  .stage,
  .frame {
    height: 100%;
  }

  .frame {
    position: relative;
    overflow: hidden;
    background: #a9ce7e;
  }

  canvas {
    display: block;
    width: 100%;
    height: 100%;
    touch-action: manipulation;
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
    display: flex;
    align-items: center;
    gap: 6px;
    max-width: 210px;
    padding: 5px 9px;
    border: 0;
    border-radius: 999px;
    background: rgb(33 31 51 / 92%);
    box-shadow: 0 5px 16px rgb(20 16 30 / 24%);
    color: #fbf6ed;
    font-size: 0.7rem;
    font-weight: 700;
    line-height: 1.1;
    white-space: nowrap;
    pointer-events: auto;
    cursor: pointer;
    backdrop-filter: blur(6px);
  }

  :global(.agent-label[hidden]) {
    display: none;
  }

  :global(.agent-label[data-status='offline']) {
    opacity: 0.55;
  }

  :global(.agent-dot) {
    flex: none;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--agent-color);
    box-shadow: 0 0 0 2px rgb(255 255 255 / 14%);
  }

  :global(.agent-who) {
    flex: none;
    text-transform: capitalize;
  }

  :global(.agent-what) {
    max-width: 104px;
    overflow: hidden;
    color: #cdc6dc;
    font-weight: 500;
    text-overflow: ellipsis;
  }

  :global(.agent-alert) {
    display: grid;
    flex: none;
    place-items: center;
    width: 15px;
    height: 15px;
    border-radius: 50%;
    background: #f2b134;
    color: #2b2118;
    font-size: 0.65rem;
    font-weight: 800;
  }

  :global(.agent-alert[hidden]) {
    display: none;
  }

  .hud {
    position: absolute;
    top: 14px;
    left: 14px;
    z-index: 5;
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .stat {
    display: inline-flex;
    align-items: baseline;
    gap: 4px;
    padding: 6px 10px;
    border: 1px solid rgb(255 255 255 / 11%);
    border-radius: 999px;
    background: rgb(33 31 51 / 82%);
    box-shadow: 0 4px 14px rgb(20 16 30 / 16%);
    color: #e9e2d8;
    font-size: 0.68rem;
    line-height: 1;
    backdrop-filter: blur(6px);
  }

  .stat b {
    color: #fffaf3;
    font-size: 0.82rem;
  }

  .stat.warn[data-warn='true'] {
    border-color: rgb(228 87 46 / 55%);
    color: #ffb59c;
  }

  .mission {
    position: absolute;
    bottom: 18px;
    left: 16px;
    z-index: 5;
    width: min(340px, calc(100% - 32px));
    border: 1px solid rgb(255 255 255 / 10%);
    border-radius: 16px;
    background: rgb(30 27 46 / 94%);
    box-shadow: 0 12px 30px rgb(20 16 30 / 30%);
    color: #f7f0e5;
    backdrop-filter: blur(10px);
  }

  .mission summary {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 11px 14px;
    cursor: pointer;
    list-style: none;
  }

  .mission summary::-webkit-details-marker {
    display: none;
  }

  .eyebrow {
    margin: 0;
    color: #f2b134;
    font-size: 0.62rem;
    font-weight: 800;
    letter-spacing: 0.14em;
    text-transform: uppercase;
  }

  .summary-count {
    color: #b9b0ca;
    font-size: 0.68rem;
    font-weight: 600;
  }

  .mission-body {
    padding: 0 14px 12px;
  }

  .mission ul {
    display: grid;
    gap: 8px;
    margin: 0 0 10px;
    padding: 0;
    list-style: none;
  }

  .mission li {
    display: flex;
    align-items: center;
    gap: 7px;
    min-width: 0;
    color: #eee7dc;
    font-size: 0.74rem;
  }

  .mission-title {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .mission-who {
    flex: none;
    color: #aaa1bd;
    font-size: 0.66rem;
  }

  .dot {
    flex: none;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--dot, #a49bb8);
  }

  .mission-stats {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 6px;
    padding: 9px 0 8px;
    border-top: 1px solid rgb(255 255 255 / 8%);
  }

  .mission-stats span {
    display: flex;
    flex-direction: column;
    gap: 1px;
  }

  .mission-stats b {
    color: #fffaf3;
    font-size: 1rem;
  }

  .mission-stats small {
    color: #8f879f;
    font-size: 0.6rem;
  }

  .mission-link {
    display: inline-block;
    color: #ffb59c;
    font-size: 0.68rem;
    font-weight: 700;
    text-decoration: none;
  }

  .mission-link:hover,
  .mission-link:focus-visible {
    text-decoration: underline;
  }

  .empty {
    color: #8f879f;
  }

  .rooms {
    position: absolute;
    bottom: 16px;
    right: 16px;
    z-index: 5;
    display: none;
    gap: 6px;
  }

  .rooms button {
    min-height: 40px;
    padding: 0 12px;
    border: 1px solid rgb(255 255 255 / 12%);
    border-radius: 999px;
    background: rgb(33 31 51 / 82%);
    color: #d9d1e5;
    font-size: 0.72rem;
    font-weight: 700;
    cursor: pointer;
    backdrop-filter: blur(6px);
  }

  .rooms button[aria-pressed='true'] {
    border-color: #e4572e;
    background: #e4572e;
    color: #fffaf3;
  }

  .loading {
    position: absolute;
    inset: 0;
    z-index: 6;
    display: grid;
    place-items: center;
    margin: 0;
    background: rgb(169 206 126 / 70%);
    color: #2b2118;
    font-size: 0.85rem;
    font-weight: 700;
    pointer-events: none;
  }

  .fallback {
    display: grid;
    gap: 18px;
    padding: 22px 16px;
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
  }

  .fallback-room {
    padding: 14px;
    border: 1px solid var(--line);
    border-radius: 14px;
    background: var(--surface);
  }

  .fallback-room h3 {
    margin: 0 0 8px;
    font-size: 0.85rem;
  }

  .fallback-room ul {
    display: grid;
    gap: 7px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .fallback-room li {
    display: flex;
    align-items: center;
    gap: 7px;
    font-size: 0.8rem;
  }

  .fallback-room .name {
    font-weight: 700;
  }

  .fallback-room .state {
    margin-left: auto;
    color: var(--muted);
    font-size: 0.72rem;
  }

  .detail {
    display: grid;
    gap: 10px;
    margin: 0;
  }

  .detail .row {
    display: flex;
    justify-content: space-between;
    gap: 16px;
    font-size: 0.85rem;
  }

  .detail dt {
    color: var(--muted);
  }

  .detail dd {
    margin: 0;
    font-weight: 600;
    text-align: right;
  }

  @media (max-width: 767px) {
    .hud {
      top: 10px;
      left: 10px;
    }

    .stat {
      padding: 5px 8px;
    }

    .mission {
      bottom: 62px;
      left: 10px;
      width: calc(100% - 20px);
    }

    .mission summary {
      padding: 9px 12px;
    }

    .mission-body {
      max-height: 28dvh;
      overflow: auto;
    }

    .rooms {
      display: flex;
      right: 10px;
      bottom: 12px;
    }

    .frame {
      border-radius: 0;
    }
  }

  @media (min-width: 768px) {
    .office {
      height: calc(100dvh - 65px);
    }

    .rooms {
      display: none;
    }
  }
</style>
