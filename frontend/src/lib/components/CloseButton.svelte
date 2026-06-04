<script lang="ts">
  let { onclick, style }: { onclick: () => void; style?: string } = $props();
</script>

<button class="close-btn" {onclick} {style} aria-label="Close">
  <svg viewBox="0 0 16 16" fill="currentColor" width="14" height="14">
    <path d="M3.72 3.72a.75.75 0 0 1 1.06 0L8 6.94l3.22-3.22a.75.75 0 1 1 1.06 1.06L9.06 8l3.22 3.22a.75.75 0 1 1-1.06 1.06L8 9.06l-3.22 3.22a.75.75 0 0 1-1.06-1.06L6.94 8 3.72 4.78a.75.75 0 0 1 0-1.06z"/>
  </svg>
</button>

<style>
  .close-btn {
    width: 1.75rem;
    height: 1.75rem;
    border-radius: var(--radius-full);
    border: 1.5px solid var(--color-border);
    background: var(--color-bg);
    color: var(--color-ink);
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    padding: 0;
    transition: background 0.15s, border-color 0.15s;
  }

  .close-btn:hover {
    background: var(--color-surface);
    border-color: var(--color-border-focus);
  }
</style>
