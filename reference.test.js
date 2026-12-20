import { expect, test } from "bun:test";
import { rate, reference, saveReference } from "./reference.js";
import { priceQuote } from "./scenarios.js";
import { blank, stop } from "./demo.js";
import { cents, shortest, fastest } from "./calc.js";
import { connect, init, run } from "./db.js";
import { costSheet } from "./cost-sheet.js";
import { serviceRows } from "./reports.js";
import { presentation } from "./output.js";
export async function database(fn) {
  const db = await connect();
  try {
    await init(db, "demo", true);
    const call = (input) => db.tx((t) => run(t, "demo", input));
    const data = await call();
    await fn(call, data);
  } finally {
    await db.close();
  }
}
const trip = (items, extra = {}) => ({
  ...blank,
  fees: 0,
  markup: 0,
  stops: [
    { ...stop("A", 1), items: items.map((r) => ({ rate: r, count: 1 })) },
  ],
  ...extra,
});
test("Circuit témoin · sauvegarde, duplication et prix par rubrique", () =>
  database(async (call, db) => {
    const code = await saveReference(call, db.clients[0].id);
    const read = async (n) => (await call({ op: "history", code: n }))[0].data;
    const original = await read(code);
    const r = original.result;
    expect(r.warnings).toEqual([]);
    for (const [key, value] of Object.entries({
      Hébergement: 480,
      Services: 86,
      Transport: 473,
    }))
      expect({ [key]: r.sections[key] }).toEqual({ [key]: value });
    expect(r.base).toMatchObject({ net: 1039, fees: 21, sale: 1060, pp: 265 });
    expect(priceQuote({ ...original, fees: 0 }).base.pp).toBe(259.75);
    const copy = structuredClone(original);
    copy.stops[2].km = 140;
    const next = await read(await call({ op: "save", data: copy }));
    expect(next.result.sections.Transport).toBe(483);
    expect(next.result.base).toMatchObject({
      net: 1049,
      sale: 1070,
      pp: 267.5,
    });
    expect(await read(code)).toEqual(original);
  }));
test("Minimum journalier avant chauffeur et retour à vide distinct", () => {
  const q = reference(),
    l = q.stops[0].items[5];
  const total = () => priceQuote(q).lines[5].total;
  expect(total()).toBe(465);
  l.returnDays = 3;
  expect(total()).toBe(525);
  l.returnMode = "Forfait";
  l.returnFixed = 230;
  expect(total()).toBe(495);
  l.returnMode = "Aucun";
  expect(total()).toBe(265);
  l.vehicles = 2;
  expect(total()).toBe(530);
  l.vehicles = 1;
  q.stops[0].km = 0;
  expect(total()).toBe(265);
  delete q.stops[0].km;
  expect(total).toThrow("Distance absente");
  q.stops[0].km = 20;
  l.returnMode = "Contrat";
  l.returnDestination = "";
  expect(priceQuote(q).provisional).toBe(true);
});
test("Chauffeur · ventilation, changement du nombre de voyageurs et retrait", () => {
  const q = trip(
    [
      rate("Transport", "Véhicule / jour", 110),
      rate("Excursion", "Personne", 12),
      rate("Repas", "Personne", 8),
    ],
    { adults: 3 },
  );
  const items = q.stops[0].items;
  Object.assign(items[2], { beneficiary: "Chauffeur", driverCount: 1 });
  expect(priceQuote(q).sections).toMatchObject({
    Services: 36,
    Transport: 118,
  });
  expect(priceQuote(q).base.net).toBe(154);
  q.adults = 4;
  expect(priceQuote(q).base.net).toBe(166);
  items[2].beneficiary = "Mixte";
  expect(priceQuote(q).sections).toMatchObject({
    Services: 80,
    Transport: 118,
  });
  items.pop();
  expect(priceQuote(q).base.net).toBe(158);
  expect(priceQuote(q).base.net).toBe(158);
});
test("Protection explicite par ligne, indépendante de la marge à zéro", () => {
  const q = trip(
    [rate("Autre", "Forfait", 100), rate("Autre", "Forfait", 100)],
    { markup: 25, protection: 0 },
  );
  for (const x of q.stops[0].items)
    Object.assign(x, { customMarkup: "Oui", lineMarkup: 0 });
  const line = q.stops[0].items[0];
  Object.assign(line, {
    protect: "Oui",
    protectionAmount: 5,
    protectionSource: "Montant confirmé",
    protectionProof: "Cas synthétique",
  });
  expect(priceQuote(q).base.sale).toBe(200);
  q.protection = 5;
  line.protectionProof = "";
  expect(priceQuote(q).provisional).toBe(true);
  expect(priceQuote(q).base.sale).toBe(200);
  line.protectionProof = "Témoin";
  expect(priceQuote(q).lines.map((x) => x.total)).toEqual([105, 100]);
  expect(priceQuote(q).base.sale).toBe(205);
  line.protectionSource = "Déjà protégé";
  expect(priceQuote(q).base.sale).toBe(200);
});
test("Vol gratuit, manquant ou exclu · qualification explicite", () => {
  const q = trip(
    [1, 2, 3]
      .map(() => rate("Vol", "Forfait", 0))
      .concat(rate("Autre", "Forfait", 50)),
  );
  const [a, b, c] = q.stops[0].items;
  a.costState = "Gratuit";
  b.costState = "À obtenir";
  c.costState = "Exclu";
  const result = priceQuote(q);
  expect(result.warnings).toHaveLength(1);
  expect(result.base.net).toBe(50);
  expect(
    serviceRows({ ...q, result }, { contracts: [], suppliers: [] })[1].alert,
  ).toContain("Prix manquant");
  b.costState = "Tarif renseigné";
  b.rate.price = 90;
  expect(priceQuote(q).base.net).toBe(140);
  expect(priceQuote(q).warnings).toHaveLength(0);
});
test("Cost Sheet · seuls les champs autorisés de la version et du scénario", () => {
  const q = reference();
  q.patterns = [{ adults: 1, single: 1 }];
  q.validUntil = "2027-06-11";
  const render = () => costSheet(q, 2, "2027-05-04", 1, "2027-05-05");
  const before = render();
  q.stops[0].items[0].rate.name = "TEST_DETAIL_INTERDIT";
  expect(render()).toBe(before);
  expect(before).not.toMatch(
    /TEST_DETAIL_INTERDIT|Transport|Frais|Vente|Accommodation/,
  );
  expect(before).toContain("2027-06-11");
  expect(before).toContain("Variante 1");
  expect(before).toContain("Single</dt><dd>1");
});
test("Précision des tarifs source · aucun arrondi unitaire", () =>
  database(async (call, db) => {
    const items = [];
    for (const r of [
      rate("Autre", "Personne", 10.004),
      rate("Transport", "Kilomètre", 0.2345),
    ]) {
      const id = await call({
        op: "put",
        table: "contracts",
        data: { ...r, supplier: db.suppliers[0].id },
      });
      items.push({ id, count: 1 });
    }
    const code = await call({
      op: "save",
      data: {
        ...blank,
        client: db.clients[0].id,
        adults: 3,
        stops: [{ ...stop("A", 1, 120), items }],
      },
    });
    const [row] = await call({ op: "history", code });
    expect(row.data.result.lines.map((l) => l.total)).toEqual([30.01, 28.14]);
    expect(row.data.stops[0].items.map((l) => l.rate.price)).toEqual([
      10.004, 0.2345,
    ]);
    expect(cents(1.005)).toBe(1.01);
    expect(cents(-1.005)).toBe(-1.01);
    expect(cents(10.004) * 3).toBe(30);
  }));
test("Duo · deux nuits, deux routes dans chaque sens", () => {
  const routes = [
    { origin: "A", destination: "B", km: 80, minutes: 180, reverse: "Oui" },
    { origin: "A", destination: "B", km: 100, minutes: 120, reverse: "Oui" },
  ];
  for (const [a, b] of [
    ["A", "B"],
    ["B", "A"],
  ]) {
    expect(shortest(routes, a, b).km).toBe(80);
    expect(fastest(routes, a, b).km).toBe(100);
  }
  const q = trip(
    [rate("Hébergement", "Chambre", 80), rate("Transport", "Kilomètre", 0.5)],
    { adults: 2, double: 1 },
  );
  Object.assign(q.stops[0], { nights: 2, km: 80 });
  expect(priceQuote(q).lines.map((l) => l.total)).toEqual([160, 40]);
  expect(priceQuote(q).base.pp).toBe(100);
});
test("Famille · les deux bornes de la règle sont incluses", () => {
  const q = trip(
    [
      rate("Hébergement", "Personne / nuit", 40, {
        childRules: [
          {
            minAge: 3,
            maxAge: 12,
            sharing: "Avec adulte",
            method: "Réduction %",
            value: 50,
          },
        ],
      }),
    ],
    {
      adults: 2,
      minors: [3, 12].map((age) => ({ age, sharing: "Avec adulte" })),
    },
  );
  expect(priceQuote(q).lines[0].total).toBe(120);
  expect(priceQuote(q).base.pp).toBe(30);
  q.minors.forEach((m) => (m.sharing = "Chambre propre"));
  expect(priceQuote(q).lines[0].total).toBe(160);
  expect(priceQuote(q).base.pp).toBe(40);
});
test("Douze voyageurs · gratuité guide et minimum véhicule", () => {
  const q = trip(
    [
      rate("Hébergement", "Personne / nuit", 40, {
        driver: 10,
        localGuide: 20,
      }),
      rate("Transport", "Kilomètre", 1, {
        capacity: 12,
        dailyMinimum: 75,
        driverDaily: 10,
        driverMode: "Chauffeur en supplément",
      }),
    ],
    {
      adults: 12,
      double: 6,
      guide: "Avec guide",
      localGuides: 1,
      focTarget: "Guide",
      focEvery: 12,
    },
  );
  q.stops[0].items[0].drivers = 1;
  q.stops[0].items[1].includeDriver = "Oui";
  expect(priceQuote(q).lines.map((l) => l.total)).toEqual([490, 85]);
  expect(priceQuote(q).guided.pp).toBe(47.92);
});
test("Intersaison · une nuit à 10 %, trois à 20 %", () => {
  const q = trip([rate("Hébergement", "Personne / nuit", 25)], {
    seasonMode: "Prorata",
    seasonCalendar: [
      { from: blank.start, to: blank.start, markup: 10 },
      { from: "2027-05-13", to: "2027-05-15", markup: 20 },
    ],
  });
  q.stops[0].nights = 4;
  expect(priceQuote(q).lines[0].total).toBe(400);
  expect(priceQuote(q).effectiveMarkup).toBe(17.5);
  expect(priceQuote(q).base.pp).toBe(117.5);
});
test("Vol USD et hôtel MGA · conversion unique et frais EUR", () => {
  const q = trip(
    [
      rate("Vol", "Personne", 125, { currency: "USD" }),
      rate("Hébergement", "Chambre", 500000, { currency: "MGA" }),
    ],
    { fx: 5000, usdFx: 1.25, fees: 5, double: 2 },
  );
  const r = priceQuote(q);
  expect(r.lines.map((l) => l.total)).toEqual([400, 200]);
  expect(r.base.pp).toBe(151.25);
});
test("GBP · cours datés et versions figées", () =>
  database(async (call, db) => {
    const currency = {
      category: "currencies",
      iso: "GBP",
      name: "Livre",
      digits: 2,
      history: [
        { when: "2026-01-01", cost: 0.8, voucher: 0.9, presentation: 0.85 },
      ],
    };
    const put = (data, id) => call({ op: "put", table: "catalog", data, id });
    const key = await put(currency);
    await expect(put({ ...currency, iso: "gbp" })).rejects.toThrow();
    const id = await call({
      op: "put",
      table: "contracts",
      data: {
        ...rate("Vol", "Forfait", 80, { currency: "GBP" }),
        supplier: db.suppliers[0].id,
      },
    });
    const data = {
      ...blank,
      client: db.clients[0].id,
      stops: [stop("A", 1, 0, [id])],
      outputCurrency: "GBP",
      fees: 0,
      markup: 0,
    };
    await expect(
      call({ op: "save", data: { ...data, fxDate: "2025-01-01" } }),
    ).rejects.toThrow("Cours");
    const code = await call({ op: "save", data });
    currency.history[0].cost = 1;
    await put(currency, key);
    const [row] = await call({ op: "history", code });
    expect(row.data.result.base.net).toBe(100);
    expect(row.data.rates.GBP.voucher).toBe(0.9);
    expect(presentation(row.data, row.data.result, 1)).toContain("£");
    const copy = await call({
      op: "save",
      copyFrom: { code, v: 1 },
      data: structuredClone(row.data),
    });
    const [second] = await call({ op: "history", code: copy });
    expect(second.data.result.base.net).toBe(100);
    expect(second.data.reference).not.toBe(row.data.reference);
    await expect(
      call({ op: "delete", table: "catalog", id: key }),
    ).rejects.toThrow();
  }));
import { directoryRows, csv } from "./catalog-extra.js";
import { rtf } from "./output.js";
test("Deux Port · renommage des seuls liens et préservation de la version", () =>
  database(async (call, db) => {
    const put = (data, id) => call({ op: "put", table: "catalog", data, id });
    const p = { name: "Port", category: "places", region: "Nord" };
    const first = await put(p),
      second = await put({ ...p, region: "Sud" });
    await call({
      op: "put",
      table: "suppliers",
      data: { name: "Agence", locationPreset: first },
    });
    for (const [originId, destination, km] of [
      [first, "A", 30],
      [first, "B", 20],
      [second, "C", 12],
    ])
      await put({
        category: "distances",
        originId,
        destination,
        name: destination,
        km,
        minutes: 60,
        reverse: "Oui",
      });
    await put({
      name: "Libre",
      category: "legs",
      origin: "Port",
      description: "Port",
    });
    const q = structuredClone(db.versions[0].data);
    q.stops[0].name = "Port";
    q.status = "Confirmed";
    const code = await call({ op: "save", data: q });
    const before = await call({ op: "history", code });
    const routes = (x) => x.catalog.filter((c) => c.category === "distances");
    expect(shortest(routes(await call()), "A", "C")).toBeUndefined();
    await put({ ...p, name: "Nouveau Port" }, first);
    const updated = await call();
    expect(updated.suppliers.find((x) => x.name === "Agence").place).toBe(
      "Nouveau Port",
    );
    expect(updated.catalog.find((x) => x.id === second).name).toBe("Port");
    expect(updated.catalog.find((x) => x.name === "Libre").origin).toBe("Port");
    for (const [a, b] of [
      ["A", "B"],
      ["B", "A"],
    ])
      expect(shortest(routes(updated), a, b)).toMatchObject({
        km: 50,
        minutes: 120,
        path: [a, "Nouveau Port", b],
      });
    expect(await call({ op: "history", code })).toEqual(before);
  }));
test("États fournisseurs · deux contacts, filtre, contrats expirés et CSV", () => {
  const a = {
      id: "A",
      name: "Séjour",
      contact: "Zoé",
      contacts: [{ person: "=Nom" }],
    },
    rows = [a, { id: "B", name: "Bus" }, { id: "C", name: "Camp" }];
  const contracts = [
    { supplier: "A", to: "2099-01-01" },
    { supplier: "C", to: "2001-01-01" },
  ];
  const report = (mode, selected = rows) =>
    directoryRows(selected, mode, contracts);
  expect(report("contacts")).toHaveLength(2);
  expect(report("expired").map((x) => x[0])).toEqual(["Camp"]);
  expect(report("without").map((x) => x[0])).toEqual(["Bus"]);
  expect(report("without", [a])).toEqual([]);
  expect(csv(report("contacts", [a])).split("\r\n")).toEqual([
    '\ufeff"Séjour";"Zoé";"";"";""',
    '"Séjour";"\'=Nom";"";"";""',
  ]);
});
test("Photothèque · deux fiches, deux devis, ordre et copies figées", () =>
  database(async (call, db) => {
    const photo = "data:image/jpeg;base64,/9j/2Q==";
    const put = (data, id, table = "catalog") =>
      call({ op: "put", table, data, id });
    const picture = await put({ category: "pictures", name: "Port", photo });
    const other = await put({
      category: "pictures",
      name: "Mer",
      photo: "data:image/jpeg;base64,/9j/AP/Z",
    });
    await put({ category: "pictures", name: "Absent" });
    await put({ category: "pictures", name: "Libre", photo });
    const ids = db.versions[0].data.stops.flatMap((s) =>
      s.items.map((l) => l.id),
    );
    const contracts = db.contracts
      .filter((c) => ids.includes(c.id))
      .slice(0, 2);
    const link = (c, gallery) => put({ ...c, gallery }, c.id, "contracts");
    for (const c of contracts)
      await link(c, [
        { picture, rank: 2, caption: "Port du soir" },
        { picture: other, rank: 1, caption: "Mer bleue" },
      ]);
    const live = await call();
    expect(live.catalog.find((x) => x.id === picture).uses).toHaveLength(2);
    expect(live.catalog.find((x) => x.name === "Absent").health).toBe(
      "Fichier absent",
    );
    expect(live.catalog.find((x) => x.name === "Libre").health).toBe(
      "Orpheline",
    );
    const codes = [];
    for (let i = 0; i < 2; i++) {
      const data = structuredClone(db.versions[0].data);
      for (const s of data.stops) for (const l of s.items) delete l.rate;
      data.outputLayout = [{ key: "photos", visible: true }];
      data.outputPhotos = "4";
      codes.push(await call({ op: "save", data }));
    }
    await link(contracts[0], []);
    await expect(
      call({ op: "delete", table: "catalog", id: picture }),
    ).rejects.toThrow("Détachez");
    expect(
      (await call()).catalog.find((x) => x.id === picture).uses,
    ).toHaveLength(1);
    await expect(
      put({ category: "pictures", name: "Port" }, picture),
    ).rejects.toThrow("détachez");
    await put(
      {
        category: "pictures",
        name: "Port",
        photo: "data:image/jpeg;base64,/9j/AP/Z",
      },
      picture,
    );
    for (const code of codes) {
      const [{ data }] = await call({ op: "history", code });
      const html = presentation(data, data.result);
      expect(html).toContain(photo);
      expect(html.indexOf("Mer bleue")).toBeGreaterThan(-1);
      expect(html.indexOf("Port du soir")).toBeGreaterThan(
        html.indexOf("Mer bleue"),
      );
      expect(rtf(data, data.result)).toContain("Port du soir");
      expect(
        presentation({ ...data, outputModel: "Devis détaillé" }, data.result),
      ).toContain("Port du soir");
    }
  }));
test("Arrondir après les journées et avant la somme des lignes", () => {
  const r = rate("Hébergement", "Personne / nuit", 10.004);
  const q = trip([r, r], { adults: 1 });
  q.stops[0].nights = 3;
  const result = priceQuote(q);
  expect(result.lines.map((x) => x.total)).toEqual([30.01, 30.01]);
  expect(result.sections.Hébergement).toBe(60.02);
  expect(result.base.net).toBe(60.02);
  expect(cents(10.004 * 6)).toBe(60.02);
  q.stops[0].nights = 1;
  expect(priceQuote(q).base.net).toBe(20);
  expect(cents(10.004 * 2)).toBe(20.01);
});
test("Tarifs à obtenir · duplication, statut, protection et contrôle OPS", () =>
  database(async (call, db) => {
    const code = await saveReference(call, db.clients[0].id);
    const read = async (n) => (await call({ op: "history", code: n }))[0].data;
    const data = await read(code);
    data.status = "Confirmed";
    data.markup = 20;
    data.protection = 5;
    const items = data.stops.flatMap((s) => s.items);
    for (const x of items)
      Object.assign(x, { customMarkup: "Oui", lineMarkup: 0 });
    Object.assign(items[1], {
      protect: "Oui",
      protectionAmount: 5,
      protectionSource: "Montant confirmé",
      protectionProof: "Cas synthétique",
    });
    Object.assign(items[2], {
      costState: "À obtenir",
      freeReason: "En attente",
    });
    await call({ op: "save", code, v: 1, data });
    const copy = await read(
      await call({
        op: "save",
        data: await read(code),
        copyFrom: { code, v: 2 },
      }),
    );
    expect(copy.result.base).toMatchObject({
      net: 1020,
      margin: 0,
      sale: 1041,
    });
    expect(copy.result.provisional).toBe(true);
    expect(copy.stops[0].items[1].protect).toBe("Oui");
    expect(copy.stops[0].items[2].freeReason).toBe("En attente");
    await expect(
      call({ op: "ops", code, v: 2, data: { start: data.start } }),
    ).rejects.toThrow("provisoire");
  }));
test("Chauffeur · rattachement ambigu et véhicule supprimé", () => {
  const q = reference(),
    items = q.stops[0].items,
    meal = items[6];
  meal.vehicleId = "auto";
  expect(priceQuote(q).warnings.join()).toContain("Affectation chauffeur");
  meal.vehicleId = "circuit";
  expect(priceQuote(q).warnings).toHaveLength(0);
  items.splice(5, 1);
  expect(priceQuote(q).warnings.join()).toContain("Affectation chauffeur");
});

test("Reprise des photos historiques · liens distincts, fichier unique et migration rejouable", async () => {
  const db = await connect();
  try {
    await init(db, "demo", true);
    const read = () => db.tx((t) => run(t, "demo"));
    const before = await read();
    const photo = "data:image/jpeg;base64,/9j/2Q==";
    await db.tx(async (t) => {
      for (const category of ["content", "legs"])
        await t(
          "insert into catalog values($1,$2,$3,$4::jsonb)",
          "demo",
          crypto.randomUUID(),
          category,
          JSON.stringify({
            name: category,
            photo,
            photoCaption: category,
            category,
          }),
        );
      await t(
        "update contracts set data=data || $3::jsonb where agency=$1 and id=$2",
        "demo",
        before.contracts[0].id,
        JSON.stringify({ photo, photoCaption: "Contrat" }),
      );
    });
    await init(db, "demo", true);
    await init(db, "demo", true);
    const after = await read();
    const files = after.catalog.filter((x) => x.category === "pictures");
    expect(files).toHaveLength(1);
    expect(files[0].uses).toHaveLength(3);
    expect(
      after.contracts.find((x) => x.id === before.contracts[0].id).gallery[0],
    ).toMatchObject({ photo, photoCaption: "Contrat" });
    expect(after.versions).toEqual(before.versions);
  } finally {
    await db.close();
  }
});
