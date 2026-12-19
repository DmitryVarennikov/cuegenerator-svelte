import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { initializeApp } from 'firebase/app';
import { createFirebaseApp } from './firebase';

vi.mock('firebase/app', () => ({ initializeApp: vi.fn(() => ({ name: '[DEFAULT]' })) }));
vi.mock('firebase/analytics', () => ({ initializeAnalytics: vi.fn(() => ({ kind: 'analytics' })), logEvent: vi.fn() }));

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
  let log: ReturnType<typeof vi.spyOn>;
  beforeEach(async () => {
    vi.resetModules();
    vi.doMock('./config', () => ({ firebaseConfig: config }));
    log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const { initializeApp } = await import('firebase/app');
    const { initializeAnalytics, logEvent } = await import('firebase/analytics');
    [initializeApp, initializeAnalytics, logEvent].forEach(fn => vi.mocked(fn).mockClear());
  });
  afterEach(() => {
    vi.doUnmock('./config');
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

    const logged = JSON.stringify(log.mock.calls);
    for (const value of Object.values(config)) expect(logged).not.toContain(value);
  });
});
