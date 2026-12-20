import { renew } from "./renew.js";
import { test, expect } from "bun:test";
import { accepts, tagGroups, overlaps } from "./criteria.js";
import { entries } from "./workflow.js";
import { costs, materialisation, seriesRows } from "./reports.js";
import { directoryMenu, directoryRows, csv } from "./catalog-extra.js";
import { connect, init, run } from "./db.js";

const suppliers = [
  ["A", "Nord", "3"],
  ["B", "Nord", "4"],
  ["C", "Sud", "4"],
].map(([id, region, stars]) => ({
  id,
  name: id,
  region,
  country: "FR",
  place: "Port",
  locationPreset: "port-" + region,
  tags: [stars, region],
}));
const family = (id, scope, ...ids) => [
  { category: "families", id, scope, name: id },
  ...ids.map((value) => ({
    category: "tags",
    family: id,
    id: value,
    name: value === "V" ? "Nord" : value,
  })),
];
const catalog = [
  ...family("Étoiles", "suppliers", "3", "4"),
  ...family("Secteur", "suppliers", "Nord", "Sud"),
  ...family("Activité", "contracts", "V", "T"),
];
const groups = tagGroups({ catalog }, ["contracts", "suppliers"]);
const from = "2027-06-10",
  to = "2027-06-20";
const contracts = suppliers.map(({ id }) => ({
  id,
  supplier: id,
  kind: "Hébergement",
  unit: "Chambre",
  capacity: 2,
  currency: "EUR",
  price: 120,
  board: "HB",
  name: "Jardin",
  from,
  to,
  tags: [id === "B" ? "T" : "V"],
}));
const db = { suppliers, catalog, contracts };
test("Catégories croisées · OU par famille, ET entre familles et portée par contrat", () => {
  const filter = (ids, rows = contracts) =>
    entries("contracts", { ...db, contracts: rows })
      .filter((r) => accepts(groups, ids, r.owner, r))
      .map((r) => r.id);
  expect(filter(["3", "4", "Nord", "V"])).toEqual(["A"]);
  expect(filter(["3", "4", "V"])).toEqual(["A", "C"]);
  expect(filter(["3", "4"])).toEqual(["A", "B", "C"]);
  const rows = [...contracts, { ...contracts[0], id: "A2", tags: ["T"] }];
  expect(filter(["V"], rows)).toEqual(["A", "C"]);
  expect(filter([], rows)).toEqual(["A", "B", "C", "A2"]);
  const selected = [
    { ...suppliers[0], tags: ["3", "4", "Nord"] },
    suppliers[1],
    { ...suppliers[2], tags: [] },
  ].filter((s) => accepts(groups, ["3", "4"], s));
  expect(
    directoryRows(selected, "services", contracts).map((r) => r[0]),
  ).toEqual(["A", "B"]);
});
test("Validité · bornes inclusives, exclusion et dates ouvertes", () => {
  const rows = [
    { from: "2027-06-01", to: "2027-06-09" },
    { from: "2027-06-01", to: from },
    { from: to, to: "2027-06-30" },
    { from: "2027-06-21", to: "2027-06-30" },
  ];
  const hits = (a, b, invert) => rows.map((r) => overlaps(r, a, b, invert));
  expect(hits(from, to)).toEqual([false, true, true, false]);
  expect(hits(from, to, true)).toEqual([true, false, false, true]);
  expect(hits(from, "")).toEqual([false, true, true, true]);
  expect(hits("", to)).toEqual([true, true, true, false]);
  expect(hits(to, from, true)).toEqual([false, false, false, false]);
});
test("Comparateur · pension, Port homonyme, chambre et personne, changement de cours à la deuxième nuit", () => {
  const day = "2027-06-11";
  const sample = {
    suppliers,
    catalog: [
      ...catalog,
      { category: "exchange", fxDate: from, fx: 5000 },
      { category: "exchange", fxDate: day, fx: 6000 },
      {
        category: "currencies",
        iso: "GBP",
        history: [{ when: from, cost: 0.8 }],
      },
    ],
    contracts: [
      ...contracts,
      { ...contracts[0], id: "M", currency: "MGA", price: 600000 },
      { ...contracts[0], id: "P", unit: "Personne / nuit", price: 60 },
      { ...contracts[0], id: "G", currency: "GBP", price: 96 },
      { ...contracts[0], id: "F", board: "FB" },
    ],
  };
  const original = structuredClone(sample);
  const f = { placeKey: "port-Nord", plan: "HB" };
  const rows = costs(sample, f, (s, c) => accepts(groups, ["V"], s, c));
  expect(rows.map((r) => [r.id, r.start, r.end, r.cost, r.eur])).toEqual([
    ["A", from, to, 60, 60],
    ["M", from, from, 300000, 60],
    ["M", day, to, 300000, 50],
    ["P", from, to, 60, 60],
    ["G", from, to, 48, 60],
  ]);
  expect(sample).toEqual(original);
  const missing = costs({ ...sample, catalog: [] }, f).find(
    (r) => r.id === "M",
  );
  expect(missing.alert).toBe("Cours absent");
  expect(missing.eur).toBeUndefined();
});
test("Annuaire fictif · encodage, bureaux, contrats expirés et mixtes", () => {
  const name = 'Hôtel "A"; Est';
  const a = {
    id: "A",
    name,
    contact: "Élodie",
    phone: "0123",
    contacts: [{ person: "Jo", phone: "+456" }],
    booking: "Nord",
    bookingAddress: "1 rue",
    account: "Sud",
    accountAddress: "2 rue",
  };
  const rows = [a, ...suppliers.slice(1)];
  const old = { ...contracts[1], from: "2000-01-01", to: "2001-01-01" };
  const rates = [
    old,
    { ...old, supplier: "C" },
    { ...contracts[2], to: "2999-01-01" },
  ];
  const state = (mode) => directoryRows(rows, mode, rates);
  expect(state("without").map((r) => r[0])).toEqual([name]);
  expect(state("expired")).toEqual([
    ["B", "", "Port", undefined, "2001-01-01"],
  ]);
  expect(state("addresses")[0].slice(-4)).toEqual([
    "Nord",
    "1 rue",
    "Sud",
    "2 rue",
  ]);
  const menu = directoryMenu("suppliers");
  for (const mode of Object.keys(menu))
    for (const row of state(mode))
      expect(row).toHaveLength(menu[mode].length - 1);
  expect(csv([menu.contacts.slice(1), ...state("contacts")])).toBe(
    '\ufeff"Entreprise";"Contact";"Poste";"Téléphone";"Courriel"\r\n"Hôtel ""A""; Est";"Élodie";"";"0123";""\r\n"Hôtel ""A""; Est";"Jo";"";"\'+456";""',
  );
});
test("Trois départs V2 · séries homonymes, refus et réouverture OPS", async () => {
  const connection = await connect();
  try {
    await init(connection, "a", true);
    const call = (input) => connection.tx((t) => run(t, "a", input));
    const {
      clients: [client],
      versions: [{ code, data }],
    } = await call();
    const series = {
      label: "Est",
      low: 0,
      mid: 0,
      high: 0,
      peak: 0,
      shoulder: 0,
    };
    client.seriesNames = [series];
    await call({ op: "put", table: "clients", id: client.id, data: client });
    const other = {
      ...client,
      name: "Autre",
      ref: "B99",
      seriesNames: [series, { ...series, label: "Ouest" }],
    };
    delete other.id;
    await call({ op: "put", table: "clients", data: other });
    const second = "2027-06-15",
      third = "2027-06-22";
    data.status = "Confirmed";
    data.adults = 8;
    data.departures = [
      { start: second, adults: 12 },
      { start: third, adults: 10 },
    ];
    await call({ op: "save", code, v: 1, data });
    const link = (start, series = "Est") =>
      call({ op: "series", code, v: 2, data: { start, series } });
    await expect(link(third, "Ouest")).rejects.toThrow("Série inconnue");
    await link(data.start);
    await link(second);
    const ops = (start) => call({ op: "ops", code, v: 2, data: { start } });
    const id = await ops(second);
    const stats = async (f) =>
      materialisation(await call(), await call({ op: "statistics" }), {
        client: client.id,
        ...f,
      }).at(-1);
    const before = await stats({});
    expect(before).toMatchObject({
      initial: 1,
      amendments: 1,
      ops: 1,
      ratio: "100 %",
    });
    await expect(ops("2027-06-25")).rejects.toThrow("départ inconnu");
    expect(await ops(second)).toBe(id);
    expect(await stats({})).toEqual(before);
    await ops(third);
    expect(await stats({ series: "Est" })).toEqual(before);
    expect(await stats({ mode: "Hors séries" })).toMatchObject({
      initial: 0,
      amendments: 0,
      ops: 1,
      ratio: "—",
    });
    const snapshot = await call();
    const links = await call({ op: "seriesList" });
    expect(
      seriesRows(snapshot.clients, links, {
        client: client.id,
        series: "Est",
      }).map((r) => [r.start, r.ops]),
    ).toEqual(
      [
        [data.start, "Non"],
        [second, "Oui"],
      ].sort(),
    );
    expect(
      seriesRows(snapshot.clients, links, {
        client: snapshot.clients.find((c) => c.ref === "B99").id,
        series: "Est",
      }),
    ).toEqual([{ customer: "Autre", series: "Est" }]);
    expect(
      (await call({ op: "history", code })).find((v) => v.v === 1).data
        .departures || [],
    ).toEqual([]);
  } finally {
    await connection.close();
  }
});

test("Révision de lot · protéger les pourcentages, les zéros et la source du 29 février", () => {
  const increase = { mode: "increase", percent: 5 };
  const options = { mode: "extend", years: 1, leap: "feb" };
  const first = {
    ...contracts[0],
    from: "2028-02-29",
    to: "2028-03-15",
    special: [{ when: "2028-02-29", value: 20 }],
    ownProtection: "Non",
  };
  const second = {
    ...first,
    id: "B",
    ownProtection: "Oui",
    protections: { next: 5, second: 12, transport: 0 },
  };
  const third = { ...first, id: "C", closed: "Oui" };
  const original = structuredClone([first, second, third]);
  expect(() => [first, second, third].map((c) => renew(c, increase))).toThrow(
    "fermé",
  );
  for (const c of [first, second]) {
    const adjusted = renew(c, increase);
    expect(adjusted).toMatchObject({
      price: 126,
      special: [{ when: "2028-02-29", value: 21 }],
      ownProtection: c.ownProtection,
    });
    const copy = renew(adjusted, options);
    expect(copy).toMatchObject({
      sourceId: c.id,
      from: "2029-02-28",
      special: [{ when: "2029-02-28", value: 21 }],
    });
    expect(copy.protections).toEqual(c.protections);
  }
  expect([first, second, third]).toEqual(original);
});
