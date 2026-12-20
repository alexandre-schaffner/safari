import { test, expect } from "bun:test";
import {
  contractContext,
  projectContract,
  removedSettings,
} from "./contract-extra.js";
import { calculate } from "./calc.js";
import { blank, stop } from "./demo.js";
import { validatePeriods } from "./services.js";

const hotel = {
  kind: "Hébergement",
  unit: "Personne / nuit",
  capacity: 1,
  board: "HB",
  name: "Exemple",
  currency: "EUR",
  price: 80,
  from: "2027-01-01",
  to: "2027-12-31",
  plans: [{ plan: "HB", rate: 85 }],
  childRules: [{ method: "Gratuit", value: 135 }],
  periods: [
    {
      from: "2027-05-01",
      to: "2027-05-31",
      plan: "HB",
      price: 95,
      useExtras: "Oui",
      singleRate: 35,
    },
  ],
};
test("Les dix catégories proposent une unité et les contrôles du métier", () => {
  for (const [kind, unit, key] of [
    ["Hébergement", "Personne / nuit", "plans"],
    ["Transport", "Kilomètre", "driverMode"],
    ["Transfert", "Forfait", "journey"],
    ["Parc", "Personne", "parkAccess"],
    ["Excursion", "Personne", "contractPaying"],
    ["Guide", "Jour", "contractPaying"],
    ["Repas", "Personne", "mealType"],
    ["Vol", "Personne", "journey"],
    ["Charter", "Forfait", "billCapacity"],
    ["Autre", "Forfait", "board"],
  ]) {
    const { allowed, active } = contractContext({ kind, unit });
    expect(allowed[0]).toBe(unit);
    expect(active[key]).toBe(!["Guide", "Autre"].includes(kind));
    expect(active.plans).toBe(kind === "Hébergement");
  }
});
test("Une grille hôtelière ne modifie pas une prestation de repas", () => {
  const meal = projectContract({
    ...hotel,
    kind: "Repas",
    unit: "Personne",
    mealType: "Déjeuner",
    capacity: NaN,
  });
  expect(meal).toMatchObject({
    capacity: 1,
    mealType: "Déjeuner",
    plans: [],
    childRules: [],
    board: "Non précisée",
  });
  expect(meal.periods[0]).toMatchObject({
    plan: "Toutes",
    singleRate: 0,
    useExtras: "Non",
  });
  validatePeriods(meal);
  const quote = calculate({
    ...blank,
    stops: [{ ...stop("Test", 3), items: [{ rate: meal, count: 1 }] }],
  });
  expect(quote.base.net).toBe(95 * blank.adults);
  expect(hotel.periods[0].singleRate).toBe(35);
  expect(projectContract(hotel).childRules[0].value).toBe(0);
  expect(hotel.childRules[0].value).toBe(135);
});
test("Les pertes sur une fiche existante sont signalées, pas sur une fiche vierge", () => {
  expect(removedSettings({ capacity: 2 }, hotel)).toEqual([]);
  expect(removedSettings(hotel, hotel)).toEqual([]);
  expect(removedSettings(hotel, { ...hotel, unit: "Chambre" })).toEqual(
    expect.arrayContaining(["plans", "childRules", "periods"]),
  );
});
test("Forfait par capacité, journées et conduite suivent l’unité", () => {
  const r = {
    kind: "Transfert",
    unit: "Forfait",
    billCapacity: "Oui",
    capacity: 7,
    fullDay: 145,
    driverMode: "Chauffeur en supplément",
    driverDaily: 9,
  };
  expect(projectContract(r)).toMatchObject({
    capacity: 7,
    fullDay: 0,
    driverDaily: 0,
  });
  expect(projectContract({ ...r, unit: "Véhicule / jour" })).toMatchObject({
    capacity: 7,
    billCapacity: "Non",
    fullDay: 145,
    driverDaily: 9,
  });
  expect(
    projectContract({
      ...r,
      unit: "Kilomètre",
      driverMode: "Chauffeur inclus",
    }),
  ).toMatchObject({
    capacity: 7,
    billCapacity: "Non",
    fullDay: 0,
    driverDaily: 0,
  });
});
test("Capacité héritée sans incidence et conservation des alertes de tarif", () => {
  const meal = { kind: "Repas", unit: "Personne", capacity: 2 };
  expect(removedSettings(meal, meal)).toEqual([]);
  expect(
    removedSettings(
      { ...meal, plans: [{ plan: "BB", rate: 80 }], driverDaily: 50 },
      meal,
    ),
  ).toEqual(expect.arrayContaining(["plans", "driverDaily"]));
});
