import { initializeApp, type FirebaseApp, type FirebaseOptions } from 'firebase/app';
import { firebaseConfig } from './config';

/** Whether any Firebase option is set: the development and test builds have none. */
export const hasFirebaseConfig = (options: FirebaseOptions) => Object.values(options).some(Boolean);

/** Initialises a Firebase app from the options, or gives undefined when they are all empty. */
export function createFirebaseApp(options: FirebaseOptions): FirebaseApp | undefined {
  return hasFirebaseConfig(options) ? initializeApp(options) : undefined;
}

/**
 * The site's one Firebase app, or undefined without a Firebase config. Every Firebase service (analytics, ...) is
 * created on this app: nothing else calls initializeApp.
 */
export const firebaseApp = createFirebaseApp(firebaseConfig);
