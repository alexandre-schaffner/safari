import {
  selectedStops,
  optionText,
  compareOptions,
  orderedPhotos,
} from "./trip-options.js";
import { displayRate } from "./currencies.js";
import { validPhoto } from "./catalog-extra.js";
import { serviceOrder, serviceTime } from "./contract-extra.js";
import { roomSummary } from "./quote-extra.js";
import { date } from "./calc.js";
import { detailedQuote } from "./quote-document.js";

// Both document formats consume only public paragraphs. Never serialize the raw quote.
const names = {
  party: "Client et dates",
  route: "Itinéraire et prestations",
  hotels: "Descriptifs des hébergements",
  services: "Autres descriptifs",
  included: "Inclus",
  excluded: "Non inclus",
  terms: "Conditions des prestataires",
  price: "Prix par personne",
  total: "Prix du groupe",
  patterns: "Variantes de voyageurs",
  departures: "Autres départs et prix",
  clauses: "Conditions et inclusions par prestation",
  photos: "Photos et légendes",
  stops: "Étapes en bref",
  deposit: "Acompte client",
};

export function layout(q) {
  const defaults = {
    route: q.noRoute !== "Oui",
    hotels: q.showDescriptions === "Oui",
    services: q.showDescriptions === "Oui",
    terms: q.showTerms === "Oui",
    price: q.noPrice !== "Oui",
    total: q.noPrice !== "Oui" && q.showTotal === "Oui",
    patterns: q.noPrice !== "Oui",
    departures: q.noPrice !== "Oui" && !q.outputLayout,
    clauses: false,
    photos: false,
    stops: false,
    deposit: false,
  };
  const left = new Set(Object.keys(names)),
    result = [];
  for (const entry of q.outputLayout || []) {
    if (left.delete(entry.key))
      result.push({
        key: entry.key,
        visible: entry.visible === true,
        page: entry.page === true,
      });
  }
  for (const key of left)
    result.push({ key, visible: defaults[key] ?? true, page: false });
  return result;
}

const preferences = {
  outputModel: ["Mise en page", "Texte", "Devis détaillé"],
  outputTax: [
    "Afficher la taxe",
    "Masquée",
    "Total et taxe",
    "Hors taxe, taxe et total",
  ],
  outputSequence: ["Référence et version", "Masquer", "Afficher"],
  outputDays: ["Repères de voyage", "Jour du voyage", "Jour et date"],
  outputTimes: ["Horaires des prestations", "Masquer", "Afficher"],
  outputRoom: ["Chambre et pension", "Afficher", "Masquer"],
  outputPhotos: ["Nombre maximal de photos", "1", "2", "4", "8", "12"],
};
export function savedLayouts(versions) {
  const models = new Map();
  for (const { data } of [...versions].sort(
    (a, b) => Date.parse(b.created) - Date.parse(a.created),
  )) {
    const name = data.outputTemplate?.trim();
    if (!name || models.has(name)) continue;
    models.set(name, {
      outputLayout: layout(data),
      outputCurrency: data.outputCurrency || "EUR",
      language: data.language || "Français",
      ...Object.fromEntries(
        Object.keys(preferences).map((k) => [k, data[k] || preferences[k][1]]),
      ),
    });
  }
  return models;
}
export function applyClientLayout(q, versions) {
  const chosen = savedLayouts(versions).get(
    q.customer?.presentationTemplate?.trim(),
  );
  if (chosen) Object.assign(q, chosen);
  const preferred = q.customer?.preferredCurrency;
  if (/^[A-Z]{3}$/.test(preferred)) q.outputCurrency = preferred;
}
function publicDocument(q, r, v) {
  q = { ...q, stops: selectedStops(q) };
  const en = q.language === "Anglais";
  const local = (fr, engl) => (en ? engl : fr);
  const currency = /^[A-Z]{3}$/.test(q.outputCurrency)
    ? q.outputCurrency
    : "EUR";
  const digits = q.rates?.[currency]?.digits ?? (currency === "MGA" ? 0 : 2);
  const people = (n) =>
    n + local(" voyageur", " traveller") + (n > 1 ? "s" : "");
  const rate = displayRate(q);
  const fmt = new Intl.NumberFormat(local("fr-FR", "en-GB"), {
    style: "currency",
    currency,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
  const day = new Intl.DateTimeFormat(local("fr-FR", "en-GB"), {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
  const showDate = (d) => day.format(new Date(d));
  const span = q.until
    ? local("Départ entre le ", "Departure between ") +
      showDate(q.start) +
      local(" et le ", " and ") +
      showDate(q.until)
    : showDate(q.start) + " – " + showDate(date(q.start, r.days));
  const blocks = Object.fromEntries(Object.keys(names).map((k) => [k, []]));
  const add = (key, text, type = "p") => {
    if (text) blocks[key].push({ type, text: String(text) });
  };
  const join = (items) => items.filter(Boolean).join(" · ");
  const partyName = (row) => {
    const n = row.people - row.adults;
    return n > 0
      ? join([
          people(row.people),
          row.adults + local(" adulte", " adult") + (row.adults > 1 ? "s" : ""),
          n +
            local(
              " enfant" + (n > 1 ? "s" : ""),
              n > 1 ? " children" : " child",
            ),
        ])
      : people(row.people);
  };
  add(
    "party",
    join([q.displayClient || q.customer?.name, span, people(r.people)]),
  );
  add("party", [q.arrival, q.departure].filter(Boolean).join(" → "));
  if (q.validUntil)
    add(
      "party",
      local("Offre valable jusqu’au ", "Offer valid until ") +
        showDate(q.validUntil),
    );
  if (q.outputRoom !== "Masquer") add("party", roomSummary(q));
  if (q.customer?.deposit > 0)
    add(
      "deposit",
      join([
        local("Acompte", "Deposit"),
        Number(q.customer.deposit) + " %",
        q.customer.trigger,
      ]),
    );
  const images = new Set();
  const showPhotos = layout(q).find((x) => x.key === "photos").visible;
  function photo(record) {
    for (const file of orderedPhotos(record)) addPhoto(file);
  }
  function addPhoto(record) {
    const src = record.photo;
    if (
      !showPhotos ||
      !src ||
      images.has(src) ||
      images.size >= (Number(q.outputPhotos) || 1) ||
      !validPhoto(src)
    )
      return;
    images.add(src);
    blocks.photos.push({
      type: "photo",
      src,
      text: String(record.photoCaption || ""),
    });
  }
  const descriptions = new Set(),
    terms = new Set();
  let elapsed = 0;
  for (const s of q.stops) {
    const heading = join([
      local("Jour ", "Day ") + (elapsed + 1),
      q.outputDays === "Jour et date" &&
        !q.until &&
        showDate(date(q.start, elapsed)),
      s.name,
    ]);
    add("route", heading, "h3");
    add("stops", heading);
    photo(s);
    add("route", s.description);
    for (const l of serviceOrder(s.items)) {
      const a = l.rate;
      if (
        l.costState === "Exclu" ||
        l.beneficiary === "Chauffeur" ||
        a.hide === "Oui" ||
        (a.kind === "Guide" && q.guide === "Sans guide")
      )
        continue;
      const publicName =
        l.direction === "Retour" && a.returnName ? a.returnName : a.name;
      photo(a);
      if (a.publicRule || a.included || a.excluded) {
        add("clauses", publicName, "h3");
        add("clauses", a.publicRule);
        if (a.included)
          add("clauses", local("Inclus · ", "Included · ") + a.included);
        if (a.excluded)
          add("clauses", local("Non inclus · ", "Excluded · ") + a.excluded);
      }
      const hotel = a.kind === "Hébergement";
      const board = l.plan || a.board;
      const optional = a.kind === "Guide" && q.guide === "Les deux";
      add(
        "route",
        join([
          l.offset && local("Jour ", "Day ") + (elapsed + 1 + Number(l.offset)),
          q.outputTimes === "Afficher" && serviceTime(l),
          publicName,
          a.detail,
          a.kind === "Repas" && a.mealType !== "Non précisé" && a.mealType,
          ["Vol", "Transfert", "Charter"].includes(a.kind) &&
            a.journey !== "Non précisé" &&
            a.journey,
          hotel && q.outputRoom !== "Masquer" && (l.roomChoice || a.room),
          hotel &&
            q.outputRoom !== "Masquer" &&
            board !== "Non précisée" &&
            board,
          l.text,
          hotel &&
            (l.duration || s.nights) +
              local(" nuit", " night") +
              ((l.duration || s.nights) > 1 ? "s" : ""),
          optional && local("En option", "Optional"),
        ]),
      );
      const key = hotel ? "hotels" : "services";
      const id = JSON.stringify([key, a.name, a.description]);
      if (a.description && !descriptions.has(id)) {
        descriptions.add(id);
        add(key, a.name, "h3");
        add(key, a.description);
      }
      if (a.terms) terms.add(a.terms);
    }
    elapsed += s.nights;
  }
  if (terms.size)
    add("terms", local("Conditions", "Terms and conditions"), "h3");
  for (const t of terms) add("terms", t);
  for (const key of ["included", "excluded"])
    if (q[key]) {
      add(
        key,
        local(names[key], key === "included" ? "Included" : "Excluded"),
        "h3",
      );
      add(key, q[key]);
    }
  const options = [];
  if (q.guide !== "Avec guide")
    options.push(["base", local("Sans guide", "Without guide")]);
  if (q.guide !== "Sans guide")
    options.push(["guided", local("Avec guide", "With guide")]);
  function prices(row, field, leaderLabel = "") {
    if (row.withoutLeader) {
      prices(
        { ...row, withoutLeader: null },
        field,
        local("avec accompagnateur", "with tour leader"),
      );
      prices(
        { ...row.withoutLeader, people: row.people },
        field,
        local("sans accompagnateur", "without tour leader"),
      );
      return;
    }
    for (const [k, name] of options) {
      const offer = row[k];
      const unit = field === "total" ? 1 : row.people;
      const tax = offer.tax || 0;
      const components =
        rate > 0 && q.outputTax && q.outputTax !== "Masquée"
          ? join([
              q.outputTax === "Hors taxe, taxe et total" &&
                local("Hors taxe ", "Before tax ") +
                  fmt.format(((offer.sale - tax) * rate) / unit),
              local("Taxe ", "Tax ") + fmt.format((tax * rate) / unit),
            ])
          : "";
      add(
        field,
        join([name, leaderLabel]) +
          " · " +
          (rate > 0
            ? fmt.format(row[k][field === "total" ? "sale" : "pp"] * rate)
            : local(
                "Cours de présentation manquant",
                "Missing presentation rate",
              )) +
          (components ? " · " + components : ""),
      );
    }
  }
  add("price", local("Prix par personne", "Per person"), "h3");
  prices(r, "price");
  add("total", local("Prix du groupe", "Group total"), "h3");
  prices(r, "total");
  for (const variant of r.patterns || []) {
    add(
      "patterns",
      join([
        partyName(variant),
        q.outputRoom !== "Masquer" && roomSummary(variant),
        local("par personne", "per person"),
      ]),
      "h3",
    );
    prices(variant, "patterns");
  }
  for (const departure of r.departures || []) {
    add(
      "departures",
      join([
        showDate(departure.start) + " – " + showDate(departure.end),
        partyName(departure),
        q.outputRoom !== "Masquer" && roomSummary(departure),
        local("par personne", "per person"),
      ]),
      "h3",
    );
    prices(departure, "departures");
  }
  if (showPhotos && q.options?.length)
    for (const option of compareOptions(q, r)) {
      if (option.photos !== "Oui") continue;
      for (const file of option.snapshot?.photos || []) addPhoto(file);
    }
  const paragraphs = [{ type: "h2", text: q.title }];
  if (q.outputSequence === "Afficher" && q.reference)
    paragraphs.push({ type: "p", text: join([q.reference, v && "V" + v]) });
  for (const item of layout(q)) {
    const nodes = blocks[item.key];
    if (!item.visible || !nodes.length) continue;
    nodes[0].page = item.page && paragraphs.length > 1;
    paragraphs.push(...nodes);
  }
  for (const text of optionText(q, r)) paragraphs.push({ type: "p", text });
  return paragraphs;
}

const html = (text) =>
  String(text)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
function figure({ src, text, page }) {
  return `<figure style="margin:18px 0;break-inside:avoid;${page ? "break-before:page" : ""}"><img style="width:100%;max-height:300px;object-fit:contain" src="${src}" alt=""><figcaption>${html(text)}</figcaption></figure>`;
}
export function presentation(q, r, v, context) {
  if (q.outputModel === "Devis détaillé")
    return detailedQuote(
      { ...q, stops: selectedStops(q) },
      r,
      v,
      context,
      (layout(q).some((x) => x.key === "photos" && x.visible)
        ? publicDocument(q, r, v)
            .filter((x) => x.type === "photo")
            .map(figure)
            .join("")
        : "") +
        optionText(q, r)
          .map((x) => "<p>" + html(x) + "</p>")
          .join(""),
    );
  return (
    '<article class="paper">' +
    publicDocument(q, r, v)
      .map(({ type, text, page, src }) =>
        type === "photo"
          ? figure({ src, text, page })
          : `<${type}${page ? ' style="break-before:page"' : ""}>${html(text)}</${type}>`,
      )
      .join("") +
    "</article>"
  );
}

function rtfSafe(s) {
  // RTF unicode escapes use signed UTF-16 code units (including each surrogate).
  return String(s)
    .replace(/\r\n?/g, "\n")
    .replace(/[\\{}]|[^ -~]/g, (c) => {
      if (c === "\n") return "\\line ";
      if (c === "\t") return "\\tab ";
      if ("\\{}".includes(c)) return "\\" + c;
      const n = c.charCodeAt(0);
      if (n < 32) return "";
      return "\\u" + (n > 32767 ? n - 65536 : n) + "?";
    });
}
export function rtf(q, r, v) {
  return rtfParagraphs(publicDocument(q, r, v));
}
function rtfParagraphs(paragraphs) {
  const style = {
    h2: "\\keepn\\b\\fs40\\sa240",
    h3: "\\keepn\\b\\fs27\\sb220\\sa100",
    p: "\\fs22\\sa100",
  };
  return (
    "{\\rtf1\\ansi\\ansicpg1252\\deff0\\uc1{\\fonttbl{\\f0\\fswiss Arial;}}\n" +
    paragraphs
      .map(({ text, type, page, src }) =>
        type === "photo"
          ? "{\\pard" +
            (page ? "\\pagebb" : "") +
            "{\\pict\\jpegblip " +
            Array.from(atob(src.slice(23)), (ch) =>
              ch.charCodeAt(0).toString(16).padStart(2, "0"),
            ).join("") +
            "}\\par}" +
            (text ? "{\\pard " + rtfSafe(text) + "\\par}" : "")
          : "{\\pard\\plain\\f0" +
            (page ? "\\pagebb" : "") +
            style[type] +
            " " +
            rtfSafe(text) +
            "\\par}",
      )
      .join("\n") +
    "\n}"
  );
}

export function costRtf(q, r, v) {
  const money = (n) =>
    new Intl.NumberFormat("fr-FR", {
      style: "currency",
      currency: "EUR",
    }).format(Number(n) || 0);
  const paragraphs = [];
  const add = (text, type = "p") => paragraphs.push({ text, type });
  add("Fiche de coût interne · " + q.title, "h2");
  add(
    [q.reference, v && "V" + v, q.customer?.name, q.start]
      .filter(Boolean)
      .join(" · "),
  );
  add(
    "Cours de coût · 1 € = " +
      q.fx +
      " MGA" +
      (q.usdFx ? " · " + q.usdFx + " USD" : ""),
  );
  for (const l of r.lines) {
    const base = l.kind === "Guide" && q.guide !== "Avec guide" ? 0 : l.total;
    const supplement = (l.guideExtra || 0) + (l.kind === "Guide" ? l.total : 0);
    add(
      [
        l.start,
        l.name,
        l.qty + " × " + l.price + " " + l.currency,
        money(base),
        q.guide === "Les deux" && supplement && "Guide + " + money(supplement),
        l.notes?.join(" · "),
      ]
        .filter(Boolean)
        .join(" · "),
    );
  }
  function totals(row, heading) {
    if (row.withoutLeader) {
      totals(
        { ...row, withoutLeader: null },
        heading + " · avec accompagnateur",
      );
      totals(row.withoutLeader, heading + " · sans accompagnateur");
      return;
    }
    add(heading, "h3");
    for (const key of ["base", "guided"]) {
      if (
        (key === "base" && q.guide === "Avec guide") ||
        (key === "guided" && q.guide === "Sans guide")
      )
        continue;
      const o = row[key];
      add(key === "guided" ? "Avec guide" : "Sans guide", "h3");
      add(
        [
          "Coût net " + money(o.net),
          (q.priceMode === "Vente" ? "Écart vente − net " : "Majoration ") +
            money(o.margin),
          "Commission " + money(o.commission),
          "Remise " + money(o.discount),
          "Frais " + money(o.fees),
          "Taxe " + money(o.tax),
        ].join(" · "),
      );
      add(
        "Prix de vente " +
          money(o.sale) +
          " · " +
          money(o.pp) +
          " par personne",
      );
    }
  }
  totals(r, "Groupe principal · " + r.people + " voyageurs");
  for (const row of [...(r.patterns || []), ...(r.departures || [])])
    totals(
      row,
      [row.start || q.start, row.people + " voyageurs", roomSummary(row)]
        .filter(Boolean)
        .join(" · "),
    );
  for (const warning of r.warnings || []) add("À vérifier · " + warning);
  return rtfParagraphs(paragraphs);
}
export function downloadRtf(q, r, v, internal = false) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([internal === true ? costRtf(q, r, v) : rtf(q, r, v)], {
      type: "application/rtf",
    }),
  );
  link.download =
    (internal === true ? "INTERNE - " : "") +
    (q.title
      .replace(/[^\p{L}\d _-]/gu, "")
      .trim()
      .slice(0, 100) || "Voyage") +
    ".rtf";
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}

export function outputDialog(modal, q, change, versions = []) {
  const items = layout(q);
  modal.setAttribute("aria-labelledby", "output-title");
  modal.innerHTML = `<form class="output-form">
 <style>
 .output-form details{margin-top:16px;border-block:1px solid var(--edge);padding-block:12px}
 .output-form details summary{color:var(--blue);font-weight:600;cursor:pointer}
 .output-form details label{margin-top:12px}
 .output-form .doc-row{display:flex;align-items:center;gap:4px;padding:8px 0;border-bottom:1px solid var(--edge)}
 .output-form .doc-row label{display:flex;align-items:center;gap:7px;cursor:pointer;line-height:1.28}
 .output-form .doc-row label:first-child{flex:1}
 .output-form .doc-row label:nth-child(2){font-size:11px;color:var(--muted);max-width:95px;margin-right:6px}
 dialog .output-form .doc-row input{width:16px;height:16px;flex:none;accent-color:var(--blue)}
 .output-form .doc-row button{padding:7px 9px}
 .output-form .doc-row button:disabled{opacity:.36}
 .output-form .doc-row.drag-over{box-shadow:inset 0 2px var(--blue)}
 </style>
 <div class="bar"><h2 id="output-title">Présentation client</h2><button type="button" data-a="close" aria-label="Fermer">×</button></div>
 <div class="fields" style="display:block"><label>Langue des titres<select name="language"><option>Français</option><option>Anglais</option></select></label>
 <label style="margin-top:12px">Mise en page<select name="outputModel">${preferences.outputModel
   .slice(1)
   .map((x) => "<option>" + x + "</option>")
   .join("")}</select></label>
 <small>Le devis détaillé suit le document historique de l’agence : couverture, tableaux et grille de prix. Les rubriques ci-dessous s’appliquent à la mise en page Texte.</small>
 <label style="margin-top:12px">Devise du document<select name="currency"><option>EUR</option><option value="MGA" ${q.presentation > 0 ? "" : "disabled"}>MGA · ${Number(q.presentation) || "cours manquant"} / EUR</option><option value="USD" ${q.usdPresentation > 0 ? "" : "disabled"}>USD · ${Number(q.usdPresentation) || "cours manquant"} / EUR</option></select></label>
 <details><summary>Modèles et options de présentation</summary>
 <label>Reprendre un modèle<select name="model"><option value="">Choisir un modèle…</option></select></label>
 <label>Nom du modèle à conserver dans cette agence<input name="outputTemplate" maxlength="70" placeholder="Nom facultatif"></label>
 <small>Un même nom reprend les derniers réglages enregistrés. Aucun texte du devis n’est copié.</small>
 ${Object.entries(preferences)
   .filter(([key]) => key !== "outputModel")
   .map(
     ([key, [label, ...choices]]) =>
       `<label style="margin-top:12px">${label}<select name="${key}">${choices.map((x) => "<option>" + x + "</option>").join("")}</select></label>`,
   )
   .join("")}
 </details>
 <p>Choisissez les rubriques à afficher. Déplacez-les avec les flèches ou par glisser-déposer.</p>
 <div class="doc-list"></div><small style="margin-top:12px">Les rubriques vides sont ignorées. « Nouvelle page » s’applique à l’impression et au fichier RTF.</small></div>
 <output role="alert"></output>
 <footer><button type="button" data-a="close">Annuler</button><button class="primary">Appliquer</button></footer></form>`;
  const form = modal.querySelector("form"),
    list = form.querySelector(".doc-list");
  for (const [code, row] of Object.entries(q.rates || {}))
    if (!["MGA", "EUR", "USD"].includes(code)) {
      const opt = new Option(
        code + " · " + (row.presentation || "cours manquant") + " / EUR",
        code,
      );
      opt.disabled = !row.presentation;
      form.elements.currency.add(opt);
    }
  form.elements.currency.value = q.outputCurrency || "EUR";
  form.elements.language.value =
    q.language === "Anglais" ? "Anglais" : "Français";
  const models = savedLayouts(versions);
  for (const name of models.keys())
    form.elements.model.add(new Option(name, name));
  function loadPrefs(source) {
    for (const k of Object.keys(preferences))
      form.elements[k].value = source[k] || preferences[k][1];
  }
  loadPrefs(q);
  form.elements.outputTemplate.value = q.outputTemplate || "";
  form.elements.model.onchange = () => {
    const preset = models.get(form.elements.model.value);
    if (!preset) return;
    form.elements.language.value = preset.language;
    form.elements.currency.value = preset.outputCurrency;
    form.elements.outputTemplate.value = "";
    loadPrefs(preset);
    items.splice(0, items.length, ...layout(preset));
    render();
  };
  let drag;
  function move(i, j) {
    if (i === j || j < 0 || j >= items.length) return;
    items.splice(j, 0, ...items.splice(i, 1));
    render();
    const row = list.children[j];
    row.querySelector("input").focus();
  }
  function render() {
    list.replaceChildren();
    items.forEach((item, i) => {
      const row = document.createElement("div");
      row.className = "doc-row";
      row.draggable = true;
      const label = names[item.key];
      row.innerHTML = `<label><input type="checkbox">${label}</label><label><input type="checkbox" aria-label="Nouvelle page · ${label}">Nouvelle page</label><button aria-label="Monter · ${label}" type="button">↑</button><button aria-label="Descendre · ${label}" type="button">↓</button>`;
      const [show, page] = row.querySelectorAll("input"),
        [up, down] = row.querySelectorAll("button");
      show.checked = item.visible;
      page.checked = item.page;
      page.disabled = !show.checked;
      show.onchange = () => {
        item.visible = show.checked;
        page.disabled = !show.checked;
      };
      page.onchange = () => (item.page = page.checked);
      up.disabled = !i;
      down.disabled = i === items.length - 1;
      up.onclick = () => move(i, i - 1);
      down.onclick = () => move(i, i + 1);
      row.ondragstart = (e) => {
        drag = i;
        e.dataTransfer.setData("text/plain", item.key);
      };
      row.ondragover = (e) => {
        if (drag !== undefined) {
          e.preventDefault();
          row.classList.add("drag-over");
        }
      };
      row.ondragleave = () => row.classList.remove("drag-over");
      row.ondragend = () => {
        drag = undefined;
        row.classList.remove("drag-over");
      };
      row.ondrop = (e) => {
        e.preventDefault();
        row.classList.remove("drag-over");
        if (drag !== undefined) move(drag, i);
        drag = undefined;
      };
      list.append(row);
    });
  }
  render();
  form.onsubmit = (e) => {
    e.preventDefault();
    try {
      if (form.elements.currency.selectedOptions[0]?.disabled)
        throw Error(
          "Choisissez une devise dont le cours de présentation est renseigné.",
        );
      change({
        ...q,
        outputCurrency: form.elements.currency.value,
        language: form.elements.language.value,
        outputLayout: items,
        outputTemplate: form.elements.outputTemplate.value.trim(),
        ...Object.fromEntries(
          Object.keys(preferences).map((k) => [k, form.elements[k].value]),
        ),
      });
      modal.close();
    } catch (error) {
      form.querySelector("output").textContent = error.message;
    }
  };
  form.addEventListener("keydown", (event) => {
    if (
      event.key === "Enter" &&
      (event.ctrlKey || event.metaKey) &&
      !event.isComposing &&
      !event.repeat
    ) {
      event.preventDefault();
      if (form.querySelector("footer .primary")) form.requestSubmit();
    }
  });
  modal.showModal();
}
