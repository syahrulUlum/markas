<script lang="ts">
  import type { Agent, AgentStatus, Snapshot, Task } from '../../lib/types.ts'
  import Badge from '../components/Badge.svelte'
  import BottomSheet from '../components/BottomSheet.svelte'
  import { relativeTime, statusLabel } from '../lib/format.ts'

  interface Props {
    snapshot: Snapshot
  }

  let { snapshot }: Props = $props()

  let selectedId = $state<string | null>(null)
  const selected = $derived(snapshot.agents.find((agent) => agent.id === selectedId) ?? null)

  function currentTask(agent: Agent): Task | undefined {
    return agent.currentTaskId
      ? snapshot.tasks.find((task) => task.id === agent.currentTaskId)
      : undefined
  }

  function displayStatus(agent: Agent): AgentStatus {
    return agent.online ? agent.status : 'offline'
  }

  function lastSeen(agent: Agent): string {
    return agent.lastSeenAt ? relativeTime(agent.lastSeenAt) : 'Belum pernah'
  }
</script>

{#if snapshot.agents.length === 0}
  <p class="empty">Belum ada agen</p>
{:else}
  <ul class="grid">
    {#each snapshot.agents as agent (agent.id)}
      <li>
        <button
          type="button"
          class="card"
          aria-haspopup="dialog"
          onclick={() => (selectedId = agent.id)}
        >
          <span class="top">
            <span class="dot" data-status={displayStatus(agent)} aria-hidden="true"></span>
            <span class="name">{agent.name}</span>
            {#if agent.isOrchestrator}
              <Badge label="Orchestrator" tone="good" />
            {/if}
          </span>
          <span class="role">{agent.role}</span>
          <span class="task">{currentTask(agent)?.title ?? 'Tanpa tugas'}</span>
          <span class="meta">
            <span class="harness">{agent.harness === 'unknown' ? 'Lokal' : agent.harness}</span>
            <span class="status">{statusLabel(displayStatus(agent))}</span>
          </span>
          <span class="seen">Terakhir dilihat {lastSeen(agent)}</span>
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
    <dl class="detail">
      <div class="row">
        <dt>Peran</dt>
        <dd>{selected.role}</dd>
      </div>
      <div class="row">
        <dt>Harness</dt>
        <dd>{selected.harness === 'unknown' ? 'Lokal' : selected.harness}</dd>
      </div>
      <div class="row">
        <dt>Tugas</dt>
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
  .empty {
    margin: 8px 0;
    color: var(--muted);
  }

  .grid {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 10px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .card {
    display: flex;
    flex-direction: column;
    gap: 6px;
    width: 100%;
    min-height: 44px;
    padding: 14px;
    border: 1px solid var(--line);
    border-radius: 12px;
    background: var(--surface);
    text-align: left;
    cursor: pointer;
    touch-action: manipulation;
  }

  .card:hover {
    border-color: var(--orange);
  }

  .top {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
  }

  .top :global(.badge) {
    margin-left: auto;
  }

  .dot {
    flex: none;
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: var(--muted);
  }

  .dot[data-status='working'] {
    background: var(--teal);
  }

  .dot[data-status='reviewing'] {
    background: var(--blue);
  }

  .dot[data-status='idle'] {
    background: var(--amber);
  }

  .dot[data-status='blocked'] {
    background: var(--orange);
  }

  .dot[data-status='offline'] {
    background: #a99a88;
  }

  .name {
    font-weight: 600;
    overflow-wrap: anywhere;
  }

  .role {
    color: var(--muted);
    font-size: 0.85rem;
  }

  .task {
    overflow-wrap: anywhere;
  }

  .meta {
    display: flex;
    justify-content: space-between;
    gap: 8px;
    margin-top: 4px;
    color: var(--muted);
    font-size: 0.75rem;
  }

  .status {
    font-weight: 600;
    white-space: nowrap;
  }

  .seen {
    color: var(--muted);
    font-size: 0.75rem;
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
    .grid {
      grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
      gap: 16px;
    }
  }
</style>
