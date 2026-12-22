<script lang="ts">
  import type { Snippet } from 'svelte';
  import '../fonts.css';
  import '../app.css';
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
