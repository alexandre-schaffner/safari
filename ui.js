import { prepareAccount } from "./catalog-extra.js";
// Fields remain mounted when panels change, including the seller's in-progress edits.
const pricing = [
  [
    "Prix",
    "priceMode seasonMode season markup roleRates commission discount taxBasis tax",
  ],
  ["Frais", "feePreset feeMode fees currency feeLines"],
  [
    "Guides",
    "guide localGuides guideSingle leaders leaderMode leaderSingle focTarget focEvery forceFoc",
  ],
  [
    "Change",
    "exchangePreset fxDate fx voucher presentation usdFx usdVoucher usdPresentation",
  ],
];
const groups = {
  title: [
    [
      "Voyage",
      "title client start expectedEnd until displayClient arrival departure seller travelType series departures site source sent sentAt validUntil inquiry status locked",
    ],
    ["Voyageurs", "adults children minors single double triple quad patterns"],
    ...pricing,
    ["Texte client", "includePreset included excludePreset excluded"],
  ],
  markup: pricing,
  lastQuote: [
    [
      "Client",
      "name ref type entity language preferredCurrency group marketPreset market team teamMembers lastQuote tourCode lastTour",
    ],
    [
      "Contacts",
      "contact role phone mobile email website contacts postalName address address2 zip city country fax",
    ],
    [
      "Majorations",
      "low mid high peak shoulder commission discount seasonalTerms seriesNames",
    ],
    [
      "Compte",
      "opening balances deposit trigger notes payments useContractPayment accountLink presentationTemplate invoiceTemplate",
    ],
    ["Alertes", "alert tourAlert details"],
  ],
  supplier: [
    [
      "Contrat",
      "kind supplier name detail mealType journey parkAccess from to unit currency billCapacity capacity price sale serviceTime internal closed",
    ],
    ["Périodes", "periods"],
    [
      "Hébergement",
      "board room checkin checkout packageNights roomOptions plans childRules",
    ],
    [
      "Transport",
      "vehiclePreset vehicle pickup driverMode driverDaily emptyKm fullDay halfDay overland emptyDay dailyMinimum fuelPer100 fuelPrice",
    ],
    [
      "Conditions",
      "release releaseDates contractPaying contractFree returnName eligibility link links tiers special guarantees payments",
    ],
    [
      "Publication",
      "note publicRule included excluded hide voucherAuto contentPreset description terms",
    ],
  ],
  booking: [
    [
      "Fournisseur",
      "name kind group categoryName locationPreset place destination region country address",
    ],
    [
      "Contacts",
      "booking bookingAddress account accountAddress phone mobile email website contacts",
    ],
    ["Descriptif", "description"],
  ],
};

function createTabs(form, container, layout, fields) {
  const tabs = document.createElement("div");
  tabs.className = "form-tabs";
  tabs.setAttribute("role", "tablist");
  tabs.setAttribute("aria-label", "Rubriques");
  const entries = [];
  const assigned = new Set();
  for (const [label, keys] of layout) {
    const subset = keys
      .split(" ")
      .map((key) => fields.get(key))
      .filter(Boolean);
    if (!subset.length) continue;
    const button = document.createElement("button");
    button.type = "button";
    button.id = "form-tab-" + entries.length;
    button.textContent = label;
    button.setAttribute("role", "tab");
    const panel = document.createElement("div");
    panel.id = "form-panel-" + entries.length;
    panel.className = "form-panel";
    panel.setAttribute("role", "tabpanel");
    panel.setAttribute("aria-labelledby", button.id);
    button.setAttribute("aria-controls", panel.id);
    subset.forEach((node) => assigned.add(node));
    panel.append(...subset);
    if (subset.length === 1 && subset[0].matches("details"))
      subset[0].open = true;
    button.onclick = () => activate(button);
    tabs.append(button);
    entries.push({ panel, button });
  }
  for (const node of fields.values()) {
    if (!assigned.has(node)) entries[0].panel.append(node);
  }
  container.append(...entries.map((entry) => entry.panel));
  container.before(tabs);
  form.classList.add("tabbed");
  const vertical = matchMedia("(min-width: 760px)");
  function orientation() {
    tabs.setAttribute(
      "aria-orientation",
      vertical.matches ? "vertical" : "horizontal",
    );
  }
  orientation();
  const resize = new ResizeObserver(orientation);
  resize.observe(tabs);
  form
    .closest("dialog")
    .addEventListener("close", () => resize.disconnect(), { once: true });
  function activate(selected) {
    for (const { panel, button } of entries) {
      const active = selected === button;
      panel.hidden = !active;
      button.setAttribute("aria-selected", active);
      button.tabIndex = active ? 0 : -1;
    }
    container.scrollTop = 0;
    selected.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
  tabs.onkeydown = (event) => {
    const available = entries.map((x) => x.button).filter((x) => !x.hidden);
    const i = available.indexOf(event.target),
      n = available.length;
    const target = {
      ArrowRight: (i + 1) % n,
      ArrowDown: (i + 1) % n,
      ArrowLeft: (i + n - 1) % n,
      ArrowUp: (i + n - 1) % n,
      Home: 0,
      End: n - 1,
    }[event.key];
    if (target == null) return;
    event.preventDefault();
    activate(available[target]);
    available[target].focus();
  };
  activate(entries[0].button);
}

function watchRows(details) {
  const summary = details.querySelector("summary");
  const rows = details.querySelector('[id^="rows"]');
  if (!rows || !summary) return;
  const label = summary.textContent.replace(/ · [0-9]+$/, "");
  function update() {
    summary.textContent = label;
    const count = document.createElement("span");
    count.textContent = String(rows.children.length);
    count.className = "active-count";
    count.hidden = !rows.children.length;
    summary.append(count);
  }
  update();
  new MutationObserver(update).observe(rows, { childList: true });
}

export function revealField(field) {
  if (!field) return;
  const panel = field.closest(".form-panel");
  if (panel?.hidden) {
    const tab = document.getElementById(panel.getAttribute("aria-labelledby"));
    tab.hidden = false;
    tab.click();
  }
  for (
    let parent = field.parentElement;
    parent;
    parent = parent.parentElement
  ) {
    if (parent.matches("details, label")) parent.hidden = false;
    if (parent.matches("details")) parent.open = true;
  }
  field.focus({ preventScroll: true });
  field.scrollIntoView({ block: "center", inline: "nearest" });
}

function validate(form) {
  let first = null;
  form.addEventListener(
    "invalid",
    (event) => {
      event.preventDefault();
      const field = event.target;
      const label = field.closest("label");
      if (label) {
        const error =
          label.querySelector(".field-error") ||
          document.createElement("small");
        error.id = "error-" + field.name;
        error.className = "field-error";
        error.textContent = field.validity.valueMissing
          ? "Complétez ce champ."
          : field.validity.rangeUnderflow
            ? "Minimum autorisé · " + field.min
            : field.validity.rangeOverflow
              ? "Maximum autorisé · " + field.max
              : field.validity.badInput
                ? "Saisissez un nombre."
                : field.validity.stepMismatch
                  ? "Utilisez un multiple de " + field.step + "."
                  : field.validationMessage;
        label.append(error);
        field.setAttribute("aria-invalid", "true");
        field.setAttribute("aria-describedby", error.id);
      }
      if (!first) {
        first = field;
        requestAnimationFrame(() => {
          if (first.isConnected) revealField(first);
          first = null;
        });
      }
    },
    true,
  );
  function reset({ target }) {
    if (!target.hasAttribute("aria-invalid")) return;
    target.removeAttribute("aria-invalid");
    target.removeAttribute("aria-describedby");
    target.closest("label")?.querySelector(".field-error")?.remove();
  }
  form.addEventListener("input", reset);
  form.addEventListener("change", reset);
  form.addEventListener("keydown", (event) => {
    if (
      event.key !== "Enter" ||
      event.isComposing ||
      event.defaultPrevented ||
      (!event.ctrlKey && !event.metaKey)
    )
      return;
    event.preventDefault();
    const submit = form.querySelector("footer .primary");
    if (
      !event.repeat &&
      submit?.type === "submit" &&
      !submit.disabled &&
      submit.getClientRects().length
    )
      form.requestSubmit(submit);
  });
}

// Disclosure only changes the layout. Inputs retain their original labels and values.
function advanced(fields, title, keys, open = false) {
  const nodes = keys
    .split(" ")
    .map((k) => fields.get(k))
    .filter(Boolean);
  if (!nodes.length) return;
  const details = document.createElement("details");
  details.className = "full advanced";
  details.open = open;
  const summary = document.createElement("summary");
  summary.textContent = title;
  const inner = document.createElement("div");
  inner.className = "advanced-fields";
  nodes[0].before(details);
  inner.append(...nodes);
  details.append(summary, inner);
}

function contractLayout(form, fields) {
  form.classList.add("quote-flow", "contract-flow");
  const f = form.elements;
  fields.get("kind").classList.add("principal", "full");
  fields.get("price").classList.add("full");
  fields.get("supplier").classList.add("full");
  fields.get("sale").classList.add("full");
  const unitHint = document.createElement("small");
  unitHint.className = "full unit-hint";
  unitHint.textContent =
    "L’unité ou la devise a changé. Vérifiez les montants, aucune conversion automatique.";
  fields.get("price").before(unitHint);
  const oldUnit = f.unit.value,
    oldCurrency = f.currency.value;
  const oldPrice = +f.price.value;
  const activeContract = !!f.namedItem("name").value;

  const badges = [];
  function options(title, keys, initial = false) {
    advanced(fields, title, keys, initial);
    const names = keys.split(" ");
    const summary = fields
      .get(names[0])
      .closest("details")
      .querySelector("summary");
    const flag = document.createElement("span");
    flag.className = "active-count";
    summary.append(flag);
    badges.push(() => {
      const active = names.filter((key) => {
        const el = f.namedItem(key);
        if (el.disabled || el.closest("label").hidden) return false;
        return el.type === "number"
          ? +el.value > 0
          : !["", "Non", "none"].includes(el.value);
      });
      flag.hidden = !active.length;
      flag.textContent =
        active.length === 1 ? "Renseigné" : String(active.length);
    });
  }
  options("Prix de vente", "sale", +f.sale.value > 0);
  options(
    "Organisation et suivi",
    "serviceTime internal closed",
    f.closed.value === "Oui",
  );
  options("Conditions de séjour", "packageNights checkin checkout");
  options("Carburant et minimum", "dailyMinimum fuelPer100 fuelPrice");
  options(
    "Journées et trajets à vide",
    "fullDay halfDay overland emptyDay emptyKm",
  );
  options("Gratuités", "contractPaying contractFree");
  options("Textes du devis", "publicRule included excluded terms");
  options("Itinéraire et voucher", "hide voucherAuto");
  const recap = document.createElement("div");
  recap.className = "quote-preview";
  const caption = document.createElement("span");
  caption.className = "before";
  caption.textContent = "Base nette";
  const amount = document.createElement("strong");
  recap.append(caption, amount);
  form.querySelector("footer").prepend(recap);
  const number = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 6 });
  function refresh() {
    for (const update of badges) update();
    unitHint.hidden = !(
      activeContract &&
      oldPrice &&
      (oldUnit !== f.unit.value || oldCurrency !== f.currency.value)
    );
    const unit = f.unit.value.toLowerCase();
    amount.textContent =
      f.price.value && f.price.validity.valid
        ? number.format(f.price.valueAsNumber) +
          " " +
          f.currency.value +
          " / " +
          unit
        : "À renseigner";
  }
  form.addEventListener("input", refresh);
  form.addEventListener("contractsync", refresh);
  queueMicrotask(refresh);
}

// Disabled inputs retain the seller's in-progress edits when switching back.
// Only the effective branch is copied into the pricing proposal.
export function quoteRelevance(q) {
  const net = q.priceMode !== "Vente";
  const guide = q.guide !== "Sans guide";
  const free = q.focTarget !== "Aucune";
  return {
    until: q.flexible,
    expectedEnd: !q.flexible,
    seasonMode: net,
    markup: net && q.seasonMode !== "Prorata",
    localGuides: guide,
    guideSingle: guide && +q.localGuides > 0,
    leaderSingle: +q.leaders > 0,
    leaderMode: +q.leaders > 0,
    focEvery: free,
    forceFoc: free && q.focTarget !== "Voyageur" && +q.focEvery > 0,
    tax: q.taxBasis !== "Aucune",
  };
}

export function normalizeQuoteDraft(form, draft) {
  if (!form.elements.namedItem("priceMode")) return;
  const get = (key) => form.elements.namedItem(key);
  for (const key of ["until", "expectedEnd"])
    if (get(key)?.disabled) draft[key] = "";
  // These two values affect validation even when their selectors are hidden.
  if (get("focEvery").disabled) draft.focEvery = 0;
  if (get("leaderMode").disabled) draft.leaderMode = "Effectif saisi";
  if (get("seasonMode").disabled) draft.seasonMode = "Unique";
  // A new quote has no stored defaults to fall back to.
  for (const key of ["markup", "localGuides", "tax"]) {
    const field = get(key);
    if (
      field.disabled &&
      (key !== "localGuides" || Number.isInteger(field.valueAsNumber)) &&
      Number.isFinite(field.valueAsNumber) &&
      field.valueAsNumber >= +field.min &&
      field.valueAsNumber <= +field.max
    )
      draft[key] = field.valueAsNumber;
    draft[key] ??= 0;
  }
  for (const key of ["departures", "patterns"]) {
    for (const row of draft[key] || []) {
      if (
        row.childMode !== "Autre répartition" &&
        (!Number.isInteger(row.fullChildren) ||
          row.fullChildren < 0 ||
          row.fullChildren > 999)
      )
        row.fullChildren = 0;
    }
  }
}

function quoteFields(form, fields) {
  form.classList.add("quote-flow");
  const input = (key) => form.elements.namedItem(key);
  const value = (key) => input(key)?.value;
  const length = (key) =>
    fields.get(key)?.querySelector('[id^="rows"]')?.childElementCount || 0;
  const rooms = ["single", "double", "triple", "quad"];
  const roomTotal = () =>
    rooms.reduce((sum, key) => sum + (+value(key) || 0), 0);
  const children = () => (+value("children") || 0) + length("minors");
  const badges = [];
  function badge(key, read) {
    const summary = fields
      .get(key)
      ?.closest("details")
      ?.querySelector("summary");
    if (!summary) return;
    const tag = document.createElement("span");
    tag.className = "active-count";
    summary.append(tag);
    badges.push(() => {
      tag.textContent = read() || "";
      tag.hidden = !tag.textContent;
    });
  }
  // bindFinance forces the unique rate when switching to sale. Restore
  // the previous choice if the user goes back to net during the same edit.
  let previousBase = value("priceMode");
  let previousMethod = value("seasonMode");
  input("priceMode").addEventListener("change", () => {
    if (previousBase === "Vente" && value("priceMode") === "Net")
      input("seasonMode").value = previousMethod;
    previousBase = value("priceMode");
  });
  input("seasonMode").addEventListener("change", () => {
    previousMethod = value("seasonMode");
  });
  let mode;
  if (fields.has("title")) {
    const dateChoice = document.createElement("label");
    dateChoice.textContent = "Dates";
    mode = document.createElement("select");
    mode.name = "dateMode";
    mode.add(new Option("Départ fixe", "fixed"));
    mode.add(new Option("Plage de départs", "flexible"));
    mode.value = value("until") ? "flexible" : "fixed";
    dateChoice.append(mode);
    const until = fields.get("until");
    until.firstChild.textContent = "Dernier départ possible";
    input("until").required = true;
    fields.get("expectedEnd").firstChild.textContent = "Retour prévu";
    fields.get("leaders").firstChild.textContent = "Accompagnateurs à loger";
    fields.get("start").before(dateChoice);
    advanced(fields, "Enfants", "children minors", children() > 0);
    advanced(fields, "Chambres", rooms.join(" "), roomTotal() > 0);
    advanced(
      fields,
      "Nom sur le devis et points de passage",
      "displayClient arrival departure",
    );
    badge("children", children);
    badge("single", () => roomTotal() || "Auto");
    badge(
      "displayClient",
      () => ["displayClient", "arrival", "departure"].filter(value).length,
    );
    badge(
      "seller",
      () =>
        [
          value("seller"),
          value("site"),
          value("source"),
          value("validUntil"),
          value("status") !== "Brouillon",
          value("series"),
          value("travelType") !== "Individuel",
          value("locked") === "Oui",
          value("inquiry") === "Oui",
          value("sent") === "Oui",
        ].filter(Boolean).length,
    );
  }
  for (const key of ["title", "adults", "markup", "fees", "fx", "guide"])
    fields.get(key)?.classList.add("principal", "full");
  advanced(fields, "Cours de présentation et voucher", "presentation voucher");
  badge(
    "commission",
    () =>
      [
        +value("commission"),
        +value("discount"),
        value("taxBasis") !== "Aucune" && +value("tax"),
      ].filter(Boolean).length,
  );
  badge("usdFx", () => (+value("usdFx") ? "USD" : ""));
  badge(
    "focTarget",
    () => value("focTarget") !== "Aucune" && value("focTarget"),
  );
  function update() {
    const q = { flexible: mode?.value === "flexible" };
    for (const k of [
      "guide",
      "localGuides",
      "leaders",
      "focTarget",
      "focEvery",
      "priceMode",
      "seasonMode",
      "taxBasis",
    ])
      q[k] = value(k);
    for (const [key, visible] of Object.entries(quoteRelevance(q))) {
      if (!fields.has(key)) continue;
      fields.get(key).hidden = !visible;
      input(key).disabled = !visible;
    }
    // Existing overrides must be explicitly removed before using selling rates.
    fields.get("roleRates").hidden =
      q.priceMode === "Vente" && !length("roleRates");
    for (const refresh of badges) refresh();
  }
  function updateParty(row) {
    const select = row.querySelector('[name$="_childMode"]');
    if (!select) return;
    for (const key of ["fullChildren", "sharedAges", "ownAges"]) {
      const field = row.querySelector('[name$="_' + key + '"]');
      field.disabled = select.value !== "Autre répartition";
      field.closest("label").hidden = field.disabled;
    }
  }
  for (const key of ["patterns", "departures", "minors", "roleRates"]) {
    const rows = fields.get(key)?.querySelector('[id^="rows"]');
    if (!rows) continue;
    rows.querySelectorAll(".subrow").forEach(updateParty);
    new MutationObserver((changes) => {
      for (const change of changes) change.addedNodes.forEach(updateParty);
      update();
    }).observe(rows, { childList: true });
  }
  form.addEventListener("change", ({ target }) => {
    if (target.name?.endsWith("_childMode"))
      updateParty(target.closest(".subrow"));
    update();
  });
  form.addEventListener("input", update);
  update();
  queueMicrotask(update); // Initial client-specific terms and exchange presets.
}

export function enhanceForm(form) {
  const container = form.querySelector(":scope > .fields");
  if (!container) return;
  form.classList.add("editor-form");
  const fields = new Map();
  for (const node of container.children) {
    const rows = node.querySelector('[id^="rows"]');
    const key = rows ? rows.id.slice(4) : node.querySelector("[name]")?.name;
    if (key) fields.set(key, node);
    if (rows) watchRows(node);
    if (
      node.querySelector("input[required]:not([type=number])") &&
      node.matches("label")
    ) {
      const mark = document.createElement("span");
      mark.className = "required-mark";
      mark.setAttribute("aria-hidden", "true");
      mark.textContent = " *";
      const caption = document.createElement("span");
      node.prepend(caption);
      caption.append(node.childNodes[1], mark);
    }
  }
  const header = form.querySelector("h2");
  if (header) {
    header.id = "form-heading";
    form.closest("dialog")?.setAttribute("aria-labelledby", header.id);
  }
  const output = form.querySelector("output");
  if (output) output.setAttribute("role", "alert");
  const match = Object.keys(groups).find((key) => fields.has(key));
  const f = form.elements;
  if (match) {
    createTabs(form, container, groups[match], fields);
    const hint = form.querySelector(":scope > p:not(#note)");
    const currency = fields.get("exchangePreset");
    if (hint && currency) currency.parentElement.append(hint);
    advanced(
      fields,
      "Numérotation des dossiers",
      "lastQuote tourCode lastTour",
    );
    advanced(
      fields,
      "Suivi commercial",
      "seller travelType series site source sent sentAt validUntil inquiry status locked",
    );
    advanced(
      fields,
      fields.has("tax") ? "Commission, remise et taxe" : "Commission et remise",
      "commission discount taxBasis tax",
      !!(+f.commission?.value || +f.discount?.value || +f.tax?.value),
    );
    advanced(
      fields,
      "Cours en dollars",
      "usdFx usdVoucher usdPresentation",
      !!+f.usdFx?.value,
    );
    advanced(
      fields,
      "Gratuités d’hébergement",
      "focTarget focEvery forceFoc",
      !!f.focTarget && f.focTarget.value !== "Aucune",
    );

    if (fields.has("priceMode")) quoteFields(form, fields);
    if (match === "supplier") contractLayout(form, fields);
    if (match === "booking" || match === "lastQuote")
      prepareAccount(form, fields);
  }
  if (fields.has("manual") && fields.has("manualCost")) {
    form.classList.add("service-form");
    advanced(
      fields,
      "Majoration de la prestation",
      "customMarkup lineMarkup",
      f.customMarkup.value === "Oui",
    );
    function markupToggle() {
      fields.get("lineMarkup").hidden = f.customMarkup.value !== "Oui";
    }
    f.customMarkup.addEventListener("change", markupToggle);
    markupToggle();
    const note = form.querySelector("#note");
    if (note) fields.get("id").after(note);
    fields.get("vehicleDays").before(fields.get("span"));
    container.append(
      fields.get("text"),
      fields.get("manual"),
      fields.get("manualCost"),
    );
    advanced(
      fields,
      "Horaires et lieux de prise en charge",
      "pickup dropoff time dropTime",
      !!(f.pickup.value || f.dropoff.value || f.time.value || f.dropTime.value),
    );
    advanced(
      fields,
      "Coût manuel",
      "manual manualCost",
      f.manual.value === "Oui",
    );
    const toggle = () => {
      f.manualCost.disabled = f.manual.value !== "Oui";
      fields.get("manualCost").hidden = f.manualCost.disabled;
    };
    f.manual.addEventListener("change", toggle);
    toggle();
  }
  validate(form);
  const initial = (
    match === "supplier" ? ["kind"] : ["title", "name", "id", "markup"]
  )
    .map((k) => f.namedItem(k))
    .find((el) => el && !el.closest("[hidden],details:not([open])"));
  if (initial) initial.autofocus = true;
}
