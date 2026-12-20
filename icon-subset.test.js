import { expect, test } from "bun:test";
import { iconNames, iconScript } from "./icon-subset.js";

const sources = [
  "app.js",
  "referentials.js",
  "catalog-extra.js",
  "workflow.js",
  "ui.js",
  "dialog.js",
  "tour.js",
];

test("the icon subset holds every icon the app names", async () => {
  const names = await iconNames(sources);
  for (const name of [
    "trash-2",
    "building-2",
    "sun",
    "waypoints",
    "bed-double",
  ])
    expect(names).toContain(name);
  expect(names).not.toContain("rocket");
});

test("the icon script stays a small fraction of the full library", async () => {
  const { script } = await iconScript(sources, "/icons-full.js");
  expect(script.length).toBeLessThan(60_000);
  expect(script).toContain('"/icons-full.js"');
});
