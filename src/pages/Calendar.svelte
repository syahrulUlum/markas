<script lang="ts">
  import type { Snapshot } from '../../lib/types.ts'
  import { formatJakarta } from '../../lib/time.ts'
  import Badge from '../components/Badge.svelte'
  import { agendaDays, startOfWeekJakarta, weekDays } from '../lib/calendar.ts'
  import type { AgendaItem } from '../lib/calendar.ts'

  interface Props {
    snapshot: Snapshot
  }

  let { snapshot }: Props = $props()

  const mobileDays = $derived(agendaDays(snapshot.calendar, snapshot.tasks, new Date()))
  const filledDays = $derived(mobileDays.filter((entry) => entry.items.length > 0))

  const week = $derived.by(() => {
    const now = new Date()
    const weekMidday = `${startOfWeekJakarta(now)}T12:00:00+07:00`
    const itemsByDay = new Map(
      agendaDays(snapshot.calendar, snapshot.tasks, new Date(weekMidday)).map((entry) => [
        entry.day,
        entry.items,
      ]),
    )
    return weekDays(now).map((day) => ({ day, items: itemsByDay.get(day) ?? [] }))
  })

  const longDay = new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    timeZone: 'Asia/Jakarta',
  })
  const shortDay = new Intl.DateTimeFormat('id-ID', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'Asia/Jakarta',
  })

  function dayLabel(day: string, formatter: Intl.DateTimeFormat): string {
    return formatter.format(new Date(`${day}T12:00:00+07:00`))
  }

  function timeOf(iso: string): string {
    return formatJakarta(iso).slice(-5)
  }

  function badgeLabel(item: AgendaItem): string {
    return item.kind === 'event' ? 'Agenda' : 'Tenggat'
  }
</script>

{#snippet itemRow(item: AgendaItem)}
  <li class="item">
    <time datetime={item.at}>{timeOf(item.at)} WIB</time>
    <Badge label={badgeLabel(item)} tone={item.kind === 'event' ? 'neutral' : 'warn'} />
    <span class="title">{item.title}</span>
  </li>
{/snippet}

<section class="agenda" aria-label="Agenda tujuh hari">
  {#if filledDays.length === 0}
    <p class="empty">Tidak ada agenda</p>
  {:else}
    {#each filledDays as entry (entry.day)}
      <section class="day">
        <h2>{dayLabel(entry.day, longDay)}</h2>
        <ul class="items">
          {#each entry.items as item (item.kind + item.id)}
            {@render itemRow(item)}
          {/each}
        </ul>
      </section>
    {/each}
  {/if}
</section>

<section class="week" aria-label="Kalender minggu ini">
  {#each week as entry (entry.day)}
    <section class="column" aria-label={dayLabel(entry.day, longDay)}>
      <h2>{dayLabel(entry.day, shortDay)}</h2>
      {#if entry.items.length === 0}
        <p class="column-empty">—</p>
      {:else}
        <ul class="items">
          {#each entry.items as item (item.kind + item.id)}
            {@render itemRow(item)}
          {/each}
        </ul>
      {/if}
    </section>
  {/each}
</section>

<style>
  .empty {
    margin: 8px 0;
    color: var(--muted);
  }

  .agenda {
    display: grid;
    gap: 10px;
  }

  .agenda .day {
    padding: 12px 14px;
    border: 1px solid var(--line);
    border-radius: 14px;
    background: var(--surface);
    box-shadow: 0 3px 10px rgb(43 33 24 / 4%);
  }

  .day h2,
  .column h2 {
    margin: 0 0 6px;
    color: var(--muted);
    font-size: 0.8rem;
    font-weight: 600;
    letter-spacing: 0.02em;
  }

  .items {
    display: grid;
    gap: 4px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .item {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 8px;
    padding: 10px 0;
    border-bottom: 1px solid var(--line);
  }

  .item:last-child {
    border-bottom: 0;
  }

  .item time {
    flex: none;
    color: var(--muted);
    font-size: 0.8rem;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .title {
    flex: 1 1 12rem;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .week {
    display: none;
  }

  @media (min-width: 768px) {
    .agenda {
      display: none;
    }

    .week {
      display: grid;
      grid-template-columns: repeat(7, minmax(0, 1fr));
      gap: 12px;
      align-items: start;
    }

    .column {
      min-width: 0;
      padding: 10px;
      border: 1px solid var(--line);
      border-radius: 12px;
      background: var(--surface);
    }

    .column-empty {
      margin: 0;
      padding: 10px 0;
      color: var(--muted);
    }

    .item {
      padding: 8px 0;
    }
  }
</style>
