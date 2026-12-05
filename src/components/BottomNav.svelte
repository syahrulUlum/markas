<script lang="ts">
  import { PAGES, type Page } from '../lib/routes.ts'

  interface Props {
    page: Page
    onNavigate: (page: Page) => void
  }

  let { page, onNavigate }: Props = $props()

  const labels: Record<Page, string> = {
    kantor: 'Kantor',
    tugas: 'Tugas',
    kalender: 'Kalender',
    agen: 'Agen',
    aktivitas: 'Aktivitas',
  }
</script>

<nav class="bottomnav" aria-label="Navigasi utama">
  {#each PAGES as item}
    <button
      type="button"
      class="tab"
      class:active={item === page}
      aria-current={item === page ? 'page' : undefined}
      onclick={() => onNavigate(item)}
    >
      <span class="tab-icon" aria-hidden="true">
        <svg
          viewBox="0 0 24 24"
          width="20"
          height="20"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          {#if item === 'kantor'}
            <path d="M3 10.5 12 3l9 7.5" />
            <path d="M5 9.5V21h14V9.5" />
            <path d="M9 21v-6h6v6" />
          {:else if item === 'tugas'}
            <path d="M4 6h16" />
            <path d="M4 12h16" />
            <path d="M4 18h8" />
            <path d="m16 17 2 2 3-3" />
          {:else if item === 'kalender'}
            <rect x="3" y="5" width="18" height="16" rx="2" />
            <path d="M8 3v4" />
            <path d="M16 3v4" />
            <path d="M3 11h18" />
          {:else if item === 'agen'}
            <circle cx="9" cy="8" r="3" />
            <path d="M3 21v-1a6 6 0 0 1 12 0v1" />
            <circle cx="17" cy="9" r="2.5" />
            <path d="M16 15a5 5 0 0 1 5 5v1" />
          {:else}
            <path d="M3 12h4l3 8 4-16 3 8h4" />
          {/if}
        </svg>
      </span>
      <span>{labels[item]}</span>
    </button>
  {/each}
</nav>
