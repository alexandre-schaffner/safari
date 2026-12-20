# Recette Safari après a3101ad

Les données de recette sont fictives. Les tickets reprennent le [plan de validation #27](https://github.com/alexandre-schaffner/safari/issues/27). SumCost (#14) est exclu du périmètre à la demande du métier.

| Tickets | Vérifications reproductibles |
| --- | --- |
| #23, #24, #25, #28 | Sur les 900 demi-centimes, 83 écarts signalés sur a3101ad et aucun sur cette version. Trois unités à 1,005 donnent 3,02 €. Quatre repas à 20 € et un chauffeur à 2 € donnent 80 € de services et 2 € de transport. Les taux de 10, 20 et 8 % ne se cumulent pas. Une nuit à 10 % et trois à 20 % sur 400 € donnent 470 €. Le forfait M0 de 50 € porte la vente à 520 €. |
| #20, #21 | 180 km en charge et 400 à vide donnent 116 € de carburant à 10 L/100 km et 2 €/L, ou 36 € si le vide est inclus. Les trajets avant et après ajoutent 330 € pour un véhicule. Le dossier OPS relu conserve les 450 km à vide. |
| #1, #2, #5, #7, #26 | Le contrôle distingue les places occupées et les véhicules en conflit. Un départ au retour incohérent est refusé sans création partielle. Deux transferts du départ valide renvoient le même dossier. Un changement de quantité invalide la confirmation des frais en double. |
| #3, #4, #6 | Trois départs en V2 et deux clients homonymes permettent de contrôler les compteurs par série, le refus et la réouverture OPS. |
| #8 à #13, #15, #16, #18, #19 | Vérification des filtres croisés, périodes, homonymes, changements de cours, renouvellements, export CSV et conservation des photos par version. Avec 1,25 USD et 5 000 MGA pour 1 EUR en présentation, la Cost Sheet indique 4 000 MGA par USD. |
| #22, #29, #30 | [PDF synthétique](output/pdf/cost-sheet.pdf) limité à l’en-tête. Quatre adultes répartis en deux doubles occupent les chambres 1, 1, 2 et 2 sans changement des 265 € par personne. Face à A de 1 000 €, B de 1 120 € et C de 960 € donnent +120 € et −40 €. B V2 ne modifie pas le lien vers B V1. |

## Reproduire les contrôles

Exécuter `bun install --frozen-lockfile`, puis `bun test`. Pour le PDF, dans un environnement Python isolé, exécuter `python -m pip install pymupdf==1.26.7` puis `python scripts/check-sheet.py`. Le test extrait le texte et compte les pages. Le rendu MuPDF adapte la grille HTML en tableau. Le dialogue d’impression natif du navigateur reste à vérifier séparément.

## Rapprochement privé avec GranIT (#17)

La commande `bun scripts/reconcile.js` émet les entrées, les montants attendus, les montants obtenus et le détail des calculs. Les dix cas et la variante utilisent le tarif source avant arrondi. Les totaux de vente ci-dessous sont en euros.

| Cas | Vente attendue et obtenue | Par personne |
| --- | ---: | ---: |
| Duo | 200 | 100 |
| Circuit à quatre | 1 060 | 265 |
| Famille | 120 | 30 |
| Douze voyageurs avec guide et accompagnateur | 530 | 44,17 |
| Deux véhicules | 530 | 132,50 |
| Intersaison et M0 | 520 | 520 |
| Vol USD et hôtel MGA | 605 | 151,25 |
| Vide avant et après | 595 | 148,75 |
| N+1 | 218 | 54,50 |
| N+2 et variante N+3 avec alerte | 228 | 57 |

Pour comparer une extraction indépendante, préparer hors dépôt un objet JSON avec chaque identifiant de cas comme clé et les valeurs GranIT au format de la section `financial`. Lancer `bun scripts/reconcile.js /chemin/prive/granit.json`. La commande signale le premier champ différent par cas et échoue si une valeur manque ou diffère. Conserver en privé la date, la version de GranIT, les données contractuelles, les impressions et les estimations séparées. Vérifier les détails journaliers à l’aide des traces de lignes, puis consigner la cause, la décision et le test de chaque écart.

Aucun export indépendant GranIT n’était disponible. Les règles de vente contractuelle et de repli, le mode Usuel sans minimum et la sélection exclusive d’une option de transport restent des hypothèses à confirmer. Les catégories, ratios historiques et l’import Flat File restent également à confronter à GranIT.
