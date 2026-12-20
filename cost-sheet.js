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
  const targetRate =
    currency === "EUR"
      ? 1
      : currency === "USD"
        ? q.usdPresentation
        : currency === "MGA"
          ? q.presentation
          : q.rates?.[currency]?.presentation;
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
      "1st day": start,
      "Head of File": q.hof,
      "Done on": done,
      "Guide option": q.guide,
      "T/L option": q.leaderMode,
      "Grant FOC": q.focTarget,
      "FOC every": q.focEvery,
      Référence: "EUR",
      Cible: currency,
      "Date du taux": q.fxDate,
      "Taux cible": targetRate,
      "Coût MGA/EUR": q.fx,
      "Coût USD/EUR": q.usdFx,
      "Protection (%)": q.protection,
      "Taxe (%)": q.tax,
      "Règle de taxe": q.taxBasis,
    }) +
    "<table><thead><tr><th>Saison</th><th>Markup %</th><th>Commission %</th><th>Discount %</th></tr></thead><tbody>" +
    rows +
    "</tbody></table>" +
    grid({
      "Pax Pattern": scenarios(q)[index],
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
      Validity: q.validUntil,
      "Display Dates": q.displayDates === "none" ? null : q.displayDates,
    }) +
    "</article>"
  );
}
