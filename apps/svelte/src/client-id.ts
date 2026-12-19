// NOTE: exported only for the test purpose, use `getClientId` instead
export const clientIdKey = 'clientId';
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const defaultStorage = (): Storage | undefined => (typeof window !== 'undefined' ? window.localStorage : undefined);
const defaultUuid = () => crypto.randomUUID();

/**
 * An anonymous random id of this browser, created once and kept in the local storage.
 * Returns `undefined` outside a browser, or when the storage or `crypto.randomUUID` is unavailable.
 */
export function getClientId(
  getStorage: () => Storage | undefined = defaultStorage,
  uuid: () => string = defaultUuid
): string | undefined {
  try {
    const storage = getStorage();
    if (!storage) return undefined;

    const existing = storage.getItem(clientIdKey);
    // anything else (e.g. edited by hand) would be dropped by the API, so replace it
    if (existing && uuidPattern.test(existing)) return existing;

    const created = uuid();
    storage.setItem(clientIdKey, created);
    return created;
  } catch {
    return undefined;
  }
}
