import { selectedStops, roomIssues, roomPlan } from "./trip-options.js";
import { check, date } from "./calc.js";
import { partyFor } from "./quote-extra.js";
import { priceQuote } from "./scenarios.js";
export const statuses = [
  "Enquiry",
  "Quoted",
  "Delivered",
  "Reserved",
  "Confirmed",
  "Cancelled",
];
export function commercial(q) {
  return (
    {
      Brouillon: "Enquiry",
      Prêt: "Quoted",
      Validé: "Quoted",
      Envoyé: "Delivered",
    }[q.status] ||
    q.status ||
    "Enquiry"
  );
}
export const starts = (q) => [
  q.start,
  ...(q.departures || []).map((d) => d.start),
];
export function departure(q, start) {
  const p = q.departures?.find((d) => d.start === start);
  check(p || start === q.start, "Départ inconnu.");
  const trip = {
    ...q,
    stops: selectedStops(q, start),
    rooming: q.rooming?.[start] ? { [start]: q.rooming[start] } : {},
    ...(p ? partyFor(q, p) : {}),
    start,
    until: "",
    expectedEnd: p ? p.expectedEnd : q.expectedEnd,
    patterns: [],
    departures: [],
  };
  trip.result = priceQuote(trip);
  trip.end = date(start, trip.result.days);
  return trip;
}
export function opsProblems(trip) {
  const issues = [];
  if (trip.rooming?.[trip.start])
    for (const message of roomIssues(
      roomPlan(trip, trip.start),
      trip.rooming[trip.start],
    ))
      issues.push({ room: true, message: trip.start + " · " + message });

  let n = 0;
  trip.stops.forEach((s, i) =>
    s.items.forEach((item, j) => {
      const line = trip.result.lines[n++];
      const reasons = line.alerts.filter((x) => x.includes("provisoire"));
      if (line.shortage)
        reasons.push(
          "Capacité insuffisante · " + line.occupied + " places demandées",
        );
      if (line.invalidDriver) reasons.push("Affectation chauffeur à vérifier");
      if (reasons.length)
        issues.push({
          i,
          j,
          message: [line.start, line.name, item.lineId, ...reasons]
            .filter(Boolean)
            .join(" · "),
        });
    }),
  );
  if (trip.expectedEnd && trip.expectedEnd !== trip.end)
    issues.push({
      message:
        trip.start +
        " · Retour prévu " +
        trip.expectedEnd +
        " au lieu de " +
        trip.end,
    });
  if (
    trip.result.provisional &&
    !issues.some((x) => x.message.includes("provisoire"))
  )
    issues.push({
      message:
        trip.start + " · Prix provisoire · " + trip.result.warnings.join(" / "),
    });
  return issues;
}
export async function linkDeparture(query, op, code, v, { start, series }) {
  const [row] = await query(
    "select data from versions where agency=$1 and code=$2 and v=$3",
    code,
    v,
  );
  check(row && starts(row.data).includes(start), "Version ou départ inconnu.");
  const q = row.data;
  const key = [code, v, start];
  const [old] = await query(
    "select series,dossier from departures where agency=$1 and code=$2 and v=$3 and start=$4",
    ...key,
  );
  if (op === "series") {
    if (old?.series === series && series) return series;
    const [client] = await query(
      "select data from clients where agency=$1 and id=$2",
      q.client,
    );
    check(
      client.data.seriesNames?.some((x) => x.label === series),
      "Série inconnue pour ce client.",
    );
    await query(
      "insert into departures(agency,code,v,start,series) values($1,$2,$3,$4,$5) on conflict(agency,code,v,start) do update set series=excluded.series",
      ...key,
      series,
    );
    return series;
  }
  if (old?.dossier) return old.dossier;
  check(
    q.status === "Confirmed",
    "Confirmez cette version avant le transfert.",
  );
  const trip = departure(q, start);
  const problems = opsProblems(trip);
  check(!problems.length, problems.map((x) => x.message).join(" / "));
  trip.stops = selectedStops(q, start, true);
  delete trip.optionsTitle;
  delete trip.options;
  trip.result = priceQuote(trip);
  const dossier = crypto.randomUUID();
  trip.suppliers = (
    await query(
      "select id,data->>'name' as name from suppliers where agency=$1",
    )
  ).filter((s) =>
    trip.stops.some((stop) => stop.items.some((l) => l.rate.supplier === s.id)),
  );
  await query(
    "insert into departures(agency,code,v,start,dossier,snapshot) values($1,$2,$3,$4,$5,$6::jsonb) on conflict(agency,code,v,start) do update set dossier=excluded.dossier,snapshot=excluded.snapshot",
    ...key,
    dossier,
    JSON.stringify(trip),
  );
  return dossier;
}
