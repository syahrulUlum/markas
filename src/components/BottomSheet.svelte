<script lang="ts">
  import type { Snippet } from 'svelte'

  interface Props {
    open: boolean
    title: string
    onclose: () => void
    children: Snippet
  }

  let { open, title, onclose, children }: Props = $props()
  let closeButton = $state<HTMLButtonElement | null>(null)
  let sheet = $state<HTMLDivElement | null>(null)
  let overlay = $state<HTMLDivElement | null>(null)
  let opener: HTMLElement | null = null

  $effect(() => {
    if (!open || !overlay) return
    const restore: HTMLElement[] = []
    let node: HTMLElement | null = overlay
    while (node?.parentElement) {
      const parent: HTMLElement = node.parentElement
      for (const sibling of parent.children) {
        if (sibling !== node && sibling instanceof HTMLElement && !sibling.inert) {
          sibling.inert = true
          restore.push(sibling)
        }
      }
      node = parent
    }
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      for (const element of restore) element.inert = false
      document.body.style.overflow = previousOverflow
    }
  })

  $effect(() => {
    if (!open) return
    if (opener === null) {
      opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    }
    closeButton?.focus()
  })

  $effect(() => {
    if (open) return
    opener?.focus()
    opener = null
  })

  function onKeydown(event: KeyboardEvent): void {
    if (!open) return
    if (event.key === 'Escape') {
      onclose()
      return
    }
    if (event.key !== 'Tab' || !sheet) return

    const focusables = [
      ...sheet.querySelectorAll<HTMLElement>(
        'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    ]
    const first = focusables[0]
    const last = focusables.at(-1)
    if (!first || !last) return
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first.focus()
    }
  }
</script>

<svelte:window onkeydown={onKeydown} />

{#if open}
  <div class="overlay" bind:this={overlay}>
    <button type="button" class="backdrop" tabindex="-1" aria-label="Tutup" onclick={onclose}></button>
    <div class="sheet" role="dialog" aria-modal="true" aria-label={title} bind:this={sheet}>
      <span class="handle" aria-hidden="true"></span>
      <header class="head">
        <h2>{title}</h2>
        <button bind:this={closeButton} type="button" class="close" aria-label="Tutup" onclick={onclose}>
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round">
            <path d="M18 6 6 18" />
            <path d="m6 6 12 12" />
          </svg>
        </button>
      </header>
      <div class="body">
        {@render children()}
      </div>
    </div>
  </div>
{/if}

<style>
  .overlay {
    position: fixed;
    inset: 0;
    z-index: 100;
  }

  .backdrop {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    padding: 0;
    border: 0;
    border-radius: 0;
    background: rgb(24 18 35 / 48%);
    backdrop-filter: blur(4px);
    cursor: pointer;
  }

  .sheet {
    position: absolute;
    inset: auto 0 0;
    display: flex;
    flex-direction: column;
    max-height: 82dvh;
    background: var(--surface);
    border-top: 1px solid var(--line);
    border-radius: 22px 22px 0 0;
    box-shadow: 0 -12px 40px rgb(24 18 35 / 26%);
    padding-bottom: env(safe-area-inset-bottom);
  }

  .handle {
    align-self: center;
    width: 38px;
    height: 4px;
    margin-top: 8px;
    border-radius: 999px;
    background: var(--line-strong);
  }

  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 10px 14px 12px 18px;
    border-bottom: 1px solid var(--line);
  }

  .head h2 {
    margin: 0;
    min-width: 0;
    font-size: 1.05rem;
    font-weight: 800;
    letter-spacing: -0.02em;
    text-transform: capitalize;
    overflow-wrap: anywhere;
  }

  .close {
    display: grid;
    place-items: center;
    flex: none;
    width: 44px;
    height: 44px;
    padding: 0;
    border: 1px solid var(--line);
    border-radius: 12px;
    background: var(--surface-2);
    color: var(--ink);
    cursor: pointer;
  }

  .close:hover {
    border-color: var(--orange);
    color: var(--orange);
  }

  .body {
    overflow-y: auto;
    padding: 16px 18px 20px;
  }

  @media (min-width: 768px) {
    .handle {
      display: none;
    }

    .sheet {
      inset: 50% auto auto 50%;
      width: min(540px, calc(100vw - 48px));
      border: 1px solid var(--line);
      border-radius: 20px;
      padding-bottom: 0;
      transform: translate(-50%, -50%);
      box-shadow: 0 24px 64px rgb(24 18 35 / 32%);
    }

    .head {
      padding: 14px 16px 14px 20px;
    }

    .body {
      padding: 18px 20px 22px;
    }
  }
</style>
