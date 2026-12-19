import adapter from '@sveltejs/adapter-static';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';

/** @type {import('@sveltejs/kit').Config} */
const config = {
  // Consult https://kit.svelte.dev/docs/integrations#preprocessors
  // for more information about preprocessors
  preprocess: vitePreprocess(),

  compilerOptions: {
    // every component of the app in runes mode; libraries keep the mode they were written in
    runes: ({ filename }) => (filename.split(/[/\\]/).includes('node_modules') ? undefined : true)
  },

  kit: {
    adapter: adapter({
      pages: 'public',
      assets: 'public',
      fallback: null,
      precompress: false
    })
  }
};

export default config;
