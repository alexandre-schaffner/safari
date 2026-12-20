import { test, expect } from "bun:test";
import { renew } from "./renew.js";
import { connect, init, run } from "./db.js";
const sample = {
  name: "Hôtel",
  price: 100,
  currency: "EUR",
  from: "2028-02-29",
  to: "2028-12-31",
  plans: [{ plan: "BB", rate: 120, singleRate: 40 }],
  periods: [{ from: "2028-05-01", to: "2028-05-20", price: 150 }],
  childRules: [{ method: "Réduction %", value: 20 }],
  special: [{ when: "2028-12-31", value: 70 }],
};
test("Révision explicite des prix et copie datée sans altérer la source", () => {
  const changed = renew(sample, {
    mode: "currency",
    source: "EUR",
    target: "USD",
    rate: 1.2,
  });
  expect(changed.plans[0]).toMatchObject({ rate: 144, singleRate: 48 });
  expect(changed.periods[0].price).toBe(180);
  expect(changed.childRules[0].value).toBe(20);
  expect(changed.special[0].value).toBe(84);
  const extended = renew(sample, { mode: "extend", years: 1 });
  expect(extended.from).toBe("2029-02-28");
  expect(extended.special[0].when).toBe("2029-12-31");
  const x = renew(sample, { mode: "sale", percent: 25 });
  expect(x.plans[0].sale).toBe(150);
  expect(renew(x, { mode: "net", percent: 25 }).periods[0].price).toBe(150);
  expect(() => renew(sample, { mode: "net", percent: 25 })).toThrow();
  expect(sample.plans[0].rate).toBe(120);
});
test("Révision par lot isolée, sans écrasement concurrent ni modification des devis", async () => {
  const db = await connect();
  try {
    await init(db, "a", true);
    await init(db, "b", true);
    const call = (agency, p) => db.tx((t) => run(t, agency, p));
    const { contracts, versions } = await call("a");
    const selection = contracts.slice(0, 2);
    const request = {
      op: "revise",
      data: { selection, options: { mode: "increase", percent: 10 } },
    };
    await expect(call("b", request)).rejects.toThrow();
    expect(await call("a", request)).toBe(2);
    await expect(call("a", request)).rejects.toThrow();
    const after = await call("a");
    expect(after.versions).toEqual(versions);
    expect(after.contracts[0].price).toBe(
      Math.round(contracts[0].price * 110) / 100,
    );
    const [a, b] = after.contracts;
    await call("a", {
      op: "put",
      table: "contracts",
      id: a.id,
      data: { ...a, link: b.id },
    });
    const fresh = await call("a");
    await call("a", {
      op: "revise",
      data: {
        selection: fresh.contracts.slice(0, 2),
        options: { mode: "extend", years: 1 },
      },
    });
    const copies = (await call("a")).contracts.filter(
      (x) => x.from === "2028-01-01",
    );
    expect(copies.length).toBe(2);
    expect(copies[0].link).toBe(copies[1].id);
  } finally {
    await db.close();
  }
});
