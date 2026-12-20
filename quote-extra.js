import { check, number } from "./calc.js";
export function leaderFields({ select }) {
  return {
    leaderMode: select("Hébergement de l’accompagnateur", [
      "Effectif saisi",
      "Avec et sans accompagnateur",
    ]),
  };
}
export function quoteExtraFields({ collection, int, select }) {
  const party = {
    adults: int("Adultes", 1),
    childMode: select("Enfants", [
      "Comme le devis",
      "Aucun",
      "Autre répartition",
    ]),
    fullChildren: int("Enfants au plein tarif"),
    sharedAges: "Âges avec adulte · ex. 3, 8",
    ownAges: "Âges en chambre propre · ex. 12",
    single: int("Singles · 0 partout = auto"),
    double: int("Doubles"),
    triple: int("Triples"),
    quad: int("Quadruples"),
  };
  return {
    departures: collection("Autres départs · même itinéraire", {
      start: ["Départ", "date"],
      expectedEnd: ["Retour prévu", "optional"],
      ...party,
    }),
    patterns: collection("Variantes de voyageurs", party),
  };
}
export function partyFor(q, p) {
  const ages = (input, sharing) =>
    !input?.trim()
      ? []
      : input.split(",").map((token) => {
          check(
            /^\d{1,2}$/.test(token.trim()) && +token <= 17,
            "Saisissez les âges de 0 à 17 ans, séparés par des virgules.",
          );
          return { age: +token, sharing };
        });
  const child =
    p.childMode === "Aucun"
      ? { children: 0, minors: [] }
      : p.childMode === "Autre répartition"
        ? {
            children: number(p.fullChildren ?? 0, 0, 999, true),
            minors: [
              ...ages(p.sharedAges, "Avec adulte"),
              ...ages(p.ownAges, "Chambre propre"),
            ],
          }
        : { children: q.children, minors: q.minors };
  return {
    adults: number(p.adults, 1, 999, true),
    ...child,
    single: p.single,
    double: p.double,
    triple: p.triple,
    quad: p.quad,
  };
}
export function roomSummary(row) {
  return ["single", "double", "triple", "quad"]
    .filter((k) => row[k])
    .map((k) => Number(row[k]) + " × " + k)
    .join(" · ");
}
export function comparisonTable(q, r) {
  const format = new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency: "EUR",
  });
  const money = (n) => format.format(Number(n));
  const guides =
    q.guide === "Les deux"
      ? ["base", "guided"]
      : [q.guide === "Avec guide" ? "guided" : "base"];
  function table(rows, title) {
    if (!rows?.length) return "";
    return (
      "<h3>" +
      title +
      '</h3><div class="scroll"><table><thead><tr><th>Départ</th><th>Voyageurs</th><th>Chambres</th><th>Option</th><th>Coût net</th><th>Vente</th><th>Par pers.</th></tr></thead><tbody>' +
      rows
        .flatMap((x) =>
          x.withoutLeader
            ? [
                { ...x, option: " · avec accompagnateur" },
                { ...x, ...x.withoutLeader, option: " · sans accompagnateur" },
              ]
            : [{ ...x, option: "" }],
        )
        .map((x) =>
          guides
            .map(
              (g) =>
                "<tr><td>" +
                new Date(x.start || q.start).toLocaleDateString("fr-FR", {
                  timeZone: "UTC",
                }) +
                "</td><td>" +
                Number(x.people) +
                "</td><td>" +
                (roomSummary(x) || "Auto") +
                "</td><td>" +
                (g === "guided" ? "Avec guide" : "Sans guide") +
                x.option +
                "</td><td>" +
                money(x[g].net) +
                "</td><td>" +
                money(x[g].sale) +
                "</td><td>" +
                money(x[g].pp) +
                "</td></tr>",
            )
            .join(""),
        )
        .join("") +
      "</tbody></table></div>"
    );
  }
  return (
    (r.withoutLeader
      ? table(
          [
            {
              ...r,
              single: q.single,
              double: q.double,
              triple: q.triple,
              quad: q.quad,
            },
          ],
          "Hébergement de l’accompagnateur",
        )
      : "") +
    table(r.patterns, "Variantes de voyageurs") +
    table(r.departures, "Autres départs")
  );
}
