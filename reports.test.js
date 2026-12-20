import { test, expect } from "bun:test";
import { connect, init, run } from "./db.js";
import {
  seriesRows,
  audit,
  costs,
  materialisation,
  feeRows,
} from "./reports.js";
import { entries } from "./workflow.js";
import { accepts, locationOf, overlaps } from "./criteria.js";
import { departure, commercial, statuses } from "./departures.js";
import { blank, stop } from "./demo.js";
import { renew } from "./renew.js";

const from = "2027-06-01",
  to = "2027-06-30",
  start = "2027-06-15";
const hotel = {
  id: "a",
  supplier: "s",
  name: "Chambre jardin",
  internal: "DBL-J",
  kind: "Hébergement",
  unit: "Chambre",
  capacity: 2,
  currency: "MGA",
  price: 600000,
  board: "HB",
  from,
  to,
};
const supplier = {
  id: "s",
  name: "Lodge",
  group: "A",
  region: "Est",
  place: "Centre",
  locationPreset: "p",
};
const base = {
  suppliers: [supplier],
  catalog: [{ category: "exchange", fxDate: from, fx: 5000 }],
  contracts: [hotel],
  links: [],
};
const quote = {
  ...blank,
  start,
  client: "c",
  customer: { name: "Office", team: "Est" },
  hof: "M",
  validUntil: to,
  stops: [stop("A", 3)],
};
function version(code, rate, created = start) {
  const stage = stop("A", 1);
  stage.items = [{ id: rate.id, rate, count: 1 }];
  return { code, v: 1, created, data: { ...quote, stops: [stage] } };
}
test("Services · filtre croisé, tarif figé, correction et gratuité motivée", () => {
  const second = version(2, { ...hotel, price: 0, closed: "Oui", to: from });
  const db = {
    ...base,
    versions: [
      version(1, hotel, "2027-05-01"),
      second,
      version(3, { ...hotel, id: "b" }),
    ],
  };
  const f = {
    contract: "a",
    createdFrom: from,
    createdTo: to,
    group: "A",
    hof: "M",
    validFrom: to,
  };
  const rows = audit(db, "services", f);
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({
    code: 2,
    i: 0,
    j: 0,
    checks: ["Contrat fermé", "Hors validité", "Coût nul à vérifier"],
  });
  const line = second.data.stops[0].items[0];
  line.freeReason = "Invitation";
  expect(audit(db, "services", f)[0].alert).toContain("Gratuit · Invitation");
  line.rate = hotel;
  expect(audit(db, "services", f)[0].alert).toBe("");
  expect(audit(db, "services", { ...f, validTo: from })).toHaveLength(0);
});
test("Transport · location continue, capacité, chevauchement", () => {
  const car = {
    ...hotel,
    id: "t",
    unit: "Kilomètre",
    kind: "Transport",
    capacity: 4,
    price: 1,
  };
  const row = version(1, car);
  row.data.adults = 9;
  const route = (row.data.stops = [
    stop("A", 1, 10),
    stop("B", 1, 30),
    stop("C", 1, 20),
  ]);
  const line = { rate: car, count: 1, id: "t", span: 3 };
  route[0].items = [line, { rate: hotel, count: 1, id: "a" }];
  const transport = () => audit({ ...base, versions: [row] }, "transport");
  expect(transport()).toHaveLength(1);
  expect(transport()[0]).toMatchObject({
    vehicles: 3,
    km: 180,
    people: 9,
    alert: "",
  });
  route[1].items = [{ ...line, span: 1, vehicles: 1 }];
  expect(transport()[1].checks).toEqual([
    "Capacité insuffisante",
    "Chevauchement",
  ]);
});
test("Frais identiques à la fiche de coût pour quatre personnes et trois nuits", () => {
  for (const [feeMode, total] of [
    ["Groupe", 5],
    ["Personne", 20],
    ["Personne / jour", 80],
  ]) {
    const q = departure({ ...quote, feeMode, fees: 5 }, start);
    expect(q.result.base.fees).toBe(total);
    expect(feeRows(q, [])[0].amount).toBe(total);
    q.feeLines = [{ fees: 5, feeMode }];
    expect(feeRows(q, [])[1].alert).toContain("Doublon");
  }
});
test("Comparateur · bornes inclusives, pensions, périodes, change et coût nul", () => {
  const f = { plan: "HB", stayFrom: start, stayTo: start, min: 50, max: 80 };
  const contracts = [
    hotel,
    { ...hotel, board: "BB" },
    ...[49.99, 50, 80, 80.01, 0].map((price) => ({
      ...hotel,
      currency: "EUR",
      price: price * 2,
    })),
  ];
  expect(costs({ ...base, contracts }, f).map((x) => x.eur)).toEqual([
    60, 50, 80,
  ]);
  expect(costs({ ...base, contracts }, { zero: true })).toHaveLength(7);
  expect(costs({ ...base, catalog: [] }, f)[0].alert).toBe("Cours absent");
  expect(costs(base, { stayFrom: "2027-07-01" })).toHaveLength(0);
  const nightly = {
    ...hotel,
    unit: "Personne / nuit",
    plans: [{ plan: "HB", rate: 100, singleRate: 25, tripleRate: 90 }],
    currency: "EUR",
    periods: [{ from: start, to: start, plan: "HB", price: 75 }],
  };
  expect(costs({ ...base, contracts: [nightly] }, f)[0]).toMatchObject({
    eur: 75,
    single: 100,
    triple: 90,
  });
});
test("Validité et catégories · limites, homonymes, OU puis ET", () => {
  const a = "2027-06-10";
  const ranges = [
    [from, "2027-06-09"],
    [from, a],
    ["2027-06-11", "2027-06-13"],
    [from, to],
  ];
  expect(
    ranges.map(([from, to]) => overlaps({ from, to }, a, start, true)),
  ).toEqual([true, false, false, false]);
  expect(overlaps(hotel, start, a, true)).toBe(false);
  expect(locationOf(supplier).placeKey).not.toBe(
    locationOf({ ...supplier, locationPreset: "other" }).placeKey,
  );
  const groups = [
    { scope: "suppliers", values: [{ id: "3" }, { id: "4" }] },
    { scope: "contracts", values: [{ id: "visit" }] },
  ];
  const match = (stars, activity) =>
    accepts(
      groups,
      ["3", "4", "visit"],
      { tags: [stars] },
      { tags: [activity] },
    );
  expect(match("3", "visit")).toBe(true);
  expect(match("4", "visit")).toBe(true);
  expect(match("2", "visit")).toBe(false);
  expect(match("3", "car")).toBe(false);
});
test("États commerciaux et dates indépendantes", () => {
  for (const status of statuses) expect(commercial({ status })).toBe(status);
  const data = { ...quote, status: "Validé" };
  const [row] = entries("quotes", {
    links: [],
    versions: [{ code: 1, created: start, done: from, data }],
  });
  expect(row).toMatchObject({
    status: "Quoted",
    valid: "Oui",
    ready: "Oui",
    team: "Est",
    ops: "Non",
    validUntil: to,
  });
  expect(row.done).not.toBe(row.date);
});
test("Matérialisation · 75 %, 300 %, clients vides et annulation", () => {
  const clients = [
    { id: "c", name: "C" },
    { id: "d", name: "D" },
  ];
  const versions = [1, 2, 3, 4, 1, 1].map((code, i) => ({
    code,
    v: i < 4 ? 1 : i - 2,
    client: "c",
    created: start,
  }));
  const links = [1, 2, 3].map((dossier) => ({
    dossier,
    series: "Est",
    code: 1,
    v: 2,
    cancelled: dossier === 3,
  }));
  const stats = (f) =>
    materialisation({ clients, links }, versions, f, [
      { client: "d", created: start },
    ]);
  expect(stats({}).at(-1)).toMatchObject({
    initial: 4,
    amendments: 2,
    ops: 3,
    ratio: "75 %",
    unquoted: 1,
    cancelled: 1,
  });
  expect(stats({ mode: "Séries uniquement" })[0].ratio).toBe("300 %");
  expect(stats({ mode: "Hors séries" })[0].initial).toBe(3);
  expect(stats({ series: "Est", empty: true })[1].ratio).toBe("—");
});
test("Lot · contrat fermé, prolongation, choix bissextile et enfants", () => {
  const c = {
    ...hotel,
    unit: "Personne / nuit",
    price: 100,
    periods: [{ from, to, price: 80, closed: "Oui" }],
  };
  const increased = renew(c, { mode: "increase", percent: 5 });
  expect(increased.price).toBe(105);
  expect(increased.periods[0].price).toBe(80);
  expect(() =>
    renew({ ...c, closed: "Oui" }, { mode: "increase", percent: 5 }),
  ).toThrow();
  expect(renew(c, { mode: "prolong", to: "2028-01-01" }).from).toBe(from);
  expect(() => renew(c, { mode: "validity", from: start, to })).toThrow();
  expect(() =>
    renew(
      { ...c, from: "2028-02-29" },
      { mode: "extend", years: 1, leap: "ask" },
    ),
  ).toThrow();
  for (const method of ["Gratuit", "Forfait", "Réduction %"]) {
    const rule = {
      mode: "children",
      minAge: 0,
      maxAge: 5,
      sharing: "Avec adulte",
      method,
      value: 20,
    };
    const copy = renew(renew(c, rule), rule);
    expect(copy.childRules).toHaveLength(1);
    expect(
      renew(copy, { mode: "increase", percent: 5 }).childRules[0].value,
    ).toBe(method === "Gratuit" ? 0 : method === "Forfait" ? 21 : 20);
  }
});
async function database(fn) {
  const db = await connect();
  try {
    await init(db, "a", true);
    await init(db, "b", false);
    await fn((input, agency = "a") => db.tx((t) => run(t, agency, input)));
  } finally {
    await db.close();
  }
}
test("OPS et série · transfert de V2, idempotence, isolation et historique", () =>
  database(async (call) => {
    const {
      clients: [client],
      versions: [{ code, data }],
    } = await call();
    client.seriesNames = [
      { label: "Est", low: 0, mid: 0, high: 0, peak: 0, shoulder: 0 },
    ];
    await call({ op: "put", table: "clients", id: client.id, data: client });
    const ops = { op: "ops", code, v: 2, data: { start } };
    await expect(
      call({ ...ops, v: 1, data: { start: data.start } }),
    ).rejects.toThrow();
    data.status = "Confirmed";
    data.adults = 8;
    data.departures = [{ start, adults: 12 }];
    await call({ op: "save", code, v: 1, data });
    const series = { ...ops, op: "series", data: { start, series: "Est" } };
    await expect(
      call({ ...series, data: { start, series: "Autre" } }),
    ).rejects.toThrow();
    await call(series);
    await call(series);
    const [id, again] = await Promise.all([call(ops), call(ops)]);
    expect(again).toBe(id);
    const get = { op: "dossier", id };
    const original = await call(get);
    expect(original.snapshot.result.people).toBe(12);
    expect(original.snapshot.suppliers.length).toBeGreaterThan(0);
    expect(original.snapshot.departures).toEqual([]);
    expect((await call()).links).toHaveLength(1);
    await expect(call(get, "b")).rejects.toThrow();
    data.departures[0].adults = 10;
    await call({ op: "save", code, v: 2, data });
    expect((await call()).versions[0].data.result.people).toBe(8);
    expect(await call(get)).toEqual(original);
    expect(
      seriesRows([client], await call({ op: "seriesList" }))[0],
    ).toMatchObject({ series: "Est", people: 12, v: 2, ops: "Oui" });
    await call({ op: "cancelOps", id });
    expect(
      materialisation(await call(), await call({ op: "statistics" }))[0],
    ).toMatchObject({ initial: 1, amendments: 2, ops: 1, cancelled: 1 });
  }));
test("Référentiels · liens protégés, valeurs inactives, capacités et agences", () =>
  database(async (call) => {
    const put = (data, id) => call({ op: "put", table: "catalog", data, id });
    const del = (id) => call({ op: "delete", table: "catalog", id });
    const family = await put({
      category: "families",
      name: "Classe",
      scope: "suppliers",
    });
    const tag = { category: "tags", name: "Lodge", family };
    const id = await put(tag);
    const supplier = (await call()).suppliers[0];
    await call({
      op: "put",
      table: "suppliers",
      id: supplier.id,
      data: { ...supplier, tags: [id, id] },
    });
    await put({ ...tag, inactive: "Oui" }, id);
    expect((await call()).suppliers[0].tags).toEqual([id]);
    await expect(del(id)).rejects.toThrow("utilisée");
    await expect(del(family)).rejects.toThrow("utilisée");
    const row = {
      category: "sumcost",
      name: "D",
      capacity: 2,
      display: "Double",
    };
    const key = await put(row);
    const other = await put({ ...row, name: "Q", capacity: 4 });
    await put({ ...row, display: "Duo" }, key);
    expect((await call()).catalog.find((x) => x.id === key)).toMatchObject({
      ...row,
      display: "Duo",
    });
    expect((await call({}, "b")).catalog).toHaveLength(0);
    await del(other);
  }));

test("Historique incomplet · isoler le tarif absent et conserver le service lié", () => {
  const row = version(1, hotel);
  const stage = row.data.stops[0];
  stage.items[0].rate = { ...hotel, link: "b" };
  stage.items.push({ id: "b", count: 1, linkedFrom: "a" });
  const db = { ...base, versions: [row] };
  const rows = audit(db, "services");
  expect(rows).toHaveLength(2);
  expect(rows[1]).toMatchObject({ i: 0, j: 1, alert: "Tarif absent" });
  expect(audit(db, "transport")).toHaveLength(0);
  expect(audit(db, "services", { contract: "a" })).toHaveLength(1);
});
test("Départs mixtes · aucun passage perdu hors séries", () => {
  const db = {
    clients: [{ id: "c", name: "C" }],
    links: [
      { code: 1, v: 1, series: "Est", dossier: "a" },
      { code: 1, v: 1, dossier: "b" },
    ],
  };
  const rows = [{ code: 1, v: 1, client: "c", created: start }];
  expect(materialisation(db, rows, { mode: "Hors séries" })[0].ops).toBe(1);
  expect(materialisation(db, rows, { mode: "Séries uniquement" })[0].ops).toBe(
    1,
  );
  expect(materialisation(db, rows)[0].ops).toBe(2);
});
test("Copie annuelle · décision sur le 29 février et lien source durable", () =>
  database(async (call) => {
    const {
      contracts: [item],
    } = await call();
    await call({
      op: "put",
      table: "contracts",
      id: item.id,
      data: { ...item, from: "2028-02-29", to: "2028-12-01" },
    });
    const original = (await call()).contracts.find((c) => c.id === item.id);
    const request = {
      op: "revise",
      data: { options: { mode: "extend", years: 1 }, selection: [original] },
    };
    await expect(call(request)).rejects.toThrow("29 février");
    request.data.options.leap = "march";
    await call(request);
    expect(
      (await call()).contracts.find((c) => c.sourceId === original.id).from,
    ).toBe("2029-03-01");
    await expect(
      call({ op: "delete", table: "contracts", id: item.id }),
    ).rejects.toThrow();
  }));
