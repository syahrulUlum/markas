<script lang="ts">
  import type { Agent, CalendarEvent, Snapshot, Task } from '../../lib/types.ts'
  import { formatJakarta, jakartaDayKey } from '../../lib/time.ts'
  import Badge from '../components/Badge.svelte'
  import BottomSheet from '../components/BottomSheet.svelte'
  import { agendaDays, overdueTasks, weekHeading } from '../lib/calendar.ts'
  import type { AgendaItem } from '../lib/calendar.ts'
  import { statusLabel } from '../lib/format.ts'

  interface Props {
    snapshot: Snapshot
  }

  let { snapshot }: Props = $props()

  let kindFilter = $state<'all' | 'event' | 'due'>('all')
  let selected = $state<AgendaItem | null>(null)

  const todayKey = $derived(jakartaDayKey(snapshot.fetchedAt))
  const days = $derived(agendaDays(snapshot.calendar, snapshot.tasks, new Date(snapshot.fetchedAt)))
  const week = $derived(
    days.map((entry) => ({
      day: entry.day,
      items:
        kindFilter === 'all'
          ? entry.items
          : entry.items.filter((item) => item.kind === kindFilter),
    })),
  )
  const filteredMobileDays = $derived(week.filter((entry) => entry.items.length > 0))
  const overdue = $derived(overdueTasks(snapshot.tasks, new Date(snapshot.fetchedAt)))

  const longDay = new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    timeZone: 'Asia/Jakarta',
  })
  const weekdayFmt = new Intl.DateTimeFormat('id-ID', {
    weekday: 'short',
    timeZone: 'Asia/Jakarta',
  })
  const monthFmt = new Intl.DateTimeFormat('id-ID', {
    month: 'short',
    timeZone: 'Asia/Jakarta',
  })

  const heading = $derived(weekHeading(week.map((entry) => entry.day)))

  function dayNum(day: string): string {
    return String(Number(day.slice(-2)))
  }

  function weekdayShort(day: string): string {
    return weekdayFmt.format(new Date(`${day}T12:00:00+07:00`))
  }

  function monthShort(day: string): string {
    return monthFmt.format(new Date(`${day}T12:00:00+07:00`))
  }

  function longLabel(day: string): string {
    return longDay.format(new Date(`${day}T12:00:00+07:00`))
  }

  function timeOf(iso: string): string {
    return formatJakarta(iso).slice(-5)
  }

  function findEvent(id: string): CalendarEvent | undefined {
    return snapshot.calendar.find((entry) => entry.id === id)
  }

  function findTask(id: string): Task | undefined {
    return snapshot.tasks.find((entry) => entry.id === id)
  }

  function itemAgent(item: AgendaItem): Agent | undefined {
    const agentId =
      item.kind === 'event' ? findEvent(item.id)?.agentId : findTask(item.id)?.assignee
    return agentId ? snapshot.agents.find((agent) => agent.id === agentId) : undefined
  }

  const selectedEvent = $derived(selected?.kind === 'event' ? findEvent(selected.id) ?? null : null)
  const selectedTask = $derived(selected?.kind === 'due' ? findTask(selected.id) ?? null : null)
  const selectedAgent = $derived(selected ? itemAgent(selected) ?? null : null)
</script>

{#snippet itemTile(item: AgendaItem)}
  {@const agent = itemAgent(item)}
  {@const eventKind = item.kind === 'event' ? findEvent(item.id)?.kind : null}
  <li>
    <button
      type="button"
      class="item"
      data-kind={item.kind}
      aria-haspopup="dialog"
      onclick={() => (selected = item)}
    >
      <div class="item-top">
        <span class="item-time">{timeOf(item.at)} WIB</span>
        <span class="item-kind">
          {item.kind === 'event'
            ? eventKind && eventKind !== 'event'
              ? eventKind
              : 'Agenda'
            : 'Tenggat'}
        </span>
      </div>
      <span class="title">{item.title}</span>
      {#if agent}
        <span class="item-who">
          <span class="who-av" style={`--c:${agent.color}`}>{agent.name.slice(0, 1).toUpperCase()}</span>
          {agent.name}
        </span>
      {/if}
    </button>
  </li>
{/snippet}

<div class="cal-toolbar">
  <span class="week-range">{heading}</span>
  <div class="cal-filters" role="group" aria-label="Filter jenis jadwal">
    <button
      type="button"
      class="filter-btn"
      class:active={kindFilter === 'all'}
      aria-pressed={kindFilter === 'all'}
      onclick={() => (kindFilter = 'all')}
    >
      Semua
    </button>
    <button
      type="button"
      class="filter-btn"
      class:active={kindFilter === 'event'}
      aria-pressed={kindFilter === 'event'}
      onclick={() => (kindFilter = 'event')}
    >
      <span class="legend-dot event"></span>
      Agenda
    </button>
    <button
      type="button"
      class="filter-btn"
      class:active={kindFilter === 'due'}
      aria-pressed={kindFilter === 'due'}
      onclick={() => (kindFilter = 'due')}
    >
      <span class="legend-dot due"></span>
      Tenggat
    </button>
  </div>
</div>

{#if overdue.length > 0}
  <section class="overdue" aria-label="Tugas terlambat">
    <header class="overdue-head">
      <h2>Terlambat</h2>
      <span class="overdue-count">{overdue.length}</span>
    </header>
    <ul class="overdue-items">
      {#each overdue as task (task.id)}
        {@const owner = task.assignee
          ? snapshot.agents.find((agent) => agent.id === task.assignee)
          : undefined}
        <li>
          <button
            type="button"
            class="overdue-item"
            aria-haspopup="dialog"
            onclick={() =>
              (selected = { kind: 'due', id: task.id, title: task.title, at: task.dueAt ?? '' })}
          >
            <span class="overdue-title">{task.title}</span>
            <span class="overdue-meta">
              <span class="overdue-date">{formatJakarta(task.dueAt ?? '')} WIB</span>
              {#if owner}
                <span class="overdue-agent">
                  <span class="who-av" style={`--c:${owner.color}`}>
                    {owner.name.slice(0, 1).toUpperCase()}
                  </span>
                  {owner.name}
                </span>
              {/if}
            </span>
          </button>
        </li>
      {/each}
    </ul>
  </section>
{/if}

<div class="mobile-strip" aria-hidden="true">
  {#each week as entry (entry.day)}
    <div class="strip-day" data-today={entry.day === todayKey} data-has={entry.items.length > 0}>
      <span class="strip-wk">{weekdayShort(entry.day)}</span>
      <span class="strip-num">{dayNum(entry.day)}</span>
      <span class="strip-dots">
        {#if entry.items.some((i) => i.kind === 'event')}
          <span class="sdot event"></span>
        {/if}
        {#if entry.items.some((i) => i.kind === 'due')}
          <span class="sdot due"></span>
        {/if}
      </span>
    </div>
  {/each}
</div>

<section class="agenda" aria-label="Agenda tujuh hari">
  {#if filteredMobileDays.length === 0}
    <div class="empty-box">
      <p class="empty">Tidak ada agenda dalam tujuh hari ke depan.</p>
    </div>
  {:else}
    {#each filteredMobileDays as entry (entry.day)}
      <section class="day" data-today={entry.day === todayKey}>
        <header class="day-head">
          <h2>{longLabel(entry.day)}</h2>
          {#if entry.day === todayKey}
            <Badge label="Hari ini" tone="danger" />
          {/if}
        </header>
        <ul class="items">
          {#each entry.items as item (item.kind + item.id)}
            {@render itemTile(item)}
          {/each}
        </ul>
      </section>
    {/each}
  {/if}
</section>

<section class="week" aria-label="Kalender tujuh hari ke depan">
  {#each week as entry (entry.day)}
    {@const isToday = entry.day === todayKey}
    <section
      class="column"
      data-today={isToday}
      aria-label={longLabel(entry.day)}
    >
      <header class="col-head">
        <div class="col-date">
          <span class="col-wk">{weekdayShort(entry.day)}</span>
          <span class="col-num" class:today={isToday}>{dayNum(entry.day)}</span>
          <span class="col-mo">{monthShort(entry.day)}</span>
        </div>
        {#if isToday}
          <span class="today-pill">Hari ini</span>
        {/if}
      </header>
      <div class="col-body">
        {#if entry.items.length === 0}
          <p class="column-empty">-</p>
        {:else}
          <ul class="items">
            {#each entry.items as item (item.kind + item.id)}
              {@render itemTile(item)}
            {/each}
          </ul>
        {/if}
      </div>
    </section>
  {/each}
</section>

<BottomSheet
  open={selected !== null}
  title={selected?.title ?? ''}
  onclose={() => (selected = null)}
>
  {#if selected}
    <dl class="detail">
      <div class="row">
        <dt>Jenis</dt>
        <dd>
          <Badge
            label={selected.kind === 'event' ? 'Agenda' : 'Tenggat'}
            tone={selected.kind === 'event' ? 'info' : 'warn'}
          />
        </dd>
      </div>
      {#if selectedEvent && selectedEvent.kind !== 'event'}
        <div class="row">
          <dt>Jenis agenda</dt>
          <dd>{selectedEvent.kind}</dd>
        </div>
      {/if}
      <div class="row">
        <dt>Waktu</dt>
        <dd>
          {formatJakarta(selected.at)} WIB
          {#if selectedEvent?.endAt}
            – {timeOf(selectedEvent.endAt)} WIB
          {/if}
        </dd>
      </div>
      {#if selectedAgent}
        <div class="row">
          <dt>Agen</dt>
          <dd class="agent-cell">
            <span class="who-av" style={`--c:${selectedAgent.color}`}>
              {selectedAgent.name.slice(0, 1).toUpperCase()}
            </span>
            {selectedAgent.name}
          </dd>
        </div>
      {/if}
      {#if selectedTask}
        <div class="row">
          <dt>Status tugas</dt>
          <dd>{statusLabel(selectedTask.status)}</dd>
        </div>
      {/if}
      {#if selectedEvent?.notes}
        <div class="row">
          <dt>Catatan</dt>
          <dd>{selectedEvent.notes}</dd>
        </div>
      {/if}
    </dl>
  {/if}
</BottomSheet>

<style>
  .cal-toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px 14px;
    margin-bottom: 14px;
  }

  .week-range {
    font-size: 0.92rem;
    font-weight: 800;
    letter-spacing: -0.02em;
    color: var(--ink);
  }

  .cal-filters {
    display: inline-flex;
    gap: 4px;
    padding: 3px;
    border: 1px solid var(--line);
    border-radius: 999px;
    background: var(--surface);
    box-shadow: var(--shadow-sm);
  }

  .filter-btn {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 44px;
    padding: 0 12px;
    border: 0;
    border-radius: 999px;
    background: transparent;
    color: var(--muted);
    font-size: 0.76rem;
    font-weight: 700;
    cursor: pointer;
    transition: background-color 0.15s ease, color 0.15s ease;
  }

  .filter-btn.active {
    background: var(--navy);
    color: #fffaf3;
  }

  .legend-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
  }

  .legend-dot.event {
    background: var(--blue);
  }

  .legend-dot.due {
    background: var(--amber);
  }

  .mobile-strip {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    gap: 2px;
    margin-bottom: 14px;
    padding: 8px 4px;
    border: 1px solid var(--line);
    border-radius: 16px;
    background: var(--surface);
    box-shadow: var(--shadow-sm);
  }

  .strip-day {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    padding: 6px 2px;
    border-radius: 12px;
  }

  .strip-day[data-today='true'] {
    background: var(--orange-soft);
  }

  .strip-wk {
    color: var(--muted);
    font-size: 0.75rem;
    font-weight: 700;
    text-transform: uppercase;
  }

  .strip-num {
    display: grid;
    place-items: center;
    width: 26px;
    height: 26px;
    border-radius: 50%;
    font-size: 0.82rem;
    font-weight: 800;
    color: var(--ink);
  }

  .strip-day[data-today='true'] .strip-num {
    background: var(--orange);
    color: #fff;
  }

  .strip-dots {
    display: flex;
    gap: 3px;
    min-height: 6px;
  }

  .sdot {
    width: 5px;
    height: 5px;
    border-radius: 50%;
  }

  .sdot.event {
    background: var(--blue);
  }

  .sdot.due {
    background: var(--amber);
  }

  .overdue {
    margin-bottom: 14px;
    padding: 14px;
    border: 1px solid rgb(228 87 46 / 35%);
    border-radius: 16px;
    background: #fff8f6;
    box-shadow: var(--shadow-sm);
  }

  .overdue-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 10px;
  }

  .overdue-head h2 {
    margin: 0;
    color: #932a0b;
    font-size: 0.88rem;
    font-weight: 800;
  }

  .overdue-count {
    padding: 2px 9px;
    border-radius: 999px;
    background: #fdeae4;
    color: #932a0b;
    font-size: 0.75rem;
    font-weight: 800;
  }

  .overdue-items {
    display: grid;
    gap: 8px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .overdue-item {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 6px 12px;
    width: 100%;
    min-height: 44px;
    padding: 10px 11px;
    border: 1px solid rgb(228 87 46 / 22%);
    border-radius: 11px;
    background: #ffffff;
    text-align: left;
    cursor: pointer;
  }

  .overdue-item:hover {
    box-shadow: var(--shadow-sm);
  }

  .overdue-title {
    min-width: 0;
    color: var(--ink);
    font-size: 0.84rem;
    font-weight: 700;
    overflow-wrap: anywhere;
  }

  .overdue-meta {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    margin-left: auto;
  }

  .overdue-date {
    color: #b43c19;
    font-size: 0.75rem;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .overdue-agent {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    color: var(--muted);
    font-size: 0.75rem;
    font-weight: 600;
    text-transform: capitalize;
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

  .agenda {
    display: grid;
    gap: 12px;
  }

  .agenda .day {
    padding: 14px;
    border: 1px solid var(--line);
    border-radius: 16px;
    background: var(--surface);
    box-shadow: var(--shadow-sm);
  }

  .agenda .day[data-today='true'] {
    border-color: rgb(228 87 46 / 50%);
  }

  .day-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin: 0 0 10px;
  }

  .day h2 {
    margin: 0;
    color: var(--ink);
    font-size: 0.88rem;
    font-weight: 800;
    letter-spacing: -0.01em;
  }

  .items {
    display: grid;
    gap: 8px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .item {
    display: grid;
    gap: 5px;
    width: 100%;
    min-width: 0;
    padding: 10px 11px;
    border: 1px solid var(--line);
    border-radius: 11px;
    background: var(--surface);
    text-align: left;
    cursor: pointer;
    transition: transform 0.12s ease, box-shadow 0.15s ease;
  }

  .item:hover {
    transform: translateY(-1px);
    box-shadow: var(--shadow-sm);
  }

  .item[data-kind='event'] {
    border-color: rgb(58 134 255 / 22%);
    background: #f5f9ff;
    box-shadow: inset 3px 0 0 var(--blue);
  }

  .item[data-kind='due'] {
    border-color: rgb(242 177 52 / 32%);
    background: #fffaf0;
    box-shadow: inset 3px 0 0 var(--amber);
  }

  .item-top {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 4px 6px;
  }

  .item-time {
    color: var(--muted);
    font-size: 0.75rem;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }

  .item-kind {
    padding: 1px 6px;
    border-radius: 999px;
    background: rgb(27 23 41 / 6%);
    color: var(--ink);
    font-size: 0.75rem;
    font-weight: 700;
    text-transform: capitalize;
  }

  .item[data-kind='event'] .item-kind {
    background: rgb(58 134 255 / 14%);
    color: #1c57b8;
  }

  .item[data-kind='due'] .item-kind {
    background: rgb(242 177 52 / 24%);
    color: #875500;
  }

  .title {
    font-size: 0.84rem;
    font-weight: 700;
    line-height: 1.35;
    color: var(--ink);
    overflow-wrap: anywhere;
  }

  .item-who {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    margin-top: 2px;
    color: var(--muted);
    font-size: 0.78rem;
    font-weight: 600;
    text-transform: capitalize;
  }

  .who-av {
    display: grid;
    place-items: center;
    flex: none;
    width: 18px;
    height: 18px;
    border-radius: 5px;
    background: var(--c);
    color: #fff;
    font-size: 0.6rem;
    font-weight: 800;
  }

  .week {
    display: none;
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

  @media (min-width: 640px) {
    .mobile-strip,
    .agenda {
      display: none;
    }

    .week {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
      gap: 12px;
      align-items: stretch;
    }

    .column {
      display: flex;
      flex-direction: column;
      min-width: 0;
      border: 1px solid var(--line);
      border-radius: 18px;
      background: var(--surface);
      box-shadow: var(--shadow-sm);
      overflow: hidden;
    }

    .column[data-today='true'] {
      border-color: rgb(228 87 46 / 55%);
      box-shadow: 0 6px 22px rgb(228 87 46 / 10%);
    }

    .col-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 12px 13px;
      border-bottom: 1px solid var(--line);
      background: var(--surface-2);
    }

    .column[data-today='true'] .col-head {
      background: #fff4ef;
      border-bottom-color: rgb(228 87 46 / 20%);
    }

    .col-date {
      display: flex;
      align-items: baseline;
      gap: 6px;
    }

    .col-wk {
      color: var(--muted);
      font-size: 0.75rem;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }

    .col-num {
      display: inline-grid;
      place-items: center;
      min-width: 26px;
      height: 26px;
      padding: 0 4px;
      border-radius: 999px;
      font-size: 1rem;
      font-weight: 800;
      color: var(--ink);
    }

    .col-num.today {
      background: var(--orange);
      color: #fff;
    }

    .col-mo {
      color: var(--muted);
      font-size: 0.78rem;
      font-weight: 600;
    }

    .today-pill {
      flex: none;
      padding: 2px 8px;
      border-radius: 999px;
      background: rgb(228 87 46 / 14%);
      color: #b43c19;
      font-size: 0.75rem;
      font-weight: 800;
      white-space: nowrap;
    }

    .col-body {
      flex: 1;
      padding: 11px;
    }

    .column-empty {
      display: grid;
      place-items: center;
      min-height: 76px;
      margin: 0;
      color: var(--muted);
      opacity: 0.55;
      font-size: 0.9rem;
    }
  }

  @media (min-width: 768px) {
    .filter-btn {
      min-height: 38px;
    }
  }

  @media (min-width: 1200px) {
    .week {
      grid-template-columns: repeat(7, minmax(0, 1fr));
      gap: 0;
      border: 1px solid var(--line);
      border-radius: 18px;
      background: var(--surface);
      box-shadow: var(--shadow-sm);
      overflow: hidden;
    }

    .column {
      border: 0;
      border-right: 1px solid var(--line);
      border-radius: 0;
      box-shadow: none;
      min-height: 270px;
    }

    .column:last-child {
      border-right: 0;
    }

    .column[data-today='true'] {
      border: 0;
      border-right: 1px solid var(--line);
      background: linear-gradient(180deg, #fff9f6 0%, #ffffff 36%);
      box-shadow: inset 0 3px 0 var(--orange);
    }

    .column[data-today='true']:last-child {
      border-right: 0;
    }
  }
</style>
