export const originals = { EUR: "Euro", MGA: "Ariary", USD: "Dollar US" };
export function ratesAt(catalog, day) {
  const rates = {};
  for (const c of catalog.filter(
    (x) => x.category === "currencies" && x.inactive !== "Oui",
  )) {
    const rate = (c.history || [])
      .filter((r) => r.when <= day)
      .sort((a, b) => b.when.localeCompare(a.when))[0];
    rates[c.iso] = { ...rate, digits: c.digits, id: c.id };
  }
  return rates;
}
export function displayRate(q) {
  const code = q.outputCurrency || "EUR";
  return code === "EUR"
    ? 1
    : code === "MGA"
      ? q.presentation
      : code === "USD"
        ? q.usdPresentation
        : q.rates?.[code]?.presentation;
}
export function currencyCodes(db) {
  return [
    ...new Set([
      "EUR",
      "MGA",
      "USD",
      ...db.catalog
        .filter((c) => c.category === "currencies" && c.inactive !== "Oui")
        .map((c) => c.iso),
    ]),
  ];
}
