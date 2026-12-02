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
    aktivitas: 'Log',
  }

  let page = $state<Page>(pageFromHash(location.hash))
  let now = $state(new Date().toISOString())
  const poll = new SnapshotPoll()

  const statusLabel = $derived(
    poll.status === 'loading' ? 'Menghubungkan…' : poll.status === 'ready' ? 'Terhubung' : 'Gagal',
  )

  const intro = $derived.by(() => {
    if (!poll.data || page === 'kantor') return null
    const open = poll.data.tasks.filter((task) => task.status !== 'done').length
    const done = poll.data.tasks.filter((task) => task.status === 'done').length
    const active = poll.data.agents.filter(
      (agent) => agent.online && agent.status === 'working',
    ).length
    switch (page) {
      case 'tugas':
        return { title: 'Tugas', sub: `${open} terbuka · ${done} selesai` }
      case 'kalender':
        return { title: 'Kalender', sub: 'Agenda dan tenggat tujuh hari ke depan' }
      case 'agen':
        return { title: 'Agen', sub: `${poll.data.agents.length} agen · ${active} aktif` }
      case 'aktivitas':
        return { title: 'Aktivitas', sub: 'Catatan terbaru dari kantor' }
      default:
        return null
    }
  })

  onMount(() => {
    const onHashChange = () => {
      page = pageFromHash(location.hash)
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
  <header class="topbar">
    <div class="brand">
      <span class="brand-mark" aria-hidden="true">R</span>
      <span class="brand-copy">
        <strong>Kantor AI</strong>
        <span class="clock">{formatJakarta(now)} WIB</span>
      </span>
    </div>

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

  <main class:office-main={page === 'kantor'}>
    {#if intro}
      <header class="page-head">
        <p class="page-eyebrow">{eyebrows[page]}</p>
        <h1>{intro.title}</h1>
        <p class="page-sub">{intro.sub}</p>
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
    {:else if poll.data && page === 'kantor'}
      <Office snapshot={poll.data} />
    {/if}
  </main>

  <BottomNav {page} onNavigate={navigate} />
</div>
