import { test, expect } from "bun:test";
import { priceQuote } from "./scenarios.js";
import { blank, stop } from "./demo.js";
import {
  layout,
  presentation,
  rtf,
  savedLayouts,
  applyClientLayout,
} from "./output.js";
import { comparisonTable } from "./quote-extra.js";
const rate = {
  name: "Hôtel",
  currency: "EUR",
  price: 100,
  kind: "Hébergement",
  unit: "Personne / nuit",
  from: "2027-01-01",
  to: "2027-12-31",
  periods: [{ from: "2027-07-01", to: "2027-07-31", price: 150 }],
  childRules: [
    { minAge: 0, maxAge: 4, sharing: "Avec adulte", method: "Gratuit" },
  ],
};
const q = {
  ...blank,
  adults: 2,
  fees: 0,
  markup: 0,
  stops: [{ ...stop("Tana", 2), items: [{ rate, count: 1 }] }],
};
test("départs datés et enfants indépendants à itinéraire commun", () => {
  const data = {
    ...q,
    patterns: [
      {
        adults: 2,
        childMode: "Autre répartition",
        sharedAges: "2, 4",
        double: 1,
      },
    ],
    departures: [{ start: "2027-07-10", adults: 4, double: 2 }],
  };
  const r = priceQuote(data);
  expect(r.base.sale).toBe(400);
  expect(r.patterns[0]).toMatchObject({
    people: 4,
    base: { sale: 400, pp: 100 },
  });
  expect(r.departures[0]).toMatchObject({
    end: "2027-07-12",
    base: { sale: 1200, pp: 300 },
  });
  expect(comparisonTable(data, r)).toContain("300,00");
  expect(presentation(data, r)).toContain("2 enfants");
  expect(rtf(data, r)).toContain("300,00");
  expect(() => priceQuote({ ...data, until: "2027-06-01" })).toThrow("plage");
  expect(() =>
    priceQuote({
      ...data,
      departures: data.departures.concat(data.departures),
    }),
  ).toThrow("déjà");
  expect(() =>
    priceQuote({
      ...data,
      patterns: [{ adults: 1, childMode: "Autre répartition", ownAges: "18" }],
    }),
  ).toThrow("âges");
});
test("modèle nommé, reprise des options publiques sans données de l’autre devis", () => {
  const versions = [
    {
      created: "2027-01-01",
      data: { ...q, outputTemplate: "A", outputDays: "Jour du voyage" },
    },
    {
      created: "2027-01-03",
      data: {
        ...q,
        outputTemplate: "A",
        title: "secret",
        outputDays: "Jour et date",
        language: "Anglais",
      },
    },
  ];
  const next = {
    customer: { presentationTemplate: "A", preferredCurrency: "MGA" },
  };
  applyClientLayout(next, versions);
  expect(next).toMatchObject({
    outputCurrency: "MGA",
    outputDays: "Jour et date",
    language: "Anglais",
  });
  expect(JSON.stringify([...savedLayouts(versions)])).not.toContain("secret");
});
test("images locales, clauses, séquence et ventilation de la taxe sur choix explicite", () => {
  const data = {
    ...q,
    reference: "ABC",
    outputSequence: "Afficher",
    outputTax: "Hors taxe, taxe et total",
    markup: 20,
    tax: 10,
    outputLayout: layout(q).map((x) => ({ ...x, visible: true })),
    stops: [
      {
        ...stop("Est", 2),
        items: [
          {
            count: 1,
            rate: {
              ...rate,
              photo: "data:image/jpeg;base64,/9j/2Q==",
              photoCaption: "Lodge",
              publicRule: "Permis",
              note: "SECRET",
            },
          },
          {
            count: 1,
            rate: {
              ...rate,
              photo: "https://private",
              photoCaption: "SECRET",
              hide: "Oui",
            },
          },
        ],
      },
    ],
  };
  const r = priceQuote(data);
  const doc = presentation(data, r, 7);
  expect(doc).toContain("V7");
  expect(doc).toContain("Permis");
  expect(doc).toContain("Taxe 8,00");
  expect(doc).toContain("<img");
  expect(doc).not.toContain("SECRET");
  expect(rtf(data, r, 7)).toContain("\\jpegblip ffd8ffd9");
  expect(presentation({ ...data, outputLayout: layout(q) }, r)).not.toContain(
    "<img",
  );
});
import { costRtf } from "./output.js";
test("la fiche de coût interne reste distincte du document client", () => {
  const data = {
    ...q,
    commission: 4,
    discount: 2,
    tax: 5,
    markup: 10,
    fees: 7,
    guide: "Les deux",
  };
  const r = priceQuote(data);
  const internal = costRtf(data, r, 2);
  for (const text of [
    "Commission",
    "Remise",
    "Frais",
    "Taxe",
    "Sans guide",
    "Avec guide",
    "Majoration",
    "Prix de vente",
    "V2",
  ])
    expect(internal).toContain(text);
  expect(rtf(data, r, 2)).not.toMatch(/Commission|Majoration|Frais/);
});
test("variantes guide et hébergement de l’accompagnateur, départs et chambres", () => {
  const data = {
    ...q,
    guide: "Les deux",
    leaders: 1,
    localGuides: 1,
    leaderMode: "Avec et sans accompagnateur",
    departures: [{ start: "2027-07-12", adults: 2 }],
    patterns: [{ adults: 3 }],
  };
  const r = priceQuote(data);
  expect([
    r.base.net,
    r.guided.net,
    r.withoutLeader.base.net,
    r.withoutLeader.guided.net,
  ]).toEqual([600, 800, 400, 600]);
  expect(r.patterns[0].withoutLeader.guided.net).toBe(800);
  expect(r.departures[0].withoutLeader.guided.net).toBe(900);
  expect(presentation(data, r)).toContain("Avec guide · sans accompagnateur");
  expect(comparisonTable(data, r)).toContain(
    "Sans guide · avec accompagnateur",
  );
  expect(() => priceQuote({ ...data, leaders: 0 })).toThrow("accompagnateurs");
});
import { connect, init, run } from "./db.js";
test("modèle, départs et options figés par version et isolés par agence", async () => {
  const db = await connect();
  try {
    for (const a of ["A", "B"]) await init(db, a, true);
    const request = (a, p) => db.tx((t) => run(t, a, p));
    const [first] = (await request("A")).versions;
    const data = {
      ...first.data,
      outputTemplate: "Janvier",
      departures: [{ start: "2027-07-10", adults: 7 }],
    };
    await request("A", { op: "save", code: first.code, v: first.v, data });
    const [next, old] = await request("A", { op: "history", code: first.code });
    expect(next.data.result.departures[0].people).toBe(7);
    expect(old.data.departures).toBeUndefined();
    expect(savedLayouts((await request("A")).layouts).has("Janvier")).toBe(
      true,
    );
    expect(savedLayouts((await request("B")).layouts).has("Janvier")).toBe(
      false,
    );
  } finally {
    await db.close();
  }
}, 30000);
test("la lecture n’envoie que la version actuelle ; l’historique reste par agence", async () => {
  const db = await connect();
  try {
    for (const a of ["A", "B"]) await init(db, a, true);
    const request = (a, p) => db.tx((t) => run(t, a, p));
    const [first] = (await request("A")).versions;
    for (const v of [1, 2])
      await request("A", { op: "save", code: first.code, v, data: first.data });
    const { versions } = await request("A");
    expect(versions.filter((x) => x.code === first.code)).toHaveLength(1);
    expect(versions[0].v).toBe(3);
    const all = await request("A", { op: "history", code: first.code });
    expect(all.map((x) => x.v)).toEqual([3, 2, 1]);
    // B has its own quote under the same code: only its single version shows.
    const other = await request("B", { op: "history", code: first.code });
    expect(other.map((x) => x.v)).toEqual([1]);
    await expect(
      request("A", { op: "history", code: "1 or 1=1" }),
    ).rejects.toThrow();
  } finally {
    await db.close();
  }
}, 30000);
