import { test, expect } from "bun:test";
import { presentation } from "./output.js";

const q = {
  title: "Mr & Mme <Test>",
  reference: "CEL0224",
  start: "2027-05-05",
  customer: { name: "Client essai" },
  seller: "Laurence",
  language: "Anglais",
  outputModel: "Devis détaillé",
  guide: "Les deux",
  adults: 2,
  children: 0,
  minors: [{ age: 1, sharing: "Avec adulte", category: "Bébé" }],
  localGuides: 1,
  arrival: "Antananarivo",
  departure: "Nosy Be",
  stops: [
    {
      name: "Antananarivo",
      nights: 1,
      km: 0,
      items: [
        {
          rate: {
            kind: "Hébergement",
            supplier: "s1",
            name: "Relais des Plateaux",
            detail: "Suite Lodge",
            board: "BB",
            note: "SECRET",
          },
        },
        { rate: { name: "SECRET", hide: "Oui" } },
      ],
    },
    {
      name: "Andasibe",
      nights: 3,
      km: 150,
      drive: "3 h",
      road: "Goudronnée",
      description: "Leaving the capital.",
      items: [
        {
          plan: "DBB",
          rate: { kind: "Hébergement", supplier: "s2", name: "Mantadia Lodge" },
        },
        { rate: { kind: "Autre", supplier: "s2", name: "Tourist levy" } },
        { rate: { kind: "Guide", name: "Local guide" } },
      ],
    },
    { name: "Nosy Be", nights: 0, items: [] },
  ],
};
const r = {
  people: 2,
  days: 4,
  base: { pp: 2593.09, sale: 5186.18, net: 4000.11 },
  guided: { pp: 2675.88, sale: 5351.76 },
  patterns: [],
};
const context = {
  agency: {
    name: "Agence Test",
    address: "Lot II",
    email: "contact@agence.test",
  },
  supplier: (id) => ({ s1: "Relais SA", s2: "Mantadia SARL" })[id],
  today: "2026-12-17",
};

test("devis détaillé : couverture, tableaux, itinéraire et grille de prix", () => {
  // French number format uses narrow no-break spaces between thousands.
  const doc = presentation(q, r, 1, context).replace(/\u202f/g, " ");
  for (const text of [
    "This tour was prepared by Agence Test",
    "Itinerary at a glance",
    "Quotation Services",
    "Quotation Full Itinerary",
    "Price per Pax",
    "CEL0224-1",
    "Head of File : Laurence",
    "05/05/2027 to 09/05/2027",
    "Distance : 150 km / Driving time : 3 h / tarred road",
    "BB · bed and breakfast",
    "DBB · dinner, bed and breakfast",
    "Relais SA",
    "Infant : <b>1</b>",
    "Local guide : <b>1</b>",
    "2 593,09 × 2 =",
    "5 351,76",
    "counter(pages)",
  ])
    expect(doc).toContain(text);
  // Day 2 to 4 at the lodge, last day without a hotel.
  expect(doc.match(/<td>Andasibe<\/td><td>Mantadia Lodge<\/td>/g)).toHaveLength(
    3,
  );
  expect(doc).toContain("<tr><td>5</td><td>Nosy Be</td>");
  // Levies are listed with the services, not as activities.
  expect(doc).toContain("<td>DBB</td><td></td>");
  // Optional guide is ticked in the services list.
  expect(doc).toContain('aria-label="Optional">☒');
  // Private and hidden data never reach the client.
  expect(doc).not.toContain("SECRET");
  expect(doc).not.toContain("4000");
  expect(doc).toContain("Mr &amp; Mme &lt;Test&gt;");
});

test("devis détaillé en français, sans guide et sans agence renseignée", () => {
  const doc = presentation(
    { ...q, language: "Français", guide: "Sans guide" },
    r,
    1,
    {},
  );
  expect(doc).toContain("Le voyage en bref");
  expect(doc).toContain("Sans guide");
  expect(doc).not.toContain("Avec guide local");
  expect(doc).not.toContain("Local guide");
  expect(doc).not.toContain("préparé par");
  expect(doc).toContain("route goudronnée");
});

test("le texte reste la mise en page par défaut", () => {
  const doc = presentation({ ...q, outputModel: undefined }, r, 1, context);
  expect(doc).not.toContain("dq-cover");
});

test("une marge de page n’accepte pas de CSS injecté par le nom de l’agence", () => {
  const doc = presentation(q, r, 1, {
    ...context,
    agency: { name: 'X"}body{display:none}</style><script>' },
  });
  const css = doc.slice(0, doc.indexOf("</style>") + 8);
  expect(css).not.toContain("<script>");
  expect(css).toContain('content:"X\\"}body{display:none} /style  script "');
});
