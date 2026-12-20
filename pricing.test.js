import { test, expect } from "bun:test";
import { calculate } from "./calc.js";
import { blank, stop } from "./demo.js";

const hotel = {
  kind: "Hébergement",
  unit: "Personne / nuit",
  name: "Suite",
  price: 120,
  currency: "EUR",
  board: "HB",
  plans: [
    { plan: "HB", rate: 100, singleRate: 40, driver: 10, localGuide: 20 },
    { plan: "BB", rate: 70, singleRate: 30 },
  ],
};
function price(params = {}, rate = hotel, line = {}) {
  return calculate({
    ...blank,
    fees: 0,
    markup: 0,
    adults: 2,
    ...params,
    stops: [{ ...stop("Est", 3), items: [{ rate, count: 1, ...line }] }],
  });
}
test("demi-pension 2027, single, guide et chauffeur dans la grille MGA", () => {
  const r = price(
    { single: 2, localGuides: 1, guide: "Les deux", guideSingle: "Oui" },
    {
      ...hotel,
      currency: "MGA",
      plans: [
        {
          plan: "HB",
          rate: 671250,
          singleRate: 446250,
          driver: 40000,
          localGuide: 50000,
        },
      ],
    },
    { drivers: 1 },
  );
  expect(r.lines[0].raw).toBe(4027500 + 2 * 3 * 446250 + 3 * 40000);
  expect(r.lines[0].guideRaw).toBe(150000);
  expect(r.guided.net).toBe(1660.71);
  expect(r.lines[0].total).toBe(r.base.net);
});
test("pension remplacée, accompagnateur et guide au tarif voyageur à défaut de tarif négocié", () => {
  const r = price(
    {
      leaders: 1,
      localGuides: 1,
      guide: "Avec guide",
      guideSingle: "Oui",
      leaderSingle: "Oui",
    },
    hotel,
    { plan: "BB" },
  );
  expect(r.base.net).toBe(720);
  expect(r.guided.net).toBe(1020);
  expect(r.lines[0].total).toBe(1020);
  expect(r.guided.pp).toBe(510);
});
test("gratuités sur le coût hôtelier et seuil de payants", () => {
  expect(price({ focTarget: "Voyageur", focEvery: 2 }).base.net).toBe(600);
  expect(
    price({ adults: 3, focTarget: "Voyageur", focEvery: 2 }).base.net,
  ).toBe(600);
  const group = {
    focTarget: "Guide",
    focEvery: 15,
    localGuides: 1,
    guide: "Les deux",
  };
  expect(price(group).guided.net).toBe(660);
  expect(price({ ...group, forceFoc: "Oui" }).guided.net).toBe(600);
  expect(price({ ...group, adults: 15 }).guided.net).toBe(4500);
});
test("enfants par âge, partage, effectif, limites incluses et absence de cumul", () => {
  const minors = [
    { age: 2, sharing: "Avec adulte" },
    { age: 9, sharing: "Chambre propre" },
  ];
  const rules = [
    { minAge: 0, maxAge: 2, sharing: "Avec adulte", method: "Gratuit" },
    {
      minAge: 3,
      maxAge: 10,
      sharing: "Chambre propre",
      method: "Réduction %",
      value: 25,
      minAdults: 2,
      minChildren: 2,
      maxChildren: 3,
    },
  ];
  const r = { ...hotel, childRules: rules };
  expect(price({ minors }, r).base.net).toBe(825);
  expect(price({ minors, adults: 1 }, r).base.net).toBe(600);
  expect(() =>
    price({ minors }, { ...hotel, childRules: [...rules, ...rules] }),
  ).toThrow("Plusieurs règles");
  expect(() => price({ minors, single: 2 }, r)).toThrow("répartition");
  expect(
    price({ minors }, { ...hotel, unit: "Chambre", capacity: 3 }).base.net,
  ).toBe(360);
});
test("paliers puis suppléments datés par personne, priorité du coût manuel intégral", () => {
  const tier = {
    minPax: 2,
    maxPax: 3,
    minStay: 3,
    maxStay: 4,
    method: "Tarif fixe",
    value: 80,
  };
  const r = {
    ...hotel,
    tiers: [tier],
    special: [
      { when: "2027-05-14", value: 25, basis: "Personne" },
      { when: "2027-05-15", value: 10, basis: "Groupe" },
    ],
  };
  expect(price({}, r).base.net).toBe(530);
  expect(price({}, r, { manual: "Oui", manualCost: 470 }).base.net).toBe(470);
  expect(() => price({}, { ...r, tiers: [tier, tier] })).toThrow("superposés");
});
test("tarifs par jour de véhicule, capacité, jours invalides et tarif absent", () => {
  const r = {
    unit: "Véhicule / jour",
    price: 100,
    capacity: 1,
    halfDay: 55,
    emptyDay: 15,
  };
  const daily = [
    { day: 1, usage: "Demi-journée" },
    { day: 3, usage: "À vide" },
  ];
  expect(price({}, r, { daily }).base.net).toBe(340);
  expect(() => price({}, r, { daily: [...daily, ...daily] })).toThrow(
    "même jour",
  );
  expect(() => price({}, r, { daily, vehicleDays: 2 })).toThrow("hors");
  expect(() => price({}, r, { daily: [{ day: 1, usage: "Journée" }] })).toThrow(
    "manquant",
  );
});

import { shortest, fastest } from "./calc.js";
test("trajet : le plus rapide peut être plus long ; pas de durée fictive ou de retour interdit", () => {
  const edges = [
    { origin: "A", destination: "B", km: 10, minutes: 60, reverse: "Oui" },
    { origin: "A", destination: "C", km: 15, minutes: 10 },
    { origin: "C", destination: "B", km: 2, minutes: 15 },
    { origin: "B", destination: "D", km: 2, minutes: 0 },
  ];
  expect(shortest(edges, "a", "b").km).toBe(10);
  expect(fastest(edges, "A", "B").minutes).toBe(25);
  expect(fastest(edges, "B", "A").minutes).toBe(60);
  expect(fastest(edges, "C", "A").path).toEqual(["C", "B", "A"]);
  expect(shortest(edges, "A", "D").minutes).toBeNull();
  expect(fastest(edges, "A", "D")).toBeUndefined();
  expect(shortest(edges, "D", "A")).toBeUndefined();
});
test("tarification en USD : même taux unique pour lignes et frais, sans taux refusé", () => {
  const tariff = { unit: "Personne", price: 125, currency: "USD" };
  const q = { usdFx: 1.25, feeLines: [{ fees: 25, currency: "USD" }] };
  expect(price(q, tariff).base.sale).toBe(220);
  expect(() => price({}, tariff)).toThrow("dollars");
  expect(() => price({ feeLines: q.feeLines })).toThrow("dollars");
});
test("trois nuits, grille HB, période générale et spécifique, vente et net séparés", () => {
  const shift = { from: "2027-05-13", to: "2027-05-14", price: 120, sale: 150 };
  const end = { ...shift, from: shift.to, plan: "HB", price: 140, sale: 170 };
  const tariff = {
    ...hotel,
    plans: [{ ...hotel.plans[0], sale: 110 }],
    periods: [shift, end],
  };
  const q = { priceMode: "Vente", guide: "Les deux", localGuides: 1 };
  const r = price(q, tariff);
  expect(r.base.net).toBe(720);
  expect(r.guided.net).toBe(780);
  expect(r.saleBase).toBe(860);
  expect(r.saleGuided).toBe(920);
  expect(() => price(q, { ...tariff, periods: [shift, shift] })).toThrow(
    "superposées",
  );
  expect(() =>
    price(q, { ...tariff, periods: [{ ...shift, closed: "Oui" }] }),
  ).toThrow("fermée");
  expect(() => price(q, hotel)).toThrow("vente absent");
  expect(() => price(q, tariff, { manual: "Oui", manualCost: 200 })).toThrow(
    "manuel",
  );
});
test("coût minimum par jour et véhicule avant carburant ; kilométrage additionnel ventilé", () => {
  const rate = {
    unit: "Kilomètre",
    capacity: 1,
    price: 2,
    dailyMinimum: 50,
    fuelPer100: 10,
    fuelPrice: 2,
  };
  const travel = {
    addFuel: "Oui",
    daily: [
      { day: 1, km: 50 },
      { day: 2, km: 20 },
    ],
  };
  expect(price({}, rate, travel).base.net).toBe(428);
  expect(price({}, rate, { ...travel, addFuel: "Non" }).base.net).toBe(400);
  expect(
    price({}, { ...rate, unit: "Véhicule / jour", price: 55 }, travel).base.net,
  ).toBe(358);
  expect(() => price({}, { ...rate, fuelPrice: 0 }, travel)).toThrow(
    "consommation",
  );
  expect(
    price({}, rate, { ...travel, manual: "Oui", manualCost: 123 }).base.net,
  ).toBe(123);
});
