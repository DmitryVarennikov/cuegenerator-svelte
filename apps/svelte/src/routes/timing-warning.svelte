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
  p {
    margin: 0 0 0.4em;
    padding: 0.4em 0.6em;
    font-size: 0.85em;
    border-radius: 0.2em;
  }
  .warning {
    color: var(--tertiary-color);
    background-color: var(--secondary-color);
    border: 1px solid #000;
  }
  .warning a {
    color: var(--tertiary-color);
    font-weight: bold;
  }
  .warning a:focus-visible {
    outline-color: var(--focus-ring-color-on-light);
  }
  .notice {
    border: 1px solid var(--secondary-color);
  }
</style>
