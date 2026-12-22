<script module lang="ts">
  import { cueStore, cueHistoryStore, apiCueCounterStore } from '../stores';
  import type { CueState } from '../types';
  import { makeCueFileName } from '../utils';
  import { apiService, analyticService } from '../services';
  import { getClientId } from '../client-id';
  import { appVersion } from '../build-info';
  import { buildCounterPayload, createCounterPoster, isSameCue } from '../save';

  const postCounterOnce = createCounterPoster();
  const revokeObjectUrlAfterMs = 40_000;
</script>

<script lang="ts">
  let { onLoadPrevCue }: { onLoadPrevCue: (cueState: CueState) => void } = $props();

  const cueState = $derived($cueStore);
  const cue = $derived(cueState?.output.cue ?? '');
  const fileName = $derived(cueState?.input.fileName ?? '');
  const prevCueState = $derived($cueHistoryStore);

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

  const onSaveCueToFileClick = async () => {
    saveCueAsFile(cue, fileName);
    if (cueState) {
      const state = cueState;
      analyticService.logCueFileSaved();
      if (!isSameCue(state, prevCueState)) cueHistoryStore.set(state);

      // an identical re-save of an already counted cue is downloaded again, but not posted
      const counter = await postCounterOnce(state.output.cue, () =>
        apiService.postCounter(buildCounterPayload(state, { clientId: getClientId(), appVersion }))
      );
      // the store shows it only when it is a count
      apiCueCounterStore.set(counter);
    }
  };
  const onLoadPrevCueClick = () => {
    if (prevCueState) onLoadPrevCue(prevCueState);
    analyticService.logPrevCueLoaded();
  };
</script>

<button type="button" onclick={onSaveCueToFileClick} disabled={!cue} class="btn btn-primary btn-save-cue">
  Save Cue to file
</button>
<button type="button" onclick={onLoadPrevCueClick} disabled={!prevCueState} class="btn btn-secondary btn-load-cue">
  Load my prev Cue
</button>
<div class="clear"></div>

<style>
  .btn {
    float: right;
    box-sizing: border-box;
    height: var(--control-height);
    padding: 0 1rem;
    font-weight: var(--font-weight-strong);
    line-height: 1;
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
  .clear {
    clear: both;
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
  .btn-load-cue {
    margin-right: 0.75rem;
  }
</style>
