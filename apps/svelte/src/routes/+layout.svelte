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
  /* the page fills the viewport: the header, then the page's own content takes the rest (the form page lays its
     boxes out in it, so they scroll inside and the page does not; the help page grows past it and scrolls) */
  .container {
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    min-height: 100dvh;
    width: 100%;
    max-width: 1024px;
    margin: 0 auto;
    padding: 2rem 0 1.5rem;
  }
  /* one column on narrow screens: the page grows with its content, with a margin off the screen's edges */
  @media (max-width: 760px) {
    .container {
      padding: 1rem 0.75rem;
    }
  }
</style>
