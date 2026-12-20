// Take the initial snapshot after synchronous defaults, selectors and linked fields settle.
function signature(form) {
  return JSON.stringify(
    [...form.elements].flatMap((el) => {
      if (
        el.name &&
        ![
          "filterKind",
          "filterCountry",
          "filterRegion",
          "filterPlace",
          "filterGroup",
        ].includes(el.name)
      )
        return [
          [
            el.name,
            el.type === "checkbox" ? el.checked : el.value,
            el.validity?.badInput,
          ],
        ];
      if (el.type === "checkbox" && el.closest(".doc-row"))
        return [
          [
            el.getAttribute("aria-label") || el.closest("label").textContent,
            el.checked,
          ],
        ];
      return [];
    }),
  );
}
const start = new WeakMap();
export function watchDraft(form) {
  queueMicrotask(() => start.set(form, signature(form)));
}
export function edited(dialog) {
  const form = dialog.querySelector("form");
  return (
    dialog.open &&
    form &&
    start.has(form) &&
    start.get(form) !== signature(form)
  );
}
export function closeDraft(dialog) {
  const form = dialog.querySelector("form");
  if (form?.inert) return;
  const cancel = form?.querySelector(".keep-draft");
  if (cancel) return cancel.click();
  if (!edited(dialog)) return dialog.close();
  const footer = form.querySelector("footer");
  const previous = document.activeElement;
  const children = [...footer.childNodes];
  footer.classList.add("discard");
  footer.innerHTML =
    '<strong role="alert">Abandonner les modifications ?</strong><button type="button" class="keep-draft">Continuer la saisie</button><button type="button" class="danger">Abandonner</button>';
  const keep = footer.querySelector(".keep-draft");
  const resume = () => {
    footer.classList.remove("discard");
    footer.replaceChildren(...children);
    form.removeEventListener("submit", stop, true);
    form.removeEventListener("input", resume);
  };
  function stop(event) {
    event.preventDefault();
    event.stopImmediatePropagation();
    resume();
  }
  form.addEventListener("submit", stop, true);
  form.addEventListener("input", resume);
  keep.onclick = () => {
    resume();
    previous?.focus();
  };
  footer.querySelector(".danger").onclick = () => dialog.close();
  keep.focus();
}

export function previewPrice(form, getPrice, current, money) {
  const preview = document.createElement("div");
  preview.className = "quote-preview";
  preview.setAttribute("aria-live", "polite");
  form.querySelector("footer").prepend(preview);
  let frame;
  function refresh() {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      if (!form.isConnected || form.classList.contains("awaiting-contract"))
        return;
      try {
        const amount = getPrice();
        const delta = Math.round((amount - current) * 100) / 100;
        const next = document.createElement("strong");
        next.textContent = money(amount) + " / pers.";
        preview.replaceChildren(next);
        if (delta) {
          const before = document.createElement("span");
          before.className = "before";
          before.textContent = money(current) + " →";
          before.setAttribute(
            "aria-label",
            "Avant modification " + money(current),
          );
          preview.prepend(before);
          const difference = document.createElement("small");
          difference.textContent =
            (delta > 0 ? "+" : "−") + money(Math.abs(delta));
          preview.append(difference);
        }
      } catch {
        preview.textContent = "Prix à vérifier";
      }
    });
  }
  for (const name of ["input", "change", "click"])
    form.addEventListener(name, refresh);
  refresh();
}

// Use native invalid events, including for errors in a collapsed section.
export function checkFields(form) {
  function fail(field, msg) {
    field.setCustomValidity(msg);
    field.reportValidity();
    field.setCustomValidity("");
    return false;
  }
  for (const field of form.querySelectorAll("input[required]")) {
    if (!field.matches(":disabled") && !field.value.trim())
      return fail(field, "Renseignez ce champ.");
  }
  const get = (name) => form.elements.namedItem(name);
  for (const [a, b] of [
    ["from", "to"],
    ["start", "until"],
    ["start", "expectedEnd"],
  ]) {
    if (
      get(a)?.value &&
      !get(a).disabled &&
      get(b)?.value &&
      !get(b).disabled &&
      get(a).value > get(b).value
    )
      return fail(get(b), "Choisissez une date égale ou postérieure au début.");
  }
  const ranges = [],
    plans = new Set();
  for (const row of form.querySelectorAll(".subrow")) {
    if (!row.querySelector("input:enabled,select:enabled,textarea:enabled"))
      continue;
    const field = (key) => row.querySelector('[name$="_' + key + '"]');
    for (const [a, b] of [
      ["minAge", "maxAge"],
      ["minPax", "maxPax"],
      ["minStay", "maxStay"],
    ]) {
      if (
        field(a) &&
        field(b) &&
        !field(a).disabled &&
        !field(b).disabled &&
        field(a).valueAsNumber > field(b).valueAsNumber
      )
        return fail(field(b), "Le maximum doit être au moins égal au minimum.");
    }
    if (row.closest("#rowsplans") && !field("plan").disabled) {
      if (plans.has(field("plan").value))
        return fail(field("plan"), "Cette pension figure déjà dans la grille.");
      plans.add(field("plan").value);
    }
    if (
      row.closest("#rowsperiods") &&
      !field("from").disabled &&
      !field("to").disabled
    ) {
      const from = field("from").value,
        to = field("to").value,
        plan = field("plan").disabled ? "Toutes" : field("plan").value;
      if (from < get("from").value)
        return fail(field("from"), "La période commence avant le contrat.");
      if (to < from || to > get("to").value)
        return fail(
          field("to"),
          "La fin doit suivre le début et rester dans le contrat.",
        );
      if (ranges.some((x) => x.plan === plan && x.from <= to && x.to >= from))
        return fail(
          field("from"),
          "Une autre période couvre déjà ces dates pour cette pension.",
        );
      ranges.push({ from, to, plan });
    }
  }
  return true;
}

// A collapsed group stays editable. Only inapplicable controls are disabled.
function group(form, title, names, active) {
  const box = document.createElement("details");
  box.className = "full advanced";
  const summary = document.createElement("summary");
  summary.textContent = title;
  const badge = document.createElement("span");
  badge.className = "active-count";
  const body = document.createElement("div");
  body.className = "advanced-fields";
  summary.append(badge);
  box.append(summary, body);
  for (const name of names)
    body.append(form.elements.namedItem(name).closest("label"));
  form.querySelector(".fields").append(box);
  const update = () => {
    const value = active();
    badge.hidden = !value;
    badge.textContent = value || "";
  };
  form.addEventListener("input", update);
  form.addEventListener("change", update);
  queueMicrotask(update);
  return box;
}

export function prepareFlow(form) {
  const f = form.elements;
  if (!f.nights && !f.filterKind) return;
  form.classList.add("quote-flow");
  const area = form.querySelector(".fields");
  const label = (name) => f.namedItem(name).closest("label");
  if (f.nights) {
    label("name").classList.add("principal", "full");
    area.prepend(label("name"));
    group(form, "Trajet supplémentaire", ["extra"], () =>
      +f.extra.value ? f.extra.value + " km" : "",
    );
    group(form, "Description pour le client", ["description"], () =>
      f.description.value.trim() ? "Renseignée" : "",
    );
    const locality = group(
      form,
      "Choisir une localité du catalogue",
      ["location"],
      () => "",
    );
    locality.hidden = f.location.options.length < 2;
    label("location").classList.add("full");
    label("name").after(locality);
    return;
  }
  label("id").classList.add("principal");
  const filters = group(
    form,
    "Filtrer les contrats",
    [
      "filterKind",
      "filterCountry",
      "filterRegion",
      "filterPlace",
      "filterGroup",
    ],
    () =>
      [
        f.filterKind.value,
        f.filterCountry.value,
        f.filterRegion.value,
        f.filterPlace.value,
        f.filterGroup.value,
      ]
        .filter((x) => x !== "Toutes")
        .join(" · "),
  );
  label("filterRegion").hidden = f.filterRegion.options.length < 2;
  label("filterKind").hidden = f.filterKind.options.length < 3;

  const pickupFlag = document.createElement("span");
  pickupFlag.className = "active-count";
  f.pickup.closest("details").querySelector("summary").append(pickupFlag);
  const flagSchedule = () => {
    pickupFlag.hidden = ![f.pickup, f.dropoff, f.time, f.dropTime].some((el) =>
      el.value.trim(),
    );
    pickupFlag.textContent = pickupFlag.hidden ? "" : "Renseigné";
  };
  form.addEventListener("input", flagSchedule);
  form.addEventListener("change", flagSchedule);
  flagSchedule();
  const note = form.querySelector("#note");
  note.after(filters);
  filters.after(
    ...[
      "duration",
      "roomChoice",
      "plan",
      "span",
      "vehicles",
      "vehicleDays",
      "includeDriver",
      "addFuel",
      "direction",
      "paxBilled",
      "emptyDistance",
    ].map(label),
  );
  area.append(
    form.querySelector("#rowsdaily").parentElement,
    f.pickup.closest("details"),
  );
  group(form, "Quantité et décalage", ["count", "offset", "drivers"], () =>
    [
      +f.count.value !== 1 && "× " + f.count.value,
      +f.offset.value && "+" + f.offset.value + " j",
      !f.drivers.disabled && +f.drivers.value && f.drivers.value + " chauff.",
    ]
      .filter(Boolean)
      .join(" · "),
  );
  group(
    form,
    "Statut et protection",
    [
      "costState",
      "freeReason",
      "protect",
      "protectionSource",
      "protectionProof",
      "protectionAmount",
    ].filter((name) => form.elements.namedItem(name)),
    () => f.costState.value + (f.protect?.value === "Oui" ? " · P" : ""),
  );
  group(
    form,
    "Véhicule · places et trajets à vide",
    [
      "transportOption",
      "guideSeat",
      "leaderSeat",
      "beforeMode",
      "beforeDays",
      "beforeFixed",
      "returnMode",
      "returnOrigin",
      "returnDestination",
      "returnDays",
      "returnKm",
      "returnFixed",
    ],
    () => f.beforeMode.value + " / " + f.returnMode.value,
  );
  group(
    form,
    "Affectation chauffeur",
    ["beneficiary", "driverCount", "vehicleId"],
    () => f.beneficiary.value,
  );
  group(form, "Précision client", ["text"], () =>
    f.text.value.trim() ? "Renseignée" : "",
  );
  area.append(f.customMarkup.closest("details"), f.manual.closest("details"));
  for (const [toggle, key] of [
    ["manual", "manualCost"],
    ["customMarkup", "lineMarkup"],
  ]) {
    const flag = document.createElement("span");
    flag.className = "active-count";
    f[toggle].closest("details").querySelector("summary").append(flag);
    const refresh = () => {
      const active = f[toggle].value === "Oui";
      f[key].disabled = !active;
      flag.hidden = !active;
      flag.textContent = active ? "Actif" : "";
    };
    f[toggle].addEventListener("change", refresh);
    refresh();
  }
}

export function routeDefaults(stops, span, people, capacity) {
  const route = stops.slice(0, span);
  return {
    days: route.reduce((n, s) => n + Math.max(1, s.nights), 0),
    km: route.reduce((n, s) => n + Number(s.km) + Number(s.extra || 0), 0),
    vehicles: Math.ceil(people / capacity),
  };
}

export function serviceContext(rate) {
  const vehicle = ["Véhicule / jour", "Kilomètre"].includes(rate.unit);
  const hotel = rate.kind === "Hébergement" && rate.unit === "Personne / nuit";
  const plans = [
    ...new Set(
      [
        rate.board,
        ...(rate.plans || []).map((x) => x.plan),
        ...(rate.periods || []).map((x) => x.plan),
      ].filter((x) => x && !["Non précisée", "Toutes"].includes(x)),
    ),
  ];
  return {
    vehicle,
    hotel,
    plans,
    timed: ["Jour", "Chambre", "Personne / nuit"].includes(rate.unit),
  };
}

// Keep each selected contract's unfinished edits, including rows and native validity.
export function serviceDrafts(f, stops, people, selling) {
  const saved = new Map();
  const rows = f.namedItem("id").form.querySelector("#rowsdaily");
  const independent =
    "freeReason count offset drivers vehicleDays vehicles span pickup dropoff dropTime time addFuel duration plan roomChoice emptyDistance includeDriver paxBilled direction customMarkup lineMarkup manual manualCost".split(
      " ",
    );
  let current;
  function auto(field, hint) {
    field.required = false;
    field.dataset.auto = "true";
    field.placeholder = hint;
    if (field.value === "0") field.value = "";
  }
  function updateRoute(rate) {
    const trip = routeDefaults(stops, +f.span.value, people, rate.capacity);
    auto(f.vehicleDays, trip.days + " j · auto");
    auto(f.vehicles, trip.vehicles + " · auto");
    const hint =
      f.span.closest("label").querySelector("small.route-hint") ||
      document.createElement("small");
    hint.className = "route-hint";
    hint.textContent = trip.km + " km avant suppléments";
    f.span.after(hint);
  }
  return (rate, setup) => {
    if (current === rate.id) return;
    const label = (k) => f.namedItem(k).closest("label");
    if (current) {
      saved.set(current, {
        fields: Object.fromEntries(independent.map((k) => [k, f[k].value])),
        rows: [...rows.children],
      });
      rows.replaceChildren();
    }
    const last = saved.get(rate.id);
    setup(f, rate);
    const { vehicle, hotel, plans, timed } = serviceContext(rate);
    const originalPlan = f.plan.value;
    f.plan.replaceChildren(
      new Option(rate.board || "Par défaut", "Par défaut"),
      ...plans.filter((p) => p !== rate.board).map((p) => new Option(p, p)),
    );
    if (current) {
      for (const key of independent) {
        const input = f[key];
        input.value =
          last?.fields[key] ??
          (input.tagName === "SELECT"
            ? input.options[0].value
            : input.type === "number"
              ? input.min
              : "");
        input.removeAttribute("aria-invalid");
        label(key).querySelector(".field-error")?.remove();
      }
      if (last) rows.append(...last.rows);
    } else {
      if (plans.includes(originalPlan) && originalPlan !== rate.board)
        f.plan.value = originalPlan;
    }
    current = rate.id;
    function show(key, visible) {
      f[key].disabled = !visible;
      label(key).hidden = !visible;
    }
    for (const key of [
      "span",
      "vehicleDays",
      "vehicles",
      "pickup",
      "dropoff",
      "time",
      "dropTime",
    ])
      show(key, vehicle);
    for (const key of [
      "roomChoice",
      "direction",
      "emptyDistance",
      "includeDriver",
      "paxBilled",
    ])
      show(key, !label(key).hidden);
    show(
      "addFuel",
      vehicle &&
        ((rate.fuelPer100 > 0 && rate.fuelPrice > 0) ||
          f.addFuel.value === "Oui"),
    );
    show("drivers", hotel);
    label("span").classList.add("full");
    show("plan", hotel && (plans.length > 1 || (plans.length && !rate.board)));
    show("duration", timed);
    label("duration").firstChild.textContent =
      rate.unit === "Jour" ? "Jours facturés" : "Nuits facturées";
    if (timed)
      auto(
        f.duration,
        (rate.unit === "Jour"
          ? Math.max(1, stops[0].nights)
          : stops[0].nights) + " · durée de l’étape",
      );
    if (vehicle) {
      f.span.onchange = () => updateRoute(rate);
      updateRoute(rate);
    }
    rows.parentElement.hidden = !vehicle;
    f.pickup.closest("details").hidden = !vehicle;
    for (const k of ["manual", "customMarkup"]) {
      f[k].closest("details").hidden =
        k === "manual" && selling && f[k].value !== "Oui";
      f[k].dispatchEvent(new Event("change", { bubbles: true }));
    }
  };
}
