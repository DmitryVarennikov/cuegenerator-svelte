import type { FirebaseApp } from 'firebase/app';
import { initializeAnalytics, logEvent, type Analytics } from 'firebase/analytics';
import type { ApiRequest, ApiResponse, TimingWarning } from './types';
import { firebaseApp } from './firebase';
import { APP_CHECK_HEADER, appCheck, createAppCheckTokenGetter } from './app-check';
import { toCueCount } from './counter';

// NOTE: exported only for the test purpose
export class ApiService {
  private readonly baseUrl: string;
  private readonly appCheckToken: () => Promise<string | undefined>;
  /**
   * @param baseUrl origin the API calls go to. Empty (the default, see `.env.*`): same-origin relative URLs (`/api`,
   * `/api/counter`), served by the Firebase Hosting rewrite in production and the Vite proxy in development.
   * @param appCheckToken gives the App Check token for the /api/counter calls, or undefined to send them without it
   * (see `createAppCheckTokenGetter`); it must never reject. The default sends none.
   */
  constructor(
    baseUrl: string = import.meta.env.VITE_API_BASE_URL ?? '',
    appCheckToken: () => Promise<string | undefined> = async () => undefined
  ) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.appCheckToken = appCheckToken;
  }
  // one promise, so concurrent calls share a single token request
  private token?: Promise<string>;

  private fetchToken(): Promise<string> {
    if (!this.token) {
      const pending = fetch(this.baseUrl + '/api')
        .then(res => res.json() as Promise<ApiResponse['getToken']['body']>)
        .then(body => body.token);
      this.token = pending;
      // a failed or empty token is not kept: the next call asks for a new one
      pending.then(
        token => token || this.dropToken(pending),
        () => this.dropToken(pending)
      );
    }
    return this.token;
  }
  /** Forgets the given token, unless another call already replaced it: concurrent 401s then refetch it only once. */
  private dropToken(stale: Promise<string>) {
    if (this.token === stale) this.token = undefined;
  }
  /**
   * Sends the request with the token. The API answers 401 to an expired (after 1 hour) or invalid token: then the
   * token is fetched again and the request sent once more, and whatever that second response is, it is returned.
   * Each send also carries the App Check token when there is one; without one the request goes as before. It is asked
   * for once per call, in parallel with the token (never longer than its timeout), and the retry reuses it: a 401 is
   * about the token, not App Check, so the retry does not wait for App Check again. GET /api, the token endpoint, gets
   * no App Check token: the server only checks App Check on /counter.
   */
  private async authorizedFetch(
    path: string,
    init: { method?: 'POST'; headers?: Record<string, string>; body?: string } = {}
  ) {
    const appCheckTokenOnce = this.appCheckToken();
    const send = async (token: Promise<string>) => {
      const [jwt, appCheckToken] = await Promise.all([token, appCheckTokenOnce]);
      const headers = {
        ...init.headers,
        Authorization: `Bearer ${jwt}`,
        ...(appCheckToken ? { [APP_CHECK_HEADER]: appCheckToken } : {})
      };
      return fetch(this.baseUrl + path, { ...init, headers });
    };
    const token = this.fetchToken();
    const res = await send(token);
    if (res.status !== 401) return res;
    this.dropToken(token);
    return send(this.fetchToken());
  }
  /** The count of cues made, or undefined when there is none to show: a failed call, an error answer, no count. */
  async getCounter(): Promise<number | undefined> {
    try {
      const res = await this.authorizedFetch('/api/counter');
      // an error answer is logged below with its status only (never the token nor the body)
      if (!res.ok) throw new Error(`GET /api/counter answered ${res.status}`);
      return toCueCount(((await res.json()) as Partial<ApiResponse['getCounter']['body']> | null)?.counter);
    } catch (e) {
      // eslint-disable-next-line no-console -- a failed counter call, the error only (no token, no request body); expires 2027-06-30; approved-by: DmitryVarennikov
      console.error(e);
      return undefined;
    }
  }
  /** Posts a saved cue; gives the API's new counter, or undefined when the call failed or the answer has no number. */
  async postCounter(body: ApiRequest['postCounter']['payload']): Promise<number | undefined> {
    try {
      const res = await this.authorizedFetch('/api/counter', {
        headers: { 'Content-Type': 'application/json' },
        method: 'POST',
        body: JSON.stringify(body)
      });
      // A number means the API accepted the cue (createCounterPoster in save.ts records it as posted); anything else
      // gives undefined. Whether the number can be shown is the counter store's call (apiCueCounterStore).
      const counter = ((await res.json()) as Partial<ApiResponse['postCounter']['body']> | null)?.counter;
      return typeof counter === 'number' ? counter : undefined;
    } catch (e) {
      // eslint-disable-next-line no-console -- a failed counter call, the error only (no token, no request body); expires 2027-06-30; approved-by: DmitryVarennikov
      console.error(e);
      return undefined;
    }
  }
}

export enum AnalyticsEvent {
  CUE_FILE_SAVED = 'cue_file_saved',
  CUE_COPIED = 'cue_copied',
  PREV_CUE_LOADED = 'prev_cue_loaded',
  TIMING_WARNING_SHOWN = 'timing_warning_shown'
}

// NOTE: exported only for the test purpose
export class AnalyticService {
  private analytics?: Analytics;
  /** Without a Firebase app (no Firebase config) nothing is initialised and no event is logged. */
  constructor(app: FirebaseApp | undefined) {
    if (app) this.analytics = initializeAnalytics(app);
  }

  private logEvent(event: AnalyticsEvent, params?: Record<string, string>) {
    if (this.analytics) logEvent<AnalyticsEvent>(this.analytics, event, params);
  }
  logCueFileSaved() {
    this.logEvent(AnalyticsEvent.CUE_FILE_SAVED);
  }
  logCueCopied() {
    this.logEvent(AnalyticsEvent.CUE_COPIED);
  }
  logPrevCueLoaded() {
    this.logEvent(AnalyticsEvent.PREV_CUE_LOADED);
  }
  logTimingWarningShown(warning: Exclude<TimingWarning, 'none'>) {
    this.logEvent(AnalyticsEvent.TIMING_WARNING_SHOWN, { warning_type: warning });
  }
}

export const apiService = new ApiService(undefined, createAppCheckTokenGetter(appCheck));
export const analyticService = new AnalyticService(firebaseApp);
