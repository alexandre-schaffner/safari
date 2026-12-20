import Decimal from "decimal.js";
import { displayRate } from "./currencies.js";
import { date } from "./calc.js";
import { partyFor } from "./quote-extra.js";
const show = (x) =>
  String(x == null || x === "" ? "—" : x)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
export function scenarios(q) {
  return [
    "Principal",
    ...(q.patterns || []).map((_, i) => "Variante " + (i + 1)),
    ...(q.departures || []).map((p) => "Départ " + p.start),
  ];
}
// Only named header values may enter the print document.
export function costSheet(
  q,
  v,
  done,
  index = 0,
  today = new Date().toLocaleDateString("sv-SE"),
) {
  const alt = [...(q.patterns || []), ...(q.departures || [])][index - 1];
  const p = alt ? partyFor(q, alt) : q;
  const start = alt?.start || q.start;
  const end =
    (!alt?.start && (q.until || q.expectedEnd)) ||
    date(
      start,
      q.stops.reduce((a, s) => a + s.nights, 0),
    );
  const currency = q.outputCurrency || "EUR";
  const reference = q.referenceCurrency || "EUR";
  const refRate = displayRate({ ...q, outputCurrency: reference });
  const targetRate =
    refRate && displayRate(q)
      ? new Decimal(displayRate(q))
          .div(refRate)
          .toSignificantDigits(12)
          .toString()
      : "Cours manquant";
  const range = (a, b) => (a && b ? a + " – " + b : null);
  const grid = (fields) =>
    "<dl>" +
    Object.entries(fields)
      .map(([k, x]) => "<div><dt>" + k + "</dt><dd>" + show(x) + "</dd></div>")
      .join("") +
    "</dl>";
  const client = q.customer || {};
  const series = client.seriesNames?.find(
    (s) => s.label.toLowerCase() === q.series?.trim().toLowerCase(),
  );
  const rows = ["high", "mid", "low", "peak", "shoulder"]
    .map((k, i) => {
      const terms = client.seasonalTerms?.find((s) => s.season === k);
      const active = q.season === k;
      return (
        "<tr>" +
        [
          ["High", "Medium", "Low", "Peak", "Shoulder"][i],
          (active ? q.markup : null) ?? series?.[k] ?? client[k],
          (active ? q.commission : null) ??
            terms?.commission ??
            client.commission,
          (active ? q.discount : null) ?? terms?.discount ?? client.discount,
        ]
          .map((x) => "<td>" + show(x) + "</td>")
          .join("") +
        "</tr>"
      );
    })
    .join("");
  const count = (kind, sharing) =>
    (p.minors || []).filter(
      (m) => (m.category || "Enfant") === kind && m.sharing === sharing,
    ).length;
  const ages = Object.fromEntries(
    ["Bébé", "Enfant", "Jeune"].flatMap((kind) =>
      ["Avec adulte", "Chambre propre"].map((s) => [
        kind + " · " + s,
        count(kind, s),
      ]),
    ),
  );
  return (
    '<article class="cost-sheet"><h2>Cost Sheet</h2>' +
    grid({
      Édition: today,
      Cotation: q.reference,
      Version: v,
      Nom: q.title,
      Client: client.name,
      From: start,
      To: end,
      Arrivée: q.arrival,
      Départ: q.departure,
      "1st day": q.firstDay,
      "Head of File": q.hof,
      "Done on": done,
      "Guide option": q.guide,
      "T/L option": q.leaderMode,
      "Grant FOC": q.focTarget,
      "FOC every": q.focEvery,
      Référence: reference,
      Cible: currency,
      "Date du taux": q.fxDate,
      "Taux cible": targetRate,
      "Coût MGA/EUR": q.fx,
      "Coût USD/EUR": q.usdFx,
      "Protection N+1 (%)": q.protections?.next,
      "Protection N+2 (%)": q.protections?.second,
      "Protection transport (%)": q.protections?.transport,
      ...(q.protection ? { "Protection historique (%)": q.protection } : {}),
      "Taxe (%)": q.tax,
      "Règle de taxe": q.taxBasis,
    }) +
    "<table><thead><tr><th>Saison</th><th>Markup %</th><th>Commission %</th><th>Discount %</th></tr></thead><tbody>" +
    rows +
    "</tbody></table>" +
    grid({
      "Pax Pattern": index + 1 + " · " + scenarios(q)[index],
      Adultes: p.adults,
      "Enfants plein tarif": p.children,
      ...ages,
      Single: p.single,
      Double: p.double,
      Triple: p.triple,
      Quad: p.quad,
      Accompagnateurs: q.leaders,
      "Single T/L": q.leaderSingle,
      "Guides locaux": q.localGuides,
      "Single guide": q.guideSingle,
      "Expiration commerciale": q.validUntil,
      Validity: range(q.seasonFrom, q.seasonTo),
      "Display Dates":
        range(q.displayFrom, q.displayTo) ??
        (q.displayDates && q.displayDates !== "none"
          ? "Ancien choix · " + q.displayDates
          : null),
    }) +
    "</article>"
  );
}
