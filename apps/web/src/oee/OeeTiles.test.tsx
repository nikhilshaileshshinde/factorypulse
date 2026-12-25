// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { OeeTiles } from "./OeeTiles";

afterEach(cleanup);

it("shows the four figures as percentages", () => {
  const counts = { plannedS: 10_000, runS: 9000, goodCount: 8379, rejectCount: 171 };
  render(<OeeTiles figures={{ ...counts, availability: 0.9, performance: 0.95, quality: 0.98, oee: 0.8379 }} />);
  const shown = screen.getAllByRole("term").map((t) => [t.textContent, t.nextElementSibling?.textContent]);
  expect(shown).toEqual([
    ["OEE", "83.8%"],
    ["Availability", "90.0%"],
    ["Performance", "95.0%"],
    ["Quality", "98.0%"],
  ]);
});
