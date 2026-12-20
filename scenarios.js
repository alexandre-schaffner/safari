import { displayRate } from "./currencies.js";
import { selectedStops } from "./trip-options.js";
import { partyFor } from "./quote-extra.js";
import { date, calculate, number, check } from "./calc.js";

import { applyFinance, prorata } from "./finance.js";
export { attachService } from "./services.js";
function offer(q) {
  q = { ...q, stops: selectedStops(q) };
  const result = applyFinance(q, calculate(q));
  if (q.leaderMode === "Avec et sans accompagnateur") {
    check(q.leaders > 0, "Précisez le nombre d’accompagnateurs à loger.");
    const variant = { ...q, leaders: 0 };
    const other = applyFinance(variant, calculate(variant));
    result.provisional ||= other.provisional;
    result.withoutLeader = { base: other.base, guided: other.guided };
    for (const message of other.warnings)
      if (!result.warnings.includes(message))
        result.warnings.push("Sans accompagnateur · " + message);
  }
  return result;
}
// Additional occupancy patterns are alternatives, never extra people in the main group.
export function priceQuote(q) {
  check(
    !q.priceMode || ["Net", "Vente"].includes(q.priceMode),
    "Base de prix inconnue.",
  );
  const allocation = q.seasonMode === "Prorata" ? prorata(q) : null;
  if (allocation) q = { ...q, markup: allocation.markup };
  const r = offer(q);
  if (
    q.referenceCurrency &&
    !displayRate({ ...q, outputCurrency: q.referenceCurrency })
  )
    r.warnings.push("Cours de référence manquant · " + q.referenceCurrency);
  if (allocation) {
    r.seasonBreakdown = allocation.intervals;
    r.effectiveMarkup = allocation.markup;
  }
  if (q.expectedEnd) {
    check(
      !q.until && q.expectedEnd >= q.start,
      "Vérifiez les dates fixes du voyage.",
    );
    if (q.expectedEnd !== date(q.start, r.days))
      r.warnings.push(
        "La fin de l’itinéraire ne correspond pas au retour prévu.",
      );
  }
  check(
    (q.patterns || []).length <= 30,
    "Limite de 30 répartitions par dossier.",
  );
  function alternate(p, start, departure) {
    const party = partyFor(q, p);
    const candidate = {
      ...q,
      ...party,
      start,
      until: departure ? "" : q.until,
    };
    if (departure && q.seasonMode === "Prorata")
      candidate.markup = prorata(candidate).markup;
    const other = offer(candidate);
    r.provisional ||= other.provisional;
    r.feePending ||= other.feePending;
    r.feeSignatures.push(...other.feeSignatures);
    for (const warning of other.warnings)
      r.warnings.push(start + " · " + other.people + " voyageurs · " + warning);
    const { adults, single, double, triple, quad } = party;
    return {
      start,
      end: date(start, other.days),
      people: other.people,
      adults,
      single,
      double,
      triple,
      quad,
      base: other.base,
      guided: other.guided,
      pricing: other.lines.map((x) => ({
        lineId: x.lineId,
        source: x.saleSource,
        sale: x.sale,
      })),
      ...(other.withoutLeader ? { withoutLeader: other.withoutLeader } : {}),
    };
  }
  r.patterns = (q.patterns || []).map((p) => alternate(p, q.start, false));
  const departures = q.departures || [];
  check(departures.length <= 60, "Limite de 60 autres départs.");
  const dates = new Set([q.start]);
  r.departures = departures
    .map((p) => {
      check(
        /^\d{4}-\d{2}-\d{2}$/.test(p.start) &&
          Number.isFinite(Date.parse(p.start)) &&
          date(p.start, 0) === p.start,
        "Date de départ invalide.",
      );
      check(
        !dates.has(p.start),
        "Départ déjà saisi. Utilisez les variantes pour comparer les effectifs.",
      );
      check(
        !q.until || (p.start >= q.start && p.start <= q.until),
        "Départ hors de la plage de dates.",
      );
      dates.add(p.start);
      return alternate(p, p.start, true);
    })
    .sort((a, b) => a.start.localeCompare(b.start));
  return r;
}
