import { test, expect } from "bun:test";
import { priceQuote } from "./scenarios.js";
import { validateFinanceRecord } from "./finance.js";
import { blank, stop } from "./demo.js";
const hotel = {
  kind: "Hébergement",
  name: "Test",
  unit: "Personne / nuit",
  currency: "EUR",
  price: 100,
  localGuide: 20,
  leader: 30,
  singleRate: 40,
  from: "2027-01-01",
  to: "2027-12-31",
};
function trip(line = {}, extra = {}) {
  return {
    ...blank,
    guide: "Les deux",
    adults: 1,
    single: 1,
    leaders: 1,
    localGuides: 1,
    fees: 0,
    roleRates: [
      { role: "Single voyageur", percent: 10 },
      { role: "Accompagnateur", percent: 0 },
      { role: "Guide", percent: 50 },
    ],
    stops: [
      {
        ...stop("Test", 3),
        items: [{ rate: hotel, count: 1, duration: 1, ...line }],
      },
    ],
    ...extra,
  };
}
test("Durée indépendante, assiettes séparées des majorations et variantes", () => {
  const r = priceQuote(trip({}, { leaderMode: "Avec et sans accompagnateur" }));
  expect(r.days).toBe(3);
  expect(r.base).toMatchObject({ net: 170, margin: 24, sale: 194 });
  expect(r.guided).toMatchObject({ net: 190, margin: 34, sale: 224 });
  expect(r.withoutLeader.base.sale).toBe(164);
  const fixed = priceQuote(trip({ customMarkup: "Oui", lineMarkup: 10 }));
  expect(fixed.guided.sale).toBe(209);
  expect(() => priceQuote(trip({ manual: "Oui", manualCost: 40 }))).toThrow(
    "ventilation",
  );
  expect(() => priceQuote(trip({}, { priceMode: "Vente" }))).toThrow("nets");
});
test("Supplément single et accompagnateur sur deux périodes avec remise en pourcentage", () => {
  const rate = {
    ...hotel,
    periods: [
      {
        from: blank.start,
        to: blank.start,
        useExtras: "Oui",
        price: 120,
        leader: 20,
        singleRate: 50,
      },
    ],
    tiers: [
      {
        method: "Réduction %",
        value: 10,
        minPax: 1,
        maxPax: 3,
        minStay: 1,
        maxStay: 4,
      },
    ],
  };
  const r = priceQuote(trip({ duration: 2, rate }));
  expect(r.base.net).toBe(324);
  expect(r.base.margin).toBe(47.7);
  expect(r.guided.margin).toBe(67.7);
  expect(() =>
    priceQuote(
      trip({
        rate: {
          ...rate,
          tiers: [{ ...rate.tiers[0], method: "Remise unitaire" }],
        },
      }),
    ),
  ).toThrow("ventilée");
});
test("Les conditions commerciales par saison sont uniques et bornées", () => {
  const rule = { season: "low", commission: 10, discount: 20 };
  expect(() =>
    validateFinanceRecord({ seasonalTerms: [rule, rule] }),
  ).toThrow();
  expect(() =>
    validateFinanceRecord({ seasonalTerms: [{ ...rule, discount: 102 }] }),
  ).toThrow();
});

import { connect, init, run } from "./db.js";
test("Une dérogation sur la prestation survit à la relecture sans modifier V1", async () => {
  const db = await connect();
  try {
    await init(db, "test", true);
    const call = (payload) => db.tx((tx) => run(tx, "test", payload));
    const [original] = (await call()).versions;
    const data = structuredClone(original.data);
    Object.assign(data.stops[0].items[0], {
      customMarkup: "Oui",
      lineMarkup: 30,
    });
    await call({ op: "save", code: original.code, v: 1, data });
    const [current, previous] = await call({
      op: "history",
      code: original.code,
    });
    expect(current.data.stops[0].items[0].lineMarkup).toBe(30);
    expect(current.data.result.base.pp).toBeCloseTo(
      original.data.result.base.pp + 4.8,
    );
    expect(previous.data).toEqual(original.data);
  } finally {
    await db.close();
  }
}, 30000);
