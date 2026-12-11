import { describe, expect, it } from "vitest";
import { sum } from "./sum";

describe("sum", () => {
  it("adds two positive numbers", () => {
    expect(sum(2, 3)).toBe(5);
  });

  it("handles negatives and zero", () => {
    expect(sum(-2, 2)).toBe(0);
  });
});
