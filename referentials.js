// Référentiels: a grouped index of reference lists on the left, the open
// list on the right. Search runs across every list, so the index shows where
// a term appears and an empty result points to the lists that contain it.

const esc = (x) =>
  String(x ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const icon = (n) => '<i data-lucide="' + n + '"></i>';
const day = (x, year = true) =>
  x
    ? new Date(x).toLocaleDateString("fr-FR", {
        day: "numeric",
        month: "short",
        year: year ? "numeric" : undefined,
        timeZone: "UTC",
      })
    : "";
const number = (x, digits = 2) =>
  x == null || x === ""
    ? ""
    : Number(x).toLocaleString("fr-FR", { maximumFractionDigits: digits });
export const fold = (s) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

// Each list: icon, creation label, empty-list label, what it feeds.
const lists = {
  pictures: [
    "database",
    "Nouvelle photo",
    "Aucune photo",
    "Retirez un lien depuis la fiche concernée. Seuls les fichiers sans lien peuvent être supprimés.",
  ],
  currencies: [
    "database",
    "Nouvelle devise",
    "Aucune devise",
    "Unités pour 1 EUR. Pour MGA et USD, utiliser Cours de change.",
  ],
  sumcost: [
    "database",
    "Nouvelle fiche",
    "Aucune fiche",
    "Capacités par agence, sans incidence sur les prix.",
  ],
  families: [
    "layers",
    "Nouvelle famille",
    "Aucune famille",
    "Classement des fournisseurs ou des contrats.",
  ],
  tags: [
    "layers",
    "Nouvelle catégorie",
    "Aucune catégorie",
    "Les catégories désactivées conservent leurs liens.",
  ],
  fees: [
    "receipt",
    "Nouveau barème",
    "Aucun barème",
    "Montants ajoutés au dossier, par groupe, par personne ou par jour. Le barème par défaut s’applique aux nouveaux devis.",
  ],
  seasons: [
    "sun",
    "Nouvelle saison",
    "Aucune saison",
    "Périodes datées qui fixent la majoration du client selon la date du voyage.",
  ],
  exchange: [
    "arrow-left-right",
    "Nouveau cours",
    "Aucun cours",
    "Cours de coût, de voucher et de présentation. Un nouveau devis reprend le dernier cours en vigueur.",
  ],
  countries: [
    "globe",
    "Nouveau pays",
    "Aucun pays",
    "Pays desservis, avec leur code et leurs notes internes.",
  ],
  regions: [
    "map",
    "Nouvelle région",
    "Aucune région",
    "Régions rattachées à un pays, pour classer localités et fournisseurs.",
  ],
  places: [
    "map-pin",
    "Nouvelle localité",
    "Aucune localité",
    "Étapes de l’itinéraire et texte client associé. Une localité sans tronçon ne peut pas être reliée.",
  ],
  borders: [
    "flag",
    "Nouvelle frontière",
    "Aucune frontière",
    "Consignes de passage d’un pays à l’autre.",
  ],
  distances: [
    "route",
    "Nouveau tronçon",
    "Aucun tronçon",
    "Tronçons entre deux localités : ils donnent le kilométrage et le trajet le plus court ou le plus rapide.",
  ],
  legs: [
    "signpost",
    "Nouveau texte",
    "Aucun texte de trajet",
    "Texte client décrivant un trajet, par langue.",
  ],
  vehicles: [
    "car",
    "Nouveau véhicule",
    "Aucun véhicule",
    "Capacités et conditions utilisées pour les transports.",
  ],
  markets: [
    "store",
    "Nouveau marché",
    "Aucun marché",
    "Marchés commerciaux attribués aux clients.",
  ],
  clientGroups: [
    "users-round",
    "Nouveau groupe",
    "Aucun groupe client",
    "Regroupements de clients pour les rapports.",
  ],
  teams: [
    "contact",
    "Nouvelle équipe",
    "Aucune équipe",
    "Équipes de vente et leurs membres.",
  ],
  chains: [
    "link",
    "Nouvelle chaîne",
    "Aucune chaîne",
    "Chaînes hôtelières auxquelles appartiennent les fournisseurs.",
  ],
  content: [
    "file-text",
    "Nouveau contenu",
    "Aucun contenu",
    "Textes publics des prestations, inclus, non inclus et conditions, repris dans la présentation client.",
  ],
  agency: [
    "building",
    "Nouvelle identité",
    "Aucune identité",
    "Adresse, contacts et logo imprimés sur le devis détaillé.",
  ],
};
const groups = [
  ["Tarifs", ["fees", "seasons", "exchange", "currencies", "sumcost"]],
  ["Géographie", ["countries", "regions", "places", "borders"]],
  ["Trajets", ["distances", "legs", "vehicles"]],
  ["Classement", ["families", "tags"]],
  ["Commercial", ["markets", "clientGroups", "teams", "chains"]],
  ["Documents", ["pictures", "content", "agency"]],
];

const seasonTone = { low: 1, shoulder: 2, mid: 3, high: 4, peak: 5 };
const roadTime = (m) =>
  m ? Math.floor(m / 60) + " h " + String(m % 60).padStart(2, "0") : "";
const clip = (s) =>
  esc(
    String(s ?? "")
      .replace(/\s+/g, " ")
      .trim(),
  );
const muted = (s) => (s ? esc(s) : '<span class="ref-none">—</span>');

const months = "JFMAMJJASOND".split("");
const dayMs = 864e5;
// The seasons laid on a strip per year, so gaps and overlaps show at once.
function seasonCalendar(rows, names) {
  const dated = rows.filter((x) => x.from && x.to && x.from <= x.to);
  const years = [
    ...new Set(
      dated.flatMap((x) => {
        const out = [];
        for (let y = +x.from.slice(0, 4); y <= +x.to.slice(0, 4); y++)
          out.push(y);
        return out;
      }),
    ),
  ]
    .sort()
    .slice(-3);
  if (!years.length) return "";
  const strip = (y) => {
    const origin = Date.UTC(y, 0, 1),
      span = Date.UTC(y + 1, 0, 1) - origin;
    const at = (t) => Math.max(0, Math.min(100, ((t - origin) / span) * 100));
    let covered = 0;
    const marks = dated
      .map((x) => {
        const a = at(Date.parse(x.from)),
          b = at(Date.parse(x.to) + dayMs);
        if (b <= a) return "";
        covered += b - a;
        const label = `${x.name} · ${names[x.season] || ""} · ${day(x.from)} – ${day(x.to)}`;
        return `<button type="button" class="ref-span" data-a="edit:${esc(x.id)}" data-tone="${seasonTone[x.season] || 0}" style="left:${a}%;width:${b - a}%" title="${esc(label)}" aria-label="${esc(label)}"></button>`;
      })
      .join("");
    const gap = covered < 99.5;
    return `<div class="ref-cal-year"><b>${y}</b><div class="ref-cal-track">${marks}</div>${gap ? '<small class="ref-flag">Jours sans saison</small>' : '<small class="ref-badge">Année couverte</small>'}</div>`;
  };
  const axis = months
    .map((m, i) => `<span style="left:${((i + 0.5) / 12) * 100}%">${m}</span>`)
    .join("");
  return `<section class="ref-cal" aria-label="Calendrier des saisons"><div class="ref-cal-year ref-cal-axis" aria-hidden="true"><b></b><div>${axis}</div></div>${years.map(strip).join("")}<p class="ref-cal-legend">${Object.entries(
    seasonTone,
  )
    .map(
      ([k, t]) =>
        `<span class="ref-level" data-tone="${t}">${esc(names[k] || k)}</span>`,
    )
    .join("")}</p></section>`;
}

// Columns after the name, per list. Each cell: [heading, html, numeric].
function columns(category, x, ctx) {
  const days =
    x.from && x.to
      ? Math.round((new Date(x.to) - new Date(x.from)) / 864e5) + 1
      : 0;
  return (
    {
      pictures: [
        ["Fichier", muted(x.fileName)],
        [
          "Service ID · Service · Fournisseur · Région ID et nom · Pays ID et nom",
          (x.uses || []).map((v) => esc(v)).join("<br>"),
        ],
        ["État", muted(x.health)],
      ],
      currencies: [
        ["Code", muted(x.iso)],
        ["Décimales", x.digits ?? "—"],
        ["État", x.inactive === "Oui" ? "Inactive" : "Active"],
        ["Cours", String(x.history?.length || 0)],
      ],
      sumcost: [
        ["ID", muted(x.id)],
        ["Display", muted(x.display)],
        ["Capacity", muted(x.capacity)],
      ],
      families: [
        ["Portée", x.scope === "contracts" ? "Contrats" : "Fournisseurs"],
      ],
      tags: [
        ["Famille", muted(ctx.catalog?.find((f) => f.id === x.family)?.name)],
        ["État", x.inactive === "Oui" ? "Inactive" : "Active"],
      ],
      fees: [
        [
          "Montant",
          x.fees != null
            ? number(x.fees) + " " + esc(x.currency || "")
            : muted(),
          1,
        ],
        ["Base", muted(x.feeMode)],
      ],
      seasons: [
        [
          "Niveau",
          x.season
            ? `<span class="ref-level" data-tone="${seasonTone[x.season] || 0}">${esc(ctx.season[x.season] || x.season)}</span>`
            : muted(),
        ],
        [
          "Période",
          x.from
            ? `<span class="ref-period">${day(x.from)} – ${day(x.to)}</span>`
            : muted(),
        ],
        ["Durée", days > 0 ? days + " j" : muted(), 1],
      ],
      exchange: [
        ["Date du cours", muted(day(x.fxDate))],
        ["Coût · Ar/€", muted(number(x.fx)), 1],
        ["Voucher · Ar/€", muted(number(x.voucher)), 1],
        ["Présentation · Ar/€", muted(number(x.presentation)), 1],
      ],
      countries: [
        ["Code", muted(x.ref)],
        ["Notes", muted(clip(x.notes))],
      ],
      regions: [
        ["Code", muted(x.ref)],
        ["Pays", muted(x.country)],
      ],
      places: [
        ["Code", muted(x.ref)],
        ["Région", muted(x.region)],
        ["Pays", muted(x.country)],
        ["IATA", muted(x.iata)],
      ],
      borders: [
        [
          "Passage",
          x.origin
            ? esc(x.origin) +
              ` <span class="ref-dir">${icon("arrow-right")}</span> ` +
              esc(x.destination || "…")
            : muted(),
        ],
        ["Consignes", muted(clip(x.description))],
      ],
      distances: [
        [
          "Trajet",
          x.origin
            ? `${esc(x.origin)} <span class="ref-dir" title="${x.reverse === "Oui" ? "Dans les deux sens" : "Sens unique"}">${icon(x.reverse === "Oui" ? "arrow-left-right" : "arrow-right")}</span> ${esc(x.destination)}`
            : muted(),
        ],
        ["Distance", x.km != null ? number(x.km, 0) + " km" : muted(), 1],
        ["Durée", muted(roadTime(x.minutes)), 1],
        ["Route", x.road && x.road !== "Non précisée" ? esc(x.road) : muted()],
      ],
      legs: [
        [
          "Trajet",
          x.origin
            ? esc(x.origin) +
              ` <span class="ref-dir">${icon("arrow-right")}</span> ` +
              esc(x.destination || "…")
            : muted(),
        ],
        ["Langue", muted(x.language)],
      ],
      vehicles: [
        ["Capacité", x.capacity ? x.capacity + " places" : muted(), 1],
        ["Conditions", muted(clip(x.notes))],
      ],
      markets: [["Notes", muted(clip(x.notes))]],
      clientGroups: [["Notes", muted(clip(x.notes))]],
      teams: [
        [
          "Vendeurs",
          (x.teamMembers || []).length
            ? esc(
                x.teamMembers
                  .map((m) => m.person)
                  .filter(Boolean)
                  .join(", "),
              )
            : muted(),
        ],
      ],
      chains: [
        ["Site web", muted(x.website)],
        ["Notes", muted(clip(x.notes))],
      ],
      content: [
        [
          "Usage",
          x.kind ? `<span class="ref-tag">${esc(x.kind)}</span>` : muted(),
        ],
        ["Langue", muted(x.language)],
        ["Fournisseur", muted(x.supplierName)],
      ],
      agency: [
        ["Contact", muted([x.email, x.phone].filter(Boolean).join(" · "))],
        ["Site web", muted(x.website)],
      ],
    }[category] || [["Détail", muted(clip(x.description || x.notes))]]
  );
}
const widths = {
  sumcost: "1fr 2fr 1fr .6fr",
  fees: "minmax(0,2fr) minmax(0,1fr) minmax(0,1fr)",
  seasons: "minmax(0,1.6fr) minmax(0,1fr) minmax(0,1.7fr) minmax(0,.6fr)",
  exchange: "minmax(0,1.5fr) minmax(0,1fr) repeat(3,minmax(0,.8fr))",
  places: "minmax(0,2fr) repeat(4,minmax(0,1fr))",
  distances:
    "minmax(0,1.4fr) minmax(0,2fr) repeat(2,minmax(0,.7fr)) minmax(0,.8fr)",
  content: "minmax(0,2fr) minmax(0,1fr) minmax(0,.8fr) minmax(0,1.2fr)",
};

// The line under the name: what identifies the record beyond its name.
function subline(category, x, current) {
  const parts = {
    pictures: [clip(x.id)],
    currencies: [
      clip(x.id),
      ...(x.history || []).map((r) =>
        clip(
          [
            r.when,
            "Coût",
            r.cost,
            "Présentation",
            r.presentation,
            "Voucher",
            r.voucher,
          ].join(" · "),
        ),
      ),
    ],
    fees: [
      x.defaultFee === "Oui" && '<span class="ref-badge">Par défaut</span>',
    ],
    exchange: [
      current && '<span class="ref-badge">En vigueur</span>',
      x.usdFx &&
        "USD/€ " +
          [x.usdFx, x.usdVoucher, x.usdPresentation]
            .map((n) => number(n, 4))
            .join(" / "),
    ],
    places: [clip(x.description)],
    distances: [],
    content: [x.display && x.display !== x.name && clip(x.display)],
    agency: [clip(x.address)],
  }[category] || [
    category === "borders" || category === "legs" ? "" : clip(x.description),
  ];
  return parts.filter(Boolean).join(" ");
}

function sorted(rows, category) {
  const name = (a, b) =>
    String(a.name || "").localeCompare(String(b.name || ""), "fr");
  // Rates: newest first. Seasons: in calendar order. Others: by name.
  if (category === "exchange")
    return [...rows].sort(
      (a, b) => (b.fxDate || "").localeCompare(a.fxDate || "") || name(a, b),
    );
  if (category === "seasons")
    return [...rows].sort(
      (a, b) => (a.from || "").localeCompare(b.from || "") || name(a, b),
    );
  return [...rows].sort(name);
}

// Everything a record says, folded for accent-free matching.
const haystacks = new WeakMap();
function haystack(x) {
  if (!haystacks.has(x)) {
    const out = [];
    const walk = (v) => {
      if (v == null) return;
      if (Array.isArray(v)) v.forEach(walk);
      else if (typeof v === "object") Object.values(v).forEach(walk);
      else if (typeof v !== "string" || !v.startsWith("data:")) out.push(v);
    };
    walk({ ...x, id: undefined, photo: undefined });
    haystacks.set(x, fold(out.join(" ")));
  }
  return haystacks.get(x);
}
const matches = (x, terms) => terms.every((t) => haystack(x).includes(t));
const termsOf = (query) => fold(query).split(/\s+/).filter(Boolean);

export const state = { query: "" };

export function referentialsPage({ catalog, category, names, season, back }) {
  const terms = termsOf(state.query);
  const all = (k) => catalog.filter((x) => x.category === k);
  const known = new Set(groups.flatMap(([, keys]) => keys));
  const extra = Object.keys(names).filter((k) => !known.has(k));
  const index = extra.length ? [...groups, ["Autres", extra]] : groups;
  const [ic, addLabel, none, about] = lists[category] || [
    "database",
    "Ajouter",
    "Aucune fiche",
    "",
  ];
  const rows = sorted(all(category), category);
  const today = new Date().toISOString().slice(0, 10);
  const current =
    category === "exchange"
      ? rows.find((x) => x.fxDate && x.fxDate <= today)?.id
      : null;
  const hits = (k) =>
    terms.length
      ? all(k).filter((x) => matches(x, terms)).length
      : all(k).length;
  const rail = index
    .map(
      ([title, keys]) =>
        `<div class="ref-group" role="group" aria-label="${esc(title)}"><p class="ref-group-title">${esc(title)}</p>${keys
          .map((k) => {
            const n = hits(k);
            const on = k === category;
            return `<button type="button" class="ref-cat${on ? " is-on" : ""}${terms.length && !n ? " is-dim" : ""}" data-a="category:${k}" data-cat="${k}"${on ? ' aria-current="true"' : ""}>${icon((lists[k] || ["database"])[0])}<span>${esc(names[k])}</span><b class="ref-count" data-count="${k}">${n || ""}</b></button>`;
          })
          .join("")}</div>`,
    )
    .join("");
  const cols = columns(category, {}, { season });
  const head = `<div class="ref-columns" aria-hidden="true"><span>Nom</span>${cols.map(([h, , n]) => `<span${n ? ' class="num"' : ""}>${esc(h)}</span>`).join("")}</div>`;
  const lines = rows
    .map((x) => {
      const sub = subline(category, x, x.id === current);
      return `<div class="line ref-line" data-id="${esc(x.id)}"><button type="button" class="ref-row" data-a="edit:${esc(x.id)}" aria-label="Modifier ${esc(x.name)}"><span class="ref-name"><b>${esc(x.name)}</b>${sub ? `<small>${sub}</small>` : ""}</span>${columns(
        category,
        x,
        { season, catalog },
      )
        .map(
          ([h, v, n]) =>
            `<span class="ref-cell${n ? " num" : ""}" data-label="${esc(h)}">${v}</span>`,
        )
        .join(
          "",
        )}</button><button type="button" class="ghost ref-delete" data-a="delete:${esc(x.id)}" title="Supprimer ${esc(x.name)}" aria-label="Supprimer ${esc(x.name)}">${icon("trash-2")}</button></div>`;
    })
    .join("");
  const total = catalog.filter((x) => names[x.category]).length;
  const lookup =
    category === "distances"
      ? `<section class="lookup ref-lookup" aria-label="Calcul d’itinéraire"><div class="ref-lookup-title">${icon("waypoints")}<span><b>Calcul d’itinéraire</b><small>Le plus court et le plus rapide à partir des tronçons ci-dessous.</small></span></div><div class="ref-lookup-fields"><label class="ref-field">${icon("circle-dot")}<input id="origin" placeholder="Origine" aria-label="Origine" autocomplete="off"></label><button type="button" class="ghost ref-swap" data-a="swap" title="Inverser le trajet" aria-label="Inverser le trajet">${icon("arrow-left-right")}</button><label class="ref-field">${icon("map-pin")}<input id="destination" placeholder="Destination" aria-label="Destination" autocomplete="off"></label><button type="button" data-a="route">${icon("route")}Comparer</button></div><output id="routeResult"></output></section>`
      : "";
  return `<div class="page bar ref-top"><h1>Référentiels <small>${total}</small></h1><label class="search ref-search">${icon("search")}<input type="search" id="refSearch" placeholder="Rechercher dans tous les référentiels" aria-label="Rechercher dans tous les référentiels" value="${esc(state.query)}" autocomplete="off"><kbd aria-hidden="true">/</kbd></label><div class="tools ref-tools">${["currencies", "pictures"].includes(category) ? '<button type="button" data-a="printList">Imprimer</button>' : ""}${back ? `<button type="button" class="ghost" data-a="back" title="Reprendre le devis" aria-label="Reprendre le devis">${icon("arrow-left")}Reprendre le devis</button>` : ""}</div></div>
<div class="ref-layout ${category === "pictures" ? "picture-list" : ""}" style="--ref-cols:${widths[category] || `minmax(0,1.6fr) repeat(${cols.length},minmax(0,1fr))`}">
<div class="ref-rail" role="navigation" aria-label="Rubriques des référentiels">${rail}</div>
<section class="ref-panel" aria-labelledby="refTitle">
<div class="ref-head"><span class="ref-tile">${icon(ic)}</span><div class="ref-title"><h2 id="refTitle">${esc(names[category])} <small id="refShown">${rows.length}</small></h2>${about ? `<p>${esc(about)}</p>` : ""}</div><button type="button" class="primary" data-a="new" title="${esc(addLabel)}" aria-label="${esc(addLabel)}">${icon("plus")}${esc(addLabel)}</button></div>
${lookup}${category === "seasons" && rows.length ? seasonCalendar(rows, season) : ""}
${
  rows.length
    ? `<article class="directory ref-list">${head}${lines}<div class="ref-miss" id="refMiss" hidden></div></article>`
    : `<div class="ref-blank"><span class="ref-tile">${icon(ic)}</span><h3>${esc(none)}</h3><p>Ajoutez une première fiche.</p><button type="button" class="primary" data-a="new" aria-label="${esc(addLabel)}">${icon("plus")}${esc(addLabel)}</button><div class="ref-miss" id="refMiss" hidden></div></div>`
}
</section></div>`;
}

// Applies the search to the open list and to the counts of the index.
export function applySearch({ catalog, category, names }) {
  const terms = termsOf(state.query);
  const page = document.querySelector(".ref-layout");
  if (!page) return;
  const byId = new Map(catalog.map((x) => [x.id, x]));
  let shown = 0;
  for (const line of page.querySelectorAll(".ref-line")) {
    const hit =
      !terms.length || matches(byId.get(line.dataset.id) || {}, terms);
    line.hidden = !hit;
    if (hit && !line.classList.contains("catalog-filtered")) shown++;
  }
  const others = [];
  for (const el of page.querySelectorAll(".ref-cat")) {
    const k = el.dataset.cat;
    const list = catalog.filter((x) => x.category === k);
    const n = terms.length
      ? list.filter((x) => matches(x, terms)).length
      : list.length;
    el.querySelector(".ref-count").textContent = n || "";
    el.classList.toggle("is-dim", terms.length > 0 && !n);
    if (terms.length && n && k !== category) others.push([k, n]);
  }
  const count = page.querySelector("#refShown");
  const total = page.querySelectorAll(".ref-line").length;
  if (count) count.textContent = terms.length ? shown + " / " + total : total;
  const miss = page.querySelector("#refMiss");
  if (!miss) return;
  const empty = terms.length && !shown;
  miss.hidden = !empty;
  miss.innerHTML = empty
    ? `<p><b>Aucun résultat pour « ${esc(state.query.trim())} »</b> dans ${esc(names[category])}.</p>${
        others.length
          ? `<p>Trouvé dans :</p><div class="ref-elsewhere">${others
              .map(
                ([k, n]) =>
                  `<button type="button" class="ghost" data-a="category:${k}">${esc(names[k])} <b>${n}</b></button>`,
              )
              .join("")}</div>`
          : `<p>Essayez un autre terme ou effacez la recherche.</p>`
      }`
    : "";
  return others;
}
