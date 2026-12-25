import { describe, expect, it } from "vitest";
import { loadConfig } from "./config.ts";

describe("loadConfig", () => {
  it("applies defaults and converts types", () => {
    expect(loadConfig({ DATABASE_URL: "postgresql://x", PORT: "8080", SIMULATOR: "off" })).toMatchObject({
      PORT: 8080,
      SIMULATOR: false,
      HOST: "127.0.0.1",
    });
  });

  it("names the variable that is missing or wrong", () => {
    expect(() => loadConfig({})).toThrow(/DATABASE_URL/);
    expect(() => loadConfig({ DATABASE_URL: "postgresql://x", PORT: "abc" })).toThrow(/PORT/);
  });
});
