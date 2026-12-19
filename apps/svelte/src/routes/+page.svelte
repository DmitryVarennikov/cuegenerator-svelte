<script lang="ts">
  import type { CueState } from '../types';
  import CueButtons from './cue-buttons.svelte';
  import Form from './form.svelte';

  let prevCueState: CueState | undefined = $state.raw();
  // bumped on every load, so the form is remounted with the loaded cue even when it is the same cue as last time
  let loads = $state(0);
  const onLoadPrevCue = (cueState: CueState) => {
    prevCueState = cueState;
    loads++;
  };
</script>

<CueButtons {onLoadPrevCue} />
{#key loads}
  <Form {...prevCueState?.input} />
{/key}
