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

  $effect(() => {
    if (open) closeButton?.focus()
  })

  function onKeydown(event: KeyboardEvent): void {
    if (open && event.key === 'Escape') onclose()
  }
</script>

<svelte:window onkeydown={onKeydown} />

{#if open}
  <div class="overlay">
    <button type="button" class="backdrop" tabindex="-1" aria-label="Tutup" onclick={onclose}></button>
    <div class="sheet" role="dialog" aria-modal="true" aria-label={title}>
      <header class="head">
        <h2>{title}</h2>
        <button bind:this={closeButton} type="button" class="close" onclick={onclose}>Tutup</button>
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
    background: rgb(43 33 24 / 45%);
    cursor: pointer;
  }

  .sheet {
    position: absolute;
    inset: auto 0 0;
    display: flex;
    flex-direction: column;
    max-height: 80dvh;
    background: var(--surface);
    border-radius: 16px 16px 0 0;
    box-shadow: 0 -8px 32px rgb(43 33 24 / 25%);
    padding-bottom: env(safe-area-inset-bottom);
  }

  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 12px 16px;
    border-bottom: 1px solid var(--line);
  }

  .head h2 {
    margin: 0;
    font-size: 1.05rem;
  }

  .close {
    flex: none;
    min-width: 44px;
    min-height: 44px;
    padding: 0 10px;
    border: 0;
    border-radius: 8px;
    background: none;
    color: var(--orange);
    font-weight: 600;
    cursor: pointer;
  }

  .body {
    overflow-y: auto;
    padding: 16px;
  }

  @media (min-width: 768px) {
    .sheet {
      inset: 50% auto auto 50%;
      width: min(560px, calc(100vw - 48px));
      border-radius: 16px;
      padding-bottom: 0;
      transform: translate(-50%, -50%);
      box-shadow: 0 18px 50px rgb(43 33 24 / 30%);
    }
  }
</style>
