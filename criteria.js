export const geography = {
  country: "Pays",
  region: "Région",
  placeKey: "Localité",
  group: "Groupe / chaîne",
};
export function locationOf(s = {}) {
  return {
    ...s,
    placeKey:
      s.locationPreset && s.locationPreset !== "none"
        ? s.locationPreset
        : s.place && JSON.stringify([s.country, s.region, s.place]),
  };
}
export function cascade(rows, controls, empty = "") {
  const parents = [];
  for (const key of Object.keys(geography)) {
    const input = controls[key];
    if (!input) continue;
    const available = rows.filter((r) =>
      parents.every(
        (k) => controls[k].value === empty || r[k] === controls[k].value,
      ),
    );
    const choices = new Map(
      available
        .filter((r) => r[key])
        .map((r) => [
          r[key],
          key === "placeKey"
            ? [r.place, r.region, r.country].filter(Boolean).join(" · ")
            : r[key],
        ]),
    );
    const old = input.value;
    input.replaceChildren(
      new Option(empty || "Tous", empty),
      ...[...choices]
        .sort((a, b) => a[1].localeCompare(b[1], "fr"))
        .map(([id, name]) => new Option(name, id)),
    );
    input.value = choices.has(old) ? old : empty;
    if (key !== "group") parents.push(key);
  }
}
export function tagGroups(db, scopes) {
  return db.catalog
    .filter((f) => f.category === "families" && scopes.includes(f.scope))
    .map((f) => ({
      ...f,
      values: db.catalog.filter(
        (t) => t.category === "tags" && t.family === f.id,
      ),
    }));
}
export function accepts(groups, ids, supplier, contract) {
  return groups.every((g) => {
    const chosen = g.values.filter((x) => ids.includes(x.id));
    return (
      !chosen.length ||
      chosen.some((t) =>
        (g.scope === "contracts" ? contract : supplier)?.tags?.includes(t.id),
      )
    );
  });
}
function choices(host, groups, ids, editing) {
  for (const g of groups) {
    const set = document.createElement("fieldset");
    const title = document.createElement("legend");
    title.textContent = g.name;
    set.append(title);
    for (const x of g.values) {
      const inactive = x.inactive === "Oui";
      if (editing && inactive && !ids.includes(x.id)) continue;
      const label = document.createElement("label"),
        box = document.createElement("input");
      box.type = "checkbox";
      box.name = "tag";
      box.value = x.id;
      box.checked = ids.includes(x.id);
      label.append(box, x.name + (inactive ? " (inactive)" : ""));
      set.append(label);
    }
    if (set.children.length > 1) host.append(set);
  }
}
const checked = (host) =>
  Array.from(host.querySelectorAll("input[name=tag]:checked"), (x) => x.value);
export function assignment(form, db, scope, data) {
  const host = document.createElement("details");
  host.className = "classify full";
  const title = document.createElement("summary");
  host.append(title);
  choices(host, tagGroups(db, [scope]), data.tags || [], true);
  const update = () =>
    (title.textContent =
      "Catégories complémentaires · " + checked(host).length);
  host.onchange = update;
  update();
  if (host.children.length > 1) form.querySelector(".form-panel").append(host);
  return () => checked(host);
}
export function advanced(host, db, scopes, ids, change) {
  const groups = tagGroups(db, scopes);
  const bar = document.createElement("div");
  bar.className = "criteria";
  host.append(bar);
  function draw() {
    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.textContent = "Catégories · " + ids.length;
    bar.replaceChildren(trigger);
    for (const g of groups)
      for (const x of g.values.filter((t) => ids.includes(t.id))) {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.textContent = g.name + " · " + x.name + " ×";
        chip.onclick = () => set(ids.filter((id) => id !== x.id));
        bar.append(chip);
      }
    trigger.onclick = () => {
      const dlg = document.createElement("dialog");
      dlg.className = "classify";
      const panels = document.createElement("div");
      for (const scope of scopes) {
        const side = document.createElement("section"),
          title = document.createElement("h3");
        title.textContent = scope === "contracts" ? "Contrats" : "Fournisseurs";
        side.append(title);
        choices(
          side,
          groups.filter((g) => g.scope === scope),
          ids,
          false,
        );
        if (side.children.length === 1)
          side.append("Créez des catégories dans Référentiels.");
        side.onchange = () => {
          title.textContent =
            (scope === "contracts" ? "Contrats" : "Fournisseurs") +
            " · " +
            checked(side).length;
        };
        side.onchange();
        panels.append(side);
      }
      dlg.append(panels);
      for (const action of ["Annuler", "Effacer", "Appliquer"]) {
        const b = document.createElement("button");
        b.type = "button";
        b.textContent = action;
        b.onclick = () => {
          if (action === "Effacer") {
            for (const el of dlg.querySelectorAll("input")) el.checked = false;
            for (const side of panels.children) side.onchange();
            return;
          }
          if (action === "Appliquer") set(checked(dlg));
          dlg.close();
        };
        dlg.append(b);
      }
      document.body.append(dlg);
      dlg.onclose = () => dlg.remove();
      dlg.showModal();
    };
  }
  function set(next) {
    ids = next;
    draw();
    change(ids);
  }
  draw();
  return {
    reset: () => set([]),
    matches: (s, c) => accepts(groups, ids, s, c),
  };
}
export function overlaps(row, from, to, exclude) {
  if (from && to && from > to) return false;
  if (!from && !to) return true;
  const hit = (!from || row.to >= from) && (!to || row.from <= to);
  return exclude ? !hit : hit;
}
