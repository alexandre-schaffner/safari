import { blank, stop } from "../demo.js";
import { rate, reference } from "../reference.js";
import { priceQuote } from "../scenarios.js";

function trip(rates, fields = {}, nights = 1, km = 0) {
  return {
    ...blank,
    fees: 0,
    markup: 0,
    stops: [
      {
        ...stop("A", nights, km),
        items: rates.map((rate) => ({ rate, count: 1 })),
      },
    ],
    ...fields,
  };
}
const hotel = (price, fields) =>
  rate("Hébergement", "Personne / nuit", price, fields);
function fleet(vehicles, empty) {
  const q = reference(),
    l = q.stops[0].items[5];
  q.fees = 0;
  for (const s of q.stops) s.items = [];
  q.stops[0].items = [l];
  l.vehicles = vehicles;
  if (empty) {
    const leg = (km, extra) => ({ origin: "A", destination: "B", km, extra });
    Object.assign(l, {
      beforeMode: "Contrat",
      beforeDays: 1,
      beforeLegs: [leg(40, 10)],
      returnLegs: [leg(300, 100)],
      returnDays: 3,
    });
  } else l.returnMode = "Aucun";
  return q;
}
const seasonal = trip(
  [hotel(100, { sale: 117.5 }), rate("Autre", "Forfait", 50, { sale: 200 })],
  {
    adults: 1,
    single: 0,
    priceMode: "Vente",
    seasonMode: "Prorata",
    seasonCalendar: [
      { from: blank.start, to: blank.start, markup: 10 },
      { from: "2027-05-13", to: "2027-05-15", markup: 20 },
    ],
  },
  4,
);
Object.assign(seasonal.stops[0].items[1], {
  customMarkup: "Oui",
  lineMarkup: 0,
});
const future = (year) =>
  trip([hotel(25), rate("Transport", "Forfait", 100)], {
    double: 2,
    start: year + "-05-12",
    protections: { next: 10, second: 20, transport: 8 },
  });
const cases = [
  [
    "duo",
    trip(
      [rate("Hébergement", "Chambre", 80), rate("Transport", "Kilomètre", 0.5)],
      { adults: 2, double: 1 },
      2,
      80,
    ),
    [160, 40],
    200,
    100,
  ],
  ["circuit", reference(), [160, 32, 24, 20, 10, 465, 8, 160, 160], 1060, 265],
  [
    "famille",
    trip(
      [
        hotel(40, {
          childRules: [
            {
              minAge: 3,
              maxAge: 12,
              sharing: "Avec adulte",
              method: "Réduction %",
              value: 50,
            },
          ],
        }),
      ],
      {
        adults: 2,
        double: 1,
        minors: [3, 12].map((age) => ({ age, sharing: "Avec adulte" })),
      },
    ),
    [120],
    120,
    30,
  ],
  [
    "groupe",
    trip([hotel(40, { leader: 30, localGuide: 20 })], {
      adults: 12,
      leaders: 1,
      localGuides: 1,
      guide: "Avec guide",
      double: 6,
    }),
    [530],
    530,
    44.17,
  ],
  ["flotte", fleet(2, false), [530], 530, 132.5],
  ["intersaison", seasonal, [400, 50], 520, 520],
  [
    "devises",
    trip(
      [
        rate("Vol", "Personne", 125, { currency: "USD" }),
        rate("Hébergement", "Chambre", 500000, { currency: "MGA" }),
      ],
      { fx: 5000, usdFx: 1.25, fees: 5, double: 2 },
    ),
    [400, 200],
    605,
    151.25,
  ],
  ["vide", fleet(1, true), [595], 595, 148.75],
  ["N+1", future(2028), [110, 108], 218, 54.5],
  ["N+2", future(2029), [120, 108], 228, 57],
  ["N+2/variante", future(2030), [120, 108], 228, 57],
];
export function report() {
  return cases.map(([id, input, lines, sale, pp]) => {
    const r = priceQuote(input);
    const totals = input.guide === "Avec guide" ? r.guided : r.base;
    const financial = {
      lines: r.lines.map(
        ({ raw, fx, qty, total, markup, loadedKm, emptyKm }) => ({
          raw,
          fx,
          qty,
          total,
          markup,
          loadedKm,
          emptyKm,
        }),
      ),
      sections: r.sections,
      totals,
    };
    return {
      id,
      input,
      financial,
      expected: { lines, sale, pp },
      actual: {
        lines: r.lines.map((l) => l.total),
        sale: totals.sale,
        pp: totals.pp,
      },
      detail: { lines: r.lines, warnings: r.warnings },
    };
  });
}
export function difference(expected, actual, path = "") {
  if (expected === actual) return;
  if (
    expected &&
    actual &&
    typeof expected === "object" &&
    typeof actual === "object"
  ) {
    for (const k of new Set([
      ...Object.keys(expected),
      ...Object.keys(actual),
    ])) {
      const mismatch = difference(expected[k], actual[k], path + "/" + k);
      if (mismatch) return mismatch;
    }
    return;
  }
  return path;
}
if (import.meta.main) {
  const file = process.argv[2];
  const rows = report();
  if (!file) console.log(JSON.stringify(rows, null, 2));
  else {
    const independent = await Bun.file(file).json();
    for (const { id, financial } of rows) {
      const delta = difference(
        independent[id],
        JSON.parse(JSON.stringify(financial)),
        id,
      );
      if (delta) process.exitCode = 1;
      console.log(id, delta ? "Premier écart · " + delta : "OK");
    }
  }
}
