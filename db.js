import { renew } from "./renew.js";
import { validateFinanceRecord } from "./finance.js";
import { validateGraph, validatePeriods, linkedIds } from "./services.js";
import { priceQuote } from "./scenarios.js";
import { calculate, check, number } from "./calc.js";
import { client, sample, blank, stop } from "./demo.js";
export async function connect(url, path) {
  if (url) {
    const sql = (await import("postgres")).default(url);
    return {
      exec: (s) => sql.unsafe(s),
      tx: (f) => sql.begin((t) => f((s, ...a) => t.unsafe(s, a))),
    };
  }
  const db = new (await import("@electric-sql/pglite")).PGlite(path);
  return {
    exec: (s) => db.exec(s),
    tx: (f) =>
      db.transaction((t) => f(async (s, ...a) => (await t.query(s, a)).rows)),
    close: () => db.close(),
  };
}
const label = (x) =>
  check(typeof x === "string" && x.trim(), "Nom obligatoire.");
export async function run(
  t,
  a,
  { op = "read", table, id, data, code, v } = {},
) {
  const query = (s, ...args) => t(s, a, ...args);
  if (op === "read") {
    let out = {};
    for (let k of ["clients", "suppliers", "contracts"])
      out[k] = (
        await query(
          "select id,data from " +
            k +
            " where agency=$1 order by data->>'name'",
        )
      ).map((r) => ({ ...r.data, id: r.id }));
    const counts = await query(
      "select client,last_quote from client_numbers where agency=$1",
    );
    out.clients.forEach(
      (c) =>
        (c.lastQuote = Math.max(
          c.lastQuote || 0,
          counts.find((x) => x.client === c.id)?.last_quote || 0,
        )),
    );
    out.catalog = (
      await query(
        "select id,kind,data from catalog where agency=$1 order by data->>'name'",
      )
    ).map((x) => ({ ...x.data, id: x.id, category: x.kind }));
    // Only the current version of each quote: older ones come from "history".
    out.versions = await query(
      "select distinct on (code) code,v,created,data from versions where agency=$1 order by code desc,v desc",
    );
    // The newest version saved under each presentation model name.
    out.layouts = await query(
      "select distinct on (trim(data->>'outputTemplate')) created,data from versions where agency=$1 and trim(coalesce(data->>'outputTemplate',''))<>'' order by trim(data->>'outputTemplate'),created desc",
    );
    return out;
  }
  if (op === "history") {
    number(code, 1, Number.MAX_SAFE_INTEGER, true);
    return query(
      "select code,v,created,data from versions where agency=$1 and code=$2 order by v desc",
      code,
    );
  }
  await query("select seq from agencies where id=$1 for update");
  if (op === "revise") {
    const { selection, options } = data;
    check(
      Array.isArray(selection) &&
        selection.length > 0 &&
        selection.length <= 500,
      "Sélectionnez entre 1 et 500 contrats.",
    );
    const copy = options.mode === "extend";
    check(
      ["extend", "currency", "increase", "sale", "net"].includes(options.mode),
      "Opération inconnue.",
    );
    const existing = new Map(
      (await query("select id,data from contracts where agency=$1")).map(
        (r) => [r.id, r.data],
      ),
    );
    const targets = new Map(
      selection.map(({ id }) => [id, copy ? crypto.randomUUID() : id]),
    );
    check(targets.size === selection.length, "Sélection en double.");
    const revised = selection.map(({ id, rev }) => {
      const source = existing.get(id);
      check(
        source && source.rev && source.rev === rev,
        "Contrat absent ou modifié. Rechargez la liste.",
      );
      const row = renew(source, options);
      delete row.id;
      row.rev = crypto.randomUUID();
      if (copy) {
        if (targets.has(row.link)) row.link = targets.get(row.link);
        for (const x of row.links || [])
          if (targets.has(x.contract)) x.contract = targets.get(x.contract);
      }
      validatePeriods(row);
      number(row.price);
      return [targets.get(id), row];
    });
    for (const [id, row] of revised) existing.set(id, row);
    validateGraph([...existing].map(([id, row]) => ({ ...row, id })));
    for (const [id, row] of revised)
      await query(
        copy
          ? "insert into contracts(agency,id,data,supplier) values($1,$2,$3::jsonb,$4)"
          : "update contracts set data=$3::jsonb where agency=$1 and id=$2 and supplier=$4",
        id,
        JSON.stringify(row),
        row.supplier,
      );
    return revised.length;
  }
  if (op === "save") {
    validateFinanceRecord(data);
    label(data.title);
    let [c] = await query(
      "select data from clients where agency=$1 and id=$2",
      data.client,
    );
    check(c, "Sélectionnez un client.");
    let previous;
    if (code) {
      [previous] = await query(
        "select data,v from versions where agency=$1 and code=$2 order by v desc limit 1",
        code,
      );
      check(
        previous && previous.v === v && previous.data.client === data.client,
        "Version dépassée ou dossier inconnu. Rechargez la page.",
      );
    } else {
      [{ seq: code }] = await query(
        "update agencies set seq=seq+1 where id=$1 returning seq",
      );
      await query("insert into quotes values($1,$2,$3)", code, data.client);
      v = 0;
    }
    if (previous) data.reference = previous.data.reference || "C" + code;
    else {
      const [seq] = await query(
        "insert into client_numbers values($1,$2,$3) on conflict(agency,client) do update set last_quote=greatest(client_numbers.last_quote+1,excluded.last_quote) returning last_quote",
        data.client,
        (c.data.lastQuote || 0) + 1,
      );
      data.reference = c.data.ref + seq.last_quote;
    }
    data.customer = c.data;
    const frozen = previous?.data.stops.flatMap((s) => s.items) || [];
    let ids = new Set();
    for (let s of data.stops) {
      label(s.name);
      for (let l of s.items) {
        let old = frozen.find(
          (o) => o.id === l.id && o.rate.rev === l.rate?.rev,
        );
        if (old) l.rate = old.rate;
        else {
          let [r] = await query(
            "select data from contracts where agency=$1 and id=$2",
            l.id,
          );
          check(
            r && (!l.rate || l.rate.rev === r.data.rev),
            "Tarif absent ou modifié. Rechargez le catalogue.",
          );
          l.rate = r.data;
        }
        ids.add(l.id);
      }
    }
    data.result = priceQuote(data);
    await query(
      "insert into versions(agency,code,v,data) values($1,$2,$3,$4::jsonb)",
      code,
      v + 1,
      JSON.stringify(data),
    );
    for (let key of ids)
      await query(
        "insert into used_rates values($1,$2,$3,$4)",
        code,
        v + 1,
        key,
      );
    return code;
  }
  if (table === "catalog") {
    if (op === "delete")
      return query("delete from catalog where agency=$1 and id=$2", id);
    check(op === "put");
    label(data.name);
    label(data.category);
    if (data.category === "exchange") validateFinanceRecord(data);
    if (data.category === "distances") {
      label(data.origin);
      label(data.destination);
      number(data.km);
    }
    if (data.category === "seasons") check(data.from <= data.to);
    if (data.category === "exchange")
      for (const k of ["fx", "presentation", "voucher"]) number(data[k], 0.01);
    const key = id || crypto.randomUUID();
    let rows = await query(
      id
        ? "update catalog set data=$4::jsonb where agency=$1 and id=$2 and kind=$3 returning id"
        : "insert into catalog values($1,$2,$3,$4::jsonb) returning id",
      key,
      data.category,
      JSON.stringify(data),
    );
    check(rows.length);
    return key;
  }
  check(["clients", "suppliers", "contracts"].includes(table));
  const contracts = async () =>
    (await query("select id,data from contracts where agency=$1")).map((x) => ({
      ...x.data,
      id: x.id,
    }));
  if (op === "delete" && table === "contracts")
    check(
      !(await contracts()).some((x) => linkedIds(x).includes(id)),
      "Contrat lié à une autre prestation.",
    );
  if (op === "delete")
    return query("delete from " + table + " where agency=$1 and id=$2", id);
  check(op === "put");
  label(data.name);
  if (table === "clients") {
    label(data.ref);
    validateFinanceRecord(data);
    number(data.lastQuote ?? 0, 0, 999999999, true);
    for (let k of ["low", "mid", "high"]) number(data[k], 0, 1000);
  }
  if (table === "contracts") {
    number(data.capacity, 1, 999, true);
    number(data.price);
    check(data.from <= data.to, "Période incorrecte.");
    validatePeriods(data);
    validateGraph([
      ...(await contracts()).filter((x) => x.id !== id),
      { ...data, id: id || "new" },
    ]);
    for (const x of data.childRules || []) check(x.minAge <= x.maxAge);
    for (const x of data.tiers || [])
      check(x.minPax <= x.maxPax && x.minStay <= x.maxStay);
    check(
      new Set((data.plans || []).map((x) => x.plan)).size ===
        (data.plans || []).length,
      "Pension en double.",
    );
    data.rev = crypto.randomUUID();
  }
  const key = id || crypto.randomUUID();
  let contract = table === "contracts";
  let rows = await query(
    (id
      ? "update " +
        table +
        " set data=$3::jsonb" +
        (contract ? ",supplier=$4" : "") +
        " where agency=$1 and id=$2"
      : "insert into " +
        table +
        " (agency,id,data" +
        (contract ? ",supplier" : "") +
        ") values($1,$2,$3::jsonb" +
        (contract ? ",$4" : "") +
        ")") + " returning id",
    key,
    JSON.stringify(data),
    ...(contract ? [data.supplier] : []),
  );
  check(rows.length);
  return key;
}
export async function init(db, a, demo) {
  await db.exec(await Bun.file("001.sql").text());
  await db.exec(await Bun.file("002.sql").text());
  await db.tx(async (t) => {
    if (
      !(
        await t(
          "insert into agencies(id) values($1) on conflict do nothing returning id",
          a,
        )
      ).length ||
      !demo
    )
      return;
    const put = (table, data) => run(t, a, { op: "put", table, data });
    let ids = [];
    for (let [name, kind, unit, capacity, price, detail] of sample) {
      const supplier = await put("suppliers", {
        name,
        kind,
        country: "Madagascar",
      });
      ids.push(
        await put("contracts", {
          name,
          kind,
          unit,
          capacity,
          price,
          detail,
          supplier,
          currency: price > 1000 ? "MGA" : "EUR",
          from: "2027-01-01",
          to: "2027-12-31",
        }),
      );
    }
    await run(t, a, {
      op: "save",
      data: {
        ...blank,
        title: "Madagascar, au fil de l’Est",
        client: await put("clients", client),
        stops: [
          stop("Antananarivo", 1, 18, [ids[0], ids[1]]),
          stop("Andasibe", 2, 145, [ids[2], ids[1], ids[3]]),
          stop("Ankanin’ny Nofy", 3, 130, [ids[4], ids[1], ids[5]]),
          stop("Antananarivo", 0, 278, [ids[1]]),
        ],
      },
    });
  });
}
