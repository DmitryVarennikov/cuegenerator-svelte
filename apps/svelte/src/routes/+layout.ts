export const ssr = false;
// This can be false if you're using a fallback (i.e. SPA mode)
export const prerender = true;

// eslint-disable-next-line no-console -- logs only the build mode, to tell a deployed build apart; expires 2027-06-30; approved-by: DmitryVarennikov
console.log('App started', { MODE: import.meta.env.MODE });
