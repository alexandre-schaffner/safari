import { test, expect } from "bun:test";
import { report, difference } from "./scripts/reconcile.js";
for (const { id, actual, expected, detail } of report())
  test("Rapprochement synthétique · " + id, () => {
    expect(actual).toEqual(expected);
    if (id === "N+2/variante") expect(detail.warnings.join()).toContain("N+2");
  });
test("Le rapprochement local identifie la première ligne divergente", () => {
  expect(
    difference({ lines: [2, 4], sale: 6 }, { lines: [2, 5], sale: 7 }),
  ).toBe("/lines/1");
});
