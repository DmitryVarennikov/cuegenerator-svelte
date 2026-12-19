import { describe, it, expect, vi } from 'vitest';
import { getClientId, clientIdKey } from './client-id';

const memoryStorage = (): Storage => {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: key => data.get(key) ?? null,
    key: index => [...data.keys()][index] ?? null,
    removeItem: key => void data.delete(key),
    setItem: (key, value) => void data.set(key, value)
  };
};

describe('getClientId', () => {
  it('creates a random id once, keeps it in the storage and reuses it', () => {
    const storage = memoryStorage();
    const uuid = vi.fn(() => '3b241101-e2bb-4255-8caf-4136c566a962');

    const first = getClientId(() => storage, uuid);
    const second = getClientId(() => storage, uuid);

    expect(first).toBe('3b241101-e2bb-4255-8caf-4136c566a962');
    expect(second).toBe(first);
    expect(storage.getItem(clientIdKey)).toBe(first);
    expect(uuid).toHaveBeenCalledTimes(1);
  });
  it('reuses an id already in the storage', () => {
    const storage = memoryStorage();
    storage.setItem(clientIdKey, 'aa0f6b3c-1d2e-4f50-8a6b-7c8d9e0f1a2b');
    const uuid = vi.fn(() => '3b241101-e2bb-4255-8caf-4136c566a962');

    expect(getClientId(() => storage, uuid)).toBe('aa0f6b3c-1d2e-4f50-8a6b-7c8d9e0f1a2b');
    expect(uuid).not.toHaveBeenCalled();
  });
  it('replaces a stored value that is not a UUID', () => {
    const storage = memoryStorage();
    storage.setItem(clientIdKey, 'not-a-uuid');
    const uuid = () => '3b241101-e2bb-4255-8caf-4136c566a962';

    expect(getClientId(() => storage, uuid)).toBe('3b241101-e2bb-4255-8caf-4136c566a962');
    expect(storage.getItem(clientIdKey)).toBe('3b241101-e2bb-4255-8caf-4136c566a962');
  });
  it('uses crypto.randomUUID by default', () => {
    expect(getClientId(memoryStorage)).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
  it('returns undefined outside a browser', () => {
    expect(getClientId()).toBeUndefined();
    expect(getClientId(() => undefined)).toBeUndefined();
  });
  it('returns undefined when the storage cannot be accessed', () => {
    expect(
      getClientId(() => {
        throw new DOMException('denied', 'SecurityError');
      })
    ).toBeUndefined();
  });
  it('returns undefined when the storage cannot be read', () => {
    const storage = memoryStorage();
    storage.getItem = () => {
      throw new DOMException('denied', 'SecurityError');
    };
    expect(getClientId(() => storage)).toBeUndefined();
  });
  it('returns undefined when the storage cannot be written', () => {
    const storage = memoryStorage();
    storage.setItem = () => {
      throw new DOMException('full', 'QuotaExceededError');
    };
    expect(getClientId(() => storage)).toBeUndefined();
  });
  it('returns undefined when a random id cannot be made', () => {
    const uuid = () => {
      throw new TypeError('crypto.randomUUID is not a function');
    };
    expect(getClientId(memoryStorage, uuid)).toBeUndefined();
  });
});
