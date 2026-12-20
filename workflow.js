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
    series: "Série",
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
    group: "Groupe / chaîne",
    kind: "Catégorie",
    country: "Pays",
    region: "Région",
    place: "Localité",
  },
  contracts: {
    group: "Groupe / chaîne",
    supplier: "Fournisseur",
    kind: "Catégorie",
    status: "État",
    currency: "Devise",
    validFrom: "Validité du",
    validTo: "Au",
  },
};
const localDate = (value) => new Date(value).toLocaleDateString("sv-SE");
const ranges = {
  dateFrom: (row, value) => row.date >= value,
  dateTo: (row, value) => row.date <= value,
  startFrom: (row, value) => (row.until || row.start) >= value,
  startTo: (row, value) => row.start <= value,
  validFrom: (row, value) => row.to >= value,
  validTo: (row, value) => row.from <= value,
};
function entries(section, db) {
  if (section === "quotes") {
    const map = new Map();
    for (const { code, created, data } of db.versions) {
      if (!map.has(code))
        map.set(code, {
          ...data,
          client: data.customer.name,
          country: data.customer.country,
          sent: data.sent || (data.status === "Envoyé" ? "Oui" : "Non"),
          locked: data.locked || "Non",
          status: data.status || "Brouillon",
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
        ...row,
        supplier: supplier?.name,
        group: supplier?.group,
        status: row.closed === "Oui" ? "Fermé" : "Ouvert",
      };
    });
  }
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
          row.email,
          row.phone,
          row.ref,
        ].join(" "),
      );
      return { row, element, text };
    },
  );
  const previous = saved.get(section) || {};
  const panel = node("details");
  panel.open = !!previous.expanded;
  panel.ontoggle = () => {
    if (panel.isConnected) remember();
  };
  const title = node("summary", "Filtres");
  const controls = node("div");
  controls.style.cssText =
    "display:grid;grid-template-columns:repeat(auto-fit,minmax(min(158px,100%),1fr));gap:12px;padding:12px 0";
  const inputs = new Map();
  for (const [key, name] of Object.entries(fields[section])) {
    const label = node("label", name);
    const input = node(ranges[key] ? "input" : "select");
    if (ranges[key]) {
      input.type = "date";
      input.value = previous[key] || "";
      input.setAttribute(
        "aria-label",
        key.endsWith("To")
          ? fields[section][key.replace(/To$/, "From")].replace(/ du$/, " au")
          : name,
      );
    } else {
      const values = [...new Set(rows.map((r) => r[key]).filter(Boolean))].sort(
        (a, b) => a.localeCompare(b, "fr"),
      );
      if (!values.length) continue;
      input.add(new Option("Tous", ""));
      for (const value of values) input.add(new Option(value, value));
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
    for (const el of inputs.values()) el.value = "";
    for (const box of controls.querySelectorAll('input[type="search"]'))
      box.value = "";
    apply();
    search.focus();
  });
  const footer = node("div", null, "bar");
  footer.append(status, reset);
  panel.append(title, controls, footer);
  directory.before(panel);
  search.value = previous.query || "";
  function remember() {
    const state = { expanded: panel.open, query: search.value };
    for (const [key, el] of inputs) state[key] = el.value;
    saved.set(section, state);
  }
  function apply() {
    const active = [...inputs].filter(([, el]) => el.value);
    const words = terms(search.value);
    const badRange = ["date", "start", "valid"].some((key) => {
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
        active.every(([key, el]) =>
          key === "startFrom" || key === "startTo"
            ? true
            : ranges[key]
              ? ranges[key](row, el.value)
              : row[key] === el.value,
        );
      element.hidden = !visible;
      if (visible) count++;
    }
    const filtered = active.length || words.length;
    title.textContent = active.length
      ? "Filtres · " + active.length
      : "Filtres";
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

// The native select remains authoritative. Search never changes its value until
// the person explicitly picks a match, so contract alerts use the normal path.
let sequence = 0;
export function enhanceSelectors(form) {
  for (const select of form.querySelectorAll("select")) {
    const label = select.closest("label");
    if (
      !label ||
      select.options.length < 10 ||
      select.name === "kind" ||
      select.dataset.searchable
    )
      continue;
    select.dataset.searchable = "true";
    const name = label.firstChild.textContent.trim();
    const options = Array.from(select.options, (o) => ({
      option: o,
      text: fold(o.text),
    }));
    const search = node("input");
    search.type = "search";
    search.autocomplete = "off";
    search.placeholder = "Rechercher…";
    search.setAttribute("aria-label", "Rechercher · " + name);
    const choices = node("div");
    choices.id = "options-" + ++sequence;
    choices.setAttribute("role", "listbox");
    choices.setAttribute("aria-label", name);
    choices.hidden = true;
    search.setAttribute("role", "combobox");
    search.setAttribute("aria-controls", choices.id);
    search.setAttribute("aria-autocomplete", "list");
    search.setAttribute("aria-expanded", "false");
    const wrapper = node("div");
    wrapper.style.cssText =
      "display:grid;gap:4px;min-width:0;align-content:start";
    if (label.classList.contains("full") || select.name === "id")
      wrapper.style.gridColumn = "1 / -1";
    label.before(wrapper);
    wrapper.append(label, search, choices);
    let visible = [],
      index = -1;
    if (form.classList.contains("editor-form")) {
      wrapper.className = "picker";
      const toggle = node("button", "Rechercher");
      toggle.type = "button";
      toggle.className = "picker-toggle";
      toggle.setAttribute("aria-label", "Rechercher · " + name);
      search.id = choices.id + "-query";
      toggle.setAttribute("aria-controls", search.id);
      function expand(open) {
        search.hidden = !open;
        toggle.setAttribute("aria-expanded", String(open));
        toggle.textContent = open ? "Fermer" : "Rechercher";
        if (open) search.focus();
        else {
          hide();
          search.value = "";
        }
      }
      wrapper.append(toggle);
      toggle.onclick = () => expand(search.hidden);
      select.addEventListener("change", () => expand(false));
      search.addEventListener("keydown", (e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          expand(false);
          toggle.focus();
        }
      });
      expand(false);
    }

    function hide() {
      choices.hidden = true;
      search.setAttribute("aria-expanded", "false");
      search.removeAttribute("aria-activedescendant");
      index = -1;
    }
    function choose(i) {
      if (!visible[i] || select.disabled) return;
      select.value = visible[i].option.value;
      hide();
      search.value = "";
      select.dispatchEvent(new Event("input", { bubbles: true }));
      select.dispatchEvent(new Event("change", { bubbles: true }));
      select.focus();
    }
    function highlight(i) {
      index = i;
      Array.from(choices.children).forEach((el, j) => {
        el.setAttribute("aria-selected", String(i === j));
        el.style.background = i === j ? "var(--pale)" : "";
      });
      search.setAttribute("aria-activedescendant", choices.id + "-" + i);
    }
    function show() {
      const words = terms(search.value);
      if (!words.length || select.disabled) return hide();
      visible = options
        .filter((x) => !x.option.disabled && matches(x.text, words))
        .slice(0, 6);
      choices.replaceChildren();
      index = -1;
      for (const [i, x] of visible.entries()) {
        const item = node("div", x.option.text);
        item.style.cssText =
          "padding:6px;cursor:pointer;overflow-wrap:anywhere;font-size:13px";
        item.id = choices.id + "-" + i;
        item.setAttribute("role", "option");
        item.onpointerdown = (e) => e.preventDefault();
        item.onclick = () => choose(i);
        item.onmouseenter = () => highlight(i);
        choices.append(item);
      }
      if (!visible.length) choices.append(node("small", "Aucun résultat"));
      choices.hidden = false;
      search.setAttribute("aria-expanded", "true");
      if (visible.length) highlight(0);
    }
    search.oninput = show;
    search.onfocus = show;
    search.onblur = () => {
      hide();
      search.value = "";
    };
    search.onkeydown = (e) => {
      if (e.key === "Escape" && !choices.hidden) {
        e.preventDefault();
        hide();
        search.value = "";
      }
      if (e.key === "Enter") {
        e.preventDefault();
        if (!choices.hidden) choose(index);
      }
      if (
        !choices.hidden &&
        visible.length &&
        ["ArrowUp", "ArrowDown"].includes(e.key)
      ) {
        e.preventDefault();
        highlight(
          (index + (e.key === "ArrowUp" ? -1 : 1) + visible.length) %
            visible.length,
        );
      }
    };
    select.addEventListener("change", () => {
      hide();
      search.value = "";
    });
  }
}
