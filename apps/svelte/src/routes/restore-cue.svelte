<script module lang="ts">
  import { cueHistoryStore } from '../stores';
  import type { CueState } from '../types';
  import { analyticService } from '../services';
</script>

<script lang="ts">
  let { onLoadPrevCue }: { onLoadPrevCue: (cueState: CueState) => void } = $props();

  const prevCueState = $derived($cueHistoryStore);

  const onClick = () => {
    if (prevCueState) onLoadPrevCue(prevCueState);
    analyticService.logPrevCueLoaded();
  };
</script>

<button type="button" onclick={onClick} disabled={!prevCueState} class="btn-load-cue">Restore last cue</button>

<style>
  /* a quiet text button: an occasional action, so it gives the primary one no competition */
  .btn-load-cue {
    box-sizing: border-box;
    height: var(--control-height);
    margin: 0 0 0 -0.375rem;
    padding: 0 0.375rem;
    background: none;
    border: 1px solid transparent;
    border-radius: var(--radius);
    color: var(--color-text-secondary);
    font-size: var(--font-size-label);
    text-decoration-line: underline;
    text-decoration-thickness: 1px;
    text-underline-offset: 0.2em;
    text-decoration-color: transparent;
    cursor: pointer;
    transition:
      color var(--duration-state) var(--ease-out),
      text-decoration-color var(--duration-state) var(--ease-out);
  }
  .btn-load-cue:hover:not(:disabled) {
    color: var(--color-text);
    text-decoration-color: currentColor;
  }
  .btn-load-cue:disabled {
    cursor: not-allowed;
    color: var(--color-text-tertiary);
  }
</style>
