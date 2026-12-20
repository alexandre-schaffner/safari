import { test, expect } from "bun:test";
import { blank, stop } from "./demo.js";
import { rate } from "./reference.js";
import { priceQuote } from "./scenarios.js";

function quote(nights, contract) {
  return {
    ...blank,
    adults: 1,
    fees: 0,
    markup: 0,
    stops: [{ ...stop("Test", nights), items: [{ rate: contract, count: 1 }] }],
  };
}
test("Quatre nuits, deux saisons, forfait M0 et prix de vente sans cumul", () => {
  const q = quote(
    4,
    rate("Hébergement", "Personne / nuit", 100, { sale: 117.5 }),
  );
  q.seasonMode = "Prorata";
  q.seasonCalendar = [
    { from: q.start, to: q.start, markup: 10 },
    { from: "2027-05-13", to: "2027-05-15", markup: 20 },
  ];
  expect(priceQuote(q).base).toMatchObject({ net: 400, margin: 70, sale: 470 });
  q.stops[0].items.push({
    rate: rate("Autre", "Forfait", 50, { sale: 200 }),
    count: 1,
    customMarkup: "Oui",
    lineMarkup: 0,
  });
  const expected = { net: 450, margin: 70, sale: 520 };
  expect(priceQuote(q).base).toMatchObject(expected);
  q.priceMode = "Vente";
  expect(priceQuote(JSON.parse(JSON.stringify(q))).base).toMatchObject(
    expected,
  );
  q.seasonCalendar = [{ from: q.start, to: "2027-05-15", markup: 30 }];
  expect(priceQuote(q).base).toMatchObject(expected);
  delete q.stops[0].items[0].rate.sale;
  expect(() => priceQuote(q)).toThrow("Prix de vente absent");
  q.saleFallback = "Oui";
  expect(priceQuote(q).base.sale).toBe(570);
  q.seasonCalendar[0].to = "2027-05-14";
  expect(() => priceQuote(q)).toThrow("Calendrier incomplet");
  q.seasonCalendar.push({ from: "2027-05-14", to: "2027-05-15", markup: 20 });
  expect(() => priceQuote(q)).toThrow("superposées");
});
test("Protection par nuit sur le dernier tarif, sans cumul au changement d'année", () => {
  const q = quote(
    2,
    rate("Hébergement", "Personne / nuit", 100, {
      from: "2026-01-01",
      to: "2026-12-31",
      periods: [{ from: "2026-12-01", to: "2026-12-31", price: 120 }],
    }),
  );
  q.protections = { next: 10, second: 20, transport: 8 };
  q.start = "2026-12-31";
  expect(priceQuote(q).base.net).toBe(252);
  q.start = "2027-12-31";
  expect(priceQuote(q).base.net).toBe(276);
  q.start = "2028-04-01";
  expect(priceQuote(q).base.net).toBe(288);
});
test("Dérogation au tarif kilométrique et coût usuel à vide", () => {
  const r = rate("Transport", "Kilomètre", 0.2345);
  const q = quote(1, r);
  const l = q.stops[0].items[0];
  q.stops[0].km = 120;
  expect(priceQuote(q).base.net).toBe(28.14);
  Object.assign(l, {
    beforeMode: "Usuel",
    beforeDays: 1,
    beforeOrigin: "A",
    beforeDestination: "B",
    beforeKm: 30,
  });
  expect(priceQuote(q).base.net).toBe(35.18);
  const override = {
    field: "kmRate",
    currency: "EUR",
    reason: "Contrat test",
    value: 0.3,
  };
  l.overrides = [override];
  expect(priceQuote(q).base.net).toBe(45);
  expect(r.price).toBe(0.2345);
  l.overrides.push({ ...override, field: "price" });
  expect(() => priceQuote(q)).toThrow("Dérogation unique");
});
test("Tarif chauffeur distinct protégé sur la dernière période", () => {
  const r = rate("Repas", "Personne", 20, {
    driverPricing: "Distinct",
    driverPrice: 3,
    periods: [
      { from: "2027-12-01", to: "2027-12-31", price: 25, driverPrice: 2 },
    ],
  });
  const q = quote(1, r);
  q.protections = { next: 10, second: 20, transport: 8 };
  q.start = "2028-01-03";
  const l = q.stops[0].items[0];
  Object.assign(l, { beneficiary: "Mixte", driverCount: 1 });
  expect(priceQuote(q).sections).toMatchObject({
    Transport: 2.2,
    Services: 27.5,
  });
  l.beneficiary = "Chauffeur";
  expect(priceQuote(q).base.net).toBe(2.2);
});
