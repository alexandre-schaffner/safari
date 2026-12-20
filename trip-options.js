import { serviceOrder } from "./contract-extra.js";
import { check } from "./calc.js";
import { partyFor } from "./quote-extra.js";
import { displayRate } from "./currencies.js";
import { cents, mul } from "./pricing-rules.js";

export function selectedStops(q, start = q.start, ops = false) {
  const choice = q.transportChoice || "1";
  check(/^[1-5]$/.test(choice), "Option de transport invalide.");
  return q.stops.map((s) => ({
    ...s,
    items: s.items.flatMap((item) => {
      check(
        !item.transportOption ||
          item.transportOption === "Toutes" ||
          /^[1-5]$/.test(item.transportOption),
        "Option de transport invalide.",
      );
      const overrides =
        item.byDeparture?.filter((x) => x.start === start) || [];
      check(overrides.length <= 1, "Statut en double pour le départ " + start);
      const [override] = overrides;
      const alternative =
        item.transportOption &&
        item.transportOption !== "Toutes" &&
        String(item.transportOption) !== String(choice);
      if (ops && alternative) return [];
      const line = override
        ? {
            ...item,
            costState: override.costState,
            freeReason: override.freeReason,
          }
        : { ...item };
      if (ops) delete line.byDeparture;
      if (alternative) line.costState = "Exclu";
      if (line.gallery)
        line.rate = { ...line.rate, gallery: line.gallery, photo: undefined };
      return [line];
    }),
  }));
}

export const types = ["Single", "Double", "Triple", "Quad"];
export function roomPlan(q, key) {
  const pattern = q.patterns?.find((x) => x.patternId === key);
  const alt = pattern || q.departures?.find((d) => d.start === key);
  const p = alt ? partyFor(q, alt) : q;
  const rooms = types.flatMap((type) =>
    Array.from({ length: p[type.toLowerCase()] || 0 }, () => type),
  );
  const people = [];
  function add(category, count, age, shared = false) {
    for (let i = 0; i < count; i++)
      people.push({ category, age, shared, person: String(people.length + 1) });
  }
  add("Adulte", p.adults);
  add("Enfant plein tarif", p.children);
  for (const x of p.minors || [])
    add(x.category || "Enfant", 1, x.age, x.sharing === "Avec adulte");
  const auto = !rooms.length;
  if (auto) {
    const beds = people.filter((p) => !p.shared).length;
    for (let i = 0; i < beds; i += 2)
      rooms.push(i + 1 < beds ? "Double" : "Single");
  }
  for (const [role, n, single] of [
    ["Guide", q.guide === "Sans guide" ? 0 : q.localGuides, q.guideSingle],
    ["Accompagnateur", q.leaders, q.leaderSingle],
  ]) {
    add(role, n);
    if (single === "Oui") for (let i = 0; i < n; i++) rooms.push("Single");
    else if (n)
      for (let i = 0; i < n; i += 2)
        rooms.push(i + 1 < n ? "Double" : "Single");
  }
  return { rooms, people, auto };
}
export function fillRooms(plan, existing = []) {
  const rows = structuredClone(existing);
  const remaining = plan.rooms.map(
    (type, i) =>
      types.indexOf(type) +
      1 -
      rows.filter(
        (x) => +x.room === i + 1 && !plan.people[+x.person - 1]?.shared,
      ).length,
  );
  for (const person of plan.people) {
    if (rows.some((x) => x.person === person.person)) continue;

    const i = person.shared
      ? rows.find((x) => x.category === "Adulte" && x.room)?.room - 1
      : remaining.findIndex((n) => n > 0);
    if (i >= 0 && !person.shared) remaining[i]--;
    rows.push({
      ...person,
      room: i >= 0 ? String(i + 1) : "",
      type: plan.rooms[i] || "Single",
    });
  }
  return rows;
}
export function roomIssues(plan, rows) {
  const issues = [];
  const names = new Set();
  const byId = new Map(plan.people.map((p) => [p.person, p]));
  const used = plan.rooms.map(() => 0);
  const counts = new Map();
  for (const row of rows)
    counts.set(row.person, (counts.get(row.person) || 0) + 1);
  for (const person of plan.people) {
    const count = counts.get(person.person);
    if (count > 1) issues.push("Voyageur en double · " + person.person);
    if (!count) issues.push("Personne non affectée · " + person.person);
  }
  for (const row of rows) {
    const person = byId.get(row.person);
    const name = [row.firstName, row.lastName]
      .filter(Boolean)
      .join(" ")
      .trim()
      .toLowerCase();
    if (name && names.has(name)) issues.push("Identité en double · " + name);
    if (name) names.add(name);
    if (
      !person ||
      person.category !== row.category ||
      (person.age ?? null) !== (row.age ?? null)
    )
      issues.push("Catégorie ou âge incohérent · " + row.person);
    if (!plan.rooms[+row.room - 1] || row.type !== plan.rooms[+row.room - 1])
      issues.push("Chambre absente ou incompatible · " + row.person);
    else if (!person?.shared) used[+row.room - 1]++;
    if (
      person?.shared &&
      !rows.some((x) => x.room === row.room && x.category === "Adulte")
    )
      issues.push("Partage sans adulte · " + row.person);
  }
  plan.rooms.forEach((type, i) => {
    if (used[i] > types.indexOf(type) + 1)
      issues.push("Capacité dépassée · chambre " + (i + 1));
  });
  return issues;
}
export function orderedPhotos(record) {
  return [
    record,
    ...(record.gallery || []).slice().sort((a, b) => a.rank - b.rank),
  ]
    .filter((x) => x.photo)
    .map(({ photo, photoCaption }) => ({ photo, photoCaption }));
}
export function summaryOf(code, v, q, catalog = []) {
  const currency = q.outputCurrency || "EUR",
    factor = displayRate(q);
  const offer = q.guide === "Avec guide" ? q.result.guided : q.result.base;
  const photos = [];
  const showPhotos = q.outputLayout?.some(
    (x) => x.key === "photos" && x.visible === true,
  );
  const detail = q.stops.map((s) => {
    const place = catalog.find(
      (c) => c.id === s.location && c.category === "places",
    );
    const services = serviceOrder(
      selectedStops({ ...q, stops: [s] })[0].items,
    ).filter(
      (l) =>
        l.costState !== "Exclu" &&
        l.beneficiary !== "Chauffeur" &&
        l.rate.hide !== "Oui" &&
        (q.guide !== "Sans guide" || l.rate.kind !== "Guide"),
    );
    if (showPhotos)
      for (const record of [s, ...services.map((l) => l.rate)]) {
        for (const photo of orderedPhotos(record)) {
          if (photos.length >= Math.min(12, Number(q.outputPhotos) || 1)) break;
          if (!photos.some((x) => x.photo === photo.photo)) photos.push(photo);
        }
      }
    return {
      name: s.name,
      text: s.description,
      region: s.region || place?.region,
      country: s.country || place?.country,
      hotels: services
        .filter((l) => l.rate.kind === "Hébergement")
        .map((l) => l.rate.name),
      services: services
        .filter((l) => l.rate.kind !== "Hébergement")
        .map((l) => l.rate.name),
    };
  });
  return {
    code,
    v,
    photos,
    party: [
      q.adults + " adultes",
      ...(q.result.people - q.adults
        ? [q.result.people - q.adults + " enfants"]
        : []),
      ...types.map((t) =>
        q[t.toLowerCase()] ? q[t.toLowerCase()] + " " + t : "",
      ),
    ]
      .filter(Boolean)
      .join(" · "),
    reference: q.reference,
    start: q.start,
    people: q.result.people,
    currency,
    total: factor ? cents(mul(offer.sale, factor)) : null,
    provisional: q.result.provisional,
    detail,
  };
}
export function compareOptions(q, r) {
  const base = summaryOf(null, null, { ...q, result: r });
  return [...(q.options || [])]
    .sort((a, b) => a.rank - b.rank)
    .map((x) => {
      const s = x.snapshot;
      if (!s) return { ...x, reason: "Version à charger" };
      const reason =
        base.provisional || s.provisional
          ? "Prix provisoire"
          : base.currency !== s.currency
            ? "Devises différentes"
            : base.people !== s.people
              ? "Effectifs différents"
              : s.total == null || base.total == null
                ? "Cours manquant"
                : "";
      const diff = reason ? null : cents(s.total - base.total);
      return { ...x, reason, diff };
    });
}
export async function resolveOptions(query, code, data) {
  const ids = new Set();
  const visited = new Set();
  async function resolve(key) {
    const [id, v] = key.split("/").map(Number);
    check(id !== code, "Cycle entre cotations.");
    if (visited.has(key)) return;
    visited.add(key);
    const [row] = await query(
      "select data from versions where agency=$1 and code=$2 and v=$3",
      id,
      v,
    );
    check(row, "Version liée inaccessible.");
    for (const x of row.data.options || []) await resolve(x.key);
    return summaryOf(id, v, row.data);
  }
  for (const link of data.options || []) {
    check(/^\d+\/\d+$/.test(link.key), "Version requise.");
    const id = Number(link.key.split("/")[0]);
    check(!ids.has(id), "Devis en double.");
    ids.add(id);
    visited.clear();
    link.snapshot = await resolve(link.key);
    if (link.photos !== "Oui") delete link.snapshot.photos;
  }
}
export function optionText(q, r) {
  if (!q.options?.length) return [];
  const rows = [
    q.optionsTitle || "Options",
    "Référence · " + (q.reference || q.title),
  ];
  for (const x of compareOptions(q, r)) {
    const s = x.snapshot;
    if (!s) continue;
    rows.push(
      [
        x.rank,
        x.title,
        s.reference,
        "V" + s.v,
        s.start,
        s.people + " voyageurs",
        q.noPrice !== "Oui" && s.total != null
          ? s.total + " " + s.currency
          : null,
        q.noPrice !== "Oui"
          ? x.reason || (x.diff > 0 ? "+" : "") + x.diff + " " + s.currency
          : null,
        x.note,
      ]
        .filter((v) => v != null && v !== "")
        .join(" · "),
    );
    if (x.party === "Oui") rows.push(s.party);
    for (const d of s.detail)
      rows.push(
        [
          (x.route === "Oui" || x.full === "Oui") && d.name,
          x.full === "Oui" && d.text,
          x.hotels === "Oui" && d.hotels.join(", "),
          x.services === "Oui" && d.services.join(", "),
          x.regions === "Oui" && d.region,
          x.countries === "Oui" && d.country,
        ]
          .filter(Boolean)
          .join(" · "),
      );
  }
  return rows.filter(Boolean);
}
