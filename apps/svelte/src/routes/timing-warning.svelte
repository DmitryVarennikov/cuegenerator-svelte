<script context="module" lang="ts">
  import type { TimingWarning } from '../types';
  import { analyticService } from '../services';
  import { createTimingWarningTracker } from '../timing-warning';
</script>

<script lang="ts">
  export let timingWarning: TimingWarning = 'none';
  export let durationsConverted = false;

  const track = createTimingWarningTracker(warning => analyticService.logTimingWarningShown(warning));
  $: track(timingWarning);
</script>

<div class="timing-warning" role="status">
  {#if timingWarning === 'missing'}
    <p class="warning" data-testid="timing-warning" data-warning="missing">
      No timings found: every track starts at 00:00:00. Add a start time to each line, or paste timings into the Timings
      box. <a href="/help" target="_blank">Help</a>
    </p>
  {:else if timingWarning === 'partial'}
    <p class="warning" data-testid="timing-warning" data-warning="partial">
      Some tracks have no start time, so they start at 00:00:00.
    </p>
  {:else if timingWarning === 'backwards'}
    <p class="warning" data-testid="timing-warning" data-warning="backwards">
      Some times go backwards. Each line needs the time the track starts, not its length.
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
  .notice {
    border: 1px solid var(--secondary-color);
  }
</style>
