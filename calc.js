import {
  D,
  mul,
  sum,
  converted,
  feeDecision,
  vehicleRate,
  emptyRuns,
  protectedCost,
} from "./pricing-rules.js";
import { cents, driverAllocation, splitCosts, statuses } from "./costing.js";
export { cents } from "./costing.js";
import { groupedRate, releaseDays, serviceTime } from "./contract-extra.js";
export const date = (start, i) =>
  new Date(Date.parse(start) + 86400000 * i).toISOString().slice(0, 10);
export const check = (ok, message = "Vérifiez les valeurs saisies.") => {
  if (!ok) throw Error(message);
};
export function number(x, min = 0, max = 1e10, integer = false) {
  check(
    typeof x === "number" &&
      x >= min &&
      x <= max &&
      (!integer || Number.isInteger(x)),
  );
  return x;
}

export function calculate(q) {
  for (const [a, b] of [
    ["seasonFrom", "seasonTo"],
    ["displayFrom", "displayTo"],
  ]) {
    check(
      (!q[a] && !q[b]) || (q[a] && q[b] && q[a] <= q[b]),
      "Indiquez les deux bornes dans l’ordre ou laissez-les vides.",
    );
  }
  if (q.firstDay != null) number(q.firstDay, 0, 999, true);
  check(
    !q.until || q.until >= q.start,
    "La fin de plage doit suivre le départ.",
  );
  check(["Sans guide", "Avec guide", "Les deux"].includes(q.guide));
  number(q.voucher ?? 4850, 0.01);
  number(q.presentation ?? 4900, 0.01);
  const people = occupants(q);
  const rooms = allocation(q, people);
  check(
    !q.focEvery ||
      ["Guide", "Voyageur", "Accompagnateur"].includes(q.focTarget),
    "Choisissez le bénéficiaire de la gratuité.",
  );
  number(q.fx, 0.0001);
  number(q.markup, 0, 1000);
  number(q.fees);
  check(q.stops.length && q.stops.length <= 365, "Ajoutez une étape.");
  const selling = q.priceMode === "Vente";
  const roleRates = new Map();
  for (const entry of q.roleRates || []) {
    check(
      ["Guide", "Accompagnateur", "Single voyageur"].includes(entry.role) &&
        !roleRates.has(entry.role),
      "Choisissez chaque poste une seule fois.",
    );
    roleRates.set(entry.role, number(entry.percent, 0, 1000));
  }
  check(
    !selling || !roleRates.size,
    "Utilisez les tarifs nets pour les majorations spécifiques.",
  );
  let correction = 0,
    guideCorrection = 0;
  let saleBase = 0,
    saleGuided = 0;
  let guideQuoted = false;
  let days = 0,
    cost = 0,
    guide = 0,
    lines = [],
    warnings = [];
  q.stops.forEach((s, i) => {
    const start = date(q.start, days);
    const stopNights = number(s.nights, 0, 365, true);
    days += stopNights;
    check(s.km != null, "Distance absente · renseignez les km ou zéro.");
    number(s.km);
    number(s.extra);
    for (const item of s.items) {
      const l =
        item.overrides?.length && item.costState !== "Exclu"
          ? { ...item, rate: vehicleRate(item) }
          : item;
      const r = l.rate;
      const state = l.costState || statuses[0];
      check(statuses.includes(state), "Statut tarifaire inconnu.");
      const inactive = state !== statuses[0];
      const driverCount =
        !inactive && ["Chauffeur", "Mixte"].includes(l.beneficiary)
          ? number(l.driverCount, 1, 999, true)
          : 0;
      if (driverCount)
        check(
          r.unit === "Personne" &&
            !["Hébergement", "Guide", "Transport"].includes(r.kind) &&
            l.manual !== "Oui",
          "La ventilation chauffeur exige un service par personne au tarif contractuel.",
        );

      const offset = number(l.offset ?? 0, 0, 365, true);
      const serviceDate = date(start, offset);
      const repeat = ["Personne / nuit", "Chambre", "Jour"].includes(r.unit)
        ? number(l.duration ?? 0, 0, 365, true)
        : 0;
      const nights = repeat || stopNights;
      if (repeat && repeat + offset > Math.max(1, stopNights))
        warnings.push(r.name + " · durée supérieure à l’étape");
      if (offset >= Math.max(1, stopNights))
        warnings.push(r.name + " au-delà de l’étape");
      const tripDays = number(l.vehicleDays ?? 0, 0, 365, true);

      const room =
        r.kind === "Hébergement" && l.roomChoice
          ? r.roomOptions?.find((x) => x.label === l.roomChoice)
          : null;
      check(!l.roomChoice || room, "Configuration de chambre inconnue.");
      const capacity = room?.capacity ?? r.capacity;
      if (
        !inactive &&
        [l.returnMode, l.beforeMode].some((m) => m && m !== "Aucun") &&
        (!["Kilomètre", "Véhicule / jour"].includes(r.unit) ||
          l.manual === "Oui")
      )
        warnings.push(
          r.name + " · retour à vide à réaffecter · total provisoire",
        );
      const vehicle = ["Kilomètre", "Véhicule / jour"].includes(r.unit);
      if (vehicle || r.unit === "Chambre") number(r.capacity, 1, 999, true);
      const occupied =
        people +
        (l.guideSeat === "Oui" ? q.localGuides || 1 : 0) +
        (l.leaderSeat === "Oui" ? q.leaders || 1 : 0);
      const vehicleCount =
        vehicle && state !== "Exclu"
          ? number(l.vehicles ?? 0, 0, 999, true) ||
            Math.ceil(occupied / r.capacity)
          : 0;
      if ((r.unit === "Chambre" || room) && rooms.largest > capacity)
        warnings.push(
          r.name + " · occupation supérieure à la capacité de chambre",
        );
      const shortage =
        vehicleCount > 0 && vehicleCount * l.count * r.capacity < occupied;
      if (shortage)
        warnings.push(
          serviceDate +
            " · " +
            r.name +
            " · capacité insuffisante · " +
            occupied +
            " / " +
            vehicleCount * l.count * r.capacity,
        );
      const span = number(l.span || 1, 1, q.stops.length - i, true);
      const route = q.stops.slice(i, i + span);
      const vehicleDays =
        tripDays || route.reduce((a, x) => a + Math.max(1, x.nights), 0);
      const billableDays = vehicle
        ? vehicleDays
        : ["Personne / nuit", "Chambre", "Jour"].includes(r.unit)
          ? Math.max(nights, 1)
          : 1;
      const extraKm = vehicle && !inactive ? vehicleExtras(l, billableDays) : 0;
      const distance = vehicleCount
        ? mul(
            vehicleCount,
            sum(
              extraKm,
              ...route.map((s) => sum(number(s.km), number(s.extra))),
            ),
          )
        : 0;
      const loadedKm = mul(distance, l.count);
      const transport = {
        vehicles: vehicleCount * l.count,
        occupied,
        shortage,
        loadedKm,
      };
      if (inactive) {
        const alerts =
          state === "À obtenir" ? ["Prix manquant · total provisoire"] : [];
        for (const a of alerts) warnings.push(r.name + " · " + a);
        lines.push({
          i,
          lineId: l.lineId,
          costState: state,
          ...transport,
          start: serviceDate,
          end: date(serviceDate, billableDays - 1),
          alerts,
          notes: [state, l.freeReason].filter(Boolean),
          raw: 0,
          guideRaw: 0,
          guideExtra: 0,
          qty: 0,
          total: 0,
          name: r.name,
          unit: r.unit,
          price: 0,
          currency: r.currency,
          kind: r.kind,
        });
        continue;
      }
      const driverPeriod =
        driverCount &&
        applicablePeriod(r, l.plan, purchaseDate(q, l, serviceDate));
      const driverPrice = driverPeriod?.driverPrice ?? r.driverPrice;
      const separate =
        driverCount && (driverPrice != null || r.driverPricing === "Distinct");
      const pax = driverCount
        ? (l.beneficiary === "Mixte" ? people : 0) +
          (separate ? 0 : driverCount)
        : r.kind === "Parc" && r.unit === "Personne" && l.paxBilled
          ? number(l.paxBilled, 1, people, true)
          : people;
      const units =
        r.unit === "Personne / nuit"
          ? people * nights
          : r.unit === "Chambre"
            ? (rooms.count || Math.ceil(rooms.required / capacity)) * nights
            : r.unit === "Kilomètre"
              ? distance
              : r.unit === "Véhicule / jour"
                ? vehicleCount * vehicleDays
                : r.unit === "Personne"
                  ? pax - contractFree(r, pax)
                  : groupedRate(r)
                    ? Math.ceil(people / number(r.capacity, 1, 999, true))
                    : r.unit === "Jour"
                      ? Math.max(1, nights)
                      : 1;
      const qty = mul(units, number(l.count, 1, 999, true));
      const {
        price,
        raw: passengerRaw,
        emptyKm = 0,
        guideRaw: guideSource,
        dailyCosts,
        notes,
        alerts,
        leaderRaw = 0,
        singleRaw = 0,
      } = resolveRate(
        q,
        l,
        nights,
        people,
        qty,
        serviceDate,
        billableDays,
        route,
        vehicleCount,
        "Net",
      );
      if (
        r.kind === "Hébergement" &&
        r.packageNights &&
        r.packageNights !== nights
      )
        warnings.push(
          r.name + " · forfait prévu pour " + r.packageNights + " nuits",
        );
      if (room)
        notes.push(
          [room.label, room.capacity + " places", room.note]
            .filter(Boolean)
            .join(" · "),
        );
      if (groupedRate(r)) notes.push("Forfait de " + r.capacity + " places");
      if (r.unit === "Personne" && pax !== units)
        notes.push(pax - units + " gratuité(s) contractuelle(s)");
      if (pax !== people)
        notes.push(pax + " entrée(s) · " + (r.parkAccess || "Tous"));
      const time = serviceTime(l);
      if (time) notes.push("Horaire · " + time);
      if (r.kind === "Hébergement") {
        const out =
          r.plans?.find((x) => x.plan === (l.plan || r.board))?.checkout ||
          r.checkout;
        if (out) notes.push("Départ · " + out);
      }
      const release = releaseDays(r, serviceDate);
      if (release != null)
        notes.push(
          "Rétrocession · " + date(serviceDate, -number(release, 0, 999, true)),
        );
      for (const row of r.payments || []) {
        const event =
          row.event === "Service"
            ? date(serviceDate, number(row.shift ?? 0, -999, 999, true))
            : [
                row.event,
                row.shift ? (row.shift > 0 ? "+" : "") + row.shift + " j" : "",
              ]
                .filter(Boolean)
                .join(" ");
        notes.push(
          [
            row.installment,
            row.payee,
            row.mode,
            row.pct ? row.pct + " %" : "",
            row.amount ? row.amount + " " + (row.currency || r.currency) : "",
            event,
            row.basis,
            row.note,
          ]
            .filter(Boolean)
            .join(" · "),
        );
      }
      let driverRaw = 0;
      if (separate) {
        if (driverPrice == null)
          alerts.push("Tarif chauffeur absent · total provisoire");
        else driverRaw = mul(number(driverPrice), driverCount, l.count);
        notes.push(
          "Chauffeur · " +
            (driverPeriod?.driverPrice != null ? "période" : "contrat") +
            " · " +
            driverCount * l.count +
            " × " +
            (driverPrice ?? "absent") +
            " " +
            r.currency,
        );
      } else if (driverCount) notes.push("Chauffeur · tarif commun historique");
      const unprotected = sum(passengerRaw, driverRaw);
      const protect = (amount, key) =>
        dailyCosts
          ? sum(
              ...dailyCosts.map((x) =>
                protectedCost(q, l, x.day, x[key], notes, alerts),
              ),
            )
          : protectedCost(q, l, serviceDate, amount, notes, alerts);
      const protection = protect(unprotected, "raw");
      const guideRaw =
        guideSource && automaticProtection(q, l)
          ? sum(guideSource, protect(guideSource, "guide"))
          : guideSource;
      const raw = sum(unprotected, protection);
      if (!raw && qty && !l.freeReason?.trim())
        alerts.push("Tarif nul à qualifier · total provisoire");
      for (const alert of alerts) warnings.push(r.name + " · " + alert);
      const fx = divisor(r.currency, q.fx, q.usdFx, q.rates);
      const baseTotal = converted(number(raw), fx);
      const guideExtra = converted(number(guideRaw), fx);
      const specific = l.customMarkup === "Oui";
      let sale,
        saleSource = "Net";
      if (selling && !(r.kind === "Guide" && q.guide === "Sans guide")) {
        let sold;
        if (!specific) {
          try {
            sold = resolveRate(
              q,
              l,
              nights,
              people,
              qty,
              serviceDate,
              billableDays,
              route,
              vehicleCount,
              "Vente",
            );
          } catch (error) {
            if (
              q.saleFallback !== "Oui" ||
              !error.message.startsWith("Prix de vente absent")
            )
              throw error;
          }
        }
        let guideSale;
        if (sold) {
          saleSource = "Vente contractuelle";
          sale = converted(sum(number(sold.raw), driverRaw), fx);
          guideSale = converted(number(sold.guideRaw), fx);
        } else {
          const pct = specific ? number(l.lineMarkup, 0, 1000) : q.markup;
          saleSource = (specific ? "M" : "Net de substitution · ") + pct + " %";
          sale = cents(mul(baseTotal, sum(100, pct), 0.01));
          guideSale = cents(mul(guideExtra, sum(100, pct), 0.01));
        }
        if (r.kind !== "Guide") saleBase = sum(saleBase, sale);
        saleGuided = sum(saleGuided, sale, guideSale);
        notes.push(saleSource + " · " + sale + " €");
      }
      if (q.until && q.until !== q.start && r.periods?.length)
        warnings.push(r.name + " · vérifier les périodes pour chaque départ");
      const adjustment = (amount, target) => {
        if (!amount || (!specific && !roleRates.has(target))) return 0;
        const percent = specific
          ? number(l.lineMarkup, 0, 1000)
          : roleRates.get(target);
        notes.push(
          (specific ? "Prestation" : target) +
            " · " +
            percent +
            " % sur " +
            amount +
            " €",
        );
        return mul(amount, sum(percent, -q.markup), 0.01);
      };
      if (specific || r.kind === "Guide") {
        if (r.kind === "Guide")
          guideCorrection = sum(
            guideCorrection,
            adjustment(baseTotal, "Guide"),
          );
        else correction = sum(correction, adjustment(baseTotal));
      } else if (
        roleRates.size &&
        r.kind === "Hébergement" &&
        r.unit === "Personne / nuit"
      ) {
        check(
          l.manual !== "Oui",
          "Coût manuel sans ventilation · choisissez une majoration de prestation.",
        );
        correction = sum(
          correction,
          adjustment(converted(leaderRaw, fx), "Accompagnateur"),
          adjustment(converted(singleRaw, fx), "Single voyageur"),
        );
      }
      guideCorrection = sum(guideCorrection, adjustment(guideExtra, "Guide"));
      const total = cents(
        baseTotal + (q.guide === "Avec guide" ? guideExtra : 0),
      );
      if (r.closed === "Oui") warnings.push(r.name + " · contrat fermé");
      if (
        serviceDate < r.from ||
        date(
          q.until || q.start,
          days - stopNights + offset + billableDays - 1,
        ) > r.to
      )
        warnings.push(r.name + " hors période contractuelle");
      if (q.until && q.until !== q.start && r.special?.length)
        warnings.push(
          r.name + " · vérifier les suppléments pour chaque départ",
        );
      if (!qty && !raw && !driverCount)
        warnings.push(r.name + " à quantité nulle");
      if (
        r.kind === "Guide" ||
        guideExtra ||
        (q.localGuides &&
          r.kind === "Hébergement" &&
          r.unit === "Personne / nuit" &&
          l.manual !== "Oui")
      )
        guideQuoted = true;
      if (r.kind === "Guide") guide += baseTotal;
      else cost += baseTotal;
      guide += guideExtra;
      lines.push({
        i,
        lineId: l.lineId,
        costState: state,
        driverCount,
        vehicleId: l.vehicleId === "auto" ? "" : l.vehicleId,
        driverRaw,
        driverAmount: driverCount
          ? separate
            ? unprotected
              ? cents(new D(driverRaw).times(raw).div(unprotected).div(fx))
              : 0
            : cents(new D(baseTotal).times(driverCount).div(pax))
          : 0,
        protection,
        unprotected,
        sale,
        saleSource,
        fx,
        markup: specific ? l.lineMarkup : q.markup,
        start: serviceDate,
        end: date(serviceDate, billableDays - 1),
        alerts: [...alerts],
        ...transport,
        emptyKm,
        vehicleKm: sum(loadedKm, emptyKm),
        notes,
        raw,
        guideRaw,
        guideExtra,
        qty,
        total,
        name: r.name,
        unit: r.unit,
        price,
        currency: r.currency,
        kind: r.kind,
      });
    }
  });
  driverAllocation(lines, warnings);
  const fees = cents(
    [q, ...(q.feeLines || [])].reduce(
      (a, x) => a.plus(feeDecimal(x, people, days, q.fx, q.usdFx, q.rates)),
      new D(0),
    ),
  );
  const decision = feeDecision(q, people, days);
  if (decision.pending)
    warnings.push("Doublon possible de frais · total provisoire");
  if (q.guide !== "Sans guide" && !guideQuoted)
    warnings.push("Ajoutez un tarif guide pour chiffrer cette option.");
  const offer = (x, delta) => {
    const net = cents(x),
      margin = cents(new D(net).times(q.markup).div(100).plus(delta)),
      tax = cents(mul(margin, number(q.tax ?? 0, 0, 100), 0.01)),
      sale = cents(net + margin + fees + tax);
    check(Number.isSafeInteger(Math.round(sale * 100)));
    return { fees, tax, net, margin, sale, pp: converted(sale, people) };
  };
  return {
    people,
    days,
    lines,
    duplicateFees: decision.duplicates.some(Boolean),
    feePending: decision.pending,
    feeSignatures: decision.duplicates.some(Boolean)
      ? [decision.signature]
      : [],
    sections: splitCosts(lines, q.guide === "Avec guide"),
    provisional: warnings.some((w) => w.includes("provisoire")),
    warnings,
    ...(selling
      ? { saleBase: cents(saleBase), saleGuided: cents(saleGuided) }
      : {}),
    base: offer(cost, correction),
    guided: offer(sum(cost, guide), sum(correction, guideCorrection)),
  };
}

export const shortest = (edges, from, to, details = false) =>
  bestPath(edges, from, to, "km", details);
export const fastest = (edges, from, to, details = false) =>
  bestPath(edges, from, to, "minutes", details);
function bestPath(edges, from, to, measure, details) {
  const key = (s) => s?.trim().toLowerCase();
  if (!key(from) || !key(to)) return;
  // A homonymous town must never connect two independent routes.
  const places = new Map();
  for (const edge of edges)
    for (const k of ["origin", "destination"]) {
      const id = edge[k + "Id"],
        name = key(edge[k]);
      if (id && id !== "none" && name) {
        if (!places.has(name)) places.set(name, new Set());
        places.get(name).add(id);
      }
    }
  function endpoint(name, id) {
    if (id && id !== "none") return id;
    const ids = places.get(key(name));
    return ids?.size === 1 ? [...ids][0] : name;
  }
  from = endpoint(from);
  to = endpoint(to);
  const graph = new Map();
  function add(a, b, km, minutes, label, source) {
    if (!graph.has(key(a))) graph.set(key(a), []);
    graph.get(key(a)).push({ at: b, km, minutes, label, source });
  }
  for (const edge of edges) {
    const { origin, destination, km, minutes, reverse } = edge;
    if (
      !key(origin) ||
      !key(destination) ||
      (measure === "minutes" && !minutes)
    )
      continue;
    number(km);
    if (minutes) number(minutes);
    const a = endpoint(origin, edge.originId),
      b = endpoint(destination, edge.destinationId);
    add(a, b, km, minutes, destination, edge);
    if (reverse === "Oui") add(b, a, km, minutes, origin, edge);
  }
  const compare = (a, b) => a[measure] - b[measure] || a.km - b.km;
  const queue = [
    {
      at: from,
      km: 0,
      minutes: 0,
      label:
        edges.find((x) => x.originId === from)?.origin ||
        edges.find((x) => x.destinationId === from)?.destination ||
        from,
    },
  ];
  const best = new Map([[key(from), queue[0]]]);
  while (queue.length) {
    queue.sort(compare);
    const current = queue.shift(),
      u = key(current.at);
    if (best.get(u) !== current) continue;
    if (u === key(to)) {
      const path = [],
        segments = [];
      for (let node = current; node; node = node.parent) {
        path.push(node.label || node.at);
        if (node.source) segments.push(node.source);
      }
      return {
        at: current.at,
        path: path.reverse(),
        ...(details ? { segments: segments.reverse() } : {}),
        km: current.km,
        minutes: current.minutes,
      };
    }
    for (const edge of graph.get(u) || []) {
      const v = key(edge.at);
      const candidate = {
        at: edge.at,
        label: edge.label,
        source: edge.source,
        parent: current,
        km: current.km + edge.km,
        minutes:
          current.minutes == null || !edge.minutes
            ? null
            : current.minutes + edge.minutes,
      };
      if (!best.has(v) || compare(candidate, best.get(v)) < 0) {
        best.set(v, candidate);
        queue.push(candidate);
      }
    }
  }
}
export function occupants(q) {
  const children = q.minors ?? [];
  check(Array.isArray(children), "Liste d’enfants invalide.");
  for (const x of children) {
    number(x.age, 0, 17, true);
    check(
      ["Avec adulte", "Chambre propre"].includes(x.sharing),
      "Précisez le partage de chambre de chaque enfant.",
    );
  }
  return (
    number(q.adults, 1, 999, true) +
    number(q.children, 0, 999, true) +
    children.length
  );
}

function allocation(q, people) {
  const rooms = ["single", "double", "triple", "quad"].map((k) =>
    number(q[k] ?? 0, 0, 999, true),
  );
  const beds = rooms.reduce((a, n, i) => a + n * (i + 1), 0);
  const required =
    people - (q.minors || []).filter((x) => x.sharing === "Avec adulte").length;
  check(
    !beds || beds === required,
    "La répartition des chambres doit couvrir les voyageurs hors enfants partageant le lit.",
  );
  return {
    count: rooms.reduce((a, n) => a + n, 0),
    required,
    largest: rooms.findLastIndex((n) => n > 0) + 1,
  };
}

// Borders are inclusive. Refuse overlapping matches rather than guessing which tariff wins.
function childPrice(x, q, r, price, detail) {
  const n = q.minors.length + q.children;
  const matches = (r.childRules || []).filter(
    (y) =>
      x.age >= y.minAge &&
      x.age <= y.maxAge &&
      x.sharing === y.sharing &&
      q.adults >= (y.minAdults || 0) &&
      n >= (y.minChildren || 0) &&
      (!y.maxChildren || n <= y.maxChildren),
  );
  check(matches.length <= 1, "Plusieurs règles enfant applicables à " + r.name);
  const y = matches[0];
  if (!y) {
    detail.push(x.age + " ans · plein tarif");
    return price;
  }
  check(
    ["Gratuit", "Forfait", "Réduction %"].includes(y.method),
    "Condition enfant inconnue.",
  );
  const amount =
    y.method === "Gratuit"
      ? 0
      : y.method === "Forfait"
        ? number(y.value)
        : price * (1 - number(y.value, 0, 100) / 100);
  detail.push(x.age + " ans · " + y.method + " · " + cents(amount));
  if (y.note) detail.push(y.note);
  return amount;
}

// The free traveller must be in addition to the paying travellers. Staff are outside the group.
function freePlaces(q, target, n) {
  const every = number(q.focEvery ?? 0, 0, 999, true);
  if (!every || q.focTarget !== target) return 0;
  const staff = target !== "Voyageur";
  const eligible = Math.floor(
    (q.adults + q.children) / (every + (staff ? 0 : 1)),
  );
  return Math.min(n, Math.max(eligible, staff && q.forceFoc === "Oui" ? 1 : 0));
}

function contractFree(r, pax) {
  if (!r.contractPaying && !r.contractFree) return 0;
  const paying = number(r.contractPaying, 1, 999, true);
  const free = number(r.contractFree, 1, 999, true);
  return (
    Math.floor(pax / (paying + free)) * free +
    Math.max(0, (pax % (paying + free)) - paying)
  );
}

export function lodging(
  q,
  l,
  nights,
  people,
  overridePrice,
  period,
  selling = false,
) {
  const r = l.rate;
  const plan = l.plan || r.board;
  const baseGrid = r.plans?.find((x) => x.plan === plan);
  const grid = { ...baseGrid };
  if (period?.useExtras === "Oui")
    for (const key of [
      "singleRate",
      "driver",
      "localGuide",
      "leader",
      "tripleRate",
      "quadRate",
    ])
      if (period[key]) grid[key] = period[key];
  const price = number(overridePrice ?? grid?.rate ?? r.price);
  const detail = [];
  const alerts = [];
  if (r.plans?.length && !baseGrid && !period)
    alerts.push("pension sans grille · tarif de base à vérifier");
  const full = q.adults + q.children;
  const contract = contractFree(r, full);
  check(
    !contract || !(q.focEvery && q.focTarget === "Voyageur"),
    "Choisissez une seule gratuité voyageur, contrat ou devis.",
  );
  const free = contract || freePlaces(q, "Voyageur", full);
  let amount = mul(price, full - free);
  for (const [key, beds] of [
    ["triple", 3],
    ["quad", 4],
  ]) {
    const value = grid[key + "Rate"];
    if (!value || !q[key]) continue;
    check(
      !selling,
      "Prix de vente manquant pour la chambre " +
        (beds === 3 ? "triple" : "quadruple") +
        ".",
    );
    check(
      !free && !q.minors?.some((x) => x.sharing === "Chambre propre"),
      "Précisez le coût manuel pour combiner occupation spéciale et gratuité ou chambre enfant.",
    );
    amount = sum(amount, mul(q[key], beds, sum(number(value), -price)));
    detail.push(q[key] + " × " + beds + " pers. · " + value);
  }
  if (free) detail.push(free + " gratuité(s) voyageur hors suppléments");
  for (const x of q.minors || [])
    amount = sum(amount, childPrice(x, q, r, price, detail));
  const single = number(grid?.singleRate ?? r.singleRate ?? 0);
  if (q.single) {
    if (!single) alerts.push("supplément single à vérifier");
    amount = sum(amount, mul(q.single, single));
    detail.push(q.single + " suppl. single · " + single);
  }
  const drivers = number(l.drivers ?? 0, 0, 999, true);
  if (drivers) {
    const rate = number(grid?.driver ?? r.driver ?? 0);
    if (!rate) alerts.push("tarif chauffeur à vérifier");
    amount = sum(amount, mul(drivers, rate));
    detail.push(drivers + " chauffeur(s) · " + rate);
  }
  function staff(target, n, contractRate, withSingle) {
    number(n, 0, 999, true);
    if (!n) return 0;
    const free = freePlaces(q, target, n);
    const singleExtra =
      withSingle === "Oui" && (target === "Accompagnateur" || !contractRate);
    if (singleExtra && !single && n > free)
      alerts.push("supplément single " + target + " à vérifier");
    const rate = sum(
      number(contractRate ?? 0) || price,
      singleExtra ? single : 0,
    );
    detail.push(
      target +
        " · " +
        (n - free) +
        " × " +
        rate +
        (free ? " · " + free + " offert(s)" : ""),
    );
    return mul(n - free, rate);
  }
  const leader = staff(
    "Accompagnateur",
    q.leaders ?? 0,
    grid?.leader ?? r.leader,
    q.leaderSingle,
  );
  amount = sum(amount, leader);
  const guide = staff(
    "Guide",
    q.localGuides ?? 0,
    grid?.localGuide ?? r.localGuide,
    q.guideSingle,
  );
  return {
    price,
    amount: mul(amount, nights),
    leader: mul(leader, nights),
    single: mul(q.single || 0, single, nights),
    guide: mul(guide, nights),
    detail,
    alerts,
  };
}

export function divisor(currency, fx, usdFx, rates) {
  if (currency && !["EUR", "USD", "MGA"].includes(currency)) {
    const rate = rates?.[currency]?.cost;
    check(rate > 0, "Cours de coût absent · " + currency);
    return number(rate, 0.00000001);
  }
  if (currency === "USD") {
    check(usdFx > 0, "Renseignez le cours de coût en dollars par euro.");
    return number(usdFx, 0.000001);
  }
  check(
    !currency || currency === "EUR" || currency === "MGA",
    "Devise de coût non prise en charge.",
  );
  return currency === "MGA" ? number(fx, 0.0001) : 1;
}

export function applicablePeriod(rate, plan, day) {
  const available = (rate.periods || []).filter(
    (p) => p.from <= day && p.to >= day,
  );
  const exact = available.filter(
    (p) =>
      p.plan &&
      p.plan === plan &&
      p.plan !== "Toutes" &&
      p.plan !== "Non précisée",
  );
  const selected = exact.length
    ? exact
    : available.filter(
        (p) => !p.plan || p.plan === "Toutes" || p.plan === "Non précisée",
      );
  check(
    selected.length <= 1,
    "Périodes superposées · " + rate.name + " · " + day,
  );
  check(
    selected[0]?.closed !== "Oui",
    "Période fermée · " + rate.name + " · " + day,
  );
  return selected[0];
}

// Each inbound leg and its extra kilometres belong to the first day of that stop.
// Per-day adjustments are separate and do not replace the inbound distance.
function kilometresByDay(route, l, billableDays) {
  const km = Array(billableDays).fill(0);
  let i = 0;
  for (const s of route) {
    check(
      i < billableDays || !(s.km + s.extra),
      "Durée véhicule trop courte pour les trajets sélectionnés.",
    );
    if (i < billableDays) km[i] = sum(s.km, s.extra);
    i += Math.max(1, s.nights);
  }
  for (const d of l.daily || []) km[d.day - 1] = sum(km[d.day - 1], d.km || 0);
  return km;
}

function resolveRate(
  q,
  l,
  nights,
  people,
  qty,
  serviceDate,
  billableDays,
  route,
  vehicleCount,
  mode,
) {
  const r = l.rate;
  const result = resolveBase(
    q,
    l,
    nights,
    people,
    qty,
    serviceDate,
    billableDays,
    route,
    vehicleCount,
    mode,
  );
  if (!vehicleCount || l.manual === "Oui") return result;
  const multiplier = vehicleCount * l.count;
  if (r.driverMode === "Chauffeur en supplément" && l.includeDriver === "Oui") {
    const value = mul(number(r.driverDaily), billableDays, multiplier);
    result.raw = sum(result.raw, value);
    for (const row of result.dailyCosts || [])
      row.raw = sum(row.raw, mul(r.driverDaily, multiplier));
    result.notes.push("Chauffeur · " + cents(value));
  }
  const empty = emptyRuns(l, r, multiplier);
  result.emptyKm = empty.km;
  result.raw = sum(result.raw, empty.amount);
  if (result.dailyCosts)
    result.dailyCosts[0].raw = sum(result.dailyCosts[0].raw, empty.amount);
  result.notes.push(
    ...empty.notes,
    ...(l.overrides || []).map(
      (x) =>
        "Dérogation · " +
        x.field +
        " · " +
        x.value +
        " " +
        x.currency +
        " · " +
        x.reason,
    ),
  );
  result.alerts.push(...empty.alerts);
  return result;
}
function automaticProtection(q, l) {
  return (
    l.manual !== "Oui" &&
    (q.protections || l.rate.ownProtection === "Oui") &&
    l.protectionSource !== "Déjà protégé" &&
    l.rate.alreadyProtected !== "Oui" &&
    !(l.protect === "Oui" && l.protectionSource === "Montant confirmé")
  );
}
function purchaseDate(q, l, day) {
  return automaticProtection(q, l) && day > l.rate.to ? l.rate.to : day;
}
function resolveBase(
  q,
  l,
  nights,
  people,
  qty,
  serviceDate,
  billableDays,
  route,
  vehicleCount,
  mode,
) {
  const r = l.rate,
    selling = mode === "Vente";
  const manual = l.manual === "Oui";
  const minimum =
    vehicleCount && !manual && !selling ? number(r.dailyMinimum ?? 0) : 0;
  const fuel = vehicleCount && !manual && l.addFuel === "Oui";
  if (fuel)
    check(
      r.fuelPer100 > 0 && r.fuelPrice > 0,
      "Renseignez la consommation et le prix du litre.",
    );
  check(!selling || !manual, "Coût manuel sans prix de vente · " + r.name);
  const mixed = vehicleCount && r.mixed === "Oui" && !manual;
  if (mixed)
    check(
      r.unit === "Véhicule / jour" && r.kmRate != null,
      "Renseignez le tarif kilométrique mixte.",
    );
  const last = date(serviceDate, billableDays - 1);
  const dailyCosts =
    !selling &&
    automaticProtection(q, l) &&
    last > r.to &&
    billableDays > 1 &&
    (serviceDate <= r.to || last.slice(0, 4) !== serviceDate.slice(0, 4))
      ? []
      : undefined;
  if (
    !dailyCosts &&
    !mixed &&
    !r.periods?.length &&
    !minimum &&
    !fuel &&
    !selling
  )
    return unitRate(q, l, nights, people, qty, serviceDate, billableDays);
  const plan = l.plan || r.board;
  const hotel = r.unit === "Personne / nuit" && r.kind === "Hébergement";
  const grid = hotel && r.plans?.find((x) => x.plan === plan);
  const mileage = vehicleCount ? kilometresByDay(route, l, billableDays) : [];
  const alerts = new Set(),
    notes = new Set(),
    parts = new Map();
  let raw = 0,
    leaderRaw = 0,
    singleRaw = 0,
    guideRaw = 0,
    price = 0,
    added = 0,
    fuelCost = 0;
  for (let index = 0; index < billableDays; index++) {
    const day = date(serviceDate, index);
    const period = applicablePeriod(
      r,
      plan,
      selling ? day : purchaseDate(q, l, day),
    );
    if (manual) continue;
    const sales = period ? period.sale : grid ? grid.sale : r.sale;
    if (selling)
      check(sales > 0, "Prix de vente absent · " + r.name + " · " + day);
    const unit = number(
      selling ? sales : (period?.price ?? (grid ? grid.rate : r.price)),
    );
    const dayQty =
      r.unit === "Kilomètre"
        ? mul(mileage[index], vehicleCount, l.count)
        : qty / billableDays;
    const daily = (l.daily || [])
      .filter((x) => x.day === index + 1)
      .map((x) => ({ ...x, day: 1 }));
    const result = unitRate(
      q,
      { ...l, daily },
      nights,
      people,
      dayQty,
      day,
      1,
      unit,
      selling,
      qty ? 1 : 0,
      period,
    );
    if (index === 0) price = result.price;
    parts.set(result.price, (parts.get(result.price) || 0) + 1);
    for (const a of result.alerts) alerts.add(a);
    for (const note of result.notes)
      notes.add(note.replace(/^J1 · /, "J" + (index + 1) + " · "));
    if (mixed && !selling) {
      const km = mileage[index],
        count = vehicleCount * l.count;
      const distance = mul(km, number(r.kmRate), count);
      result.beforeExtras = sum(result.beforeExtras, distance);
      result.raw = sum(result.raw, distance);
      const driver =
        r.driverMode === "Chauffeur en supplément" && l.includeDriver === "Oui"
          ? r.driverDaily
          : 0;
      notes.add(
        "J" +
          (index + 1) +
          " · " +
          count +
          " véhicule(s) × (" +
          cents(result.beforeExtras / count - km * r.kmRate) +
          " + " +
          km +
          " km × " +
          r.kmRate +
          " + minimum complément " +
          cents(Math.max(0, minimum - result.beforeExtras / count)) +
          " + chauffeur " +
          driver +
          ")",
      );
    }
    const floor = Math.max(
      0,
      sum(mul(minimum, vehicleCount, l.count), -result.beforeExtras),
    );
    added = sum(added, floor);
    raw = sum(raw, result.raw, floor);
    guideRaw = sum(guideRaw, result.guideRaw);
    leaderRaw = sum(leaderRaw, result.leaderRaw);
    singleRaw = sum(singleRaw, result.singleRaw);
    const dayFuel = fuel
      ? mul(
          mileage[index],
          vehicleCount,
          l.count,
          number(r.fuelPer100),
          number(r.fuelPrice),
          0.01,
        )
      : 0;
    fuelCost = sum(fuelCost, dayFuel);
    dailyCosts?.push({
      day,
      raw: sum(result.raw, floor, dayFuel),
      guide: result.guideRaw,
    });
  }
  if (manual)
    return unitRate(q, l, nights, people, qty, serviceDate, billableDays);
  if (r.periods?.length)
    for (const [amount, n] of parts) notes.add(n + " j × tarif " + amount);
  if (added) notes.add("Complément minimum · " + cents(added));
  if (fuel) notes.add("Carburant · " + cents(fuelCost));
  return {
    raw: sum(raw, fuelCost),
    dailyCosts,
    leaderRaw,
    singleRaw,
    price,
    guideRaw,
    notes: [...notes],
    alerts: [...alerts],
  };
}

function unitRate(
  q,
  l,
  nights,
  people,
  qty,
  serviceDate,
  billableDays,
  override,
  selling = false,
  pricedNights = nights,
  period,
) {
  const r = l.rate;
  if (l.manual === "Oui")
    return {
      price: number(r.price),
      raw: number(l.manualCost),
      guideRaw: 0,
      notes: ["Coût manuel intégral"],
      alerts: [],
    };
  if (r.kind === "Parc" && r.unit === "Personne" && l.paxBilled)
    people = number(l.paxBilled, 1, people, true);
  const tiers = (r.tiers || []).filter(
    (t) =>
      people >= t.minPax &&
      people <= t.maxPax &&
      nights >= t.minStay &&
      nights <= t.maxStay,
  );
  check(tiers.length <= 1, "Paliers superposés · " + r.name);
  const tier = tiers[0];
  const fixed = tier?.method === "Tarif fixe" ? number(tier.value) : undefined;
  check(
    !selling || fixed === undefined,
    "Palier fixe sans tarif de vente · " + r.name,
  );
  const hotel = r.unit === "Personne / nuit" && r.kind === "Hébergement";
  if (hotel && fixed != null && (q.triple || q.quad)) {
    const plan = r.plans?.find((x) => x.plan === (l.plan || r.board));
    check(
      !(
        (q.triple && (plan?.tripleRate || period?.tripleRate)) ||
        (q.quad && (plan?.quadRate || period?.quadRate))
      ),
      "Séparez le palier fixe du tarif triple ou quadruple.",
    );
  }
  const info = hotel
    ? lodging(q, l, pricedNights, people, fixed ?? override, period, selling)
    : null;
  const price = number(info?.price ?? fixed ?? override ?? r.price);
  let raw = info ? mul(info.amount, l.count) : mul(qty, price);
  const guideRaw = info ? mul(info.guide, l.count) : 0;
  const notes = info?.detail || [];
  const alerts = info?.alerts || [];
  if (tier) {
    check(
      ["Tarif fixe", "Réduction %", "Remise unitaire"].includes(tier.method),
      "Type de palier inconnu.",
    );
    if (tier.method === "Réduction %")
      raw = mul(raw, sum(100, -number(tier.value, 0, 100)), 0.01);
    if (tier.method === "Remise unitaire")
      raw = sum(raw, -mul(qty, number(tier.value)));
    number(raw);
    notes.push("Palier · " + tier.method + " " + tier.value);
    if (tier.note) notes.push(tier.note);
  }
  if (r.unit === "Véhicule / jour") {
    const keys = {
      Journée: "fullDay",
      "Demi-journée": "halfDay",
      Overland: "overland",
      "À vide": "emptyDay",
    };
    for (const d of l.daily || []) {
      if (!d.usage || d.usage === "Standard") continue;
      check(!selling, "Usage spécial sans tarif de vente · " + r.name);
      check(!tier, "Séparez les journées spéciales du palier de groupe.");
      const rate = r[keys[d.usage]];
      check(rate > 0, "Tarif " + d.usage + " manquant pour le jour " + d.day);
      raw = sum(raw, mul(sum(number(rate), -price), qty / billableDays));
      notes.push("J" + d.day + " · " + d.usage + " · " + rate);
    }
  }
  const roleFactor = mul(
    l.count,
    tier?.method === "Réduction %" ? mul(sum(100, -tier.value), 0.01) : 1,
  );
  const leaderRaw = mul(info?.leader || 0, roleFactor),
    singleRaw = mul(info?.single || 0, roleFactor);
  if (
    tier?.method === "Remise unitaire" &&
    l.customMarkup !== "Oui" &&
    q.roleRates?.some(
      (x) =>
        (x.role === "Accompagnateur" && leaderRaw) ||
        (x.role === "Single voyageur" && singleRaw),
    )
  )
    throw Error(
      "Remise unitaire non ventilée · choisissez une majoration de prestation.",
    );
  const beforeExtras = raw;
  const last = date(serviceDate, Math.max(0, billableDays - 1));
  for (const x of r.special || []) {
    if (x.when < serviceDate || x.when > last) continue;
    check(
      ["Personne", "Groupe", "Adulte", "Enfant", "Bébé"].includes(x.basis),
      "Base du supplément invalide.",
    );
    const infants = (q.minors || []).filter(
      (y) => y.category === "Bébé",
    ).length;
    if (!["Groupe", "Personne"].includes(x.basis))
      check(
        people === q.adults + q.children + (q.minors || []).length,
        "Ventilez manuellement les suppléments par âge pour les entrées partielles.",
      );
    const quantity = {
      Groupe: 1,
      Personne: people,
      Adulte: q.adults,
      Enfant: q.children + (q.minors || []).length - infants,
      Bébé: infants,
    }[x.basis];
    if (!quantity) continue;
    raw = sum(raw, mul(number(x.value), l.count, quantity));
    notes.push(x.when + " · " + x.value + " / " + x.basis);
  }
  return {
    price,
    raw,
    guideRaw,
    notes,
    alerts,
    beforeExtras,
    leaderRaw,
    singleRaw,
  };
}

const feeDecimal = (f, people, days, fx, usdFx, rates) =>
  new D(number(f.fees))
    .times(
      f.feeMode === "Personne / jour"
        ? people * (days + 1)
        : f.feeMode === "Personne"
          ? people
          : 1,
    )
    .div(divisor(f.currency, fx, usdFx, rates));
export const feeTotal = (...args) => feeDecimal(...args).toNumber();
function vehicleExtras(l, days) {
  let km = 0;
  const seen = new Set();
  for (const d of l.daily || []) {
    check(
      Number.isInteger(d.day) && d.day >= 1 && d.day <= days,
      "Jour relatif hors de la période du véhicule.",
    );
    check(!seen.has(d.day), "Plusieurs usages pour le même jour de véhicule.");
    seen.add(d.day);
    check(
      !d.usage || d.usage === "Standard" || l.rate.unit === "Véhicule / jour",
      "Cet usage nécessite un contrat par véhicule et par jour.",
    );
    km = sum(km, number(d.km ?? 0));
  }
  return km;
}
