type Entry = { value: string; expiresAt: number };

const store = new Map<string, Entry>();

export const signedUrlCache = {
  get(key: string, now: number = Date.now()): string | null {
    const entry = store.get(key);
    if (!entry) return null;

    if (now >= entry.expiresAt) {
      store.delete(key);
      return null;
    }

    return entry.value;
  },

  set(key: string, value: string, ttlMs: number, now: number = Date.now()): void {
    store.set(key, { value, expiresAt: now + ttlMs });
  },

  clear(): void {
    store.clear();
  },
};
