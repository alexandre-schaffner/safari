// Use the shortest decimal representation and shift the exponent before rounding.
export function cents(value) {
  const [mantissa, exponent = 0] = String(Math.abs(value)).split("e");
  return (
    (Math.sign(value) * Math.round(Number(mantissa + "e" + (+exponent + 2)))) /
    100
  );
}
export const isVehicle = (r) =>
  ["Kilomètre", "Véhicule / jour"].includes(r?.unit);
export const statuses = ["Tarif renseigné", "Gratuit", "À obtenir", "Exclu"];
export function assignIds(q) {
  for (const s of q.stops)
    for (const l of s.items) l.lineId ??= crypto.randomUUID();
  return q;
}
export function splitCosts(lines, withGuide) {
  const totals = { Hébergement: 0, Services: 0, Transport: 0 };
  for (const l of lines) {
    if (l.kind === "Guide" && !withGuide) continue;
    const key = ["Hébergement", "Transport"].includes(l.kind)
      ? l.kind
      : "Services";
    const driver = l.driverAmount || 0;
    totals[key] = cents(totals[key] + l.total - driver);
    totals.Transport = cents(totals.Transport + driver);
  }
  return totals;
}
export function driverAllocation(lines, warnings) {
  for (const l of lines.filter((l) => l.driverCount)) {
    const matches = lines.filter(
      (x) =>
        x.vehicles &&
        x.start <= l.start &&
        x.end >= l.start &&
        (!l.vehicleId || x.lineId === l.vehicleId) &&
        x.costState !== "Exclu",
    );
    if (
      matches.length !== 1 ||
      matches[0].vehicles < l.driverCount ||
      (!l.vehicleId &&
        matches[0].vehicles > 1 &&
        matches[0].vehicles !== l.driverCount)
    ) {
      const msg = "Affectation chauffeur à vérifier";
      l.alerts.push(msg);
      warnings.push(l.name + " · " + msg);
      for (const x of matches) x.alerts.push(msg);
    } else {
      l.vehicleId = matches[0].lineId;
      l.notes.push(
        l.driverCount +
          " chauffeur(s) · " +
          matches[0].name +
          " · " +
          l.driverAmount +
          " € en transport",
      );
      matches[0].notes.push(
        l.name + " · " + l.driverAmount + " € ventilés depuis la prestation",
      );
    }
  }
}
