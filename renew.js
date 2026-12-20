import { check, number } from "./calc.js";
const currencies = ["MGA", "USD", "EUR"];
const round = (x) => Math.round((x + Number.EPSILON) * 100) / 100;
const translated = (iso, n) => {
  const d = new Date(iso);
  d.setUTCFullYear(d.getUTCFullYear() + n);
  if (d.getUTCDate() !== +iso.slice(-2)) d.setUTCDate(0);
  return d.toISOString().slice(0, 10);
};

export function renew(source, options) {
  const c = structuredClone(source);
  const { mode, percent, rate, target, years } = options;
  check(
    ["extend", "increase", "currency", "sale", "net", "copy"].includes(mode),
    "Action inconnue.",
  );
  if (mode === "extend") {
    number(years, 1, 20, true);
    for (const entry of [
      c,
      ...(c.periods || []),
      ...(c.special || []),
      ...(c.guarantees || []),
      ...(c.releaseDates || []),
    ])
      for (const field of ["from", "to", "when"])
        if (entry[field]) entry[field] = translated(entry[field], years);
  }
  if (mode === "copy" || mode === "extend") return c;
  const convert = mode === "currency";
  if (convert) {
    check(
      c.currency === options.source &&
        currencies.includes(target) &&
        c.currency !== target,
      "Sélectionnez une devise différente et des contrats de même devise.",
    );
    number(rate, 0.000001, 1e9);
    c.currency = target;
  } else number(percent, mode === "increase" ? -99.99 : 0, 1000);
  const factor = convert ? rate : 1 + percent / 100;
  const rows = [
    [c, "price"],
    ...(c.plans || []).map((x) => [x, "rate"]),
    ...(c.periods || []).map((x) => [x, "price"]),
  ];
  for (const [x, key] of rows) {
    if (mode === "sale") x.sale = round(number(x[key]) * factor);
    else if (mode === "net") {
      if (x.closed === "Oui" && !x.sale) continue;
      check(x.sale > 0, "Vente absente sur une ligne de " + c.name);
      x[key] = round(number(x.sale) / factor);
    } else {
      for (const k of [
        key,
        "sale",
        "singleRate",
        "driver",
        "leader",
        "localGuide",
        "tripleRate",
        "quadRate",
        "driverDaily",
        "emptyKm",
        "dailyMinimum",
        "fullDay",
        "halfDay",
        "overland",
        "emptyDay",
        "fuelPrice",
      ])
        if (x[k] != null) x[k] = round(number(x[k]) * factor);
    }
  }
  if (convert || mode === "increase") {
    for (const x of [
      ...(c.special || []),
      ...(c.childRules || []),
      ...(c.tiers || []),
    ])
      if (
        x.value != null &&
        (!x.method ||
          ["Forfait", "Tarif fixe", "Remise unitaire"].includes(x.method))
      )
        x.value = round(number(x.value) * factor);
  }
  return c;
}

const modes = {
  extend: "Copier vers une autre année",
  increase: "Ajuster les montants",
  currency: "Convertir la devise",
  sale: "Calculer les ventes à partir des nets",
  net: "Retrouver les nets à partir des ventes",
};
const label = (tag, text) => {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
};
const amount = (n, c) =>
  Number(n || 0).toLocaleString("fr-FR", { maximumFractionDigits: 2 }) +
  " " +
  c;
export function batchDialog(dialog, contracts, save, watch) {
  dialog.setAttribute("aria-labelledby", "batch-title");
  dialog.innerHTML = `<form class="editor-form batch"><div class="bar"><h2 id="batch-title">Réviser les tarifs</h2><button type="button" class="ghost" data-a="close" aria-label="Fermer">×</button></div>
  <div class="fields">
    <label class="full">Opération<select name="mode"></select></label>
    <label data-use="extend">Décalage en années<input type="number" name="years" min="1" max="20" required value="1"></label>
    <label data-use="increase sale net">Variation sur le net (%)<input type="number" name="percent" step="0.01" max="1000" required value="0"></label>
    <label data-use="currency">Devise cible<select name="target"><option>EUR</option><option>USD</option><option>MGA</option></select></label>
    <label data-use="currency"><span id="rate-label">Taux</span><input type="number" name="rate" min="0.000001" step="0.000001" required></label>
    <p class="full"></p>
    <div class="full bar"><strong id="selection"></strong><button type="button" class="ghost" id="toggle-batch">Tout sélectionner</button></div>
    <div class="full" id="batch-rows"></div>
    <label class="full batch-check"><input type="checkbox" name="confirm" required>J’ai vérifié la sélection et les nouveaux tarifs.</label>
  </div><output role="alert"></output><footer><button type="button" data-a="close">Annuler</button><button class="primary">Appliquer</button></footer></form>`;
  const form = dialog.querySelector("form"),
    f = form.elements;
  for (const [v, t] of Object.entries(modes)) f.mode.add(new Option(t, v));
  const rows = contracts.map((c) => {
    const row = label("label", ""),
      tick = label("input", ""),
      name = label("span", c.name),
      preview = label("small", "");
    row.className = "batch-line";
    tick.type = "checkbox";
    tick.name = c.id;
    tick.checked = contracts.length === 1;
    name.append(label("small", c.detail + " · " + c.from + " → " + c.to));
    row.append(tick, name, preview);
    form.querySelector("#batch-rows").append(row);
    return { tick, c, preview };
  });
  const selected = () => rows.filter((r) => r.tick.checked);
  const options = () => ({
    mode: f.mode.value,
    years: f.years.valueAsNumber,
    percent: f.percent.valueAsNumber,
    target: f.target.value,
    rate: f.rate.valueAsNumber,
    source: selected()[0]?.c.currency,
  });
  const apply = form.querySelector(".primary"),
    output = form.querySelector("output");
  function refresh(e) {
    if (
      e?.target === f.target ||
      e?.target === f.mode ||
      e?.target?.closest(".batch-line")
    )
      f.rate.value = "";
    if (e?.target !== f.confirm) f.confirm.checked = false;
    const o = options(),
      n = selected().length;
    for (const el of form.querySelectorAll("[data-use]")) {
      el.hidden = !el.dataset.use.split(" ").includes(o.mode);
      el.querySelector("input,select").disabled = el.hidden;
    }
    f.percent.min = o.mode === "increase" ? -99.99 : 0;
    f.percent.closest("label").firstChild.textContent =
      o.mode === "increase"
        ? "Variation des montants (%)"
        : "Majoration sur le net (%)";
    form.querySelector("#rate-label").textContent =
      "1 " + (o.source || "unité source") + " en " + o.target;
    form.querySelector("p").textContent =
      {
        extend:
          "Crée des copies et décale les dates du contrat, des périodes, suppléments et départs garantis. Vérifiez les fêtes mobiles.",
        sale: "Vente = net × (1 + taux / 100). Remplace la vente de base et celles des pensions et périodes.",
        net: "Net = vente ÷ (1 + taux / 100). Une vente renseignée est nécessaire pour chaque tarif actif.",
        currency:
          "Taux saisi manuellement. Conversion des tarifs et suppléments fixes, hors échéancier.",
        increase:
          "Ajuste les nets, ventes et suppléments fixes, hors échéancier. Un taux négatif réduit les prix.",
      }[o.mode] + " Les devis enregistrés conservent leurs tarifs.";
    form.querySelector("#selection").textContent =
      n + " / " + rows.length + " contrats";
    form.querySelector("#toggle-batch").textContent =
      n === rows.length ? "Tout désélectionner" : "Tout sélectionner";
    output.textContent = "";
    for (const { c, tick, preview } of rows) {
      const k = o.mode === "sale" ? "sale" : "price";
      preview.textContent = amount(c[k], c.currency);
      if (!tick.checked) continue;
      try {
        const x = renew(c, o);
        preview.textContent =
          o.mode === "extend"
            ? x.from + " → " + x.to
            : preview.textContent + " → " + amount(x[k], x.currency);
        if (o.mode !== "extend")
          for (const [group, key] of [
            ["plans", "rate"],
            ["periods", "price"],
          ])
            for (const [i, y] of (x[group] || []).entries()) {
              const unit = o.mode === "sale" ? "sale" : key;
              preview.append(
                label(
                  "small",
                  [y.plan, y.from].filter(Boolean).join(" ") +
                    " · " +
                    amount(c[group][i][unit], c.currency) +
                    " → " +
                    amount(y[unit], x.currency),
                ),
              );
            }
      } catch (err) {
        output.textContent =
          o.mode === "currency" && !o.rate
            ? "Saisissez le taux de conversion."
            : err.message;
      }
    }
    apply.disabled = !n || !!output.textContent || !f.confirm.checked;
  }
  form.querySelector("#toggle-batch").onclick = () => {
    f.rate.value = "";
    const all = selected().length === rows.length;
    rows.forEach((x) => (x.tick.checked = !all));
    refresh();
  };
  form.oninput = refresh;
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (apply.disabled || form.inert) return;
    form.inert = true;
    try {
      await save({
        options: options(),
        selection: selected().map(({ c }) => ({ id: c.id, rev: c.rev })),
      });
      dialog.close();
    } catch (err) {
      output.textContent = err.message;
    } finally {
      form.inert = false;
    }
  };
  refresh();
  watch(form);
  dialog.showModal();
}
