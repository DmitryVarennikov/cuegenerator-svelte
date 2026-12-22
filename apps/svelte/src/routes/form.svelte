<script module lang="ts">
  import { cueGeneratorFactory, fileTypes } from '@cuegenerator-v2/core';
  import { cueStore } from '../stores';
  import type { CueInputState } from '../types';
  import TimingWarning from './timing-warning.svelte';

  const cueGenerator = cueGeneratorFactory();
</script>

<script lang="ts">
  // the initial values; the inputs below edit them in place
  let {
    performer = '',
    title = '',
    fileName = '',
    fileType = fileTypes[0],
    trackList = '',
    regionsList = ''
  }: Partial<CueInputState> = $props();

  const output = $derived(
    cueGenerator.createWithDiagnostics({ performer, title, fileName, fileType, trackList, regionsList })
  );
  const cue = $derived(output.cue);
  const diagnostics = $derived(output.diagnostics);

  $effect(() => {
    cueStore.set({
      input: { performer, title, fileName, fileType, trackList, regionsList },
      output: { cue, diagnostics }
    });
  });
</script>

<div class="container">
  <section class="panel panel-left">
    <label for="performer">Performer:</label>
    <!-- svelte-ignore a11y_autofocus -->
    <input type="text" name="performer" id="performer" autocomplete="off" autofocus={true} bind:value={performer} />
    <label for="title">Title:</label>
    <input type="text" name="title" id="title" autocomplete="off" bind:value={title} />
    <label for="fileName">File name:</label>
    <input type="text" name="fileName" id="fileName" autocomplete="off" bind:value={fileName} />
    <label for="fileType">File type:</label>
    <select name="fileType" id="fileType" bind:value={fileType}>
      {#each fileTypes as fileType (fileType)}
        <option value={fileType}>{fileType}</option>
      {/each}
    </select>
    <label for="trackList">Tracklist:</label>
    <textarea name="trackList" id="trackList" autocomplete="off" bind:value={trackList}></textarea>
    <label for="regionsList">Timings: <sup><a target="_blank" href="/help">Help</a></sup></label>
    <textarea name="regionsList" id="regionsList" autocomplete="off" bind:value={regionsList}></textarea>
  </section>
  <section class="panel panel-right">
    <TimingWarning
      timingWarning={diagnostics?.timingWarning ?? 'none'}
      durationsConverted={diagnostics?.durationsConverted ?? false}
    />
    <textarea id="cue" readonly wrap="off" value={cue}></textarea>
  </section>
</div>

<style>
  .container {
    margin-top: 2em;
    display: grid;
    gap: 1em;
    grid-template-columns: 1fr 1fr;
    height: 100%;
  }
  .panel {
    display: grid;
  }
  .panel-left {
    grid-template-columns: 100px 1fr;
    grid-template-rows: repeat(4, auto) 1fr auto;
  }
  .panel-right {
    grid-template-rows: auto 1fr;
  }
  input,
  select,
  textarea {
    resize: none;
    background-color: #fff9e6;
    border: 1px solid #000;
    resize: none;
    border-radius: 0.2em;
    margin-bottom: 0.2em;
  }
  input,
  select {
    height: 1.8em;
  }
  #regionsList {
    height: 10em;
  }
  label sup {
    font-size: 0.7em;
  }
  /* the rows are 0.2em apart: a ring 1px off the field stays clear of the next one */
  select:focus-visible,
  textarea:focus-visible,
  input:focus-visible {
    outline-offset: 1px;
  }
  #cue {
    background-image: url(/images/read-only.gif);
    background-position: 50%;
    background-repeat: no-repeat;
    /* a cue line never wraps: the box scrolls sideways instead */
    white-space: pre;
    overflow-wrap: normal;
    overflow-x: auto;
  }
  /* one column on narrow screens: the form first, the cue after it */
  @media (max-width: 760px) {
    .container {
      grid-template-columns: minmax(0, 1fr);
      height: auto;
    }
    .panel-left {
      grid-template-columns: 100px minmax(0, 1fr);
    }
    #trackList {
      height: 12em;
    }
    #cue {
      height: 24em;
    }
  }
</style>
