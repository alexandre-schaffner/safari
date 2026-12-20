import { reference } from "../reference.js";
import { costSheet } from "../cost-sheet.js";
const q = {
  ...reference(),
  firstDay: 0,
  reference: "TEST-27",
  customer: {
    name: "Agence fictive",
    low: 10,
    high: 20,
    mid: 15,
    peak: 25,
    shoulder: 15,
  },
  arrival: "Port Nord",
  departure: "Port Sud",
  hof: "Test",
  seasonFrom: "2027-05-01",
  seasonTo: "2027-05-31",
  displayFrom: "2027-05-05",
  displayTo: "2027-05-25",
  validUntil: "2027-04-28",
  patterns: [{ adults: 2, double: 1 }],
  referenceCurrency: "USD",
  usdPresentation: 1.25,
  outputCurrency: "MGA",
  presentation: 5000,
  protections: { next: 10, second: 20, transport: 8 },
  optionsTitle: "OPTIONS_INTERDITES",
  rooming: { "2027-05-12": [{ lastName: "NOM_INTERDIT" }] },
};
q.stops[0].items[0].rate.name = "SERVICE_INTERDIT";
q.stops[0].photoCaption = "PHOTO_INTERDITE";
console.log(costSheet(q, 2, "2027-01-03", 1, "2027-01-04"));
