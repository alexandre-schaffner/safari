const trips = ["Vol", "Transfert", "Charter"];
const grouped = ["Charter", "Transfert", "Excursion", "Transport"];
export function contractFields({ select, int, num, area, collection, yes }) {
  return {
    publicRule: area("Règle affichée au client"),
    included: area("Inclus dans la prestation"),
    excluded: area("Non inclus dans la prestation"),
    contractPaying: int("Voyageurs payants par tranche · 0 = inactif"),
    contractFree: int("Voyageurs offerts par tranche"),
    releaseDates: collection("Délais de rétrocession par période", {
      from: ["Du", "date"],
      to: ["Au", "date"],
      days: int("Jours avant le service"),
    }),
    roomOptions: collection("Configurations de chambre", {
      label: "Nom public",
      capacity: int("Capacité par chambre", 1),
      note: "Note interne",
    }),
    packageNights: int("Forfait · nuits requises (0 = libre)", 0, 365),
    driverMode: select("Conduite", [
      "Non précisée",
      "Chauffeur inclus",
      "Sans chauffeur",
      "Chauffeur en supplément",
    ]),
    driverDaily: num("Chauffeur / véhicule / jour"),
    mixed: yes("Mixte · ajouter les kilomètres à la base journalière"),
    kmRate: num("Tarif par km"),
    returnDay: num("Retour à vide / jour"),
    returnDriver: num("Chauffeur retour / jour"),
    emptyKm: num("Kilomètre à vide"),
    mealType: select("Repas", [
      "Non précisé",
      "Petit déjeuner",
      "Déjeuner",
      "Dîner",
      "Demi-pension",
      "Pension complète",
      "Autre",
    ]),
    journey: select("Trajet", ["Non précisé", "Aller simple", "Aller-retour"]),
    parkAccess: select("Tarif d’entrée", [
      "Tous",
      "Citoyen",
      "Résident",
      "Non-résident",
      "Étudiant",
    ]),
    serviceTime: "Heure du service",
    billCapacity: yes("Facturer un forfait par groupe de places"),
  };
}
export function serviceFields({ select, int, line }) {
  return {
    roomChoice: select("Configuration de chambre", [
      ["", "Standard"],
      ...(line?.roomChoice ? [line.roomChoice] : []),
    ]),
    direction: select("Libellé du trajet", ["Aller", "Retour"]),
    emptyDistance: int("Km à vide supplémentaires par véhicule", 0, 100000),
    includeDriver: select("Ajouter le chauffeur", ["Non", "Oui"]),
    paxBilled: int("Entrées facturées · 0 = tout le groupe"),
  };
}
function visible(fields, k, show) {
  const el = fields.namedItem(k);
  if (el) el.closest("label").hidden = !show;
}
const person = "Personne",
  night = "Personne / nuit",
  day = "Jour",
  trip = "Forfait",
  km = "Kilomètre",
  car = "Véhicule / jour";
const byRoad = [km, car];
const categories = {
  Hébergement: [night, "Chambre", trip, person, day],
  Transport: [km, car, trip, person, day],
  Transfert: [trip, person, km, car, day],
  Parc: [person, trip, day],
  Excursion: [person, trip, day, km, car],
  Guide: [day, trip, person],
  Repas: [person, trip],
  Vol: [person, trip],
  Charter: [trip, person, day],
  Autre: [trip, person, day, night, car, km, "Chambre"],
};
const details = {
  Hébergement: "Chambre et pension",
  Transport: "Trajet ou véhicule",
  Transfert: "Trajet",
  Parc: "Entrée et accès",
  Excursion: "Activité",
  Guide: "Mission et langue",
  Repas: "Menu ou formule",
  Vol: "Vol et itinéraire",
  Charter: "Appareil et trajet",
  Autre: "Détail public",
};
const extras = [
  "singleRate",
  "driver",
  "leader",
  "localGuide",
  "tripleRate",
  "quadRate",
];
const defaults = {
  mealType: "Non précisé",
  journey: "Non précisé",
  returnName: "",
  parkAccess: "Tous",
  board: "Non précisée",
  checkin: "",
  checkout: "",
  room: "",
  packageNights: 0,
  roomOptions: [],
  plans: [],
  childRules: [],
  vehiclePreset: "none",
  vehicle: "",
  pickup: "",
  billCapacity: "Non",
  capacity: 1,
  driverMode: "Non précisée",
  driverDaily: 0,
  mixed: "Non",
  kmRate: 0,
  returnDay: 0,
  returnDriver: 0,
  emptyKm: 0,
  fullDay: 0,
  halfDay: 0,
  overland: 0,
  emptyDay: 0,
  dailyMinimum: 0,
  fuelPer100: 0,
  fuelPrice: 0,
  contractPaying: 0,
  contractFree: 0,
};
export function contractContext(r) {
  const { kind, unit } = r;
  const hotel = kind === "Hébergement",
    nightly = hotel && unit === night;
  const transport = byRoad.includes(unit),
    road = transport || ["Transfert", "Transport"].includes(kind);
  const group = grouped.includes(kind) && unit === trip;
  const allowed = [...(categories[kind] || categories.Autre)];
  const active = {
    mealType: kind === "Repas",
    journey: trips.includes(kind),
    returnName: trips.includes(kind),
    parkAccess: kind === "Parc",
    board: hotel,
    checkin: hotel,
    checkout: hotel,
    room: hotel,
    roomOptions: hotel,
    packageNights: hotel,
    plans: nightly,
    childRules: nightly,
    vehiclePreset: road,
    vehicle: road,
    pickup: road,
    billCapacity: group,
    capacity:
      transport || unit === "Chambre" || (group && r.billCapacity === "Oui"),
    driverMode: transport,
    driverDaily: transport && r.driverMode === "Chauffeur en supplément",
    mixed: unit === car,
    kmRate: unit === car && r.mixed === "Oui",
    returnDay: transport,
    returnDriver: transport,
    emptyKm: transport,
    fullDay: unit === car,
    halfDay: unit === car,
    overland: unit === car,
    emptyDay: unit === car,
    dailyMinimum: transport,
    fuelPer100: transport,
    fuelPrice: transport,
    contractPaying: unit === person || nightly,
    contractFree: unit === person || nightly,
  };
  return { active, allowed, nightly };
}

// Projection operates on a copy. Controls retain their values while the seller explores another category.
export function projectContract(r) {
  const { active, nightly } = contractContext(r);
  const next = { ...r };
  for (const [k, value] of Object.entries(defaults))
    if (!active[k]) next[k] = Array.isArray(value) ? [] : value;
  next.periods = (r.periods || []).map((row) => {
    const p = { ...row };
    if (!nightly) {
      p.plan = "Toutes";
      p.useExtras = "Non";
    }
    if (p.useExtras !== "Oui") for (const key of extras) p[key] = 0;
    return p;
  });
  next.childRules = (next.childRules || []).map((row) =>
    row.method === "Gratuit" ? { ...row, value: 0 } : row,
  );
  return next;
}
export function normalizeContract(form, draft) {
  if (!form.elements.namedItem("driverMode")) return;
  Object.assign(draft, projectContract(draft));
}
export function removedSettings(original, choices) {
  if (!original.kind) return [];
  const { active, nightly } = contractContext(choices);
  const initial = contractContext(original);
  const keys = Object.keys(defaults).filter((key) => {
    const value = original[key];
    // Older catalogues store a default capacity on every rate, even where it has no effect.
    if (key === "capacity" && !initial.active.capacity) return false;
    return (
      !active[key] &&
      (Array.isArray(value) ? value.length : !!value && value !== defaults[key])
    );
  });
  if (
    !nightly &&
    (original.periods || []).some(
      (p) => (p.plan && p.plan !== "Toutes") || p.useExtras === "Oui",
    )
  )
    keys.push("periods");
  return keys;
}
export function setupContract(form, original = {}, suppliers = []) {
  const f = form.elements;
  if (!f.driverMode) return;
  setupGroupGenerator(form);
  if (!original.kind) {
    // A provider can have several activities. Never replace an explicit choice.
    let edited = false;
    form.addEventListener("input", (e) => {
      if (e.target.name && e.target !== f.supplier) edited = true;
    });
    f.kind.addEventListener("change", () => {
      edited = true;
    });
    f.supplier.addEventListener("change", () => {
      if (edited) return;
      const suggested = suppliers.find((s) => s.id === f.supplier.value)?.kind;
      if (Object.hasOwn(categories, suggested)) f.kind.value = suggested;
    });
  }
  const label = (k) => f.namedItem(k).closest("label");
  const collection = (k) => form.querySelector("#rows" + k)?.closest("details");
  const tab = (k) =>
    document.getElementById(
      label(k).closest(".form-panel").getAttribute("aria-labelledby"),
    );
  const labelText = (el, text) => {
    const node = el.firstChild;
    const caption = node.nodeType === 3 ? node : node.firstChild;
    if (caption?.nodeType === 3) caption.textContent = text;
  };
  const names = Object.fromEntries(
    Object.keys(defaults)
      .concat("periods")
      .map((k) => [
        k,
        collection(k)
          ?.querySelector("summary")
          .firstChild.textContent.split(" · ")[0] ||
          label(k).firstChild.textContent,
      ]),
  );
  const notice = document.createElement("label");
  notice.className = "full contract-notice";

  const accept = document.createElement("input");
  accept.type = "checkbox";

  accept.name = "confirmRemoval";
  const message = document.createElement("span");
  notice.append(accept, message);
  label("currency").after(notice);
  const choices = new Map();
  const capacities = new Map();
  let capacityContext;
  let current,
    previous = "";
  function switchUnit() {
    const kind = f.kind.value;
    if (current === kind) return;
    if (current) choices.set(current, f.unit.value);
    const options = contractContext({ kind }).allowed;
    // Keep an old contract editable even if it uses an atypical unit.
    if (
      original.kind === kind &&
      original.unit &&
      !options.includes(original.unit)
    )
      options.push(original.unit);
    f.unit.replaceChildren(...options.map((x) => new Option(x, x)));
    f.unit.value =
      choices.get(kind) ||
      (original.kind === kind && original.unit) ||
      options[0];
    current = kind;
  }
  function syncRows() {
    const nightly = contractContext({
      kind: f.kind.value,
      unit: f.unit.value,
    }).nightly;
    for (const row of form.querySelectorAll(
      "#rowsperiods .subrow,#rowschildRules .subrow,#rowstiers .subrow",
    )) {
      const field = (k) => row.querySelector('[name$="_' + k + '"]');
      function show(k, yes) {
        const el = field(k);
        if (!el) return;
        el.closest("label").hidden = !yes;
        el.disabled = !yes;
      }
      if (field("useExtras")) {
        show("plan", nightly);
        show("useExtras", nightly);
        for (const key of extras)
          show(key, nightly && field("useExtras").value === "Oui");
      } else if (field("method")) {
        const method = field("method").value;
        const el = field("value");
        const percent = method === "Réduction %";
        show("value", method !== "Gratuit" && !row.closest("details").hidden);
        el.dataset.originalMax ??= el.max;
        el.max = percent ? "100" : (el.dataset.originalMax ?? el.max);
        labelText(
          el.closest("label"),
          percent
            ? "Réduction (%)"
            : method === "Remise unitaire"
              ? "Remise par unité"
              : "Montant fixe",
        );
      }
    }
  }
  function sync() {
    switchUnit();
    const settings = {
      kind: f.kind.value,
      unit: f.unit.value,
      mixed: f.mixed.value,
      driverMode: f.driverMode.value,
      billCapacity: f.billCapacity.value,
    };
    const { active } = contractContext(settings);
    const context = settings.unit === "Chambre" ? "room" : settings.kind;
    if (context !== capacityContext) {
      if (capacityContext) capacities.set(capacityContext, f.capacity.value);
      f.capacity.value =
        capacities.get(context) ??
        (original.kind === settings.kind ? original.capacity : undefined) ??
        (context === "room" ? 2 : 1);
      capacityContext = context;
    }
    for (const [key, show] of Object.entries(active)) {
      const group = collection(key);
      if (group) {
        group.hidden = !show;
        for (const el of group.querySelectorAll("input,select,textarea"))
          el.disabled = !show;
      } else {
        visible(f, key, show);
        f[key].disabled = !show;
      }
    }
    for (const k of ["vehiclePreset", "contentPreset"]) {
      if (f[k].options.length === 1) label(k).hidden = true;
    }
    tab("board").hidden = !active.board;
    tab("vehicle").hidden = !active.vehicle;
    labelText(label("detail"), details[settings.kind] || "Détail public");
    labelText(
      label("capacity"),
      settings.unit === "Chambre"
        ? "Places par chambre"
        : settings.unit === trip
          ? "Places par forfait"
          : "Places par véhicule",
    );
    labelText(label("price"), "Net · " + settings.unit.toLocaleLowerCase("fr"));
    labelText(
      label("serviceTime"),
      {
        Vol: "Décollage",
        Charter: "Décollage",
        Repas: "Heure du repas",
        Guide: "Rendez-vous",
        Parc: "Heure d’entrée",
        Excursion: "Rendez-vous",
      }[settings.kind] || "Heure du service",
    );
    syncRows();
    const free =
      active.contractFree &&
      (+f.contractPaying.value > 0 || +f.contractFree.value > 0);
    f.contractPaying.min = f.contractFree.min = free ? "1" : "0";

    const removed = removedSettings(original, settings);
    for (const [key, flag, off, prices] of [
      ["periods", "useExtras", "Non", extras],
      ["childRules", "method", "Gratuit", ["value"]],
    ]) {
      if (removed.includes(key)) continue;
      const rows = form.querySelectorAll("#rows" + key + " .subrow");
      if (
        Array.from(rows).some((row, i) => {
          const source = original[key]?.[i];
          return (
            source &&
            row.querySelector('[name$="_' + flag + '"]').value === off &&
            prices.some((k) => source[k] > 0)
          );
        })
      )
        removed.push(key);
    }
    const signature = JSON.stringify(removed);
    if (signature !== previous) {
      accept.checked = false;
      notice.querySelector(".field-error")?.remove();
      accept.removeAttribute("aria-invalid");
      accept.removeAttribute("aria-describedby");
      previous = signature;
      accept.disabled = notice.hidden = !removed.length;
      accept.required = !!removed.length;
      message.textContent =
        "J’accepte de retirer les réglages incompatibles à l’enregistrement · " +
        removed.map((k) => names[k]).join(", ");
    }
    form.dispatchEvent(new Event("contractsync"));
  }
  if (!f.serviceTime.value || /^\d{2}:\d{2}$/.test(f.serviceTime.value))
    f.serviceTime.type = "time";
  form.addEventListener("change", sync);
  for (const key of ["periods", "childRules", "tiers"]) {
    const rows = form.querySelector("#rows" + key);
    if (rows) new MutationObserver(syncRows).observe(rows, { childList: true });
  }
  sync();
}
export function setupService(f, r) {
  const picker = f.namedItem("id");
  const changed =
    picker.dataset.rateId && picker.dataset.rateId !== picker.value;
  picker.dataset.rateId = picker.value;
  if (changed) {
    for (const [key, value] of Object.entries({
      direction: "Aller",
      paxBilled: 0,
      includeDriver: "Non",
      emptyDistance: 0,
      roomChoice: "",
    })) {
      const field = f.namedItem(key);
      if (field) field.value = value;
    }
  }
  const choice = f.namedItem("roomChoice");
  if (choice) {
    const options = r.kind === "Hébergement" ? r.roomOptions || [] : [];
    const before = choice.value;
    choice.required = false;
    choice.replaceChildren(
      new Option(r.room || "Standard", ""),
      ...options.map(
        (x) => new Option(x.label + " · " + x.capacity + " pers.", x.label),
      ),
    );
    if (options.some((x) => x.label === before)) choice.value = before;
    visible(f, "roomChoice", !!options.length);
  }
  const transport = ["Kilomètre", "Véhicule / jour"].includes(r.unit);
  visible(f, "direction", trips.includes(r.kind) && !!r.returnName);
  visible(f, "emptyDistance", transport && r.emptyKm > 0);
  visible(
    f,
    "includeDriver",
    transport && r.driverMode === "Chauffeur en supplément",
  );
  visible(f, "paxBilled", r.kind === "Parc" && r.unit === "Personne");
}
export function serviceNote(r) {
  return [
    r.kind === "Repas" && r.mealType !== "Non précisé" && r.mealType,
    trips.includes(r.kind) && r.journey !== "Non précisé" && r.journey,
    r.kind === "Parc" && r.parkAccess,
    r.kind === "Hébergement" &&
      !!r.packageNights &&
      "Forfait de " + r.packageNights + " nuits",
    r.billCapacity === "Oui" &&
      grouped.includes(r.kind) &&
      r.unit === "Forfait" &&
      r.capacity + " places / forfait",
    r.serviceTime,
    r.publicRule,
    r.included && "Inclus · " + r.included,
    r.excluded && "Non inclus · " + r.excluded,
  ]
    .filter(Boolean)
    .join(" · ");
}
export function serviceTime(l) {
  const r = l.rate;
  const vehicle = ["Véhicule / jour", "Kilomètre"].includes(r.unit);
  const plan = r.plans?.find((x) => x.plan === (l.plan || r.board));
  return (
    (vehicle && l.time) ||
    r.serviceTime ||
    (r.kind === "Hébergement"
      ? plan?.checkin || r.checkin
      : vehicle && r.pickup) ||
    ""
  );
}
function minutes(item) {
  const match = /^(\d{1,2})[:h](\d{2})/.exec(serviceTime(item));
  return match ? Number(match[1]) * 60 + Number(match[2]) : 1440;
}
export const serviceOrder = (items) =>
  [...items].sort(
    (a, b) => (a.offset || 0) - (b.offset || 0) || minutes(a) - minutes(b),
  );
export const groupedRate = (r) =>
  r.billCapacity === "Oui" && r.unit === "Forfait" && grouped.includes(r.kind);
export function releaseDays(r, start) {
  const row = r.releaseDates?.find((x) => x.from <= start && x.to >= start);
  return row ? row.days : r.release || null;
}

// Generate bounds only. Vendors explicitly enter each negotiated price.
export function groupBounds(first, last, size) {
  if (
    ![first, last, size].every(
      (n) => Number.isInteger(n) && n >= 1 && n <= 999,
    ) ||
    first > last
  )
    throw Error(
      "Indiquez des bornes de 1 à 999 dans l’ordre croissant et une taille positive.",
    );
  if (Math.ceil((last - first + 1) / size) > 30)
    throw Error("Limitez chaque ajout à 30 paliers.");
  const rows = [];
  for (let n = first; n <= last; n += size)
    rows.push({
      minPax: n,
      maxPax: Math.min(last, n + size - 1),
      minStay: 0,
      maxStay: 365,
    });
  return rows;
}

function setupGroupGenerator(form) {
  const rows = form.querySelector("#rowstiers"),
    add = form.querySelector("#moretiers");
  if (!rows || !add) return;
  const generator = document.createElement("details");
  generator.className = "full advanced";
  generator.innerHTML =
    '<summary>Préparer des paliers de voyageurs</summary><div class="advanced-fields"><label>De<input type="number" min="1" max="999" value="1"></label><label>À<input type="number" min="1" max="999" value="10"></label><label>Voyageurs par palier<input type="number" min="1" max="999" value="2"></label><button type="button">Créer les paliers</button></div><small role="status"></small>';
  // A helper is not part of the stored contract. Only validate it on demand.
  for (const el of generator.querySelectorAll("input")) {
    el.type = "text";
    el.inputMode = "numeric";
  }
  const status = generator.querySelector("small");
  const [first, last, size] = generator.querySelectorAll("input");
  function preview() {
    try {
      const group = groupBounds(+first.value, +last.value, +size.value);
      status.textContent =
        group.map((r) => r.minPax + "–" + r.maxPax).join(" · ") +
        " voyageurs. Saisissez ensuite les tarifs négociés.";
      return group;
    } catch (error) {
      status.textContent = error.message;
      return [];
    }
  }
  generator.oninput = preview;
  generator.onkeydown = (e) => {
    if (
      e.target.matches("input") &&
      e.key === "Enter" &&
      !e.ctrlKey &&
      !e.metaKey
    ) {
      e.preventDefault();
      generator.querySelector("button").click();
    }
  };
  generator.querySelector("button").onclick = () => {
    const group = preview();
    if (!group.length) return;
    for (const row of rows.children) {
      const min = +row.querySelector('[name$="_minPax"]').value;
      const max = +row.querySelector('[name$="_maxPax"]').value;
      if (group.some((g) => g.minPax <= max && min <= g.maxPax)) {
        status.textContent =
          "Ces voyageurs figurent déjà dans un palier. Ajustez les bornes ou ajoutez une ligne manuellement.";
        return;
      }
    }
    let focus;
    for (const entry of group) {
      add.click();
      const row = rows.lastElementChild;
      for (const [key, value] of Object.entries(entry))
        row.querySelector('[name$="_' + key + '"]').value = value;
      const amount = row.querySelector('[name$="_value"]');
      amount.value = "";
      focus ??= amount;
    }
    generator.open = false;
    focus.focus();
  };
  preview();
  rows.before(generator);
}
