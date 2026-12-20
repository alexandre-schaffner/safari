import { resolveOptions, summaryOf } from "./trip-options.js";
import { rateKeys } from "./pricing-rules.js";
import {
  pictureIndex,
  resolveGallery,
  migratePictures,
  storeGallery,
} from "./pictures.js";
import { validPhoto } from "./catalog-extra.js";
import { resolvePlace, propagatePlace } from "./places.js";
import { originals, ratesAt } from "./currencies.js";
import { assignIds } from "./costing.js";
import { linkDeparture } from "./departures.js";
import { renew } from "./renew.js";
import { validateFinanceRecord } from "./finance.js";
import { validateGraph, validatePeriods, linkedIds } from "./services.js";
import { priceQuote } from "./scenarios.js";
import { check, number } from "./calc.js";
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
  { op = "read", table, id, data, code, v, copyFrom } = {},
  admin = false,
) {
  const query = (s, ...args) => t(s, a, ...args);
  const agencyRates = async () =>
    (await query("select protections from agencies where id=$1"))[0]
      ?.protections || {};
  function validateProtection(values) {
    for (const key of rateKeys) number(values?.[key], 0, 1000);
  }
  if (op === "protections") {
    check(admin === true, "Accès administrateur requis.");
    validateProtection(data);
    await query(
      "update agencies set protections=$2::jsonb where id=$1",
      JSON.stringify(Object.fromEntries(rateKeys.map((k) => [k, data[k]]))),
    );
    return true;
  }
  if (op === "read") {
    let out = { protections: await agencyRates() };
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
    pictureIndex(out);
    for (const row of [...out.catalog, ...out.contracts])
      resolveGallery(row, out.catalog);
    out.currencies = out.catalog.filter((x) => x.category === "currencies");
    out.catalog = out.catalog.filter((x) => x.category !== "currencies");
    // Only the current version of each quote: older ones come from "history".
    out.versions = await query(
      "select distinct on (code) code,v,created,first_value(created) over(partition by code order by v) as done,data from versions where agency=$1 order by code desc,v desc",
    );
    // The newest version saved under each presentation model name.
    out.layouts = await query(
      "select distinct on (trim(data->>'outputTemplate')) created,data from versions where agency=$1 and trim(coalesce(data->>'outputTemplate',''))<>'' order by trim(data->>'outputTemplate'),created desc",
    );
    out.links = await query(
      "select code,v,start::text as start,series,dossier,cancelled from departures where agency=$1 order by code,v,start",
    );
    out.external = (
      await query("select data from external_tours where agency=$1")
    ).map((x) => x.data);
    return out;
  }
  if (op === "dossier") {
    const [row] = await query(
      "select code,v,snapshot from departures where agency=$1 and dossier=$2",
      id,
    );
    check(row, "Dossier introuvable.");
    return row;
  }
  if (op === "seriesList") {
    const rows =
      await query(`select d.code,d.v,d.series,d.start::text as start,d.dossier,d.cancelled,
 v.data->>'client' as client,v.data->>'reference' as reference,
 v.data->>'start' as first,v.data->'result'->'days' as days,
 v.data->'result'->'people' as people,v.data->'result'->'departures' as others
 from departures d join versions v using(agency,code,v)
 where agency=$1 and d.series is not null order by d.series,d.start`);
    return rows.map(({ first, others, ...row }) => ({
      ...row,
      people:
        row.start === first
          ? row.people
          : others?.find((x) => x.start === row.start)?.people,
    }));
  }
  if (op === "statistics")
    return query(
      "select code,v,created,data->>'client' as client,data->>'hof' as hof,data->>'validUntil' as validity,data->>'status' as status from versions where agency=$1",
    );
  if (op === "optionList")
    return (
      await query(
        "select code,v,data from versions where agency=$1 order by code desc,v desc",
      )
    ).map((x) => summaryOf(x.code, x.v, x.data));
  if (op === "history") {
    number(code, 1, Number.MAX_SAFE_INTEGER, true);
    return query(
      "select code,v,created,data from versions where agency=$1 and code=$2 order by v desc",
      code,
    );
  }
  await query("select seq from agencies where id=$1 for update");
  if (op === "cancelOps") {
    check(
      (
        await query(
          "update departures set cancelled=true where agency=$1 and dossier=$2 returning dossier",
          id,
        )
      ).length,
      "Dossier inconnu.",
    );
    return id;
  }
  if (op === "external") {
    label(data.reference);
    label(data.created);
    await query(
      "insert into external_tours values($1,$2,$3,$4::jsonb)",
      data.reference.trim(),
      data.client,
      JSON.stringify(data),
    );
    return data.reference;
  }
  if (op === "ops" || op === "series")
    return linkDeparture(query, op, code, v, data);
  const currencyList = async () =>
    (
      await query(
        "select id,data from catalog where agency=$1 and kind='currencies'",
      )
    ).map((x) => ({ ...x.data, id: x.id }));
  if (op === "revise") {
    const { selection, options } = data;
    check(
      Array.isArray(selection) &&
        selection.length > 0 &&
        selection.length <= 500,
      "Sélectionnez entre 1 et 500 contrats.",
    );
    if (options.mode === "currency")
      options.codes = (await currencyList())
        .filter((c) => c.inactive !== "Oui")
        .map((c) => c.iso);
    const copy = options.mode === "extend";
    check(
      [
        "validity",
        "prolong",
        "children",
        "extend",
        "currency",
        "increase",
        "sale",
        "net",
      ].includes(options.mode),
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
      const row = renew(source, { ...options, leap: options.leap || "ask" });
      delete row.id;
      row.rev = crypto.randomUUID();
      if (copy) {
        row.sourceId = id;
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
      if (copyFrom) {
        [previous] = await query(
          "select data from versions where agency=$1 and code=$2 and v=$3",
          copyFrom.code,
          copyFrom.v,
        );
        check(previous, "Version à copier introuvable.");
      }
      [{ seq: code }] = await query(
        "update agencies set seq=seq+1 where id=$1 returning seq",
      );
      await query("insert into quotes values($1,$2,$3)", code, data.client);
      v = 0;
    }
    if (v) data.reference = previous.data.reference || "C" + code;
    else {
      const [seq] = await query(
        "insert into client_numbers values($1,$2,$3) on conflict(agency,client) do update set last_quote=greatest(client_numbers.last_quote+1,excluded.last_quote) returning last_quote",
        data.client,
        (c.data.lastQuote || 0) + 1,
      );
      data.reference = c.data.ref + seq.last_quote;
    }
    data.customer = c.data;
    data.protections =
      v && !data.refreshProtection
        ? previous.data.protections
        : await agencyRates();
    delete data.refreshProtection;

    const rates = ratesAt(await currencyList(), data.fxDate || data.start);
    if (!previous || data.fxDate !== previous.data.fxDate || data.updateRates)
      data.rates = rates;
    else data.rates = { ...rates, ...previous.data.rates };
    delete data.updateRates;

    const pictures = (
      await query(
        "select id,data from catalog where agency=$1 and kind='pictures'",
      )
    ).map((x) => ({ ...x.data, id: x.id, category: "pictures" }));
    const frozen = previous?.data.stops.flatMap((s) => s.items) || [];
    let ids = new Set();
    for (let s of data.stops) {
      label(s.name);
      if (
        s.location &&
        s.location !== "none" &&
        !previous?.data.stops.some(
          (x) =>
            x.location === s.location &&
            x.region === s.region &&
            x.country === s.country,
        )
      ) {
        const [place] = await query(
          "select data from catalog where agency=$1 and id=$2 and kind='places'",
          s.location,
        );
        s.country = place?.data.country;
        s.region = place?.data.region;
      }
      if (s.gallery)
        for (const link of s.gallery) {
          const old = previous?.data.stops
            .flatMap((x) => x.gallery || [])
            .find((x) => x.picture === link.picture);
          const file = old || pictures.find((x) => x.id === link.picture);
          check(file, "Photo introuvable.");
          link.photo = file.photo;
          link.photoCaption = link.caption || file.photoCaption;
        }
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
          resolveGallery(l.rate, pictures);
        }
        if (l.gallery) {
          const occurrence = frozen.find(
            (o) =>
              o.lineId === l.lineId &&
              o.id === l.id &&
              o.rate.rev === l.rate.rev,
          );
          resolveGallery(l, [
            ...[...(occurrence?.gallery || []), ...(l.rate.gallery || [])].map(
              (x) => ({ ...x, id: x.picture, category: "pictures" }),
            ),
            ...pictures,
          ]);
        }
        for (const key of ["beforeLegs", "returnLegs"])
          for (const leg of l[key] || [])
            for (const endpoint of ["origin", "destination"]) {
              const id = endpoint + "Id";
              if (
                leg[id] &&
                leg[id] !== "none" &&
                !old?.[key]?.some(
                  (x) => x[id] === leg[id] && x[endpoint] === leg[endpoint],
                )
              )
                await resolvePlace(query, leg, endpoint, id);
            }
        ids.add(l.id);
      }
    }
    assignIds(data);
    await resolveOptions(query, code, data);

    data.result = priceQuote(data);
    if (data.result.feePending) {
      delete data.feeApproval;
      check(
        !["Confirmed", "Delivered", "Reserved", "Envoyé", "Validé"].includes(
          data.status,
        ) &&
          data.sent !== "Oui" &&
          data.locked !== "Oui" &&
          data.valid !== "Oui",
        "Confirmez ou retirez les frais en double.",
      );
    }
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
    if (op === "delete") {
      const [record] = await query(
        "select kind,data from catalog where agency=$1 and id=$2 for update",
        id,
      );
      if (record?.kind === "pictures") {
        for (const source of ["catalog", "contracts"])
          check(
            !(
              await query(
                "select 1 from " +
                  source +
                  " where agency=$1 and data->'gallery' @> $2::jsonb limit 1",
                JSON.stringify([{ picture: id }]),
              )
            ).length,
            "Détachez d’abord les fiches liées.",
          );
      }
      if (record?.kind === "currencies") {
        const iso = record.data.iso;
        check(!originals[iso], "Devise de référence protégée.");
        for (const table of [
          "catalog",
          "suppliers",
          "clients",
          "contracts",
          "versions",
        ])
          check(
            !(
              await query(
                "select 1 from " +
                  table +
                  " where agency=$1 and position($2 in (data - 'rates')::text)>0 " +
                  (table === "catalog" ? "and id<>$3" : "") +
                  " limit 1",
                JSON.stringify(iso),
                ...(table === "catalog" ? [id] : []),
              )
            ).length,
            "Devise utilisée.",
          );
      }
      if (record?.kind === "places") {
        check(
          !(
            await query(
              "select 1 from suppliers where agency=$1 and data->>'locationPreset'=$2 union all select 1 from catalog where agency=$1 and (data->>'originId'=$2 or data->>'destinationId'=$2)",
              id,
            )
          ).length,
          "Localité utilisée.",
        );
      }
      if (["sumcost", "families", "tags"].includes(record?.kind)) {
        for (const table of ["catalog", "suppliers", "contracts", "versions"])
          check(
            !(
              await query(
                "select 1 from " +
                  table +
                  " where agency=$1 " +
                  (table === "catalog" ? "and id<>$2::uuid " : "") +
                  "and position($2::text in data::text)>0 limit 1",
                id,
              )
            ).length,
            "Fiche utilisée. Conservez ses liens.",
          );
      }
      return query("delete from catalog where agency=$1 and id=$2", id);
    }
    check(op === "put");
    label(data.name);
    label(data.category);
    if (["content", "legs"].includes(data.category))
      await storeGallery(query, data);
    if (data.category === "pictures") {
      check(!data.photo || validPhoto(data.photo), "Photo incorrecte.");
      delete data.uses;
      delete data.health;
      delete data.pictureId;
      if (id && !data.photo)
        for (const table of ["catalog", "contracts"])
          check(
            !(
              await query(
                "select 1 from " +
                  table +
                  " where agency=$1 and data->'gallery' @> $2::jsonb",
                JSON.stringify([{ picture: id }]),
              )
            ).length,
            "Remplacez l’image ou détachez ses liens avant de la retirer.",
          );
      if (id)
        for (const row of await query(
          "select id from contracts where agency=$1 and data->'gallery' @> $2::jsonb for update",
          JSON.stringify([{ picture: id }]),
        ))
          await query(
            "update contracts set data=jsonb_set(data,'{rev}',to_jsonb($3::text)) where agency=$1 and id=$2",
            row.id,
            crypto.randomUUID(),
          );
    }
    if (data.category === "currencies") {
      label(data.iso);
      data.iso = data.iso.trim().toUpperCase();
      check(/^[A-Z]{3}$/.test(data.iso), "Code de trois lettres requis.");
      number(data.digits, 0, 6, true);
      const existing = await currencyList();
      check(
        !existing.some((c) => c.id !== id && c.iso === data.iso),
        "Code devise déjà utilisé.",
      );
      if (id)
        check(
          existing.find((c) => c.id === id)?.iso === data.iso,
          "Code devise permanent.",
        );
      if (originals[data.iso])
        check(
          data.inactive !== "Oui" && !data.history?.length,
          "Utilisez les cours de change pour les devises de référence.",
        );
      const dates = new Set();
      for (const x of data.history || []) {
        check(x.when && !dates.has(x.when), "Un seul cours par date.");
        dates.add(x.when);
        for (const k of ["cost", "presentation", "voucher"])
          number(x[k], 0.000001);
      }
    }
    if (data.category === "sumcost") {
      label(data.display);
      number(data.capacity, 1, Number.MAX_SAFE_INTEGER, true);
    }
    if (data.category === "families") {
      check(
        ["suppliers", "contracts"].includes(data.scope),
        "Portée invalide.",
      );
      if (id)
        check(
          (
            await query(
              "select data from catalog where agency=$1 and id=$2",
              id,
            )
          )[0]?.data.scope === data.scope,
          "Portée de famille fixe.",
        );
    }
    if (data.category === "tags") {
      check(
        (
          await query(
            "select 1 from catalog where agency=$1 and id=$2 and kind='families'",
            data.family,
          )
        ).length,
        "Famille obligatoire.",
      );
      if (id)
        check(
          (
            await query(
              "select data from catalog where agency=$1 and id=$2",
              id,
            )
          )[0]?.data.family === data.family,
          "Famille fixe.",
        );
      check(
        !(
          await query(
            "select 1 from catalog where agency=$1 and kind='tags' and data->>'family'=$2 and lower(trim(data->>'name'))=lower(trim($3)) and id<>$4",
            data.family,
            data.name,
            id || crypto.randomUUID(),
          )
        ).length,
        "Catégorie en double.",
      );
    }
    if (data.category === "exchange") validateFinanceRecord(data);
    if (["distances", "legs"].includes(data.category))
      for (const key of ["origin", "destination"])
        await resolvePlace(query, data, key, key + "Id");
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
    if (id && data.category === "places") await propagatePlace(query, id, data);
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
      !(await contracts()).some(
        (x) => x.sourceId === id || linkedIds(x).includes(id),
      ),
      "Contrat lié à une autre prestation.",
    );
  if (op === "delete")
    return query("delete from " + table + " where agency=$1 and id=$2", id);
  check(op === "put");
  label(data.name);
  if (["contracts", "suppliers"].includes(table) && data.tags?.length) {
    const old = id
      ? (
          await query(
            "select data from " + table + " where agency=$1 and id=$2",
            id,
          )
        )[0]?.data.tags || []
      : [];
    const valid = await query(
      "select t.id,t.data from catalog t join catalog f on f.agency=t.agency and f.id::text=t.data->>'family' where t.agency=$1 and t.kind='tags' and f.kind='families' and f.data->>'scope'=$2",
      table,
    );
    data.tags = [...new Set(data.tags)];
    check(
      data.tags.every((id) =>
        valid.some(
          (t) => t.id === id && (t.data.inactive !== "Oui" || old.includes(id)),
        ),
      ),
      "Catégorie inactive ou inconnue.",
    );
  }
  if (table === "suppliers")
    await resolvePlace(query, data, "place", "locationPreset");
  if (table === "clients") {
    label(data.ref);
    validateFinanceRecord(data);
    number(data.lastQuote ?? 0, 0, 999999999, true);
    for (let k of ["low", "mid", "high"]) number(data[k], 0, 1000);
  }
  if (data.currency && !originals[data.currency]) {
    const currency = (await currencyList()).find(
      (c) => c.iso === data.currency,
    );
    check(
      currency &&
        (currency.inactive !== "Oui" ||
          (id &&
            (
              await query(
                "select data from " + table + " where agency=$1 and id=$2",
                id,
              )
            )[0]?.data.currency === data.currency)),
      "Devise inactive ou inconnue.",
    );
  }
  if (table === "contracts") {
    await storeGallery(query, data);
    if (data.ownProtection === "Oui") validateProtection(data.protections);
    for (const x of [data, ...(data.periods || [])])
      if (x.driverPrice != null) number(x.driverPrice);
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
  await db.exec(await Bun.file("003.sql").text());
  await db.exec(await Bun.file("004.sql").text());
  await db.tx(async (t) => {
    const created = await t(
      "insert into agencies(id) values($1) on conflict do nothing returning id",
      a,
    );
    for (const [iso, name] of Object.entries(originals)) {
      await t(
        "insert into catalog(agency,id,kind,data) select $1,$2,'currencies',$3::jsonb where not exists(select 1 from catalog where agency=$1 and kind='currencies' and data->>'iso'=$4) on conflict do nothing",
        a,
        crypto.randomUUID(),
        JSON.stringify({
          name,
          iso,
          category: "currencies",
          digits: iso === "MGA" ? 0 : 2,
        }),
        iso,
      );
    }
    await migratePictures((s, ...args) => t(s, a, ...args));
    if (!created.length || !demo) return;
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
