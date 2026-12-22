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

<input type="button" onclick={onSaveCueToFileClick} disabled={!cue} value="Save Cue to file" class="btn btn-save-cue" />
<input
  type="button"
  onclick={onLoadPrevCueClick}
  disabled={!prevCueState}
  value="Load my prev Cue"
  class="btn btn-load-cue"
/>
<div class="clear"></div>

<style>
  .btn {
    float: right;
    padding: 0.4em 0.8em;
    font-size: var(--font-size);
    font-weight: bold;
    border: 1px solid #000;
    border-radius: 0.3em;
  }
  .clear {
    clear: both;
  }
  .btn-save-cue {
    background-color: var(--secondary-color);
  }
  .btn-load-cue {
    margin-right: 1em;
  }
</style>
