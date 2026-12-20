import { connect, init, run } from "./db.js";
const env = process.env;
const agency = env.AGENCY || "demo";
const db =
  env.SAFARI_EPHEMERAL === "1"
    ? await connect()
    : await connect(env.DATABASE_URL, ".local");
await init(db, agency, agency === "demo");
const files = {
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
  "/icons.js": "node_modules/lucide/dist/umd/lucide.min.js",
  "/dm.woff2":
    "node_modules/@fontsource-variable/dm-sans/files/dm-sans-latin-wght-normal.woff2",
};
const uiBundle = "node_modules/@ui-sdk/web/browser";
const server = Bun.serve({
  hostname: "127.0.0.1",
  port: env.PORT || 4317,
  maxRequestBodySize: 16000000,
  async fetch(req) {
    let u = new URL(req.url);
    if (!["127.0.0.1", "localhost"].includes(u.hostname))
      return new Response(null, { status: 403 });
    if (Object.hasOwn(files, u.pathname))
      return new Response(Bun.file(files[u.pathname]));
    // UI SDK's prebuilt browser bundle: its files import each other by
    // relative path. Only plain .js file names under that folder are served.
    if (/^\/ui\/web\/(chunks\/)?[\w.-]+\.js$/.test(u.pathname))
      return new Response(Bun.file(uiBundle + u.pathname.slice(3)));
    if (
      u.pathname != "/api" ||
      req.method != "POST" ||
      req.headers.get("origin") !== u.origin ||
      req.headers.get("content-type") !== "application/json"
    )
      return new Response(null, { status: 403 });
    try {
      let input = await req.json();
      let result = await db.tx((t) => run(t, agency, input));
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
console.log(server.url.href);
