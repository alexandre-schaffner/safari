import {
  advanced,
  geography,
  locationOf,
  cascade,
  overlaps,
} from "./criteria.js";
import { commercial, statuses } from "./departures.js";
// Keep the list state local to this tab while moving between a record and its list.
const saved = new Map();
const fold = (value) =>
  String(value ?? "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLocaleLowerCase("fr")
    .replace(/[’']/g, " ");
const terms = (value) => fold(value).split(/\s+/).filter(Boolean);
const matches = (text, words) => words.every((word) => text.includes(word));

const fields = {
  quotes: {
    client: "Client",
    seller: "Vendeur",
    hof: "HOF",
    team: "Équipe",
    title: "Nom",
    reference: "Référence",
    ops: "En OPS",
    ready: "Prêt",
    valid: "Valide",
    doneFrom: "Création du",
    doneTo: "Au",
    sentFrom: "Envoi du",
    sentTo: "Au",
    displayFrom: "Affichage du",
    displayTo: "Au",
    seasonFrom: "Saison du",
    seasonTo: "Au",
    expiryFrom: "Expiration du",
    expiryTo: "Au",
    series: "Série commerciale",
    linkedSeries: "Série opérationnelle",
    site: "Bureau",
    country: "Pays",
    source: "Source",
    sent: "Envoyé",
    locked: "Verrouillé",
    status: "État",
    travelType: "Type",
    dateFrom: "Version du",
    dateTo: "Au",
    startFrom: "Départ du",
    startTo: "Au",
  },
  clients: {
    market: "Marché",
    team: "Équipe",
    group: "Groupe",
    type: "Type",
    country: "Pays",
  },
  suppliers: {
    ...geography,
    kind: "Catégorie",
  },
  contracts: {
    ...geography,
    internal: "Nom interne",
    name: "Nom public",
    exclude: "Exclure la validité",
    supplierId: "Fournisseur",
    kind: "Catégorie",
    status: "État",
    currency: "Devise",
    validFrom: "Validité du",
    validTo: "Au",
  },
};
const localDate = (value) => new Date(value).toLocaleDateString("sv-SE");
const ranges = {
  sentFrom: (r, x) => r.sentAt >= x,
  sentTo: (r, x) => !!r.sentAt && r.sentAt <= x,
  displayFrom: (r, x) => r.displayTo >= x,
  displayTo: (r, x) => !!r.displayFrom && r.displayFrom <= x,
  seasonFrom: (r, x) => r.seasonTo >= x,
  seasonTo: (r, x) => !!r.seasonFrom && r.seasonFrom <= x,
  doneFrom: (r, x) => r.done >= x,
  doneTo: (r, x) => r.done <= x,
  expiryFrom: (r, x) => r.validUntil >= x,
  expiryTo: (r, x) => !!r.validUntil && r.validUntil <= x,
  dateFrom: (row, value) => row.date >= value,
  dateTo: (row, value) => row.date <= value,
  startFrom: (row, value) => (row.until || row.start) >= value,
  startTo: (row, value) => row.start <= value,
  validFrom: (row, value) => row.to >= value,
  validTo: (row, value) => row.from <= value,
};
export function entries(section, db) {
  if (section === "quotes") {
    const map = new Map();
    for (const { code, created, done, data } of db.versions) {
      if (!map.has(code))
        map.set(code, {
          ...data,
          client: data.customer.name,
          country: data.customer.country,
          sent: data.sent || (data.status === "Envoyé" ? "Oui" : "Non"),
          locked: data.locked || "Non",
          status: commercial(data),
          linkedSeries: db.links
            .filter((l) => l.code === code && l.series)
            .map((l) => l.series),
          done: localDate(done || created),
          team: data.team || data.customer.team,
          reference: data.reference || "C" + code,
          ops: db.links.some((l) => l.code === code && l.dossier)
            ? "Oui"
            : "Non",
          ready:
            data.ready ||
            (["Prêt", "Validé", "Envoyé"].includes(data.status)
              ? "Oui"
              : "Non"),
          valid: data.valid || (data.status === "Validé" ? "Oui" : "Non"),
          date: localDate(created),
        });
    }
    return [...map.values()];
  }
  if (section === "contracts") {
    const suppliers = new Map(db.suppliers.map((x) => [x.id, x]));
    return db.contracts.map((row) => {
      const supplier = suppliers.get(row.supplier);
      return {
        country: supplier?.country,
        region: supplier?.region,
        place: supplier?.place,
        placeKey: locationOf(supplier).placeKey,
        ...row,
        owner: supplier,
        supplierId: row.supplier,
        supplier: supplier?.name,
        group: supplier?.group,
        status: row.closed === "Oui" ? "Fermé" : "Ouvert",
      };
    });
  }
  if (section === "suppliers") return db.suppliers.map(locationOf);
  return db[section];
}
function node(tag, text, cls) {
  const element = document.createElement(tag);
  if (text) element.textContent = text;
  if (cls) element.className = cls;
  return element;
}
function button(text, action) {
  const el = node("button", text, "ghost");
  el.type = "button";
  el.onclick = action;
  return el;
}
export function enhanceList(section, db) {
  if (!Object.hasOwn(fields, section)) return;
  const search = document.querySelector("#filter");
  const directory = document.querySelector(".directory");
  if (!search || !directory) return;
  const rows = entries(section, db);
  const items = Array.from(
    directory.querySelectorAll(".line"),
    (element, index) => {
      const row = rows[index];
      const text = fold(
        [
          element.dataset.keywords,
          ...Array.from(element.querySelectorAll("span"), (e) => e.textContent),
          ...Object.keys(fields[section]).map((k) => row[k]),
          row.place,
          row.supplier,
          row.email,
          row.phone,
          row.ref,
        ].join(" "),
      );
      return { row, element, text };
    },
  );
  const previous = saved.get(section) || {};
  let tags = previous.tags || [];
  const textKeys = ["internal", "name", "title", "reference"];
  const checks = ["exclude", "ready", "valid"];
  const multi = (k) => section === "quotes" && k === "status";

  // UI SDK's popover owns placement, focus and dismissal: it opens under the
  // button, over the list, and Esc or a press outside closes it.
  const panel = node("ui-popover", null, "filter-menu");
  const trigger = node("ui-popover-trigger");
  const toggle = node("button", null, "ghost filter-toggle");
  toggle.type = "button";
  toggle.innerHTML = '<i data-lucide="list-filter"></i>';
  const title = node("span", "Filtres");
  const badge = node("span", null, "filter-count");
  toggle.append(title, badge);
  trigger.append(toggle);
  const content = node("ui-popover-content", null, "filter-pop");
  content.hidden = true;
  content.setAttribute("aria-label", "Filtres");
  for (const [k, v] of Object.entries({
    side: "bottom",
    align: "start",
    "side-offset": "6",
    "collision-padding": "12",
  }))
    content.setAttribute(k, v);
  panel.append(trigger, content);
  const controls = node("div", null, "filter-fields");
  const inputs = new Map();
  for (const [key, name] of Object.entries(fields[section])) {
    const label = node("label", name);
    const input = node(
      ranges[key] || textKeys.includes(key) || checks.includes(key)
        ? "input"
        : "select",
    );
    if (ranges[key]) {
      input.type = "date";
      input.value = previous[key] || "";
      input.setAttribute(
        "aria-label",
        key.endsWith("To")
          ? fields[section][key.replace(/To$/, "From")].replace(/ du$/, " au")
          : name,
      );
    } else if (textKeys.includes(key)) {
      input.value = previous[key] || "";
    } else if (checks.includes(key)) {
      input.type = "checkbox";
      input.checked = !!previous[key];
    } else if (multi(key)) {
      input.multiple = true;
      input.size = 6;
      for (const x of statuses)
        input.add(new Option(x, x, false, previous[key]?.includes(x)));
    } else {
      const values = ["sent", "ops"].includes(key)
        ? ["Oui", "Non"]
        : [...new Set(rows.flatMap((r) => r[key]).filter(Boolean))].sort(
            (a, b) => a.localeCompare(b, "fr"),
          );
      if (!values.length) continue;
      input.add(new Option("Tous", ""));
      if (key === "supplierId") {
        const suppliers = db.suppliers
          .filter((s) => values.includes(s.id))
          .sort((a, b) => a.name.localeCompare(b.name, "fr"));
        for (const s of suppliers)
          input.add(
            new Option(
              [s.name, s.place, s.region].filter(Boolean).join(" · "),
              s.id,
            ),
          );
      } else for (const value of values) input.add(new Option(value, value));
      if (values.includes(previous[key])) input.value = previous[key];
    }
    inputs.set(key, input);
    label.append(input);
    controls.append(label);
  }
  if (!inputs.size && !rows.length) return;
  const status = node("small");
  status.setAttribute("role", "status");
  const reset = button("Réinitialiser", () => {
    search.value = "";
    for (const el of inputs.values()) {
      el.value = "";
      el.checked = false;
    }
    more?.reset();
    for (const box of controls.querySelectorAll('input[type="search"]'))
      box.value = "";
    apply();
    search.focus();
  });
  const footer = node("div", null, "bar");
  footer.append(status, reset);
  content.append(controls, footer);
  (search.closest("label") || search).after(panel);
  search.value = previous.query || "";
  function remember() {
    const state = { query: search.value };
    state.tags = tags;
    for (const [key, el] of inputs) state[key] = value(key, el);
    saved.set(section, state);
  }
  const more = ["suppliers", "contracts"].includes(section)
    ? advanced(
        search.closest(".tools"),
        db,
        section === "contracts" ? ["suppliers", "contracts"] : ["suppliers"],
        tags,
        (next) => {
          tags = next;
          apply();
        },
      )
    : null;
  const value = (k, el) =>
    multi(k)
      ? Array.from(el.selectedOptions, (o) => o.value)
      : checks.includes(k)
        ? el.checked
          ? "Oui"
          : ""
        : el.value;
  function apply() {
    if (["contracts", "suppliers"].includes(section))
      cascade(rows, Object.fromEntries(inputs));
    const active = [...inputs]
      .map(([k, el]) => [k, value(k, el)])
      .filter(([, x]) => x.length);

    const words = terms(search.value);
    const badRange = [
      "date",
      "start",
      "valid",
      "done",
      "expiry",
      "season",
      "display",
      "sent",
    ].some((key) => {
      const min = inputs.get(key + "From")?.value,
        max = inputs.get(key + "To")?.value;
      return min && max && min > max;
    });
    let count = 0;
    for (const { row, text, element } of items) {
      const departureMatch =
        section !== "quotes" ||
        (!inputs.get("startFrom")?.value && !inputs.get("startTo")?.value) ||
        [row, ...(row.departures || [])].some(
          (d) =>
            (!inputs.get("startFrom")?.value ||
              ranges.startFrom(d, inputs.get("startFrom").value)) &&
            (!inputs.get("startTo")?.value ||
              ranges.startTo(d, inputs.get("startTo").value)),
        );
      const visible =
        !badRange &&
        departureMatch &&
        matches(text, words) &&
        (!more || more.matches(row.owner || row, row)) &&
        (section !== "contracts" ||
          overlaps(
            row,
            inputs.get("validFrom").value,
            inputs.get("validTo").value,
            inputs.get("exclude").checked,
          )) &&
        active.every(([key, val]) =>
          ["validFrom", "validTo", "exclude"].includes(key)
            ? true
            : key === "linkedSeries"
              ? row.linkedSeries.includes(val)
              : multi(key)
                ? val.includes(row.status)
                : textKeys.includes(key)
                  ? matches(fold(row[key]), terms(val))
                  : key === "startFrom" || key === "startTo"
                    ? true
                    : ranges[key]
                      ? ranges[key](row, val)
                      : row[key] === val,
        );
      element.hidden = !visible;
      if (visible) count++;
    }
    const filtered = active.length || words.length || tags.length;
    badge.textContent = active.length || "";
    toggle.classList.toggle("on", active.length > 0);
    const total = document.querySelector(".page h1 small");
    if (total)
      total.textContent = filtered
        ? count + " / " + items.length
        : items.length;
    status.textContent = badRange
      ? "La date de début doit précéder la fin."
      : count + " résultat" + (count === 1 ? "" : "s");
    reset.disabled = !filtered;
    remember();
  }
  search.addEventListener("input", (event) => {
    event.stopPropagation();
    apply();
  });
  controls.addEventListener("input", apply);
  enhanceSelectors(controls);
  apply();
}

// The native select remains authoritative. A UI SDK combobox only searches
// its options: picking one sets the select and fires its normal events, so
// contract alerts and the other form scripts see an ordinary change.
let sequence = 0;
const optionItems = (select) =>
  Array.from(select.options, (o) => ({
    value: o.value,
    label: o.text,
    disabled: o.disabled,
  })).filter((o) => o.value);
const searchFilter = (item, query) =>
  matches(fold(typeof item === "string" ? item : item.label), terms(query));

export function enhanceSelectors(form) {
  for (const select of form.querySelectorAll("select")) {
    const label = select.closest("label");
    if (
      !label ||
      select.multiple ||
      select.options.length < 10 ||
      select.name === "kind" ||
      select.dataset.searchable
    )
      continue;
    select.dataset.searchable = "true";
    const name = label.firstChild.textContent.trim();
    const box = node("ui-combobox", null, "option-search");
    box.setAttribute("auto-highlight", "");
    box.setAttribute("loop", "");
    const field = node("ui-combobox-input");
    const search = node("input");
    search.type = "search";
    search.autocomplete = "off";
    search.placeholder = "Rechercher…";
    search.setAttribute("aria-label", "Rechercher · " + name);
    search.id = "options-" + ++sequence + "-query";
    field.append(search);
    const content = node("ui-combobox-content", null, "option-list");
    content.hidden = true;
    content.setAttribute("side-offset", "4");
    const empty = node("ui-combobox-empty", "Aucun résultat");
    const list = node("ui-combobox-list");
    list.setAttribute("aria-label", name);
    content.append(empty, list);
    box.append(field, content);
    const wrapper = node("div");
    wrapper.style.cssText =
      "display:grid;gap:4px;min-width:0;align-content:start";
    if (label.classList.contains("full") || select.name === "id")
      wrapper.style.gridColumn = "1 / -1";
    label.before(wrapper);
    wrapper.append(label, box);
    // Options can change with other fields (a supplier's services, a kind),
    // so the list is read from the select each time it opens.
    const sync = () => {
      box.items = optionItems(select);
      box.disabled = select.disabled;
    };
    customElements.whenDefined("ui-combobox").then(() => {
      box.filter = searchFilter;
      sync();
    });
    box.addEventListener("openchange", (e) => e.detail.value && sync());
    function clear() {
      box.value = null;
      box.query = "";
    }
    let expand = null;
    if (form.classList.contains("editor-form")) {
      wrapper.className = "picker";
      const toggle = node("button", "Rechercher");
      toggle.type = "button";
      toggle.className = "picker-toggle";
      toggle.setAttribute("aria-label", "Rechercher · " + name);
      toggle.setAttribute("aria-controls", search.id);
      expand = (open) => {
        box.hidden = !open;
        toggle.setAttribute("aria-expanded", String(open));
        toggle.textContent = open ? "Fermer" : "Rechercher";
        if (open) search.focus();
        else clear();
      };
      wrapper.append(toggle);
      toggle.onclick = () => expand(box.hidden);
      // Escape first closes the list; once it is closed, it hides the search.
      search.addEventListener("keydown", (e) => {
        if (e.key === "Escape" && !box.open) {
          e.preventDefault();
          expand(false);
          toggle.focus();
        }
      });
      expand(false);
    }
    box.addEventListener("valuechange", (e) => {
      const value = e.detail.value;
      if (value == null || select.disabled) return;
      select.value = value;
      select.dispatchEvent(new Event("input", { bubbles: true }));
      select.dispatchEvent(new Event("change", { bubbles: true }));
      queueMicrotask(() => {
        clear();
        if (expand) expand(false);
        select.focus();
      });
    });
    // Leaving the field without picking keeps the select as it was.
    search.addEventListener("blur", () => !box.open && clear());
  }
}
