# Safari

Application locale en français pour préparer des cotations. Bun 1.4, PostgreSQL, JavaScript sans compilation. Depuis ce dossier, avec Bun installé, exécuter

```sh
bun install --frozen-lockfile
bun test
bun start
```

Ouvrir http://127.0.0.1:4317/ . Le premier lancement initialise les migrations 001.sql et 002.sql puis le dossier exemple de l’agence demo. Les tarifs et trajets y sont fictifs. PGlite exécute PostgreSQL embarqué dans .local/ sur disque. Un seul processus par répertoire. Arrêter avec Ctrl+C avant de relancer ou copier ce répertoire pour sauvegarde.

Pour ouvrir une agence vierge, arrêter le serveur et lancer `AGENCY=atelier bun start`. Pour utiliser un serveur PostgreSQL standard, fournir DATABASE_URL via l’environnement, avec une base dédiée vide et un rôle autorisé à créer les tables. La migration est rejouable. Plusieurs processus peuvent partager cette base avec AGENCY et PORT distincts. Le serveur fixe l’agence, filtre toutes les requêtes et utilise des clés étrangères composites. Les écritures sont transactionnelles avec verrou par agence. Aucune authentification utilisateur. Tout utilisateur de la machine accédant au port peut modifier les données de l’agence. Garder sur la boucle locale. Avant hébergement partagé, ajouter authentification et appartenance aux agences, contrôle des droits, RLS, sauvegardes, TLS et pagination. Ne jamais exposer directement le serveur.

## Essai

- Dans Clients, ajouter une agence ou un particulier et préciser les majorations. Dans Fournisseurs, créer le prestataire. Dans Contrats, saisir un tarif par période, unité et formule. Mettre la chambre et la pension dans le détail public. Les alertes restent internes.
- Dans Cotations, ajouter un devis. Confirmer la saison proposée ou la choisir manuellement, la majoration est modifiable. Laisser le dernier départ vide pour une date fixe. Renommer Arrivée, ajouter les étapes puis les prestations. Une étape porte le trajet entrant, les kilomètres supplémentaires et le nombre de nuits. Zéro nuit convient au retour.
- Un transport couvrant plusieurs étapes se saisit une seule fois à la première. Les kilomètres sont additionnés. Pour un véhicule par jour, chaque étape couverte compte au minimum un jour, sinon autant de jours que de nuits. Les véhicules et chambres sont arrondis au supérieur selon la capacité. Le multiplicateur s’applique après le calcul des unités. Les contrats Guide alimentent la variante accompagnée. Éviter les doublons en cas de chevauchement.
- Les enfants sans règle applicable comptent au plein tarif. Les enfants détaillés se saisissent séparément dans Voyageurs. Les achats et frais en MGA ou USD sont divisés par le cours de coût exprimé par euro. Les coûts sont arrondis au centime par ligne. Le taux de présentation sert uniquement à exprimer la vente en MGA ou USD dans le document. Le cours voucher reste informatif. Le prix individuel est arrondi après division. Les frais journaliers couvrent nuits + 1. Les taux de démonstration sont des hypothèses.
- Enregistrer crée une version sur la même référence. Les nouveaux numéros sont séquentiels par client. Le serveur reprend les tarifs contractuels et fige les lignes, les paramètres, le client et les résultats dans versions.data. Les anciennes versions sont consultables via V ou Historique. Quand un tarif change, sélectionner sa variante actualisée pour le reprendre. Les brouillons restent en mémoire jusqu’à l’enregistrement.
- Fiche de coût pour contrôle interne. Dans Présentation client, Options permet de choisir la devise, la visibilité, les sauts de page et l’ordre des quinze blocs. Imprimer / PDF ou exporter en RTF. Le RTF de la fiche de coût contient des informations internes. Pour le client, exporter depuis Présentation client. Désactiver les en-têtes du navigateur si nécessaire. Vérifier les alertes et les textes avant envoi.
- Devis détaillé : dans Options, choisir la mise en page « Devis détaillé ». Le document reprend celui de l’ancien logiciel : couverture, en-tête du dossier, voyage en bref, liste des prestations, itinéraire jour par jour et grille de prix par personne. L’agence (nom, adresse, contacts, logo) se renseigne dans Référentiels › Agence. Le temps de route et le type de route se saisissent sur chaque étape ; ils se remplissent depuis Référentiels › Distances quand le trajet y figure. Imprimer / PDF numérote les pages ; le RTF reste au format texte.

## Visite guidée

Au premier lancement dans un navigateur, une visite guidée présente l’éditeur de devis puis chaque rubrique, avec la manière de s’en servir. Elle se relance depuis **Visite guidée** dans la navigation. Flèches pour avancer ou reculer, Échap pour quitter. La visite ne modifie aucune donnée et ramène à l’écran de départ. La logique vit dans `tour.js`, le style dans `tour.css`.

## Saisie rapide

Dans les formulaires de saisie, utiliser les flèches pour changer de rubrique depuis un onglet. Cmd + Entrée ou Ctrl + Entrée valide le formulaire actif. Échap propose de conserver la saisie si des valeurs ont changé. Pour un devis existant, le pied du formulaire affiche le prix par personne et son écart avec le devis ouvert. Appliquer ou Valider modifie le brouillon. Enregistrer dans l’éditeur crée la version sur disque.

Une nouvelle cotation propose la date du jour. Un nouveau contrat propose l’année civile suivante et une unité en fonction du fournisseur et de la catégorie. Vérifier ces valeurs avant validation. Les montants et les dates proposés dans une nouvelle période sont modifiables.

## Configuration et limites

Dans Référentiels, créer les localités et tronçons, les cinq niveaux de saison avec leurs dates, les modèles de frais et les cours datés. Les valeurs sont reprises dans les fiches et les devis. Le graphe réel des distances reste à fournir. Dans Contrats, une fiche peut comprendre plusieurs périodes inclusives. La pension spécifique prime sur la période générale, puis le tarif de base prend le relais hors période. Utiliser la copie pour préparer un autre contrat. Pour une chambre double facturée par personne, choisir Hébergement et Personne / nuit, saisir la grille et sa pension par défaut. Une ligne HB à 671 250 MGA pour deux personnes pendant trois nuits donne 4 027 500 MGA avant extras.

## Réviser plusieurs tarifs

Dans Contrats, filtrer la liste, ouvrir **Réviser les tarifs**, sélectionner jusqu’à 500 contrats et contrôler l’aperçu avant de confirmer. Le serveur vérifie les révisions et traite le lot en une transaction. Une copie annuelle décale les périodes, rétrocessions, suppléments et départs garantis. Le 29 février devient le 28 lors du passage à une année ordinaire. Les liens entre contrats copiés ensemble pointent vers les copies. Les autres liens gardent leur cible initiale.

L’ajustement en pourcentage et la conversion par facteur manuel modifient les prix et suppléments monétaires, y compris les montants fixes des règles. Vérifier séparément les échéances de paiement et les pourcentages, qui restent inchangés. Pour la base, les pensions et les périodes, le calcul d’une vente multiplie le net par `1 + majoration / 100`. Le calcul inverse divise la vente par ce facteur.

## Variantes et documents

Un devis peut chiffrer jusqu’à 60 départs supplémentaires. Vérifier les chambres, les âges et les dates pour chaque configuration. Les choix guide et hébergement accompagnateur sont indépendants. Les prestations à durée propre peuvent se limiter à une partie du séjour. Laisser zéro pour suivre la durée de l’étape.

Nommer le modèle dans les options de présentation puis enregistrer la version. Le modèle pourra être réutilisé dans l’agence et proposé depuis la fiche client. La photo d’un contenu, d’un contrat ou d’une étape est réduite localement en JPEG avant sa sauvegarde. Sélectionner un JPEG, PNG ou WebP de 12 Mo maximum. Activer le bloc Photos et légendes pour l’inclure dans le document.

## Conventions de calcul à valider

- En mode Net, la majoration porte sur les coûts. En mode Vente, les prix de vente saisis remplacent la majoration et les coûts restent visibles. Une vente manquante, un coût manuel, un palier fixe applicable ou un usage spécial sans prix de vente peuvent bloquer ce mode.
- Pour un départ fixe au net, le prorata pondère les pourcentages du client ou de la série par le nombre de nuits de chaque saison. Il faut un calendrier complet sans chevauchement. Un départ variable utilise le premier départ et un taux unique.
- Le taux unique est commun aux départs supplémentaires. Le prorata est recalculé par départ et porte uniquement sur la majoration. Commission et remise suivent la saison sélectionnée.
- Au net, le taux spécifique d’une prestation l’emporte sur les pourcentages par rôle. Ces derniers ciblent les prestations et l’hébergement du guide, l’hébergement de l’accompagnateur et le supplément single du voyageur. Une remise forfaitaire ou un coût manuel qui empêche la ventilation bloque ce calcul.
- La commission facultative ajoute un pourcentage du net majoré, (net + majoration) × commission, puis elle est rétrocédée à l’agent. La remise réduit ensuite la vente avec commission. La taxe peut porter sur la majoration positive, la majoration avec commission si positive ou la vente remisée hors frais. Elle peut aussi être désactivée. Les frais de base et complémentaires s’ajoutent en dernier. Ces conventions restent à confirmer avec les vendeurs.
- Pour le transport, le minimum est appliqué par véhicule et par jour avant les extras. Le carburant optionnel est calculé d’après les kilomètres, la consommation en litres pour 100 km et le prix du litre dans la devise du contrat. Le temps indicatif sert au choix de parcours.
- Les services liés sont ajoutés en cascade à la sélection. Ils restent indépendants ensuite, y compris si la ligne principale est retirée.

Le verrouillage d’un devis est un état de travail dans l’interface. Amender ouvre une nouvelle version modifiable. Il ne donne aucun droit de sécurité supplémentaire. Le statut Envoyé n’envoie rien.

Voir [les 31 écrans, leur couverture et les hypothèses métier](COUVERTURE.md). Les tests utilisent une base éphémère. Le connecteur PostgreSQL distant n’a pas été validé sur un serveur externe.
