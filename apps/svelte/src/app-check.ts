import type { FirebaseApp } from 'firebase/app';
import { getToken, initializeAppCheck, ReCaptchaEnterpriseProvider, type AppCheck } from 'firebase/app-check';
import { firebaseApp } from './firebase';

/** The header the server reads the App Check token from (the Firebase SDKs' standard one). */
export const APP_CHECK_HEADER = 'X-Firebase-AppCheck';

/**
 * The longest an API call waits for an App Check token before it goes without one. The first token of a page load
 * needs reCAPTCHA Enterprise's scripts (loaded when App Check starts), an attestation and the exchange with
 * content-firebaseappcheck.googleapis.com: usually well under a second, and it falls on the page-load counter read.
 * After that the SDK keeps a fresh token in memory by itself: with `isTokenAutoRefreshEnabled` (and the app's
 * `automaticDataCollectionEnabled`, true by default) `initializeAppCheck` registers an internal token listener, which
 * starts the SDK's refresher. It exchanges a new token at about issue time + 50% of the TTL + 5 min (at the latest
 * 5 min before expiry), in hidden tabs too, and pauses while offline. So later calls, saves included, normally get the
 * token at once and never wait.
 *
 * The wait matters on a cold path only (the first token not yet exchanged, or after OS sleep or offline), and there
 * the POST of a save waits too: a tab closed in that window loses the save. So it is short, the same for every call.
 * On a cold page load the counter read gives up after 500 ms and goes without the header; the attempt keeps running in
 * the background, and later saves get its token at once. The server only monitors App Check: a request logged
 * `missing` loses nothing.
 */
export const APP_CHECK_TOKEN_TIMEOUT_MS = 500;

/**
 * Starts App Check (reCAPTCHA Enterprise) on the Firebase app, or gives undefined without a Firebase app, without a
 * site key (development and unit tests) or outside the browser (prerender). Never throws: the site works without it.
 */
export function createAppCheck(
  app: FirebaseApp | undefined,
  siteKey: string | undefined,
  inBrowser = typeof window !== 'undefined'
): AppCheck | undefined {
  if (!app || !siteKey || !inBrowser) return undefined;
  try {
    return initializeAppCheck(app, {
      provider: new ReCaptchaEnterpriseProvider(siteKey),
      isTokenAutoRefreshEnabled: true
    });
  } catch (e) {
    // eslint-disable-next-line no-console -- why App Check is off, the error's message only; expires 2027-06-30; approved-by: DmitryVarennikov
    console.warn('App Check is off:', e instanceof Error ? e.message : e);
    return undefined;
  }
}

/**
 * How long a timed-out App Check attempt keeps later calls from waiting (see `createAppCheckTokenGetter`): just past
 * the SDK's 60 s deadline for one exchange (`EXCHANGE_TOKEN_TIMEOUT` in `@firebase/app-check`). That deadline does not
 * cover the SDK's open of IndexedDB, which has no timeout: if the open hangs, the attempt never settles. After this
 * age the next call waits for a token again, with a fresh getToken, so a tab is not left without the header for the
 * rest of its life (under enforcement it would be locked out).
 */
export const APP_CHECK_STALL_MAX_AGE_MS = 65_000;

/**
 * Gives a function that resolves the current App Check token, or undefined (send the request without one) when there
 * is no App Check, getToken rejects (any SDK error), or no token comes within the timeout. It never rejects.
 *
 * Fail fast: once an attempt has timed out, later calls do not wait while it is still pending (reCAPTCHA stuck
 * loading); they go without a token at once. Once it has settled (the SDK gives up on an exchange after 60 s), or at
 * the latest `APP_CHECK_STALL_MAX_AGE_MS` after it started, the next call waits for a token again.
 */
export function createAppCheckTokenGetter(
  appCheck: AppCheck | undefined,
  timeoutMs = APP_CHECK_TOKEN_TIMEOUT_MS,
  stallMaxAgeMs = APP_CHECK_STALL_MAX_AGE_MS
): () => Promise<string | undefined> {
  if (!appCheck) return async () => undefined;
  // the timed-out attempt still pending, and when it started (wall clock, so that OS sleep counts too)
  let stalled: { attempt: Promise<unknown>; startedAt: number } | undefined;
  return async () => {
    if (stalled && Date.now() - stalled.startedAt < stallMaxAgeMs) return undefined;
    stalled = undefined;
    const startedAt = Date.now();
    // getToken(…, false) reuses the token the SDK holds; it rejects on any SDK error (reCAPTCHA, exchange, throttle)
    const attempt = Promise.resolve()
      .then(() => getToken(appCheck, false))
      .then(result => result?.token || undefined)
      .catch(() => undefined);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timedOut = new Promise<'timeout'>(resolve => (timer = setTimeout(() => resolve('timeout'), timeoutMs)));
    const token = await Promise.race([attempt, timedOut]);
    clearTimeout(timer);
    if (token !== 'timeout') return token;
    const current = { attempt, startedAt };
    stalled = current;
    // a later attempt may have replaced this one (after the maximum age): leave that one alone
    void attempt.finally(() => {
      if (stalled === current) stalled = undefined;
    });
    return undefined;
  };
}

/** The site's App Check, on the one Firebase app; undefined without a site key (development, unit tests). */
export const appCheck = createAppCheck(firebaseApp, import.meta.env.VITE_RECAPTCHA_SITE_KEY);
