import { compareOptions } from "./trip-options.js";
import { D, vehicleFields, rateKeys } from "./pricing-rules.js";
import { feeRows } from "./reports.js";
import { placeLabel, placeLinks } from "./places.js";
import { resolveGallery } from "./pictures.js";
import {
  originals,
  currencyCodes,
  displayRate,
  ratesAt,
} from "./currencies.js";
import { costSheet, scenarios } from "./cost-sheet.js";
import { assignIds, isVehicle, statuses as costStates } from "./costing.js";
import { assignment, cascade, geography, locationOf } from "./criteria.js";
import { statuses, commercial } from "./departures.js";
import {
  roomingDialog,
  titles,
  renderReport,
  linkDialog,
  dossierView,
} from "./review.js";
import { batchDialog, renew } from "./renew.js";
import { afterRender, beforeRender, tickPrice, toast } from "./motion.js";
import { offerTour, startTour, tourButton } from "./tour.js";
import {
  catalogTypes,
  extraFields,
  enhanceCatalogForm,
  enhanceCatalogList,
  readCatalogExtras,
  normalizeAccount,
} from "./catalog-extra.js";
import {
  referentialsPage,
  applySearch,
  state as refSearch,
} from "./referentials.js";
import {
  contractFields,
  setupContract,
  normalizeContract,
  serviceFields,
  setupService,
  serviceNote,
  serviceOrder,
  serviceTime,
} from "./contract-extra.js";
import {
  leaderFields,
  quoteExtraFields,
  comparisonTable,
} from "./quote-extra.js";
import {
  applyClientLayout,
  presentation,
  outputDialog,
  downloadRtf,
} from "./output.js";
import {
  bindFinance,
  finishFinance,
  financialRows,
  financeFields,
} from "./finance.js";
import { attachService, linkedIds } from "./services.js";
import { priceQuote as calculate } from "./scenarios.js";
import { enhanceList, enhanceSelectors } from "./workflow.js";
import {
  prepareFlow,
  serviceDrafts,
  closeDraft,
  edited,
  watchDraft,
  previewPrice,
  checkFields,
} from "./dialog.js";
import { enhanceForm, revealField, normalizeQuoteDraft } from "./ui.js";
import { date, shortest, fastest } from "./calc.js";
import { blank, stop } from "./demo.js";
const $ = (s) => document.querySelector(s),
  modal = $("dialog");
modal.oncancel = (e) => {
  e.preventDefault();
  closeDraft(modal);
};
let report,
  reportData = [],
  returnTo;
let sheetIndex = 0,
  doneOn;
let db,
  agency,
  q,
  code,
  v,
  tab = 0,
  dirty = false,
  section = "";
const esc = (x) =>
  String(x ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const icon = (n) => (n ? '<i data-lucide="' + n + '"></i>' : "");
const btn = (action, text = "", ic = "", cls = "", title = text) =>
  `<button type="button" class="${cls}" data-a="${action}" title="${esc(title)}" aria-label="${esc(title)}">${icon(ic)}${text}</button>`;
const money = (x) =>
  x.toLocaleString("fr-FR", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: 2,
  });
const day = (x, year = false) =>
  new Date(x).toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "short",
    year: year ? "numeric" : undefined,
    timeZone: "UTC",
  });
function notify(msg) {
  toast($("#toast"), msg);
}
// ready: a response already requested for this input (the boot read).
async function api(input = {}, ready, token) {
  const res =
    ready ||
    (await fetch("/api", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: "Bearer " + token } : {}),
      },
      body: JSON.stringify(input),
      signal: AbortSignal.timeout(60000),
    }).catch((e) => {
      throw Error(
        e.name === "TimeoutError"
          ? "Le serveur ne répond pas."
          : "Serveur injoignable. Relancez-le puis réessayez.",
      );
    }));
  let json = await res.json();
  if (!res.ok) throw Error(json.error);
  agency = json.agency;
  if (json.result?.currencies)
    json.result.catalog.push(...json.result.currencies);
  return json.result;
}
const kinds = {
  Hébergement: "bed-double",
  Transport: "car",
  Transfert: "bus",
  Parc: "trees",
  Excursion: "binoculars",
  Guide: "user-round",
  Repas: "utensils",
  Vol: "plane",
  Charter: "plane",
  Autre: "ticket",
};
const tables = {
  clients: "Clients",
  suppliers: "Fournisseurs",
  contracts: "Contrats",
};
const tabs = [
  "Itinéraire",
  "Coûts internes",
  "Présentation client",
  "Cost Sheet",
];
const latest = () => db.versions.find((x) => x.code === code);
// Every version of the open quote, read on demand and kept until it changes.
let trail = { key: "", rows: [] };
async function versionsOf(key) {
  const id = key + ":" + db.versions.find((x) => x.code === key)?.v;
  if (trail.key !== id)
    trail = { key: id, rows: await api({ op: "history", code: key }) };
  return trail.rows;
}
const archived = () => code && v !== latest()?.v;
const history = () => archived() || (!dirty && q?.locked === "Oui");
let baseline, copyFrom;
function openVersion(row) {
  copyFrom = undefined;
  folded.clear();
  code = row?.code;
  v = row?.v;
  q = row
    ? {
        voucher: 4850,
        presentation: 4900,
        fxDate: "2026-12-17",
        ...structuredClone(row.data),
      }
    : null;
  if (q) assignIds(q);
  sheetIndex = 0;
  doneOn = row?.created
    ? new Date(row.created).toLocaleDateString("sv-SE")
    : undefined;
  baseline = JSON.stringify(q);
  dirty = false;
  tab = 0;
  section = q ? "" : "quotes";
  render();
  scrollTo(0, 0);
}
const icons = () => lucide.createIcons();
const sections = { quotes: "Cotations", ...tables, catalog: "Référentiels" };
const createLabels = {
  quotes: "Nouvelle cotation",
  clients: "Nouveau client",
  suppliers: "Nouveau fournisseur",
  contracts: "Nouveau contrat",
};
const folded = new Set();
// A compact wordmark, with a shared outline for both counters.
const letterA = `<path fill-rule="evenodd" d="M10 10Q14 10 16 13V10.5H22V32H16V29.5Q14 32.5 10 32.5C4 32.5 0 27.8 0 21.3S4 10 10 10M11.2 15.5C4.4 15.5 4.4 27 11.2 27C18 27 18 15.5 11.2 15.5Z"/>`;
const brand = `<svg class="wordmark" viewBox="0 0 108 34" role="img" aria-label="Safari" fill="currentColor">
  <path d="M.6 25.6H6.5C7 29.2 14 29 14 26.5C14 23 1.3 26 1.3 16.9C1.3 7.9 18.6 7.3 19.5 17H13.6C13 13.9 7.4 13.8 7.4 16.3C7.4 19.7 20.2 17 20.2 25.8C20.2 34.8 1.1 35.1.6 25.6Z"/>
  <g transform="translate(22 0)">${letterA}</g>
  <path d="M49 32V16H46V10.5H49V9C49 3.4 52 .6 58 .6H62V6H59C56.2 6 55.4 7 55.4 9.5V10.5H61L59 16H55.4V32Z"/>
  <g transform="translate(61 0)">${letterA}</g>
  <path d="M86 10.5H92V14C93.5 11 96 10 99 10V16.3C94.6 16 92.4 18 92.4 22.2V32H86ZM101 10.5H107.4V32H101Z"/>
  <circle cx="104.2" cy="4" r="3.7" fill="#6a62da"/>
</svg>`;
function render() {
  beforeRender();
  $("#root").innerHTML =
    `<header><nav><strong>${brand}</strong>${Object.entries(sections)
      .map(([k, t], i) =>
        btn(
          k,
          t,
          ["layers", "users", "building-2", "files", "sliders-horizontal"][i],
          (section || "quotes") === k ? "active" : "",
        ),
      )
      .join(
        "",
      )}<span class="space"></span>${tourButton()}<small>${agency === "demo" ? "Madagascar · Démo" : esc(agency)}</small></nav></header><main>${section ? list() : editor()}</main>`;
  if (report) {
    renderReport($("main"), report, db, reportData, async (row) => {
      const type = report;
      report = null;
      if (!row) return render();
      returnTo = type;
      if (type === "costs") {
        render();
        return handle("edit:" + row.id);
      }
      if (dirty && !confirm("Abandonner les modifications ?")) {
        report = type;
        return;
      }
      openVersion(
        type === "seriesList"
          ? (await versionsOf(row.code)).find((x) => x.v === row.v)
          : db.versions.find((x) => x.code === row.code),
      );
      if (row.i != null && !history())
        await handle("item:" + row.i + ":" + row.j);
      else if (row.i != null) {
        const service = $(`[data-a="item:${row.i}:${row.j}"]`);
        service?.scrollIntoView({ block: "center" });
        service?.classList.add("review-target");
      }
    });
  } else if (section) {
    enhanceList(section, db);
    enhanceCatalogList(section, category, db);
    if (section === "catalog") {
      searchCatalog();
      $(".ref-tools").insertAdjacentHTML(
        "beforeend",
        btn("protections", "Protections agence"),
      );
      if (category === "sumcost") {
        let pos = -1;
        for (const [text, step] of [
          ["Début", 0],
          ["Précédent", -1],
          ["Suivant", 1],
          ["Fin", Infinity],
        ]) {
          const b = document.createElement("button");
          b.type = "button";
          b.textContent = text;
          b.onclick = () => {
            const rows = document.querySelectorAll(
              ".ref-line:not([hidden]) .ref-row",
            );
            pos = Math.max(0, Math.min(rows.length - 1, step ? pos + step : 0));
            rows[pos]?.focus();
          };
          $(".ref-tools").append(b);
        }
      }
      // On narrow screens the index scrolls sideways: keep the open list in view.
      $(".ref-cat.is-on")?.scrollIntoView({
        block: "nearest",
        inline: "center",
      });
    }
    if (section === "quotes" || section === "contracts") {
      const tools = $(".tools");
      for (const key of section === "quotes"
        ? ["services", "transport", "fees", "seriesList", "statistics"]
        : ["costs"])
        tools.insertAdjacentHTML(
          "beforeend",
          btn("report:" + key, titles[key], "", "ghost"),
        );
      if (section === "quotes")
        tools.insertAdjacentHTML(
          "beforeend",
          btn("external", "Tour sans devis", "", "ghost"),
        );
    }
    if (section === "contracts" && db.contracts.length)
      $(".tools").insertAdjacentHTML(
        "beforeend",
        btn("revise", "Réviser les tarifs", "calculator", "ghost"),
      );
    $(".tools").insertAdjacentHTML(
      "beforeend",
      btn("printList", "Imprimer", "printer", "ghost"),
    );
  }
  if (returnTo && !report)
    $("main").insertAdjacentHTML(
      "afterbegin",
      btn(
        "report:" + returnTo,
        "Retour · " + titles[returnTo],
        "arrow-left",
        "ghost",
      ),
    );
  if (!section && !tab) refresh();
  else icons();
  afterRender(section || "quote:" + code, section ? "" : tab);
}
function list() {
  if (report) return "";
  if (section === "catalog") return catalogList();
  const rows = section === "quotes" ? db.versions : db[section];
  const headings = {
    quotes: [
      "Voyage",
      "Client",
      "Départ",
      "Prix / pers.",
      "Envoi manuel",
      "OPS",
      "État",
    ],
    clients: ["Client", "Marché", "Type", "Contact"],
    suppliers: ["Fournisseur", "Catégorie", "Localité", "Pays"],
    contracts: ["Prestation", "Catégorie", "Validité", "Tarif net"],
  };
  function cells(r) {
    if (section === "quotes")
      return [
        r.data.title,
        r.data.customer.name,
        day(r.data.start, true),
        money(offerFor(r.data).pp),
        r.data.sentAt ||
          (r.data.sent === "Oui" || r.data.status === "Envoyé" ? "Oui" : "—"),
        db.links.some((l) => l.code === r.code && l.dossier) ? "Oui" : "Non",
        commercial(r.data),
      ];
    if (section === "contracts")
      return [
        r.name,
        r.kind,
        day(r.from, true) + " – " + day(r.to, true),
        r.price.toLocaleString("fr-FR") + " " + r.currency + " / " + r.unit,
      ];
    return section === "clients"
      ? [r.name, r.market, r.type, r.contact]
      : [r.name, r.kind, r.place, r.country];
  }
  return `<div class="page bar"><h1>${sections[section]} <small>${rows.length}</small></h1>${btn("new", createLabels[section], "plus", "primary")}</div><div class="tools bar"><label class="search">${icon("search")}<input type="search" id="filter" placeholder="Rechercher dans la liste" aria-label="Rechercher"></label>${q ? btn("back", "Reprendre le devis", "arrow-left", "ghost") : ""}</div><article class="directory ${section === "quotes" ? "quote-list" : ""}"><div class="columns">${headings[section].map((t) => "<span>" + t + "</span>").join("")}</div>${rows
    .map(
      (r) =>
        `<div class="line" data-keywords="${esc([r.group, r.team, r.data?.series, r.data?.seller, r.data?.arrival, r.data?.departure, r.closed === "Oui" ? "fermé" : "", db.suppliers.find((x) => x.id === r.supplier)?.name, r.contact, r.phone, r.email, r.role, ...(r.contacts || []).flatMap((x) => [x.person, x.firstName, x.email, x.phone, x.role])].join(" "))}"><button class="columns" data-a="${r.code ? "open:" + r.code : "edit:" + r.id}">${cells(
          r,
        )
          .map(
            (x, i) =>
              "<span>" +
              esc(x || "—") +
              (i
                ? ""
                : "<small>" +
                  esc(
                    r.code
                      ? (r.data.reference || "C" + r.code) +
                          " · V" +
                          r.v +
                          db.links
                            .filter((l) => l.code === r.code && l.series)
                            .map(
                              (l) =>
                                " · " + l.series + " V" + l.v + " " + l.start,
                            )
                            .join("")
                      : r.ref || r.detail || r.group || "",
                  ) +
                  "</small>") +
              "</span>",
          )
          .join(
            "",
          )}${icon(r.code ? "arrow-up-right" : "pencil")}</button>${section === "contracts" ? btn("extend:" + r.id, "", "copy", "ghost", "Copier vers une autre période") : ""}${r.code ? btn("links:" + r.code, "Départs · OPS", "", "links") : ""}${r.code ? btn("copy:" + r.code, "", "copy", "ghost", "Dupliquer") : btn("delete:" + r.id, "", "trash-2", "danger", "Supprimer")}</div>`,
    )
    .join(
      "",
    )}<p class="empty">${rows.length ? "Aucun résultat pour cette recherche." : "Aucune fiche pour le moment."}</p></article>`;
}
function result() {
  if (!dirty && q.result)
    return {
      ...q.result,
      base: { fees: q.fees, ...q.result.base },
      guided: { fees: q.fees, ...q.result.guided },
    };
  return calculate(q);
}
// UI SDK tabs give the views arrow-key navigation and tab semantics.
// Only the selected view is rendered, so its panel is the one on the page.
const viewTabs = () =>
  `<ui-tabs id="view" class="view-tabs" value="${tab}"><ui-tabs-list aria-label="Vue du devis">${tabs.map((x, i) => `<ui-tabs-tab value="${i}"><button type="button" class="${i === tab ? "active" : ""}">${icon(["route", "calculator", "eye", "files"][i])}${x}</button></ui-tabs-tab>`).join("")}</ui-tabs-list></ui-tabs>`;
function sheetPreview() {
  const choices = scenarios(q);
  if (!choices[sheetIndex]) sheetIndex = 0;
  return (
    '<label class="scenario-select">Pax Pattern<select id="sheetScenario">' +
    choices
      .map(
        (label, i) =>
          '<option value="' +
          i +
          '" ' +
          (i === sheetIndex ? "selected" : "") +
          ">" +
          esc(label) +
          "</option>",
      )
      .join("") +
    "</select></label>" +
    costSheet(q, v, doneOn, sheetIndex)
  );
}
function editor() {
  const r = result();
  return `<div class="top"><div class="bar"><div class="path">${btn("quotes", "Cotations", "arrow-left", "ghost")} / <b>${code ? esc(q.reference || "C" + code) : "Nouveau devis"}</b>${code ? btn("history", "V" + v, "history", "ghost") : ""}</div><div class="actions"><small id="state" class="${dirty ? "changed" : ""}" aria-live="polite">${history() ? "Lecture seule" : dirty ? "Non enregistré" : "Enregistré"}</small>${history() && !archived() ? btn("amend", "Amender", "copy", "primary") : history() ? btn("latest", "Version actuelle", "undo", "primary") : btn("settings", "Paramètres", "settings-2", "", "Paramètres du voyage") + btn("save", "Enregistrer", "save", "primary")}</div></div>
<h1>${esc(q.title)}${history() ? "" : btn("rename", "", "pencil", "ghost", "Renommer le voyage")}</h1>
<div class="meta"><span>${icon("building-2")}${esc(q.customer.name)}</span><span>${icon("calendar-days")}<span id="dates">${dates(r)}</span></span><span>${icon("users")}${r.people} voyageurs</span><span>${icon("moon")}<span id="duration">${duration(r)}</span></span></div>
<div class="tabs">${viewTabs()}<div class="space"></div>${tab === 0 ? btn("rooming", "Chambres") + btn("linkedOptions", "Options de voyage") : ""}${tab === 2 && !history() ? btn("output", "Options", "settings-2", "ghost") : ""}${tab && tab !== 3 ? btn("rtf", tab === 1 ? "RTF interne" : "RTF", "download", "ghost") : ""}${tab ? btn("print", tab >= 2 ? "Imprimer / PDF" : "Imprimer", "printer", "ghost") : btn("foldAll", folded.size ? "Déplier" : "Replier", folded.size ? "unfold-vertical" : "fold-vertical", "ghost")}</div></div>
<div class="grid ${tab >= 2 ? "preview" : ""}"><ui-tabs-panel for="view" value="${tab}" as-child><section>${
    tab === 0
      ? `<fieldset ${history() ? "disabled" : ""}><div class="legend"><span>Étape et prestations</span><span>Détail</span><span>Qté × tarif</span><span>Coût net</span></div>${q.stops.map(stage).join("")}${btn("addstop", "Ajouter une étape", "plus", "wide")}</fieldset>`
      : tab === 1
        ? costs(r)
        : tab === 3
          ? sheetPreview()
          : presentation(q, r, v, {
              agency: records("agency")[0],
              supplier: (id) => db.suppliers.find((x) => x.id === id)?.name,
            })
  }</section></ui-tabs-panel>${tab >= 2 ? "" : "<aside>" + summary(r) + "</aside>"}</div>`;
}
const dates = (r) =>
  q.until
    ? "Départ du " + day(q.start, true) + " au " + day(q.until, true)
    : day(q.start) + " – " + day(date(q.start, r.days), true);
const duration = (r) => r.days + 1 + " jours · " + r.days + " nuits";
const stageDay = (i) => q.stops.slice(0, i).reduce((a, s) => a + s.nights, 0);
function step(i, k, x, unit, ic) {
  return `<div class="step">${icon(ic)}${btn("minus:" + i + ":" + k, "", "minus", "ghost", "Réduire " + unit)}<input aria-label="${unit} à ${esc(q.stops[i].name)}" type="number" min="0" max="${k === "nights" ? 365 : 100000}" data-i="${i}" data-k="${k}" value="${x}"><span>${unit}</span>${btn("plus:" + i + ":" + k, "", "plus", "ghost", "Augmenter " + unit)}</div>`;
}
function stage(s, i, r) {
  return `<article class="leg ${folded.has(i) ? "folded" : ""}"><div class="stage">${btn("fold:" + i, "", "chevron-down", "ghost fold", folded.has(i) ? "Déplier cette étape" : "Replier cette étape")}<b class="day" id="d${i}">J${stageDay(i) + 1}</b><button type="button" data-a="stop:${i}" class="ghost place">${esc(s.name)} ${icon("pencil")}</button><small id="date${i}">${day(date(q.start, stageDay(i)))}</small><span class="space"></span>${step(i, "nights", s.nights, "nuit" + (s.nights > 1 ? "s" : ""), "moon")}${step(i, "km", s.km, "km", "route")}<b id="subtotal${i}"></b></div>
${serviceOrder(s.items)
  .map((l) => {
    const j = s.items.indexOf(l);
    let a = l.rate;
    return `<button type="button" data-a="item:${i}:${j}" class="line service"><span class="tile ${esc(a.kind)}">${icon(kinds[a.kind] || "ticket")}</span><div class="grow">${esc(a.name)}</div><small>${esc([serviceTime(l), l.roomChoice, l.duration ? l.duration + (a.unit === "Jour" ? " j" : " nuit(s)") : "", a.detail || a.kind, l.plan].filter(Boolean).join(" · ")) + (l.span > 1 ? " · " + l.span + " étapes" : "")}${a.unit === "Kilomètre" && s.extra ? " · +" + s.extra + " km" : ""}</small><small id="qty${i}_${j}"></small><b id="total${i}_${j}"></b>${icon("chevron-right")}</button>`;
  })
  .join("")}
<div class="foot">${btn("add:" + i, "Ajouter une prestation", "plus", "ghost")}</div></article>`;
}
const offer = (r) => (q.guide === "Avec guide" ? r.guided : r.base);
const guided = (line) => line.kind === "Guide" && q.guide === "Sans guide";
const hasSpecialRates = () =>
  q.roleRates?.length ||
  q.stops.some((s) => s.items.some((x) => x.customMarkup === "Oui"));
function feeReview(r) {
  if (!r.duplicateFees) return "";
  const rows = feeRows({ ...q, result: r }, db.catalog).filter((x) => x.alert);
  return (
    "<article><b>Frais à rapprocher</b>" +
    rows
      .map(
        (x) =>
          "<p>" +
          esc(
            [
              x.fee,
              x.basis,
              x.qty + " × " + x.unit + " " + x.currency,
              money(x.amount),
            ].join(" · "),
          ) +
          "</p>",
      )
      .join("") +
    (history()
      ? ""
      : r.feePending
        ? btn(
            "confirmFees",
            "Confirmer les frais distincts pour toutes les répartitions",
          )
        : "Frais distincts confirmés") +
    "</article>"
  );
}
function summary(r) {
  const o = offer(r),
    delta =
      code && dirty
        ? Math.round((o.pp - offerFor(latest().data).pp) * 100) / 100
        : 0;
  const groups = new Map();
  for (const l of r.lines)
    if (l.kind !== "Guide" || q.guide === "Avec guide") {
      groups.set(
        l.kind,
        (groups.get(l.kind) || 0) + l.total - (l.driverAmount || 0),
      );
      if (l.driverAmount)
        groups.set(
          "Transport",
          (groups.get("Transport") || 0) + l.driverAmount,
        );
    }
  const parts = [...groups]
    .filter(([, amount]) => amount !== 0)
    .sort((a, b) => b[1] - a[1]);
  return `<article class="summary"><div class="hero"><b>${r.provisional ? "Prix provisoire" : "Prix par personne"}</b><div class="big" aria-live="polite">${money(o.pp)}</div><span>${delta ? (delta > 0 ? "+" : "") + money(delta) + " depuis V" + v : r.people + " voyageurs · " + (q.guide === "Les deux" ? "Sans guide" : esc(q.guide))}</span></div>
<div class="details">${q.guide === "Les deux" ? pair("Avec guide / pers.", money(r.guided.pp)) : ""}${pair("Coût net", money(o.net))}${q.priceMode === "Vente" ? pair("Écart vente − net", money(o.margin)) : hasSpecialRates() ? pair("Majorations combinées", money(o.margin)) : q.seasonMode === "Prorata" ? pair("Prorata · " + r.effectiveMarkup.toLocaleString("fr-FR", { maximumFractionDigits: 2 }) + " %", money(o.margin)) : pair("Majoration " + (history() ? q.markup + " %" : '<label class="percent"><input type="number" id="markup" aria-label="Majoration en pourcentage" min="0" max="1000" step="0.01" value="' + q.markup + '">%</label>'), money(o.margin))}${financialRows(o, pair, money)}${pair("Frais de dossier", money(o.fees))}${o.tax ? pair("Taxe · " + esc(q.taxBasis || "Majoration seule"), money(o.tax)) : ""}<hr>${pair("Prix de vente", money(o.sale))}<small>Change utilisé · 1 € = ${q.fx.toLocaleString("fr-FR")} Ar${q.usdFx ? " · " + q.usdFx + " USD" : ""}</small>${history() ? "" : btn("pricing", "Ajuster les prix", "sliders-horizontal", "wide")}</div></article>
${feeReview(r)}
${[...new Set(r.warnings)].map((w) => '<p class="warning">' + esc(w) + "</p>").join("")}
${o.net ? `<div class="breakdown"><b>Répartition des coûts</b><div class="strip">${parts.map(([k, x]) => '<i class="' + esc(k) + '" style="width:' + (100 * x) / o.net + '%"></i>').join("")}</div>${parts.map(([k, x]) => pair('<i class="' + esc(k) + '"></i>' + esc(k), money(x))).join("")}</div>` : ""}
<button class="mobileprice" data-a="pricing">${money(o.pp)} / pers. <small>${delta ? (delta > 0 ? "+" : "") + money(delta) : "Prix de vente · " + money(o.sale)}</small></button>`;
}
const pair = (a, b) =>
  '<div class="bar"><span>' + a + "</span><b>" + b + "</b></div>";
function refresh() {
  let r = result();
  $("aside").innerHTML = summary(r);
  tickPrice();
  $("#dates").textContent = dates(r);
  $("#duration").textContent = duration(r);
  q.stops.forEach((s, i) => {
    $("#d" + i).parentElement.querySelector(".step span").textContent =
      s.nights > 1 ? "nuits" : "nuit";
    let lines = r.lines.filter((l) => l.i === i);
    $("#d" + i).textContent = "J" + (stageDay(i) + 1);
    $("#date" + i).textContent = day(date(q.start, stageDay(i)));
    lines.forEach((l, j) => {
      $("#qty" + i + "_" + j).textContent =
        !["EUR", "USD", "MGA"].includes(l.currency) && l.currency
          ? l.qty + " × " + l.price + " " + l.currency
          : l.notes?.length
            ? "Tarif ajusté"
            : l.qty +
              " × " +
              (l.currency === "USD"
                ? l.price.toLocaleString("fr-FR", {
                    maximumFractionDigits: 6,
                  }) + " USD"
                : l.currency === "MGA" &&
                    l.price / q.fx !== Math.round((l.price / q.fx) * 100) / 100
                  ? l.price.toLocaleString("fr-FR", {
                      maximumFractionDigits: 6,
                    }) + " Ar"
                  : money(l.price / (l.currency === "MGA" ? q.fx : 1)));
      $("#total" + i + "_" + j).textContent =
        l.costState && l.costState !== costStates[0]
          ? l.costState
          : guided(l)
            ? "Exclu"
            : (l.kind === "Guide" && q.guide === "Les deux"
                ? "Option + "
                : "") + money(l.total);
    });
    $("#subtotal" + i).textContent = money(
      lines.reduce(
        (a, l) =>
          a + (l.kind === "Guide" && q.guide !== "Avec guide" ? 0 : l.total),
        0,
      ),
    );
  });
  icons();
}
function paymentReview() {
  const c = q.customer;
  if (!c) return "";
  const contractTerms = c.useContractPayment === "Oui";
  const terms = contractTerms
    ? q.stops.flatMap((s) =>
        s.items.flatMap((l) =>
          (l.rate.payments || []).map((row) => ({
            ...row,
            service: l.rate.name,
          })),
        ),
      )
    : c.payments || [];
  if (!terms.length && !c.deposit && !contractTerms) return "";
  return (
    "<h3>" +
    (contractTerms
      ? "Échéances des contrats à vérifier pour le client"
      : "Échéancier client") +
    "</h3>" +
    (c.deposit
      ? "<p>Acompte · " + esc(c.deposit) + " % " + esc(c.trigger) + "</p>"
      : "") +
    (!terms.length && contractTerms
      ? "<p>Les contrats sélectionnés ne comportent aucune échéance.</p>"
      : "") +
    terms
      .map(
        (x) =>
          "<p>" +
          esc(
            [
              x.service,
              x.installment,
              x.pct ? x.pct + " %" : "",
              x.amount ? x.amount + " " + x.currency : "",
              x.event,
              x.shift ? (x.shift > 0 ? "+" : "") + x.shift + " j" : "",
              x.basis,
              x.mode,
              x.note,
            ]
              .filter(Boolean)
              .join(" · "),
          ) +
          "</p>",
      )
      .join("")
  );
}
function costs(r) {
  const both = q.guide === "Les deux";
  const o = offer(r);
  const rows = r.lines
    .map((l) => {
      const extra = (l.guideExtra || 0) + (l.kind === "Guide" ? l.total : 0);
      const base = l.kind === "Guide" && q.guide !== "Avec guide" ? 0 : l.total;
      return `<tr><td>${day(l.start)}</td><td>${esc(l.name)}<small>${esc(l.unit)} ${esc([...(l.notes || []), l.saleSource, l.fx && "Cours " + l.fx + " · brut " + l.raw + " · majoration " + l.markup + " %"].filter(Boolean).join(" · "))}</small></td><td>${l.qty}</td><td>${l.price.toLocaleString("fr-FR", { maximumFractionDigits: 6 })} ${esc(l.currency)}</td><td>${guided(l) ? "Exclu" : money(base)}</td>${both ? "<td>" + (extra ? money(extra) : "—") + "</td>" : ""}</tr>`;
    })
    .join("");
  const breakdown = (r.seasonBreakdown || [])
    .map(
      (x) =>
        esc(season[x.season]) +
        " · " +
        day(x.from) +
        " – " +
        day(x.to) +
        " · " +
        x.nights +
        " × " +
        esc(x.markup) +
        " %",
    )
    .join("<br>");
  const ref = q.referenceCurrency || "EUR";
  const refRate = displayRate({ ...q, outputCurrency: ref });
  const refSale =
    ref === "EUR"
      ? ""
      : refRate
        ? " · " +
          new D(o.sale)
            .times(refRate)
            .toFixed(q.rates?.[ref]?.digits ?? (ref === "MGA" ? 0 : 2)) +
          " " +
          ref
        : " · Cours manquant pour " + ref;
  return `<article><p><b>Coûts internes · ${esc(q.reference || (code ? "C" + code : "…"))}</b> · 1 € = ${esc(q.fx)} Ar${q.usdFx ? " · " + esc(q.usdFx) + " USD" : ""}</p><div class="scroll"><table><thead><tr><th>Date</th><th>Prestation</th><th>Qté</th><th>Tarif</th><th>Coût</th>${both ? "<th>+ guide</th>" : ""}</tr></thead><tbody>${rows}</tbody></table></div><p>${
    r.sections
      ? Object.entries(r.sections)
          .map(([name, value]) => esc(name) + " · " + money(value))
          .join(" / ") + "</p><p>"
      : ""
  }Total net · ${money(o.net)} ${both ? "sans guide · " + money(r.guided.net) + " avec guide" : ""}</p><p>${q.priceMode === "Vente" ? "Écart vente − net" : hasSpecialRates() ? "Majorations combinées" : q.seasonMode === "Prorata" ? "Majoration proratisée · " + r.effectiveMarkup.toLocaleString("fr-FR", { maximumFractionDigits: 2 }) + " %" : "Majoration " + q.markup + " %"} · ${money(o.margin)}${breakdown ? "<small>" + breakdown + "</small>" : ""}${financialRows(o, (a, b) => "<br>" + a + " · " + b, money)}<br>Frais · ${money(o.fees)}<br>Taxe · ${money(o.tax)}<br><b>Vente · ${money(o.sale)}${esc(refSale)}${both ? " sans guide · " + money(r.guided.sale) + " avec guide" : ""}</b></p>${comparisonTable(q, r)}${paymentReview()}</article>`;
}
function clauseLibrary(field, kind) {
  if (!field) return;
  const clauses = records("content").filter(
    (x) => x.kind === kind && x.description?.trim(),
  );
  if (!clauses.length) return;
  const panel = document.createElement("details");
  panel.className = "full clauses";
  panel.innerHTML =
    "<summary>Ajouter des clauses · " +
    kind +
    "</summary>" +
    clauses
      .map(
        (x) =>
          `<label><input type="checkbox"><span>${esc(x.name)} · ${esc(x.language)}<small>${esc(x.description)}</small></span></label>`,
      )
      .join("") +
    '<button type="button" disabled>Ajouter la sélection</button>';
  const items = [...panel.querySelectorAll("input")];
  const add = panel.querySelector("button");
  panel.onchange = () => (add.disabled = !items.some((x) => x.checked));
  add.onclick = () => {
    const texts = items.flatMap((x, i) =>
      x.checked ? [clauses[i].description.trim()] : [],
    );
    field.value = [field.value.trimEnd(), ...new Set(texts)]
      .filter(Boolean)
      .join("\n");
    items.forEach((x) => (x.checked = false));
    add.disabled = true;
    panel.open = false;
    field.focus();
    field.setSelectionRange(field.value.length, field.value.length);
  };
  field.closest("label").before(panel);
}
function completeFromCatalog(f, key, group, keys) {
  if (!f[key]) return;
  f[key].onchange = () => {
    const rec = records(group).find((r) => r.id === f[key].value);
    if (rec)
      for (const [target, source] of Object.entries(keys))
        if (f[target]) f[target].value = rec[source] ?? "";
  };
}
const num = (label, min = 0, max = 1e9, step = 0.000001) => [
  label,
  "number",
  min,
  max,
  step,
];
const int = (label, min = 0, max = 999) => num(label, min, max, 1);
const select = (label, opts) => [label, "select", opts];
const area = (label) => [label, "textarea"];
const options = (k) => db[k].map((x) => [x.id, x.name]);
const season = {
  low: "Basse",
  mid: "Moyenne",
  high: "Haute",
  peak: "Pointe",
  shoulder: "Intermédiaire",
};
const optionalRate = (label) => [label, "optionalRate"];
const protectionFields = {
  next: optionalRate("Protection N+1 (%)"),
  second: optionalRate("Protection N+2 (%)"),
  transport: optionalRate("Protection transport (%)"),
};
const runLegs = () => ({
  originId: placeChoice("Origine liée"),
  destinationId: placeChoice("Destination liée"),
  origin: "Origine",
  stop: "Arrêt",
  destination: "Destination",
  km: num("Km de base"),
  extra: num("Km supplémentaires"),
  note: "Notes",
});
const yes = (label) => select(label, ["Non", "Oui"]);
const currency = select("Devise", ["EUR", "MGA", "USD"]);
const feeMode = select("Base", ["Groupe", "Personne", "Personne / jour"]);
const boards = [
  "BB",
  "HB",
  "FB",
  "BO",
  "Tout compris",
  "Day room",
  "LDBB",
  "LBB",
  "DBB",
  "DBBL",
  "BBL",
];
const sharing = select("Occupation", ["Avec adulte", "Chambre propre"]);
const collection = (label, cols) => [label, "collection", cols];
const terms = collection("Échéancier de paiement", {
  installment: select("Échéance", ["Acompte", "Solde", "Paiement"]),
  pct: num("Part (%)", 0, 100),
  amount: num("Montant fixe"),
  currency,
  basis: "Assiette",
  payee: select("Bénéficiaire", [
    "Prestataire",
    "Guide",
    "Accompagnateur",
    "Chauffeur",
  ]),
  event: select("Événement", [
    "Confirmation",
    "Pro forma",
    "Réservation",
    "Service",
    "Arrivée",
    "Départ",
    "Jour du mois précédent",
    "Facture",
    "Manuel",
  ]),
  shift: int("Décalage (jours ±)", -999),
  mode: select("Mode", [
    "Voucher",
    "Espèces",
    "Virement",
    "M-Vola",
    "Chèque",
    "Autre",
  ]),
  note: "Assiette et conditions",
});
const contacts = collection("Autres contacts", {
  person: "Nom",
  firstName: "Prénom",
  role: "Poste",
  email: "Courriel",
  phone: "Téléphone",
});
const catalogNames = {
  pictures: "Photothèque",
  currencies: "Devises",
  sumcost: "SumCost",
  families: "Familles de catégories",
  tags: "Catégories",
  fees: "Frais de dossier",
  seasons: "Saisons",
  exchange: "Cours de change",
  places: "Localités",
  distances: "Distances",
  content: "Contenus",
  markets: "Marchés",
  vehicles: "Véhicules",
  agency: "Agence",
  ...catalogTypes,
};
let category = (() => {
  try {
    return localStorage.getItem("safari.referentiel") || "fees";
  } catch {
    return "fees";
  }
})();
const records = (k) => (db.catalog || []).filter((x) => x.category === k);
const preset = (title, k) =>
  select(title, [
    ["none", "Saisie libre"],
    ...records(k).map((x) => [x.id, x.name]),
  ]);
const range = { from: ["Début", "date"], to: ["Fin", "date"] };
const placeChoice = (label) =>
  select(label, [
    ["none", "Texte libre"],
    ...records("places").map((p) => [p.id, placeLabel(p)]),
  ]);
const roads = ["Non précisée", "Goudronnée", "Piste", "Mixte"];
const driveTime = (minutes) =>
  Math.floor(minutes / 60) +
  " h" +
  (minutes % 60 ? " " + String(minutes % 60).padStart(2, "0") : "");
function catalogFields() {
  return {
    ...(["legs", "distances"].includes(category)
      ? {
          originId: placeChoice("Origine liée"),
          destinationId: placeChoice("Destination liée"),
        }
      : {}),
    name: "Nom",
    ...{
      pictures: {
        fileName: "Nom du fichier",
        description: area("Description"),
      },
      currencies: {
        iso: "Code ISO",
        digits: int("Décimales", 0, 6),
        inactive: yes("Désactivée"),
        history: collection("Cours par euro", {
          when: ["Date", "date"],
          cost: num("Coût", 0.000001),
          presentation: num("Présentation", 0.000001),
          voucher: num("Voucher", 0.000001),
        }),
      },
      sumcost: {
        display: "Display · libellé",
        capacity: int("Capacity · capacité", 1, Number.MAX_SAFE_INTEGER),
      },
      families: {
        scope: select("Portée", [
          ["suppliers", "Fournisseurs"],
          ["contracts", "Contrats"],
        ]),
      },
      tags: {
        family: select(
          "Famille",
          records("families").map((x) => [
            x.id,
            x.name + " · " + tables[x.scope],
          ]),
        ),
        inactive: yes("Désactivée"),
      },
      fees: {
        fees: num("Montant"),
        currency,
        feeMode,
        defaultFee: yes("Par défaut"),
      },
      seasons: { season: select("Niveau", Object.entries(season)), ...range },
      exchange: {
        ...financeFields({ num, select, collection }, "exchange"),
        fxDate: ["Date du cours", "date"],
        fx: num("Coût · Ar / €", 0.01),
        voucher: num("Voucher · Ar / €", 0.01),
        presentation: num("Présentation · Ar / €", 0.01),
      },
      places: {
        ref: "Code localité",
        country: "Pays",
        region: "Région",
        iata: "Code IATA",
        description: area("Texte itinéraire"),
      },
      distances: {
        origin: "Origine",
        destination: "Destination",
        km: int("Distance (km)", 0, 100000),
        minutes: int("Durée indicative (min)", 0, 100000),
        reverse: yes("Valable dans les deux sens"),
        road: select("Route", roads),
      },
      content: {
        kind: select("Usage", [
          "Hébergement",
          "Parc",
          "Excursion",
          "Transport",
          "Transfert",
          "Repas",
          "Vol",
          "Charter",
          "Guide",
          "Chauffeur",
          "Inclus",
          "Non inclus",
          "Conditions",
          "Itinéraire",
        ]),
        language: select("Langue", ["Français", "Anglais"]),
        display: "Titre public",
        description: area("Description publique"),
      },
      markets: { notes: area("Notes") },
      vehicles: { capacity: int("Capacité", 1), notes: area("Conditions") },
      // Identity printed on the detailed quote: cover, header and footer.
      agency: {
        address: area("Adresse"),
        phone: "Téléphone",
        email: "E-mail",
        website: "Site web",
      },
    }[category],
  };
}
function catalogList() {
  return referentialsPage({
    catalog: db.catalog || [],
    category,
    names: catalogNames,
    season,
    back: !!q,
  });
}
function widgets(data, schema) {
  let seq = 0;
  const groups = [];
  function draw(k, config, value) {
    const [label, type = "text", a, b, c] =
      typeof config === "string" ? [config] : config;
    if (type === "collection") {
      const g = { key: k, fields: a, values: value || [], rows: [] };
      groups.push(g);
      return `<details class="full"><summary>${label} · ${g.values.length}</summary><div id="rows${k}"></div><button type="button" id="more${k}">+ Ajouter une ligne</button></details>`;
    }
    value ??= type === "number" ? (a < 0 ? 0 : a) : "";
    if (
      type === "select" &&
      /(^|_)(currency|preferredCurrency|referenceCurrency)$/.test(k)
    ) {
      const codes = currencyCodes(db).filter(
        (c) => a.includes("EUR") || c !== "EUR",
      );
      if (value && !codes.includes(value)) codes.push(value);
      return (
        "<label>" +
        label +
        '<select required name="' +
        k +
        '">' +
        codes
          .map(
            (c) =>
              "<option " +
              (value === c ? "selected" : "") +
              ">" +
              esc(c) +
              "</option>",
          )
          .join("") +
        "</select></label>"
      );
    }
    const inputType =
      type === "optionalRate"
        ? "number"
        : /(^|_)email$/.test(k)
          ? "email"
          : /(^|_)phone$/.test(k)
            ? "tel"
            : type === "optional"
              ? "date"
              : type;
    const input =
      type === "select"
        ? `<select required name="${k}">${a
            .map((o) => {
              const [id, name] = Array.isArray(o) ? o : [o, o];
              return `<option value="${esc(id)}" ${id === value ? "selected" : ""}>${esc(name)}</option>`;
            })
            .join("")}</select>`
        : type === "textarea"
          ? `<textarea name="${k}">${esc(value)}</textarea>`
          : `<input name="${k}" type="${inputType}" value="${esc(value)}" ${type === "optionalRate" ? 'min="0" step="0.000001" data-nullable="1"' : ""} ${type === "number" ? 'min="' + a + '" max="' + b + '" step="' + c + '"' : ""} ${["date", "number"].includes(type) || (["title", "name", "ref", "detail", "origin", "destination"].includes(k) && !(k === "destination" && schema.booking)) ? "required" : ""}>`;
    return `<label class="${type === "textarea" || k === "id" ? "full" : ""}">${label}${input}</label>`;
  }
  const html = Object.entries(schema)
    .map(([k, v]) => draw(k, v, data[k]))
    .join("");
  function mount() {
    for (const g of groups) {
      const add = (x = {}) => {
        const row = document.createElement("div");
        row.className = "fields subrow";
        const prefix = "row_" + seq++ + "_";
        row.innerHTML =
          Object.entries(g.fields)
            .map(([k, v]) => draw(prefix + k, v, x[k]))
            .join("") + '<button type="button" class="danger">Retirer</button>';
        if (["returnLegs", "beforeLegs"].includes(g.key))
          for (const key of ["origin", "destination"]) {
            const input = row.querySelector('[name$="_' + key + '"]'),
              pick = row.querySelector('[name$="_' + key + 'Id"]');
            pick.onchange = () => {
              const p = records("places").find((x) => x.id === pick.value);
              if (p) input.value = p.name;
              input.readOnly = !!p;
            };
            input.readOnly = pick.value !== "none";
          }
        if (g.key === "patterns")
          row.dataset.pattern = x.patternId || crypto.randomUUID();
        row.querySelector("button").onclick = () => row.remove();
        if (["beforeLegs", "returnLegs"].includes(g.key)) {
          const up = document.createElement("button");
          up.type = "button";
          up.textContent = "Monter le tronçon";
          up.onclick = () => {
            const previous = row.previousElementSibling;
            if (!previous) return;
            row.parentNode.insertBefore(row, previous);
            const i = g.rows.findIndex((x) => x.row === row),
              j = g.rows.findIndex((x) => x.row === previous);
            [g.rows[i], g.rows[j]] = [g.rows[j], g.rows[i]];
          };
          row.append(up);
        }
        $("#rows" + g.key).append(row);
        g.rows.push({ row, prefix });
      };
      if (g.key === "gallery")
        $("#rowsgallery").addEventListener("insertPictures", (event) => {
          for (const x of event.detail)
            if (
              !g.rows.some(
                ({ row }) =>
                  row.isConnected &&
                  row.querySelector("select").value === x.picture,
              )
            )
              add(x);
        });
      g.values.forEach(add);
      const more = $("#more" + g.key);
      if (g.key === "links" && !g.fields.contract[2].length) {
        more.disabled = true;
        more.textContent = "Créez un autre contrat pour le lier";
      }
      more.onclick = () => {
        const owner = more.form.elements;
        const defaults = ["departures", "patterns"].includes(g.key)
          ? { adults: owner.adults.value }
          : g.key === "periods"
            ? {
                from: owner.from.value,
                to: owner.to.value,
                price: owner.price.value,
                sale: owner.sale.value,
              }
            : g.key === "daily"
              ? {
                  day:
                    Math.max(
                      0,
                      ...Array.from(
                        $("#rowsdaily").querySelectorAll('[name$="_day"]'),
                        (x) => Number(x.value),
                      ),
                    ) + 1,
                }
              : g.key === "plans"
                ? { rate: owner.price.value, sale: owner.sale.value }
                : {};
        add(defaults);
        const row = g.rows.at(-1).row;
        row
          .querySelector("input,select,textarea")
          ?.focus({ preventScroll: true });
        row.scrollIntoView({ block: "nearest" });
      };
    }
  }
  function read(f, data) {
    const readField = (el) =>
      el.type === "number"
        ? el.dataset.nullable && !el.value
          ? null
          : el.dataset.auto && !el.value
            ? 0
            : el.valueAsNumber
        : el.value;
    for (const k of Object.keys(schema)) {
      const el = f.elements.namedItem(k);
      if (el && !el.disabled) data[k] = readField(el);
    }
    for (const g of groups)
      data[g.key] = g.rows
        .filter((x) => x.row.isConnected)
        .map(({ prefix, row }) =>
          Object.fromEntries([
            ...Object.keys(g.fields).map((k) => [
              k,
              readField(f.elements.namedItem(prefix + k)),
            ]),
            ...(row.dataset.pattern
              ? [["patternId", row.dataset.pattern]]
              : []),
          ]),
        );
  }
  return { html, mount, read };
}

const fields = () => ({
  clients: {
    ...financeFields({ num, select, collection }, "clients"),
    name: "Nom",
    ref: "Code client",
    type: select("Type", ["Agence B2B", "Particulier B2C"]),
    entity: select("Nature", ["Société", "Particulier"]),
    language: select("Présentation", ["Français", "Anglais"]),
    opening: num("Solde initial (€)", -1e9),
    lastQuote: int("Dernier nº devis initial", 0, 999999999),
    tourCode: "Préfixe tour confirmé",
    lastTour: int("Dernier nº tour", 0, 999999999),
    marketPreset: preset("Marché enregistré", "markets"),
    market: "Marché",
    address: "Adresse",
    city: "Ville",
    zip: "Code postal",
    country: "Pays",
    phone: "Téléphone",
    fax: "Fax",
    contacts,
    alert: area("Alerte vendeur"),
    tourAlert: area("Alerte tour"),
    contact: "Contact",
    role: "Poste",
    email: "Courriel",
    team: "Équipe",
    group: "Groupe",
    useContractPayment: yes("Reprendre les conditions du contrat"),
    deposit: num("Acompte (%)", 0, 100),
    trigger: "Déclencheur",
    ...Object.fromEntries(
      Object.entries(season).map(([k, v]) => [k, num(v + " (%)", 0, 1000)]),
    ),
    notes: area("Conditions de paiement"),
    payments: terms,
  },
  suppliers: {
    currency,
    name: "Nom",
    kind: select("Catégorie", Object.keys(kinds)),
    country: "Pays",
    locationPreset: select("Localité enregistrée", [
      ["none", "Saisie libre"],
      ...records("places").map((x) => [
        x.id,
        [x.name, x.region, x.country, x.ref].filter(Boolean).join(" · "),
      ]),
    ]),
    place: "Localité",
    address: "Adresse",
    group: "Groupe",
    booking: "Réservations",
    account: "Comptabilité",
    region: "Région",
    categoryName: "Classement",
    phone: "Téléphone",
    email: "Courriel",
    contacts,
    description: area("Descriptif"),
  },
  contracts: {
    name: "Nom public",
    supplier: select("Fournisseur", options("suppliers")),
    kind: select("Type de prestation", Object.keys(kinds)),
    detail: "Chambre, pension ou détail public",
    from: ["Début", "date"],
    to: ["Fin", "date"],
    unit: select("Prix par", [
      "Personne / nuit",
      "Chambre",
      "Personne",
      "Kilomètre",
      "Véhicule / jour",
      "Jour",
      "Forfait",
    ]),
    capacity: int("Places par chambre ou véhicule", 1),
    currency: select("Devise", ["EUR", "MGA", "USD"]),
    price: num("Tarif net"),
    driverPricing: select("Prix de la prestation chauffeur", [
      "Commun historique",
      "Distinct",
    ]),
    driverPrice: optionalRate("Tarif chauffeur distinct · 0 gratuit"),
    emptyFuelIncluded: yes("Carburant à vide inclus"),
    alreadyProtected: yes("Coût déjà protégé"),
    ownProtection: yes("Utiliser les taux propres au contrat"),
    ...protectionFields,
    sale: num("Prix de vente unitaire · 0 = absent"),
    periods: collection("Périodes · hors période, tarif de base", {
      from: ["Du", "date"],
      to: ["Au", "date"],
      plan: select("Pension", ["Toutes", ...boards]),
      price: num("Net unitaire"),
      driverPrice: optionalRate("Tarif chauffeur · vide pour hériter"),
      sale: num("Vente unitaire · 0 = absente"),
      closed: yes("Fermée"),
      useExtras: yes("Suppléments de période · 0 conserve la grille"),
      singleRate: num("Supplément single"),
      localGuide: num("Guide local"),
      driver: num("Chauffeur"),
      leader: num("Accompagnateur"),
      tripleRate: num("Triple / pers."),
      quadRate: num("Quadruple / pers."),
    }),
    links: collection("Autres prestations liées", {
      contract: select("Contrat", options("contracts")),
    }),
    dailyMinimum: num("Minimum par véhicule / jour hors carburant"),
    fuelPer100: num("Litres / 100 km"),
    fuelPrice: num("Prix du litre · devise contrat"),
    note: area("Alerte interne à la sélection"),
    terms: area("Conditions publiques du contrat"),
    internal: "Nom interne",
    closed: yes("Fermé"),
    release: int("Rétrocession (jours)"),
    hide: yes("Masquer dans l’itinéraire"),
    voucherAuto: yes("Prévu au voucher"),
    link: select("Service lié automatique", [
      ["none", "Aucun"],
      ...options("contracts"),
    ]),
    contentPreset: preset("Contenu enregistré", "content"),
    vehiclePreset: preset("Modèle de véhicule", "vehicles"),
    description: area("Descriptif client"),
    board: select("Pension par défaut", ["Non précisée", ...boards]),
    checkin: "Arrivée à",
    checkout: "Départ à",
    room: "Type de chambre",
    vehicle: "Véhicule",
    fullDay: num("Journée"),
    halfDay: num("Demi-journée"),
    overland: num("Overland"),
    emptyDay: num("À vide / jour"),
    pickup: "Heure de prise en charge",
    returnName: "Nom du retour",
    eligibility: "Public et conditions d’accès",
    plans: collection("Grille par personne et nuit", {
      plan: select("Pension", boards),
      rate: num("Double / pers."),
      tripleRate: num("Triple / pers. · 0 = base"),
      quadRate: num("Quadruple / pers. · 0 = base"),
      checkin: "Arrivée à",
      checkout: "Départ à",
      sale: num("Vente double / pers. · 0 = absente"),
      singleRate: num("Supplément single"),
      localGuide: num("Guide local"),
      driver: num("Chauffeur"),
      leader: num("Accompagnateur"),
    }),
    childRules: collection("Enfants · personne / nuit", {
      note: "Note de la règle",
      minAge: int("Âge minimum", 0, 17),
      maxAge: int("Âge maximum", 0, 17),
      sharing,
      minAdults: int("Adultes min."),
      minChildren: int("Enfants min."),
      maxChildren: int("Enfants max. · 0 illimité"),
      method: select("Calcul", ["Gratuit", "Forfait", "Réduction %"]),
      value: num("Montant ou %"),
    }),
    tiers: collection("Paliers de groupe", {
      note: "Note du palier",
      minPax: int("Min. voyageurs", 1),
      maxPax: int("Max. voyageurs", 1),
      minStay: int("Min. nuits"),
      maxStay: int("Max. nuits"),
      method: select("Calcul", [
        "Tarif fixe",
        "Réduction %",
        "Remise unitaire",
      ]),
      value: num("Valeur"),
    }),
    special: collection("Suppléments datés", {
      when: ["Date", "date"],
      value: num("Montant"),
      basis: select("Base", ["Groupe", "Personne", "Adulte", "Enfant", "Bébé"]),
    }),
    guarantees: collection("Départs garantis", { when: ["Date", "date"] }),
    payments: terms,
    ...contractFields({ select, int, num, area, collection, yes, boards }),
  },
});
function form(
  title,
  obj,
  schema,
  submit,
  extra = "",
  action = "Valider",
  showPrice = false,
) {
  const data = structuredClone(obj);
  if (schema.ownProtection) {
    Object.assign(data, data.protections || {});
    if (!data.id && !data.driverPricing) data.driverPricing = "Distinct";
  }
  if (["catalog", "clients", "suppliers"].includes(section))
    schema = {
      ...schema,
      ...extraFields(section === "catalog" ? obj.category : section, {
        db,
        select,
        area,
        collection,
        yes,
      }),
    };
  if (
    schema.contentPreset ||
    (schema.filterKind &&
      (obj.rate?.gallery?.length ||
        obj.gallery?.length ||
        db.catalog.some((p) => p.category === "pictures"))) ||
    schema.nights ||
    ["content", "legs"].includes(data.category)
  ) {
    const choices = db.catalog
      .filter((p) => p.category === "pictures")
      .map((p) => [
        p.id,
        p.name + " · " + (p.fileName || p.id) + " · " + p.health,
      ]);
    for (const x of data.gallery || [])
      if (!choices.some(([id]) => id === x.picture))
        choices.push([x.picture, "Copie figée · " + x.picture]);
    schema.gallery = collection("Photothèque", {
      picture: select("Photo", choices),
      caption: "Légende",
      rank: int("Ordre", 0, 999),
    });
  }
  const ui = widgets(data, schema);
  modal.innerHTML = `<form><div class="bar"><h2>${esc(title)}</h2>${btn("close", "", "x", "ghost", "Fermer")}</div><div class="fields">${ui.html}</div>${extra}<output></output><footer>${btn("close", "Annuler")}<button class="primary">${action}</button></footer></form>`;
  const f = $("form");
  ui.mount();
  if (schema.ownProtection) {
    const sync = () => {
      for (const key of rateKeys) {
        const input = f.elements.namedItem(key);
        input.disabled = f.elements.ownProtection.value !== "Oui";
        input.required = !input.disabled;
        input.placeholder = String(db.protections[key] ?? "Non défini");
      }
    };
    f.elements.ownProtection.addEventListener("change", sync);
    sync();
  }
  if (schema.gallery && !schema.gallery[2].picture[2].length) {
    const add = f.querySelector("#moregallery");
    add.disabled = true;
    add.textContent = "Ajoutez une image dans la photothèque";
  }
  const inputs = f.elements;
  if (data.category === "currencies" && data.id) {
    inputs.iso.readOnly = true;
    if (originals[data.iso]) {
      inputs.inactive.disabled = true;
      f.querySelector("#rowshistory").closest("details").hidden = true;
    }
  }
  if (inputs.supplier && inputs.unit && !data.kind) {
    if (inputs.supplier.options.length > 1 && !data.supplier) {
      const prompt = new Option("Choisir un fournisseur…", "", true, true);
      prompt.disabled = true;
      inputs.supplier.add(prompt, 0);
      inputs.supplier.value = "";
    }
    const suggested = db.suppliers.find(
      (x) => x.id === inputs.supplier.value,
    )?.kind;
    if (Object.hasOwn(kinds, suggested)) inputs.kind.value = suggested;
  }
  for (const field of f.querySelectorAll('input[type="number"]')) {
    if (field.step === "1") field.inputMode = "numeric";
  }
  f.addEventListener("focusin", (event) => {
    const field = event.target;
    if (field.type === "number" && field.value === "0") field.select();
  });
  enhanceForm(f);
  prepareFlow(f);
  enhanceSelectors(f);
  setupContract(f, data, db.suppliers);
  const readTags =
    ["suppliers", "contracts"].includes(section) && schema.name
      ? assignment(f, db, section, data)
      : null;
  if (data.id && ["families", "tags"].includes(data.category))
    (inputs.scope || inputs.family).disabled = true;

  function values() {
    const draft = structuredClone(data);
    ui.read(f, draft);
    if (schema.ownProtection) {
      draft.protections = Object.fromEntries(
        rateKeys.map((k) => [k, draft[k]]),
      );
      for (const k of rateKeys) delete draft[k];
    }
    if (schema.gallery) {
      const files = [
        ...(data.gallery || []).map((x) => ({
          ...x,
          id: x.picture,
          category: "pictures",
        })),
        ...db.catalog,
      ];
      resolveGallery(draft, files);
    }
    if (readTags) draft.tags = readTags();
    normalizeQuoteDraft(f, draft);
    if (schema.driverMode) normalizeContract(f, draft);
    if (schema.booking || schema.lastQuote) normalizeAccount(f, draft);
    readCatalogExtras(f, draft);
    return draft;
  }
  watchDraft(f);
  if (schema.count || schema.nights || showPrice) {
    previewPrice(
      f,
      () => {
        const proposal = submit(values(), true);
        const totals = calculate(proposal);
        return (proposal.guide === "Avec guide" ? totals.guided : totals.base)
          .pp;
      },
      offer(result()).pp,
      money,
    );
  }
  f.onsubmit = async (e) => {
    e.preventDefault();
    if (f.inert || !checkFields(f)) return;
    const draft = values();
    const button = f.querySelector("footer .primary");
    button.disabled = true;
    button.textContent = "En cours…";
    f.inert = true;
    f.setAttribute("aria-busy", "true");
    try {
      await submit(draft);
      modal.close();
    } catch (err) {
      f.inert = false;
      const out = f.querySelector("output");
      out.textContent = err.message;
      const key = [
        [/Ce code existe/, "ref"],
        [/pension/i, "plan"],
        [/USD/, "usdFx"],
        [/saison|prorata/i, "seasonMode"],
        [/chambre|répartition/i, "single"],
        [/carburant/i, "addFuel"],
        [/service lié|prestations liées/i, "link"],
        [/départ|retour/i, "start"],
        [/vente/i, "priceMode"],
      ].find(([re, key]) => re.test(err.message) && inputs.namedItem(key));
      if (key) revealField(inputs.namedItem(key[1]));
      else {
        out.tabIndex = -1;
        out.focus();
      }
    } finally {
      f.inert = false;
      f.removeAttribute("aria-busy");
      button.textContent = action;
      button.disabled = false;
    }
  };
  completeFromCatalog(f.elements, "marketPreset", "markets", {
    market: "name",
  });
  completeFromCatalog(f.elements, "locationPreset", "places", {
    place: "name",
    region: "region",
    country: "country",
  });
  completeFromCatalog(f.elements, "contentPreset", "content", {
    description: "description",
  });
  completeFromCatalog(f.elements, "vehiclePreset", "vehicles", {
    vehicle: "name",
    capacity: "capacity",
  });
  enhanceCatalogForm(f, db, data);
  modal.showModal();
  modal.scrollTop = 0;
  icons();
  return f.elements;
}
function change(next) {
  assignIds(next);
  calculate(next);
  q = next;
  dirty = true;
  render();
}
function settings(fresh, prices) {
  if (!db.clients.length) return notify("Créez un client dans Clients.");
  const data = fresh
    ? {
        ...blank,
        protections: db.protections,
        start: new Date().toLocaleDateString("sv-SE"),
        fxDate: new Date().toISOString().slice(0, 10),
        client: db.clients[0].id,
        markup: db.clients[0].mid,
        stops: [stop("Arrivée")],
      }
    : q;
  const pricing = {
    ...financeFields({ num, select, collection }, "pricing"),
    ...financeFields({ num, select, collection }, "exchange"),
    roleRates: collection("Majorations spécifiques · tarifs nets", {
      role: select("Poste", ["Guide", "Accompagnateur", "Single voyageur"]),
      percent: num("Majoration sur ce coût (%)", 0, 1000),
    }),
    priceMode: select("Base tarifaire", ["Net", "Vente"]),
    saleFallback: yes("Vente absente · autoriser le net majoré pour la ligne"),
    feeLines: collection("Frais complémentaires", {
      template: preset("Barème", "fees"),
      label: "Libellé",
      fees: num("Montant"),
      feeMode,
      currency,
    }),
    feePreset: preset("Barème de frais", "fees"),
    feeReason: "Motif des frais de base",
    currency,
    updateRates: yes("Actualiser les autres cours datés"),
    exchangePreset: preset("Cours enregistré", "exchange"),
    season: select("Saison", Object.entries(season)),
    markup: num("Majoration du coût (%)", 0, 1000),
    fees: num("Frais de base"),
    feeMode: select("Frais par", ["Groupe", "Personne", "Personne / jour"]),
    refreshProtection: yes("Actualiser les protections de l’agence"),
    referenceCurrency: select(
      "Devise de référence de la Cost Sheet",
      currencyCodes(db),
    ),
    tax: num("Taxe (%)", 0, 100),
    guide: select("Guide", ["Sans guide", "Avec guide", "Les deux"]),
    localGuides: int("Guides à loger avec guide"),
    ...leaderFields({ select }),
    leaders: int("Accompagnateurs à loger · deux variantes"),
    guideSingle: yes("Supplément single guide"),
    leaderSingle: yes("Supplément single accompagnateur"),
    focEvery: int("Hébergement · N payants pour 1 gratuit"),
    focTarget: select("Gratuité hébergement", [
      "Aucune",
      "Guide",
      "Accompagnateur",
      "Voyageur",
    ]),
    forceFoc: yes("Forcer une gratuité guide ou accompagnateur"),
    fxDate: ["Date des cours", "date"],
    fx: num("Coût · Ar / €", 0.01),
    voucher: num("Voucher · Ar / €", 0.01),
    presentation: num("Présentation · Ar / €", 0.01),
  };
  const f = form(
    prices
      ? "Prix et change"
      : fresh
        ? "Nouvelle cotation"
        : "Paramètres du voyage",
    {
      fxDate: new Date().toISOString().slice(0, 10),
      voucher: 4850,
      presentation: 4900,
      ...data,
      updateRates: data.updateRates ? "Oui" : "Non",
      refreshProtection: data.refreshProtection ? "Oui" : "Non",
    },
    prices
      ? pricing
      : {
          title: "Nom du voyage",
          ...(!code || fresh
            ? { client: select("Client", options("clients")) }
            : {}),
          start: ["Départ", "date"],
          until: ["Dernier départ possible (facultatif)", "optional"],
          expectedEnd: ["Retour prévu (dates fixes)", "optional"],
          arrival: "Point d’arrivée",
          departure: "Point de départ",
          displayClient: "Nom public du client",
          seller: "Vendeur",
          hof: "HOF",
          ready: yes("Prêt"),
          valid: yes("Valide"),
          site: "Code du bureau",
          source: "Source de la demande",
          sent: yes("Devis envoyé · suivi manuel"),
          sentAt: ["Date d’envoi", "optional"],
          firstDay: optionalRate("Premier jour · numéro"),
          seasonFrom: ["Validité saison du", "optional"],
          seasonTo: ["Validité saison au", "optional"],
          displayFrom: ["Afficher du", "optional"],
          displayTo: ["Afficher au", "optional"],
          validUntil: ["Valide jusqu’au", "optional"],
          inquiry: yes("Demande de renseignements"),
          series: "Série",
          locked: yes("Verrouiller à l’enregistrement"),
          status: select("État", [
            "Brouillon",
            "Prêt",
            "Validé",
            "Envoyé",
            ...statuses,
          ]),
          travelType: select("Type", [
            "Individuel",
            "Groupe",
            "Série",
            "Incentive",
            "Éductour",
            "Voyage de familiarisation",
          ]),
          adults: int("Adultes", 1),
          children: int("Enfants au plein tarif"),
          minors: collection("Autres enfants avec règle d’âge", {
            age: int("Âge", 0, 17),
            sharing,
            category: select("Catégorie", ["Enfant", "Jeune", "Bébé"]),
          }),
          ...quoteExtraFields({ collection, int, select }),
          single: int("Singles · 0 partout = auto"),
          double: int("Doubles"),
          triple: int("Triples"),
          quad: int("Quadruples"),
          ...pricing,
          includePreset: preset("Modèle inclus", "content"),
          excludePreset: preset("Modèle exclusions", "content"),
          included: area("Inclus"),
          excluded: area("Non inclus"),
        },
    (x, preview) => {
      x.customer = db.clients.find((c) => c.id === x.client);
      if (x.sent === "Non") delete x.sentAt;
      if (fresh) {
        x.language = x.customer.language || "Français";
        applyClientLayout(x, db.layouts);
      }
      x.refreshProtection = x.refreshProtection === "Oui";
      if (x.refreshProtection) x.protections = db.protections;
      x.updateRates = x.updateRates === "Oui";
      if (fresh || x.fxDate !== q?.fxDate || x.updateRates || !x.rates)
        x.rates = ratesAt(db.catalog, x.fxDate);
      finishFinance(x, db);
      if (preview) return x;
      calculate(x);
      if (fresh) {
        folded.clear();
        copyFrom = undefined;
        doneOn = undefined;
        code = v = undefined;
        section = "";
        tab = 0;
      }
      change(x);
    },
    "<p>Les achats utilisent le cours de coût. Le cours de présentation convertit la vente en euros pour le document client. Le taux voucher reste informatif.</p>",
    fresh ? "Créer le devis" : "Appliquer",
    !fresh,
  );
  const update = () =>
    (f.markup.value =
      db.clients.find((c) => c.id === (f.client?.value || data.client))[
        f.season.value
      ] ?? 0);
  f.season.onchange = update;
  if (f.client) {
    const alert = () => {
      $("form output").textContent =
        db.clients.find((c) => c.id === f.client.value)?.alert || "";
    };
    alert();
    f.client.onchange = () => {
      update();
      alert();
    };
  }
  if (f.start)
    f.start.onchange = () => {
      const options = records("seasons").filter(
        (r) => r.from <= f.start.value && r.to >= f.start.value,
      );
      if (options.length === 1) {
        f.season.value = options[0].season;
        update();
      }
    };
  clauseLibrary(f.included, "Inclus");
  clauseLibrary(f.excluded, "Non inclus");
  completeFromCatalog(f, "includePreset", "content", {
    included: "description",
  });
  completeFromCatalog(f, "excludePreset", "content", {
    excluded: "description",
  });
  completeFromCatalog(f, "feePreset", "fees", {
    fees: "fees",
    feeMode: "feeMode",
    currency: "currency",
  });
  completeFromCatalog(f, "exchangePreset", "exchange", {
    fxDate: "fxDate",
    fx: "fx",
    voucher: "voucher",
    presentation: "presentation",
  });
  if (fresh) {
    const fee = records("fees").find((r) => r.defaultFee === "Oui");
    const rate = records("exchange")
      .filter((r) => r.fxDate <= f.fxDate.value)
      .sort((a, b) => b.fxDate.localeCompare(a.fxDate))[0];
    if (fee) {
      f.feePreset.value = fee.id;
      f.feePreset.onchange();
    }
    if (rate) {
      f.exchangePreset.value = rate.id;
      f.exchangePreset.onchange();
    }
    f.start.onchange();
  }
  bindFinance(f, db, data, fresh);

  if (f.sent) {
    const showSent = () => {
      f.sentAt.disabled = f.sent.value !== "Oui";
      f.sentAt.closest("label").hidden = f.sentAt.disabled;
      if (f.sent.value === "Oui" && !f.sentAt.value)
        f.sentAt.value = new Date().toLocaleDateString("sv-SE");
    };
    if (!data.ready && ["Prêt", "Validé", "Envoyé"].includes(data.status))
      f.ready.value = "Oui";
    if (!data.valid && data.status === "Validé") f.valid.value = "Oui";
    if (data.status === "Envoyé" && !data.sent) f.sent.value = "Oui";
    f.sent.addEventListener("change", () => {
      if (f.sent.value === "Non" && f.status.value === "Envoyé")
        f.status.value = "Brouillon";
    });
    f.sent.addEventListener("change", showSent);
    f.status.addEventListener("change", () => {
      if (["Prêt", "Validé", "Envoyé"].includes(f.status.value))
        f.ready.value = "Oui";
      if (f.status.value === "Validé") f.valid.value = "Oui";
      if (f.status.value === "Envoyé") {
        f.sent.value = "Oui";
        showSent();
      }
    });
    showSent();
  }
}
async function handle(action) {
  let [a, b, c] = action.split(":"),
    i = +b,
    j = +c;
  if (a === "rooming")
    return roomingDialog(modal, q, history(), (rooming) =>
      change({ ...q, rooming }),
    );
  if (a === "linkedOptions") {
    const available = (await api({ op: "optionList" })).filter(
      (x) => x.code !== code,
    );
    const choices = available.map((x) => [
      x.code + "/" + x.v,
      x.reference +
        " · V" +
        x.v +
        " · " +
        x.start +
        " · " +
        x.people +
        " pers.",
    ]);
    const f = form(
      "Options · référence " + (q.reference || q.title),
      q,
      {
        transportChoice: select("Option de transport retenue", [
          "1",
          "2",
          "3",
          "4",
          "5",
        ]),
        optionsTitle: "Titre des options",
        options: collection("Versions liées", {
          key: select("Cotation et version", choices),
          rank: int("Ordre", 1, 999),
          title: "Titre",
          note: "Note publique",
          party: yes("Répartition"),
          route: yes("Itinéraire résumé"),
          full: yes("Itinéraire complet"),
          hotels: yes("Hébergements"),
          services: yes("Services"),
          photos: yes("Photos"),
          regions: yes("Régions"),
          countries: yes("Pays"),
        }),
      },
      (x) => {
        if (history()) return;
        if (
          new Set(x.options.map((o) => o.key.split("/")[0])).size !==
          x.options.length
        )
          throw Error("Devis en double.");
        for (const link of x.options)
          link.snapshot = available.find(
            (s) => s.code + "/" + s.v === link.key,
          );
        change(x);
      },
      "<div id='optionPreview'></div>",
      "Appliquer",
    );
    if (!choices.length) $("#moreoptions").disabled = true;
    const preview = $("#optionPreview");
    const show = () => {
      const draft = {
        ...q,
        transportChoice: f.transportChoice.value,
        options: [...$("#rowsoptions").children].map((row) => ({
          snapshot: available.find(
            (s) => s.code + "/" + s.v === row.querySelector("select").value,
          ),
          rank: +row.querySelector("input").value,
        })),
      };
      try {
        preview.textContent = compareOptions(draft, calculate(draft))
          .map((x) =>
            [
              x.snapshot.reference,
              x.snapshot.start,
              x.snapshot.people + " pers.",
              x.snapshot.total?.toLocaleString("fr-FR"),
              x.snapshot.currency,
              x.reason ||
                x.diff?.toLocaleString("fr-FR", { signDisplay: "exceptZero" }),
            ].join(" · "),
          )
          .join(" / ");
      } catch (e) {
        preview.textContent = e.message;
      }
    };
    const owner = f.transportChoice.form;
    owner.addEventListener("input", show);
    owner.addEventListener("click", () => queueMicrotask(show));
    if (history())
      for (const el of owner.querySelectorAll(
        ".fields input,.fields button,.fields select,footer .primary",
      ))
        el.disabled = true;
    show();
    return;
  }
  if (a === "protections") {
    return form(
      "Protections générales · administrateur",
      db.protections,
      {
        ...protectionFields,
        adminToken: ["Clé administrateur locale", "password"],
      },
      async ({ adminToken, ...values }) => {
        await api({ op: "protections", data: values }, null, adminToken);
        db = await api();
        render();
      },
      "<p>Les trois taux sont requis. Une valeur nulle est admise.</p>",
      "Enregistrer",
    );
  }
  if (a === "confirmFees" && !history()) {
    const r = calculate(q);
    if (
      r.feePending &&
      confirm(
        "Conserver toutes les lignes de frais affichées comme frais distincts ?",
      )
    )
      change({ ...q, feeApproval: r.feeSignatures });
    return;
  }
  if (a === "report") {
    reportData = ["statistics", "seriesList"].includes(b)
      ? await api({ op: b })
      : [];
    report = b;
    returnTo = null;
    section = b === "costs" ? "contracts" : "quotes";
    return render();
  }
  if (a === "external")
    return form(
      "Recenser un tour existant sans devis",
      {},
      {
        reference: "Référence",
        owner: select("Client", options("clients")),
        created: ["Création", "date"],
        validity: ["Validité", "optional"],
        hof: "HOF",
        series: "Série",
        cancelled: yes("Annulé"),
      },
      async (x) => {
        await api({
          op: "external",
          data: { ...x, client: x.owner, cancelled: x.cancelled === "Oui" },
        });
        db = await api();
        render();
      },
    );
  if (a === "links") {
    const source = async (key, n, issue) => {
      if (dirty && !confirm("Abandonner les modifications ?")) return;
      modal.close();
      openVersion((await versionsOf(key)).find((x) => x.v === n));
      if (issue && !history())
        await handle(
          issue.room
            ? "rooming"
            : issue.i == null
              ? "settings"
              : "item:" + issue.i + ":" + issue.j,
        );
      else if (issue)
        notify("Version en lecture seule · ouvrez un amendement.");
    };
    const show = async (id) =>
      dossierView(
        modal,
        id,
        await api({ op: "dossier", id }),
        db.links.find((l) => l.dossier === id).cancelled,
        source,
        async (id) => {
          await api({ op: "cancelOps", id });
          db = await api();
          render();
          await show(id);
        },
      );
    return linkDialog(
      modal,
      db,
      await versionsOf(i),
      async (input) => {
        const result = await api(input);
        db = await api();
        render();
        if (input.op === "ops") await show(result);
        else {
          modal.close();
          notify("Départ rattaché à " + result);
        }
      },
      show,
      source,
    );
  }
  if (a === "close") return closeDraft(modal);
  if (a === "revise") {
    const visible = document.querySelectorAll(".directory .line");
    const rows = db.contracts.filter((_, i) => !visible[i]?.hidden);
    if (!rows.length) return notify("Aucun contrat ne correspond aux filtres.");
    return batchDialog(
      modal,
      rows,
      async (data) => {
        const n = await api({ op: "revise", data });
        db = await api();
        render();
        notify(n + " contrat" + (n === 1 ? " révisé" : "s révisés"));
      },
      watchDraft,
      currencyCodes(db),
    );
  }
  if (a === "printList") return window.print();
  if (a === "print" || a === "rtf") {
    if (tab === 2 && !displayRate(q))
      return notify("Renseignez le cours de présentation.");
    if (tab === 2 && result().warnings.length)
      return notify("Corrigez les alertes avant impression.");
    if (a === "rtf") return downloadRtf(q, result(), v, tab === 1);
    return window.print();
  }
  if (a === "category") {
    if (!Object.hasOwn(catalogNames, b)) return;
    category = b;
    try {
      localStorage.setItem("safari.referentiel", b);
    } catch {}
    render();
    return $(`.ref-cat[data-cat="${b}"]`)?.focus({ preventScroll: true });
  }
  if (a === "route" || a === "swap") {
    const origin = $("#origin"),
      destination = $("#destination");
    if (a === "swap") {
      [origin.value, destination.value] = [destination.value, origin.value];
      [origin.dataset.place, destination.dataset.place] = [
        destination.dataset.place || "",
        origin.dataset.place || "",
      ];
    }
    const routes = [
      ["Le plus court", shortest],
      ["Le plus rapide", fastest],
    ];
    // One line per criterion: label, the stops, then distance and time.
    $("#routeResult").innerHTML = routes
      .map(([label, find]) => {
        const path = find(
          records("distances"),
          origin.dataset.place || origin.value,
          destination.dataset.place || destination.value,
        );
        return `<p class="ref-route"><b>${label}</b>${
          path
            ? `<span class="ref-route-path">${path.path.map(esc).join(icon("arrow-right"))}</span><span class="ref-route-km">${path.km} km</span><span class="ref-route-time">${path.minutes ? driveTime(path.minutes) : "Durée inconnue"}</span>`
            : `<span class="ref-route-none">Aucun trajet renseigné entre ces localités</span>`
        }</p>`;
      })
      .join("");
    icons();
    return;
  }
  if (a === "catalog" || a === "quotes" || Object.hasOwn(tables, a)) {
    report = returnTo = null;
    section = a;
    return render();
  }
  if (a === "back") {
    section = "";
    return render();
  }
  if (a === "copy") {
    if (dirty && !confirm("Abandonner les modifications ?")) return;
    const row = db.versions.find((x) => x.code === i);
    openVersion(row);
    copyFrom = { code, v };
    q.protections = db.protections;
    code = v = undefined;
    doneOn = undefined;
    delete q.reference;
    q.status = "Brouillon";
    q.ready = q.valid = "Non";
    q.sent = "Non";
    delete q.sentAt;
    q.locked = "Non";
    q.title += " · Copie";
    dirty = true;
    render();
    return;
  }
  if (a === "open" || a === "version" || a === "latest") {
    if (dirty && !confirm("Abandonner les modifications en cours ?")) return;
    modal.close();
    return openVersion(
      a === "latest"
        ? latest()
        : a === "open"
          ? db.versions.find((x) => x.code === i)
          : (await versionsOf(code)).find((x) => x.v === i),
    );
  }
  if (a === "history") {
    modal.removeAttribute("aria-labelledby");
    modal.setAttribute("aria-label", "Historique des versions");
    modal.innerHTML =
      `<div class="bar"><h2>Versions de ${esc(q.reference || (code ? "C" + code : "…"))}</h2>${btn("close", "", "x", "ghost", "Fermer")}</div>` +
      ((code ? await versionsOf(code) : [])
        .map((x) =>
          btn(
            "version:" + x.v,
            "V" +
              x.v +
              " · " +
              new Date(x.created).toLocaleString("fr-FR") +
              " · " +
              money(offerFor(x.data).pp) +
              " / pers.",
            "history",
            "wide",
          ),
        )
        .join("") || "Enregistrez le premier devis.");
    modal.showModal();
    return icons();
  }
  if (a === "fold" || a === "foldAll") {
    if (a === "fold") folded.has(i) ? folded.delete(i) : folded.add(i);
    else if (folded.size) folded.clear();
    else q.stops.forEach((_, n) => folded.add(n));
    return render();
  }
  if (section) {
    if (section === "quotes") {
      if (!dirty || confirm("Abandonner les modifications ?")) settings(true);
      return;
    }
    if (a === "delete") {
      const file = db.catalog.find(
        (p) => p.category === "pictures" && p.id === b,
      );
      if (file?.uses.length)
        return notify("Détachez d’abord les liens · " + file.uses.join(", "));
      if (
        confirm(
          file
            ? "Supprimer " +
                file.name +
                " sans lien actif ? Les versions enregistrées conserveront leur copie."
            : "Supprimer cette fiche ?",
        )
      ) {
        await api({ op: "delete", table: section, id: b });
        db = await api();
        render();
      }
      return;
    }
    if (section === "contracts" && !db.suppliers.length)
      return notify("Créez d’abord un fournisseur.");
    if (
      section === "catalog" &&
      category === "tags" &&
      !records("families").length
    )
      return notify("Créez d’abord une famille de catégories.");
    const year = new Date().getFullYear() + 1;
    const obj = structuredClone(db[section].find((x) => x.id === b)) || {
      ...{
        clients: { low: 15, mid: 20, high: 25, peak: 30, shoulder: 18 },
        suppliers: { country: "Madagascar" },
        contracts: { capacity: 2, from: year + "-01-01", to: year + "-12-31" },
      }[section],
    };
    if (a === "extend") {
      try {
        Object.assign(
          obj,
          renew(obj, { mode: "extend", years: 1, leap: "ask" }),
        );
      } catch (e) {
        if (!e.message.includes("29 février")) throw e;
        if (
          !confirm(
            "Reporter le 29 février au 28 février ? Pour choisir le 1er mars, utilisez Réviser les tarifs.",
          )
        )
          return;
        Object.assign(
          obj,
          renew(obj, { mode: "extend", years: 1, leap: "feb" }),
        );
      }
      delete obj.id;
      obj.sourceId = b;
      delete obj.rev;
      b = undefined;
    }
    return form(
      section === "catalog"
        ? catalogNames[category]
        : a === "extend"
          ? "Nouvelle période"
          : b
            ? {
                clients: "Modifier le client",
                suppliers: "Modifier le fournisseur",
                contracts: "Modifier le contrat",
              }[section]
            : createLabels[section],
      section === "catalog" ? { category, ...obj } : obj,
      section === "catalog" ? catalogFields() : fields()[section],
      async (data) => {
        if (
          section === "catalog" &&
          category === "places" &&
          b &&
          obj.name !== data.name
        ) {
          const { related, free } = placeLinks(db, obj);
          if (
            !confirm(
              "Mettre à jour · " +
                (related.join(", ") || "aucun lien") +
                "\nTextes libres inchangés · " +
                (free.join(", ") || "aucun"),
            )
          )
            throw Error("Renommage annulé.");
        }
        await api({ op: "put", table: section, id: b, data });
        db = await api();
        render();
      },
      "",
      "Enregistrer",
    );
  }
  if (a === "amend" && !archived()) {
    change({
      ...q,
      locked: "Non",
      status: "Brouillon",
      ready: "Non",
      valid: "Non",
      sent: "Non",
      sentAt: "",
    });
    return;
  }
  if (history())
    return notify("Revenez à la version actuelle pour modifier le devis.");
  if (a === "output") {
    outputDialog(modal, q, change, db.layouts);
    watchDraft(modal.querySelector("form"));
    return;
  }
  if (a === "rename") {
    const input = document.createElement("input");
    input.value = q.title;
    input.setAttribute("aria-label", "Nom du voyage");
    $("h1").replaceChildren(input);
    input.focus();
    input.select();
    input.onkeydown = (e) => {
      if (e.key === "Escape") input.value = q.title;
      if (["Enter", "Escape"].includes(e.key)) input.blur();
    };
    input.onblur = () => {
      q.title = input.value.trim() || q.title;
      syncDirty();
      $("h1").innerHTML =
        esc(q.title) +
        btn("rename", "", "pencil", "ghost", "Renommer le voyage");
      icons();
    };
    return;
  }
  if (a === "settings" || a === "pricing")
    return settings(false, a === "pricing");
  if (a === "save") {
    if (!q.stops.some((s) => s.items.length))
      return notify("Ajoutez au moins une prestation.");
    const key = await api({ op: "save", code, v, copyFrom, data: q });
    db = await api();
    openVersion(db.versions.find((x) => x.code === key));
    return notify("Version " + v + " enregistrée");
  }
  const next = structuredClone(q),
    s = next.stops[i];
  if (a === "plus" || a === "minus") {
    let input = $('[data-i="' + i + '"][data-k="' + c + '"]');
    if (a === "plus") input.stepUp();
    else input.stepDown();
    return inline(input);
  }
  if (a === "stop" || a === "addstop") {
    const prev = s
      ? next.stops[i - 1]?.name || q.arrival
      : next.stops.at(-1)?.name;
    const previousPlace = s ? next.stops[i - 1] : next.stops.at(-1);
    const formStop = form(
      s ? "Modifier l’étape" : "Ajouter une étape",
      s || stop(),
      {
        location: placeChoice("Localité"),
        name: "Destination",
        nights: int("Nuits", 0, 365),
        km: int("Trajet entrant (km)", 0, 100000),
        drive: "Temps de route · ex. 3 h",
        road: select("Route", roads),
        extra: int("Kilomètres additionnels", 0, 100000),
        description: area("Texte client"),
      },
      (x, preview) => {
        const draft = structuredClone(next);
        if (s) draft.stops[i] = x;
        else draft.stops[q.stops.length] = x;
        if (preview) return draft;
        change(draft);
      },
      s && q.stops.length > 1
        ? btn("remove:" + i, "Supprimer cette étape", "trash-2", "danger")
        : "",
      s ? "Appliquer" : "Ajouter l’étape",
    );
    formStop.location.onchange = () => {
      const place = records("places").find(
        (x) => x.id === formStop.location.value,
      );
      if (place) {
        formStop.namedItem("name").value = place.name;
        if (!formStop.description.value)
          formStop.description.value = place.description || "";
        formStop.namedItem("name").onchange();
        formStop.location.closest("details").open = false;
        formStop.nights.focus();
      }
    };
    formStop.namedItem("name").onchange = () => {
      const path = shortest(
        records("distances"),
        previousPlace?.location && previousPlace.location !== "none"
          ? previousPlace.location
          : prev,
        formStop.location.value !== "none"
          ? formStop.location.value
          : formStop.namedItem("name").value,
        true,
      );
      if (path) {
        formStop.km.value = path.km;
        if (path.minutes) formStop.drive.value = driveTime(path.minutes);
        // A direct leg also gives its road; a multi-leg path may mix several.
        const edge = path.segments.length === 1 && path.segments[0];
        if (edge?.road && edge.road !== roads[0])
          formStop.road.value = edge.road;
        $("form output").textContent =
          path.path.join(" → ") + " · " + path.km + " km";
      } else
        $("form output").textContent =
          "Trajet inconnu · vérifiez les kilomètres saisis.";
    };
    return;
  }
  if (a === "remove") {
    folded.clear();
    if (!confirm("Supprimer cet élément ?")) return;
    if (c == null) next.stops.splice(i, 1);
    else s.items.splice(j, 1);
    change(next);
    modal.close();
    return;
  }
  if (a === "item" || a === "add") {
    if (!db.contracts.length)
      return notify("Créez un contrat avant d’ajouter une prestation.");
    const l = s.items[j];
    let rates = db.contracts.filter(
      (x) => x.id !== l?.id && x.closed !== "Oui",
    );
    if (!l && !rates.length) return notify("Aucun contrat ouvert.");
    if (l) {
      rates.unshift({ ...l.rate, id: l.id });
      let live = db.contracts.find((x) => x.id === l.id);
      if (live && live.rev !== l.rate.rev)
        rates.push({ ...live, id: "live", name: live.name + " (actualisé)" });
    }
    const f = form(
      l ? "Modifier la prestation" : "Ajouter une prestation",
      l ? { ...l, gallery: l.gallery ?? l.rate.gallery } : { count: 1 },
      {
        filterCountry: select("Pays", ["Toutes"]),
        filterPlace: select("Localité", ["Toutes"]),
        filterGroup: select("Chaîne", ["Toutes"]),
        filterRegion: select("Région", [
          "Toutes",
          ...new Set(db.suppliers.map((x) => x.region).filter(Boolean)),
        ]),
        filterKind: select("Famille", [
          "Toutes",
          ...new Set(rates.map((x) => x.kind)),
        ]),
        id: select(
          "Tarif contractuel",
          rates.map((x) => [
            x.id,
            x.name + " · " + x.detail + " · " + x.price + " " + x.currency,
          ]),
        ),
        count: int("Multiplicateur", 1),
        plan: select("Pension", ["Par défaut", ...boards]),
        offset: int("Décalage dans l’étape (jours)"),
        costState: select("Statut du coût", costStates),
        freeReason: "Motif interne",
        ...(q.protection || l?.protect === "Oui"
          ? {
              protect: yes("P · Protection historique"),
              protectionSource: select("Origine de la protection", [
                "À confirmer",
                "Déjà protégé",
                "Montant confirmé",
              ]),
              protectionProof: "Référence du justificatif",
              protectionAmount: num("Protection confirmée · devise du contrat"),
            }
          : {}),
        beneficiary: select("Bénéficiaire", [
          "Voyageurs",
          "Chauffeur",
          "Mixte",
        ]),
        driverCount: int("Nombre de chauffeurs", 1),
        vehicleId: select("Véhicule concerné", [
          ["auto", "Automatique si unique"],
          ...q.stops.flatMap((stop, n) =>
            stop.items
              .filter((y) => isVehicle(y.rate))
              .map((y) => [
                y.lineId,
                "Étape " +
                  (n + 1) +
                  " · " +
                  stop.name +
                  " · " +
                  y.rate.name +
                  " · " +
                  y.lineId.slice(0, 6),
              ]),
          ),
        ]),
        transportOption: select("Option véhicule", [
          "Toutes",
          "1",
          "2",
          "3",
          "4",
          "5",
        ]),
        ...(q.departures?.length
          ? {
              byDeparture: collection("Statut propre à un départ", {
                start: select(
                  "Départ",
                  q.departures.map((x) => x.start),
                ),
                costState: select("Statut", costStates),
                freeReason: "Motif",
              }),
            }
          : {}),
        guideSeat: yes("Compter les guides dans les places"),
        leaderSeat: yes("Compter les accompagnateurs dans les places"),
        overrides: collection("Dérogations véhicule", {
          field: select("Tarif", Object.entries(vehicleFields)),
          value: num("Montant"),
          currency,
          reason: "Motif / origine",
        }),
        beforeMode: select("Avant le circuit", [
          "Aucun",
          "Contrat",
          "Usuel",
          "Forfait",
        ]),
        beforeDays: int("Jours avant", 0, 365),
        beforeFixed: num("Forfait avant"),
        beforeLegs: collection("À vide avant · tronçons", runLegs()),
        returnLegs: collection(
          "À vide après · tronçons prioritaires sur le trajet simple",
          runLegs(),
        ),
        returnMode: select("Après le circuit", [
          "Aucun",
          "Usuel",
          "Contrat",
          "Forfait",
        ]),
        returnOrigin: "Origine",
        returnDestination: "Destination",
        returnDays: int("Jours à vide", 0, 365),
        returnKm: num("Km à vide"),
        returnFixed: num("Forfait de substitution"),
        text: area("Précision client"),
        drivers: int("Chauffeurs logés"),
        addFuel: yes("Ajouter le carburant"),
        vehicleDays: int("Jours facturés", 0, 365),
        dropTime: "Heure de dépose",
        vehicles: int("Véhicules"),
        pickup: "Prise en charge",
        dropoff: "Dépose",
        time: "Heure",
        daily: collection("Kilomètres supplémentaires", {
          day: int("Jour relatif", 1),
          usage: select("Usage", [
            "Standard",
            "Journée",
            "Demi-journée",
            "Overland",
            "À vide",
          ]),
          km: int("Km", 0, 100000),
        }),
        duration: int("Nuits ou jours facturés · 0 = durée de l’étape", 0, 365),
        customMarkup: yes("Remplacer la majoration sur toute la prestation"),
        lineMarkup: num("Majoration du coût (%)", 0, 1000),
        manual: yes("Remplacer le coût de la ligne"),
        manualCost: num("Montant total en devise du contrat"),
        span: select(
          "Jusqu’à",
          q.stops
            .slice(i)
            .map((stage, n) => [
              n + 1,
              (n === 0 ? "Cette étape" : "Étape " + (i + n + 1)) +
                " · " +
                stage.name,
            ]),
        ),
        ...serviceFields({ select, int, num, line: l }),
      },
      (x, preview) => {
        delete x.filterCountry;
        delete x.filterPlace;
        delete x.filterGroup;
        delete x.filterRegion;
        delete x.filterKind;
        x.rate = rates.find((r) => r.id === x.id);
        if (!x.rate) throw Error("Sélectionnez un contrat disponible.");
        if (l && x.id !== l.id) delete x.gallery;
        else if (
          !l?.gallery &&
          JSON.stringify(
            x.gallery?.map(({ picture, caption, rank }) => [
              picture,
              caption || "",
              rank || 0,
            ]) || [],
          ) ===
            JSON.stringify(
              l?.rate.gallery?.map(({ picture, caption, rank }) => [
                picture,
                caption || "",
                rank || 0,
              ]) || [],
            )
        )
          delete x.gallery;
        if (x.id === "live") {
          x.id = l.id;
          x.rate = db.contracts.find((r) => r.id === x.id);
        }
        x.span = Number(x.span) || 1;
        if (!["Kilomètre", "Véhicule / jour"].includes(x.rate.unit)) {
          x.span = 1;
          x.pickup = x.dropoff = x.time = x.dropTime = "";
        }
        for (const [key, fallback] of Object.entries({
          direction: "Aller",
          paxBilled: 0,
          includeDriver: "Non",
          emptyDistance: 0,
          roomChoice: "",
          addFuel: "Non",
          plan: "Par défaut",
        }))
          if (f[key].disabled) x[key] = fallback;
        if (
          x.rate.kind !== "Hébergement" ||
          x.rate.unit !== "Personne / nuit"
        ) {
          x.plan = "";
          x.drivers = 0;
        }
        if (!["Kilomètre", "Véhicule / jour"].includes(x.rate.unit)) {
          x.addFuel = "Non";
          x.daily = [];
          x.vehicleDays = x.vehicles = 0;
        }
        if (!["Personne / nuit", "Jour", "Chambre"].includes(x.rate.unit))
          x.duration = 0;
        if (x.plan === "Par défaut") x.plan = x.rate.board || "";
        if (
          x.plan &&
          x.plan !== x.rate.board &&
          !x.rate.plans?.some((y) => y.plan === x.plan) &&
          !x.rate.periods?.some((y) => y.plan === x.plan)
        )
          throw Error("Aucun prix pour cette pension.");
        const draft = attachService(
          q,
          i,
          j,
          x,
          db.contracts,
          db.suppliers,
          records("distances"),
        );
        draft.rates = { ...ratesAt(db.catalog, q.fxDate), ...q.rates };
        if (preview) return draft;
        change(draft);
      },
      '<p id="note"></p>' +
        (l ? btn("remove:" + i + ":" + j, "Retirer", "trash-2", "danger") : ""),
      l ? "Appliquer" : "Ajouter la prestation",
    );
    if (
      l?.vehicleId &&
      l.vehicleId !== "auto" &&
      ![...f.vehicleId.options].some((o) => o.value === l.vehicleId)
    )
      f.vehicleId.add(
        new Option(
          "Véhicule supprimé · à réaffecter",
          l.vehicleId,
          false,
          true,
        ),
      );
    const loadRate = serviceDrafts(
      f,
      q.stops.slice(i),
      result().people,
      q.priceMode === "Vente",
    );
    const selector = f.namedItem("id");
    const prompt = new Option("Choisir un contrat…", "");
    prompt.disabled = true;
    selector.add(prompt, 0);
    if (!l && rates.length > 1) selector.value = "";
    selector.onchange = () => {
      const r = rates.find((x) => x.id === selector.value);
      const owner = selector.form;
      owner.querySelector("footer .primary").disabled = !r;
      owner.classList.toggle("awaiting-contract", !r);
      owner.querySelector("output").textContent = "";
      for (const node of owner.querySelector(".fields").children) {
        if (
          node.contains(selector) ||
          node.contains(f.filterKind) ||
          node.id === "note"
        )
          continue;
        node.classList.toggle("no-match", !r);
      }
      if (!r) {
        $("#note").textContent = Array.from(selector.options).some(
          (o) => !o.disabled,
        )
          ? ""
          : "Aucun contrat pour ces critères.";
        return;
      }
      f.filterKind.closest("details").open = false;
      loadRate(r, setupService);
      for (const key of ["beforeLegs", "returnLegs", "overrides"])
        $("#rows" + key).closest("details").hidden = !isVehicle(r);
      f.returnMode.closest("details").hidden =
        !isVehicle(r) &&
        f.returnMode.value === "Aucun" &&
        f.beforeMode.value === "Aucun";
      f.beneficiary.closest("details").hidden =
        r.unit !== "Personne" && f.beneficiary.value === "Voyageurs";

      $("#note").textContent = [
        r.detail,
        "Base " +
          Number(r.price).toLocaleString("fr-FR", {
            maximumFractionDigits: 6,
          }) +
          " " +
          r.currency,
        r.unit,
        serviceNote(r),
        db.suppliers.find((x) => x.id === r.supplier)?.place,
        day(r.from, true) + " → " + day(r.to, true),
        r.note ? "Note interne · " + r.note : "",
        r.guarantees?.length
          ? "Départs garantis · " +
            r.guarantees.map((g) => day(g.when, true)).join(", ")
          : "",
        ...linkedIds(r).map(
          (id) =>
            "Service lié · " +
            (db.contracts.find((x) => x.id === id)?.name || "absent"),
        ),
        ...(r.periods?.map(
          (p) =>
            day(p.from, true) +
            " → " +
            day(p.to, true) +
            " · " +
            p.plan +
            " · " +
            (p.closed === "Oui" ? "fermé" : p.price + " " + r.currency),
        ) || []),
        ["Kilomètre", "Véhicule / jour"].includes(r.unit)
          ? "Trajet et km de l’étape le premier jour. Ajoutez les autres km par jour."
          : "",
      ]
        .filter(Boolean)
        .join(" · ");
    };
    const geo = {
      country: f.filterCountry,
      region: f.filterRegion,
      placeKey: f.filterPlace,
      group: f.filterGroup,
    };
    const places = db.suppliers.map(locationOf);
    cascade(places, geo, "Toutes");
    for (const input of [f.filterKind, ...Object.values(geo)])
      input.onchange = () => {
        cascade(places, geo, "Toutes");
        for (const [index, rate] of rates.entries()) {
          const opt = selector.options[index + 1],
            supplier = places.find((x) => x.id === rate.supplier);
          opt.hidden = opt.disabled =
            Object.keys(geography).some(
              (k) =>
                geo[k].value !== "Toutes" && supplier?.[k] !== geo[k].value,
            ) ||
            (f.filterKind.value !== "Toutes" &&
              rate.kind !== f.filterKind.value);
        }
        if (!selector.value || selector.selectedOptions[0].disabled)
          selector.value = "";
        selector.onchange();
        f.filterKind.closest("details").open = true;
      };
    selector.onchange();
  }
}
function offerFor(x) {
  return x.guide === "Avec guide" ? x.result.guided : x.result.base;
}
function syncDirty() {
  dirty = !code || JSON.stringify(q) !== baseline;
  $("#state").classList.toggle("changed", dirty);
  $("#state").textContent = dirty ? "Non enregistré" : "Enregistré";
}
function markup(el) {
  if (history() || !el.value || !el.validity.valid) return;
  const next = { ...q, markup: el.valueAsNumber };
  try {
    assignIds(next);
    calculate(next);
  } catch (e) {
    return notify(e.message);
  }
  q = next;
  syncDirty();
  const tmp = document.createElement("div");
  tmp.innerHTML = summary(result());
  const card = $(".summary");
  if (tab === 1) $("section").innerHTML = costs(result());
  card.querySelector(".hero").replaceWith(tmp.querySelector(".hero"));
  const old = card.querySelector(".percent").closest(".bar");
  const updated = tmp.querySelector(".percent").closest(".bar");
  old.querySelector("b").textContent = updated.querySelector("b").textContent;
  while (old.nextElementSibling) old.nextElementSibling.remove();
  while (updated.nextElementSibling)
    old.parentElement.append(updated.nextElementSibling);
  $(".mobileprice").replaceWith(tmp.querySelector(".mobileprice"));
  tickPrice();
  icons();
}
function inline(el) {
  if (!el.validity.valid || !el.value || history()) return;
  const before = q.stops[el.dataset.i][el.dataset.k];
  q.stops[el.dataset.i][el.dataset.k] = Number(el.value);
  try {
    calculate(q);
  } catch (e) {
    q.stops[el.dataset.i][el.dataset.k] = before;
    el.value = before;
    return notify(e.message);
  }
  syncDirty();
  refresh();
}
function searchCatalog() {
  return applySearch({
    catalog: db.catalog || [],
    category,
    names: catalogNames,
  });
}
// Référentiels keys: / focuses the search, Échap clears it, Entrée opens the
// first list holding a match when the open one has none, ↓ enters the list.
document.addEventListener("keydown", (e) => {
  if (section !== "catalog" || e.defaultPrevented) return;
  const field = $("#refSearch");
  if (!field) return;
  const typing = e.target.closest?.(
    "input, textarea, select, [contenteditable]",
  );
  if (e.key === "/" && !typing && !$("dialog[open]")) {
    e.preventDefault();
    return field.select();
  }
  if (
    e.target.classList?.contains("ref-row") &&
    /^Arrow(Up|Down)$/.test(e.key)
  ) {
    const rows = [
      ...document.querySelectorAll(
        ".ref-line:not([hidden], .catalog-filtered) .ref-row",
      ),
    ];
    const at = rows.indexOf(e.target) + (e.key === "ArrowDown" ? 1 : -1);
    e.preventDefault();
    return (at < 0 ? field : rows[at] || e.target).focus();
  }
  if (e.target !== field) return;
  if (e.key === "Escape" && field.value) {
    e.preventDefault();
    field.value = refSearch.query = "";
    return searchCatalog();
  }
  if (e.key === "Enter") {
    e.preventDefault();
    if (document.querySelector(".ref-line:not([hidden])")) return;
    const [next] = searchCatalog() || [];
    if (next)
      handle("category:" + next[0]).then(() => $("#refSearch")?.focus());
  }
  if (e.key === "ArrowDown") {
    e.preventDefault();
    document
      .querySelector(".ref-line:not([hidden], .catalog-filtered) .ref-row")
      ?.focus();
  }
});
document.oninput = (e) => {
  if (e.target.id === "refSearch") {
    refSearch.query = e.target.value;
    return searchCatalog();
  }
  if (e.target.id === "markup") markup(e.target);
  if (e.target.dataset.k) inline(e.target);
  if (e.target.id === "filter")
    document
      .querySelectorAll("article .line")
      .forEach(
        (x) =>
          (x.hidden = !(x.textContent + " " + (x.dataset.keywords || ""))
            .toLowerCase()
            .includes(e.target.value.toLowerCase())),
      );
};
document.onchange = (e) => {
  let el = e.target;
  if (el.closest?.(".catalog-filters")) return searchCatalog();
  if (el.id === "sheetScenario") {
    sheetIndex = +el.value;
    return render();
  }
  if (el.id === "markup") el.value = q.markup;
  if (el.dataset.k) el.value = q.stops[el.dataset.i][el.dataset.k];
};
// The tour drives views directly so it never runs data actions.
const tourApp = {
  hasQuote: () => !!q,
  where: () => ({ section, tab }),
  go(next, pane) {
    report = returnTo = null;
    section = next;
    if (pane != null) tab = pane;
    render();
    scrollTo(0, 0);
  },
};
// Tab changes come from UI SDK; the editor re-renders the chosen view and,
// when focus was on the tabs, puts it back on the selected one.
document.addEventListener(
  "valuechange",
  (e) => {
    if (e.target.id !== "view") return;
    const focused = e.target.contains(document.activeElement);
    tab = Number(e.detail.value);
    render();
    if (focused) $("#view button.active")?.focus();
  },
  { capture: true },
);
document.onclick = async (e) => {
  if (e.target.closest(".tour-start")) return startTour(tourApp);
  const button = e.target.closest("[data-a]");
  if (!button) return;
  button.disabled = true;
  try {
    await handle(button.dataset.a);
  } catch (err) {
    notify(err.message);
  } finally {
    button.disabled = false;
  }
};
window.onbeforeunload = (e) => {
  if (dirty || edited(modal)) {
    e.preventDefault();
    e.returnValue = true;
  }
};
try {
  db = await api({}, await window.safariBoot);
  openVersion(db.versions[0]);
  offerTour(tourApp);
} catch (e) {
  $("#root").textContent = "Ouverture impossible · " + e.message;
}
