import { placeLabel, placeLinks } from "./places.js";
import { shortest, fastest } from "./calc.js";

export const catalogTypes = {
  countries: "Pays",
  regions: "Régions",
  borders: "Frontières",
  legs: "Textes de trajet",
  teams: "Équipes",
  clientGroups: "Groupes clients",
  chains: "Chaînes",
};
const records = (db, key) => db.catalog.filter((r) => r.category === key);
const unique = (values) =>
  Array.from(new Set(values.filter(Boolean))).sort((a, b) =>
    a.localeCompare(b, "fr"),
  );
const node = (tag, text, cls) => {
  const n = document.createElement(tag);
  if (text) n.textContent = text;
  if (cls) n.className = cls;
  return n;
};
const language = ["Français", "Anglais"];
export function extraFields(key, { db, area, select, collection }) {
  const member = { person: "Vendeur", role: "Fonction" };
  return (
    {
      clients: {
        preferredCurrency: select("Devise du document", ["EUR", "MGA", "USD"]),
        teamMembers: collection("Vendeurs du client", member),
        postalName: "Nom de facturation",
        address2: "Complément d’adresse",
        website: "Site web",
        mobile: "Mobile",
        accountLink: "Référence comptable",
        presentationTemplate: "Modèle de présentation · référence",
        invoiceTemplate: "Modèle de facture · référence",
        details: area("Détails internes"),
      },
      suppliers: {
        destination: "Destination",
        bookingAddress: area("Adresse de réservation"),
        accountAddress: area("Adresse comptable"),
        website: "Site web",
        mobile: "Mobile",
      },
      countries: { ref: "Code pays", notes: area("Notes") },
      regions: { country: "Pays", ref: "Code région" },
      borders: {
        origin: "Pays de départ",
        destination: "Pays d’arrivée",
        description: area("Consignes de passage"),
      },
      legs: {
        origin: "Origine",
        destination: "Destination",
        language: select("Langue", language),
        description: area("Texte client"),
      },
      teams: { teamMembers: collection("Vendeurs de l’équipe", member) },
      clientGroups: { notes: area("Notes") },
      chains: { website: "Site web", notes: area("Notes") },
      content: {
        supplierName: "Fournisseur",
        summary: area("Résumé public"),
        internalNote: area("Note interne"),
        author: "Auteur",
        translations: collection("Autres textes", {
          title: "Titre",
          language: select("Langue", language),
          text: area("Texte"),
        }),
      },
    }[key] || {}
  );
}
let serial = 0;
function suggest(field, values) {
  if (
    !field ||
    !values.length ||
    field.tagName !== "INPUT" ||
    field.hasAttribute("list")
  )
    return;
  const list = node("datalist");
  list.id = "catalog-hints-" + ++serial;
  field.setAttribute("list", list.id);
  for (const value of unique(values)) list.append(new Option(value, value));
  field.after(list);
}
function picker(label, options, onchoose) {
  const el = node("select");
  el.setAttribute("aria-label", label);
  el.append(new Option(label, ""));
  for (const [key, value] of options) el.append(new Option(value, key));
  el.onchange = () => {
    if (el.value) onchoose(el.value);
  };
  return el;
}
export function localNames(db) {
  return unique([
    ...records(db, "places").map((r) => r.name),
    ...records(db, "regions").map((r) => r.name),
    ...records(db, "distances").flatMap((r) => [r.origin, r.destination]),
    ...db.suppliers.flatMap((r) => [r.place, r.region]),
  ]);
}
function placeIndex(db) {
  const key = (s) => s?.trim().toLowerCase();
  const codes = new Map(),
    edges = new Set(),
    suppliers = new Map();
  for (const x of records(db, "places")) {
    const code = key(x.ref);
    codes.set(code, (codes.get(code) || 0) + 1);
  }
  for (const x of records(db, "distances")) {
    for (const k of ["origin", "destination"])
      edges.add(
        x[k + "Id"] && x[k + "Id"] !== "none" ? x[k + "Id"] : key(x[k]),
      );
  }
  for (const x of db.suppliers) {
    for (const id of [
      x.locationPreset && x.locationPreset !== "none"
        ? x.locationPreset
        : key(x.place),
    ].filter(Boolean)) {
      if (!suppliers.has(id)) suppliers.set(id, []);
      suppliers.get(id).push(x);
    }
  }
  return (place) => {
    const issues = [],
      code = key(place.ref),
      name = key(place.name);
    if (!code) issues.push("Code absent");
    else if (codes.get(code) > 1) issues.push("Code en double");
    if (!edges.has(name) && !edges.has(place.id)) issues.push("Aucun tronçon");
    return {
      issues,
      suppliers: [
        ...new Set([
          ...(suppliers.get(name) || []),
          ...(suppliers.get(place.id) || []),
        ]),
      ],
    };
  };
}
export function placeIssues(db, place) {
  return placeIndex(db)(place);
}
export function directoryRows(rows, mode, contracts) {
  return rows.flatMap((r) => {
    const base = [r.name, r.group || ""];
    switch (mode) {
      case "contacts":
        return [
          { person: r.contact, role: r.role, phone: r.phone, email: r.email },
          ...(r.contacts || []),
        ]
          .filter(
            (x) => x.person || x.firstName || x.phone || x.email || x.role,
          )
          .map((x) => [
            r.name,
            [x.firstName, x.person].filter(Boolean).join(" "),
            x.role,
            x.phone,
            x.email,
          ]);
      case "addresses":
        return [
          [
            r.name,
            r.address,
            r.place || r.city,
            r.region,
            r.country,
            r.booking,
            r.bookingAddress,
            r.account,
            r.accountAddress,
          ],
        ];
      case "services":
        return contracts
          .filter((c) => c.supplier === r.id)
          .map((c) => [r.name, c.name, c.detail, c.from, c.to]);
      case "expired": {
        const all = contracts.filter((c) => c.supplier === r.id);
        return all.length &&
          all.every(
            (c) => c.to && c.to < new Date().toLocaleDateString("sv-SE"),
          )
          ? [
              [
                ...base,
                r.place,
                r.phone,
                all
                  .map((c) => c.to)
                  .sort()
                  .at(-1),
              ],
            ]
          : [];
      }
      case "without":
        return contracts.some((c) => c.supplier === r.id)
          ? []
          : [[...base, r.place, r.phone]];
      case "details":
        return [
          [
            ...base,
            r.country,
            r.region,
            r.place,
            r.description,
            r.kind,
            r.address,
            r.phone,
            r.email,
            r.website,
            r.booking,
            r.account,
          ],
        ];
      default:
        return [];
    }
  });
}
export function csv(rows) {
  const cell = (x) => {
    let v = String(x ?? "");
    if (/^\s*[=+@-]/.test(v) || /^[\t\n\r]/.test(v)) v = "'" + v;
    return '"' + v.replaceAll('"', '""') + '"';
  };
  return "\ufeff" + rows.map((row) => row.map(cell).join(";")).join("\r\n");
}
export function directoryMenu(section) {
  const menu = {
    contacts: [
      "Contacts",
      "Entreprise",
      "Contact",
      "Poste",
      "Téléphone",
      "Courriel",
    ],
  };
  if (section === "suppliers")
    Object.assign(menu, {
      addresses: [
        "Adresses et bureaux",
        "Fournisseur",
        "Adresse",
        "Localité",
        "Région",
        "Pays",
        "Réservations",
        "Adresse",
        "Comptabilité",
        "Adresse",
      ],
      details: [
        "Informations",
        "Fournisseur",
        "Chaîne",
        "Pays",
        "Région",
        "Localité",
        "Descriptif",
        "Type",
        "Adresse",
        "Téléphone",
        "Courriel",
        "Site",
        "Réservations",
        "Comptabilité",
      ],
      services: ["Prestations", "Fournisseur", "Service", "Détail", "Du", "Au"],
      expired: [
        "Contrats expirés uniquement",
        "Fournisseur",
        "Chaîne",
        "Localité",
        "Téléphone",
        "Dernière fin",
      ],
      without: [
        "Sans contrat",
        "Fournisseur",
        "Chaîne",
        "Localité",
        "Téléphone",
      ],
    });
  return menu;
}
function reports(section, db, dir) {
  const menu = directoryMenu(section);
  const panel = node("details", null, "report-panel"),
    body = node("div", null, "report-body"),
    bar = node("div", null, "report-bar");
  const mode = picker(
    "Annuaire",
    Object.entries(menu).map(([k, [v]]) => [k, v]),
    render,
  );
  mode.options[0].remove();
  mode.selectedIndex = 0;
  const exportButton = node("button", "Exporter en CSV"),
    print = node("button", "Imprimer");
  print.onclick = () => window.print();
  bar.append(mode, exportButton, print);
  const title = node(
    "summary",
    section === "clients"
      ? "Annuaire des contacts"
      : "Annuaire et états fournisseurs",
  );
  panel.append(title, bar, body);
  dir.before(panel);
  let rows = [];
  function render() {
    if (!panel.open) return;
    const visible = Array.from(dir.querySelectorAll(".line")).flatMap(
      (el, i) => (el.hidden ? [] : [db[section][i]]),
    );
    const [name, ...head] = menu[mode.value];
    rows = directoryRows(visible, mode.value, db.contracts);
    print.disabled = exportButton.disabled = !rows.length;
    exportButton.onclick = () => {
      const link = node("a");
      link.href = URL.createObjectURL(
        new Blob([csv([head, ...rows])], { type: "text/csv;charset=utf-8" }),
      );
      link.download = "safari-" + section + "-" + mode.value + ".csv";
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    };
    const table = node("table"),
      tr = node("tr");
    head.forEach((label) => tr.append(node("th", label)));
    table.append(tr);
    for (const row of rows) {
      const line = node("tr");
      for (const value of row) line.append(node("td", value || "—"));
      table.append(line);
    }
    body.replaceChildren(
      node("strong", name + " · " + rows.length),
      rows.length ? table : node("p", "Aucun résultat dans cette sélection."),
    );
  }
  panel.ontoggle = render;
  new MutationObserver(render).observe(dir, {
    attributes: true,
    subtree: true,
    attributeFilter: ["hidden"],
  });
}
function routeDetail(db) {
  const edges = records(db, "distances"),
    lookup = document.querySelector(".lookup"),
    out = document.querySelector("#routeResult");
  if (!lookup || !out) return;
  const options = db.suppliers
    .filter((s) => s.place || s.region)
    .map((s) => [
      s.locationPreset && s.locationPreset !== "none"
        ? s.locationPreset
        : s.place || s.region,
      s.name + " · " + (s.place || s.region),
    ]);
  options.push(...records(db, "places").map((p) => [p.id, placeLabel(p)]));
  const stops = localNames(db);
  const group = node("div", null, "supplier-lookup");
  for (const key of ["origin", "destination"]) {
    const input = lookup.querySelector("#" + key);
    suggest(input, stops);
    if (options.length) {
      const pick = picker(
        key === "origin" ? "Départ fournisseur" : "Arrivée fournisseur",
        options,
        (val) => {
          input.value =
            records(db, "places").find((x) => x.id === val)?.name || val;
          input.dispatchEvent(new Event("input", { bubbles: true }));
          input.dataset.place = val;
          pick.value = val;
        },
      );
      group.append(pick);
      input.addEventListener("input", () => {
        pick.value = "";
      });
    }
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter")
        lookup.querySelector('[data-a="route"]').click();
    });
    input.addEventListener("input", () => {
      delete input.dataset.place;
      out.textContent = "";
    });
  }
  if (options.length) lookup.before(group);
  const steps = node("div", null, "leg-breakdown");
  lookup.append(steps);
  new MutationObserver(() => {
    steps.replaceChildren();
    if (!out.textContent) return;
    const start = lookup.querySelector("#origin"),
      end = lookup.querySelector("#destination");
    const from = start.dataset.place || start.value,
      to = end.dataset.place || end.value;
    for (const [label, find] of [
      ["Distance", shortest],
      ["Durée", fastest],
    ]) {
      const { path, segments } = find(edges, from, to, true) || {};
      if (!path || path.length < 2) continue;
      const panel = node("details");
      panel.append(node("summary", label + " · détail des tronçons"));
      for (let i = 1; i < path.length; i++) {
        const segment = segments[i - 1];
        if (segment)
          panel.append(
            node(
              "p",
              path[i - 1] +
                " → " +
                path[i] +
                " · " +
                segment.km +
                " km · " +
                (segment.minutes
                  ? Math.floor(segment.minutes / 60) +
                    " h " +
                    String(segment.minutes % 60).padStart(2, "0")
                  : "temps inconnu"),
            ),
          );
      }
      steps.append(panel);
    }
  }).observe(out, { childList: true });
}
export function enhanceCatalogList(section, category, db) {
  const dir = document.querySelector(".directory");
  if (!dir) return;
  if (["clients", "suppliers"].includes(section)) reports(section, db, dir);
  if (section !== "catalog") return;
  if (category === "distances") routeDetail(db);
  // Lines carry their record id: the page sorts them its own way.
  const byId = new Map(records(db, category).map((r) => [r.id, r]));
  const elements = Array.from(dir.querySelectorAll(".line"));
  const rows = elements.map((el) => byId.get(el.dataset.id) || {});
  if (!["content", "places"].includes(category)) return;
  const diagnose = category === "places" ? placeIndex(db) : null;
  for (const [i, row] of rows.entries()) {
    const el = elements[i]?.querySelector(".ref-name");
    if (!el) continue;
    let extra = "";
    if (category === "places") {
      const { issues, suppliers } = diagnose(row);
      for (const issue of issues) el.append(node("span", issue, "ref-flag"));
      const { related, free } = placeLinks(db, row);
      extra = [
        related.length ? "Liens · " + related.join(", ") : "",
        free.length ? "Texte libre à vérifier · " + free.join(", ") : "",
      ]
        .filter(Boolean)
        .join(" / ");
    } else if (category === "content")
      extra = [
        row.summary,
        row.author,
        ...(row.translations || []).map((t) => t.title),
      ]
        .filter(Boolean)
        .join(" · ");
    if (extra) el.append(node("small", extra));
  }
  if (!["places", "content"].includes(category)) return;
  const filters = node("div", null, "catalog-filters");
  const keys =
    category === "places"
      ? { country: "Tous les pays", region: "Toutes les régions" }
      : {
          kind: "Tous les usages",
          supplierName: "Tous les fournisseurs",
          language: "Toutes les langues",
        };
  const inputs = Object.entries(keys).flatMap(([k, label]) => {
    const names = unique(rows.map((r) => r[k]));
    if (!names.length) return [];
    const select = picker(
      label,
      names.map((x) => [x, x]),
      () => {},
    );
    select.onchange = filter;
    filters.append(select);
    return [[k, select]];
  });
  function filter() {
    elements.forEach((el, i) =>
      el.classList.toggle(
        "catalog-filtered",
        inputs.some(
          ([k, select]) => select.value && rows[i][k] !== select.value,
        ),
      ),
    );
  }
  if (category === "content" && rows.length) {
    const details = node("button", "Aperçu détaillé");
    details.type = "button";
    details.setAttribute("aria-pressed", "false");
    details.onclick = () => {
      const open = dir.classList.toggle("show-service-content");
      details.setAttribute("aria-pressed", String(open));
      details.textContent = open ? "Vue liste" : "Aperçu détaillé";
      for (const [i, row] of rows.entries()) {
        const line = elements[i];
        line.querySelector(".info-preview")?.remove();
        if (!open) continue;
        const box = node("div", null, "info-preview");
        box.append(node("strong", row.display || row.name));
        if (validPhoto(row.photo)) {
          const img = node("img");
          img.src = row.photo;
          img.alt = row.photoCaption || "";
          box.append(img);
        }
        if (row.summary) box.append(node("p", row.summary));
        if (row.description) box.append(node("p", row.description));
        for (const t of row.translations || [])
          box.append(
            node("strong", [t.title, t.language].filter(Boolean).join(" · ")),
            node("p", t.text),
          );
        line.append(box);
      }
    };
    filters.append(details);
  }
  if (filters.childElementCount) dir.before(filters);
}
const photoControls = new WeakMap();
export function validPhoto(src) {
  return (
    typeof src === "string" &&
    src.length < 60000 &&
    /^data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/]*={0,2}$/.test(src) &&
    src.slice(23).length % 4 === 0 &&
    atob(src.slice(23)).endsWith("\xff\xd9")
  );
}
async function resize(file) {
  if (
    !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
    file.size > 12_000_000
  )
    throw Error("Choisissez une image JPEG, PNG ou WebP de moins de 12 Mo.");
  const img = await createImageBitmap(file);
  try {
    const canvas = node("canvas"),
      ctx = canvas.getContext("2d");
    for (const width of [960, 720, 540, 400, 280]) {
      const scale = Math.min(1, width / Math.max(img.width, img.height));
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.84, 0.65, 0.48]) {
        const data = canvas.toDataURL("image/jpeg", quality);
        if (validPhoto(data)) return data;
      }
    }
    throw Error("Image trop volumineuse.");
  } finally {
    img.close();
  }
}
function photoWidget(form, data) {
  // The agency record has no description; its photo is the document logo.
  const logo = data.category === "agency";
  const name = logo ? "Logo du devis détaillé" : "Photo du document client";
  const anchor = (form.elements.description || form.elements.website).closest(
    "label",
  );
  const panel = node("details", null, "full catalog-photo"),
    title = node("summary", name),
    img = node("img"),
    file = node("input"),
    remove = node("button", "Retirer la photo", "danger"),
    caption = node("input"),
    label = node("label", "Légende"),
    state = node("input"),
    status = node("small");
  state.type = "hidden";
  state.name = "photo";
  file.type = "file";
  file.accept = "image/jpeg,image/png,image/webp";
  file.setAttribute("aria-label", "Choisir une photo");
  remove.type = "button";
  caption.name = "photoCaption";
  label.append(caption);
  panel.append(title, img, file, state, status, label, remove);
  anchor.after(panel);
  status.setAttribute("role", "status");
  const submit = form.querySelector("footer .primary");
  let revision = 0;
  function set(value, text) {
    revision++;
    state.value = validPhoto(value) ? value : "";
    img.hidden = remove.hidden = label.hidden = !state.value;
    if (state.value) img.src = state.value;
    else img.removeAttribute("src");
    caption.value = state.value ? text || "" : "";
    title.textContent = state.value ? name + " · 1" : name;
    file.value = "";
    status.textContent = "";
    submit.disabled = false;
  }
  set(data.photo, data.photoCaption);
  file.onchange = async () => {
    const source = file.files[0];
    if (!source) return;
    const generation = ++revision;
    submit.disabled = true;
    status.textContent = "Préparation de la photo…";
    try {
      const photo = await resize(source);
      if (generation === revision) {
        set(photo, caption.value);
        if (form.elements.fileName) form.elements.fileName.value = source.name;
        state.dataset.file = source.name;
      }
    } catch (error) {
      if (generation === revision) {
        status.textContent =
          error instanceof DOMException ? "Image illisible." : error.message;
        file.value = "";
      }
    } finally {
      if (generation === revision) submit.disabled = false;
    }
  };
  remove.onclick = () => set("", "");
  photoControls.set(form, { state, caption });
  return set;
}
export function readCatalogExtras(form, data) {
  const controls = photoControls.get(form);
  if (!controls) return;
  if (validPhoto(controls.state.value)) {
    data.photo = controls.state.value;
    data.photoCaption = controls.caption.value;
    if (controls.state.dataset.file && !form.elements.fileName)
      data.photoFile = controls.state.dataset.file;
  } else {
    delete data.photo;
    delete data.photoCaption;
  }
}
export function enhanceCatalogForm(form, db, data) {
  const f = form.elements;
  if (["legs", "distances"].includes(data.category))
    for (const key of ["origin", "destination"]) {
      const input = f[key],
        select = f[key + "Id"];
      function sync() {
        const place = db.catalog.find((p) => p.id === select.value);
        input.readOnly = !!place;
        if (place) input.value = place.name;
      }
      select.onchange = sync;
      sync();
    }
  const account = accountForms.get(form);
  if (account && f.booking && data.id) {
    account.state.activities = unique(
      db.contracts.filter((c) => c.supplier === data.id).map((c) => c.kind),
    );
    account.sync();
  }
  if (account && f.entity && !data.id) {
    let customEntity = false;
    f.entity.addEventListener("change", () => (customEntity = true));
    f.namedItem("type").addEventListener("change", () => {
      if (!customEntity)
        f.entity.value =
          f.namedItem("type").value === "Agence B2B"
            ? "Société"
            : "Particulier";
      account.sync();
    });
  }
  // The generic renderer otherwise treats any destination or reference as required.
  const optional = f.booking
    ? f.destination
    : ["countries", "regions"].includes(data.category)
      ? f.ref
      : null;
  if (optional) {
    optional.required = false;
    optional.closest("label").querySelector(".required-mark")?.remove();
  }
  if (f.presentationTemplate)
    suggest(
      f.presentationTemplate,
      db.layouts.map((v) => v.data.outputTemplate?.trim()),
    );
  const names = (key) => records(db, key).map((x) => x.name);
  const countries = names("countries"),
    local = f.destination || f.arrival || f.nights ? localNames(db) : [];
  suggest(f.country, countries);
  suggest(f.region, names("regions"));
  suggest(f.place, names("places"));
  suggest(f.destination, data.category === "borders" ? countries : local);
  suggest(f.origin, data.category === "borders" ? countries : local);
  suggest(f.arrival, local);
  suggest(f.departure, local);
  suggest(f.group, names(f.booking ? "chains" : "clientGroups"));
  suggest(f.team, names("teams"));
  suggest(
    f.supplierName,
    db.suppliers.map((x) => x.name),
  );
  if (f.region && f.country)
    f.region.addEventListener("change", () => {
      const region = records(db, "regions").find(
        (x) => x.name === f.region.value,
      );
      if (region?.country) f.country.value = region.country;
    });
  if (f.team) {
    const hint = node("small");
    f.team.after(hint);
    const update = () => {
      hint.textContent =
        records(db, "teams")
          .find((x) => x.name === f.team.value)
          ?.teamMembers?.map((m) => m.person)
          .join(" · ") || "";
    };
    f.team.addEventListener("input", update);
    update();
  }
  if (f.seller) {
    const update = () => {
      const client = db.clients.find(
        (c) => c.id === (f.client?.value || data.client),
      );
      const assigned = records(db, "teams").find(
        (x) => x.name === client?.team,
      );
      const prior = f.seller.getAttribute("list");
      if (prior?.startsWith("catalog-hints-")) {
        document.getElementById(prior)?.remove();
        f.seller.removeAttribute("list");
      }
      suggest(
        f.seller,
        [...(assigned?.teamMembers || []), ...(client?.teamMembers || [])].map(
          (m) => m.person,
        ),
      );
    };
    update();
    f.client?.addEventListener("change", update);
  }
  const stop = !!(f.nights && f.km);
  if (stop) suggest(f.namedItem("name"), local);
  if (
    data.category === "pictures" ||
    data.category === "content" ||
    data.category === "legs" ||
    data.category === "agency" ||
    f.contentPreset ||
    stop
  ) {
    const copyPhoto = photoWidget(form, data);
    const insertPictures = (x) => {
      if (x.gallery?.length)
        form
          .querySelector("#rowsgallery")
          ?.dispatchEvent(
            new CustomEvent("insertPictures", { detail: x.gallery }),
          );
    };
    if (f.contentPreset) {
      for (const opt of f.contentPreset.options) {
        const source = records(db, "content").find((x) => x.id === opt.value);
        if (source)
          opt.textContent = [source.name, source.supplierName, source.language]
            .filter(Boolean)
            .join(" · ");
      }
      f.contentPreset.addEventListener("change", () => {
        const source = records(db, "content").find(
          (x) => x.id === f.contentPreset.value,
        );
        if (source) {
          f.description.value = source.description || source.summary || "";
          copyPhoto(source.photo, source.photoCaption);
          insertPictures(source);
        }
      });
    }
    if (stop) {
      const sources = [
        ...records(db, "legs"),
        ...records(db, "content").filter((x) => x.kind === "Itinéraire"),
      ];
      if (sources.length) {
        const pick = picker(
          "Insérer un texte de trajet",
          sources.map((x) => [
            x.id,
            [x.name, x.origin, x.destination, x.language]
              .filter(Boolean)
              .join(" · "),
          ]),
          (id) => {
            const x = sources.find((r) => r.id === id);
            f.description.value = [
              f.description.value,
              x.description || x.summary,
            ]
              .filter(Boolean)
              .join("\n");
            if (x.photo) copyPhoto(x.photo, x.photoCaption);
            insertPictures(x);
            pick.value = "";
          },
        );
        pick.className = "full";
        f.description.closest("label").before(pick);
      }
    }
  }
}

// Commercial channel and legal identity are independent. Changing a profile
// must never silently erase a populated contact or business relationship.
export function accountContext(record) {
  const agent = record.type === "Agence B2B";
  const company = record.entity === "Société";
  return {
    contact: company || agent || !!(record.contact || record.role),
    role: company || !!(record.contact || record.role),
    group: company || agent || !!record.group,
    trigger: +record.deposit > 0 || !!record.trigger,
    agency: agent || !!record.seriesNames?.length,
  };
}

export function supplierContext(kind, activities = []) {
  const kinds = new Set([kind, ...activities]);
  const lodging = kinds.has("Hébergement");
  return {
    lodging,
    group: lodging ? "Chaîne ou groupe" : "Groupe",
    place:
      {
        Hébergement: "Localité de l’établissement",
        Transport: "Base de départ",
        Transfert: "Base de départ",
        Vol: "Aéroport de base",
        Charter: "Aéroport de base",
        Guide: "Localité de départ",
        Parc: "Localité d’accès",
        Excursion: "Lieu de départ",
        Repas: "Localité du restaurant",
      }[kind] || "Localité",
  };
}

const accountForms = new WeakMap();
export function prepareAccount(form, fields) {
  if (!fields.has("booking") && !fields.has("lastQuote")) return;
  form.classList.add("quote-flow");
  const input = (k) => form.elements.namedItem(k);
  const value = (k) => input(k).value.trim();
  const panel = (k) => fields.get(k).closest(".form-panel");
  const mark = (k) => fields.get(k).classList.add("principal", "full");
  const text = (key, caption) => {
    const first = fields.get(key).firstChild;
    const label = first.nodeType === 3 ? first : first.firstChild;
    if (label?.nodeType === 3) label.textContent = caption;
  };
  const display = (key, show) => {
    const el = input(key);
    fields.get(key).hidden = el.disabled = !show;
  };
  const updates = [];
  function badge(details, read) {
    const tag = node("span", "", "active-count");
    details.querySelector("summary").append(tag);
    updates.push(() => {
      tag.textContent = read() || "";
      tag.hidden = !tag.textContent;
    });
  }
  function section(title, keys, read) {
    const details = node("details", "", "full advanced");
    const inner = node("div", "", "advanced-fields");
    const slots = keys.split(" ");
    panel(slots[0]).append(details);
    inner.append(...slots.map((k) => fields.get(k)));
    details.append(node("summary", title), inner);
    badge(
      details,
      read ||
        (() =>
          slots.some((k) => {
            const field = input(k);
            return field
              ? field.type === "number"
                ? +field.value
                : value(k) && value(k) !== "none"
              : fields.get(k).querySelector(".subrow");
          })
            ? "Renseigné"
            : ""),
    );
    return details;
  }
  const state = { activities: [] };
  mark("name");
  const sync = () => updates.forEach((fn) => fn());
  accountForms.set(form, { state, sync });
  if (fields.has("lastQuote")) {
    panel("name").prepend(fields.get("type"), fields.get("entity"));
    text("type", "Clientèle");
    text("entity", "Statut juridique");
    text("contact", "Contact principal");
    text("trigger", "Échéance de l’acompte");
    fields.get("ref").classList.add("full");
    section("Marché et groupe", "marketPreset market group");
    display("marketPreset", input("marketPreset").options.length > 1);
    section("Équipe commerciale", "team teamMembers");
    const counter = fields.get("lastQuote").closest("details");
    if (counter) {
      panel("name").append(counter);
      badge(counter, () =>
        +value("lastQuote")
          ? "Nº " + value("lastQuote")
          : value("tourCode") || +value("lastTour")
            ? "Actif"
            : "",
      );
    }
    section(
      "Adresse et facturation",
      "postalName address address2 zip city country",
    );
    section("Autres coordonnées", "website fax");
    const commission = fields.get("commission").closest("details");
    if (commission)
      badge(commission, () =>
        +value("commission") || +value("discount") ? "Actif" : "",
      );
    mark("deposit");
    panel("deposit").prepend(
      fields.get("deposit"),
      fields.get("trigger"),
      fields.get("useContractPayment"),
    );
    section("Soldes et comptabilité", "opening balances accountLink");
    section("Modèles de documents", "presentationTemplate invoiceTemplate");
    section("Notes internes", "details");
    updates.push(() => {
      const keys = [
        "type",
        "entity",
        "contact",
        "role",
        "group",
        "deposit",
        "trigger",
      ];
      const context = accountContext({
        ...Object.fromEntries(keys.map((k) => [k, value(k)])),
        seriesNames: fields.get("seriesNames").querySelectorAll(".subrow"),
      });
      text(
        "name",
        value("entity") === "Société" ? "Raison sociale" : "Nom et prénom",
      );
      for (const key of ["contact", "role", "group", "trigger"])
        display(key, context[key] || document.activeElement === input(key));
      const series = fields.get("seriesNames");
      series.hidden = !context.agency && !series.open;
    });
  } else {
    panel("kind").prepend(fields.get("kind"), fields.get("name"));
    text("kind", "Activité principale");
    fields.get("kind").classList.add("full");
    const activities = node("small");
    fields.get("kind").append(activities);
    display("locationPreset", input("locationPreset").options.length > 1);
    section("Adresse et destination", "address destination region country");
    const business = section("Groupe et classement", "group categoryName");
    section("Bureau de réservation", "booking bookingAddress");
    section("Bureau comptable", "account accountAddress");
    text("booking", "Nom du bureau");
    text("account", "Nom du service comptable");
    fields.get("booking").classList.add("full");
    fields.get("account").classList.add("full");
    updates.push(() => {
      const context = supplierContext(value("kind"), state.activities);
      text("place", context.place);
      text("group", context.group);
      const others = state.activities.filter((x) => x !== value("kind"));
      activities.hidden = !others.length;
      activities.textContent = others.length
        ? "Autres prestations sous contrat · " + others.join(" · ")
        : "";
      display(
        "categoryName",
        context.lodging ||
          !!value("categoryName") ||
          document.activeElement === input("categoryName"),
      );
      business.querySelector("summary").firstChild.textContent =
        context.lodging || value("categoryName")
          ? "Groupe et classement"
          : "Groupe";
    });
  }
  form.addEventListener("input", sync);
  form.addEventListener("change", sync);
  form.addEventListener("focusout", () => queueMicrotask(sync));
  form.addEventListener("click", () => queueMicrotask(sync));
  sync();
}

export function normalizeAccount(form, draft) {
  if (!accountForms.has(form)) return;
  // ui.read starts with the stored record. An explicitly emptied optional
  // field must not spring back if the new context disables it before submit.
  for (const key of ["group", "contact", "role", "trigger", "categoryName"]) {
    const field = form.elements.namedItem(key);
    if (field?.disabled && !field.value.trim()) draft[key] = "";
  }
}
