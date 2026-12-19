import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { FirebaseApp } from 'firebase/app';
import { getToken, initializeAppCheck, ReCaptchaEnterpriseProvider, type AppCheck } from 'firebase/app-check';
import { APP_CHECK_TOKEN_TIMEOUT_MS, createAppCheck, createAppCheckTokenGetter } from './app-check';

vi.mock('firebase/app-check', () => ({
  initializeAppCheck: vi.fn(() => ({ kind: 'appCheck' })),
  getToken: vi.fn(),
  ReCaptchaEnterpriseProvider: vi.fn(function (this: { siteKey: string }, siteKey: string) {
    this.siteKey = siteKey;
  })
}));

const app = { name: '[DEFAULT]' } as FirebaseApp;
const appCheck = { app } as AppCheck;
const siteKey = 'test-site-key';
const never = () => new Promise<never>(() => undefined);

describe('createAppCheck', () => {
  beforeEach(() => {
    vi.mocked(initializeAppCheck).mockClear();
    vi.mocked(ReCaptchaEnterpriseProvider).mockClear();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('starts App Check on the app with reCAPTCHA Enterprise and auto refresh', () => {
    expect(createAppCheck(app, siteKey, true)).toEqual({ kind: 'appCheck' });
    expect(ReCaptchaEnterpriseProvider).toHaveBeenCalledWith(siteKey);
    expect(initializeAppCheck).toHaveBeenCalledOnce();
    expect(initializeAppCheck).toHaveBeenCalledWith(app, {
      provider: expect.objectContaining({ siteKey }),
      isTokenAutoRefreshEnabled: true
    });
  });

  it('starts nothing without a Firebase app, without a site key, or outside the browser', () => {
    expect(createAppCheck(undefined, siteKey, true)).toBeUndefined();
    expect(createAppCheck(app, undefined, true)).toBeUndefined();
    expect(createAppCheck(app, '', true)).toBeUndefined();
    expect(createAppCheck(app, siteKey, false)).toBeUndefined();
    // the unit tests run in Node: no window, so the default is "not in the browser"
    expect(createAppCheck(app, siteKey)).toBeUndefined();
    expect(initializeAppCheck).not.toHaveBeenCalled();
    expect(ReCaptchaEnterpriseProvider).not.toHaveBeenCalled();
  });

  it('gives no App Check, and does not throw, when the SDK fails to start', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.mocked(initializeAppCheck).mockImplementationOnce(() => {
      throw new Error('appCheck/already-initialized');
    });

    expect(createAppCheck(app, siteKey, true)).toBeUndefined();
    expect(warn).toHaveBeenCalledOnce();
  });
});

describe('createAppCheckTokenGetter', () => {
  beforeEach(() => {
    vi.mocked(getToken).mockReset();
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('waits 500 ms at most by default', () => {
    expect(APP_CHECK_TOKEN_TIMEOUT_MS).toBe(500);
  });

  it("gives the SDK's token, asking for its cached one (no forced refresh)", async () => {
    vi.mocked(getToken).mockResolvedValue({ token: 'app-check-token' });

    expect(await createAppCheckTokenGetter(appCheck)()).toBe('app-check-token');
    expect(getToken).toHaveBeenCalledWith(appCheck, false);
  });

  it('gives no token when the SDK fails (getToken rejects with its error)', async () => {
    vi.mocked(getToken).mockRejectedValue(
      Object.assign(new Error('reCAPTCHA error.'), { code: 'appCheck/recaptcha-error' })
    );

    expect(await createAppCheckTokenGetter(appCheck)()).toBeUndefined();
  });

  it('gives no token when getToken rejects, throws or answers nothing', async () => {
    const tokenGetter = createAppCheckTokenGetter(appCheck);
    vi.mocked(getToken).mockRejectedValueOnce(new Error('boom'));
    expect(await tokenGetter()).toBeUndefined();

    vi.mocked(getToken).mockResolvedValueOnce(undefined as never);
    expect(await tokenGetter()).toBeUndefined();

    vi.mocked(getToken).mockImplementationOnce(() => {
      throw new Error('boom');
    });
    expect(await tokenGetter()).toBeUndefined();
  });

  it('gives no token without App Check, and calls nothing', async () => {
    expect(await createAppCheckTokenGetter(undefined)()).toBeUndefined();
    expect(getToken).not.toHaveBeenCalled();
  });

  it('gives no token once the default timeout (500 ms) has passed', async () => {
    vi.mocked(getToken).mockImplementation(never);
    const token = createAppCheckTokenGetter(appCheck)();

    await vi.advanceTimersByTimeAsync(499);
    let settled = false;
    void token.then(() => (settled = true));
    await Promise.resolve();
    expect(settled).toBe(false);

    await vi.advanceTimersByTimeAsync(1);
    expect(await token).toBeUndefined();
  });

  it('a token that comes within the timeout is used', async () => {
    vi.mocked(getToken).mockImplementation(
      () => new Promise(resolve => setTimeout(() => resolve({ token: 'slow-token' }), 400))
    );
    const token = createAppCheckTokenGetter(appCheck)();

    await vi.advanceTimersByTimeAsync(400);
    expect(await token).toBe('slow-token');
  });

  it('after a timeout, does not wait again while that attempt is still pending; waits again once it settles', async () => {
    let settle: (result: { token: string }) => void = () => undefined;
    vi.mocked(getToken).mockImplementationOnce(() => new Promise(resolve => (settle = resolve)));
    const tokenGetter = createAppCheckTokenGetter(appCheck);

    const first = tokenGetter();
    await vi.advanceTimersByTimeAsync(APP_CHECK_TOKEN_TIMEOUT_MS);
    expect(await first).toBeUndefined();

    // the stuck attempt is still pending: no wait, no new getToken
    expect(await tokenGetter()).toBeUndefined();
    expect(getToken).toHaveBeenCalledOnce();

    // it settles late: the SDK now holds the token, and the next call gets it
    settle({ token: 'late-token' });
    await vi.advanceTimersByTimeAsync(0);
    vi.mocked(getToken).mockResolvedValueOnce({ token: 'late-token' });
    expect(await tokenGetter()).toBe('late-token');
    expect(getToken).toHaveBeenCalledTimes(2);
  });

  it('leaves no timer behind once the token has come', async () => {
    vi.mocked(getToken).mockResolvedValue({ token: 'app-check-token' });
    await createAppCheckTokenGetter(appCheck)();

    expect(vi.getTimerCount()).toBe(0);
  });
});
