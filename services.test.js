import { test, expect } from "bun:test";
import { connect, init, run } from "./db.js";
import { attachService, validatePeriods } from "./services.js";
import { blank, stop } from "./demo.js";
test("Périodes inclusives par pension et tarif générique", () => {
  const r = { from: "2027-01-01", to: "2027-12-31" };
  const period = { ...r, price: 8, plan: "HB" };
  expect(() =>
    validatePeriods({ ...r, periods: [period, { ...period, plan: "Toutes" }] }),
  ).not.toThrow();
  expect(() =>
    validatePeriods({ ...r, periods: [period, { ...period, from: r.to }] }),
  ).toThrow();
  expect(() =>
    validatePeriods({ ...r, periods: [{ ...period, to: "2028-01-01" }] }),
  ).toThrow();
});
test("Réseau des prestations liées, suppression, isolation, cycles et version figée", async () => {
  const db = await connect();
  try {
    for (const tenant of ["A", "B"]) await init(db, tenant, true);
    const call = (agency, p) => db.tx((t) => run(t, agency, p));
    const { contracts, clients } = await call("A");
    const [a, b, c, d] = contracts;
    const put = (r, links) =>
      call("A", {
        op: "put",
        table: "contracts",
        id: r.id,
        data: { ...r, links: links.map((contract) => ({ contract })) },
      });
    await put(c, [d.id]);
    await put(a, [b.id, c.id, d.id]);
    await expect(put(b, [a.id])).rejects.toThrow("Cycle");
    await expect(put(b, [b.id])).rejects.toThrow("Cycle");
    await expect(put(b, [(await call("B")).contracts[0].id])).rejects.toThrow(
      "agence",
    );
    await expect(
      call("A", { op: "delete", table: "contracts", id: d.id }),
    ).rejects.toThrow("lié");
    const catalog = (await call("A")).contracts;
    const service = {
      id: a.id,
      rate: catalog.find((x) => x.id === a.id),
      count: 1,
    };
    const q = attachService(
      { ...blank, client: clients[0].id, stops: [stop("Nord")] },
      0,
      undefined,
      service,
      catalog,
      [],
      [],
    );
    expect(q.stops[0].items).toHaveLength(4);
    const changed = attachService(q, 0, 0, service, catalog, [], []);
    expect(changed.stops[0].items).toHaveLength(4);
    await call("A", { op: "save", data: changed });
    await put(a, []);
    expect(
      (await call("A")).versions[0].data.stops[0].items[0].rate.links,
    ).toHaveLength(3);
  } finally {
    await db.close();
  }
}, 30000);
