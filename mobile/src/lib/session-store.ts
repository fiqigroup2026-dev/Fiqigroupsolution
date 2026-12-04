/**
 * Where the sign-in is kept on the phone: the system's own encrypted store
 * (Android Keystore, iOS Keychain) through expo-secure-store, not the plain
 * app database, and never in a cloud backup (the secure-store plugin keeps
 * it out of Android backups; iOS: this device only).
 *
 * A session is larger than one secure entry should hold (about 2 KB), so it
 * is kept in numbered pieces. A sign-in kept the old way is moved over the
 * first time it is read, so nobody is signed out by the change. On a client
 * without the native module (an older development build, the web), the
 * previous storage is used as before.
 */
import { requireOptionalNativeModule } from 'expo';

import { authStorage } from './storage';

type AsyncStorageLike = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
};

const PIECE = 1800; // characters per secure entry

function secureStore(): AsyncStorageLike | null {
  if (!requireOptionalNativeModule('ExpoSecureStore')) return null;
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- loaded only when the native module exists
  const SS = require('expo-secure-store') as typeof import('expo-secure-store');
  const opts = { keychainAccessible: SS.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };
  const base = (key: string) => key.replace(/[^A-Za-z0-9._-]/g, '_');
  const count = async (key: string) => Number(await SS.getItemAsync(`${base(key)}.n`, opts)) || 0;

  // one operation at a time, so a write can't interleave with a read of half of it
  let queue: Promise<unknown> = Promise.resolve();
  const serial = <T,>(job: () => Promise<T>) => { const run = queue.then(job, job); queue = run.catch(() => {}); return run; };

  const read = async (key: string) => {
    const n = await count(key);
    if (!n) return null;
    const parts = await Promise.all(Array.from({ length: n }, (_, i) => SS.getItemAsync(`${base(key)}.${i}`, opts)));
    return parts.some((p) => p == null) ? null : parts.join('');
  };
  const write = async (key: string, value: string) => {
    const before = await count(key);
    const parts = value.match(new RegExp(`[\\s\\S]{1,${PIECE}}`, 'g')) || [''];
    for (const [i, p] of parts.entries()) await SS.setItemAsync(`${base(key)}.${i}`, p, opts);
    await SS.setItemAsync(`${base(key)}.n`, String(parts.length), opts);
    for (let i = parts.length; i < before; i++) await SS.deleteItemAsync(`${base(key)}.${i}`, opts);
  };
  const clear = async (key: string) => {
    const n = await count(key);
    for (let i = 0; i < n; i++) await SS.deleteItemAsync(`${base(key)}.${i}`, opts);
    await SS.deleteItemAsync(`${base(key)}.n`, opts);
  };

  return {
    getItem: (key) => serial(async () => {
      const v = await read(key);
      if (v != null) return v;
      // kept the old way (plain storage): move it into the secure store
      const old = authStorage?.getItem(key) ?? null;
      if (old != null) { await write(key, old); authStorage?.removeItem(key); }
      return old;
    }),
    setItem: (key, value) => serial(async () => { await write(key, value); authStorage?.removeItem(key); }),
    removeItem: (key) => serial(async () => { await clear(key); authStorage?.removeItem(key); }),
  };
}

/** The storage the Supabase client keeps its session in. */
export const sessionStorage = secureStore() ?? authStorage;
