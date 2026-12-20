// Guided tour: walks through every screen of Safari without changing data.
// The app supplies navigation (go), the current view (where) and whether a
// quote is open (hasQuote). Step texts are static and trusted HTML.
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const narrow = matchMedia("(max-width: 560px)");
const seen = "safari:tour";
const k = (x) => `<kbd>${x}</kbd>`;

const steps = [
  {
    title: "Bienvenue dans Safari",
    body: `Safari prépare des cotations de circuits : vous ajustez une étape et le prix de vente par personne se recalcule aussitôt. Cette visite parcourt l’éditeur de devis, puis chaque rubrique. Elle ne modifie aucune donnée.<br><br>Avancez avec ${k("→")}, reculez avec ${k("←")}, quittez avec ${k("Échap")}.`,
  },
  {
    target: "header nav",
    title: "Cinq rubriques",
    body: "<b>Cotations</b> liste les devis. <b>Clients</b>, <b>Fournisseurs</b> et <b>Contrats</b> portent les conditions et les tarifs. <b>Référentiels</b> regroupe localités, saisons, frais et cours de change. Pour une agence vierge, commencez par les Référentiels, puis Fournisseurs, Contrats et Clients.",
  },
  {
    view: ["", 0],
    target: ".top .path",
    title: "Référence et versions",
    body: "Chaque devis porte une référence séquentielle par client. Le bouton <b>V</b> ouvre l’historique : chaque enregistrement fige une version, consultable ensuite en lecture seule.",
  },
  {
    view: ["", 0],
    target: ".top .actions",
    title: "Paramétrer et enregistrer",
    body: "L’état indique si le brouillon diffère de la version ouverte. <b>Paramètres</b> règle dates, voyageurs, chambres, saison, guide et jusqu’à 60 départs supplémentaires. <b>Enregistrer</b> crée une nouvelle version sur la même référence. Un devis verrouillé s’ouvre en lecture seule : <b>Amender</b> en prépare une version modifiable.",
  },
  {
    view: ["", 0],
    target: ".top h1",
    title: "Titre et résumé",
    body: "Le crayon renomme le voyage. Juste dessous : client, dates, effectif et durée, recalculés à chaque modification.",
  },
  {
    view: ["", 0],
    target: ".tabs",
    title: "Trois vues du même devis",
    body: "<b>Itinéraire</b> pour la saisie, <b>Coûts internes</b> pour le contrôle interne, <b>Présentation client</b> pour le document. <b>Replier</b> réduit toutes les étapes pour comparer leurs sous-totaux.",
  },
  {
    view: ["", 0],
    target: ".leg .stage",
    title: "Une étape",
    body: "Le jour et la date se déduisent du départ. Cliquez le nom pour changer de destination : Safari propose le trajet le plus court. <b>−</b> et <b>+</b> ajustent les nuits et les kilomètres supplémentaires, zéro nuit convient au retour. Le chevron replie l’étape.",
  },
  {
    view: ["", 0],
    target: [".leg:not(.folded) .service", ".leg .stage"],
    title: "Une prestation",
    body: "Chaque ligne affiche quantité × tarif et coût net. Cliquez-la pour changer de contrat, de pension, de chambre ou d’horaire, appliquer un multiplicateur, un coût manuel ou une durée propre. Un transport couvrant plusieurs étapes se saisit une seule fois, à la première.",
  },
  {
    view: ["", 0],
    target: [".leg:not(.folded) .foot", ".leg .stage"],
    title: "Ajouter une prestation",
    body: "Filtrez par région et catégorie, puis choisissez un contrat. Sa note interne, sa validité et ses départs garantis s’affichent avant validation. Les services liés s’ajoutent en cascade, puis restent indépendants.",
  },
  {
    view: ["", 0],
    target: '[data-a="addstop"]',
    title: "Ajouter une étape",
    body: "Ajoutez les étapes dans l’ordre du circuit. Chacune porte son trajet entrant, ses kilomètres et son nombre de nuits.",
  },
  {
    view: ["", 0],
    target: "aside .hero",
    title: "Prix par personne",
    body: "Le prix se recompose à chaque saisie. Après une modification, l’écart avec la version ouverte s’affiche dessous. Sur mobile, une barre fixe garde ce prix à portée de main.",
  },
  {
    view: ["", 0],
    target: "aside .details",
    title: "Du net au prix de vente",
    body: "Coût net, majoration, commission, remise, taxe et frais de dossier mènent au prix de vente. La majoration se modifie directement ici. <b>Ajuster les prix</b> ouvre le mode Net ou Vente, le prorata de saison, les majorations par rôle et les frais.",
  },
  {
    view: ["", 0],
    target: ["aside .warning", "aside .breakdown"],
    title: "Alertes et répartition",
    body: "Les alertes signalent un tarif manquant, une règle ambiguë ou un contrat hors validité : vérifiez-les avant envoi. La barre de couleurs répartit les achats par type de prestation, avec les couleurs des lignes.",
  },
  {
    view: ["", 1],
    target: ".grid > section",
    title: "Coûts internes",
    body: "Le détail interne de chaque ligne : unités, tarifs, devises, conversions, majorations et conditions de paiement. <b>RTF interne</b> et <b>Imprimer</b> l’exportent. Elle contient vos marges : ne l’envoyez pas au client.",
  },
  {
    view: ["", 2],
    target: ['.tabs [data-a="output"]', ".tabs"],
    title: "Options de présentation",
    body: "Choisissez la devise (EUR, MGA ou USD), puis la visibilité, l’ordre et les sauts de page des quinze blocs. Nommez un modèle pour le réutiliser dans l’agence et le proposer depuis la fiche client.",
  },
  {
    view: ["", 2],
    target: ".grid > section",
    title: "Document client",
    body: "L’aperçu du document : prix, variantes, départs, itinéraire, chambres, clauses, photos et acompte. <b>Imprimer / PDF</b> ou <b>RTF</b> l’exportent. Relisez textes et alertes avant envoi. Le statut Envoyé n’envoie rien.",
  },
  {
    view: ["quotes"],
    target: ".page",
    title: "Liste des cotations",
    body: "Tous les devis avec client, départ et prix par personne. <b>Nouvelle cotation</b> propose la date du jour. Cliquez une ligne pour l’ouvrir, l’icône copie la duplique en nouveau brouillon.",
  },
  {
    view: ["quotes"],
    target: ".tools",
    title: "Rechercher et filtrer",
    body: "La recherche couvre aussi vendeurs, séries et contacts. <b>Filtres</b> affine par client, vendeur, série, état, envoi, verrouillage ou dates de départ, autres départs inclus. <b>Imprimer</b> sort la liste affichée.",
  },
  {
    view: ["clients"],
    target: ".page",
    title: "Clients",
    body: "Agences ou particuliers : marché, langue, devise, adresse et contacts. Les majorations par série, les commissions et les remises saisonnières sont reprises dans chaque nouveau devis, comme le modèle de présentation du client.",
  },
  {
    view: ["suppliers"],
    target: ".page",
    title: "Fournisseurs",
    body: "Les prestataires, filtrables par chaîne, catégorie et géographie, avec bureaux de réservation et de comptabilité. Un fournisseur lié à un contrat ne peut pas être supprimé. Les listes s’impriment ou s’exportent en CSV.",
  },
  {
    view: ["contracts"],
    target: ".page",
    title: "Contrats",
    body: "Un contrat porte périodes, unités, pensions, règles enfants, paliers de groupe, suppléments datés et échéances. Net et vente se calculent dans les deux sens par la majoration. L’icône copie prépare la même fiche sur une autre période.",
  },
  {
    view: ["contracts"],
    target: ['[data-a="revise"]', ".tools"],
    title: "Réviser les tarifs",
    body: "Filtrez la liste, puis révisez jusqu’à 500 contrats d’un coup : copie annuelle, ajustement en pourcentage, conversion ou calcul net ↔ vente. Un aperçu précède la confirmation, traitée en une seule transaction.",
  },
  {
    view: ["catalog"],
    target: ".ref-rail",
    title: "Référentiels",
    body: `Les rubriques sont classées par usage : tarifs, géographie, trajets, commercial et documents. Ces valeurs alimentent contrats et devis : un nouveau devis reprend le dernier cours en vigueur. La recherche parcourt toutes les rubriques, ${k("/")} y place le curseur. Dans Distances, comparez le trajet le plus court et le plus rapide.`,
  },
  {
    title: "Saisie rapide au clavier",
    body: `Dans un formulaire, ${k("←")} ${k("→")} sur un onglet changent de rubrique, ${k("⌘")} ou ${k("Ctrl")} + ${k("Entrée")} valide, ${k("Échap")} propose de conserver la saisie. Pour un devis existant, le pied du formulaire compare le prix par personne au devis ouvert.`,
  },
  {
    target: "header .tour-start",
    title: "Bonne cotation",
    body: "Relancez la visite à tout moment depuis <b>Visite guidée</b>. En quittant, vous retrouvez l’écran où vous étiez.",
  },
];

let ui = null;

export const tourButton = () =>
  '<button type="button" class="tour-start ghost" title="Visite guidée" aria-label="Visite guidée"><i data-lucide="compass"></i>Visite guidée</button>';

// Offers the tour once per browser, on the first visit.
export function offerTour(app) {
  if (localStorage.getItem(seen)) return;
  startTour(app);
}

export function startTour(app) {
  if (ui || document.querySelector("dialog[open]")) return;
  localStorage.setItem(seen, "1");
  const list = steps.filter((s) => !s.view || s.view[0] || app.hasQuote());
  const origin = { ...app.where(), scroll: scrollY };
  const back = document.activeElement;
  const root = document.createElement("div");
  root.className = "tour";
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-modal", "true");
  root.setAttribute("aria-labelledby", "tour-title");
  root.setAttribute("aria-describedby", "tour-body");
  root.innerHTML = `<div class="tour-shade"></div><div class="tour-hole" aria-hidden="true"></div>
<section class="tour-card"><div class="tour-head"><small class="tour-count" aria-live="polite"></small><button type="button" class="ghost tour-close" title="Quitter la visite" aria-label="Quitter la visite"><i data-lucide="x"></i></button></div>
<h2 id="tour-title"></h2><p id="tour-body"></p><div class="tour-progress"><i></i></div>
<div class="tour-foot"><button type="button" class="ghost tour-skip">Quitter</button><span class="space"></span><button type="button" class="tour-prev"><i data-lucide="arrow-left"></i>Précédent</button><button type="button" class="primary tour-next">Suivant<i data-lucide="arrow-right"></i></button></div></section>`;
  document.body.append(root);
  document.body.classList.add("touring");
  const $ = (s) => root.querySelector(s);
  const card = $(".tour-card"),
    hole = $(".tour-hole"),
    shade = $(".tour-shade");
  let index = 0,
    target = null,
    frame = 0;

  function find(step) {
    for (const s of [step.target || []].flat()) {
      const el = document.querySelector(s);
      if (el && el.getClientRects().length) return el;
    }
    return null;
  }

  function show(i) {
    index = Math.max(0, Math.min(list.length - 1, i));
    const step = list[index];
    if (step.view) {
      const now = app.where();
      if (
        now.section !== step.view[0] ||
        (step.view[1] != null && now.tab !== step.view[1])
      )
        app.go(step.view[0], step.view[1]);
    }
    target = find(step);
    $("#tour-title").textContent = step.title;
    $("#tour-body").innerHTML = step.body;
    $(".tour-count").textContent = index + 1 + " / " + list.length;
    $(".tour-progress i").style.width = ((index + 1) / list.length) * 100 + "%";
    $(".tour-prev").hidden = index === 0;
    const last = index === list.length - 1;
    $(".tour-next").innerHTML = last
      ? 'Terminer<i data-lucide="check"></i>'
      : index === 0
        ? 'Commencer<i data-lucide="arrow-right"></i>'
        : 'Suivant<i data-lucide="arrow-right"></i>';
    $(".tour-skip").textContent = index === 0 ? "Plus tard" : "Quitter";
    globalThis.lucide?.createIcons();
    if (target) {
      const r = target.getBoundingClientRect();
      if (r.top < 72 || r.bottom > innerHeight - 24)
        target.scrollIntoView({
          block: r.height > innerHeight * 0.6 ? "start" : "center",
        });
    }
    place();
    if (!calm.matches)
      card.animate(
        [
          { opacity: 0, translate: "0 6px" },
          { opacity: 1, translate: "0 0" },
        ],
        { duration: 240, easing: "cubic-bezier(.22, 1, .36, 1)" },
      );
    $(".tour-next").focus({ preventScroll: true });
  }

  function place() {
    const pad = 6,
      gap = 14,
      edge = 16;
    const vw = innerWidth,
      vh = innerHeight;
    root.classList.toggle("tour-free", !target);
    card.classList.remove("tour-docked");
    card.style.left = card.style.top = "";
    if (!target) return;
    const r = target.getBoundingClientRect();
    const box = {
      left: Math.max(r.left - pad, 4),
      top: Math.max(r.top - pad, 4),
      right: Math.min(r.right + pad, vw - 4),
      bottom: Math.min(r.bottom + pad, vh - 4),
    };
    const [l, t, r2, b] = [box.left, box.top, box.right, box.bottom].map(
      (x) => x + "px",
    );
    shade.style.clipPath = `polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${l} ${t}, ${l} ${b}, ${r2} ${b}, ${r2} ${t}, ${l} ${t})`;
    Object.assign(hole.style, {
      left: box.left + "px",
      top: box.top + "px",
      width: Math.max(box.right - box.left, 0) + "px",
      height: Math.max(box.bottom - box.top, 0) + "px",
    });
    const w = card.offsetWidth,
      h = card.offsetHeight;
    // Narrow screens dock the card at the bottom: keep the target above it.
    if (narrow.matches) {
      if (r.bottom > vh - h - gap && r.top > 72) scrollBy(0, r.top - 72);
      return;
    }
    const clampX = (x) => Math.min(Math.max(x, edge), vw - w - edge);
    const clampY = (y) => Math.min(Math.max(y, edge), vh - h - edge);
    let left, top;
    if (vh - box.bottom >= h + gap + edge) {
      top = box.bottom + gap;
      left = clampX(box.left);
    } else if (box.top >= h + gap + edge) {
      top = box.top - h - gap;
      left = clampX(box.left);
    } else if (vw - box.right >= w + gap + edge) {
      left = box.right + gap;
      top = clampY(box.top);
    } else if (box.left >= w + gap + edge) {
      left = box.left - w - gap;
      top = clampY(box.top);
    } else {
      card.classList.add("tour-docked");
      return;
    }
    card.style.left = left + "px";
    card.style.top = top + "px";
  }

  const replace = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      if (target && !target.isConnected) target = find(list[index]);
      place();
    });
  };

  function end() {
    removeEventListener("resize", replace);
    removeEventListener("scroll", replace, true);
    document.removeEventListener("keydown", keys, true);
    root.remove();
    document.body.classList.remove("touring");
    ui = null;
    const now = app.where();
    if (now.section !== origin.section || now.tab !== origin.tab)
      app.go(origin.section, origin.tab);
    scrollTo(0, origin.scroll);
    (back?.isConnected ? back : document.querySelector(".tour-start"))?.focus({
      preventScroll: true,
    });
  }

  function keys(e) {
    if (e.key === "Escape") end();
    else if (e.key === "ArrowRight")
      index < list.length - 1 ? show(index + 1) : end();
    else if (e.key === "ArrowLeft") show(index - 1);
    else if (e.key === "Tab") {
      const items = [...card.querySelectorAll("button:not([hidden])")];
      const at = items.indexOf(document.activeElement);
      const next = e.shiftKey
        ? at <= 0
          ? items.length - 1
          : at - 1
        : at === items.length - 1
          ? 0
          : at + 1;
      items[next].focus();
    } else return;
    e.preventDefault();
    e.stopPropagation();
  }

  $(".tour-next").onclick = () =>
    index < list.length - 1 ? show(index + 1) : end();
  $(".tour-prev").onclick = () => show(index - 1);
  $(".tour-skip").onclick = end;
  $(".tour-close").onclick = end;
  addEventListener("resize", replace);
  addEventListener("scroll", replace, true);
  document.addEventListener("keydown", keys, true);
  ui = { end };
  show(0);
}
