import { check } from "./calc.js";
export const placeLabel = (p) =>
  [p.name, p.region, p.country, p.ref].filter(Boolean).join(" · ");
export function placeLinks(db, p) {
  const related = [],
    free = [];
  function add(row, key, id) {
    if (row[id] === p.id) related.push(row.name);
    else if ((!row[id] || row[id] === "none") && row[key] === p.name)
      free.push(row.name);
  }
  for (const s of db.suppliers) add(s, "place", "locationPreset");
  for (const row of db.catalog.filter((x) =>
    ["distances", "legs"].includes(x.category),
  )) {
    add(row, "origin", "originId");
    add(row, "destination", "destinationId");
  }
  return { related, free };
}
export async function resolvePlace(query, data, key, id) {
  const value = data[id];
  if (!value || value === "none") return;
  const [row] = await query(
    "select data from catalog where agency=$1 and id=$2 and kind='places'",
    value,
  );
  check(row, "Localité inconnue.");
  data[key] = row.data.name;
  if (key === "place")
    for (const k of ["region", "country"]) data[k] = row.data[k] || "";
}
export async function propagatePlace(query, id, p) {
  await query(
    `update suppliers set data=data || $3::jsonb where agency=$1 and data->>'locationPreset'=$2`,
    id,
    JSON.stringify({
      place: p.name,
      country: p.country || "",
      region: p.region || "",
    }),
  );
  for (const key of ["origin", "destination"])
    await query(
      `update catalog set data=jsonb_set(data,'{${key}}',to_jsonb($3::text)) where agency=$1 and kind in ('distances','legs') and data->>'${key}Id'=$2`,
      id,
      p.name,
    );
}
