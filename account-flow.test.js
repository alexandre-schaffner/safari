import { test, expect } from "bun:test";
import {
  accountContext,
  supplierContext,
  directoryRows,
} from "./catalog-extra.js";
import { connect, init, run } from "./db.js";

test("Un particulier sans acompte ne voit que ses coordonnées directes", () => {
  const personal = { type: "Particulier B2C", entity: "Particulier" };
  expect(accountContext(personal)).toEqual({
    contact: false,
    role: false,
    group: false,
    trigger: false,
    agency: false,
  });
  expect(accountContext({ ...personal, deposit: 20 }).trigger).toBe(true);
  expect(accountContext({ ...personal, entity: "Société" })).toMatchObject({
    contact: true,
    role: true,
    agency: false,
  });
  expect(accountContext({ ...personal, type: "Agence B2B" })).toMatchObject({
    contact: true,
    agency: true,
  });
});
test("Un changement de profil préserve les options déjà renseignées", () => {
  const customer = {
    type: "Particulier B2C",
    entity: "Particulier",
    role: "Direction",
    group: "Groupe",
    seriesNames: [{ label: "Hiver" }],
    trigger: "Pro forma",
  };
  expect(accountContext(customer)).toEqual({
    contact: true,
    role: true,
    group: true,
    agency: true,
    trigger: true,
  });
});
test("Le classement reste disponible si une autre activité fournit des chambres", () => {
  expect(supplierContext("Transport").lodging).toBe(false);
  expect(supplierContext("Transport", ["Hébergement"])).toMatchObject({
    lodging: true,
    place: "Base de départ",
  });
  expect(supplierContext("Vol").place).toBe("Aéroport de base");
});
test("Changer l’activité principale conserve les deux bureaux et les contrats déjà liés", async () => {
  const db = await connect();
  try {
    await init(db, "demo", true);
    const call = (op) => db.tx((tx) => run(tx, "demo", op));
    const before = await call();
    const hotel = before.suppliers.find((x) => x.kind === "Hébergement");
    const data = {
      ...hotel,
      kind: "Transport",
      booking: "Bureau A",
      bookingAddress: "Adresse A",
      account: "Bureau B",
      accountAddress: "Adresse B",
    };
    await call({ op: "put", table: "suppliers", id: hotel.id, data });
    const after = await call();
    const supplier = after.suppliers.find((x) => x.id === hotel.id);
    expect(
      directoryRows([supplier], "addresses", after.contracts)[0].slice(-4),
    ).toEqual(["Bureau A", "Adresse A", "Bureau B", "Adresse B"]);
    const activities = after.contracts
      .filter((c) => c.supplier === supplier.id)
      .map((c) => c.kind);
    expect(supplierContext(supplier.kind, activities).lodging).toBe(true);
    expect(after.versions).toEqual(before.versions);
  } finally {
    await db.close();
  }
}, 30000);
