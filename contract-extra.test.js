import { test, expect } from "bun:test";
import { blank, stop } from "./demo.js";
import { calculate } from "./calc.js";
import { validatePeriods } from "./services.js";
import { serviceOrder, serviceTime } from "./contract-extra.js";
const hotel = {
  kind: "Hébergement",
  unit: "Personne / nuit",
  price: 100,
  name: "Test",
  currency: "EUR",
  board: "HB",
  from: "2027-01-01",
  to: "2027-12-31",
};
function quote(rate, line = {}, params = {}) {
  return calculate({
    ...blank,
    ...params,
    stops: [{ ...stop("Test", 2, 60), items: [{ rate, count: 1, ...line }] }],
  });
}
test("Grille d’occupation et tarif par nuit de la période, avec chauffeur", () => {
  const r = {
    ...hotel,
    plans: [
      {
        plan: "HB",
        rate: 100,
        tripleRate: 90,
        quadRate: 70,
        driver: 5,
        singleRate: 25,
      },
    ],
    periods: [
      {
        from: blank.start,
        to: blank.start,
        plan: "HB",
        price: 120,
        useExtras: "Oui",
        tripleRate: 105,
        driver: 15,
        singleRate: 35,
      },
    ],
  };
  expect(quote(r, { drivers: 1 }, { single: 1, triple: 1 }).base.net).toBe(
    120 + 3 * 105 + 15 + 35 + 100 + 3 * 90 + 5 + 25,
  );
  expect(quote(r, {}, { quad: 1 }).base.net).toBe(560);
  expect(() =>
    quote(r, {}, { quad: 1, focTarget: "Voyageur", focEvery: 2 }),
  ).toThrow("occupation");
});
test("Délais de rétrocession distincts, échéances et vérification de forfait", () => {
  const a = { from: "2027-05-01", to: "2027-05-15", days: 7 };
  const r = {
    ...hotel,
    release: 30,
    releaseDates: [a],
    payments: [{ event: "Service", pct: 50, mode: "Voucher", shift: -4 }],
    packageNights: 3,
  };
  expect(() => validatePeriods({ ...r, releaseDates: [a, a] })).toThrow(
    "chevauchent",
  );
  const result = quote(r);
  expect(result.lines[0].notes.join(" ")).toContain("2027-05-05");
  expect(result.lines[0].notes.join(" ")).toContain("2027-05-08");
  expect(result.warnings.join(" ")).toContain("forfait");
});
test("Gratuités contractuelles non cumulables et capacités du charter", () => {
  const r = { ...hotel, contractPaying: 2, contractFree: 2 };
  expect(quote(r).base.net).toBe(400);
  expect(() => quote(r, {}, { focTarget: "Voyageur", focEvery: 2 })).toThrow(
    "gratuité",
  );
  expect(
    quote({
      ...hotel,
      unit: "Forfait",
      kind: "Charter",
      capacity: 3,
      billCapacity: "Oui",
    }).base.net,
  ).toBe(200);
});
test("Parc à effectif partiel et suppléments par tranche de voyageurs", () => {
  const park = {
    ...hotel,
    unit: "Personne",
    kind: "Parc",
    parkAccess: "Étudiant",
  };
  expect(quote(park, { paxBilled: 2 }).base.net).toBe(200);
  expect(() => quote(park, { paxBilled: 5 })).toThrow();
  const special = ["Adulte", "Enfant", "Bébé"].map((basis, i) => ({
    basis,
    value: [10, 5, 1][i],
    when: blank.start,
  }));
  const q = {
    adults: 2,
    children: 1,
    minors: [{ age: 1, category: "Bébé", sharing: "Avec adulte" }],
  };
  expect(quote({ ...park, special }, {}, q).base.net).toBe(426);
  expect(() => quote({ ...park, special }, { paxBilled: 1 }, q)).toThrow("âge");
});
test("Chauffeur et km à vide par véhicule, carburant et coût manuel", () => {
  const r = {
    ...hotel,
    unit: "Kilomètre",
    kind: "Transport",
    capacity: 3,
    price: 1,
    emptyKm: 0.5,
    driverMode: "Chauffeur en supplément",
    driverDaily: 5,
    fuelPer100: 10,
    fuelPrice: 2,
  };
  const l = { includeDriver: "Oui", emptyDistance: 20, addFuel: "Oui" };
  expect(quote(r, l).base.net).toBe(2 * (60 + 10 + 10 + 16));
  expect(quote(r, { ...l, manual: "Oui", manualCost: 8 }).base.net).toBe(8);
});
test("Tri chronologique par jour et horaire de pension sans mutation des lignes", () => {
  const items = [
    { rate: hotel },
    { rate: { ...hotel, plans: [{ plan: "HB", checkin: "12:30" }] } },
    { rate: { ...hotel, serviceTime: "09:00" } },
    { rate: { ...hotel, serviceTime: "07:00" }, offset: 1 },
  ];
  expect(serviceOrder(items).map(serviceTime)).toEqual([
    "09:00",
    "12:30",
    "",
    "07:00",
  ]);
  expect(serviceTime(items[0])).toBe("");
});
import { groupBounds } from "./contract-extra.js";
test("Génération de paliers inclusifs sans recouvrement ni prix inventé", () => {
  expect(groupBounds(1, 5, 2)).toEqual([
    { minPax: 1, maxPax: 2, minStay: 0, maxStay: 365 },
    { minPax: 3, maxPax: 4, minStay: 0, maxStay: 365 },
    { minPax: 5, maxPax: 5, minStay: 0, maxStay: 365 },
  ]);
  expect(() => groupBounds(3, 2, 1)).toThrow();
  expect(() => groupBounds(1, 12, 0)).toThrow();
});
test("Configuration de chambre choisie, quantité selon capacité et alertes", () => {
  const room = { label: "Familiale", capacity: 4, note: "Lit bébé possible" };
  const rate = { ...hotel, unit: "Chambre", capacity: 2, roomOptions: [room] };
  const l = { roomChoice: room.label };
  expect(quote(rate, l).base.net).toBe(200);
  expect(quote(rate).base.net).toBe(400);
  expect(quote(rate, l).lines[0].notes.join(" ")).toContain(
    "Lit bébé possible",
  );
  expect(() => validatePeriods({ ...rate, roomOptions: [room, room] })).toThrow(
    "configuration",
  );
  expect(() => quote(rate, { roomChoice: "Autre" })).toThrow("inconnue");
});
