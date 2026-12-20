import { test, expect } from "bun:test";
import {
  directoryRows,
  csv,
  validPhoto,
  localNames,
  placeIssues,
} from "./catalog-extra.js";
import { connect, init, run } from "./db.js";
test("Carnet, états fournisseurs et CSV préservent les accents et isolent les formules", () => {
  const rows = [
      {
        id: "A",
        name: "Séjour",
        contacts: [{ firstName: "Jean", person: "Dupont", phone: "+123" }],
      },
      { id: "B", name: "Bus" },
    ],
    contracts = [{ supplier: "A", name: "Double" }];
  expect(directoryRows(rows, "contacts", contracts)[0].slice(0, 2)).toEqual([
    "Séjour",
    "Jean Dupont",
  ]);
  expect(directoryRows(rows, "without", contracts).map((r) => r[0])).toEqual([
    "Bus",
  ]);
  expect(directoryRows(rows, "services", contracts)[0].slice(0, 2)).toEqual([
    "Séjour",
    "Double",
  ]);
  expect(csv([["=3+3", "Séjour;A", 'a"b']])).toBe(
    '\ufeff"\'=3+3";"Séjour;A";"a""b"',
  );
});
test("Diagnostic localités et suggestions par tronçon et prestataire", () => {
  const a = { category: "places", id: "a", name: "Port", ref: "PT" };
  const db = {
    catalog: [
      a,
      { category: "places", id: "b", name: "Ville", ref: "pt" },
      { category: "distances", origin: "Rive", destination: "Port" },
    ],
    suppliers: [{ name: "Navette", place: "Port" }],
  };
  expect(localNames(db)).toEqual(["Port", "Rive", "Ville"]);
  expect(placeIssues(db, a)).toEqual({
    issues: ["Code en double"],
    suppliers: db.suppliers,
  });
  expect(placeIssues(db, db.catalog[1]).issues).toContain("Aucun tronçon");
});
test("Seules les photos JPEG locales sous la limite sont acceptées", () => {
  expect(validPhoto("https://example.com/image.jpg")).toBe(false);
  expect(validPhoto("data:image/jpeg;base64,/9j/2Q==")).toBe(true);
  expect(validPhoto("data:image/jpeg;base64,/9j/" + "a".repeat(60000))).toBe(
    false,
  );
});
test("Pays, régions, équipes et modèles de trajet isolés en base par agence", async () => {
  const db = await connect();
  try {
    for (const id of ["A", "B"]) await init(db, id, false);
    const call = (agency, p) => db.tx((t) => run(t, agency, p));
    for (const category of [
      "countries",
      "regions",
      "legs",
      "teams",
      "chains",
      "borders",
      "clientGroups",
      "content",
    ])
      await call("A", {
        op: "put",
        table: "catalog",
        data: { category, name: category, description: "Texte public" },
      });
    expect((await call("A")).catalog).toHaveLength(8);
    expect((await call("B")).catalog).toHaveLength(0);
  } finally {
    await db.close();
  }
});
