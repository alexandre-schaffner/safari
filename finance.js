import { check, number, date, cents as cent } from "./calc.js";

const seasonNames = {
  low: "Basse",
  mid: "Moyenne",
  high: "Haute",
  peak: "Pointe",
  shoulder: "Intermédiaire",
};
const taxOptions = [
  "Majoration seule",
  "Majoration + commission",
  "Vente remisée hors frais",
  "Aucune",
];

const usdFields = ["usdFx", "usdVoucher", "usdPresentation"];

export function financeFields({ num, select, collection }, scope) {
  const commercial = {
    commission: num("Commission ajoutée sur net + majoration (%)", 0, 100),
    discount: num("Remise sur vente avant frais et taxe (%)", 0, 100),
  };
  if (scope === "exchange")
    return {
      usdFx: num("Coût · USD / € (0 = non défini)", 0, 100000, 0.000001),
      usdVoucher: num("Voucher · USD / €", 0, 100000, 0.000001),
      usdPresentation: num("Présentation · USD / €", 0, 100000, 0.000001),
    };
  if (scope === "clients")
    return {
      ...commercial,
      seasonalTerms: collection("Commissions et remises par saison", {
        season: select("Saison", Object.entries(seasonNames)),
        ...commercial,
      }),
      seriesNames: collection("Séries et majorations par saison", {
        label: "Nom de série",
        ...Object.fromEntries(
          Object.entries(seasonNames).map(([k, label]) => [
            k,
            num(label + " (%)", 0, 1000),
          ]),
        ),
      }),
      balances: collection("Soldes initiaux hors euro", {
        currency: select("Devise", ["USD", "MGA"]),
        amount: num("Solde en devise", -1e9),
      }),
    };
  if (scope === "pricing")
    return {
      ...commercial,
      taxBasis: select("Assiette de la taxe", taxOptions),
      seasonMode: select("Application de la majoration", [
        ["Unique", "Taux unique modifiable"],
        ["Prorata", "Prorata des nuits par saison"],
      ]),
    };
  return {};
}

export function validateFinanceRecord(data) {
  for (const key of usdFields) number(data[key] ?? 0);
  for (const key of ["commission", "discount"]) number(data[key] ?? 0, 0, 100);
  const seasons = new Set();
  for (const x of data.seasonalTerms || []) {
    check(
      Object.hasOwn(seasonNames, x.season) && !seasons.has(x.season),
      "Une seule commission et remise par saison.",
    );
    seasons.add(x.season);
    number(x.commission, 0, 100);
    number(x.discount, 0, 100);
  }
  const currencies = new Set();
  for (const x of data.balances || []) {
    check(
      /^[A-Z]{3}$/.test(x.currency) &&
        x.currency !== "EUR" &&
        !currencies.has(x.currency),
      "Une seule ligne de solde initial par devise.",
    );
    number(x.amount, -1e9);
    currencies.add(x.currency);
  }
  const series = new Set();
  for (const row of data.seriesNames || []) {
    const name = row.label?.trim().toLowerCase();
    check(name && !series.has(name), "Chaque série doit avoir un nom unique.");
    for (const key of Object.keys(seasonNames)) number(row[key], 0, 1000);
    series.add(name);
  }
}

function rules(client, series) {
  return (
    client?.seriesNames?.find(
      (x) => x.label.trim().toLowerCase() === series?.trim().toLowerCase(),
    ) || client
  );
}

export function finishFinance(x, db) {
  validateFinanceRecord(x);
  if (x.seasonMode === "Prorata") {
    check(
      x.priceMode !== "Vente",
      "Le prorata de majoration exige la base nette.",
    );
    check(
      !x.until || x.until === x.start,
      "Le prorata nécessite un départ fixe.",
    );
    const levels = rules(
      db.clients.find((c) => c.id === x.client),
      x.series,
    );
    const calendar = db.catalog.filter((c) => c.category === "seasons");
    x.seasonCalendar = calendar.map(({ season, from, to }) => ({
      season,
      from,
      to,
      markup: levels?.[season],
    }));
  } else delete x.seasonCalendar;
}

export function prorata(q) {
  const days = q.stops.reduce((n, x) => n + number(x.nights, 0, 365, true), 0);
  check(
    days > 0 && (!q.until || q.until === q.start),
    "Le prorata exige au moins une nuit et un départ fixe.",
  );
  const last = date(q.start, days - 1);
  const intervals = (q.seasonCalendar || [])
    .filter((x) => x.from <= last && x.to >= q.start)
    .map((x) => ({
      ...x,
      from: x.from < q.start ? q.start : x.from,
      to: x.to > last ? last : x.to,
    }))
    .sort((a, b) => a.from.localeCompare(b.from));
  let next = q.start,
    total = 0;
  for (const x of intervals) {
    check(
      x.from === next && x.to >= x.from,
      "Saisons absentes ou superposées au " +
        next +
        ". Vérifiez les référentiels ou choisissez un taux unique.",
    );
    check(
      x.markup != null,
      "Aucune majoration enregistrée pour la saison " +
        seasonNames[x.season] +
        ".",
    );
    x.nights = 1 + (Date.parse(x.to) - Date.parse(x.from)) / 86400000;
    total += number(x.markup, 0, 1000) * x.nights;
    next = date(x.to, 1);
  }
  check(
    next === date(q.start, days),
    "Calendrier incomplet au " +
      next +
      ". Sélectionnez un taux unique ou complétez les saisons.",
  );
  return { markup: total / days, intervals };
}

export function applyFinance(q, r) {
  const basis = q.taxBasis || taxOptions[0];
  check(taxOptions.includes(basis), "Règle de taxe inconnue.");
  const commissionPct = number(q.commission ?? 0, 0, 100),
    discountPct = number(q.discount ?? 0, 0, 100);
  const direct = q.priceMode === "Vente";
  function adjust(offer, tariff) {
    const proposed = direct
      ? cent(number(tariff, 0, Number.MAX_SAFE_INTEGER / 100))
      : cent(offer.net + offer.margin);
    const margin = cent(proposed - offer.net);
    const commission = cent((proposed * commissionPct) / 100);
    const discount = cent(((proposed + commission) * discountPct) / 100);
    const adjusted = cent(proposed + commission - discount);
    const taxBase = [
      Math.max(0, margin),
      Math.max(0, margin + commission),
      adjusted,
      0,
    ][taxOptions.indexOf(basis)];
    const tax = cent((taxBase * number(q.tax ?? 0, 0, 100)) / 100);
    const sale = cent(adjusted + tax + offer.fees);
    check(Number.isSafeInteger(Math.round(sale * 100)), "Total trop élevé.");
    return {
      ...offer,
      margin,
      commission,
      discount,
      tax,
      sale,
      pp: cent(sale / r.people),
    };
  }
  r.base = adjust(r.base, r.saleBase);
  r.guided = adjust(r.guided, r.saleGuided);
  return r;
}
export function financialRows(o, pair, money) {
  return (
    (o.commission ? pair("Commission", money(o.commission)) : "") +
    (o.discount ? pair("Remise", "− " + money(o.discount)) : "")
  );
}

export function bindFinance(f, db, data, fresh) {
  const client = () =>
    db.clients.find((c) => c.id === (f.client?.value || data.client));
  const template = () => rules(client(), f.series?.value ?? data.series);
  const lookup = document.createElement("datalist");
  if (f.series) {
    lookup.id = "series-templates";
    f.series.setAttribute("list", lookup.id);
    f.series.after(lookup);
  }
  function updateRate() {
    const record = db.catalog.find((c) => c.id === f.exchangePreset.value);
    if (record) for (const key of usdFields) f[key].value = record[key] ?? 0;
  }
  function updatePercentage() {
    const level = template()?.[f.season.value];
    if (level != null) f.markup.value = level;
  }
  function commercial() {
    const c = client(),
      terms = c?.seasonalTerms?.find((x) => x.season === f.season.value) || c;
    f.commission.value = terms?.commission ?? 0;
    f.discount.value = terms?.discount ?? 0;
    if (+f.commission.value || +f.discount.value) {
      const section = f.commission.closest("details");
      if (section) section.open = true;
    }
  }
  function updateClient() {
    const c = client();
    lookup.replaceChildren(
      ...(c?.seriesNames || []).map((x) => new Option(x.label, x.label)),
    );
    if (fresh || c?.id !== data.client) {
      commercial();
      updatePercentage();
    }
  }
  function toggle() {
    const fixed = f.priceMode?.value === "Vente";
    f.markup.readOnly = fixed || f.seasonMode.value === "Prorata";
    f.seasonMode.querySelector('option[value="Prorata"]').disabled = fixed;
    if (fixed) f.seasonMode.value = "Unique";
  }
  updateClient();
  toggle();
  f.client?.addEventListener("change", () => {
    f.series.value = "";
    commercial();
    updateClient();
    updatePercentage();
  });
  f.series?.addEventListener("change", updatePercentage);
  f.season.addEventListener("change", updatePercentage);
  let selectedSeason = f.season.value;
  f.season.addEventListener("change", () => {
    selectedSeason = f.season.value;
    commercial();
  });
  f.start?.addEventListener("change", () => {
    if (selectedSeason !== f.season.value) {
      selectedSeason = f.season.value;
      commercial();
    }
  });
  f.start?.addEventListener("change", updatePercentage);
  f.seasonMode.addEventListener("change", toggle);
  f.priceMode?.addEventListener("change", toggle);
  f.exchangePreset.addEventListener("change", updateRate);
  if (fresh) updateRate();
  const rows = document.getElementById("rowsfeeLines");
  rows?.addEventListener("change", (event) => {
    const select = event.target;
    if (!select.name.endsWith("_template")) return;
    const fee = db.catalog.find(
      (x) => x.category === "fees" && x.id === select.value,
    );
    if (!fee) return;
    const prefix = select.name.slice(0, -8);
    for (const k of ["fees", "currency", "feeMode", "label"])
      f.namedItem(prefix + k).value = k === "label" ? fee.name : fee[k];
  });
}
