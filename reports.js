import { feeDecision } from "./pricing-rules.js";
import { ratesAt } from "./currencies.js";
import {
  cents as round,
  calculate,
  date,
  feeTotal,
  divisor,
  applicablePeriod,
} from "./calc.js";
import { blank, stop } from "./demo.js";
import { starts, departure } from "./departures.js";
import { locationOf, overlaps } from "./criteria.js";

const local = (d) => new Date(d).toLocaleDateString("sv-SE");
const inside = (d, a, b) => (!a || d >= a) && (!b || (!!d && d <= b));
const equal = (item, f, keys) => keys.every((k) => !f[k] || f[k] === item[k]);
const seriesMatch = (links, f) =>
  (!f.series || links.some((l) => l.series === f.series)) &&
  (f.mode === "Séries uniquement"
    ? links.some((l) => l.series)
    : f.mode === "Hors séries"
      ? !links.some((l) => l.series)
      : true);
function selected(r, f) {
  return (
    equal(r, f, ["client", "hof", "site", "travelType"]) &&
    inside(r.created, f.createdFrom, f.createdTo) &&
    inside(r.validity, f.validFrom, f.validTo) &&
    ["title", "reference"].every(
      (k) => !f[k] || r[k]?.toLowerCase().includes(f[k].toLowerCase()),
    )
  );
}
export function feeRows(q, catalog) {
  const decision = feeDecision(q, q.result.people, q.result.days);
  return [q, ...(q.feeLines || [])].map((x, i) => {
    const preset = i ? x.template : x.feePreset;
    const template = catalog.find((c) => c.id === preset);
    const basis = x.feeMode || "Groupe",
      currency = x.currency || "EUR";
    const qty =
      basis === "Groupe"
        ? 1
        : q.result.people * (basis === "Personne" ? 1 : q.result.days + 1);
    const duplicate = decision.duplicates[i];
    return {
      preset,
      basis,
      qty,
      unit: x.fees,
      currency,
      fee: [
        i ? "Ajout" : "Base",
        template?.name || "Manuel",
        i ? x.label : q.feeReason,
      ]
        .filter(Boolean)
        .join(" · "),
      totalFees: q.result.base?.fees,
      amount: round(
        feeTotal(x, q.result.people, q.result.days, q.fx, q.usdFx, q.rates),
      ),
      alert: duplicate
        ? decision.pending
          ? "Doublon possible"
          : "Frais distincts confirmés"
        : "",
    };
  });
}
// A broken historical tariff must not hide the other services on a departure.
function auditTrip(q, start) {
  try {
    return departure(q, start);
  } catch {
    const lines = [];
    for (const [i, s] of q.stops.entries())
      for (const item of s.items) {
        const stops = q.stops.map((x, j) => ({
          ...x,
          items: i === j ? [item] : [],
        }));
        try {
          lines.push(departure({ ...q, stops }, start).result.lines[0]);
        } catch (e) {
          lines.push({
            alerts: [item.rate?.price == null ? "Tarif absent" : e.message],
          });
        }
      }
    const days = q.stops.reduce((sum, s) => sum + s.nights, 0);
    const people =
      q.result?.departures?.find((d) => d.start === start)?.people ??
      q.result?.people;
    return {
      ...q,
      start,
      end: date(start, days),
      result: { lines, people, days },
    };
  }
}
export function serviceRows(q, db) {
  const rows = [];
  let index = 0;
  q.stops.forEach((s, i) =>
    s.items.forEach((l, j) => {
      const line = q.result.lines[index++],
        r = l.rate || db.contracts.find((c) => c.id === l.id),
        provider = db.suppliers.find((x) => x.id === r?.supplier);
      const checks = (line?.alerts || []).filter(
        (x) => !x.startsWith("Tarif nul à qualifier"),
      );
      const route = q.stops.slice(i, i + (l.span || 1));
      if (l.rate?.price == null && !checks.includes("Tarif absent"))
        checks.push("Tarif absent");
      const live = db.contracts.find((c) => c.id === l.id);
      if (live?.rev && live.rev !== r?.rev) {
        checks.push(
          live.closed === "Oui"
            ? "Catalogue fermé"
            : "Tarif actualisé à vérifier",
        );
      }

      if (r?.closed === "Oui") checks.push("Contrat fermé");
      if (line?.start < r?.from || line?.end > r?.to)
        checks.push("Hors validité");
      if (l.costState === "Exclu" || l.costState === "Gratuit")
        checks.push([l.costState, l.freeReason].filter(Boolean).join(" · "));
      else if (line?.raw === 0 && l.costState !== "À obtenir")
        checks.push(
          l.freeReason?.trim()
            ? "Gratuit · " + l.freeReason
            : "Coût nul à vérifier",
        );
      if (
        line?.vehicles &&
        line.vehicles * r.capacity < (line.occupied ?? q.result.people)
      )
        checks.push("Capacité insuffisante");
      rows.push({
        i,
        j,
        checks,
        step: route.map((x) => x.name).join(" → "),
        supplier: r?.supplier,
        provider: provider?.name,
        group: provider?.group,
        contract: l.id,
        service: r?.name,
        kind: r?.kind,
        when: line?.start,
        last: line?.end,
        amount: line?.total,
        driverAmount: line?.driverAmount,
        trace: line?.notes?.join(" · "),
        capacity: r?.capacity,
        vehicles: line?.vehicles,
        km: line?.vehicleKm,
        loadedKm: line?.loadedKm,
        emptyKm: line?.emptyKm,
        occupied: line?.occupied,
        excluded: l.costState === "Exclu",
        lineId: l.lineId,
        minimum: r?.dailyMinimum || 0,
        driver: [r?.driverMode, l.includeDriver, r?.driverDaily]
          .filter(Boolean)
          .join(" · "),
        fuel: [l.addFuel, r?.fuelPer100, r?.fuelPrice]
          .filter(Boolean)
          .join(" · "),
        currency: r?.currency,
      });
    }),
  );
  for (const r of rows) {
    if (
      !r.excluded &&
      r.kind === "Transport" &&
      rows.some(
        (x) =>
          x !== r &&
          !x.excluded &&
          x.kind === "Transport" &&
          x.when <= r.last &&
          x.last >= r.when,
      )
    )
      r.checks.push("Chevauchement");
    r.alert = r.checks.length
      ? [r.when, r.lineId, ...r.checks].filter(Boolean).join(" · ")
      : "";
  }
  return rows;
}
export function audit(db, type, f = {}) {
  const rows = [];
  for (const { data: q, code, v, done, created } of db.versions) {
    const header = {
      code,
      v,
      client: q.client,
      customer: q.customer.name,
      reference: q.reference || "C" + code,
      title: q.title,
      created: local(done || created),
      validity: q.validUntil,
      hof: q.hof,
      site: q.site,
      seller: q.seller,
      travelType: q.travelType,
    };
    if (!selected(header, f)) continue;
    for (const start of starts(q)) {
      if (!inside(start, f.travelFrom, f.travelTo)) continue;
      const links = db.links.filter(
        (l) => l.code === code && l.v === v && l.start === start,
      );
      if (!seriesMatch(links, f)) continue;
      const base = { ...header, start, series: links[0]?.series };
      try {
        const trip = auditTrip(q, start);
        const items =
          type === "fees" ? feeRows(trip, db.catalog) : serviceRows(trip, db);
        for (const x of items) {
          if (type === "transport" && x.kind !== "Transport" && !x.driverAmount)
            continue;
          if (!equal(x, f, ["preset", "kind", "group", "supplier", "contract"]))
            continue;
          rows.push({
            ...base,
            end: trip.end,
            people: trip.result.people,
            ...x,
          });
        }
      } catch (e) {
        rows.push({ ...base, alert: e.message });
      }
    }
  }
  return rows;
}

export function materialisation(db, versions, f = {}, standalone = []) {
  const counts = (name) => ({
    name,
    initial: 0,
    amendments: 0,
    ops: 0,
    unquoted: 0,
    cancelled: 0,
  });
  const map = new Map(db.clients.map((c) => [c.id, counts(c.name)]));
  const total = counts("Total");
  const add = (id, key, n = 1) => {
    map.get(id)[key] += n;
    total[key] += n;
  };
  for (const r of versions) {
    const links = db.links.filter((l) => l.code === r.code);
    if (!selected({ ...r, created: local(r.created) }, f)) continue;
    if (seriesMatch(links, f))
      add(r.client, r.v === 1 ? "initial" : "amendments");
    for (const link of links.filter(
      (l) => l.v === r.v && l.dossier && seriesMatch([l], f),
    )) {
      add(r.client, "ops");
      if (link.cancelled) add(r.client, "cancelled");
    }
  }
  for (const tour of standalone) {
    if (!selected(tour, f) || !seriesMatch([tour], f)) continue;
    add(tour.client, "unquoted");
    if (tour.cancelled) add(tour.client, "cancelled");
  }
  const rows = [...map.values()].filter(
    (r) => f.empty || r.initial || r.amendments || r.ops || r.unquoted,
  );
  return [...rows, total].map((r) => ({
    ...r,
    ratio: r.initial ? round((100 * r.ops) / r.initial) + " %" : "—",
  }));
}

// Split only at price, supplement and exchange boundaries. Each row represents one night.
export function costs(db, f = {}, matches = () => true) {
  const rows = [];
  const fx = db.catalog
    .filter((x) => x.category === "exchange" && x.fxDate)
    .sort((a, b) => b.fxDate.localeCompare(a.fxDate));
  for (const c of db.contracts) {
    const s = locationOf(db.suppliers.find((x) => x.id === c.supplier));
    if (
      c.kind !== "Hébergement" ||
      c.closed === "Oui" ||
      !matches(s, c) ||
      !equal(s, f, ["country", "region", "placeKey", "group"]) ||
      !equal(c, f, ["supplier"]) ||
      !overlaps(c, f.validFrom, f.validTo, false)
    )
      continue;
    const from = f.stayFrom > c.from ? f.stayFrom : c.from,
      to = f.stayTo && f.stayTo < c.to ? f.stayTo : c.to;
    if (from > to) continue;
    const periods = c.periods || [];
    const changes = [
      from,
      ...db.catalog
        .filter((x) => x.category === "currencies" && x.iso === c.currency)
        .flatMap((x) => (x.history || []).map((y) => y.when)),
      ...periods.flatMap((p) => [p.from, date(p.to, 1)]),
      ...(c.special || []).flatMap((p) => [p.when, date(p.when, 1)]),
      ...(["USD", "MGA"].includes(c.currency) ? fx.map((x) => x.fxDate) : []),
    ];
    const boundaries = [
      ...new Set(changes.filter((x) => x >= from && x <= to)),
    ].sort();
    const plans = new Set(
      [
        c.board,
        ...(c.plans || []).map((x) => x.plan),
        ...periods.map((x) => x.plan),
      ].filter((x) => x && !["Toutes", "Non précisée"].includes(x)),
    );
    if (!plans.size) plans.add("Non précisée");
    for (const plan of plans)
      for (const [i, start] of boundaries.entries()) {
        if (f.plan && plan !== f.plan) continue;
        const row = {
          supplier: s.name,
          service: c.name,
          id: c.id,
          plan,
          start,
          end: boundaries[i + 1] ? date(boundaries[i + 1], -1) : to,
          currency: c.currency,
        };
        try {
          const p = applicablePeriod(c, plan, start);
          if (
            plan !== "Non précisée" &&
            plan !== c.board &&
            !c.plans?.some((x) => x.plan === plan) &&
            p?.plan !== plan
          )
            continue;
          const rate = fx.find((x) => x.fxDate <= start);
          const quote = (adults, room) => {
            const stage = stop("Séjour", 1);
            stage.items = [{ rate: c, plan, count: 1 }];
            const line = calculate({
              ...blank,
              fees: 0,
              fx: 1,
              usdFx: 1,
              rates: { [c.currency]: { cost: 1 } },
              adults,
              [room]: 1,
              start,
              stops: [stage],
            }).lines[0];
            return line.raw / adults;
          };
          if (c.unit === "Chambre" && c.capacity < 2) continue;
          const cost = quote(2, "double");
          if (!cost && !f.zero) continue;
          row.cost = round(cost);
          row.single = round(quote(1, "single"));
          if (c.unit !== "Chambre" || c.capacity >= 3)
            row.triple = round(quote(3, "triple"));
          if (
            (c.currency === "MGA" && !rate?.fx) ||
            (c.currency === "USD" && !rate?.usdFx)
          )
            row.alert = "Cours absent";
          else {
            row.eur = round(
              cost /
                divisor(
                  c.currency,
                  rate?.fx,
                  rate?.usdFx,
                  ratesAt(db.catalog, start),
                ),
            );
            if (
              (f.min !== "" && row.eur < Number(f.min)) ||
              (f.max !== "" && row.eur > Number(f.max))
            )
              continue;
          }
        } catch (e) {
          if (e.message.startsWith("Période fermée")) continue;
          row.alert = e.message;
        }
        rows.push(row);
      }
  }
  return rows;
}

export function seriesRows(clients, links, f = {}) {
  const rows = [];
  for (const c of clients) {
    if (f.client && c.id !== f.client) continue;
    const attached = links.filter((l) => l.client === c.id);
    const labels = new Set([
      ...(c.seriesNames || []).map((x) => x.label),
      ...attached.map((l) => l.series),
    ]);
    for (const series of labels) {
      if (f.series && series !== f.series) continue;
      const matches = attached.filter((x) => x.series === series);
      if (!matches.length) rows.push({ customer: c.name, series });
      for (const link of matches)
        rows.push({
          ...link,
          customer: c.name,
          end: date(link.start, link.days),
          ops: link.cancelled ? "Annulé" : link.dossier ? "Oui" : "Non",
        });
    }
  }
  return rows;
}
