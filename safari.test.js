import { test, expect } from "bun:test";
import { connect, init, run } from "./db.js";
import { calculate } from "./calc.js";
import { blank, stop } from "./demo.js";
function quote(rate) {
  return {
    ...blank,
    adults: 2,
    stops: [{ ...stop("Est", 3), items: [{ rate, count: 1 }] }],
  };
}
test("double demi-pension 2027 par personne et nuit, conversion unique", () => {
  const q = quote({ unit: "Personne / nuit", price: 671250, currency: "MGA" });
  q.voucher = 4850;
  q.presentation = 4900;
  let r = calculate(q);
  expect(r.lines[0].qty * r.lines[0].price).toBe(4027500);
  expect(r.base.net).toBe(958.93);
});
test("véhicules, trajet multi-étapes, frais, taxation et guide", () => {
  let q = quote({ unit: "Kilomètre", capacity: 10, price: 1 });
  q.adults = 12;
  q.stops.push(stop("Sud", 0, 50));
  q.stops[0].extra = 25;
  q.stops[0].items[0].span = 2;
  q.stops[0].items.push({
    rate: { kind: "Guide", price: 10, unit: "Jour" },
    count: 1,
  });
  q.fees = 1;
  q.feeMode = "Personne / jour";
  q.tax = 10;
  const r = calculate(q);
  expect(r.base).toEqual({
    net: 150,
    margin: 30,
    fees: 48,
    tax: 3,
    sale: 231,
    pp: 19.25,
  });
  expect(r.guided.net).toBe(180);
});
test("refus des taux et quantités invalides", () => {
  let q = quote({ price: 1 });
  expect(() => calculate({ ...q, fx: 0 })).toThrow();
  q.stops[0].nights = -1;
  expect(() => calculate(q)).toThrow();
});
test("PostgreSQL : deux agences, références, historique et concurrence", async () => {
  const db = await connect();
  try {
    await init(db, "A", true);
    await init(db, "B", false);
    const call = (a, p) => db.tx((t) => run(t, a, p));
    let a = await call("A"),
      row = a.versions[0],
      data = structuredClone(row.data);
    expect((await call("B")).versions).toHaveLength(0);
    await expect(call("B", { op: "save", data })).rejects.toThrow();
    let rate = a.contracts.find((x) => x.id === data.stops[0].items[0].id);
    await expect(
      call("B", { op: "put", table: "contracts", data: rate }),
    ).rejects.toThrow();
    await expect(
      call("A", { op: "delete", table: "contracts", id: rate.id }),
    ).rejects.toThrow();
    await call("A", {
      op: "put",
      table: "contracts",
      id: rate.id,
      data: { ...rate, price: 1234 },
    });
    data.stops[0].nights++;
    data.stops[0].items[0].rate.price = 0;
    let save = { op: "save", code: row.code, v: 1, data };
    await call("A", save);
    await expect(call("A", save)).rejects.toThrow();
    let [current, old] = await call("A", { op: "history", code: row.code });
    expect(current.data.result.base.net).toBe(row.data.result.base.net + 192);
    expect(old.data).toEqual(row.data);
  } finally {
    await db.close();
  }
}, 30000);
test("plage de départ et validité des nuits", () => {
  const q = quote({
    unit: "Chambre",
    capacity: 2,
    price: 50,
    from: "2027-01-01",
    to: "2027-05-14",
  });
  expect(calculate(q).warnings).toHaveLength(0);
  q.until = "2027-05-13";
  expect(calculate(q).warnings).toHaveLength(1);
});
import { priceQuote, attachService } from "./scenarios.js";
import { shortest } from "./calc.js";
test("trajet le plus court, sens de circulation et service lié", () => {
  const edges = [
    { origin: "A", destination: "B", km: 12 },
    { origin: "B", destination: "C", km: 3 },
    { origin: "A", destination: "C", km: 27 },
  ];
  expect(shortest(edges, "a", "C").km).toBe(15);
  expect(shortest(edges, "C", "a")).toBeUndefined();
  const q = { ...blank, arrival: "A", stops: [stop("Arrivée", 2)] };
  const next = attachService(
    q,
    0,
    undefined,
    { rate: { kind: "Hébergement", supplier: "hotel", link: "tax" } },
    [{ id: "tax" }],
    [{ id: "hotel", place: "C" }],
    edges,
  );
  expect(next.stops[0].items).toHaveLength(2);
  expect(next.stops[0].km).toBe(15);
  expect(q.stops[0].items).toHaveLength(0);
});
test("variantes indépendantes et frais en deux devises", () => {
  const q = quote({ unit: "Chambre", price: 100, capacity: 2 });
  q.feeLines = [{ fees: 4200, currency: "MGA", feeMode: "Personne" }];
  q.patterns = [{ adults: 4, double: 2 }];
  const r = priceQuote(q);
  expect(r.base.fees).toBe(62);
  expect(r.patterns[0].base.net).toBe(600);
  expect(r.patterns[0].base.fees).toBe(64);
  expect(r.base.net).toBe(300);
});
test("référentiels et numéros client persistants par agence", async () => {
  const db = await connect();
  try {
    await init(db, "A", true);
    await init(db, "B", false);
    const call = (agency, p) => db.tx((t) => run(t, agency, p));
    const {
      versions: [v1],
    } = await call("A");
    expect(v1.data.reference).toBe("TDA1");
    const id = await call("A", {
      op: "put",
      table: "catalog",
      data: {
        name: "Cours",
        category: "exchange",
        fx: 4200,
        presentation: 4900,
        voucher: 4850,
      },
    });
    expect((await call("B")).catalog).toHaveLength(0);
    await call("B", { op: "delete", table: "catalog", id });
    expect((await call("A")).catalog).toHaveLength(1);
    await call("A", { op: "save", data: v1.data });
    expect((await call("A")).versions[0].data.reference).toBe("TDA2");
  } finally {
    await db.close();
  }
}, 30000);
test("cycle complet : création en agence vide, grille et archive après mise à jour des prix", async () => {
  const db = await connect();
  try {
    await init(db, "agence", false);
    const call = (p) => db.tx((t) => run(t, "agence", p));
    const put = (table, data, id) => call({ op: "put", table, data, id });
    const client = await put("clients", {
      name: "Agence test",
      ref: "AT",
      lastQuote: 2550,
      tourCode: "CAT",
      high: 25,
      low: 12,
      mid: 20,
      payments: [{ pct: 30, event: "Confirmation" }],
    });
    const supplier = await put("suppliers", { name: "Lodge" });
    const tariff = {
      name: "Lodge",
      kind: "Hébergement",
      unit: "Personne / nuit",
      supplier,
      capacity: 2,
      currency: "MGA",
      price: 521250,
      from: "2027-01-01",
      to: "2027-12-31",
      board: "HB",
      plans: [{ plan: "HB", rate: 671250, singleRate: 446250 }],
    };
    const id = await put("contracts", tariff);
    const code = await call({
      op: "save",
      data: {
        ...blank,
        client,
        adults: 2,
        double: 1,
        stops: [stop("Est", 3, 0, [id])],
      },
    });
    const row = (await call()).versions[0];
    expect(row.data.reference).toBe("AT2551");
    expect(row.data.result.lines[0].raw).toBe(4027500);
    expect(row.data.customer.payments[0].pct).toBe(30);
    await put(
      "contracts",
      { ...tariff, plans: [{ plan: "HB", rate: 790000 }] },
      id,
    );
    await call({ op: "save", code, v: 1, data: { ...row.data, fx: 5000 } });
    const [newer, old] = await call({ op: "history", code });
    expect(newer.data.result.base.net).toBe(805.5);
    expect(old.data.result.base.net).toBe(958.93);
    expect(newer.data.reference).toBe(old.data.reference);
  } finally {
    await db.close();
  }
}, 30000);
