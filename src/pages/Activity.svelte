<script lang="ts">
  import type { ActivityEvent, Snapshot } from '../../lib/types.ts'
  import { formatJakarta, jakartaDayKey } from '../../lib/time.ts'
  import Badge from '../components/Badge.svelte'
  import { agentName } from '../lib/tasks.ts'

  interface Props {
    snapshot: Snapshot
  }

  let { snapshot }: Props = $props()

  interface DayGroup {
    day: string
    events: ActivityEvent[]
  }

  const typeFilters = [
    { value: 'all', label: 'Semua' },
    { value: 'claim', label: 'Klaim' },
    { value: 'status', label: 'Status' },
    { value: 'assign', label: 'Tugas' },
    { value: 'note', label: 'Catatan' },
    { value: 'create', label: 'Baru' },
  ] as const

  let typeFilter = $state<string>('all')

  const filteredEvents = $derived(
    typeFilter === 'all'
      ? snapshot.events
      : snapshot.events.filter((event) => event.type === typeFilter),
  )

  const days = $derived.by(() => {
    const groups: DayGroup[] = []
    for (const event of filteredEvents) {
      const day = jakartaDayKey(event.createdAt)
      const last = groups.at(-1)
      if (last?.day === day) last.events.push(event)
      else groups.push({ day, events: [event] })
    }
    return groups
  })

  const dayLabel = (group: DayGroup): string => {
    const stamp = formatJakarta(group.events[0].createdAt)
    return stamp.slice(0, -6)
  }

  const timeOf = (iso: string): string => formatJakarta(iso).slice(-5)

  function agentColor(agentId: string | null): string | null {
    if (!agentId) return null
    return snapshot.agents.find((agent) => agent.id === agentId)?.color ?? '#9d95ab'
  }

  function taskTitle(taskId: string | null): string | null {
    if (!taskId) return null
    return snapshot.tasks.find((task) => task.id === taskId)?.title ?? null
  }

  function typeInfo(type: string): {
    label: string
    tone: 'neutral' | 'good' | 'warn' | 'info' | 'danger'
    bg: string
    fg: string
  } {
    switch (type) {
      case 'claim':
        return { label: 'Klaim', tone: 'good', bg: '#e3f7f2', fg: '#15665c' }
      case 'assign':
        return { label: 'Tugas', tone: 'info', bg: '#eaf1ff', fg: '#1c57b8' }
      case 'create':
        return { label: 'Baru', tone: 'info', bg: '#eaf1ff', fg: '#1c57b8' }
      case 'status':
        return { label: 'Status', tone: 'warn', bg: '#fef4db', fg: '#8c5a00' }
      case 'note':
        return { label: 'Catatan', tone: 'neutral', bg: '#f2edf9', fg: '#5a3d8a' }
      default:
        return { label: type, tone: 'neutral', bg: '#f4f1ea', fg: '#686077' }
    }
  }
</script>

<div class="feed">
  {#if snapshot.events.length > 0}
    <div class="filters" role="group" aria-label="Filter aktivitas">
      {#each typeFilters as item (item.value)}
        <button
          type="button"
          class="filter-pill"
          class:active={typeFilter === item.value}
          aria-pressed={typeFilter === item.value}
          onclick={() => (typeFilter = item.value)}
        >
          {item.label}
        </button>
      {/each}
    </div>
  {/if}

  {#if days.length === 0}
    <div class="empty-box">
      <p class="empty">Belum ada aktivitas pada filter ini.</p>
    </div>
  {:else}
    {#each days as group (group.day)}
      <section class="day">
        <header class="day-head">
          <h2>{dayLabel(group)}</h2>
          <span class="day-count">{group.events.length} catatan</span>
        </header>
        <ol class="events">
          {#each group.events as event (event.id)}
            {@const color = agentColor(event.agentId)}
            {@const who = event.agentId ? agentName(snapshot.agents, event.agentId) : 'Sistem'}
            {@const task = taskTitle(event.taskId)}
            {@const kind = typeInfo(event.type)}
            <li class="event">
              <div class="rail" aria-hidden="true">
                <span class="icon-node" style={`--bg:${kind.bg}; --fg:${kind.fg}`}>
                  {#if event.type === 'claim'}
                    <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                      <path d="m3.5 8.5 3 3 6-6.5" />
                    </svg>
                  {:else if event.type === 'status'}
                    <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                      <path d="M9 2 4 9h4l-1 5 5-7H8l1-5Z" />
                    </svg>
                  {:else if event.type === 'note'}
                    <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                      <path d="M3 3.5h10v7H6.5L3 13V3.5Z" />
                    </svg>
                  {:else}
                    <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
                      <path d="M8 3.5v9M3.5 8h9" />
                    </svg>
                  {/if}
                </span>
              </div>

              <div class="content">
                <div class="headline">
                  <span class="who">
                    {#if color}
                      <span class="who-av" style={`--c:${color}`}>{who.slice(0, 1).toUpperCase()}</span>
                    {/if}
                    {who}
                  </span>
                  <Badge label={kind.label} tone={kind.tone} />
                  {#if task}
                    <span class="task-pill">{task}</span>
                  {/if}
                  <time datetime={event.createdAt}>{timeOf(event.createdAt)} WIB</time>
                </div>
                <p class="message">{event.message}</p>
              </div>
            </li>
          {/each}
        </ol>
      </section>
    {/each}
  {/if}
</div>

<style>
  .feed {
    width: 100%;
  }

  .filters {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-bottom: 14px;
  }

  .filter-pill {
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

  @media (min-width: 768px) {
    .filter-pill {
      min-height: 38px;
    }
  }

  .filter-pill.active {
    border-color: var(--navy);
    background: var(--navy);
    color: #fffaf3;
  }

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

  .day {
    padding: 16px 18px;
    border: 1px solid var(--line);
    border-radius: 18px;
    background: var(--surface);
    box-shadow: var(--shadow-sm);
  }

  .day + .day {
    margin-top: 14px;
  }

  .day-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    margin: 0 0 14px;
    padding-bottom: 10px;
    border-bottom: 1px solid var(--line);
  }

  .day h2 {
    margin: 0;
    color: var(--ink);
    font-size: 0.92rem;
    font-weight: 800;
    letter-spacing: -0.01em;
  }

  .day-count {
    padding: 2px 9px;
    border-radius: 999px;
    background: var(--surface-2);
    color: var(--muted);
    font-size: 0.75rem;
    font-weight: 700;
  }

  .events {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .event {
    display: grid;
    grid-template-columns: 30px minmax(0, 1fr);
    gap: 12px;
    align-items: start;
  }

  .rail {
    position: relative;
    display: flex;
    justify-content: center;
    align-self: stretch;
  }

  .rail::after {
    content: '';
    position: absolute;
    top: 30px;
    bottom: -4px;
    width: 2px;
    background: var(--line);
  }

  .event:last-child .rail::after {
    display: none;
  }

  .icon-node {
    display: grid;
    place-items: center;
    width: 28px;
    height: 28px;
    border-radius: 999px;
    background: var(--bg);
    color: var(--fg);
    border: 2px solid var(--surface);
    box-shadow: 0 0 0 1px var(--line);
    z-index: 1;
  }

  .content {
    padding: 2px 0 18px;
    min-width: 0;
  }

  .event:last-child .content {
    padding-bottom: 2px;
  }

  .headline {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }

  .who {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-weight: 700;
    font-size: 0.86rem;
    text-transform: capitalize;
  }

  .who-av {
    display: grid;
    place-items: center;
    width: 19px;
    height: 19px;
    border-radius: 6px;
    background: var(--c);
    color: #fff;
    font-size: 0.62rem;
    font-weight: 800;
  }

  .task-pill {
    max-width: 100%;
    padding: 2px 8px;
    border-radius: 6px;
    background: var(--surface-2);
    color: var(--ink);
    font-size: 0.78rem;
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  time {
    margin-left: auto;
    color: var(--muted);
    font-size: 0.78rem;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .message {
    margin: 5px 0 0;
    color: var(--muted);
    font-size: 0.84rem;
    line-height: 1.45;
    overflow-wrap: anywhere;
  }
</style>
