<script module lang="ts">
  import { onDestroy } from 'svelte';
  import type { TimingWarning } from '../types';
  import { analyticService } from '../services';
  import { createShownTimingWarning, createTimingWarningTracker } from '../timing-warning';
</script>

<script lang="ts">
  let {
    timingWarning = 'none',
    durationsConverted = false
  }: { timingWarning?: TimingWarning; durationsConverted?: boolean } = $props();

  let shownWarning: TimingWarning = $state('none');
  const track = createTimingWarningTracker(warning => analyticService.logTimingWarningShown(warning));
  const shown = createShownTimingWarning(warning => {
    shownWarning = warning;
    track(warning);
  });
  $effect(() => {
    shown.update(timingWarning);
  });
  onDestroy(shown.destroy);
</script>

<div class="timing-warning" role="status">
  {#if shownWarning !== 'none'}
    <p class="warning" data-testid="timing-warning" data-warning={shownWarning}>
      {#if shownWarning === 'missing'}
        No timings found: every track starts at 00:00:00. Add a start time to each line, or paste timings into the
        Timings box.
      {:else if shownWarning === 'partial'}
        Some tracks have no start time, so they start at 00:00:00.
      {:else if shownWarning === 'backwards'}
        Some times go backwards. Each line needs the time the track starts, not its length.
      {/if}
      <a href="/help" target="_blank">Help</a>
    </p>
  {/if}
  {#if durationsConverted}
    <p class="notice" data-testid="durations-notice">
      These looked like track lengths, so they were converted to start times.
    </p>
  {/if}
</div>

<style>
  /* it floats over the bottom of the cue (form.svelte), so the cue does not move when it appears: it rises in */
  p {
    margin: 0.5rem 0 0;
    padding: 0.5rem 0.75rem;
    font-size: var(--font-size-small);
    border-radius: var(--radius);
    box-shadow: var(--shadow-float);
    animation: enter var(--duration-enter) var(--ease-enter) both;
  }
  /* a warning, not an action: its own amber edge on a warm surface, so the mustard stays for actions and links */
  .warning {
    color: var(--color-text);
    background-color: var(--color-warning-surface);
    border: 1px solid var(--color-border);
    border-left: 3px solid var(--color-warning);
  }
  /* the one interactive part: the slot it floats in lets the pointer through to the cue (form.svelte) */
  .warning a {
    font-weight: var(--font-weight-strong);
    pointer-events: auto;
  }
  .notice {
    color: var(--color-text-secondary);
    background-color: var(--color-page);
    border: 1px solid var(--color-border);
  }
</style>
