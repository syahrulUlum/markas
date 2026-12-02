<script lang="ts">
  import type { ActivityEvent, Snapshot } from '../../lib/types.ts'
  import { formatJakarta, jakartaDayKey } from '../../lib/time.ts'
  import { agentName } from '../lib/tasks.ts'

  interface Props {
    snapshot: Snapshot
  }

  let { snapshot }: Props = $props()

  interface DayGroup {
    day: string
    events: ActivityEvent[]
  }

  const days = $derived.by(() => {
    const groups: DayGroup[] = []
    for (const event of snapshot.events) {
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
</script>

{#if days.length === 0}
  <p class="empty">Belum ada aktivitas</p>
{:else}
  {#each days as group (group.day)}
    <section class="day">
      <h2>{dayLabel(group)}</h2>
      <ol class="events">
        {#each group.events as event (event.id)}
          <li class="event">
            <time datetime={event.createdAt}>{timeOf(event.createdAt)}</time>
            <div class="content">
              <span class="who">{event.agentId ? agentName(snapshot.agents, event.agentId) : 'Sistem'}</span>
              <p class="message">{event.message}</p>
            </div>
          </li>
        {/each}
      </ol>
    </section>
  {/each}
{/if}

<style>
  .empty {
    margin: 8px 0;
    color: var(--muted);
  }

  .day {
    padding: 12px 14px;
    border: 1px solid var(--line);
    border-radius: 14px;
    background: var(--surface);
    box-shadow: 0 3px 10px rgb(43 33 24 / 4%);
  }

  .day + .day {
    margin-top: 10px;
  }

  .day h2 {
    margin: 0 0 4px;
    color: var(--muted);
    font-size: 0.8rem;
    font-weight: 600;
    letter-spacing: 0.02em;
  }

  .events {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .event {
    display: grid;
    grid-template-columns: 3.5rem minmax(0, 1fr);
    gap: 10px;
    padding: 10px 0;
    border-bottom: 1px solid var(--line);
  }

  .event:last-child {
    border-bottom: 0;
  }

  time {
    color: var(--muted);
    font-size: 0.8rem;
    font-variant-numeric: tabular-nums;
  }

  .who {
    font-weight: 600;
    font-size: 0.85rem;
  }

  .message {
    margin: 2px 0 0;
    overflow-wrap: anywhere;
  }
</style>
