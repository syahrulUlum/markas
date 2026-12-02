<script lang="ts">
  import { onMount } from 'svelte'
  import type { Room, Snapshot } from '../../lib/types.ts'
  import { statusLabel } from '../lib/format.ts'
  import { summary } from '../lib/tasks.ts'
  import { ROOMS, roomAgents } from '../scene/layout.ts'
  import type { OfficeHandle } from '../scene/office.ts'

  interface Props {
    snapshot: Snapshot
  }

  let { snapshot }: Props = $props()

  let canvas = $state<HTMLCanvasElement | undefined>(undefined)
  let office = $state<OfficeHandle | null>(null)
  let failed = $state(false)
  let mobile = false
  let activeRoom = $state<Room>('bizdev')

  const counts = $derived(summary(snapshot.agents, snapshot.tasks))

  function selectRoom(room: Room): void {
    activeRoom = room
    office?.setRoom(room)
  }

  onMount(() => {
    const mobileQuery = window.matchMedia('(max-width: 767px)')
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    mobile = mobileQuery.matches
    let disposed = false
    let cleanup = () => {}

    void import('../scene/office.ts')
      .then(({ createOffice }) => {
        if (disposed || !canvas) return
        office = createOffice(canvas, { mobile, reducedMotion, onSelect: () => {} })
        office.setSnapshot(snapshot)
        office.setRoom(mobile ? activeRoom : 'all')

        const onResize = () => {
          mobile = mobileQuery.matches
          office?.resize()
          office?.setRoom(mobile ? activeRoom : 'all')
        }
        window.addEventListener('resize', onResize)
        cleanup = () => {
          window.removeEventListener('resize', onResize)
        }
      })
      .catch(() => {
        failed = true
      })

    return () => {
      disposed = true
      cleanup()
      office?.dispose()
      office = null
    }
  })

  $effect(() => {
    if (office) office.setSnapshot(snapshot)
  })
</script>

<div class="office">
  <div class="hud" aria-label="Ringkasan kantor">
    <span class="chip">{counts.active} aktif</span>
    <span class="chip">{counts.open} tugas</span>
    <span class="chip" data-warn={counts.blocked > 0}>{counts.blocked} terhambat</span>
  </div>

  {#if failed}
    <div class="fallback">
      <p class="note">Tampilan 3D tidak tersedia. Berikut isi kantor.</p>
      {#each ROOMS as room (room.id)}
        <section class="room">
          <h3>{room.label}</h3>
          {#if roomAgents(snapshot.agents, room.id).length === 0}
            <p class="empty">Kosong</p>
          {:else}
            <ul>
              {#each roomAgents(snapshot.agents, room.id) as agent (agent.id)}
                <li>
                  <span class="name">{agent.name}</span>
                  <span class="state">{statusLabel(agent.online ? agent.status : 'offline')}</span>
                </li>
              {/each}
            </ul>
          {/if}
        </section>
      {/each}
    </div>
  {:else}
    <div class="frame" role="img" aria-label="Kantor isometrik tiga ruangan">
      <canvas bind:this={canvas} aria-hidden="true"></canvas>
    </div>

    <div class="rooms" role="group" aria-label="Pilih ruangan">
      {#each ROOMS as room (room.id)}
        <button
          type="button"
          aria-pressed={activeRoom === room.id}
          onclick={() => selectRoom(room.id)}
        >
          {room.label}
        </button>
      {/each}
    </div>
  {/if}
</div>

<style>
  .office {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .hud {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .chip {
    padding: 4px 10px;
    border: 1px solid var(--line);
    border-radius: 999px;
    background: var(--surface);
    font-size: 0.78rem;
    font-weight: 600;
    line-height: 1.4;
  }

  .chip[data-warn='true'] {
    border-color: var(--orange);
    color: var(--orange);
  }

  .frame {
    overflow: hidden;
    border: 1px solid var(--line);
    border-radius: 16px;
    background: linear-gradient(160deg, #f7ecdc, #e6d0b1);
    box-shadow: 0 6px 18px rgb(43 33 24 / 10%);
  }

  canvas {
    display: block;
    width: 100%;
    height: min(52dvh, 420px);
  }

  .rooms {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 8px;
  }

  .rooms button {
    min-height: 44px;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--surface);
    color: var(--muted);
    font-weight: 600;
    cursor: pointer;
    touch-action: manipulation;
  }

  .rooms button[aria-pressed='true'] {
    border-color: var(--orange);
    background: var(--orange);
    color: #fff;
  }

  .fallback {
    display: grid;
    gap: 10px;
  }

  .note,
  .empty {
    margin: 0;
    color: var(--muted);
    font-size: 0.85rem;
  }

  .note {
    grid-column: 1 / -1;
  }

  .room {
    padding: 12px 14px;
    border: 1px solid var(--line);
    border-radius: 12px;
    background: var(--surface);
  }

  .room h3 {
    margin: 0 0 8px;
    font-size: 0.95rem;
  }

  .room ul {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .room li {
    display: flex;
    justify-content: space-between;
    gap: 10px;
    font-size: 0.85rem;
  }

  .name {
    overflow-wrap: anywhere;
  }

  .state {
    flex: none;
    color: var(--muted);
  }

  @media (min-width: 768px) {
    canvas {
      height: 60vh;
    }

    .rooms {
      display: none;
    }

    .fallback {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
  }
</style>
