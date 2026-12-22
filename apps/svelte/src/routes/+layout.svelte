<script lang="ts">
  import type { Snippet } from 'svelte';
  import Header from './header.svelte';

  let { children }: { children: Snippet } = $props();
</script>

<svelte:head>
  <title>{import.meta.env.VITE_APP_TITLE}</title>
</svelte:head>

<div class="container">
  <Header />
  {@render children()}
</div>

<style>
  :root {
    --font-size: 17px;
    --primary-color: #fff9e6;
    --secondary-color: #fcdf79;
    --tertiary-color: #4d4d4d;
    /* the keyboard focus ring: the accent on the dark page (6.4:1 to --tertiary-color) */
    --focus-ring-color: var(--secondary-color);
    /* where the ring sits on a light background (cream or the accent) */
    --focus-ring-color-on-light: #000;
  }
  :global(body) {
    margin: 0;
    padding: 0;
    background-color: var(--tertiary-color);
    color: var(--primary-color);
    font-family: 'Trebuchet MS', Arial, Tahoma;
    font-size: var(--font-size);
  }
  :global(a) {
    color: var(--secondary-color);
  }
  /* every link and control shows where the keyboard is; a light background sets --focus-ring-color-on-light instead */
  :global(:focus-visible) {
    outline: 2px solid var(--focus-ring-color);
    outline-offset: 2px;
  }
  .container {
    margin: auto;
    margin-top: 2em;
    width: 100%;
    max-width: 1024px;
    /* this is an approximate subtraction */
    height: calc(100vh - 2em - 2em - 1em - 2em - 4em);
  }
  /* one column on narrow screens: the page grows with its content, with a margin off the screen's edges */
  @media (max-width: 760px) {
    .container {
      box-sizing: border-box;
      height: auto;
      margin-top: 1em;
      padding: 0 0.75em 1em;
    }
  }
</style>
