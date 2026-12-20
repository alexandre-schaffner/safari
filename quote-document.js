import { displayRate } from "./currencies.js";
import { serviceOrder, serviceTime } from "./contract-extra.js";
import { roomSummary } from "./quote-extra.js";
import { date } from "./calc.js";

// The detailed quote follows the agency's historical client document: a cover,
// a header block, the itinerary at a glance, the list of services, the full
// itinerary and the price grid. Like the text document, it only reads public
// fields of the quote.

const esc = (text) =>
  String(text ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
// Strings placed in @page margin boxes are CSS, not HTML.
const cssString = (text) =>
  '"' +
  String(text ?? "")
    .replace(/[\\"]/g, "\\$&")
    .replace(/[\n\r<>]/g, " ") +
  '"';

const types = {
  Hébergement: ["ACC", "Hébergement", "Accommodation"],
  Transport: ["VEH", "Véhicule", "Vehicle"],
  Transfert: ["TRF", "Transfert", "Transfer"],
  Vol: ["FLT", "Vol", "Flight"],
  Charter: ["CHT", "Charter", "Charter"],
  Parc: ["PRK", "Parc", "Park"],
  Excursion: ["EXC", "Excursion", "Excursion"],
  Repas: ["MEA", "Repas", "Meal"],
  Guide: ["GDE", "Guide", "Guide"],
};
const other = ["XTR", "Autre", "Extra"];
// What the "Activity" column of the itinerary at a glance lists; taxes,
// vehicles and guides stay in the services list.
const activities = [
  "Excursion",
  "Parc",
  "Transfert",
  "Vol",
  "Charter",
  "Repas",
];
const boards = {
  BO: ["chambre seule", "room only"],
  BB: ["petit déjeuner", "bed and breakfast"],
  HB: ["demi-pension", "half board"],
  FB: ["pension complète", "full board"],
  DBB: ["dîner et petit déjeuner", "dinner, bed and breakfast"],
  LBB: ["déjeuner et petit déjeuner", "lunch, bed and breakfast"],
  BBL: ["petit déjeuner et déjeuner", "bed, breakfast and lunch"],
  LDBB: [
    "déjeuner, dîner et petit déjeuner",
    "lunch, dinner, bed and breakfast",
  ],
  DBBL: [
    "dîner, petit déjeuner et déjeuner",
    "dinner, bed, breakfast and lunch",
  ],
};
const roads = {
  Goudronnée: ["route goudronnée", "tarred road"],
  Piste: ["piste", "dirt track"],
  Mixte: ["route et piste", "tarred road and track"],
};

export function detailedQuote(q, r, v, context = {}, gallery = "") {
  const en = q.language === "Anglais";
  const local = (fr, engl) => (en ? engl : fr);
  const agency = context.agency || {};
  const supplierName = context.supplier || (() => "");
  const currency = /^[A-Z]{3}$/.test(q.outputCurrency)
    ? q.outputCurrency
    : "EUR";
  const digits = q.rates?.[currency]?.digits ?? (currency === "MGA" ? 0 : 2);
  const rate = displayRate(q);
  // Figures keep the French format in both languages, as in the agency's
  // historical documents.
  const amount = new Intl.NumberFormat("fr-FR", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
  const money = (x) =>
    rate > 0
      ? amount.format(x * rate)
      : local("Cours manquant", "Missing rate");
  const day = (d) =>
    new Intl.DateTimeFormat("fr-FR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      timeZone: "UTC",
    }).format(new Date(d));
  const end = q.until || date(q.start, r.days);
  const issued = context.today || new Date().toISOString().slice(0, 10);
  const number = q.reference
    ? q.reference + (v ? "-" + v : "")
    : local("Nouveau devis", "New quote");
  const agencyName = agency.name || "";
  const visible = (l) =>
    l.costState !== "Exclu" &&
    l.beneficiary !== "Chauffeur" &&
    l.rate.hide !== "Oui" &&
    !(l.rate.kind === "Guide" && q.guide === "Sans guide");
  const publicName = (l) =>
    l.direction === "Retour" && l.rate.returnName
      ? l.rate.returnName
      : l.rate.name;
  const board = (l) => {
    const value = l.plan || l.rate.board;
    return value && value !== "Non précisée" ? value : "";
  };
  const optional = (l) => l.rate.kind === "Guide" && q.guide === "Les deux";

  // One row per day of the trip; a stop covers its nights, the last stop
  // without nights gives the final day.
  const days = [];
  const services = [];
  let elapsed = 0;
  q.stops.forEach((s) => {
    const span = Math.max(1, s.nights);
    const first = elapsed + 1;
    for (let n = 0; n < span; n++)
      days.push({
        day: first + n,
        place: s.name,
        hotel: "",
        board: "",
        what: [],
      });
    for (const l of serviceOrder(s.items)) {
      if (!visible(l)) continue;
      const a = l.rate;
      const at = first + Number(l.offset || 0);
      const hotel = a.kind === "Hébergement";
      const nights = hotel ? Number(l.duration || s.nights) || 1 : 1;
      for (let n = 0; n < (hotel ? nights : 1); n++) {
        const row = days.find((d) => d.day === at + n);
        if (!row) continue;
        if (hotel) {
          row.hotel ||= publicName(l);
          row.board ||= board(l);
        } else if (activities.includes(a.kind)) row.what.push(publicName(l));
      }
      // The supplier column names the company; the service column what is
      // sold: the room and board for a hotel, the public name otherwise.
      const supplier = supplierName(a.supplier) || publicName(l);
      services.push({
        day: at,
        type: (types[a.kind] || other)[0],
        supplier,
        service:
          hotel || supplier === publicName(l)
            ? a.detail || publicName(l)
            : [publicName(l), a.detail].filter(Boolean).join(" · "),
        time: serviceTime(l),
        optional: optional(l),
      });
    }
    elapsed += s.nights;
  });
  const lastDay = elapsed + 1;
  if (!days.some((d) => d.day === lastDay) && q.stops.length)
    days.push({
      day: lastDay,
      place: q.stops.at(-1).name,
      hotel: "",
      board: "",
      what: [],
    });
  days.sort((a, b) => a.day - b.day);

  const usedBoards = [...new Set(days.map((d) => d.board))].filter(
    (b) => boards[b],
  );
  const usedTypes = [...new Set(services.map((s) => s.type))];
  const typeName = (code) =>
    (Object.values(types).find((t) => t[0] === code) || other)[en ? 2 : 1];

  const band = (title, extra = "") =>
    `<h2 class="dq-band"${extra}><span>${esc(title)}</span></h2>`;
  const table = (head, rows, cls = "") =>
    `<table class="dq-table ${cls}"><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table>`;

  const cover = `<section class="dq-cover">
<div class="dq-cover-top"><p class="dq-cover-title">${esc(q.title)}</p>${agency.photo ? `<img class="dq-logo" src="${esc(agency.photo)}" alt="${esc(agencyName)}">` : agencyName ? `<p class="dq-wordmark">${esc(agencyName)}</p>` : ""}</div>
${q.displayClient ? `<p class="dq-cover-client">${esc(q.displayClient)}</p>` : ""}
${agencyName ? `<p class="dq-prepared">${esc(local("Ce voyage a été préparé par ", "This tour was prepared by ") + agencyName)}</p>` : ""}
<address class="dq-agency">${agencyName ? `<b>${esc(agencyName)}</b>` : ""}${[
    agency.address,
    agency.phone && local("Tél. ", "Tel ") + agency.phone,
  ]
    .filter(Boolean)
    .map((x) => `<span>${esc(x)}</span>`)
    .join(
      "",
    )}${agency.email || agency.website ? `<span class="dq-gap"></span>` : ""}${agency.email ? `<span>${esc(agency.email)}</span>` : ""}${agency.website ? `<b>${esc(agency.website)}</b>` : ""}</address>
</section>`;

  const facts = [
    [local("Numéro de devis", "Tour Number"), number],
    [local("Nom du voyage", "Tour Name"), q.title],
    [local("Client", "Client"), q.customer?.name],
    [
      local("Validité", "Validity"),
      day(q.start) + local(" au ", " to ") + day(end),
    ],
    q.validUntil && [
      local("Offre valable jusqu’au", "Offer valid until"),
      day(q.validUntil),
    ],
    [local("Arrivée", "Arrival"), q.arrival || q.stops[0]?.name],
    [local("Départ", "Departure"), q.departure || q.stops.at(-1)?.name],
  ].filter((x) => x && x[1]);
  const header = `<section class="dq-head"><dl>${facts.map(([k, x]) => `<dt>${esc(k)}</dt><dd>${esc(x)}</dd>`).join("")}</dl>${q.seller ? `<p class="dq-owner">${esc(local("Responsable du dossier : ", "Head of File : ") + q.seller)}</p>` : ""}</section>`;

  const glance =
    band(local("Le voyage en bref", "Itinerary at a glance")) +
    table(
      [
        local("Jour", "Day"),
        local("Lieu", "Location"),
        local("Hébergement", "Supplier"),
        local("Pension", "MealPlan"),
        local("Activité", "Activity"),
      ],
      days.map(
        (d) =>
          `<tr><td>${d.day}</td><td>${esc(d.place)}</td><td>${esc(d.hotel)}</td><td>${esc(d.board)}</td><td>${esc(d.what.join(" · "))}</td></tr>`,
      ),
      "dq-glance",
    ) +
    (usedBoards.length
      ? `<p class="dq-legend">${esc(usedBoards.map((b) => b + " · " + boards[b][en ? 1 : 0]).join(", "))}</p>`
      : "");

  const list =
    band(local("Prestations du devis", "Quotation Services")) +
    table(
      [
        local("Jour", "Day"),
        local("Type", "Type"),
        local("Prestataire", "Supplier"),
        local("Prestation", "Service"),
        local("Heure", "Start at"),
        local("Opt.", "Opt."),
      ],
      services.map(
        (s) =>
          `<tr><td class="dq-num">${s.day}</td><td>${s.type}</td><td>${esc(s.supplier)}</td><td>${esc(s.service)}</td><td>${esc(s.time)}</td><td class="dq-box" aria-label="${s.optional ? local("En option", "Optional") : local("Inclus", "Included")}">${s.optional ? "☒" : "☐"}</td></tr>`,
      ),
      "dq-services",
    ) +
    (usedTypes.length
      ? `<p class="dq-legend">${esc(usedTypes.map((t) => t + " · " + typeName(t)).join(", "))}${services.some((s) => s.optional) ? esc(local(" · ☒ en option", " · ☒ optional")) : ""}</p>`
      : "");

  let at = 0;
  const legs = q.stops
    .map((s) => {
      const first = at + 1,
        last = at + Math.max(1, s.nights);
      at += s.nights;
      const items = serviceOrder(s.items).filter(visible);
      const hotels = items.filter((l) => l.rate.kind === "Hébergement");
      const small = items.filter(
        (l) => !["Hébergement", "Guide", "Transport"].includes(l.rate.kind),
      );
      const road = roads[s.road];
      const route = [
        s.km > 0 && local("Distance : ", "Distance : ") + s.km + " km",
        s.drive && local("Temps de route : ", "Driving time : ") + s.drive,
        road && road[en ? 1 : 0],
      ].filter(Boolean);
      return `<div class="dq-leg"><h3><span>${esc(local("Jour ", "Day ") + (first === last ? first : first + "–" + last))}</span>${esc(s.name)}</h3>${route.length ? `<p class="dq-route">${esc(route.join(" / "))}</p>` : ""}${s.description ? `<p class="dq-text">${esc(s.description)}</p>` : ""}${small.length ? `<p class="dq-small">${small.map((l) => esc(publicName(l))).join("<br>")}</p>` : ""}${hotels.map((l) => `<p class="dq-hotel">${esc([publicName(l), board(l)].filter(Boolean).join(" · "))}</p>`).join("")}</div>`;
    })
    .join("");
  const full =
    band(
      local("Itinéraire détaillé", "Quotation Full Itinerary"),
      ' style="break-before:page"',
    ) + legs;

  // Price grid: one column per guide option, one block per period.
  const options = [];
  if (q.guide !== "Avec guide")
    options.push(["base", local("Sans guide", "Without guide")]);
  if (q.guide !== "Sans guide")
    options.push(["guided", local("Avec guide local", "With local guide")]);
  const minors = q.minors || [];
  const count = (category, sharing) =>
    minors.filter(
      (x) =>
        (x.category || "Enfant") === category &&
        (!sharing || x.sharing === sharing),
    ).length;
  const party = [
    [local("Adultes", "Adult"), q.adults],
    q.children > 0 && [
      local("Enfants plein tarif", "Child at full rate"),
      q.children,
    ],
    [
      local("Enfants avec adulte", "Child sharing with adult"),
      count("Enfant", "Avec adulte"),
    ],
    [
      local("Enfants en chambre propre", "Child in own room"),
      count("Enfant", "Chambre propre"),
    ],
    [
      local("Jeunes avec adulte", "Young sharing with adult"),
      count("Jeune", "Avec adulte"),
    ],
    [
      local("Jeunes en chambre propre", "Young in own room"),
      count("Jeune", "Chambre propre"),
    ],
    [local("Bébés", "Infant"), count("Bébé")],
    [local("Accompagnateurs", "Tour leader"), q.leaders || 0],
    [
      local("Guides locaux", "Local guide"),
      q.guide === "Sans guide" ? 0 : q.localGuides || 1,
    ],
  ].filter(Boolean);
  const vehicles = [
    ...new Set(
      q.stops.flatMap((s) =>
        s.items
          .filter((l) => l.rate?.kind === "Transport" && visible(l))
          .map((l) =>
            [
              (l.vehicles || 1) + " ×",
              l.rate.vehicle || l.rate.detail || l.rate.name,
              l.rate.capacity > 0 &&
                "(" + l.rate.capacity + local(" places)", " seats)"),
            ]
              .filter(Boolean)
              .join(" "),
          ),
      ),
    ),
  ];
  const block = (title, row, label) => {
    const lines = row.withoutLeader
      ? [
          [label + local(" · avec accompagnateur", " · with tour leader"), row],
          [
            label + local(" · sans accompagnateur", " · without tour leader"),
            { ...row.withoutLeader, people: row.people },
          ],
        ]
      : [[label, row]];
    return `<tbody class="dq-period"><tr class="dq-period-head"><th>${esc(title)}</th>${options.map(([, name]) => `<th colspan="2">${esc(name)}</th>`).join("")}</tr>${lines
      .map(
        ([text, x]) =>
          `<tr><td>${esc(text)}</td>${options.map(([k]) => `<td class="dq-num">${money(x[k].pp)} × ${x.people} =</td><td class="dq-num">${money(x[k].sale)}</td>`).join("")}</tr>`,
      )
      .join(
        "",
      )}<tr class="dq-total"><td>${esc(local("Total", "Total"))}</td>${options.map(([k]) => `<td></td><td class="dq-num">${money(lines.at(-1)[1][k].sale)}</td>`).join("")}</tr></tbody>`;
  };
  const perPerson = (row) =>
    [local("Par personne", "Per person"), roomSummary(row)]
      .filter(Boolean)
      .join(" · ");
  const periods = [
    block(day(q.start) + "–" + day(end), r, perPerson(q)),
    ...(r.departures || []).map((d) =>
      block(day(d.start) + "–" + day(d.end), d, perPerson(d)),
    ),
    ...(r.patterns || []).map((p) =>
      block(
        local("Variante · ", "Variant · ") +
          p.people +
          local(" voyageurs", " travellers"),
        p,
        perPerson(p),
      ),
    ),
  ];
  const price =
    band(
      local("Prix par personne", "Price per Pax"),
      ' style="break-before:page"',
    ) +
    `<p class="dq-currency">${esc(local("Prix en ", "Prices in ") + ({ EUR: local("euros (EUR)", "Euro (EUR)"), USD: local("dollars US (USD)", "US dollars (USD)"), MGA: local("ariary (MGA)", "Ariary (MGA)") }[currency] || currency))}</p>` +
    `<ul class="dq-party">${party.map(([k, n]) => `<li>${esc(k)} : <b>${n}</b></li>`).join("")}</ul>` +
    (vehicles.length
      ? `<p class="dq-vehicle">${esc(local("Véhicule : ", "Using ") + vehicles.join(", "))}</p>`
      : "") +
    `<div class="dq-price-box"><table class="dq-prices">${periods.join("")}</table></div>`;

  const notes = [
    q.included && [local("Inclus", "Included"), q.included],
    q.excluded && [local("Non inclus", "Excluded"), q.excluded],
  ]
    .filter(Boolean)
    .map(
      ([k, x]) =>
        `<h3 class="dq-note-title">${esc(k)}</h3><p class="dq-text">${esc(x)}</p>`,
    )
    .join("");

  const pageCss = `<style>@page{size:A4;margin:18mm 16mm 18mm;@top-left{content:${cssString(local("Devis ", "Tour Number ") + number)};font:600 9pt DM,system-ui,sans-serif}@top-right{content:${cssString(day(issued))};font:600 9pt DM,system-ui,sans-serif}@bottom-left{content:${cssString(agencyName)};font:600 9pt DM,system-ui,sans-serif}@bottom-right{content:counter(page) "/" counter(pages);font:600 9pt DM,system-ui,sans-serif}}@page:first{@top-left{content:none}@top-right{content:none}@bottom-left{content:none}@bottom-right{content:none}}</style>`;

  return `${pageCss}<article class="paper dq" lang="${en ? "en" : "fr"}">${cover}<div class="dq-body">${header}${glance}${list}${full}${gallery}${price}${notes}</div></article>`;
}
