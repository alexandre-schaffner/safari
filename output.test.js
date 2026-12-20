import { test, expect } from "bun:test";
import { presentation, rtf, layout } from "./output.js";
const q = {
  title: "Escapade à l’Est",
  start: "2027-01-01",
  customer: { name: "Voyages" },
  guide: "Les deux",
  included: "Repas",
  stops: [
    {
      name: "Tana",
      nights: 2,
      items: [
        {
          rate: {
            kind: "Hébergement",
            room: "Double",
            board: "HB",
            name: "Lodge",
            note: "SECRET",
            terms: "Conditions publiques",
            description: "Chambre vue mer",
          },
        },
        { rate: { name: "SECRET", hide: "Oui", description: "SECRET" } },
      ],
    },
  ],
};
const r = {
  people: 2,
  days: 2,
  base: { pp: 125, sale: 250, net: 111.11 },
  guided: { pp: 150, sale: 300 },
  patterns: [],
};
test("présentation et RTF partagent ordre, sauts et exclusion des notes", () => {
  const copy = {
    ...q,
    outputLayout: layout(q)
      .reverse()
      .map((x) => ({ ...x, page: true, visible: x.key !== "included" })),
  };
  for (const doc of [presentation(copy, r), rtf(copy, r)]) {
    expect(doc.indexOf("125")).toBeLessThan(doc.indexOf("Lodge"));
    expect(doc).toContain("Double");
    expect(doc).toContain("HB");
    expect(doc).toContain("Chambre vue mer");
    expect(doc).not.toContain("Repas");
    expect(doc).not.toContain("SECRET");
    expect(doc).not.toContain("111");
  }
  expect(rtf(copy, r)).toContain("\\pagebb");
  expect(presentation(copy, r)).toContain("break-before:page");
});
test("ancien devis sans prix ni itinéraire, variante accompagnée et conversion unique", () => {
  const copy = { ...q, noPrice: "Oui", noRoute: "Oui", showTotal: "Oui" };
  const doc = presentation(copy, { ...r, patterns: [r] });
  expect(doc).not.toMatch(/125|250|300|Lodge/);
  const usd = presentation(
    {
      ...q,
      language: "Anglais",
      outputCurrency: "USD",
      usdPresentation: 2,
      usdFx: 5,
    },
    r,
  );
  expect(usd).toContain("250.00");
  expect(usd).toContain("300.00");
  expect(usd).not.toContain("625");
});
test("échappement HTML et RTF, Unicode, paragraphes, accolades", () => {
  const copy = { ...q, title: "<script>à 🌿 {\\object}\nfin" };
  expect(presentation(copy, r)).not.toContain("<script>");
  const doc = rtf(copy, r);
  expect(doc.startsWith("{\\rtf1")).toBe(true);
  expect(doc).toMatch(/^[\x00-\x7f]+$/);
  expect(doc).toContain("\\u224?");
  expect(doc).toContain("\\{\\\\object\\}");
  expect(doc).toContain("\\line fin");
});
