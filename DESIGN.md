# Safari · poste de cotation

L’éditeur privilégie la lecture et la comparaison de montants. La palette neutre sépare la navigation blanche, les étapes gris clair et le prix par personne sur graphite. L’indigo identifie les réglages actifs, le focus et les écarts. DM Sans est servie localement avec des chiffres tabulaires. Les prix s’alignent à droite. Les couleurs des prestations correspondent à la répartition des achats.

Les surfaces et les états de survol suivent les principes de [Geist](https://vercel.com/geist/colors). Les chiffres contrastés et les repères circulaires s’inspirent de l’écran Earn du [guide Aave Pro](https://aave.com/blog/aave-pro-user-guide). Le fond des longues grilles reste clair.

À partir de 1 230 px, la navigation se place à gauche. Sur un écran plus étroit, elle revient en haut. L’itinéraire reste le point d’entrée. L’édition d’une nuit ou d’un trajet conserve la position dans le devis. Le vendeur peut replier les étapes pour comparer les coûts. Le récapitulatif du devis mesure les écarts depuis la dernière version. Sur mobile, une barre fixe conserve le prix à portée de main.

## Saisie

Les fiches longues ont une navigation latérale à partir de 760 px et des onglets horizontaux sur écran étroit. Les options spécialisées restent repliées. Les onglets Hébergement et Transport suivent la catégorie et l’unité du contrat. Les dates, tarifs et unités proposés restent modifiables. Les actions de validation et d’annulation restent accessibles pendant le défilement.

Pour un devis existant, le montant du formulaire compare la proposition au devis ouvert avant modification. Les erreurs locales ramènent au premier champ en cause. Une demande de fermeture après saisie propose de reprendre ou d’abandonner sans superposer un second dialogue. Le statut enregistré du devis dépend toujours de la sauvegarde de sa version.

## Références

Les références Taste Labs consultées sont les parcours « Drafting sales quote with terms and tax », « Editing sent quote and duplicating » et « Adding line items and scope sections ». Les choix retenus sont les quantités et prix alignés, le réglage du pourcentage à côté du total et le titre modifiable directement. Aucune capture externe n’est intégrée.

## Cotation contextuelle

Le formulaire présente un choix principal par rubrique. Les options actives restent repérables une fois repliées. Sur mobile, les rubriques défilent horizontalement et le prix avec les actions reste visible. Une plage de départs demande sa dernière date. Le retour prévu reste accessible en repassant au départ fixe avant validation.

Le contrat détermine les champs de prestation. Les valeurs automatiques apparaissent en exemple dans les champs numériques vides. Effacer une durée ou un nombre de véhicules rétablit le calcul automatique. Le vendeur peut essayer plusieurs contrats et retrouver sa saisie pour chacun tant que la fenêtre reste ouverte. Seul le contrat retenu est appliqué au devis. Les versions enregistrées restent indépendantes.

## Identité et catalogue

Le mot-symbole « safari » en bas de casse remplace la flèche. Le dessin SVG utilise le graphite de l’interface et réserve l’indigo au point du i. La largeur passe de 90 à 69 px sur écran étroit.

Dans les contrats, le choix explicite du type de prestation prime sur l’activité principale du fournisseur. Le résumé du tarif affiche le net de base dans la devise du contrat, sans conversion. Les options non applicables restent en mémoire durant la saisie. Un changement qui retire des réglages enregistrés demande confirmation. Les fournisseurs conservent leurs activités secondaires via les contrats liés.

## Profondeur et mouvement

À partir de 1 230 px, la navigation repose sur le fond gris et le travail sur une feuille claire aux angles arrondis. Les surfaces au repos portent un filet de 1 px. Seuls les éléments flottants (dialogues, notification, pastille de navigation, carte de prix) portent une ombre. Les jetons et ces règles vivent dans `theme.css`, chargé en dernier.

Le mouvement signale un changement d’état, jamais une décoration. La pastille de navigation glisse vers la rubrique ouverte. Un changement d’écran ou d’onglet fait apparaître le contenu en 320 ms. Le prix par personne se recompose quand il change. Les dialogues, les panneaux repliables et la notification s’ouvrent et se ferment en place. Toutes les durées suivent une décélération exponentielle et sont neutralisées si le système demande moins d’animations. La logique vit dans `motion.js`.

## Comportement des composants

Les composants interactifs reposent sur UI SDK (`@ui-sdk/web`, version figée 0.1.0-beta.25) : le menu Filtres (`ui-popover`), la recherche dans les longues listes (`ui-combobox`), les rubriques des formulaires et les vues du devis (`ui-tabs`). UI SDK gère le placement, le clavier, le focus et l’ARIA. Safari ne fournit que le style, dans `theme.css`. La liste native reste la source de vérité. La recherche ne fait qu’y choisir une option et déclenche les événements habituels. Les fichiers sont servis depuis `node_modules/@ui-sdk/web/browser` et chargés par `ui-sdk.js` avant `app.js`.

## Référentiels

La page sépare l’index des rubriques et la liste ouverte. L’index range les seize rubriques par usage : Tarifs, Géographie, Trajets, Commercial et Documents. Il affiche le nombre de fiches de chaque rubrique. La rubrique ouverte est mémorisée d’une visite à l’autre. Sous 1 000 px, l’index devient une rangée de pastilles qui défile horizontalement.

La recherche parcourt toutes les rubriques, sans tenir compte des accents. Pendant la saisie, l’index affiche le nombre de résultats par rubrique et estompe les rubriques sans résultat. Si la rubrique ouverte ne contient rien, la page propose les rubriques qui contiennent le terme. Entrée ouvre la première d’entre elles. `/` place le curseur dans la recherche, Échap l’efface, ↓ et ↑ parcourent les fiches.

Chaque rubrique a ses propres colonnes. Les montants, cours, distances et durées s’alignent à droite en chiffres tabulaires. Le cours le plus récent déjà en vigueur porte la mention « En vigueur ». Le barème par défaut porte la mention « Par défaut ». Une localité sans code ou sans tronçon porte un repère orange. Les saisons suivent l’ordre du calendrier, sur une frise par année. Chaque niveau y a sa couleur, du bleu (basse) au rouge (pointe). La frise signale les jours sans saison. Un segment ouvre la saison concernée. Le calcul d’itinéraire de Distances présente le trajet le plus court et le plus rapide sur deux lignes comparables. Une rubrique vide explique son usage et propose de créer la première fiche. La logique vit dans `referentials.js`, le style dans `referentials.css`, chargé après `theme.css`.
