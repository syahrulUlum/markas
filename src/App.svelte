<script lang="ts">
  import { onMount } from 'svelte'
  import BottomNav from './components/BottomNav.svelte'
  import Activity from './pages/Activity.svelte'
  import Agents from './pages/Agents.svelte'
  import Calendar from './pages/Calendar.svelte'
  import Office from './pages/Office.svelte'
  import Tasks from './pages/Tasks.svelte'
  import { SnapshotPoll } from './lib/poll.svelte.ts'
  import { PAGES, hashFor, pageFromHash, type Page } from './lib/routes.ts'
  import { agendaSummary } from './lib/calendar.ts'
  import { formatJakarta } from '../lib/time.ts'

  const labels: Record<Page, string> = {
    kantor: 'Kantor',
    tugas: 'Tugas',
    kalender: 'Kalender',
    agen: 'Agen',
    aktivitas: 'Aktivitas',
  }

  const eyebrows: Record<Page, string> = {
    kantor: 'Kantor',
    tugas: 'Papan kerja',
    kalender: 'Jadwal',
    agen: 'Tim',
    aktivitas: 'Linimasa',
  }

  let page = $state<Page>(pageFromHash(location.hash))
  let mainEl = $state<HTMLElement | null>(null)
  let now = $state(new Date().toISOString())
  const poll = new SnapshotPoll()

  $effect(() => {
    document.title = `${labels[page]} — Markas`
  })

  const statusLabel = $derived(
    poll.status === 'loading' ? 'Menghubungkan…' : poll.status === 'ready' ? 'Terhubung' : 'Gagal',
  )

  interface PageKpi {
    value: number
    label: string
    tone?: 'good' | 'warn'
  }

  const intro = $derived.by(() => {
    if (!poll.data || page === 'kantor') return null
    const open = poll.data.tasks.filter((task) => task.status !== 'done').length
    const blocked = poll.data.tasks.filter((task) => task.status === 'blocked').length
    const done = poll.data.tasks.filter((task) => task.status === 'done').length
    const working = poll.data.agents.filter(
      (agent) => agent.online && agent.status === 'working',
    ).length
    const online = poll.data.agents.filter((agent) => agent.online).length

    switch (page) {
      case 'tugas': {
        const kpis: PageKpi[] = [
          { value: open, label: 'terbuka' },
          ...(blocked > 0 ? [{ value: blocked, label: 'terhambat', tone: 'warn' as const }] : []),
          { value: done, label: 'selesai', tone: 'good' },
        ]
        return { title: 'Tugas', sub: 'Alur kerja dan prioritas seluruh tim', kpis }
      }
      case 'kalender': {
        const summary = agendaSummary(
          poll.data.calendar,
          poll.data.tasks,
          new Date(poll.data.fetchedAt),
        )
        const kpis: PageKpi[] = [
          { value: summary.agenda, label: 'agenda' },
          { value: summary.due, label: 'tenggat' },
          ...(summary.overdue > 0
            ? [{ value: summary.overdue, label: 'terlambat', tone: 'warn' as const }]
            : []),
        ]
        return { title: 'Kalender', sub: 'Agenda dan tenggat tujuh hari ke depan', kpis }
      }
      case 'agen': {
        const kpis: PageKpi[] = [
          { value: working, label: 'aktif', tone: 'good' },
          { value: online, label: 'online' },
          { value: poll.data.agents.length, label: 'total' },
        ]
        return { title: 'Agen', sub: 'Status, peran, dan penugasan tim kantor', kpis }
      }
      case 'aktivitas': {
        const kpis: PageKpi[] = [{ value: poll.data.events.length, label: 'catatan' }]
        return { title: 'Aktivitas', sub: 'Catatan terbaru dari seluruh ruangan', kpis }
      }
      default:
        return null
    }
  })

  onMount(() => {
    const onHashChange = () => {
      const next = pageFromHash(location.hash)
      const changed = next !== page
      page = next
      if (changed) {
        queueMicrotask(() => {
          window.scrollTo(0, 0)
          mainEl?.focus({ preventScroll: true })
        })
      }
    }
    const clock = setInterval(() => {
      now = new Date().toISOString()
    }, 30_000)

    window.addEventListener('hashchange', onHashChange)
    poll.start()

    return () => {
      window.removeEventListener('hashchange', onHashChange)
      clearInterval(clock)
      poll.dispose()
    }
  })

  function navigate(target: Page): void {
    if (target === page) return
    location.hash = hashFor(target)
  }
</script>

<div class="shell" class:office-mode={page === 'kantor'}>
  <button
    type="button"
    class="skip-link"
    onclick={() => mainEl?.focus({ preventScroll: true })}
  >Lewati ke konten</button>
  <header class="topbar">
    <a class="brand" href="#/kantor">
      <span class="brand-mark" aria-hidden="true">
        <svg viewBox="0 0 64 64" width="22" height="22">
          <path d="M32 13 50 23 32 33 14 23Z" fill="#fffaf3" fill-opacity="0.22" />
          <path
            d="M32 13 50 23v20L32 53 14 43V23Z"
            fill="none"
            stroke="#fffaf3"
            stroke-width="4.8"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
          <path
            d="M14 23 32 33l18-10M32 33v20"
            fill="none"
            stroke="#fffaf3"
            stroke-width="4.8"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
          <circle cx="49" cy="17" r="7" fill="#e4572e" stroke="#2d2846" stroke-width="2.5" />
        </svg>
      </span>
      <span class="brand-copy">
        <strong>Markas</strong>
        <span class="clock">{formatJakarta(now)} WIB</span>
      </span>
    </a>

    <nav class="topnav" aria-label="Navigasi utama">
      {#each PAGES as item}
        <button
          type="button"
          class="navlink"
          class:active={item === page}
          aria-current={item === page ? 'page' : undefined}
          onclick={() => navigate(item)}
        >
          {labels[item]}
        </button>
      {/each}
    </nav>

    <span class="connection" data-status={poll.status}>
      <span class="connection-dot" aria-hidden="true"></span>
      {statusLabel}
    </span>
  </header>

  {#if poll.status === 'error' && poll.data}
    <div class="banner" role="alert">
      <span>{poll.error ?? 'Gagal memuat data'}</span>
      <button type="button" onclick={() => void poll.refresh()}>Coba lagi</button>
    </div>
  {/if}

  <main bind:this={mainEl} tabindex="-1" class:office-main={page === 'kantor'}>
    {#if page === 'kantor'}
      {#if poll.status === 'loading' && !poll.data}
        <p class="loading" style="padding: 16px;">Memuat data…</p>
      {:else if poll.status === 'error' && !poll.data}
        <div class="banner" role="alert" style="margin: 16px;">
          <span>{poll.error ?? 'Gagal memuat data'}</span>
          <button type="button" onclick={() => void poll.refresh()}>Coba lagi</button>
        </div>
      {:else if poll.data}
        <Office snapshot={poll.data} />
      {/if}
    {:else}
      <div class="page-wrap" data-narrow={page === 'aktivitas'}>
        {#if intro}
          <header class="page-head">
            <div>
              <p class="page-eyebrow">{eyebrows[page]}</p>
              <h1>{intro.title}</h1>
              <p class="page-sub">{intro.sub}</p>
            </div>
            {#if intro.kpis.length > 0}
              <div class="page-kpis">
                {#each intro.kpis as kpi (kpi.label)}
                  <span class="kpi" data-tone={kpi.tone}>
                    <b>{kpi.value}</b> {kpi.label}
                  </span>
                {/each}
              </div>
            {/if}
          </header>
        {/if}

        {#if poll.status === 'loading' && !poll.data}
          <p class="loading">Memuat data…</p>
        {:else if poll.status === 'error' && !poll.data}
          <div class="banner" role="alert">
            <span>{poll.error ?? 'Gagal memuat data'}</span>
            <button type="button" onclick={() => void poll.refresh()}>Coba lagi</button>
          </div>
        {:else if poll.data && page === 'agen'}
          <Agents snapshot={poll.data} />
        {:else if poll.data && page === 'aktivitas'}
          <Activity snapshot={poll.data} />
        {:else if poll.data && page === 'tugas'}
          <Tasks snapshot={poll.data} />
        {:else if poll.data && page === 'kalender'}
          <Calendar snapshot={poll.data} />
        {/if}
      </div>
    {/if}
  </main>

  <BottomNav {page} onNavigate={navigate} />
</div>
