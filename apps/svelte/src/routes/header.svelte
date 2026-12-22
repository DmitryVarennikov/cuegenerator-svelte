<script module lang="ts">
  import { onMount } from 'svelte';
  import { apiCueCounterStore } from '../stores';
  import { apiService } from '../services';
  import { formatCueCount } from '../counter';

  // A Google Form: anyone can leave feedback in plain English, without a GitHub account,
  // and it adds nothing to the API or Firestore.
  const feedbackFormUrl = 'https://forms.gle/kqQSZgrCLFnGG7rD7';
</script>

<script lang="ts">
  onMount(async () => {
    const counter = await apiService.getCounter();
    // no count (the call failed): the counter stays hidden, unless a save has brought one meanwhile
    if (counter !== undefined) apiCueCounterStore.set(counter);
  });
</script>

<header class="grid">
  <a class="logo" href="/"><img src="images/CUEgenerator.png" width="217" height="58" alt="Cuegenerator logo" /></a>
  {#if $apiCueCounterStore !== undefined}
    <p class="counter" data-testid="cues-counter">{formatCueCount($apiCueCounterStore)}</p>
  {/if}
  <a class="feedback" href={feedbackFormUrl} target="_blank" rel="noopener noreferrer">Feedback</a>
</header>

<style>
  .grid {
    display: grid;
    grid-template-columns: 217px 1fr auto;
    grid-template-areas: 'logo counter feedback';
  }
  .logo {
    grid-area: logo;
    align-self: start;
    justify-self: start;
  }
  .logo img {
    max-width: 100%;
    height: auto;
  }
  .counter {
    grid-area: counter;
    margin: 0;
  }
  .feedback {
    grid-area: feedback;
    align-self: start;
  }
  @media (max-width: 760px) {
    .grid {
      grid-template-columns: minmax(0, 217px) 1fr;
      grid-template-areas:
        'logo feedback'
        'counter counter';
      column-gap: 1em;
    }
    .feedback {
      justify-self: end;
    }
    .counter {
      margin-top: 0.5em;
    }
  }
</style>
