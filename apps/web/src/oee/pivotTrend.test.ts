import { describe, expect, it } from "vitest";
import { pivotTrend } from "./pivotTrend";

describe("pivotTrend", () => {
  it("covers the whole shift, with null where a line has no data", () => {
    const points = [
      { lineId: "L1", ts: 0, oee: 0.8 },
      { lineId: "L2", ts: 0, oee: 0.7 },
      { lineId: "L1", ts: 20, oee: 0.9 },
    ];
    expect(pivotTrend({ from: 0, to: 30, bucketMs: 10, points }, ["L1", "L2"])).toEqual([
      { ts: 0, L1: 0.8, L2: 0.7 },
      { ts: 10, L1: null, L2: null },
      { ts: 20, L1: 0.9, L2: null },
    ]);
  });
});
