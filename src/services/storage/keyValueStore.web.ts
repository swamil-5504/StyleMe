import type { StateStorage } from 'zustand/middleware';

/** Web fallback used for browser previews during development. */
export const keyValueStore: StateStorage = {
  getItem: (name) => globalThis.localStorage?.getItem(name) ?? null,
  setItem: (name, value) => globalThis.localStorage?.setItem(name, value),
  removeItem: (name) => globalThis.localStorage?.removeItem(name),
};
