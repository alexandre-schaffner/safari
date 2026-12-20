import { check, shortest, number } from "./calc.js";

export function linkedIds(r) {
  const ids = [r?.link, ...(r?.links || []).map((x) => x.contract)].filter(
    (x) => x && x !== "none",
  );
  check(
    new Set(ids).size === ids.length,
    "Une prestation liée figure plusieurs fois.",
  );
  return ids;
}

export function validateGraph(contracts) {
  const graph = new Map(contracts.map((c) => [c.id, linkedIds(c)]));
  const seen = new Set(),
    pending = new Set();
  function visit(id) {
    if (seen.has(id)) return;
    check(graph.has(id), "Service lié absent de cette agence.");
    check(!pending.has(id), "Cycle entre prestations liées.");
    pending.add(id);
    for (const next of graph.get(id)) visit(next);
    pending.delete(id);
    seen.add(id);
  }
  for (const id of graph.keys()) visit(id);
}

export function validatePeriods(r) {
  const rooms = new Set();
  for (const entry of r.roomOptions || []) {
    const title = entry.label?.trim().toLowerCase();
    check(
      title && !rooms.has(title),
      "Donnez un nom distinct à chaque configuration de chambre.",
    );
    number(entry.capacity, 1, 999, true);
    rooms.add(title);
  }
  if (["Personne", "Personne / nuit"].includes(r.unit)) {
    check(
      Boolean(number(r.contractPaying ?? 0, 0, 999, true)) ===
        Boolean(number(r.contractFree ?? 0, 0, 999, true)),
      "Renseignez ensemble les voyageurs payants et offerts.",
    );
  }
  for (const [index, x] of (r.releaseDates || []).entries()) {
    check(
      r.from <= x.from && x.from <= x.to && x.to <= r.to,
      "Délai de rétrocession hors du contrat.",
    );
    number(x.days, 0, 999, true);
    check(
      !r.releaseDates
        .slice(0, index)
        .some((y) => y.from <= x.to && x.from <= y.to),
      "Les périodes de rétrocession se chevauchent.",
    );
  }
  for (const row of [...(r.plans || []), ...(r.periods || [])]) {
    for (const k of [
      "tripleRate",
      "quadRate",
      "singleRate",
      "driver",
      "leader",
      "localGuide",
    ])
      number(row[k] ?? 0);
  }
  const periods = r.periods || [];
  for (const [i, p] of periods.entries()) {
    check(
      r.from <= p.from && p.from <= p.to && p.to <= r.to,
      "Chaque période doit être comprise dans le contrat.",
    );
    number(p.price);
    number(p.sale ?? 0);
    check(
      !periods
        .slice(0, i)
        .some(
          (x) =>
            (x.plan || "Toutes") === (p.plan || "Toutes") &&
            x.from <= p.to &&
            x.to >= p.from,
        ),
      "Deux périodes se chevauchent pour la même pension.",
    );
  }
}
export function attachService(q, i, j, item, contracts, suppliers, distances) {
  const draft = structuredClone(q),
    s = draft.stops[i];
  const previous = s.items[j];
  if (previous) s.items[j] = item;
  else s.items.push(item);
  // Keep already added services independent, including any seller edits.
  const known = new Set(linkedIds(previous?.rate)),
    catalog = new Map(contracts.map((c) => [c.id, c]));
  function add(rate) {
    for (const id of linkedIds(rate)) {
      if (known.has(id)) continue;
      known.add(id);
      const linked = catalog.get(id);
      check(linked && linked.closed !== "Oui", "Contrat lié indisponible.");
      s.items.push({
        id,
        count: 1,
        rate: linked,
        offset: item.offset || 0,
        linkedFrom: item.id,
      });
      add(linked);
    }
  }
  add(item.rate);
  const supplier = suppliers.find((r) => r.id === item.rate.supplier);
  if (
    !previous &&
    item.rate.kind === "Hébergement" &&
    supplier?.place &&
    s.name === "Arrivée"
  ) {
    s.name = supplier.place;
    const path = shortest(distances, draft.arrival, s.name);
    if (path && !s.km) s.km = path.km;
  }
  return draft;
}
