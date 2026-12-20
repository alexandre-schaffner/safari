import { blank, stop } from "./demo.js";
import { assignIds } from "./costing.js";

export const rate = (kind, unit, price, fields = {}) => ({
  name: kind + " " + unit,
  detail: "Témoin",
  kind,
  unit,
  price,
  currency: "EUR",
  capacity: 4,
  from: "2027-01-01",
  to: "2027-12-31",
  ...fields,
});
export function reference() {
  const stops = [20, 60, 100].map((km, i) => stop("Étape " + (i + 1), 1, km));
  const add = (contract, params = {}) =>
    stops[0].items.push({ rate: contract, count: 1, ...params });
  const hotel = rate("Hébergement", "Personne / nuit", 40, { board: "HB" });
  for (const s of stops) s.items.push({ rate: hotel, count: 1 });
  add(rate("Excursion", "Personne", 8));
  add(rate("Autre", "Chambre", 12, { capacity: 2 }));
  add(rate("Autre", "Forfait", 20));
  add(rate("Transfert", "Véhicule / jour", 5, { capacity: 2 }), {
    vehicles: 2,
  });
  add(
    rate("Transport", "Véhicule / jour", 60, {
      mixed: "Oui",
      kmRate: 0.25,
      dailyMinimum: 75,
      driverDaily: 10,
      driverMode: "Chauffeur en supplément",
      returnDay: 50,
      returnDriver: 10,
      emptyKm: 0.2,
    }),
    {
      lineId: "circuit",
      span: 3,
      includeDriver: "Oui",
      returnMode: "Contrat",
      returnOrigin: "C",
      returnDestination: "A",
      returnDays: 2,
      returnKm: 400,
    },
  );
  add(rate("Repas", "Personne", 8), {
    beneficiary: "Chauffeur",
    driverCount: 1,
    vehicleId: "circuit",
  });
  return assignIds({
    ...blank,
    title: "Circuit témoin",
    fx: 1,
    markup: 0,
    fees: 21,
    double: 2,
    stops,
  });
}
export async function saveReference(call, client) {
  const data = reference();
  data.client = client;
  const saved = new Map();
  for (const l of data.stops.flatMap((s) => s.items)) {
    if (saved.has(l.rate)) {
      l.id = saved.get(l.rate);
      delete l.rate;
      continue;
    }
    const { kind, name } = l.rate;
    const supplier = await call({
      op: "put",
      table: "suppliers",
      data: { kind, name },
    });
    l.id = await call({
      op: "put",
      table: "contracts",
      data: { ...l.rate, supplier },
    });
    saved.set(l.rate, l.id);
    delete l.rate;
  }
  return call({ op: "save", data });
}
