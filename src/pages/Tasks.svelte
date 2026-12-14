<script lang="ts">
  import type { Agent, Snapshot, Task, TaskStatus } from '../../lib/types.ts'
  import { formatJakarta } from '../../lib/time.ts'
  import Badge from '../components/Badge.svelte'
  import BottomSheet from '../components/BottomSheet.svelte'
  import { statusLabel } from '../lib/format.ts'
  import { agentName, dependencyNames, openDependencyNames, tasksByStatus } from '../lib/tasks.ts'

  interface Props {
    snapshot: Snapshot
  }

  let { snapshot }: Props = $props()

  const filters: Array<{ value: TaskStatus | 'all'; label: string }> = [
    { value: 'all', label: 'Semua' },
    { value: 'todo', label: 'Antre' },
    { value: 'doing', label: 'Dikerjakan' },
    { value: 'review', label: 'Review' },
    { value: 'blocked', label: 'Terhambat' },
    { value: 'done', label: 'Selesai' },
  ]

  const columns: Array<{ status: TaskStatus; color: string; tint: string }> = [
    { status: 'todo', color: '#787186', tint: '#f3f1f6' },
    { status: 'doing', color: '#2a9d8f', tint: '#e7f6f3' },
    { status: 'review', color: '#3a86ff', tint: '#ebf2ff' },
    { status: 'blocked', color: '#e4572e', tint: '#fdeee9' },
    { status: 'done', color: '#4d8b55', tint: '#ebf5ec' },
  ]

  let filter = $state<TaskStatus | 'all'>('all')
  let agentFilter = $state<string | 'all'>('all')
  let selectedId = $state<string | null>(null)

  const assignees = $derived.by(() => {
    const ids = new Set(snapshot.tasks.map((t) => t.assignee).filter((x): x is string => x !== null))
    return snapshot.agents
      .filter((agent) => ids.has(agent.id))
      .sort((a, b) => a.name.localeCompare(b.name))
  })

  const filteredByAgent = $derived(
    agentFilter === 'all'
      ? snapshot.tasks
      : snapshot.tasks.filter((task) => task.assignee === agentFilter),
  )

  const visible = $derived(
    filter === 'all' ? filteredByAgent : tasksByStatus(filteredByAgent, filter),
  )
  const grouped = $derived(
    columns.map((col) => ({ ...col, tasks: tasksByStatus(filteredByAgent, col.status) })),
  )
  const selected = $derived(snapshot.tasks.find((task) => task.id === selectedId) ?? null)

  function countFor(status: TaskStatus | 'all'): number {
    return status === 'all'
      ? filteredByAgent.length
      : tasksByStatus(filteredByAgent, status).length
  }

  function overdue(task: Task): boolean {
    return task.status !== 'done' && task.dueAt !== null && new Date(task.dueAt).getTime() < Date.now()
  }

  function priority(task: Task): string {
    return task.priority > 0 ? `P${task.priority}` : '-'
  }

  function findAgent(assignee: string | null): Agent | undefined {
    return assignee ? snapshot.agents.find((agent) => agent.id === assignee) : undefined
  }

  function assigneeColor(assignee: string | null): string {
    return findAgent(assignee)?.color ?? '#9d95ab'
  }

  function statusTone(status: TaskStatus): 'neutral' | 'info' | 'good' | 'danger' {
    switch (status) {
      case 'doing':
        return 'good'
      case 'review':
        return 'info'
      case 'blocked':
        return 'danger'
      default:
        return 'neutral'
    }
  }
</script>

{#snippet taskCard(task: Task, showStatus: boolean)}
  {@const waiting = openDependencyNames(task, snapshot.tasks)}
  {@const owner = findAgent(task.assignee)}
  <li>
    <button
      type="button"
      class="card"
      data-overdue={overdue(task)}
      data-status={task.status}
      aria-haspopup="dialog"
      onclick={() => (selectedId = task.id)}
    >
      <div class="card-top">
        {#if task.priority > 0}
          <span class="priority" data-level={Math.min(task.priority, 3)}>
            <svg viewBox="0 0 12 12" width="11" height="11" fill="currentColor" aria-hidden="true">
              <rect x="1" y="7" width="2.5" height="4" rx="0.8" />
              <rect x="4.8" y="4.5" width="2.5" height="6.5" rx="0.8" opacity={task.priority >= 2 ? 1 : 0.28} />
              <rect x="8.5" y="2" width="2.5" height="9" rx="0.8" opacity={task.priority >= 3 ? 1 : 0.28} />
            </svg>
            P{task.priority}
          </span>
        {/if}
        {#if showStatus}
          <Badge label={statusLabel(task.status)} tone={statusTone(task.status)} />
        {/if}
      </div>

      <span class="title">{task.title}</span>

      {#if waiting.length > 0}
        <div class="badges">
          {#each waiting as name}
            <Badge label={`Menunggu ${name}`} tone="warn" />
          {/each}
        </div>
      {/if}

      <div class="meta">
        <span class="who">
          <span class="who-avatar" style={`--c:${assigneeColor(task.assignee)}`}>
            {(owner?.name ?? '?').slice(0, 1).toUpperCase()}
          </span>
          {agentName(snapshot.agents, task.assignee)}
        </span>
        {#if task.dueAt}
          <span class="due">
            <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
              <rect x="2.5" y="3.5" width="11" height="10" rx="2" />
              <path d="M5.5 2v2.5M10.5 2v2.5M2.5 7h11" />
            </svg>
            <time datetime={task.dueAt}>{formatJakarta(task.dueAt)}</time>
          </span>
        {/if}
      </div>
    </button>
  </li>
{/snippet}

{#if snapshot.tasks.length === 0}
  <div class="empty-box">
    <p class="empty">Belum ada tugas di papan kerja.</p>
  </div>
{:else}
  {#if assignees.length > 1}
    <div class="toolbar" role="group" aria-label="Filter agen">
      <button
        type="button"
        class="agent-chip"
        class:active={agentFilter === 'all'}
        aria-pressed={agentFilter === 'all'}
        onclick={() => (agentFilter = 'all')}
      >
        Semua agen
      </button>
      {#each assignees as agent (agent.id)}
        <button
          type="button"
          class="agent-chip"
          class:active={agentFilter === agent.id}
          aria-pressed={agentFilter === agent.id}
          onclick={() => (agentFilter = agentFilter === agent.id ? 'all' : agent.id)}
        >
          <span class="mini-av" style={`--c:${agent.color}`}>{agent.name.slice(0, 1).toUpperCase()}</span>
          <span class="agent-chip-name">{agent.name}</span>
        </button>
      {/each}
    </div>
  {/if}

  <div class="chips" role="group" aria-label="Filter status">
    {#each filters as item (item.value)}
      <button
        type="button"
        class="chip"
        class:active={filter === item.value}
        aria-pressed={filter === item.value}
        onclick={() => (filter = item.value)}
      >
        <span>{item.label}</span>
        <span class="chip-count">{countFor(item.value)}</span>
      </button>
    {/each}
  </div>

  {#if visible.length === 0}
    <div class="empty-box" class:mobile-only={filteredByAgent.length > 0}>
      <p class="empty">Tidak ada tugas yang cocok dengan filter ini.</p>
    </div>
  {/if}

  {#if visible.length > 0}
    <ul class="list">
      {#each visible as task (task.id)}
        {@render taskCard(task, filter === 'all')}
      {/each}
    </ul>
  {/if}

  {#if filteredByAgent.length > 0}
    <div class="kanban">
      {#each grouped as column (column.status)}
        <section class="column" aria-label={statusLabel(column.status)}>
          <header class="column-head" style={`--col:${column.color}; --tint:${column.tint}`}>
            <span class="column-title">
              <span class="column-dot"></span>
              <h2>{statusLabel(column.status)}</h2>
            </span>
            <span class="column-count">{column.tasks.length}</span>
          </header>
          {#if column.tasks.length === 0}
            <p class="column-empty">Kosong</p>
          {:else}
            <ul class="cards">
              {#each column.tasks as task (task.id)}
                {@render taskCard(task, false)}
              {/each}
            </ul>
          {/if}
        </section>
      {/each}
    </div>
  {/if}
{/if}

<BottomSheet
  open={selected !== null}
  title={selected?.title ?? ''}
  onclose={() => (selectedId = null)}
>
  {#if selected}
    {#if selected.description}
      <p class="sheet-desc">{selected.description}</p>
    {/if}
    <dl class="detail">
      <div class="row">
        <dt>Status</dt>
        <dd><Badge label={statusLabel(selected.status)} tone={statusTone(selected.status)} /></dd>
      </div>
      <div class="row">
        <dt>Agen</dt>
        <dd class="agent-cell">
          <span class="who-avatar" style={`--c:${assigneeColor(selected.assignee)}`}>
            {agentName(snapshot.agents, selected.assignee).slice(0, 1).toUpperCase()}
          </span>
          {agentName(snapshot.agents, selected.assignee)}
        </dd>
      </div>
      <div class="row">
        <dt>Prioritas</dt>
        <dd>{priority(selected)}</dd>
      </div>
      <div class="row">
        <dt>Tenggat</dt>
        <dd>{selected.dueAt ? `${formatJakarta(selected.dueAt)} WIB` : '-'}</dd>
      </div>
      <div class="row">
        <dt>Dependensi</dt>
        <dd>{dependencyNames(selected, snapshot.tasks).join(', ') || 'Tidak ada'}</dd>
      </div>
      <div class="row">
        <dt>Diperbarui</dt>
        <dd>{formatJakarta(selected.updatedAt)} WIB</dd>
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
    font-size: 0.9rem;
  }

  .toolbar {
    display: flex;
    flex-wrap: nowrap;
    gap: 8px;
    margin-bottom: 14px;
    padding-bottom: 4px;
    overflow-x: auto;
    scrollbar-width: none;
    -webkit-overflow-scrolling: touch;
  }

  .toolbar::-webkit-scrollbar {
    display: none;
  }

  .agent-chip {
    display: inline-flex;
    flex: none;
    align-items: center;
    gap: 7px;
    min-height: 44px;
    padding: 4px 12px 4px 8px;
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

  .agent-chip:first-child {
    padding-left: 12px;
  }

  .agent-chip:hover {
    border-color: var(--line-strong);
    color: var(--ink);
  }

  .agent-chip.active {
    border-color: var(--navy);
    background: var(--navy);
    color: #fffaf3;
  }

  .mini-av {
    display: grid;
    place-items: center;
    width: 22px;
    height: 22px;
    border-radius: 50%;
    background: var(--c);
    color: #fff;
    font-size: 0.68rem;
    font-weight: 800;
  }

  .agent-chip-name {
    text-transform: capitalize;
  }

  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-bottom: 14px;
  }

  .chip {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 44px;
    padding: 0 13px;
    border: 1px solid var(--line);
    border-radius: 999px;
    background: var(--surface);
    box-shadow: var(--shadow-sm);
    color: var(--muted);
    font-size: 0.82rem;
    font-weight: 700;
    touch-action: manipulation;
    cursor: pointer;
  }

  .chip-count {
    padding: 1px 6px;
    border-radius: 999px;
    background: var(--surface-2);
    color: var(--muted);
    font-size: 0.75rem;
    font-variant-numeric: tabular-nums;
  }

  .chip.active {
    border-color: var(--orange);
    background: var(--orange);
    color: #fffaf3;
  }

  .chip.active .chip-count {
    background: rgb(255 255 255 / 22%);
    color: #fffaf3;
  }

  .list,
  .cards {
    display: grid;
    gap: 10px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .card {
    display: flex;
    flex-direction: column;
    gap: 10px;
    width: 100%;
    min-height: 44px;
    padding: 14px;
    border: 1px solid var(--line);
    border-radius: 14px;
    background: var(--surface);
    box-shadow: var(--shadow-sm);
    text-align: left;
    touch-action: manipulation;
    cursor: pointer;
    transition: transform 0.14s ease, border-color 0.15s ease, box-shadow 0.15s ease;
  }

  .card:hover {
    transform: translateY(-2px);
    border-color: var(--line-strong);
    box-shadow: var(--shadow-md);
  }

  .card[data-status='blocked'] {
    border-color: rgb(228 87 46 / 35%);
    background: linear-gradient(180deg, #fff8f6 0%, #ffffff 42%);
    box-shadow: inset 3px 0 0 var(--orange), var(--shadow-sm);
  }

  .card[data-status='done'] {
    opacity: 0.76;
  }

  .card[data-overdue='true'] .due {
    color: #b43c19;
    background: #fdeae4;
  }

  .card-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
  }

  .card-top:empty {
    display: none;
  }

  .title {
    font-size: 0.92rem;
    font-weight: 700;
    line-height: 1.38;
    color: var(--ink);
    overflow-wrap: anywhere;
  }

  .priority {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 2px 7px;
    border-radius: 6px;
    background: var(--surface-2);
    color: var(--muted);
    font-size: 0.75rem;
    font-weight: 800;
    line-height: 1.3;
  }

  .priority[data-level='3'] {
    background: #fdeae4;
    color: #b0300e;
  }

  .priority[data-level='2'] {
    background: #fef4db;
    color: #8c5a00;
  }

  .badges {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
  }

  .badges :global(.badge) {
    max-width: 100%;
    white-space: normal;
  }

  .meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 6px 8px;
    padding-top: 9px;
    border-top: 1px solid var(--surface-2);
    color: var(--muted);
    font-size: 0.78rem;
  }

  .who {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-weight: 600;
    color: var(--ink);
    text-transform: capitalize;
  }

  .who-avatar {
    display: grid;
    place-items: center;
    flex: none;
    width: 20px;
    height: 20px;
    border-radius: 6px;
    background: var(--c);
    color: #fff;
    font-size: 0.64rem;
    font-weight: 800;
  }

  .due {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 2px 7px;
    border-radius: 6px;
    background: var(--surface-2);
    color: var(--muted);
    font-size: 0.75rem;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }

  .kanban {
    display: none;
  }

  .sheet-desc {
    margin: 0 0 14px;
    padding: 12px 14px;
    border-radius: 12px;
    background: var(--surface-2);
    font-size: 0.88rem;
    line-height: 1.45;
  }

  .detail {
    display: grid;
    gap: 8px;
    margin: 0;
  }

  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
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

  .agent-cell {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    text-transform: capitalize;
  }

  @media (min-width: 640px) and (max-width: 767px) {
    .list {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px;
    }
  }

  @media (min-width: 768px) {
    .chips,
    .list,
    .mobile-only {
      display: none;
    }

    .agent-chip {
      min-height: 38px;
    }

    .kanban {
      display: flex;
      gap: 14px;
      align-items: flex-start;
      overflow-x: auto;
      scroll-snap-type: x mandatory;
      padding-bottom: 10px;
      scrollbar-width: thin;
      scrollbar-color: rgb(27 23 41 / 18%) transparent;
    }

    .column {
      display: flex;
      flex-direction: column;
      flex: 0 0 268px;
      min-width: 0;
      padding: 11px;
      border: 1px solid rgb(27 23 41 / 9%);
      border-radius: 16px;
      background: #e6e8ec;
      scroll-snap-align: start;
    }

    .column-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin: 0 0 11px;
      padding: 8px 11px;
      border: 1px solid rgb(27 23 41 / 7%);
      border-radius: 11px;
      background: var(--tint);
    }

    .column-title {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      min-width: 0;
    }

    .column-dot {
      flex: none;
      width: 9px;
      height: 9px;
      border-radius: 50%;
      background: var(--col);
    }

    .column h2 {
      margin: 0;
      color: var(--ink);
      font-size: 0.82rem;
      font-weight: 800;
      letter-spacing: -0.01em;
    }

    .column-count {
      padding: 2px 8px;
      border-radius: 999px;
      background: var(--surface);
      color: var(--ink);
      font-size: 0.68rem;
      font-weight: 800;
      font-variant-numeric: tabular-nums;
      box-shadow: 0 1px 2px rgb(27 23 41 / 6%);
    }

    .column-empty {
      display: grid;
      place-items: center;
      min-height: 76px;
      margin: 0;
      border: 1px dashed rgb(27 23 41 / 14%);
      border-radius: 12px;
      background: rgb(255 255 255 / 45%);
      color: var(--muted);
      font-size: 0.76rem;
      font-weight: 600;
    }

    .card {
      padding: 13px;
    }
  }

  @media (min-width: 1200px) {
    .kanban {
      display: grid;
      grid-template-columns: repeat(5, minmax(0, 1fr));
      gap: 14px;
      align-items: start;
      overflow-x: visible;
      padding-bottom: 0;
    }

    .column {
      flex: initial;
    }
  }
</style>
