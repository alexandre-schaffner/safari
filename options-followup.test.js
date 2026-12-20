import { test, expect } from "bun:test";
import { connect, init, run } from "./db.js";
import { blank, stop } from "./demo.js";
import { rate, reference } from "./reference.js";
import { priceQuote } from "./scenarios.js";
import { presentation, rtf } from "./output.js";
import { costSheet } from "./cost-sheet.js";
import {
  roomPlan,
  roomIssues,
  fillRooms,
  compareOptions,
  summaryOf,
  selectedStops,
} from "./trip-options.js";
import { departure, opsProblems } from "./departures.js";

test("Deux doubles · permutation manuelle, partage enfant et single guide", () => {
  const q = {
    ...reference(),
    guide: "Avec guide",
    localGuides: 1,
    guideSingle: "Oui",
    minors: [{ age: 6, sharing: "Avec adulte" }],
  };
  const plan = roomPlan(q, q.start);
  const rows = fillRooms(plan);
  expect(rows.map((p) => p.room)).toEqual(["1", "1", "2", "2", "1", "3"]);
  rows.forEach((p, i) => (p.firstName = "ABCDEF"[i]));
  rows[2].room = "1";
  expect(roomIssues(plan, rows).join()).toContain("Capacité");
  rows[1].room = "2";
  expect(roomIssues(plan, rows)).toEqual([]);
  expect(fillRooms(plan, rows)).toEqual(rows);
  rows[4].room = "3";
  expect(roomIssues(plan, rows).join()).toContain("sans adulte");
  expect(roomIssues(plan, [...rows, rows[0]]).join()).toContain("double");
  expect(roomIssues(plan, rows.slice(1)).join()).toContain("non affectée");
});
test("Dérogation par départ · gratuit motivé, provisoire et tarif principal", () => {
  const q = reference(),
    l = q.stops[0].items[3];
  const dates = ["2027-06-11", "2027-06-21"];
  q.departures = dates.map((start) => ({ start, adults: 4 }));
  l.byDeparture = [
    { start: dates[0], costState: "Gratuit", freeReason: "Invités" },
    { start: dates[1], costState: "À obtenir" },
  ];
  expect(departure(q, q.start).result.lines[3].total).toBe(20);
  expect(departure(q, dates[0]).result.lines[3].total).toBe(0);
  expect(opsProblems(departure(q, dates[0]))).toEqual([]);
  expect(opsProblems(departure(q, dates[1]))[0].message).toContain(
    "provisoire",
  );
  expect(l.costState).toBeUndefined();
  l.byDeparture.push(l.byDeparture[0]);
  expect(() => priceQuote(q)).toThrow("double");
});
test("Cinq transports exclusifs, aucune superposition ou addition", () => {
  const q = reference(),
    items = q.stops[0].items,
    baseline = priceQuote(q).base.sale;
  const car = items[5];
  items[6].vehicleId = "auto";
  items.splice(
    5,
    1,
    ...["1", "2", "3", "4", "5"].map((transportOption) => ({
      ...car,
      transportOption,
      lineId: "car" + transportOption,
    })),
  );
  for (const transportChoice of ["1", "2", "3", "4", "5"]) {
    q.transportChoice = transportChoice;
    const result = priceQuote(q);
    expect(result.base.sale).toBe(baseline);
    expect(result.warnings.join()).not.toContain("chevauche");
    expect(
      selectedStops(q, q.start, true)[0]
        .items.filter((l) => l.transportOption)
        .map((l) => l.lineId),
    ).toEqual(["car" + transportChoice]);
  }
});
test("Prix non comparables · devise, effectif, provisoire", () => {
  const q = reference(),
    result = priceQuote(q),
    s = summaryOf(1, 1, { ...q, result });
  for (const [changes, reason] of [
    [{ currency: "USD" }, "Devises"],
    [{ people: 2 }, "Effectifs"],
    [{ provisional: true }, "provisoire"],
  ]) {
    const [x] = compareOptions(
      { ...q, options: [{ snapshot: { ...s, ...changes } }] },
      result,
    );
    expect(x.diff).toBeNull();
    expect(x.reason).toContain(reason);
  }
});
test("Versions liées, galerie locale, répartition et dossier isolés", async () => {
  const db = await connect();
  try {
    await init(db, "demo", true);
    await init(db, "other", true);
    const call = (input, a = "demo") => db.tx((t) => run(t, a, input));
    const initial = await call(),
      client = initial.clients[0].id,
      supplier = initial.suppliers[0].id;
    const put = (table, data, id) => call({ op: "put", table, data, id });
    const history = (code) => call({ op: "history", code });
    const latest = async (code) => (await history(code))[0].data;
    const save = (data, code, v) => call({ op: "save", data, code, v });
    const pic = (name, photo, id) =>
      put("catalog", { name, category: "pictures", photo }, id);
    const first = "data:image/jpeg;base64,/9j/2Q==",
      second = "data:image/jpeg;base64,/9j/AP/Z";
    const gallery = [
      { picture: await pic("Port", first), rank: 1, caption: "Port bleu" },
      { picture: await pic("Mer", second), rank: 2, caption: "Mer verte" },
    ];
    const service = async (price) =>
      put(
        "contracts",
        rate("Autre", "Forfait", price, {
          supplier,
          name: "Forfait " + price,
          gallery,
        }),
      );
    const ids = await Promise.all([1000, 1120, 960].map(service));
    const quote = (i) => ({
      ...blank,
      fees: 0,
      markup: 0,
      client,
      stops: [stop("A", 1, 0, [ids[i]])],
      double: 2,
      outputLayout: [{ key: "photos", visible: true }],
      outputPhotos: "2",
    });
    const a = quote(0),
      b = quote(1);
    b.stops[0].items[0].gallery = gallery.map((x) => ({
      ...x,
      rank: 3 - x.rank,
      caption: x.caption + " locale",
    }));
    const start = "2027-06-11";
    a.departures = [{ adults: 2, double: 1, start }];
    a.patterns = [{ adults: 1, single: 1, patternId: "solo" }];
    a.rooming = {};
    for (const key of [a.start, start, "solo"])
      a.rooming[key] = fillRooms(roomPlan(a, key)).map((p, i) => ({
        ...p,
        lastName: "Fictif" + key + i,
      }));
    a.rooming[a.start][1].room = "2";
    a.rooming[a.start][2].room = "1";
    const A = await save(a),
      B = await save(b),
      C = await save(quote(2));
    const render = (q) => presentation(q, q.result, 1);
    const original = await latest(A),
      linked = await latest(B);
    expect(render(original)).toMatch(/Port bleu.*Mer verte/s);
    expect(render(linked)).toMatch(/Mer verte locale.*Port bleu locale/s);
    expect(
      fillRooms(roomPlan(original, a.start), original.rooming[a.start]),
    ).toEqual(a.rooming[a.start]);
    const link = (code, rank) => ({
      key: code + "/1",
      rank,
      title: "Autre circuit",
      photos: "Oui",
      services: "Oui",
    });
    const links = [link(B, 2), link(C, 1)];
    const update = (options) => save({ ...original, options }, A, 1);
    await expect(update([link(A, 1)])).rejects.toThrow("Cycle");
    await expect(update([links[0], links[0]])).rejects.toThrow("double");
    const other = await call(undefined, "other");
    await expect(
      call(
        {
          op: "save",
          data: {
            ...blank,
            client: other.clients[0].id,
            stops: [stop("A", 1, 0, [other.contracts[0].id])],
            options: [link(B, 1)],
          },
        },
        "other",
      ),
    ).rejects.toThrow("inaccessible");
    await update(links);
    const current = await latest(A);
    const diffs = (q) => compareOptions(q, q.result).map((x) => x.diff);
    expect(diffs(current)).toEqual([-40, 120]);
    await expect(
      save({ ...linked, options: [{ key: A + "/2" }] }, B, 1),
    ).rejects.toThrow("Cycle");
    await pic("Port", second, gallery[0].picture);
    linked.stops[0].items[0].count = 2;
    await save(linked, B, 1);
    current.stops[0].items[0].gallery = [];
    current.rooming[a.start][0].lastName = "Nouveau";
    current.status = "Confirmed";
    current.options = [links[0]];
    current.optionsTitle = "Options publiques";
    await save(current, A, 2);
    const saved = await latest(A);
    expect(diffs(saved)).toEqual([120]);
    expect(render(saved)).toContain("+120 EUR");
    expect(render(saved)).toMatch(/Mer verte locale.*Port bleu locale/s);
    expect(render({ ...saved, noPrice: "Oui" })).not.toContain("+120 EUR");
    expect(render({ ...saved, options: [] })).not.toContain("base64");
    const copy = await call({
      op: "save",
      copyFrom: { code: A, v: 3 },
      data: { ...saved, rooming: {} },
    });
    expect((await latest(copy)).rooming).toEqual({});
    expect(render(saved)).toContain(first);
    expect(rtf(saved, saved.result, 3)).toContain("Options publiques");
    expect(costSheet(saved, 3, true)).not.toMatch(
      /Fictif|Options publiques|Mer verte|base64/,
    );
    expect((await latest(C)).result.base.sale).toBe(960);
    expect((await history(A)).find((x) => x.v === 1).data).toEqual(original);
    const id = await call({ op: "ops", code: A, v: 3, data: { start } });
    const { snapshot } = await call({ op: "dossier", id });
    expect(snapshot.rooming).toEqual({ [start]: a.rooming[start] });
    expect(snapshot.options).toBeUndefined();
  } finally {
    await db.close();
  }
});
