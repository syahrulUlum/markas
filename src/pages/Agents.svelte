<script lang="ts">
  import type { Agent, AgentStatus, Room, Snapshot, Task } from '../../lib/types.ts'
  import Badge from '../components/Badge.svelte'
  import BottomSheet from '../components/BottomSheet.svelte'
  import { relativeTime, statusLabel } from '../lib/format.ts'
  import { ROOMS } from '../scene/layout.ts'

  interface Props {
    snapshot: Snapshot
  }

  let { snapshot }: Props = $props()

  let roomFilter = $state<Room | 'all'>('all')
  let selectedId = $state<string | null>(null)
  const selected = $derived(snapshot.agents.find((agent) => agent.id === selectedId) ?? null)

  const orderedAgents = $derived(
    [...snapshot.agents]
      .filter((agent) =>
        roomFilter === 'all'
          ? true
          : roomFilter === 'markas'
            ? agent.isOrchestrator
            : agent.room === roomFilter && !agent.isOrchestrator,
      )
      .sort((a, b) => {
        if (a.isOrchestrator !== b.isOrchestrator) return a.isOrchestrator ? -1 : 1
        if (a.online !== b.online) return a.online ? -1 : 1
        return a.name.localeCompare(b.name)
      }),
  )

  function currentTask(agent: Agent): Task | undefined {
    return agent.currentTaskId
      ? snapshot.tasks.find((task) => task.id === agent.currentTaskId)
      : undefined
  }

  function taskStats(agentId: string): { open: number; done: number } {
    let open = 0
    let done = 0
    for (const task of snapshot.tasks) {
      if (task.assignee !== agentId) continue
      if (task.status === 'done') done++
      else open++
    }
    return { open, done }
  }

  function displayStatus(agent: Agent): AgentStatus {
    return agent.online ? agent.status : 'offline'
  }

  function lastSeen(agent: Agent): string {
    return agent.lastSeenAt ? relativeTime(agent.lastSeenAt) : 'Belum pernah'
  }

  function roomLabel(agent: Agent): string {
    if (agent.isOrchestrator) return 'Direksi'
    return ROOMS.find((entry) => entry.id === agent.room)?.label ?? agent.room
  }

  function roomColor(agent: Agent): string {
    if (agent.isOrchestrator) return '#f2b134'
    return ROOMS.find((entry) => entry.id === agent.room)?.rug ?? '#686077'
  }

  function statusTone(status: AgentStatus): 'good' | 'info' | 'warn' | 'danger' | 'neutral' {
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
</script>

{#if snapshot.agents.length === 0}
  <div class="empty-box">
    <p class="empty">Belum ada agen terdaftar.</p>
  </div>
{:else}
  <div class="room-bar" role="group" aria-label="Filter ruangan">
    <button
      type="button"
      class="room-pill"
      class:active={roomFilter === 'all'}
      aria-pressed={roomFilter === 'all'}
      onclick={() => (roomFilter = 'all')}
    >
      Semua ({snapshot.agents.length})
    </button>
    {#each ROOMS as room (room.id)}
      <button
        type="button"
        class="room-pill"
        class:active={roomFilter === room.id}
        aria-pressed={roomFilter === room.id}
        onclick={() => (roomFilter = room.id)}
      >
        <span class="room-dot" style={`--c:${room.rug}`}></span>
        {room.label}
      </button>
    {/each}
    {#if snapshot.agents.some((agent) => agent.isOrchestrator)}
      <button
        type="button"
        class="room-pill"
        class:active={roomFilter === 'markas'}
        aria-pressed={roomFilter === 'markas'}
        onclick={() => (roomFilter = 'markas')}
      >
        <span class="room-dot" style="--c:#f2b134"></span>
        Direksi
      </button>
    {/if}
  </div>

  <ul class="grid">
    {#each orderedAgents as agent (agent.id)}
      {@const status = displayStatus(agent)}
      {@const task = currentTask(agent)}
      {@const stats = taskStats(agent.id)}
      <li>
        <button
          type="button"
          class="card"
          data-offline={!agent.online}
          style={`--agent-c:${agent.color}`}
          aria-haspopup="dialog"
          onclick={() => (selectedId = agent.id)}
        >
          <span class="accent-bar" aria-hidden="true"></span>
          <div class="top">
            <span class="avatar" style={`--c:${agent.color}`}>
              {agent.name.slice(0, 1).toUpperCase()}
              <span
                class="presence"
                class:pulse={status === 'working' || status === 'reviewing'}
                data-status={status}
                aria-hidden="true"
              ></span>
            </span>

            <div class="identity">
              <div class="name-row">
                <span class="name">{agent.name}</span>
                {#if agent.isOrchestrator}
                  <Badge label="Orchestrator" tone="good" />
                {/if}
              </div>
              <span class="role">
                <span>{agent.role || 'Anggota tim'}</span>
                <span class="sep">·</span>
                <span class="room-tag">
                  <span class="room-dot sm" style={`--c:${roomColor(agent)}`}></span>
                  {roomLabel(agent)}
                </span>
              </span>
            </div>
          </div>

          <div class="task-box" class:idle={!task} class:blocked={task?.status === 'blocked'}>
            <div class="task-head">
              <span class="task-label">
                {task?.status === 'blocked'
                  ? 'Tugas terhambat'
                  : task?.status === 'done'
                    ? 'Tugas selesai'
                    : 'Tugas aktif'}
              </span>
              {#if task}
                <Badge
                  label={statusLabel(task.status)}
                  tone={task.status === 'blocked' ? 'danger' : task.status === 'review' ? 'info' : 'good'}
                />
              {/if}
            </div>
            <span class="task-title">{task?.title ?? 'Siap menerima tugas'}</span>
          </div>

          <div class="foot">
            <Badge label={statusLabel(status)} tone={statusTone(status)} />
            <span class="stats">{stats.open} terbuka · {stats.done} selesai</span>
            <span class="seen">{lastSeen(agent)}</span>
          </div>
        </button>
      </li>
    {/each}
  </ul>
{/if}

<BottomSheet
  open={selected !== null}
  title={selected?.name ?? ''}
  onclose={() => (selectedId = null)}
>
  {#if selected}
    <div class="sheet-hero">
      <span class="avatar lg" style={`--c:${selected.color}`}>
        {selected.name.slice(0, 1).toUpperCase()}
      </span>
      <div>
        <p class="sheet-role">{selected.role || 'Anggota tim'}</p>
        <div class="foot-badges">
          <Badge label={statusLabel(displayStatus(selected))} tone={statusTone(displayStatus(selected))} />
          <Badge label={roomLabel(selected)} tone="neutral" />
          {#if selected.isOrchestrator}
            <Badge label="Orchestrator" tone="good" />
          {/if}
        </div>
      </div>
    </div>
    <dl class="detail">
      <div class="row">
        <dt>Harness</dt>
        <dd>{selected.harness === 'unknown' ? 'Lokal' : selected.harness}</dd>
      </div>
      <div class="row">
        <dt>Tugas sekarang</dt>
        <dd>{currentTask(selected)?.title ?? 'Tanpa tugas'}</dd>
      </div>
      <div class="row">
        <dt>Terakhir dilihat</dt>
        <dd>{lastSeen(selected)}</dd>
      </div>
    </dl>
  {/if}
</BottomSheet>

<style>
  .empty-box {
    padding: 28px 16px;
    border: 1px dashed var(--line-strong);
    border-radius: 16px;
    background: rgb(255 255 255 / 55%);
    text-align: center;
  }

  .empty {
    margin: 0;
    color: var(--muted);
  }

  .room-bar {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-bottom: 16px;
  }

  .room-pill {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    min-height: 44px;
    padding: 0 13px;
    border: 1px solid var(--line);
    border-radius: 999px;
    background: var(--surface);
    box-shadow: var(--shadow-sm);
    color: var(--muted);
    font-size: 0.78rem;
    font-weight: 700;
    cursor: pointer;
    transition: border-color 0.15s ease, background-color 0.15s ease, color 0.15s ease;
  }

  .room-pill.active {
    border-color: var(--navy);
    background: var(--navy);
    color: #fffaf3;
  }

  .room-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--c);
  }

  .room-dot.sm {
    width: 6px;
    height: 6px;
  }

  .grid {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 14px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .card {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 12px;
    width: 100%;
    height: 100%;
    min-height: 44px;
    padding: 16px 16px 14px;
    border: 1px solid var(--line);
    border-radius: 18px;
    background: var(--surface);
    box-shadow: var(--shadow-sm);
    text-align: left;
    overflow: hidden;
    cursor: pointer;
    touch-action: manipulation;
    transition: transform 0.14s ease, border-color 0.15s ease, box-shadow 0.15s ease;
  }

  .card:hover {
    transform: translateY(-2px);
    border-color: var(--line-strong);
    box-shadow: var(--shadow-md);
  }

  .card[data-offline='true'] {
    opacity: 0.78;
  }

  .accent-bar {
    position: absolute;
    inset: 0 0 auto;
    height: 4px;
    background: var(--agent-c);
    opacity: 0.85;
  }

  .top {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-top: 2px;
  }

  .avatar {
    position: relative;
    display: grid;
    place-items: center;
    flex: none;
    width: 46px;
    height: 46px;
    border-radius: 15px;
    background: var(--c);
    color: #fffaf3;
    font-size: 1.15rem;
    font-weight: 800;
    box-shadow: 0 5px 14px rgb(27 23 41 / 14%);
  }

  .avatar.lg {
    width: 48px;
    height: 48px;
    font-size: 1.2rem;
  }

  .presence {
    position: absolute;
    right: -3px;
    bottom: -3px;
    width: 13px;
    height: 13px;
    border: 2.5px solid var(--surface);
    border-radius: 50%;
    background: #a99a88;
  }

  .presence[data-status='working'] {
    background: var(--teal);
  }

  .presence[data-status='reviewing'] {
    background: var(--blue);
  }

  .presence[data-status='idle'] {
    background: var(--amber);
  }

  .presence[data-status='blocked'] {
    background: var(--orange);
  }

  .presence.pulse {
    box-shadow: 0 0 0 3px rgb(42 157 143 / 24%);
  }

  .identity {
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
    flex: 1;
  }

  .name-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .name {
    font-size: 1.04rem;
    font-weight: 800;
    letter-spacing: -0.02em;
    text-transform: capitalize;
    overflow-wrap: anywhere;
  }

  .role {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 5px;
    color: var(--muted);
    font-size: 0.78rem;
    font-weight: 500;
  }

  .sep {
    opacity: 0.5;
  }

  .room-tag {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-weight: 600;
    color: var(--ink);
  }

  .task-box {
    display: flex;
    flex-direction: column;
    gap: 5px;
    padding: 11px 12px;
    border: 1px solid var(--line);
    border-radius: 12px;
    background: var(--surface-2);
  }

  .task-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .task-label {
    color: var(--muted);
    font-size: 0.75rem;
    font-weight: 800;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }

  .task-title {
    font-size: 0.85rem;
    font-weight: 700;
    line-height: 1.35;
    color: var(--ink);
    overflow-wrap: anywhere;
  }

  .task-box.idle .task-title {
    color: var(--muted);
    font-weight: 500;
  }

  .task-box.blocked {
    border-color: rgb(228 87 46 / 36%);
    background: #fff4f0;
  }

  .task-box.blocked .task-label {
    color: #b43c19;
  }

  .foot {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    margin-top: auto;
  }

  .stats {
    color: var(--muted);
    font-size: 0.78rem;
    font-weight: 600;
  }

  .seen {
    margin-left: auto;
    color: var(--muted);
    font-size: 0.78rem;
    font-weight: 500;
  }

  .sheet-hero {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-bottom: 16px;
    padding-bottom: 14px;
    border-bottom: 1px solid var(--line);
  }

  .sheet-role {
    margin: 0 0 6px;
    color: var(--muted);
    font-size: 0.85rem;
  }

  .foot-badges {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
  }

  .detail {
    display: grid;
    gap: 8px;
    margin: 0;
  }

  .row {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 6px 14px;
    padding: 10px 12px;
    border-radius: 10px;
    background: var(--surface-2);
    font-size: 0.84rem;
  }

  .row dt {
    color: var(--muted);
  }

  .row dd {
    margin: 0;
    font-weight: 600;
    text-align: right;
    overflow-wrap: anywhere;
  }

  @media (min-width: 768px) {
    .room-pill {
      min-height: 38px;
    }

    .grid {
      grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
      gap: 16px;
    }
  }
</style>
