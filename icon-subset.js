// Builds /icons.js at server start: only the Lucide icons named in the app's
// sources (about 60 of 2 500), plus the small part of Lucide that swaps
// <i data-lucide> for <svg>. A name the scan missed loads the full library.
import * as lucide from "./node_modules/lucide/dist/esm/iconsAndAliases.mjs";

const pascal = (name) =>
  name.replace(/(?:^|-)([a-z0-9])/g, (_, c) => c.toUpperCase());

export async function iconNames(files) {
  const names = new Set();
  for (const file of files) {
    const text = await Bun.file(file).text();
    for (const [, name] of text.matchAll(
      /["'`=]([a-z][a-z0-9]*(?:-[a-z0-9]+)*)["'`]/g,
    ))
      if (Array.isArray(lucide[pascal(name)])) names.add(name);
  }
  return [...names].sort();
}

// Mirrors lucide's replaceElement: same attributes, classes and aria-hidden.
function runtime(icons, fullUrl) {
  const NS = "http://www.w3.org/2000/svg";
  const base = {
    xmlns: NS,
    width: 24,
    height: 24,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    "stroke-width": 2,
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
  };
  const templates = new Map();
  function template(name) {
    if (!templates.has(name)) {
      const svg = document.createElementNS(NS, "svg");
      for (const [k, v] of Object.entries(base)) svg.setAttribute(k, v);
      for (const [tag, attrs] of icons[name]) {
        const child = document.createElementNS(NS, tag);
        for (const [k, v] of Object.entries(attrs)) child.setAttribute(k, v);
        svg.append(child);
      }
      templates.set(name, svg);
    }
    return templates.get(name).cloneNode(true);
  }
  let full = null;
  function loadFull() {
    full ??= new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = fullUrl;
      script.onload = resolve;
      script.onerror = reject;
      document.head.append(script);
    });
    // The full build replaces window.lucide and draws what is left.
    return full.then(() => window.lucide.createIcons());
  }
  function createIcons({ root = document } = {}) {
    let missing = false;
    for (const el of root.querySelectorAll("[data-lucide]")) {
      if (el.namespaceURI === NS) continue;
      const name = el.getAttribute("data-lucide");
      if (!icons[name]) {
        missing = true;
        continue;
      }
      const svg = template(name);
      const own = Array.from(el.attributes);
      if (
        !own.some(
          (a) =>
            a.name.startsWith("aria-") ||
            a.name === "role" ||
            a.name === "title",
        )
      )
        svg.setAttribute("aria-hidden", "true");
      for (const a of own)
        if (a.name !== "class") svg.setAttribute(a.name, a.value);
      svg.setAttribute(
        "class",
        ["lucide", "lucide-" + name, ...el.classList].join(" "),
      );
      el.replaceWith(svg);
    }
    if (missing) loadFull().catch(() => {});
  }
  window.lucide = { icons, createIcons };
}

export async function iconScript(files, fullUrl) {
  const names = await iconNames(files);
  const icons = Object.fromEntries(
    names.map((name) => [name, lucide[pascal(name)]]),
  );
  return {
    names,
    script: `(${runtime})(${JSON.stringify(icons)}, ${JSON.stringify(fullUrl)});\n`,
  };
}
