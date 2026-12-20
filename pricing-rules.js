import Decimal from "decimal.js";
export const D = Decimal.clone({
  precision: 48,
  rounding: Decimal.ROUND_HALF_UP,
});
export const mul = (x, ...xs) =>
  xs.reduce((v, n) => v.times(n), new D(x)).toNumber();
export const sum = (...xs) =>
  xs.reduce((v, n) => v.plus(n), new D(0)).toNumber();
export const cents = (x) => new D(x).toDecimalPlaces(2).toNumber();
export const converted = (x, fx) => cents(new D(x).div(fx));
export const rateKeys = ["next", "second", "transport"];
export const vehicleFields = {
  kmRate: "Kilomètre",
  overland: "Overland",
  fullDay: "Journée",
  halfDay: "Demi-journée",
  driverDaily: "Chauffeur",
  emptyKm: "Km à vide",
  returnDay: "Jour de retour",
  emptyDay: "Jour à vide",
  dailyMinimum: "Minimum",
  price: "Base journalière",
};
export function vehicleRate(l) {
  const r = { ...l.rate },
    seen = new Set();
  for (const { field, value, currency, reason } of l.overrides || []) {
    const key = field === "kmRate" && r.unit === "Kilomètre" ? "price" : field;
    if (
      !Object.hasOwn(vehicleFields, field) ||
      seen.has(key) ||
      !Number.isFinite(value) ||
      value < 0 ||
      currency !== r.currency ||
      !reason?.trim()
    )
      throw Error(
        "Dérogation unique avec motif et devise du contrat requise · " + r.name,
      );
    seen.add(key);
    r[key] = value;
    if (key === "price")
      r.periods = r.periods?.map((p) => ({ ...p, price: value }));
  }
  return r;
}
export function emptyRuns(l, r, count) {
  let km = 0,
    amount = 0;
  const notes = [],
    alerts = [];
  for (const [prefix, title] of [
    ["before", "Avant"],
    ["return", "Après"],
  ]) {
    const mode = l[prefix + "Mode"],
      legs = l[prefix + "Legs"] || [];
    if (!mode || mode === "Aucun") continue;
    if (prefix === "return" && l.emptyDistance)
      throw Error("Choisissez un seul mode de retour à vide.");
    const days = l[prefix + "Days"],
      fixed = l[prefix + "Fixed"],
      usual = mode === "Usuel";
    const route = legs.length
      ? legs
      : [
          {
            origin: l[prefix + "Origin"],
            destination: l[prefix + "Destination"],
            km: l[prefix + "Km"],
          },
        ];
    const valid = route.every(
      (x) =>
        x.origin?.trim() &&
        x.destination?.trim() &&
        Number.isFinite(x.km) &&
        x.km >= 0 &&
        Number.isFinite(x.extra ?? 0) &&
        (x.extra ?? 0) >= 0,
    );
    const base = valid ? sum(...route.map((x) => x.km)) : 0,
      extra = valid ? sum(...route.map((x) => x.extra ?? 0)) : 0,
      distance = sum(base, extra);
    km = sum(km, distance);
    const daily = usual
      ? r.unit === "Véhicule / jour"
        ? r.price
        : 0
      : r.returnDay || 0;
    const driver = usual
      ? l.includeDriver === "Oui" && r.driverMode === "Chauffeur en supplément"
        ? r.driverDaily
        : 0
      : r.returnDriver || 0;
    const unit = usual
      ? r.unit === "Kilomètre"
        ? r.price
        : r.mixed === "Oui"
          ? r.kmRate
          : 0
      : r.emptyKm || 0;
    if (
      !valid ||
      !Number.isInteger(days) ||
      days <= 0 ||
      days > 365 ||
      !["Contrat", "Usuel", "Forfait"].includes(mode) ||
      (mode === "Forfait"
        ? !(Number.isFinite(fixed) && fixed > 0)
        : ![daily, driver, unit].every((v) => Number.isFinite(v) && v >= 0) ||
          !(daily || driver || unit))
    ) {
      alerts.push("Retour à vide incomplet · " + title + " · total provisoire");
      continue;
    }
    const subtotal =
      mode === "Forfait"
        ? fixed
        : sum(mul(days, sum(daily, driver)), mul(distance, unit));
    amount = sum(amount, mul(subtotal, count));
    notes.push(
      [
        title,
        mode,
        route
          .map((x) =>
            [x.origin, x.stop, x.destination, x.note]
              .filter(Boolean)
              .join(" → "),
          )
          .join(" / "),
        base + " + " + extra + " = " + distance + " km",
        days + " j",
        mode === "Forfait"
          ? "forfait " + fixed
          : "jour " + daily + " + chauffeur " + driver + " + km × " + unit,
        count + " × " + subtotal + " " + r.currency,
      ].join(" · "),
    );
  }
  if (l.emptyDistance) {
    if (
      !Number.isFinite(l.emptyDistance) ||
      l.emptyDistance < 0 ||
      !Number.isFinite(r.emptyKm) ||
      r.emptyKm <= 0
    )
      alerts.push("Tarif à vide absent · total provisoire");
    else {
      km = sum(km, l.emptyDistance);
      const value = mul(r.emptyKm, l.emptyDistance, count);
      amount = sum(amount, value);
      notes.push(l.emptyDistance + " km à vide · " + value);
    }
  }
  if (km && l.addFuel === "Oui" && r.emptyFuelIncluded !== "Oui") {
    const fuel = mul(km, count, r.fuelPer100, r.fuelPrice, 0.01);
    amount = sum(amount, fuel);
    notes.push("Carburant à vide · " + fuel);
  }
  return { km: mul(km, count), amount, notes, alerts };
}

export function feeDecision(q, people, days) {
  const rows = [q, ...(q.feeLines || [])].map((x, i) => [
    x.fees,
    x.feeMode || "Groupe",
    x.currency || "EUR",
    i ? x.template : q.feePreset,
    i ? x.label : q.feeReason,
  ]);
  const keys = rows.map((x) => JSON.stringify(x.slice(0, 3)));
  const duplicates = keys.map(
    (key, i) => rows[i][0] > 0 && keys.indexOf(key) !== keys.lastIndexOf(key),
  );
  const signature = JSON.stringify([
    rows,
    people,
    days,
    q.start,
    q.fxDate,
    q.fx,
    q.usdFx,
    rows.map((x) => q.rates?.[x[2]]?.cost),
  ]);
  return {
    duplicates,
    signature,
    pending: duplicates.some(Boolean) && !q.feeApproval?.includes(signature),
  };
}

export function protectedCost(q, l, day, source, notes, alerts) {
  const r = l.rate;
  if (l.protectionSource === "Déjà protégé" || r.alreadyProtected === "Oui") {
    notes.push("P · déjà protégé");
    return 0;
  }
  if (l.protect === "Oui" && l.protectionSource === "Montant confirmé") {
    if (!q.protection) return 0;
    if (l.protectionProof?.trim() && l.protectionAmount > 0) {
      notes.push(
        "P · montant historique " +
          l.protectionAmount +
          " " +
          r.currency +
          " · " +
          l.protectionProof,
      );
      return l.protectionAmount;
    }
    alerts.push("Protection à confirmer · total provisoire");
    return 0;
  }
  if (
    l.manual === "Oui" ||
    (!q.protections && r.ownProtection !== "Oui" && l.protect !== "Oui")
  )
    return 0;
  const year = Number(r.to?.slice(0, 4)),
    gap = Number(day.slice(0, 4)) - year;
  if (day >= r.from && day <= r.to) return 0;
  const own = r.ownProtection === "Oui";
  const key =
    r.kind === "Transport" ? "transport" : gap === 1 ? "next" : "second";
  const pct = (own ? r.protections : q.protections)?.[key];
  if (!year || gap < 1 || !source || !Number.isFinite(pct) || pct < 0) {
    alerts.push(
      "Protection à arbitrer · " +
        (!source || !year
          ? "tarif source absent"
          : gap < 1
            ? "validité dans l’année ou future"
            : "taux absent") +
        " · total provisoire",
    );
    return 0;
  }
  if (gap > 2) alerts.push("Protection au-delà de N+2 · " + day);
  const amount = mul(source, pct, 0.01);
  notes.push(
    [
      "P",
      year,
      own ? "Contrat" : "Agence",
      key,
      pct + " %",
      source + " + " + amount + " = " + sum(source, amount) + " " + r.currency,
    ].join(" · "),
  );
  return amount;
}
