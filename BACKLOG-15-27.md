# Safari · Tickets 15 à 27

Descriptions récupérées dans les événements de création GitHub du dépôt alexandre-schaffner/safari. La liste des issues est vide au moment du contrôle. Leur état actuel reste à confirmer. Les cases proviennent des descriptions initiales.

- [#17](#ticket-17) [P0] Tests — Comparer les calculs de cinq cotations de référence
- [#20](#ticket-20) [P0] Transport — combiner forfait journalier, kilomètres et minimum par véhicule
- [#21](#ticket-21) [P0] Transport — tarifer un retour à vide sur plusieurs jours
- [#23](#ticket-23) [P0] Cotation — conserver la précision des tarifs et vérifier les arrondis par niveau
- [#27](#ticket-27) [P0] Cotation — automatiser un test de bout en bout du coût net par rubrique
- [#22](#ticket-22) [P1] Cost Sheet — limiter l’aperçu et le PDF aux seuls champs de l’en-tête
- [#24](#ticket-24) [P1] Chauffeur — rattacher les prestations annexes au transport une seule fois
- [#25](#ticket-25) [P1] Cotation — distinguer la protection tarifaire P de la marge par prestation
- [#26](#ticket-26) [P1] Services — distinguer gratuité, prix manquant et prestation exclue
- [#15](#ticket-15) [P2] Référentiels — Administrer les devises et leurs cours datés
- [#16](#ticket-16) [P2] Référentiels — Répercuter les renommages sans altérer les devis figés
- [#18](#ticket-18) [P2] Fournisseurs — Vérifier et compléter les états imprimables et CSV
- [#19](#ticket-19) [P2] Documents — Centraliser et réutiliser les photos

## Ticket 17

**[P0] Tests — Comparer les calculs de cinq cotations de référence** · [GitHub](https://github.com/alexandre-schaffner/safari/issues/17)

### Objectif

Utiliser exclusivement des cas synthétiques ou anonymisés.

### Critères de validation proposés

- [ ] Couvrir un duo, une famille avec enfants, un groupe avec guide et chauffeur, un séjour intersaison et un circuit multidevise avec vols.
- [ ] Comparer les deux applications ligne par ligne à données égales, y compris taux, frais, arrondis et total par personne. Documenter chaque écart.

### Parcours et test de recette

Construire cinq jeux de données fictifs avec les mêmes dates, pensions, unités, capacités et taux dans les deux applications. Renseigner les montants attendus depuis une référence indépendante. Conserver les références attendues par ligne dans les tests et documenter les écarts encore ouverts.

1. Duo, double sur 2 nuits, trajet A–B de 80 km en 3 h contre 100 km en 2 h. Vérifier les deux itinéraires et le sens inverse.
2. Deux adultes et deux enfants aux bornes inclusives du barème, avec puis sans partage.
3. Douze voyageurs, un guide et un chauffeur. Contrôler gratuités, chambres et minimum véhicule.
4. Quatre nuits dont une à 10 % et trois à 20 %. Attendre une majoration pondérée de 17,5 % au net à date fixe.
5. Vol USD, hôtel MGA et frais EUR. Vérifier une conversion unique et les arrondis par personne.

Ajouter un contrôle web de non-régression distinct : 2 393 EUR nets, 60 EUR de frais, 4 voyageurs. Attendre 732,90 EUR à 20 % et 762,81 EUR à 25 %. L’annulation doit rétablir le premier prix.

[GranIT – choix du devis à comparer](https://github.com/user-attachments/assets/2ab6c0c5-3139-4a6a-99c0-d2089900155e)

### Référence GranIT Safari

Data → Location → Get Distance — contrôler le trajet avant la tarification

[Data → Location → Get Distance — contrôler le trajet avant la tarification](https://github.com/user-attachments/assets/1e2ce4ec-a63d-4114-abfd-49c8e71ad2ca)

## Ticket 20

**[P0] Transport — combiner forfait journalier, kilomètres et minimum par véhicule** · [GitHub](https://github.com/alexandre-schaffner/safari/issues/20)

### Écart reproduit

Dans le calcul de cotation, choisir Véhicule / jour ou Kilomètre séparément ne restitue pas un contrat mixte. Scinder la prestation en plusieurs lignes rend le minimum journalier fragile. Complète le diagnostic #2.

### Critères d’acceptation

- [ ] Dans le contrat, proposer un mode mixte avec base journalière, taux kilométrique, minimum et coût chauffeur distincts. Conserver les modes simples.
- [ ] Dans calc.js, calculer pour chaque véhicule et chaque jour couvert max(minimum, base + km × taux) + chauffeur. Appliquer le minimum avant le chauffeur et avant toute agrégation du séjour.
- [ ] Dans la cotation, rendre vérifiables les km, la base, le complément de minimum et le chauffeur. Recalculer après changement de distance, de contrat ou de quantité dans priceQuote et dans les scénarios.
- [ ] Distinguer une distance absente d’un jour explicitement à zéro km.

### Parcours et test de recette

Contrat fictif à 60 par jour, 0,25 par km, minimum 75, chauffeur 10. Saisir 20, 60 puis 100 km. Attendre 85, 85 et 95, soit 265 pour un véhicule et 530 pour deux avec un chauffeur chacun. À 0 km sur une journée facturée, attendre 85. Vérifier après sauvegarde et réouverture.

### Référence GranIT Safari

Contrôle du transport par étape dans GranIT

[Contrôle du transport par étape dans GranIT](https://github.com/user-attachments/assets/f95ff849-1379-408d-9715-2d58f763786b)

## Ticket 21

**[P0] Transport — tarifer un retour à vide sur plusieurs jours** · [GitHub](https://github.com/alexandre-schaffner/safari/issues/21)

### Écart reproduit

Le produit distance à vide × tarif au km ne suffit pas à expliquer le coût de repositionnement sur plusieurs jours. La règle exacte du contrat de référence reste à confirmer. Ne pas déduire un coefficient d’un seul total imprimé.

### Critères d’acceptation

- [ ] Rattacher au véhicule un trajet à vide avec origine, destination, jours facturés, kilomètres et contrat. Le distinguer des étapes avec voyageurs sans prolonger le séjour client.
- [ ] Permettre la configuration des composantes applicables au retour (jour, km, chauffeur) et d’un forfait de substitution explicite. Afficher la provenance du montant dans la cotation.
- [ ] Ne compter chaque trajet qu’une fois dans Transport. Une règle manquante doit être signalée, y compris après duplication ou changement de véhicule.
- [ ] Documenter séparément les règles validées sur contrat et celles restant à confirmer. Voir #2.

### Parcours et test de recette

Exemple synthétique avec règle explicitement configurée. Pour 400 km à 0,20 et deux jours à 50 avec chauffeur à 10 par jour, attendre 200. Passer à trois jours donne 260. Remplacer par un forfait de 230 donne exactement 230. Supprimer le retour retire ces 230 sans modifier les trajets avec passagers.

### Référence GranIT Safari

Écran de contrôle des trajets dans GranIT

[Écran de contrôle des trajets dans GranIT](https://github.com/user-attachments/assets/f95ff849-1379-408d-9715-2d58f763786b)

## Ticket 23

**[P0] Cotation — conserver la précision des tarifs et vérifier les arrondis par niveau** · [GitHub](https://github.com/alexandre-schaffner/safari/issues/23)

### Constat

Le recalcul depuis les prix unitaires imprimés donne des écarts de quelques centimes sur les hébergements, les services et le transport. La perte de décimales à l’impression est une hypothèse. Le PDF seul ne permet pas de déterminer la règle historique.

### Critères d’acceptation

- [ ] Suivre dans calc.js, scenarios.js et finance.js le tarif source, le change, la quantité, le minimum, la marge et la ventilation par personne. Repérer toute réutilisation d’un montant formaté.
- [ ] Conserver la précision du contrat et du change à la saisie, à la sauvegarde et au rechargement. Séparer formatage et calcul monétaire.
- [ ] Comparer sur des tarifs sources connus les arrondis par unité, ligne, jour et total. Documenter la règle retenue et son mode de départage à mi-centime avant de la figer.
- [ ] Tester les écarts par rubrique et le total au centime. Ne pas introduire de ligne de compensation ni de tolérance globale qui masque un écart.

### Parcours et test de recette

Avec 10,004 par personne pour 3 personnes, le montant brut vaut 30,012. Un arrondi final à deux décimales donne 30,01 contre 30,00 après arrondi unitaire. Utiliser ce cas pour distinguer les règles. Vérifier aussi 120 km à 0,2345 donnant 28,14 avant autres frais, même si l’écran affiche 0,23. Rejouer après sauvegarde.

### Référence GranIT Safari

Contrôle des coûts contractuels dans GranIT

[Contrôle des coûts contractuels dans GranIT](https://github.com/user-attachments/assets/2981816c-0dcf-4dea-a438-760dcb779be2)

## Ticket 27

**[P0] Cotation — automatiser un test de bout en bout du coût net par rubrique** · [GitHub](https://github.com/alexandre-schaffner/safari/issues/27)

### Objectif

Ajouter un jeu synthétique reproductible dans les tests de priceQuote (scenarios.js) et un parcours de recette depuis la cotation. Complète #17. Le calcul doit partir des contrats et quantités sans saisir le total attendu en forfait correctif.

### Jeu de référence fictif

- 4 adultes, 2 doubles, 3 nuits à 40 par personne et par nuit donnent 480.
- Services à 8 par personne, 12 par chambre, 20 par groupe et 5 par véhicule pour 2 véhicules de transfert donnent 32 + 24 + 20 + 10 = 86. Ces transferts sont distincts du véhicule de circuit.
- Un véhicule de circuit selon #20 sur 20, 60 et 100 km donne 265. Ajouter un retour paramétré à 200 selon #21 et un repas chauffeur à 8 selon #24. Transport attendu de 473.
- Devise unique, change à 1, protection, marge, commission, remise et taxe à zéro. Coût net de 1 039, soit 259,75 par personne. Avec 21 de frais de dossier groupe (#7) ajoutés une seule fois, attendre 1 060, soit 265 par personne.

### Critères d’acceptation

- [ ] Vérifier séparément chaque rubrique, le net et les frais au centime selon #23. Afficher le premier écart par rubrique lors d’un échec.
- [ ] Tester la sauvegarde, le rechargement et la duplication. Ajouter des variantes avec marge de ligne explicite à zéro sur marge globale non nulle, protection #25 et prix absent #26.
- [ ] Exécuter le test en intégration continue sans données de production. Vérifier indépendamment que la Cost Sheet reste limitée à l’en-tête (#22). Ce témoin ne valide pas un prix de vente historique.

### Parcours et test de recette

Créer la cotation de référence puis dupliquer le scénario. Dans la copie, passer la dernière étape de 100 à 140 km. Le transport augmente de 10 et le net atteint 1 049. Le total avec frais devient 1 070, soit 267,50 par personne. Vérifier que l’original reste à 1 060 avec frais.

### Référence GranIT Safari

Cotation GranIT, point de départ du scénario

[Cotation GranIT, point de départ du scénario](https://github.com/user-attachments/assets/2ab6c0c5-3139-4a6a-99c0-d2089900155e)

## Ticket 22

**[P1] Cost Sheet — limiter l’aperçu et le PDF aux seuls champs de l’en-tête** · [GitHub](https://github.com/alexandre-schaffner/safari/issues/22)

### Périmètre demandé

Reprendre le bloc de la première page depuis le titre Cost Sheet jusqu’à Validity et Display Dates inclus. Arrêter le rendu avant Accommodation. Cette règle s’applique à l’aperçu, à l’impression et au PDF. Conserver les détails de calcul dans la cotation.

### Liste des champs autorisés

- Titre, date d’édition, numéro et version de cotation, nom, client, From / To, arrivée, départ, 1st day, Head of File et Done on.
- Guide option, T/L option, Grant FOC et FOC every.
- Devises de référence et cible, date du taux, taux utilisé, protection et règle de taxe.
- Grille High, Medium, Low, Peak et Shoulder avec Markup, Commission et Discount pour chaque saison.
- Pax Pattern sélectionné, adultes, bébés, enfants et jeunes en partage ou séparés, chambres single/double/triple/quad, accompagnateurs et guides locaux avec leurs singles.
- Validity et Display Dates, indépendantes des dates From / To.

### Critères d’acceptation

- [ ] Construire le document à partir de cette liste de champs de la version et du scénario sélectionnés. Distinguer les zéros des champs non renseignés.
- [ ] Exclure hébergements, autres prestations, transports, lignes fournisseurs, prix unitaires, sous-totaux, frais et récapitulatif de vente. Aucun tableau vide ni page de détail masquée dans le PDF.
- [ ] Ne modifier ni le calcul interne ni les autres éditions.

### Parcours et test de recette

Créer deux versions fictives avec devises, taux, chambres et validités distincts. Ajouter une prestation nommée TEST_DETAIL_INTERDIT. Exporter la seconde version. Contrôler les valeurs de son en-tête, la lisibilité sur une page standard et l’absence du marqueur dans le texte extrait du PDF. Modifier uniquement la prestation et vérifier que le contenu de l’en-tête reste identique à date d’édition constante.

### Référence GranIT Safari

Cotation GranIT, contexte de sélection de la version

[Cotation GranIT, contexte de sélection de la version](https://github.com/user-attachments/assets/2ab6c0c5-3139-4a6a-99c0-d2089900155e)

## Ticket 24

**[P1] Chauffeur — rattacher les prestations annexes au transport une seule fois** · [GitHub](https://github.com/alexandre-schaffner/safari/issues/24)

### Cas métier

Une prestation saisie dans les autres services peut concerner exclusivement le chauffeur. Elle doit être traçable dans sa ligne source et imputée une seule fois au transport, en plus du coût journalier prévu au contrat.

### Critères d’acceptation

- [ ] Identifier explicitement le bénéficiaire, la date, le véhicule et la quantité de chauffeurs. Ne pas déduire le bénéficiaire du libellé.
- [ ] Ventiler une prestation mixte entre part voyageurs et part chauffeur. Exclure cette dernière du sous-total des autres services dès son affectation au transport.
- [ ] Préserver le lien vers la ligne source lors du recalcul, de la duplication et de la suppression. Signaler une affectation ambiguë avec plusieurs véhicules dans le contrôle #2.
- [ ] Garder ces ventilations internes conformément à #22.

### Parcours et test de recette

Exemple fictif avec 3 voyageurs. Transport de base chauffeur inclus à 110, excursion à 12 par voyageur et repas chauffeur à 8. Attendre 36 en services, 118 en transport et 154 au total. Passer à 4 voyageurs donne 166. Supprimer le repas donne 158. Recalculer deux fois sans variation.

### Référence GranIT Safari

Contrôle du transport et des étapes dans GranIT

[Contrôle du transport et des étapes dans GranIT](https://github.com/user-attachments/assets/f95ff849-1379-408d-9715-2d58f763786b)

## Ticket 25

**[P1] Cotation — distinguer la protection tarifaire P de la marge par prestation** · [GitHub](https://github.com/alexandre-schaffner/safari/issues/25)

### Constat

La référence GranIT distingue le marqueur P (Protection) des dérogations de marge M. La présence de P ne suffit pas à déduire son taux ou son assiette.

### Critères d’acceptation

- [ ] Identifier dans le modèle le paramètre de protection de l’en-tête et l’application effective sur chaque ligne, séparément de la marge, de la remise et de la commission.
- [ ] Tracer la provenance et le montant de protection dans le détail interne. Préserver le marqueur lors de la sauvegarde, duplication et nouvelle tarification.
- [ ] Vérifier sur un contrat témoin l’assiette, l’ordre par rapport au change et à la marge, ainsi que le traitement d’un tarif déjà protégé. Documenter ces règles avant automatisation. Ne pas supposer un taux fixe.
- [ ] Dans #22 ne reprendre que la protection d’en-tête.

### Parcours et test de recette

Créer deux lignes fictives identiques à 100 avec marge dérogatoire nulle. Activer P sur une seule. Avec protection globale nulle, vérifier un coût identique et la conservation du marqueur. Avec une protection non nulle validée sur le témoin, vérifier que seule la ligne éligible change et qu’un second recalcul n’ajoute rien.

### Référence GranIT Safari

Contexte de cotation dans GranIT

[Contexte de cotation dans GranIT](https://github.com/user-attachments/assets/2ab6c0c5-3139-4a6a-99c0-d2089900155e)

## Ticket 26

**[P1] Services — distinguer gratuité, prix manquant et prestation exclue** · [GitHub](https://github.com/alexandre-schaffner/safari/issues/26)

### Constat

Un montant nul, notamment pour un vol, ne permet pas de savoir si le coût est gratuit, encore inconnu ou hors devis. Le calcul ne doit pas présenter une cotation incomplète comme définitive.

### Critères d’acceptation

- [ ] Distinguer dans la saisie et le stockage un tarif renseigné, une gratuité explicite, un tarif à obtenir et une exclusion. Conserver le motif et le statut après duplication et réouverture.
- [ ] Un prix manquant laisse le total provisoire et remonte dans Check Services #1 avec jour, prestation et lien de correction. Une gratuité confirmée compte pour zéro. Une exclusion reste traçable hors des coûts et marges.
- [ ] Préserver un zéro explicite au recalcul. Pour les anciens zéros ambigus, demander une qualification sans inventer le motif. Ne pas afficher le détail dans #22.

### Parcours et test de recette

Saisir trois vols fictifs, un gratuit, un à chiffrer et un exclu, avec un autre service à 50. Vérifier un seul avertissement de prix manquant et un total provisoire de 50. Renseigner 90 au forfait sur le vol en attente. Attendre 140, disparition de cette alerte et conservation des deux autres statuts.

### Référence GranIT Safari

Contrôle des prestations dans GranIT

[Contrôle des prestations dans GranIT](https://github.com/user-attachments/assets/7fec011f-f2e6-4a9b-8d15-537ecd365ed1)

## Ticket 15

**[P2] Référentiels — Administrer les devises et leurs cours datés** · [GitHub](https://github.com/alexandre-schaffner/safari/issues/15)

### Objectif

Définir une devise supplémentaire dans le catalogue.

### Critères de validation proposés

- [ ] Gérer code unique, précision et activation. Distinguer coût, présentation et voucher.
- [ ] Tester un taux manquant et vérifier que la modification du cours ne réécrit pas une version figée.

### Parcours et test de recette

Ajouter Currency ID, code unique sans distinction de casse et nom. Prévoir création, modification, impression et suppression protégée. Migrer EUR, MGA et USD en conservant les contrats et les trois usages du cours. Utiliser le catalogue dans les listes de devises des fournisseurs, contrats et devis.

Créer GBP, refuser un doublon « gbp », enregistrer un cours fictif de 0,80 GBP/EUR et vérifier que 80 GBP donnent 100 EUR de coût. Après changement à 1,00, conserver 100 EUR sur la version figée. Signaler tout taux nul ou absent.

### Référence GranIT Safari

Data → Parameter → Currency — distinguer Currency et Exchange Rate

[Data → Parameter → Currency — distinguer Currency et Exchange Rate](https://github.com/user-attachments/assets/4456f7f8-9518-450d-b824-ead45118ecb5)

## Ticket 16

**[P2] Référentiels — Répercuter les renommages sans altérer les devis figés** · [GitHub](https://github.com/alexandre-schaffner/safari/issues/16)

### Objectif

Éviter les anciennes appellations dans les sélecteurs après renommage d’une localité.

### Critères de validation proposés

- [ ] Relier par identifiant stable, afficher les fiches concernées et distinguer les textes libres.
- [ ] Tester un renommage avec deux homonymes et une version déjà verrouillée.

### Parcours et test de recette

La capture indique les rubriques concernées. La propagation proposée vise la limite de renommage décrite dans COUVERTURE.md, ligne fonctionnelle Location List.

Créer deux localités homonymes dans deux régions, associer un fournisseur et deux tronçons à la première. Renommer uniquement celle-ci. Vérifier les sélecteurs, la fiche fournisseur, les deux sens du trajet et les nouveaux devis après rechargement. Ne pas modifier les textes de trajet personnalisés, les distances, les durées ni les présentations déjà figées. Proposer une résolution explicite des anciennes associations ambiguës.

### Référence GranIT Safari

Data → Location — hiérarchie et dépendances à vérifier

[Data → Location — hiérarchie et dépendances à vérifier](https://github.com/user-attachments/assets/0d95a615-dd3a-4499-9019-2b422bc19f84)

## Ticket 18

**[P2] Fournisseurs — Vérifier et compléter les états imprimables et CSV** · [GitHub](https://github.com/alexandre-schaffner/safari/issues/18)

### Objectif

Comparer l’annuaire existant à Print Info, Print Services, Print Phone, No Contract et Flat File.

### Critères de validation proposés

- [ ] Réutiliser les états existants et compléter uniquement les colonnes ou vues manquantes.
- [ ] Tester un fournisseur avec deux contacts et un autre sans contrat, avec et sans filtre, puis vérifier les accents et les lignes exportées.

### Parcours et test de recette

Comparer Annuaire et états fournisseurs dans catalog-extra.js aux actions de Supplier List. Print Info doit couvrir la fiche, Print Srv les prestations par fournisseur, Print Phone le répertoire téléphonique et No Contract les fournisseurs sans contrat. Distinguer « aucun contrat » de « contrats expirés uniquement ». Pour Flat File, documenter ordre des colonnes, séparateur et encodage avant de déclarer le CSV compatible.

Préparer A avec deux contacts et plusieurs services, B sans contrat et C avec un contrat expiré. Vérifier que A ne duplique pas ses prestations par contact, que B figure dans No Contract et que le traitement de C est documenté. Tester les filtres chaîne et géographie, les noms accentués, les champs vides et les cellules commençant par =. La capture montre seulement la navigation pour préserver la confidentialité des fiches.

### Référence GranIT Safari

Data → Supplier — accès aux listes et aux adresses, sans données réelles

[Data → Supplier — accès aux listes et aux adresses, sans données réelles](https://github.com/user-attachments/assets/13e748a3-8ec4-436e-afcd-26d7115b9d3b)

## Ticket 19

**[P2] Documents — Centraliser et réutiliser les photos** · [GitHub](https://github.com/alexandre-schaffner/safari/issues/19)

### Objectif

Partager plusieurs photos entre fiches et documents.

### Critères de validation proposés

- [ ] Permettre sélection, légende et ordre depuis une photothèque et reprendre les images existantes.
- [ ] Vérifier la réutilisation dans deux devis et conserver le rendu des versions figées.

### Parcours et test de recette

Dans Référentiels, ajouter une liste avec Picture ID, File name, Service ID, Service, Supplier, Region ID, Region, Country ID et Country. La grille de production contient des noms de fichiers internes, seule la commande est illustrée. Prévoir recherche, impression, repérage des liens rompus et des fichiers orphelins. Distinguer suppression du lien et suppression du fichier. Pour les fonctions Mov.Files et Change Ext., définir l’équivalent adapté au stockage web avant migration.

Tester une image liée à deux services, une image orpheline et un fichier absent. Détacher le premier service sans supprimer la photo du second. Présenter l’impact avant tout nettoyage. Conserver les limites de taille et de format existantes. Vérifier les légendes, les exports et le maintien des versions de devis déjà émises.

### Référence GranIT Safari

Data → Pictures — accès à Table Picture

[Data → Pictures — accès à Table Picture](https://github.com/user-attachments/assets/2711693f-a39f-4258-9fa0-2e4110dd60d1)
