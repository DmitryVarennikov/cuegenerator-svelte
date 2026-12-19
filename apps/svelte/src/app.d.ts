// See https://kit.svelte.dev/docs/types#app
// for information about these interfaces
declare global {
  /** The build version (short git sha or 'dev'), see `vite.config.ts` */
  const __APP_VERSION__: string;

  namespace App {
    // interface Error {}
    // interface Locals {}
    // interface PageData {}
    // interface Platform {}
  }
}

export {};
