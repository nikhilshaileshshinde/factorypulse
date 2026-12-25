import { describe, expect, it } from "vitest";
import { loadConfig } from "./config.ts";

const required = { DATABASE_URL: "postgresql://x", JWT_SECRET: "x".repeat(32) };

describe("loadConfig", () => {
  it("applies defaults and converts types", () => {
    expect(loadConfig({ ...required, PORT: "8080", SIMULATOR: "off" })).toMatchObject({
      PORT: 8080,
      SIMULATOR: false,
      HOST: "127.0.0.1",
    });
  });

  it("names the variable that is missing or wrong", () => {
    expect(() => loadConfig({})).toThrow(/DATABASE_URL/);
    expect(() => loadConfig({ ...required, PORT: "abc" })).toThrow(/PORT/);
    expect(() => loadConfig({ ...required, JWT_SECRET: "short" })).toThrow(/JWT_SECRET/);
  });
});
