<script lang="ts">
  import { tick } from 'svelte';
  import type { CueState } from '../types';
  import Form from './form.svelte';
  import RestoreCue from './restore-cue.svelte';

  let prevCueState: CueState | undefined = $state.raw();
  // bumped on every load, so the form is remounted with the loaded cue even when it is the same cue as last time
  let loads = $state(0);
  const onLoadPrevCue = async (cueState: CueState) => {
    prevCueState = cueState;
    loads++;
    // the remounted Performer field's autofocus only applies when nothing has focus, and the load button has it
    await tick();
    document.getElementById('performer')?.focus();
  };
</script>

{#snippet restore()}
  <RestoreCue {onLoadPrevCue} />
{/snippet}

<main class="workspace">
  {#key loads}
    <Form {...prevCueState?.input} {restore} />
  {/key}
</main>

<style>
  /* the rest of the viewport under the header: the form's boxes share it and scroll inside */
  .workspace {
    flex: 1 1 0;
    min-height: 0;
    display: flex;
    flex-direction: column;
  }
  @media (max-width: 760px) {
    .workspace {
      flex: none;
    }
  }
</style>
