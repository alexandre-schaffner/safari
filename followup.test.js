import { test, expect } from "bun:test";
import { reference, rate, saveReference } from "./reference.js";
import { blank, stop } from "./demo.js";
import { priceQuote } from "./scenarios.js";
import { connect, init, run } from "./db.js";
import { feeRows, serviceRows, costs } from "./reports.js";
import { costSheet } from "./cost-sheet.js";
import { departure, opsProblems } from "./departures.js";
import { accepts, tagGroups } from "./criteria.js";
import { csv, directoryRows } from "./catalog-extra.js";
const protections = { next: 10, second: 20, transport: 8 };
const one = (r, props = {}) => ({
  ...blank,
  fees: 0,
  markup: 0,
  stops: [{ ...stop("A", 1), items: [{ rate: r, count: 1 }] }],
  ...props,
});
const car = (q) => q.stops[0].items[5];
test("900 demi-centimes après multiplication, sans tolérance", () => {
  const q = one(rate("Autre", "Forfait", 0)),
    l = q.stops[0].items[0];
  l.count = 3;
  for (let i = 1005; i <= 9995; i += 10) {
    l.rate.price = i / 1000;
    expect(priceQuote(q).base.net).toBe(Math.floor((3 * i + 5) / 10) / 100);
  }
});
test("Conversion, frais, commission, taxe et division après calcul décimal", () => {
  for (const [currency, fx] of [
    ["MGA", 5000],
    ["USD", 1.25],
    ["EUR", 1],
  ]) {
    const q = one(
      rate("Autre", "Jour", Number((1.005 * fx).toFixed(6)), { currency }),
      {
        fx: 5000,
        usdFx: 1.25,
        adults: 2,
        currency,
        fees: 0.005 * fx,
        markup: 25,
        commission: 50,
        tax: 50,
      },
    );
    q.stops[0].nights = 3;
    expect(priceQuote(q).base).toMatchObject({
      net: 3.02,
      fees: 0.01,
      margin: 0.76,
      commission: 1.89,
      tax: 0.38,
      sale: 6.06,
      pp: 3.03,
    });
  }
});
test("180 + 400 km · carburant et dérogation locale", () => {
  const q = reference(),
    l = car(q);
  Object.assign(l.rate, {
    returnDay: 0,
    returnDriver: 0,
    fuelPer100: 10,
    fuelPrice: 2,
  });
  const line = () => priceQuote(q).lines[5];
  expect(line().total).toBe(345);
  l.addFuel = "Oui";
  expect(line()).toMatchObject({
    total: 461,
    loadedKm: 180,
    emptyKm: 400,
    vehicleKm: 580,
  });
  l.rate.emptyFuelIncluded = "Oui";
  expect(line().total).toBe(381);
  l.rate.emptyFuelIncluded = "Non";
  l.vehicles = 2;
  expect(line()).toMatchObject({ total: 922, vehicleKm: 1160 });
  l.vehicles = 1;
  l.returnMode = "Aucun";
  l.emptyDistance = 400;
  expect(line().total).toBe(461);
  l.overrides = [
    { field: "kmRate", currency: "EUR", reason: "Contrat test", value: 0.5 },
  ];
  expect(line().total).toBe(501);
  expect(l.rate.kmRate).toBe(0.25);
  l.overrides = [];
  expect(line().total).toBe(461);
});
function runs(l) {
  const leg = (km, extra) => ({
    origin: "Dépôt",
    destination: "Port",
    km,
    extra,
    stop: "Pause",
    note: "Test",
  });
  Object.assign(l, {
    beforeMode: "Contrat",
    beforeDays: 1,
    beforeLegs: [leg(40, 10)],
    returnLegs: [leg(300, 100)],
    returnDays: 3,
  });
}
test("Avant et après · journées manuelles et forfait de substitution", () => {
  const q = reference(),
    l = car(q);
  runs(l);
  const extra = () => priceQuote(q).lines[5].total - 265 * (l.vehicles || 1);
  expect(extra()).toBe(330);
  l.returnDays = 2;
  expect(extra()).toBe(270);
  l.returnMode = "Forfait";
  l.returnFixed = 230;
  expect(extra()).toBe(300);
  l.vehicles = 2;
  expect(extra()).toBe(600);
  l.beforeMode = "Aucun";
  expect(extra()).toBe(460);
  expect(priceQuote(q).days).toBe(3);
  l.returnDays = 0;
  expect(priceQuote(q).provisional).toBe(true);
});
test("Places, chevauchements, exclusions et gratuités", () => {
  const q = reference(),
    l = car(q);
  Object.assign(q, { localGuides: 1, leaders: 1 });
  Object.assign(l, { vehicles: 1, guideSeat: "Oui", leaderSeat: "Oui" });
  l.rate.capacity = 5;
  const audit = () =>
    serviceRows(
      { ...q, result: priceQuote(q) },
      { suppliers: [], contracts: [] },
    );
  expect(audit()[5]).toMatchObject({
    occupied: 6,
    checks: ["Capacité insuffisante"],
  });
  l.vehicles = 0;
  expect(audit()[5].vehicles).toBe(2);
  l.guideSeat = "Non";
  expect(audit()[5].occupied).toBe(5);
  l.leaderSeat = "Non";
  expect(audit()[5].occupied).toBe(4);
  const other = { ...l, lineId: "autre", costState: "Exclu" };
  q.stops[0].items.push(other);
  expect(audit()[5].checks).toEqual([]);
  expect(audit()[7].vehicles).toBe(0);
  other.costState = "Gratuit";
  expect(audit()[5].checks).toContain("Chevauchement");
  other.costState = "Tarif renseigné";
  expect(audit()[5].checks).toContain("Chevauchement");
  l.span = 1;
  other.span = 1;
  other.offset = 1;
  expect(audit()[5].checks).toEqual([]);
});
test("Prestation mixte · tarif chauffeur distinct, nul ou absent et période", () => {
  const q = one(
    rate("Repas", "Personne", 20, {
      driverPrice: 2,
      driverPricing: "Distinct",
    }),
  );
  const l = q.stops[0].items[0];
  Object.assign(l, { beneficiary: "Mixte", driverCount: 1 });
  expect(priceQuote(q).sections).toMatchObject({ Transport: 2, Services: 80 });
  l.driverCount = 2;
  expect(priceQuote(q).base.net).toBe(84);
  l.driverCount = 1;
  q.adults = 3;
  expect(priceQuote(q).base.net).toBe(62);
  l.rate.driverPrice = 0;
  expect(priceQuote(q).base.net).toBe(60);
  delete l.rate.driverPrice;
  expect(priceQuote(q).provisional).toBe(true);
  l.rate.periods = [{ from: q.start, to: q.start, price: 20, driverPrice: 4 }];
  expect(priceQuote(q).base.net).toBe(64);
});
test("Protection automatique · validité, dérogation, alerte et taux zéro", () => {
  for (const kind of ["Autre", "Transport"]) {
    const r = rate(kind, "Forfait", 100, {
      from: "2026-01-01",
      to: "2026-12-31",
    });
    const q = one(r, { protections });
    const prices = () =>
      [2026, 2027, 2028, 2029].map(
        (y) => priceQuote({ ...q, start: y + "-01-10" }).base.net,
      );
    expect(prices()).toEqual(
      kind === "Transport" ? [100, 108, 108, 108] : [100, 110, 120, 120],
    );
    const future = priceQuote({ ...q, start: "2029-01-10" });
    expect(future.warnings.join()).toContain("N+2");
    expect(future.provisional).toBe(false);
    r.ownProtection = "Oui";
    r.protections = { next: 5, second: 12, transport: 0 };
    expect(prices()).toEqual(
      kind === "Transport" ? [100, 100, 100, 100] : [100, 105, 112, 112],
    );
    r.ownProtection = "Non";
    r.alreadyProtected = "Oui";
    expect(prices()).toEqual([100, 100, 100, 100]);
    r.alreadyProtected = "Non";
    r.to = "2027-01-01";
    expect(priceQuote(q).provisional).toBe(true);
  }
});
test("Frais distincts · décision invalidée par changement de quantité", () => {
  const q = reference();
  q.feeLines = [{ fees: 21, label: "Second" }];
  const result = priceQuote(q);
  expect(result.provisional).toBe(true);
  expect(feeRows({ ...q, result }, []).filter((x) => x.alert)).toHaveLength(2);
  q.feeApproval = result.feeSignatures;
  expect(priceQuote(q).base.fees).toBe(42);
  expect(priceQuote(q).provisional).toBe(false);
  q.adults = 3;
  q.double = 0;
  expect(priceQuote(q).provisional).toBe(true);
  q.feeLines[0].feeMode = "Personne";
  expect(priceQuote(q).duplicateFees).toBe(false);
  q.feeLines = [];
  expect(priceQuote(q).base.fees).toBe(21);
});
test("Cost Sheet · dates, numéro et taux croisé", () => {
  const q = {
    ...reference(),
    firstDay: 0,
    seasonFrom: "2027-05-01",
    seasonTo: "2027-05-31",
    displayFrom: "2027-05-05",
    displayTo: "2027-05-25",
    patterns: [{ adults: 1 }],
    referenceCurrency: "USD",
    usdPresentation: 1.25,
    outputCurrency: "MGA",
    presentation: 5000,
    protections,
  };
  const html = costSheet(q, 2, "2027-01-01", 1);
  for (const x of [
    "1st day</dt><dd>0",
    "2027-05-01 – 2027-05-31",
    "2027-05-05 – 2027-05-25",
    "2 · Variante 1",
    "4000",
    "N+2 (%)</dt><dd>20",
  ])
    expect(html).toContain(x);
  expect(html).not.toContain("Témoin");
  const missing = { ...q, usdPresentation: undefined };
  expect(priceQuote(missing).warnings.join()).toContain(
    "Cours de référence manquant",
  );
  expect(costSheet(missing, 2, "2027-01-01")).toContain("Cours manquant");
  expect(() => priceQuote({ ...q, displayTo: "" })).toThrow();
});
async function database(fn) {
  const db = await connect();
  try {
    await init(db, "demo", true);
    const call = (input, admin = false) =>
      db.tx((t) => run(t, "demo", input, admin));
    await fn(call, (await call()).clients[0].id);
  } finally {
    await db.close();
  }
}
test("OPS · refus sans écriture, départ isolé, correction idempotente", () =>
  database(async (call, client) => {
    const code = await saveReference(call, client);
    const original = (await call({ op: "history", code }))[0].data;
    let v = 1;
    const ops = (start) => call({ op: "ops", code, v, data: { start } });
    for (const change of [
      (q) => {
        car(q).leaderSeat = "Oui";
        q.leaders = 1;
        car(q).vehicles = 1;
      },
      (q) => (q.stops[0].items[6].vehicleId = "absent"),
      (q) => (q.expectedEnd = "2027-05-18"),
      (q) => (car(q).returnDays = 0),
      (q) => (car(q).costState = "À obtenir"),
    ]) {
      const data = structuredClone(original);
      data.status = "Confirmed";
      change(data);
      await call({ op: "save", code, v, data });
      v++;
      await expect(ops(data.start)).rejects.toThrow();
      expect((await call()).links).toHaveLength(0);
    }
    const data = structuredClone(original);
    runs(car(data));
    data.status = "Confirmed";
    data.departures = [
      { adults: 4, start: "2027-06-11", expectedEnd: "2027-06-20" },
    ];
    await call({ op: "save", code, v, data });
    v++;
    await expect(ops("2027-06-11")).rejects.toThrow("Retour prévu");
    const id = await ops(data.start);
    expect(await ops(data.start)).toBe(id);
    expect(
      (await call({ op: "dossier", id })).snapshot.result.lines[5].emptyKm,
    ).toBe(450);
  }));
test("Protections agence · autorisation serveur et copie recalculée", () =>
  database(async (call, client) => {
    const request = { op: "protections", data: protections, admin: true };
    await expect(call(request)).rejects.toThrow("administrateur");
    await call(request, true);
    const supplier = (await call()).suppliers[0].id;
    const id = await call({
      op: "put",
      table: "contracts",
      data: rate("Autre", "Forfait", 100, {
        supplier,
        to: "2026-12-31",
        from: "2026-01-01",
      }),
    });
    const data = {
      ...blank,
      client,
      stops: [stop("A", 1, 0, [id])],
      protections: { next: 99 },
    };
    const code = await call({ op: "save", data });
    await call({ ...request, data: { ...protections, next: 15 } }, true);
    const [row] = await call({ op: "history", code });
    expect(row.data.result.base.net).toBe(110);
    const copy = await call({
      op: "save",
      copyFrom: { code, v: 1 },
      data: row.data,
    });
    expect(
      (await call({ op: "history", code: copy }))[0].data.result.base.net,
    ).toBe(115);
  }));
