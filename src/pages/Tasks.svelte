<script lang="ts">
  import type { Snapshot, Task, TaskStatus } from '../../lib/types.ts'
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

  const columns: TaskStatus[] = ['todo', 'doing', 'review', 'blocked', 'done']

  let filter = $state<TaskStatus | 'all'>('all')
  let selectedId = $state<string | null>(null)

  const visible = $derived(filter === 'all' ? snapshot.tasks : tasksByStatus(snapshot.tasks, filter))
  const grouped = $derived(
    columns.map((status) => ({ status, tasks: tasksByStatus(snapshot.tasks, status) })),
  )
  const selected = $derived(snapshot.tasks.find((task) => task.id === selectedId) ?? null)

  function overdue(task: Task): boolean {
    return task.status !== 'done' && task.dueAt !== null && new Date(task.dueAt).getTime() < Date.now()
  }

  function priority(task: Task): string {
    return task.priority > 0 ? `P${task.priority}` : '—'
  }
</script>

{#snippet taskCard(task: Task)}
  {@const waiting = openDependencyNames(task, snapshot.tasks)}
  <li>
    <button
      type="button"
      class="card"
      data-overdue={overdue(task)}
      aria-haspopup="dialog"
      onclick={() => (selectedId = task.id)}
    >
      <span class="title">{task.title}</span>
      <span class="meta">
        <span>{agentName(snapshot.agents, task.assignee)}</span>
        {#if task.dueAt}
          <time datetime={task.dueAt}>{formatJakarta(task.dueAt)}</time>
        {/if}
        {#if task.priority > 0}
          <span class="priority">P{task.priority}</span>
        {/if}
      </span>
      {#if waiting.length > 0}
        <span class="deps">
          {#each waiting as name}
            <Badge label={`Menunggu ${name}`} tone="warn" />
          {/each}
        </span>
      {/if}
    </button>
  </li>
{/snippet}

{#if snapshot.tasks.length === 0}
  <p class="empty">Belum ada tugas</p>
{:else}
  <div class="chips" role="group" aria-label="Filter status">
    {#each filters as item (item.value)}
      <button
        type="button"
        class="chip"
        class:active={filter === item.value}
        aria-pressed={filter === item.value}
        onclick={() => (filter = item.value)}
      >
        {item.label}
      </button>
    {/each}
  </div>

  {#if visible.length === 0}
    <p class="empty filtered-empty">Belum ada tugas</p>
  {:else}
    <ul class="list">
      {#each visible as task (task.id)}
        {@render taskCard(task)}
      {/each}
    </ul>
  {/if}

  <div class="kanban">
    {#each grouped as column (column.status)}
      <section class="column" aria-label={statusLabel(column.status)}>
        <h2>{statusLabel(column.status)}</h2>
        {#if column.tasks.length === 0}
          <p class="column-empty">—</p>
        {:else}
          <ul class="cards">
            {#each column.tasks as task (task.id)}
              {@render taskCard(task)}
            {/each}
          </ul>
        {/if}
      </section>
    {/each}
  </div>
{/if}

<BottomSheet
  open={selected !== null}
  title={selected?.title ?? ''}
  onclose={() => (selectedId = null)}
>
  {#if selected}
    <dl class="detail">
      <div class="row">
        <dt>Deskripsi</dt>
        <dd>{selected.description || 'Tidak ada deskripsi'}</dd>
      </div>
      <div class="row">
        <dt>Status</dt>
        <dd>{statusLabel(selected.status)}</dd>
      </div>
      <div class="row">
        <dt>Agen</dt>
        <dd>{agentName(snapshot.agents, selected.assignee)}</dd>
      </div>
      <div class="row">
        <dt>Prioritas</dt>
        <dd>{priority(selected)}</dd>
      </div>
      <div class="row">
        <dt>Tenggat</dt>
        <dd>{selected.dueAt ? formatJakarta(selected.dueAt) : '—'}</dd>
      </div>
      <div class="row">
        <dt>Dependensi</dt>
        <dd>{dependencyNames(selected, snapshot.tasks).join(', ') || 'Tidak ada'}</dd>
      </div>
      <div class="row">
        <dt>Dibuat</dt>
        <dd>{formatJakarta(selected.createdAt)}</dd>
      </div>
      <div class="row">
        <dt>Diperbarui</dt>
        <dd>{formatJakarta(selected.updatedAt)}</dd>
      </div>
    </dl>
  {/if}
</BottomSheet>

<style>
  .empty {
    margin: 8px 0;
    color: var(--muted);
  }

  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-bottom: 14px;
  }

  .chip {
    min-height: 44px;
    padding: 0 14px;
    border: 1px solid var(--line);
    border-radius: 999px;
    background: var(--surface);
    color: var(--muted);
    font-size: 0.85rem;
    font-weight: 600;
    touch-action: manipulation;
    cursor: pointer;
  }

  .chip.active {
    border-color: var(--orange);
    background: var(--orange);
    color: #fff;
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
    gap: 8px;
    width: 100%;
    min-height: 44px;
    padding: 14px;
    border: 1px solid var(--line);
    border-radius: 12px;
    background: var(--surface);
    text-align: left;
    touch-action: manipulation;
    cursor: pointer;
  }

  .card:hover {
    border-color: var(--orange);
  }

  .card[data-overdue='true'] {
    border-color: var(--orange);
  }

  .card[data-overdue='true'] time {
    color: var(--orange);
    font-weight: 600;
  }

  .title {
    font-weight: 600;
    overflow-wrap: anywhere;
  }

  .meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 10px;
    color: var(--muted);
    font-size: 0.75rem;
  }

  .meta time {
    font-variant-numeric: tabular-nums;
  }

  .priority {
    color: var(--ink);
    font-weight: 700;
  }

  .deps {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }

  .deps :global(.badge) {
    max-width: 100%;
    white-space: normal;
  }

  .kanban {
    display: none;
  }

  .detail {
    display: flex;
    flex-direction: column;
    gap: 12px;
    margin: 0;
  }

  .row dt {
    color: var(--muted);
    font-size: 0.75rem;
  }

  .row dd {
    margin: 2px 0 0;
    overflow-wrap: anywhere;
  }

  @media (min-width: 768px) {
    .chips,
    .list {
      display: none;
    }

    .filtered-empty {
      display: none;
    }

    .kanban {
      display: grid;
      grid-template-columns: repeat(5, minmax(0, 1fr));
      gap: 12px;
      align-items: start;
    }

    .column {
      min-width: 0;
    }

    .column h2 {
      margin: 0 0 8px;
      color: var(--muted);
      font-size: 0.8rem;
      font-weight: 600;
      letter-spacing: 0.02em;
    }

    .column-empty {
      margin: 0;
      color: var(--muted);
    }

    .card {
      padding: 12px;
    }
  }
</style>
