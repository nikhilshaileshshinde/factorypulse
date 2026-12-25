// A small in-memory cache for expensive reports. One API process, so no Redis needed.

export type Cache = <T>(key: string, ttlMs: number, compute: () => Promise<T>) => Promise<T>;

export function createCache(maxEntries = 200, now: () => number = Date.now): Cache {
  const entries = new Map<string, { value: Promise<unknown>; expiresAt: number }>();

  return <T>(key: string, ttlMs: number, compute: () => Promise<T>) => {
    const hit = entries.get(key);
    if (hit && hit.expiresAt > now()) return hit.value as Promise<T>;

    // The promise is stored, not the result: ten people opening the page together cause one query, not ten.
    const value = compute();
    entries.delete(key); // so that a renewed entry moves to the end of the Map
    entries.set(key, { value, expiresAt: now() + ttlMs });
    // A Map keeps insertion order, so the first key is the oldest.
    if (entries.size > maxEntries) entries.delete(entries.keys().next().value!);
    // Never remember a failure.
    value.catch(() => {
      if (entries.get(key)?.value === value) entries.delete(key);
    });
    return value;
  };
}
