<script module lang="ts">
  import { onMount } from 'svelte';
  import { apiCueCounterStore } from '../stores';
  import { apiService } from '../services';

  // A Google Form: anyone can leave feedback in plain English, without a GitHub account,
  // and it adds nothing to the API or Firestore.
  const feedbackFormUrl = 'https://forms.gle/kqQSZgrCLFnGG7rD7';
</script>

<script lang="ts">
  onMount(async () => {
    const counter = await apiService.getCounter();
    apiCueCounterStore.set(counter);
  });
</script>

<div class="grid">
  <a href="/"><img src="images/CUEgenerator.png" alt="Cuegenerator logo" /></a>
  <div title="cues-counter">{$apiCueCounterStore}</div>
  <a class="feedback" href={feedbackFormUrl} target="_blank" rel="noopener noreferrer">Feedback</a>
</div>

<style>
  .grid {
    display: grid;
    grid-template-columns: 217px 1fr auto;
  }
  .feedback {
    align-self: start;
  }
</style>
