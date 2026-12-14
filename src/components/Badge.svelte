<script lang="ts">
  interface Props {
    label: string
    tone?: 'neutral' | 'warn' | 'good' | 'danger' | 'info'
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
    font-size: 0.75rem;
    font-weight: 700;
    line-height: 1.4;
    white-space: nowrap;
  }

  .badge[data-tone='neutral'] {
    background: var(--surface-2);
    color: var(--muted);
  }

  .badge[data-tone='warn'] {
    background: #fef4db;
    border-color: rgb(242 177 52 / 48%);
    color: #8c5a00;
  }

  .badge[data-tone='good'] {
    background: #e3f7f2;
    border-color: rgb(42 157 143 / 36%);
    color: #15665c;
  }

  .badge[data-tone='danger'] {
    background: #fdeae4;
    border-color: rgb(228 87 46 / 40%);
    color: #b0300e;
  }

  .badge[data-tone='info'] {
    background: #eaf1ff;
    border-color: rgb(58 134 255 / 32%);
    color: #1c57b8;
  }
</style>
