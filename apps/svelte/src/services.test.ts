import { describe, it, expect, vi, beforeEach, afterEach, type MockInstance } from 'vitest';
import type { FirebaseApp } from 'firebase/app';
import { initializeAnalytics, logEvent, type Analytics } from 'firebase/analytics';
import { getToken, type AppCheck } from 'firebase/app-check';
import { AnalyticService, ApiService } from './services';
import { createAppCheckTokenGetter } from './app-check';

vi.mock('firebase/analytics', () => ({ initializeAnalytics: vi.fn(), logEvent: vi.fn() }));
vi.mock('firebase/app-check', () => ({
  initializeAppCheck: vi.fn(),
  getToken: vi.fn(),
  ReCaptchaEnterpriseProvider: vi.fn()
}));

type Reply = { status: number; body: unknown };
const ok = (body: unknown): Reply => ({ status: 200, body });
const unauthorized: Reply = { status: 401, body: { error: 'unauthorized' } };

/**
 * Stubs fetch: each GET /api answers the next token (token-1, token-2, ...) and each /api/counter call takes the
 * next reply from the given list. Returns the calls made, as "GET /api" or "POST /api/counter <token>".
 */
function stubApi(counterReplies: Reply[]) {
  const calls: string[] = [];
  let tokens = 0;
  const fetchStub = vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    if (url.endsWith('/api')) {
      calls.push(`${method} /api`);
      return new Response(JSON.stringify({ token: `token-${++tokens}` }));
    }
    const auth = (init?.headers as Record<string, string>).Authorization;
    calls.push(`${method} /api/counter ${auth.replace('Bearer ', '')}`);
    const reply = counterReplies.shift();
    if (!reply) throw new Error('unexpected counter call');
    return new Response(JSON.stringify(reply.body), { status: reply.status });
  });
  vi.stubGlobal('fetch', fetchStub);
  return calls;
}

const payload = {
  performer: 'Kreator',
  title: 'Outcast',
  fileName: 'outcast.aac',
  fileType: 'AAC',
  trackList: 'Forever',
  regionsList: '',
  cue: 'PERFORMER "Kreator"\n',
  saveSource: 'download' as const
};

describe('ApiService', () => {
  let consoleError: MockInstance;
  beforeEach(() => {
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('fetches the token once and reuses it', async () => {
    const calls = stubApi([ok({ counter: 42 }), ok({ counter: 43 })]);
    const api = new ApiService();

    expect(await api.getCounter()).toBe(42);
    expect(await api.postCounter(payload)).toBe(43);
    expect(calls).toEqual(['GET /api', 'GET /api/counter token-1', 'POST /api/counter token-1']);
  });

  it('on a 401 to GET /api/counter, fetches a new token and retries once', async () => {
    const calls = stubApi([ok({ counter: 42 }), unauthorized, ok({ counter: 43 })]);
    const api = new ApiService();

    expect(await api.getCounter()).toBe(42);
    expect(await api.getCounter()).toBe(43);
    expect(calls).toEqual([
      'GET /api',
      'GET /api/counter token-1',
      'GET /api/counter token-1',
      'GET /api',
      'GET /api/counter token-2'
    ]);
  });

  it('on a 401 to POST /api/counter, fetches a new token and retries once', async () => {
    const calls = stubApi([unauthorized, ok({ counter: 43 })]);
    const api = new ApiService();

    expect(await api.postCounter(payload)).toBe(43);
    expect(calls).toEqual(['GET /api', 'POST /api/counter token-1', 'GET /api', 'POST /api/counter token-2']);
  });

  it('sends the payload again on the retry', async () => {
    stubApi([unauthorized, ok({ counter: 43 })]);
    await new ApiService().postCounter(payload);

    const posts = vi.mocked(fetch).mock.calls.filter(([, init]) => init?.method === 'POST');
    expect(posts).toHaveLength(2);
    expect(posts.map(([, init]) => JSON.parse(init?.body as string))).toEqual([payload, payload]);
    expect(posts.map(([, init]) => (init?.headers as Record<string, string>)['Content-Type'])).toEqual([
      'application/json',
      'application/json'
    ]);
  });

  it('a second 401 to GET is not retried again, and gives no counter as before', async () => {
    const calls = stubApi([unauthorized, unauthorized]);

    expect(await new ApiService().getCounter()).toBeUndefined();
    expect(calls).toEqual(['GET /api', 'GET /api/counter token-1', 'GET /api', 'GET /api/counter token-2']);
  });

  it('a second 401 to POST is not retried again and gives undefined, so the save stays retryable', async () => {
    const calls = stubApi([unauthorized, unauthorized, ok({ counter: 43 })]);
    const api = new ApiService();

    expect(await api.postCounter(payload)).toBeUndefined();
    expect(calls).toEqual(['GET /api', 'POST /api/counter token-1', 'GET /api', 'POST /api/counter token-2']);

    // the next save tries the new token first
    expect(await api.postCounter(payload)).toBe(43);
    expect(calls.slice(4)).toEqual(['POST /api/counter token-2']);
  });

  it('concurrent calls that all get a 401 share one token refetch', async () => {
    const calls = stubApi([
      unauthorized,
      unauthorized,
      unauthorized,
      ok({ counter: 42 }),
      ok({ counter: 43 }),
      ok({ counter: 44 })
    ]);
    const api = new ApiService();

    // all three are sent with token-1 and get a 401
    const results = await Promise.all([api.getCounter(), api.postCounter(payload), api.postCounter(payload)]);

    expect(results.sort()).toEqual([42, 43, 44]);
    expect(calls.filter(call => call === 'GET /api')).toEqual(['GET /api', 'GET /api']);
    expect(calls.filter(call => call.endsWith('token-1'))).toHaveLength(3);
    expect(calls.filter(call => call.endsWith('token-2'))).toHaveLength(3);
  });

  it('a non-401 error does not refetch the token', async () => {
    const calls = stubApi([
      { status: 500, body: 'Internal Server Error' },
      { status: 403, body: { error: 'forbidden' } }
    ]);
    const api = new ApiService();

    expect(await api.postCounter(payload)).toBeUndefined();
    expect(await api.getCounter()).toBeUndefined();
    expect(calls).toEqual(['GET /api', 'POST /api/counter token-1', 'GET /api/counter token-1']);
  });

  it('gives no count, never 0, when the answer has none: a 0, a non-number, null or an empty body', async () => {
    stubApi([ok({ counter: 0 }), ok({ counter: '42' }), ok(null), ok({})]);
    const api = new ApiService();

    for (let i = 0; i < 4; i++) expect(await api.getCounter()).toBeUndefined();
  });

  it('logs an error answer to GET with its status only, and gives no count', async () => {
    stubApi([{ status: 403, body: { error: 'forbidden' } }]);

    expect(await new ApiService().getCounter()).toBeUndefined();
    expect(consoleError).toHaveBeenCalledOnce();
    const [logged] = consoleError.mock.calls[0];
    expect(logged).toBeInstanceOf(Error);
    expect((logged as Error).message).toBe('GET /api/counter answered 403');
  });

  it("gives the POST answer's number as is, so the save counts as posted exactly as before", async () => {
    stubApi([ok({ counter: 43 }), ok({ counter: 0 }), ok({ counter: -1 }), ok({ counter: 1.5 })]);
    const api = new ApiService();

    for (const expected of [43, 0, -1, 1.5]) expect(await api.postCounter(payload)).toBe(expected);
  });

  it('a POST answer without a number gives undefined: a string, null, no counter, no body', async () => {
    stubApi([ok({ counter: '48213' }), ok({ counter: null }), ok({}), ok(null)]);
    const api = new ApiService();

    for (let i = 0; i < 4; i++) expect(await api.postCounter(payload)).toBeUndefined();
  });

  it('gives no count when the answer is not JSON', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        url.endsWith('/api')
          ? new Response(JSON.stringify({ token: 'token-1' }))
          : new Response('<html>Bad Gateway</html>', { status: 502 })
      )
    );

    expect(await new ApiService().getCounter()).toBeUndefined();
  });

  it('with an empty base (the default), calls the API on the same origin with relative URLs', async () => {
    stubApi([ok({ counter: 42 }), ok({ counter: 43 })]);
    const api = new ApiService('');

    await api.getCounter();
    await api.postCounter(payload);
    expect(vi.mocked(fetch).mock.calls.map(([url]) => url)).toEqual(['/api', '/api/counter', '/api/counter']);
  });

  it('without a configured base (VITE_API_BASE_URL unset), calls relative URLs', async () => {
    vi.stubEnv('VITE_API_BASE_URL', undefined);
    stubApi([ok({ counter: 42 })]);

    await new ApiService().getCounter();
    expect(vi.mocked(fetch).mock.calls.map(([url]) => url)).toEqual(['/api', '/api/counter']);
  });

  it('takes the base from VITE_API_BASE_URL', async () => {
    vi.stubEnv('VITE_API_BASE_URL', 'https://api.example.test');
    stubApi([ok({ counter: 42 })]);

    await new ApiService().getCounter();
    expect(vi.mocked(fetch).mock.calls.map(([url]) => url)).toEqual([
      'https://api.example.test/api',
      'https://api.example.test/api/counter'
    ]);
  });

  it('with a base URL, calls the API on that origin, with or without a trailing slash', async () => {
    for (const base of ['https://api.example.test', 'https://api.example.test/']) {
      stubApi([ok({ counter: 42 }), ok({ counter: 43 })]);
      const api = new ApiService(base);

      await api.getCounter();
      await api.postCounter(payload);
      expect(vi.mocked(fetch).mock.calls.map(([url]) => url)).toEqual([
        'https://api.example.test/api',
        'https://api.example.test/api/counter',
        'https://api.example.test/api/counter'
      ]);
      vi.unstubAllGlobals();
    }
  });

  it('a failed token fetch is not kept: the next call fetches the token again', async () => {
    const calls = stubApi([ok({ counter: 42 })]);
    vi.mocked(fetch).mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const api = new ApiService();

    expect(await api.getCounter()).toBeUndefined();
    expect(await api.getCounter()).toBe(42);
    expect(calls).toEqual(['GET /api', 'GET /api/counter token-1']);
  });
});

describe('ApiService with App Check', () => {
  const appCheck = { app: { name: '[DEFAULT]' } } as AppCheck;
  /** A service whose App Check token comes from the mocked SDK through the real getter (default 500 ms timeout). */
  const apiWithAppCheck = (check: AppCheck | undefined) => new ApiService('', createAppCheckTokenGetter(check));
  /** The X-Firebase-AppCheck header of each fetch, by URL ("-" when absent). */
  const appCheckHeaders = () =>
    vi
      .mocked(fetch)
      .mock.calls.map(
        ([url, init]) => `${url} ${(init?.headers as Record<string, string>)?.['X-Firebase-AppCheck'] ?? '-'}`
      );

  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.mocked(getToken).mockReset();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('sends the App Check token on GET and POST /api/counter, but not on GET /api', async () => {
    vi.mocked(getToken).mockResolvedValue({ token: 'app-check-token' });
    const calls = stubApi([ok({ counter: 42 }), ok({ counter: 43 })]);
    const api = apiWithAppCheck(appCheck);

    expect(await api.getCounter()).toBe(42);
    expect(await api.postCounter(payload)).toBe(43);
    expect(calls).toEqual(['GET /api', 'GET /api/counter token-1', 'POST /api/counter token-1']);
    expect(appCheckHeaders()).toEqual(['/api -', '/api/counter app-check-token', '/api/counter app-check-token']);
    expect(getToken).toHaveBeenCalledWith(appCheck, false);
  });

  it('on a 401, retries with the same App Check token and body, asking App Check once', async () => {
    // a second getToken would give another token: the retry must not ask again
    vi.mocked(getToken)
      .mockResolvedValueOnce({ token: 'app-check-token' })
      .mockResolvedValueOnce({ token: 'another-app-check-token' });
    const calls = stubApi([unauthorized, ok({ counter: 43 })]);

    expect(await apiWithAppCheck(appCheck).postCounter(payload)).toBe(43);
    expect(calls).toEqual(['GET /api', 'POST /api/counter token-1', 'GET /api', 'POST /api/counter token-2']);
    expect(getToken).toHaveBeenCalledOnce();
    expect(appCheckHeaders()).toEqual([
      '/api -',
      '/api/counter app-check-token',
      '/api -',
      '/api/counter app-check-token'
    ]);
    const posts = vi.mocked(fetch).mock.calls.filter(([, init]) => init?.method === 'POST');
    expect(posts.map(([, init]) => JSON.parse(init?.body as string))).toEqual([payload, payload]);
  });

  it('on a 401, retries at once, without waiting for App Check again', async () => {
    vi.useFakeTimers();
    // each getToken takes 400 ms (within the timeout)
    vi.mocked(getToken).mockImplementation(
      () => new Promise(resolve => setTimeout(() => resolve({ token: 'slow-app-check-token' }), 400))
    );
    stubApi([unauthorized, ok({ counter: 43 })]);

    const saved = apiWithAppCheck(appCheck).postCounter(payload);
    await vi.advanceTimersByTimeAsync(400);
    // no more time has passed: the retry went out right after the 401, with the token of the first wait
    expect(appCheckHeaders()).toEqual([
      '/api -',
      '/api/counter slow-app-check-token',
      '/api -',
      '/api/counter slow-app-check-token'
    ]);
    expect(await saved).toBe(43);
    expect(getToken).toHaveBeenCalledOnce();
  });

  it('sends the request without the header when the SDK fails (reCAPTCHA, exchange or throttle error)', async () => {
    vi.mocked(getToken).mockRejectedValue(
      Object.assign(new Error('reCAPTCHA error.'), { code: 'appCheck/recaptcha-error' })
    );
    stubApi([ok({ counter: 43 })]);

    expect(await apiWithAppCheck(appCheck).postCounter(payload)).toBe(43);
    expect(appCheckHeaders()).toEqual(['/api -', '/api/counter -']);
  });

  it('sends the request without the header when getToken throws', async () => {
    vi.mocked(getToken).mockImplementation(() => {
      throw new Error('boom');
    });
    stubApi([ok({ counter: 43 })]);

    expect(await apiWithAppCheck(appCheck).postCounter(payload)).toBe(43);
    expect(appCheckHeaders()).toEqual(['/api -', '/api/counter -']);
  });

  it('sends the request without the header, after 500 ms, when no token comes', async () => {
    vi.useFakeTimers();
    vi.mocked(getToken).mockImplementation(() => new Promise(() => undefined));
    stubApi([ok({ counter: 43 }), ok({ counter: 44 })]);
    const api = apiWithAppCheck(appCheck);

    const saved = api.postCounter(payload);
    await vi.advanceTimersByTimeAsync(499);
    expect(appCheckHeaders()).toEqual(['/api -']);
    await vi.advanceTimersByTimeAsync(1);
    expect(await saved).toBe(43);
    expect(appCheckHeaders()).toEqual(['/api -', '/api/counter -']);

    // the stuck attempt is still pending: the next save goes at once, without waiting again
    expect(await api.postCounter(payload)).toBe(44);
    expect(appCheckHeaders()).toEqual(['/api -', '/api/counter -', '/api/counter -']);
  });

  it('sends the request without the header when there is no App Check', async () => {
    stubApi([ok({ counter: 42 }), ok({ counter: 43 })]);
    const api = apiWithAppCheck(undefined);

    expect(await api.getCounter()).toBe(42);
    expect(await api.postCounter(payload)).toBe(43);
    expect(appCheckHeaders()).toEqual(['/api -', '/api/counter -', '/api/counter -']);
    expect(getToken).not.toHaveBeenCalled();
  });

  it('by default (no App Check token getter) sends no header', async () => {
    stubApi([ok({ counter: 42 })]);

    expect(await new ApiService('').getCounter()).toBe(42);
    expect(appCheckHeaders()).toEqual(['/api -', '/api/counter -']);
  });
});

describe('AnalyticService', () => {
  const app = { name: '[DEFAULT]' } as FirebaseApp;
  const analytics = { app } as Analytics;
  beforeEach(() => {
    vi.mocked(initializeAnalytics).mockClear().mockReturnValue(analytics);
    vi.mocked(logEvent).mockClear();
  });

  it('initialises analytics on the given Firebase app and logs the events with their params', () => {
    const service = new AnalyticService(app);
    expect(initializeAnalytics).toHaveBeenCalledOnce();
    expect(initializeAnalytics).toHaveBeenCalledWith(app);

    service.logCueFileSaved();
    service.logCueCopied();
    service.logPrevCueLoaded();
    service.logTimingWarningShown('backwards');
    expect(vi.mocked(logEvent).mock.calls).toEqual([
      [analytics, 'cue_file_saved', undefined],
      [analytics, 'cue_copied', undefined],
      [analytics, 'prev_cue_loaded', undefined],
      [analytics, 'timing_warning_shown', { warning_type: 'backwards' }]
    ]);
  });

  it('without a Firebase app (no config), initialises nothing and logs nothing', () => {
    const service = new AnalyticService(undefined);
    service.logCueFileSaved();
    service.logCueCopied();
    service.logPrevCueLoaded();
    service.logTimingWarningShown('backwards');

    expect(initializeAnalytics).not.toHaveBeenCalled();
    expect(logEvent).not.toHaveBeenCalled();
  });
});
