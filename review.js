import { advanced, cascade, geography, locationOf } from "./criteria.js";
import { audit, costs, materialisation, seriesRows } from "./reports.js";
import { starts, departure } from "./departures.js";
export const titles = {
  seriesList: "Séries par client",
  services: "Contrôle des prestations",
  transport: "Contrôle des transports",
  fees: "Frais de dossier",
  statistics: "Matérialisation",
  costs: "Comparer les coûts",
};
const states = new Map();
const headings = {
  v: "Version",
  reference: "Référence",
  code: "ID",
  created: "Création",
  title: "Voyage",
  start: "Du",
  end: "Au",
  customer: "Client",
  kind: "Type",
  provider: "Fournisseur",
  service: "Contrat",
  step: "Étapes",
  when: "Service du",
  last: "Au",
  people: "Voyageurs",
  alert: "Contrôle",
  trace: "Calcul",
  driverAmount: "Part chauffeur €",
  amount: "Montant €",
  vehicles: "Véhicules",
  capacity: "Places / véhicule",
  km: "Véhicules-km",
  minimum: "Minimum / j",
  driver: "Chauffeur · tarif / j",
  fuel: "Carburant · L/100 · prix/L",
  seller: "Vendeur",
  travelType: "Type",
  fee: "Barème",
  totalFees: "Total du départ €",
  unit: "Tarif",
  basis: "Base",
  qty: "Quantité",
  currency: "Devise",
  supplier: "Fournisseur",
  plan: "Pension",
  cost: "Double / pers.",
  eur: "€/pers.",
  single: "Single total",
  triple: "Triple / pers.",
  name: "Client",
  initial: "Initiales",
  amendments: "Amendements",
  ops: "Passages OPS",
  ratio: "Taux",
  unquoted: "Sans devis",
  cancelled: "Annulés",
  series: "Série",
};
const columns = {
  seriesList: "customer series reference v start end people ops",
  services:
    "reference created title start end customer kind provider service step when last amount alert",
  transport:
    "reference created title start end customer provider service step when last people vehicles capacity km minimum driver fuel currency driverAmount trace alert",
  fees: "code reference created title start end customer seller travelType series fee unit currency basis qty amount totalFees alert",
  statistics: "name initial amendments ops ratio unquoted cancelled",
  costs:
    "supplier service plan start end cost currency eur single triple alert",
};
function el(tag, content, parent) {
  const node = document.createElement(tag);
  node.textContent = content ?? "";
  parent?.append(node);
  return node;
}
function button(parent, text, action) {
  const b = el("button", text, parent);
  b.type = "button";
  b.onclick = action;
  return b;
}
function field(parent, name, options) {
  const label = el("label", name, parent);
  if (typeof options === "string") {
    const input = el("input", "", label);
    input.type = options;
    if (options === "number") {
      input.min = 0;
      input.step = "0.01";
    }
    return input;
  }
  const select = el("select", "", label);
  for (const x of options)
    select.add(Array.isArray(x) ? new Option(x[1], x[0]) : new Option(x, x));
  return select;
}
const named = (rows) => rows.map((x) => [x.id, x.name]);
const unique = (values) => [...new Set(values.filter(Boolean))].sort();
export function renderReport(host, type, db, versions, open) {
  const state = states.get(type) || { tags: [], filters: {} };
  states.set(type, state);
  const costsView = type === "costs",
    stats = type === "statistics";
  const page = el("div", "", host);
  page.className = "page bar";
  const title = el("h1", titles[type], page);
  const count = el("small", "", title);
  button(page, "Retour", () => open(null));
  button(page, "Imprimer", () => window.print());
  const form = el("div", "", host);
  form.className = "review-fields";
  const inputs = {};
  function add(key, label, options) {
    const input = field(
      form,
      label,
      Array.isArray(options) ? [["", "Tous"], ...options] : options,
    );
    inputs[key] = input;
    if (input.type === "checkbox") input.checked = !!state.filters[key];
    else input.value = state.filters[key] || "";
  }
  function range(key, label) {
    add(key + "From", label + " du", "date");
    add(key + "To", label + " au", "date");
  }
  const seriesView = type === "seriesList";
  if (!seriesView) range("valid", "Validité");
  if (seriesView) {
    add("client", "Client", named(db.clients));
    add(
      "series",
      "Série",
      unique([
        ...versions.map((l) => l.series),
        ...db.clients.flatMap((c) => (c.seriesNames || []).map((x) => x.label)),
      ]),
    );
  } else if (costsView) {
    range("stay", "Séjour");
    for (const [key, label] of Object.entries(geography))
      add(key, label, state.filters[key] ? [state.filters[key]] : []);
    add("supplier", "Fournisseur", named(db.suppliers));
    add("plan", "Pension", [
      "FB",
      "HB",
      "BB",
      ["BO", "Chambre seule"],
      "Day room",
      "Tout compris",
      "LDBB",
      "LBB",
      "DBB",
      "DBBL",
      "BBL",
      "Non précisée",
    ]);
    add("min", "Minimum €/pers.", "number");
    add("max", "Maximum €/pers.", "number");
    add("zero", "Inclure les coûts nuls", "checkbox");
  } else {
    range("created", "Création");
    add(
      "hof",
      "HOF",
      unique(
        [...db.versions.map((x) => x.data), ...versions, ...db.external].map(
          (x) => x.hof,
        ),
      ),
    );
    if (!stats) add("client", "Client", named(db.clients));
    if (type === "fees" || stats) {
      add("mode", "Départs", ["Séries uniquement", "Hors séries"]);
      add(
        "series",
        "Série",
        unique([...db.links, ...db.external].map((x) => x.series)),
      );
      if (stats) add("empty", "Clients sans dossier", "checkbox");
      else {
        add("site", "Bureau", unique(db.versions.map((x) => x.data.site)));
        add(
          "preset",
          "Barème",
          named(db.catalog.filter((x) => x.category === "fees")),
        );
        add(
          "travelType",
          "Type",
          unique(db.versions.map((x) => x.data.travelType)),
        );
        add("title", "Nom", "search");
        add("reference", "Référence", "search");
      }
    } else {
      add("group", "Groupe / chaîne", unique(db.suppliers.map((x) => x.group)));
      add("supplier", "Fournisseur", named(db.suppliers));
      const contracts = db.contracts.filter(
        (c) => type !== "transport" || c.kind === "Transport",
      );
      add("contract", "Contrat", named(contracts));
      if (type === "services")
        add("kind", "Type", unique(contracts.map((x) => x.kind)));
    }
  }
  const more = costsView
    ? advanced(form, db, ["suppliers", "contracts"], state.tags, (tags) => {
        state.tags = tags;
        draw();
      })
    : null;
  button(form, "Réinitialiser", () => {
    states.delete(type);
    host.replaceChildren();
    renderReport(host, type, db, versions, open);
  });
  const info = el("p", "", host);
  const wrap = el("div", "", host);
  wrap.className = "review-table";
  function draw() {
    if (costsView) cascade(db.suppliers.map(locationOf), inputs);
    const f = (state.filters = Object.fromEntries(
      Object.entries(inputs).map(([k, x]) => [
        k,
        x.type === "checkbox" ? x.checked : x.value,
      ]),
    ));
    wrap.replaceChildren();
    count.textContent = "";
    if (
      ["valid", "stay", "created"].some(
        (k) => f[k + "From"] && f[k + "To"] && f[k + "From"] > f[k + "To"],
      ) ||
      (f.min && f.max && +f.min > +f.max)
    ) {
      info.textContent = "Intervalle inversé.";
      return;
    }
    info.textContent = seriesView
      ? "Les départs sont rattachés depuis Départs · OPS sur la cotation."
      : stats
        ? "Passages OPS / cotations initiales, annulations comprises."
        : costsView
          ? "Par nuit en devise du contrat, sauf la colonne €/pers. Les cours absents restent signalés."
          : "Versions actuelles · un résultat par ligne et par départ.";
    const rows = seriesView
      ? seriesRows(db.clients, versions, f)
      : stats
        ? materialisation(db, versions, f, db.external)
        : costsView
          ? costs(db, f, more.matches)
          : audit(db, type, f);
    count.textContent = " " + (stats ? rows.length - 1 : rows.length);
    const table = el("table", "", wrap);
    const criteria = Object.entries(inputs)
      .filter(([k]) => f[k])
      .map(
        ([k, input]) =>
          input.parentNode.firstChild.textContent +
          (input.type === "checkbox"
            ? ""
            : " · " + (input.selectedOptions?.[0]?.text || f[k])),
      );
    if (more)
      criteria.push(
        ...state.tags.map((id) => db.catalog.find((t) => t.id === id)?.name),
      );
    if (criteria.length) el("caption", criteria.join(" / "), table);
    const header = table.createTHead().insertRow();
    const keys = columns[type].split(" ");
    if (!stats) el("th", "Accès", header).className = "review-action";
    for (const k of keys) {
      const th = el("th", "", header);
      if (!costsView) th.textContent = headings[k];
      else
        button(
          th,
          headings[k] + (state.sort === k ? (state.desc ? " ↓" : " ↑") : ""),
          () => {
            state.desc = state.sort === k && !state.desc;
            state.sort = k;
            draw();
          },
        );
    }
    if (state.sort)
      rows.sort(
        (a, b) =>
          (typeof a[state.sort] === "number" &&
          typeof b[state.sort] === "number"
            ? a[state.sort] - b[state.sort]
            : String(a[state.sort] ?? "").localeCompare(
                String(b[state.sort] ?? ""),
                "fr",
              )) * (state.desc ? -1 : 1),
      );
    const body = table.createTBody();
    for (const row of rows) {
      const tr = body.insertRow();
      if (seriesView && !row.code) tr.insertCell().textContent = "—";
      else if (!stats)
        button(
          tr.insertCell(),
          costsView ? "Contrat" : row.i == null ? "Devis" : "Service",
          () => open(row),
        );
      for (const k of keys) tr.insertCell().textContent = row[k] ?? "—";
    }
    if (!rows.length) el("p", "Aucun résultat.", wrap);
  }
  form.oninput = draw;
  draw();
}

export function linkDialog(modal, db, versions, save, show, source) {
  modal.replaceChildren();
  modal.removeAttribute("aria-labelledby");
  modal.setAttribute("aria-label", "Départs");
  const host = el("div", "", modal);
  host.className = "operations";
  const code = versions[0].code;
  el("h2", "Départs · " + (versions[0].data.reference || code), host);
  const version = field(
    host,
    "Version",
    versions.map((r) => [
      r.v,
      "V" + r.v + " · " + (r.data.status || "Brouillon"),
    ]),
  );
  const body = el("section", "", host);
  function draw() {
    body.replaceChildren();
    const { v, data: q } = versions.find((x) => x.v === +version.value);
    const client = db.clients.find((c) => c.id === q.client);
    el("h3", client.name + " · " + q.title, body);
    if (q.status !== "Confirmed")
      el(
        "p",
        "Seule une version enregistrée à l’état Confirmed peut être transférée.",
        body,
      );
    for (const start of starts(q)) {
      const link = db.links.find(
        (x) => x.code === code && x.v === v && x.start === start,
      );
      const group = el("fieldset", "", body);
      let trip;
      try {
        trip = departure(q, start);
      } catch (e) {
        el("p", start + " · " + e.message, group);
        if (link?.dossier) button(group, "Voir OPS", () => show(link.dossier));
        continue;
      }
      el(
        "legend",
        start + " → " + trip.end + " · " + trip.result.people + " voyageurs",
        group,
      );
      el(
        "p",
        trip.result.lines
          .map((x) => x.name + " · " + x.total + " €")
          .join(" / "),
        group,
      );
      const series = field(group, "Série opérationnelle", [
        ["", "Choisir une série"],
        ...unique([
          link?.series,
          ...(client.seriesNames || []).map((x) => x.label),
        ]),
      ]);
      series.value = link?.series || "";
      const output = el("output", "", group);
      async function submit(op) {
        if (host.inert) return;
        host.inert = true;
        try {
          await save({ op, code, v, data: { start, series: series.value } });
        } catch (e) {
          output.textContent = e.message;
        } finally {
          host.inert = false;
        }
      }
      if (series.options.length > 1)
        button(group, "Rattacher", () => submit("series"));
      else el("small", "Créez une série sur la fiche client.", group);
      if (link?.dossier)
        button(group, link.cancelled ? "OPS annulé" : "Voir OPS", () =>
          show(link.dossier),
        );
      else
        button(group, "Transférer en OPS", () => {
          if (
            confirm(
              "Transférer ce départ du " +
                start +
                " · V" +
                v +
                " sans réservation ni envoi ?",
            )
          )
            submit("ops");
        }).disabled = q.status !== "Confirmed";
    }
  }
  version.onchange = draw;
  draw();
  button(host, "Ouvrir cette version", () => source(code, +version.value));
  button(host, "Fermer", () => modal.close());
  modal.showModal();
}
export function dossierView(
  modal,
  id,
  { code, v, snapshot: q },
  cancelled,
  source,
  cancel,
) {
  modal.replaceChildren();
  const host = el("div", "", modal);
  host.className = "operations";
  el(
    "h2",
    "OPS · " + q.reference + " · V" + v + (cancelled ? " · Annulé" : ""),
    host,
  );
  el("small", id, host);
  el("h3", q.customer.name + " · " + q.title, host);
  el(
    "p",
    q.start +
      " → " +
      q.end +
      " · " +
      q.adults +
      " adultes · " +
      (q.result.people - q.adults) +
      " enfants",
    host,
  );
  let index = 0;
  for (const s of q.stops)
    for (const l of s.items) {
      const line = q.result.lines[index++];
      el(
        "p",
        [
          line.start,
          s.name,
          q.suppliers.find((x) => x.id === l.rate.supplier)?.name,
          line.name,
          line.total + " €",
        ].join(" · "),
        host,
      );
    }
  el(
    "strong",
    "Vente · " +
      (q.guide === "Avec guide" ? q.result.guided : q.result.base).sale +
      " €",
    host,
  );
  button(host, "Version source", () => source(code, v));
  if (!cancelled)
    button(host, "Annuler le tour", () => {
      if (confirm("Annuler ce tour en conservant le dossier ?")) cancel(id);
    });
  button(host, "Fermer", () => modal.close());
}
