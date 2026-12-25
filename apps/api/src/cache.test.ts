import { describe, expect, it, vi } from "vitest";
import { createCache } from "./cache.ts";

describe("createCache", () => {
  it("computes once for simultaneous and repeated calls, and again after it expires", async () => {
    let time = 0;
    const cache = createCache(10, () => time);
    const compute = vi.fn(async () => time);
    expect(await Promise.all([cache("a", 100, compute), cache("a", 100, compute)])).toEqual([0, 0]);
    time = 99;
    expect(await cache("a", 100, compute)).toBe(0);
    time = 100;
    expect(await cache("a", 100, compute)).toBe(100);
    expect(compute).toHaveBeenCalledTimes(2);
  });

  it("does not remember failures", async () => {
    const cache = createCache();
    await expect(cache("a", 100, () => Promise.reject(new Error("db down")))).rejects.toThrow("db down");
    expect(await cache("a", 100, async () => "ok")).toBe("ok");
  });

  it("drops the oldest entry when full", async () => {
    const cache = createCache(2);
    for (const key of ["a", "b", "c"]) await cache(key, 1000, async () => key);
    expect(await cache("c", 1000, async () => "new")).toBe("c");
    expect(await cache("a", 1000, async () => "new")).toBe("new");
  });
});
