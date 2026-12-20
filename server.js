import { connect, init, run } from "./db.js";
import { iconScript } from "./icon-subset.js";
const env = process.env;
const agency = env.AGENCY || "demo";
const db =
  env.SAFARI_EPHEMERAL === "1"
    ? await connect()
    : await connect(env.DATABASE_URL, ".local");
await init(db, agency, agency === "demo");
if (
  env.SAFARI_EPHEMERAL === "1" &&
  env.SAFARI_REFERENCE === "1" &&
  agency === "demo"
) {
  const { saveReference } = await import("./reference.js");
  await db.tx(async (t) => {
    const call = (x) => run(t, agency, x);
    await saveReference(call, (await call()).clients[0].id);
  });
}
const files = {
  "/trip-options.js": "trip-options.js",
  "/pricing-rules.js": "pricing-rules.js",
  "/decimal.mjs": "node_modules/decimal.js/decimal.mjs",
  "/pictures.js": "pictures.js",
  "/places.js": "places.js",
  "/currencies.js": "currencies.js",
  "/cost-sheet.js": "cost-sheet.js",
  "/costing.js": "costing.js",
  "/criteria.js": "criteria.js",
  "/departures.js": "departures.js",
  "/reports.js": "reports.js",
  "/review.js": "review.js",
  "/review.css": "review.css",

  "/neutral-forms.css": "neutral-forms.css",
  "/theme.css": "theme.css",
  "/quote-document.css": "quote-document.css",
  "/quote-document.js": "quote-document.js",
  "/ui-sdk.js": "ui-sdk.js",
  "/ui/layer.css": "node_modules/@ui-sdk/core/dist/layer.css",
  "/motion.js": "motion.js",
  "/tour.js": "tour.js",
  "/tour.css": "tour.css",
  "/renew.js": "renew.js",
  "/catalog-extra.js": "catalog-extra.js",
  "/referentials.js": "referentials.js",
  "/referentials.css": "referentials.css",
  "/catalog-extra.css": "catalog-extra.css",
  "/contract-extra.js": "contract-extra.js",
  "/quote-extra.js": "quote-extra.js",

  "/dialog.js": "dialog.js",
  "/forms.css": "forms.css",
  "/guard.css": "guard.css",
  "/output.js": "output.js",
  "/finance.js": "finance.js",
  "/services.js": "services.js",
  "/scenarios.js": "scenarios.js",
  "/workflow.js": "workflow.js",
  "/ui.js": "ui.js",
  "/": "index.html",
  "/app.js": "app.js",
  "/demo.js": "demo.js",
  "/calc.js": "calc.js",
  "/style.css": "style.css",
  "/icons-full.js": "node_modules/lucide/dist/umd/lucide.min.js",
  "/dm.woff2":
    "node_modules/@fontsource-variable/dm-sans/files/dm-sans-latin-wght-normal.woff2",
};
const uiBundle = "node_modules/@ui-sdk/web/browser";
// A missing file would leave the page on its loading screen: stop here.
const missing = [];
for (const file of Object.values(files))
  if (!(await Bun.file(file).exists())) missing.push(file);
if (missing.length)
  throw Error("Fichiers introuvables : " + missing.join(", "));
const sources = Object.values(files).filter(
  (f) => f.endsWith(".js") && !f.startsWith("node_modules/"),
);
const icons = await iconScript(sources, "/icons-full.js");
const iconTag = '"' + Bun.hash(icons.script).toString(36) + '"';
// Browsers keep each file and ask whether it changed (304 when it did not).
function serve(req, file, immutable = false) {
  const tag =
    '"' + file.lastModified.toString(36) + "-" + file.size.toString(36) + '"';
  const headers = {
    "cache-control": immutable
      ? "public, max-age=31536000, immutable"
      : "no-cache",
    etag: tag,
  };
  if (req.headers.get("if-none-match") === tag)
    return new Response(null, { status: 304, headers });
  return new Response(file, { headers });
}
const server = Bun.serve({
  hostname: "127.0.0.1",
  port: env.PORT || 4317,
  maxRequestBodySize: 16000000,
  async fetch(req) {
    let u = new URL(req.url);
    if (!["127.0.0.1", "localhost"].includes(u.hostname))
      return new Response(null, { status: 403 });
    if (u.pathname === "/icons.js") {
      const headers = {
        "content-type": "text/javascript;charset=utf-8",
        "cache-control": "no-cache",
        etag: iconTag,
      };
      return req.headers.get("if-none-match") === iconTag
        ? new Response(null, { status: 304, headers })
        : new Response(icons.script, { headers });
    }
    if (Object.hasOwn(files, u.pathname))
      return serve(req, Bun.file(files[u.pathname]));
    // UI SDK's prebuilt browser bundle: its files import each other by
    // relative path. Only plain .js file names under that folder are served.
    // Chunk names carry a content hash, so they never change.
    if (/^\/ui\/web\/(chunks\/)?[\w.-]+\.js$/.test(u.pathname)) {
      const file = Bun.file(uiBundle + u.pathname.slice(3));
      if (!(await file.exists())) return new Response(null, { status: 404 });
      return serve(req, file, u.pathname.startsWith("/ui/web/chunks/"));
    }
    if (req.method === "GET") return new Response(null, { status: 404 });
    if (
      u.pathname != "/api" ||
      req.method != "POST" ||
      req.headers.get("origin") !== u.origin ||
      req.headers.get("content-type") !== "application/json"
    )
      return new Response(null, { status: 403 });
    try {
      let input = await req.json();
      const admin =
        !!env.SAFARI_ADMIN_TOKEN &&
        req.headers.get("authorization") === "Bearer " + env.SAFARI_ADMIN_TOKEN;
      let result = await db.tx((t) => run(t, agency, input, admin));
      return Response.json({ agency, result });
    } catch (e) {
      console.error(e.message);
      return Response.json(
        {
          error:
            e.code === "23503"
              ? "Dépendance existante ou référence inconnue."
              : e.code === "23505"
                ? "Ce code existe déjà."
                : e.code
                  ? "Données invalides."
                  : e.message,
        },
        { status: 400 },
      );
    }
  },
});
console.log(server.url.href + " · " + icons.names.length + " icônes");
