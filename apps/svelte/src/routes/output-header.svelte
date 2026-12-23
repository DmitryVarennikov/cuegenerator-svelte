<script module lang="ts">
  import { cueStore, cueHistoryStore, apiCueCounterStore } from '../stores';
  import { makeCueFileName } from '../utils';
  import { apiService, analyticService } from '../services';
  import { getClientId } from '../client-id';
  import { appVersion } from '../build-info';
  import { createCounterPoster } from '../save';
  import { copyCue, createSaveRecorder } from '../record-save';

  // one recorder, so Copy and Download share one in-flight guard and one identical-cue dedupe
  const recordSave = createSaveRecorder({
    postOnce: createCounterPoster(),
    postCounter: payload => apiService.postCounter(payload),
    meta: () => ({ clientId: getClientId(), appVersion }),
    logSaved: action => (action === 'copy' ? analyticService.logCueCopied() : analyticService.logCueFileSaved()),
    // `current()`, not `get()`: reading the last cue must not subscribe (nor ever write the local storage)
    lastSaved: () => cueHistoryStore.current(),
    remember: cueState => cueHistoryStore.set(cueState),
    showCounter: counter => apiCueCounterStore.set(counter)
  });
  const revokeObjectUrlAfterMs = 40_000;
  const copiedShownMs = 2_000;
  const copyFailedShownMs = 6_000;
  const copyStatusText = { copied: 'Copied', failed: 'Couldn’t copy. Select the text instead.' } as const;
</script>

<script lang="ts">
  import { onDestroy } from 'svelte';

  // the summary of the cue's tracks, from core's tracks (see track-summary.ts)
  let { summary = '' }: { summary?: string } = $props();

  const cueState = $derived($cueStore);
  const cue = $derived(cueState?.output.cue ?? '');
  const fileName = $derived(cueState?.input.fileName ?? '');

  // what the last Copy did, shown in place of the summary for a moment; `shown` restarts its entrance on every copy
  let copyStatus: 'copied' | 'failed' | undefined = $state();
  let shown = $state(0);
  let statusTimer: ReturnType<typeof setTimeout> | undefined;
  const showStatus = (status: 'copied' | 'failed') => {
    clearTimeout(statusTimer);
    copyStatus = status;
    shown++;
    statusTimer = setTimeout(() => (copyStatus = undefined), status === 'copied' ? copiedShownMs : copyFailedShownMs);
  };
  onDestroy(() => clearTimeout(statusTimer));

  const saveCueAsFile = (cue: string, fileName: string) => {
    // the cue text as UTF-8 bytes. A generic binary type: with text/plain, some browsers (Safari, Firefox on Windows)
    // would add .txt to the file name when the system does not map .cue to that type
    const blob = new Blob([cue], { type: 'application/octet-stream' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = makeCueFileName(fileName);
    a.click();
    // free the Blob once the download has surely started: Safari reads the URL asynchronously, later still behind its
    // "Download?" prompt (40 s, as FileSaver.js)
    setTimeout(() => window.URL.revokeObjectURL(url), revokeObjectUrlAfterMs);
  };

  const onDownloadClick = async () => {
    saveCueAsFile(cue, fileName);
    if (cueState) await recordSave(cueState, 'download');
  };
  const onCopyClick = async () => {
    if (!cueState) return;
    const { copied, saved } = await copyCue(cueState, recordSave);
    showStatus(copied ? 'copied' : 'failed');
    await saved;
  };
</script>

<!-- the header's own width decides its layout (a container): one row when the copy status fits beside the actions,
     else the summary and the status on a line of their own -->
<div class="output-header-box">
  <div class="output-header">
    <!-- names the cue box (its aria-labelledby): a region, not a form field, so not a <label> -->
    <span class="output-label" id="cue-label">Cue</span>
    <div class="meta">
      <p class={['summary', { hidden: copyStatus !== undefined }]} data-testid="track-summary">{summary}</p>
      <p class="status" aria-live="polite" data-testid="copy-status">
        {#if copyStatus}
          {#key shown}
            <span class={['status-text', { failed: copyStatus === 'failed' }]}>{copyStatusText[copyStatus]}</span>
          {/key}
        {/if}
      </p>
    </div>
    <div class="actions">
      <button type="button" onclick={onCopyClick} disabled={!cue} class="btn btn-secondary btn-copy-cue">Copy</button>
      <button type="button" onclick={onDownloadClick} disabled={!cue} class="btn btn-primary btn-save-cue">
        Download .cue
      </button>
    </div>
  </div>
</div>

<style>
  .output-header-box {
    container: output-header / inline-size;
  }
  /* one row: the box's name and what is in it on the left, the actions on the right; a fixed height, so nothing the
     row shows moves the cue below it */
  .output-header {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    height: var(--control-height);
  }
  .output-label {
    color: var(--color-text-secondary);
    font-size: var(--font-size-label);
    line-height: var(--control-height);
  }
  /* the summary and the copy status share one place: the status covers the summary while it shows */
  .meta {
    flex: 1;
    min-width: 0;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    align-items: center;
  }
  .meta > p {
    grid-area: 1 / 1;
    margin: 0;
    font-size: var(--font-size-small);
    line-height: 1.25;
  }
  .summary {
    color: var(--color-text-secondary);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    transition: opacity var(--duration-state) var(--ease-out);
  }
  .summary.hidden {
    opacity: 0;
  }
  /* whole, never cut: one line beside the actions where it fits (the header narrower than that puts it on a line of its
     own, below); should a wider font still not fit there, it wraps, and two lines still fit in the header's height */
  .status {
    justify-self: end;
    max-width: 100%;
    text-align: right;
    color: var(--color-text);
  }
  .status-text {
    display: inline-block;
    max-width: 100%;
    vertical-align: top;
    animation: enter var(--duration-enter) var(--ease-enter) both;
  }
  .status-text.failed {
    color: var(--color-warning);
  }
  .actions {
    display: flex;
    gap: 0.5rem;
  }
  .btn {
    box-sizing: border-box;
    height: var(--control-height);
    padding: 0 1rem;
    font-weight: var(--font-weight-strong);
    line-height: 1;
    white-space: nowrap;
    border: 1px solid transparent;
    border-radius: var(--radius);
    cursor: pointer;
    transition:
      background-color var(--duration-state) var(--ease-out),
      border-color var(--duration-state) var(--ease-out),
      color var(--duration-state) var(--ease-out),
      transform var(--duration-state) var(--ease-out);
  }
  .btn:active:not(:disabled) {
    transform: translateY(1px);
  }
  /* the one primary action: mustard, ink text */
  .btn-primary {
    background-color: var(--color-accent);
    color: var(--color-accent-ink);
  }
  .btn-primary:hover:not(:disabled) {
    background-color: var(--color-accent-hover);
  }
  .btn-primary:active:not(:disabled) {
    background-color: var(--color-accent-active);
  }
  /* secondary: quiet, a hairline on the page */
  .btn-secondary {
    background-color: transparent;
    border-color: var(--color-border-strong);
    color: var(--color-text);
  }
  .btn-secondary:hover:not(:disabled) {
    background-color: var(--color-hover-wash);
    border-color: var(--color-text-secondary);
  }
  .btn:disabled {
    cursor: not-allowed;
    background-color: transparent;
    border-color: var(--color-border);
    color: var(--color-text-tertiary);
  }
  /* a header too narrow for the copy status beside the actions (two columns below ~1010px, one on a phone): the summary
     (or the copy status) gets a line of its own under the actions, the whole status on one line. 31rem: the label, the
     actions, the gaps and the status's 220px, with a little to spare */
  @container output-header (width < 31rem) {
    .output-header {
      flex-wrap: wrap;
      height: auto;
      row-gap: 0.25rem;
    }
    .output-label {
      flex: 1;
    }
    .meta {
      order: 1;
      flex-basis: 100%;
      /* the line is there with or without a summary, so the status showing does not move the cue */
      min-height: calc(1.25 * var(--font-size-small));
      align-items: start;
    }
    .status {
      justify-self: start;
      text-align: left;
    }
  }
  /* narrow screens: room for two lines of the copy status (a phone's column may wrap it), so it does not move the cue */
  @media (max-width: 760px) {
    .meta {
      min-height: calc(2 * 1.25 * var(--font-size-small));
    }
  }
</style>
