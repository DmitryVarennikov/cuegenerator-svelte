import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { FirebaseApp } from 'firebase/app';
import { getToken, initializeAppCheck, ReCaptchaEnterpriseProvider, type AppCheck } from 'firebase/app-check';
import {
  APP_CHECK_STALL_MAX_AGE_MS,
  APP_CHECK_TOKEN_TIMEOUT_MS,
  createAppCheck,
  createAppCheckTokenGetter
} from './app-check';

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

  it("lets a stuck attempt block the wait for 65 s at most by default (past the SDK's 60 s exchange deadline)", () => {
    expect(APP_CHECK_STALL_MAX_AGE_MS).toBe(65_000);
  });

  it('after 65 s, a still-pending attempt no longer blocks: the next call waits for a fresh getToken', async () => {
    // e.g. the SDK's IndexedDB open hangs: this getToken never settles
    vi.mocked(getToken).mockImplementationOnce(never);
    const tokenGetter = createAppCheckTokenGetter(appCheck);

    const first = tokenGetter();
    await vi.advanceTimersByTimeAsync(APP_CHECK_TOKEN_TIMEOUT_MS);
    expect(await first).toBeUndefined();

    // 1 ms before the maximum age (counted from the attempt's start): still no wait, no new getToken
    await vi.advanceTimersByTimeAsync(APP_CHECK_STALL_MAX_AGE_MS - APP_CHECK_TOKEN_TIMEOUT_MS - 1);
    expect(await tokenGetter()).toBeUndefined();
    expect(getToken).toHaveBeenCalledOnce();

    // at the maximum age: the call asks the SDK again and gets its token
    await vi.advanceTimersByTimeAsync(1);
    vi.mocked(getToken).mockResolvedValueOnce({ token: 'fresh-token' });
    expect(await tokenGetter()).toBe('fresh-token');
    expect(getToken).toHaveBeenCalledTimes(2);
  });

  it('a stuck attempt that settles after a newer one has stalled does not end the newer stall', async () => {
    let settleOld: (result: { token: string }) => void = () => undefined;
    vi.mocked(getToken)
      .mockImplementationOnce(() => new Promise(resolve => (settleOld = resolve)))
      .mockImplementationOnce(never);
    const tokenGetter = createAppCheckTokenGetter(appCheck);

    const first = tokenGetter();
    await vi.advanceTimersByTimeAsync(APP_CHECK_STALL_MAX_AGE_MS);
    expect(await first).toBeUndefined();

    // past the maximum age: a new attempt, which times out too and stalls in its turn
    const second = tokenGetter();
    await vi.advanceTimersByTimeAsync(APP_CHECK_TOKEN_TIMEOUT_MS);
    expect(await second).toBeUndefined();
    expect(getToken).toHaveBeenCalledTimes(2);

    // the old attempt settles late: the new one is still pending, so calls still go at once, with no getToken
    settleOld({ token: 'old-token' });
    await vi.advanceTimersByTimeAsync(0);
    expect(await tokenGetter()).toBeUndefined();
    expect(getToken).toHaveBeenCalledTimes(2);
  });

  it('leaves no timer behind once the token has come', async () => {
    vi.mocked(getToken).mockResolvedValue({ token: 'app-check-token' });
    await createAppCheckTokenGetter(appCheck)();

    expect(vi.getTimerCount()).toBe(0);
  });
});
