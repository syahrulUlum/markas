<script lang="ts">
  interface Props {
    label: string
    tone?: 'neutral' | 'warn' | 'good'
  }

  let { label, tone = 'neutral' }: Props = $props()
</script>

<span class="badge" data-tone={tone}>{label}</span>

<style>
  .badge {
    display: inline-flex;
    align-items: center;
    padding: 2px 8px;
    border: 1px solid var(--line);
    border-radius: 999px;
    font-size: 0.68rem;
    font-weight: 600;
    line-height: 1.4;
    white-space: nowrap;
  }

  .badge[data-tone='neutral'] {
    background: #f4eadc;
    color: var(--muted);
  }

  .badge[data-tone='warn'] {
    background: #fdecc8;
    border-color: var(--amber);
    color: #7c5200;
  }

  .badge[data-tone='good'] {
    background: #dff2ee;
    border-color: var(--teal);
    color: #1d6f66;
  }
</style>
