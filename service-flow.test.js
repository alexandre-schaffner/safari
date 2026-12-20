import { test, expect } from "bun:test";
import { serviceContext, routeDefaults } from "./dialog.js";
import { priceQuote } from "./scenarios.js";
import { blank, stop } from "./demo.js";

test("Le choix des pensions est limité aux tarifs et périodes du contrat", () => {
  const r = {
    kind: "Hébergement",
    unit: "Personne / nuit",
    board: "BB",
    plans: [{ plan: "BB" }, { plan: "HB" }],
    periods: [{ plan: "Toutes" }, { plan: "FB" }],
  };
  expect(serviceContext(r)).toEqual({
    vehicle: false,
    hotel: true,
    timed: true,
    plans: ["BB", "HB", "FB"],
  });
  expect(serviceContext({ ...r, unit: "Chambre" }).hotel).toBe(false);
  expect(serviceContext({ kind: "Guide", unit: "Jour" })).toMatchObject({
    timed: true,
    vehicle: false,
  });
  expect(serviceContext({ kind: "Parc", unit: "Personne" })).toMatchObject({
    timed: false,
    vehicle: false,
  });
});
test("Aperçu du transport cohérent avec le moteur, y compris étape sans nuit", () => {
  const stops = [
    stop("A", 0, 15),
    { ...stop("B", 2, 35), extra: 10 },
    stop("C", 1, 100),
  ];
  for (const unit of ["Kilomètre", "Véhicule / jour"]) {
    const rate = {
      kind: "Transport",
      unit,
      price: 1,
      name: "Voiture",
      capacity: 4,
      currency: "EUR",
      from: "2027-01-01",
      to: "2027-12-31",
    };
    expect(serviceContext(rate).vehicle).toBe(true);
    stops[0].items = [{ count: 1, span: 2, rate }];
    const hint = routeDefaults(stops, 2, 7, 4);
    expect(hint).toEqual({ days: 3, km: 60, vehicles: 2 });
    expect(priceQuote({ ...blank, stops, adults: 7 }).base.net).toBe(
      hint.vehicles * (unit === "Kilomètre" ? hint.km : hint.days),
    );
  }
});
