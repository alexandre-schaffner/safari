import { test, expect } from "bun:test";
import { quoteRelevance, normalizeQuoteDraft } from "./ui.js";
import { priceQuote } from "./scenarios.js";
import { blank, stop } from "./demo.js";
import { partyFor } from "./quote-extra.js";

const base = {
  ...blank,
  stops: [stop("Tana")],
  priceMode: "Net",
  seasonMode: "Unique",
  focTarget: "Aucune",
  leaders: 0,
  localGuides: 0,
  taxBasis: "Aucune",
};
function draft(q) {
  const relevant = quoteRelevance(q);
  const fields = Object.fromEntries(
    Object.keys(relevant).map((key) => [
      key,
      { disabled: !relevant[key], valueAsNumber: q[key], min: 0, max: 999 },
    ]),
  );
  const form = {
    elements: { namedItem: (key) => (key === "priceMode" ? {} : fields[key]) },
  };
  const data = structuredClone(q);
  normalizeQuoteDraft(form, data);
  return data;
}

test("Dates de cotation · seule la période choisie est soumise", () => {
  const q = { ...base, until: "2027-05-25", expectedEnd: "2027-05-14" };
  expect(draft(q).until).toBe("");
  expect(draft({ ...q, flexible: true }).expectedEnd).toBe("");
  expect(draft(q).expectedEnd).toBe("2027-05-14");
  expect(priceQuote(draft({ ...q, flexible: true })).base.pp).toBe(
    priceQuote(draft(q)).base.pp,
  );
});
test("Guides et gratuités · une option inactive ne bloque pas la cotation", () => {
  const q = {
    ...base,
    focEvery: 10,
    leaderMode: "Avec et sans accompagnateur",
  };
  expect(quoteRelevance(q)).toMatchObject({
    guideSingle: false,
    localGuides: false,
    leaderMode: false,
    forceFoc: false,
  });
  expect(draft(q)).toMatchObject({ focEvery: 0, leaderMode: "Effectif saisi" });
  expect(priceQuote(draft(q)).base).toEqual(priceQuote(base).base);
  expect(
    quoteRelevance({
      ...q,
      guide: "Les deux",
      localGuides: 1,
      leaders: 1,
      focTarget: "Guide",
    }),
  ).toMatchObject({
    guideSingle: true,
    localGuides: true,
    leaderMode: true,
    forceFoc: true,
  });
});
test("Vente et prorata · aucune saisie de taux manuel", () => {
  expect(quoteRelevance(base).markup).toBe(true);
  expect(quoteRelevance({ ...base, seasonMode: "Prorata" }).markup).toBe(false);
  const vente = { ...base, priceMode: "Vente", seasonMode: "Prorata" };
  expect(quoteRelevance(vente)).toMatchObject({
    markup: false,
    seasonMode: true,
    tax: false,
  });
  expect(draft(vente).seasonMode).toBe("Prorata");
});
test("Enfants d’une variante · conservation des âges sans tarification en mode Aucun", () => {
  const row = {
    adults: 2,
    childMode: "Aucun",
    fullChildren: NaN,
    sharedAges: "3, 5",
  };
  const q = draft({ ...base, patterns: [row] });
  expect(partyFor(q, q.patterns[0]).minors).toEqual([]);
  expect(
    partyFor(q, { ...q.patterns[0], childMode: "Autre répartition" }).minors,
  ).toHaveLength(2);
});
