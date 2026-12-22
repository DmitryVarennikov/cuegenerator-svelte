<script module lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { apiCueCounterStore } from '../stores';
  import { apiService } from '../services';
  import { counterChars, cueCountParts, formatCueCount, type CounterChar } from '../counter';

  // A Google Form: anyone can leave feedback in plain English, without a GitHub account,
  // and it adds nothing to the API or Firestore.
  const feedbackFormUrl = 'https://forms.gle/kqQSZgrCLFnGG7rD7';
</script>

<script lang="ts">
  onMount(async () => {
    // no count (the call failed) is ignored: the counter stays hidden, unless a save has brought one meanwhile
    apiCueCounterStore.set(await apiService.getCounter());
  });

  // the count shown, each character of its number with the one it rolls from: a save that the server counted (a
  // higher count) rolls the changed digits up; the first count, a lower one or the same one (the store skips it) do not
  let shown: { count: number; chars: CounterChar[]; words: string } | undefined = $state();
  onDestroy(
    apiCueCounterStore.subscribe(count => {
      if (count === undefined) return;
      const { number, words } = cueCountParts(count);
      const from = shown && count > shown.count ? cueCountParts(shown.count).number : undefined;
      shown = { count, chars: counterChars(number, from), words };
    })
  );
</script>

<header class="grid">
  <a class="logo" href="/">
    <!-- the mark: C in a square, U, E, an underline and GENERATOR., in the accent; vector, so crisp at any DPR -->
    <svg role="img" aria-labelledby="logo-title" viewBox="0 0 217 57" width="198" height="52">
      <title id="logo-title">Cuegenerator</title>
      <g fill="none" stroke="currentColor">
        <rect x="1.5" y="1.5" width="53" height="53" stroke-width="3" />
        <path d="M39.5 17.4A15 15 0 1 0 39.5 36.6" stroke-width="6" />
        <path d="M73.5 15V33.5A9 9 0 0 0 91.5 33.5V15" stroke-width="5" />
        <path d="M136 17.5H119.5V42.5H136M119.5 30H133" stroke-width="5" />
      </g>
      <rect x="64" y="51" width="84" height="3" fill="currentColor" />
      <text x="152" y="54" textLength="64" lengthAdjust="spacingAndGlyphs" fill="currentColor">GENERATOR.</text>
    </svg>
  </a>
  {#if shown}
    <!-- a screen reader gets the sentence whole, as one run of text (not a live region); the rolling number, one box
         per character, and the digit it rolls from (drawn by CSS) are hidden from it, so it never reads them apart -->
    <p class="counter" data-testid="cues-counter">
      <span class="visually-hidden">{formatCueCount(shown.count)}</span>
      <span aria-hidden="true">
        <span class="number">
          {#key shown}{#each shown.chars as { char, from }, i (i)}<span class="digit">
                <span class={['reel', { roll: from !== undefined }]} data-from={from}>{char}</span>
              </span>{/each}{/key}
        </span>
        {shown.words}
      </span>
    </p>
  {/if}
  <a class="feedback" href={feedbackFormUrl} target="_blank" rel="noopener noreferrer">Feedback</a>
</header>

<style>
  .grid {
    display: grid;
    grid-template-columns: auto 1fr auto;
    grid-template-areas: 'logo counter feedback';
    align-items: center;
    column-gap: 1.5rem;
  }
  .logo {
    grid-area: logo;
    display: block;
    color: var(--color-accent);
    line-height: 0;
    border-radius: 2px;
  }
  .logo svg {
    display: block;
    max-width: 100%;
    height: auto;
  }
  .logo text {
    font-family: var(--font-sans);
    font-weight: var(--font-weight-strong);
    font-size: 10.5px;
  }
  .counter {
    grid-area: counter;
    margin: 0;
    color: var(--color-text-secondary);
    font-size: var(--font-size-small);
    font-variant-numeric: tabular-nums;
  }
  /* each character in a window of its own height; a reel slides its old character up and out, the new one in */
  .digit {
    display: inline-block;
    /* the window as tall as a digit (and a comma's tail), so mid-roll the two digits share it */
    line-height: 1.1;
    clip-path: inset(0);
  }
  .reel {
    display: inline-block;
    position: relative;
  }
  .reel.roll {
    animation: roll var(--duration-roll) var(--ease-enter) backwards;
  }
  /* the old character, above the new one: decoration, with no text for assistive technology (the "/ ''") */
  .reel.roll::before {
    content: attr(data-from);
    content: attr(data-from) / '';
    position: absolute;
    left: 0;
    bottom: 100%;
  }
  @keyframes roll {
    from {
      transform: translateY(100%);
    }
  }
  .feedback {
    grid-area: feedback;
    font-size: var(--font-size-label);
  }
  @media (max-width: 760px) {
    .grid {
      grid-template-columns: minmax(0, auto) 1fr;
      grid-template-areas:
        'logo feedback'
        'counter counter';
      column-gap: 1em;
    }
    .logo svg {
      width: 152px;
    }
    .feedback {
      justify-self: end;
    }
    .counter {
      margin-top: 0.5em;
    }
  }
</style>
