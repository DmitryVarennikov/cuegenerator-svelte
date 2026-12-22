import { inspect } from 'node:util';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { initializeApp } from 'firebase/app';
import { createFirebaseApp } from './firebase';

vi.mock('firebase/app', () => ({ initializeApp: vi.fn(() => ({ name: '[DEFAULT]' })) }));
vi.mock('firebase/analytics', () => ({ initializeAnalytics: vi.fn(() => ({ kind: 'analytics' })), logEvent: vi.fn() }));
vi.mock('firebase/app-check', () => ({
  initializeAppCheck: vi.fn(() => ({ kind: 'appCheck' })),
  getToken: vi.fn(),
  ReCaptchaEnterpriseProvider: vi.fn()
}));

const config = {
  apiKey: 'test-api-key',
  authDomain: 'test.firebaseapp.com',
  projectId: 'test-project',
  storageBucket: 'test.appspot.com',
  messagingSenderId: '123',
  appId: '1:123:web:abc',
  measurementId: 'G-TEST'
};
const emptyConfig = Object.fromEntries(Object.keys(config).map(key => [key, undefined]));

describe('createFirebaseApp', () => {
  beforeEach(() => {
    vi.mocked(initializeApp).mockClear();
  });

  it('initialises a Firebase app from the config', () => {
    expect(createFirebaseApp(config)).toEqual({ name: '[DEFAULT]' });
    expect(initializeApp).toHaveBeenCalledOnce();
    expect(initializeApp).toHaveBeenCalledWith(config);
  });

  it('gives no app without a config (development and test builds)', () => {
    expect(createFirebaseApp(emptyConfig)).toBeUndefined();
    expect(createFirebaseApp({})).toBeUndefined();
    expect(initializeApp).not.toHaveBeenCalled();
  });
});

/**
 * These run the site's modules afresh with a Firebase config (the test build has none): their imports below are
 * dynamic, after vi.resetModules(), and so are those of the mocked packages, whose mocks are then new too.
 */
describe('the site with a Firebase config', () => {
  // every console method: the config must not reach the browser console through any of them
  let consoleSpies: Array<ReturnType<typeof vi.spyOn>>;
  beforeEach(async () => {
    vi.resetModules();
    vi.doMock('./config', () => ({ firebaseConfig: config }));
    // every function-valued key, so a method nobody listed (`table`, `dir`, a new one) is watched too
    const methods = Object.entries(console)
      .filter(([key, value]) => typeof value === 'function' && key !== 'Console')
      .map(([key]) => key);
    expect(methods).toEqual(expect.arrayContaining(['log', 'warn', 'error', 'table', 'dir']));
    consoleSpies = methods.map(method => vi.spyOn(console, method as 'log').mockImplementation(() => undefined));
    const { initializeApp } = await import('firebase/app');
    const { initializeAnalytics, logEvent } = await import('firebase/analytics');
    const { initializeAppCheck } = await import('firebase/app-check');
    [initializeApp, initializeAnalytics, logEvent, initializeAppCheck].forEach(fn => vi.mocked(fn).mockClear());
  });
  afterEach(() => {
    vi.doUnmock('./config');
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('initialises the Firebase app once, and analytics on that app', async () => {
    await import('./routes/+layout');
    const { analyticService } = await import('./services');
    const { firebaseApp } = await import('./firebase');
    const { initializeApp } = await import('firebase/app');
    const { initializeAnalytics, logEvent } = await import('firebase/analytics');

    expect(initializeApp).toHaveBeenCalledOnce();
    expect(initializeApp).toHaveBeenCalledWith(config);
    expect(initializeAnalytics).toHaveBeenCalledOnce();
    expect(initializeAnalytics).toHaveBeenCalledWith(firebaseApp);

    analyticService.logCueFileSaved();
    expect(logEvent).toHaveBeenCalledWith({ kind: 'analytics' }, 'cue_file_saved', undefined);
  });

  it('does not log the Firebase config', async () => {
    await import('./routes/+layout');
    await import('./services');

    // each argument as the console would show it: inspect() gives an Error's message and stack (JSON.stringify gives
    // `{}`), reaches nested values at any depth and survives circular ones
    const logged = consoleSpies
      .flatMap(spy => spy.mock.calls.flat())
      .map(arg => (typeof arg === 'string' ? arg : inspect(arg, { depth: Infinity, showHidden: true })))
      .join('\n');
    for (const value of Object.values(config)) expect(logged).not.toContain(value);
  });

  it('with a reCAPTCHA site key, in the browser, starts App Check once on that app', async () => {
    vi.stubEnv('VITE_RECAPTCHA_SITE_KEY', 'test-site-key');
    vi.stubGlobal('window', {});
    await import('./routes/+layout');
    await import('./services');
    const { firebaseApp } = await import('./firebase');
    const { initializeAppCheck, ReCaptchaEnterpriseProvider } = await import('firebase/app-check');

    expect(initializeAppCheck).toHaveBeenCalledOnce();
    expect(vi.mocked(initializeAppCheck).mock.calls[0][0]).toBe(firebaseApp);
    expect(ReCaptchaEnterpriseProvider).toHaveBeenCalledWith('test-site-key');
  });

  it('without a reCAPTCHA site key (development, unit tests) starts no App Check', async () => {
    vi.stubGlobal('window', {});
    await import('./services');
    const { initializeAppCheck } = await import('firebase/app-check');

    expect(initializeAppCheck).not.toHaveBeenCalled();
  });

  it('outside the browser (a prerender in Node) starts no App Check, even with a site key', async () => {
    vi.stubEnv('VITE_RECAPTCHA_SITE_KEY', 'test-site-key');
    await import('./services');
    const { initializeAppCheck } = await import('firebase/app-check');

    expect(initializeAppCheck).not.toHaveBeenCalled();
  });
});
