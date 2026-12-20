import { expect, test } from "bun:test";
import { priceQuote } from "./scenarios.js";
import { finishFinance, validateFinanceRecord } from "./finance.js";
import { blank, stop } from "./demo.js";

function sample(extra = {}) {
  return {
    ...blank,
    fees: 0,
    adults: 2,
    client: "1",
    stops: [
      {
        ...stop("Est", 3),
        items: [
          {
            rate: { currency: "EUR", price: 100, sale: 160, unit: "Forfait" },
            count: 1,
          },
        ],
      },
    ],
    ...extra,
  };
}
test("commission sur net + majoration, remise puis taxe sur assiette explicite", () => {
  const q = sample({
    commission: 10,
    discount: 10,
    tax: 20,
    taxBasis: "Majoration + commission",
    fees: 5,
  });
  expect(priceQuote(q).base).toMatchObject({
    net: 100,
    commission: 12,
    discount: 13.2,
    margin: 20,
    tax: 6.4,
    sale: 130.2,
    pp: 65.1,
  });
  expect(priceQuote({ ...q, taxBasis: "Aucune" }).base.tax).toBe(0);
  expect(
    priceQuote({ ...q, taxBasis: "Vente remisée hors frais" }).base.tax,
  ).toBe(23.76);
  expect(() => priceQuote({ ...q, discount: 101 })).toThrow();
});
test("base vente conserve le coût net et remplace la majoration, y compris les variantes", () => {
  const q = sample({ priceMode: "Vente", patterns: [{ adults: 4 }] });
  const r = priceQuote(q);
  expect(r.base).toMatchObject({ net: 100, sale: 160, margin: 60 });
  expect(r.patterns[0].base.pp).toBe(40);
});
test("coûts et frais en dollars utilisent le cours interne une seule fois", () => {
  const q = sample({
    usdFx: 1.25,
    usdPresentation: 1.5,
    usdVoucher: 1.1,
    feeLines: [
      { fees: 2.5, currency: "USD", feeMode: "Personne" },
      { fees: 4200, currency: "MGA", feeMode: "Groupe" },
    ],
  });
  q.stops[0].items[0].rate.currency = "USD";
  expect(priceQuote(q).base).toMatchObject({ net: 80, fees: 5, sale: 101 });
  expect(() => priceQuote({ ...q, usdFx: 0 })).toThrow();
});
test("prorata fixe les taux de série et refuse les calendriers incomplets ou ambigus", () => {
  const q = sample({ seasonMode: "Prorata", series: "Est" });
  const db = {
    clients: [{ id: "1", seriesNames: [{ label: "Est", low: 10, high: 40 }] }],
    catalog: [
      {
        category: "seasons",
        from: "2027-05-01",
        to: "2027-05-13",
        season: "low",
      },
      {
        category: "seasons",
        from: "2027-05-14",
        to: "2027-05-31",
        season: "high",
      },
    ],
  };
  finishFinance(q, db);
  db.clients[0].seriesNames[0].low = 80;
  expect(priceQuote(q).effectiveMarkup).toBe(20);
  expect(priceQuote(q).base.sale).toBe(120);
  q.seasonCalendar[1].from = "2027-05-13";
  expect(() => priceQuote(q)).toThrow();
  q.seasonCalendar[1].from = "2027-05-16";
  expect(() => priceQuote(q)).toThrow();
});
test("soldes par devise et séries uniques", () => {
  const balance = { currency: "USD", amount: -20 };
  expect(() => validateFinanceRecord({ balances: [balance] })).not.toThrow();
  expect(() =>
    validateFinanceRecord({ balances: [balance, balance] }),
  ).toThrow();
  const serie = {
    label: "Est",
    low: 10,
    mid: 20,
    high: 30,
    peak: 40,
    shoulder: 15,
  };
  expect(() =>
    validateFinanceRecord({
      seriesNames: [serie, { ...serie, label: "est " }],
    }),
  ).toThrow();
});
