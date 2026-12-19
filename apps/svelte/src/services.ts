import type { FirebaseApp } from 'firebase/app';
import { initializeAnalytics, logEvent, type Analytics } from 'firebase/analytics';
import type { ApiRequest, ApiResponse, TimingWarning } from './types';
import { firebaseApp } from './firebase';

// NOTE: exported only for the test purpose
export class ApiService {
  private readonly baseUrl: string;
  /**
   * @param baseUrl origin the API calls go to. Empty (the default, see `.env.*`): same-origin relative URLs (`/api`,
   * `/api/counter`), served by the Firebase Hosting rewrite in production and the Vite proxy in development.
   */
  constructor(baseUrl: string = import.meta.env.VITE_API_BASE_URL ?? '') {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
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
   */
  private async authorizedFetch(
    path: string,
    init: { method?: 'POST'; headers?: Record<string, string>; body?: string } = {}
  ) {
    const send = (token: string) =>
      fetch(this.baseUrl + path, { ...init, headers: { ...init.headers, Authorization: `Bearer ${token}` } });
    const token = this.fetchToken();
    const res = await send(await token);
    if (res.status !== 401) return res;
    this.dropToken(token);
    return send(await this.fetchToken());
  }
  async getCounter(): Promise<number> {
    try {
      const res = await this.authorizedFetch('/api/counter');
      return ((await res.json()) as ApiResponse['getCounter']['body']).counter;
    } catch (e) {
      console.error(e);
      return 0;
    }
  }
  async postCounter(body: ApiRequest['postCounter']['payload']): Promise<number | undefined> {
    try {
      const res = await this.authorizedFetch('/api/counter', {
        headers: { 'Content-Type': 'application/json' },
        method: 'POST',
        body: JSON.stringify(body)
      });
      return ((await res.json()) as ApiResponse['postCounter']['body']).counter;
    } catch (e) {
      console.error(e);
      return undefined;
    }
  }
}

export enum AnalyticsEvent {
  CUE_FILE_SAVED = 'cue_file_saved',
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
  logPrevCueLoaded() {
    this.logEvent(AnalyticsEvent.PREV_CUE_LOADED);
  }
  logTimingWarningShown(warning: Exclude<TimingWarning, 'none'>) {
    this.logEvent(AnalyticsEvent.TIMING_WARNING_SHOWN, { warning_type: warning });
  }
}

export const apiService = new ApiService();
export const analyticService = new AnalyticService(firebaseApp);
