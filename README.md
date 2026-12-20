# Safari

Application locale en français pour préparer des cotations. Bun 1.4, PostgreSQL, JavaScript sans compilation. Depuis ce dossier, avec Bun installé, exécuter

```sh
bun install --frozen-lockfile
bun test
bun start
```

Ouvrir http://127.0.0.1:4317/ . Le premier lancement initialise les migrations 001.sql à 004.sql puis le dossier exemple de l’agence demo. Les tarifs et trajets y sont fictifs. PGlite exécute PostgreSQL embarqué dans .local/ sur disque. Un seul processus par répertoire. Arrêter avec Ctrl+C avant de relancer ou copier ce répertoire pour sauvegarde.

Pour ouvrir une agence vierge, arrêter le serveur et lancer `AGENCY=atelier bun start`. Pour utiliser un serveur PostgreSQL standard, fournir DATABASE_URL via l’environnement, avec une base dédiée vide et un rôle autorisé à créer les tables. La migration est rejouable. Plusieurs processus peuvent partager cette base avec AGENCY et PORT distincts. Le serveur fixe l’agence, filtre toutes les requêtes et utilise des clés étrangères composites. Les écritures sont transactionnelles avec verrou par agence. Aucune authentification utilisateur. Tout utilisateur de la machine accédant au port peut modifier les données de l’agence. Garder sur la boucle locale. Avant hébergement partagé, ajouter authentification et appartenance aux agences, contrôle des droits, RLS, sauvegardes, TLS et pagination. Ne jamais exposer directement le serveur.

## Essai

- Dans Clients, ajouter une agence ou un particulier et préciser les majorations. Dans Fournisseurs, créer le prestataire. Dans Contrats, saisir un tarif par période, unité et formule. Mettre la chambre et la pension dans le détail public. Les alertes restent internes.
- Dans Cotations, ajouter un devis. Confirmer la saison proposée ou la choisir manuellement, la majoration est modifiable. Laisser le dernier départ vide pour une date fixe. Renommer Arrivée, ajouter les étapes puis les prestations. Une étape porte le trajet entrant, les kilomètres supplémentaires et le nombre de nuits. Zéro nuit convient au retour.
- Un transport couvrant plusieurs étapes se saisit une seule fois à la première. Les kilomètres sont additionnés. Pour un véhicule par jour, chaque étape couverte compte au minimum un jour, sinon autant de jours que de nuits. Les véhicules et chambres sont arrondis au supérieur selon la capacité. Le multiplicateur s’applique après le calcul des unités. Les contrats Guide alimentent la variante accompagnée. Éviter les doublons en cas de chevauchement.
- Les enfants sans règle applicable comptent au plein tarif. Les enfants détaillés se saisissent séparément dans Voyageurs. Les achats et frais en MGA ou USD sont divisés par le cours de coût exprimé par euro. Les coûts sont arrondis au centime par ligne. Le taux de présentation sert uniquement à exprimer la vente en MGA ou USD dans le document. Le cours voucher reste informatif. Le prix individuel est arrondi après division. Les frais journaliers couvrent nuits + 1. Les taux de démonstration sont des hypothèses.
- Enregistrer crée une version sur la même référence. Les nouveaux numéros sont séquentiels par client. Le serveur reprend les tarifs contractuels et fige les lignes, les paramètres, le client et les résultats dans versions.data. Les anciennes versions sont consultables via V ou Historique. Quand un tarif change, sélectionner sa variante actualisée pour le reprendre. Les brouillons restent en mémoire jusqu’à l’enregistrement.
- Ouvrir Coûts internes pour vérifier les lignes et les ventilations. Dans Présentation client, Options permet de choisir la devise, la visibilité, les sauts de page et l’ordre des quinze blocs. Imprimer / PDF ou exporter en RTF. Le RTF de Coûts internes contient des informations internes. Pour le client, exporter depuis Présentation client. Désactiver les en-têtes du navigateur si nécessaire. Vérifier les alertes et les textes avant envoi.
- Devis détaillé : dans Options, choisir la mise en page « Devis détaillé ». Le document reprend celui de l’ancien logiciel : couverture, en-tête du dossier, voyage en bref, liste des prestations, itinéraire jour par jour et grille de prix par personne. L’agence (nom, adresse, contacts, logo) se renseigne dans Référentiels › Agence. Le temps de route et le type de route se saisissent sur chaque étape ; ils se remplissent depuis Référentiels › Distances quand le trajet y figure. Imprimer / PDF numérote les pages ; le RTF reste au format texte.

## Visite guidée

Au premier lancement dans un navigateur, une visite guidée présente l’éditeur de devis puis chaque rubrique, avec la manière de s’en servir. Elle se relance depuis **Visite guidée** dans la navigation. Flèches pour avancer ou reculer, Échap pour quitter. La visite ne modifie aucune donnée et ramène à l’écran de départ. La logique vit dans `tour.js`, le style dans `tour.css`.

## Saisie rapide

Dans les formulaires de saisie, utiliser les flèches pour changer de rubrique depuis un onglet. Cmd + Entrée ou Ctrl + Entrée valide le formulaire actif. Échap propose de conserver la saisie si des valeurs ont changé. Pour un devis existant, le pied du formulaire affiche le prix par personne et son écart avec le devis ouvert. Appliquer ou Valider modifie le brouillon. Enregistrer dans l’éditeur crée la version sur disque.

Une nouvelle cotation propose la date du jour. Un nouveau contrat propose l’année civile suivante et une unité en fonction du fournisseur et de la catégorie. Vérifier ces valeurs avant validation. Les montants et les dates proposés dans une nouvelle période sont modifiables.

## Configuration et limites

Dans Référentiels, créer les localités et tronçons, les cinq niveaux de saison avec leurs dates, les modèles de frais et les cours datés. Les valeurs sont reprises dans les fiches et les devis. Le graphe réel des distances reste à fournir. Dans Contrats, une fiche peut comprendre plusieurs périodes inclusives. La pension spécifique prime sur la période générale, puis le tarif de base prend le relais hors période. Utiliser la copie pour préparer un autre contrat. Pour une chambre double facturée par personne, choisir Hébergement et Personne / nuit, saisir la grille et sa pension par défaut. Une ligne HB à 671 250 MGA pour deux personnes pendant trois nuits donne 4 027 500 MGA avant extras.

## Contrôler les cotations

Dans **Cotations**, les dates de création désignent la première version. Les dates de version portent sur la dernière sauvegarde. La validité correspond à « Valide jusqu’au ». Le départ tient compte des autres dates saisies. HOF est un champ libre du suivi commercial. L’équipe provient de la fiche client enregistrée avec le devis.

Les états historiques restent lisibles. Brouillon correspond à Enquiry, Prêt et Validé à Quoted, Envoyé à Delivered. Reserved, Confirmed et Cancelled sont des choix explicites. Prêt, Valide et l’envoi manuel sont des indicateurs distincts. Aucune action n’envoie de courriel.

- **Contrôle des prestations** et **Contrôle des transports** parcourent les lignes de chaque départ de la version actuelle. Un lien automatique déjà matérialisé ne crée aucune ligne supplémentaire. Ouvrir le service, corriger ou sélectionner le tarif actualisé, puis enregistrer avant de revenir au rapport. La justification de gratuité se saisit dans Statut et protection et reste interne. Les chevauchements de transport sont signalés par jour inclus, sans déduction de durée à partir des horaires.
- **Frais de dossier** détaille la base et les ajouts. La quantité par personne et par jour inclut le dernier jour. Le total du départ reprend l’arrondi de la fiche de coût et se répète sur chaque ligne. Les doublons potentiels ont le même prix, la même devise et la même base.
- **Départs · OPS** permet de choisir une version et de rattacher chaque départ à une série du client. **Séries par client** liste les versions rattachées, leurs dates, leurs effectifs et les séries sans départ. Ce lien opérationnel est distinct de la série commerciale qui détermine les majorations. Pour une version Confirmed, le transfert fige le départ et ses prestations dans un dossier local. Une nouvelle tentative sur le même départ de la même version retrouve ce dossier. Le filtre OPS du devis couvre toutes ses versions. Aucune réservation fournisseur n’est effectuée.
- **Matérialisation** lit les versions et les passages OPS. Chaque version est filtrée sur sa date de création, sa validité et son HOF. Une initiale compte une fois, chaque version ultérieure compte comme amendement. Le taux divise les passages OPS par les initiales, sans plafond, à deux décimales. Sans initiale, le taux reste vide. La série d’une cotation dépend des rattachements de ses départs toutes versions confondues. Chaque passage est filtré selon son propre rattachement. Les tours annulés restent comptés dans les passages et figurent aussi dans la colonne Annulés. **Tour sans devis** recense séparément un tour existant. Ces conventions de comptage restent à confirmer sur GranIT.

## Rechercher un contrat

Le nom public reste celui du document client. Le nom interne est recherché séparément. La validité est inclusive. **Exclure la validité** inverse le test de chevauchement. Du 10 au 15 juin, seul le contrat du 1 au 9 est retenu parmi les plages 1–9, 1–10, 11–13 et 1–30. Sans borne, la case est sans effet. Cette convention est provisoire, la capture GranIT ne permet pas de trancher entre inversion et désactivation du filtre.

**Comparer les coûts** découpe les nuits par pension, période, supplément et cours applicable. Les bornes en euros sont inclusives. Le dernier cours de coût daté au plus tard au début du segment sert à la conversion. Un cours absent reste signalé. Le single est un prix total. Les montants double et triple sont par personne. Les contrats et périodes fermés sont exclus.

Dans **Référentiels**, créer une famille fournisseur ou contrat, puis ses catégories. Cocher les valeurs sur chaque fiche. Le filtre combine les valeurs d’une famille par OU et les familles par ET, y compris entre panneaux. Cette règle proposée reste à confirmer sur GranIT. La désactivation conserve les liens historiques. Les fiches existantes restent sans classement automatique. **SumCost** stocke un nom interne, un libellé texte et une capacité entière positive. Les limites métier et l’usage dans la cotation restent à confirmer. Aucune formule de coût ne dépend de SumCost.

## Réviser plusieurs tarifs

Dans Contrats, filtrer la liste, ouvrir **Réviser les tarifs**, sélectionner jusqu’à 500 contrats et contrôler l’aperçu avant de confirmer. Le serveur vérifie les révisions et traite le lot en une transaction. Une copie annuelle décale les périodes, rétrocessions, suppléments et départs garantis. Pour un 29 février sans équivalent, choisir le 28 février ou le 1er mars dans l’aperçu du lot. Les liens entre contrats copiés ensemble pointent vers les copies. Les autres liens gardent leur cible initiale.

Prolonger modifie seulement la fin du contrat. Définir la validité remplace les deux bornes et refuse les périodes ou suppléments qui en sortiraient. La copie annuelle conserve l’identifiant source. Générer une règle enfant applique un forfait, une réduction ou une gratuité par tranche et occupation. Une règle identique ne se cumule pas. Les contrats fermés doivent être désélectionnés avant une modification sur place.

L’ajustement en pourcentage et la conversion par facteur manuel modifient les prix et suppléments monétaires, y compris les montants fixes des règles. Vérifier séparément les échéances de paiement et les pourcentages, qui restent inchangés. Pour la base, les pensions et les périodes, le calcul d’une vente multiplie le net par `1 + majoration / 100`. Le calcul inverse divise la vente par ce facteur.

## Variantes et documents

Un devis peut chiffrer jusqu’à 60 départs supplémentaires. Vérifier les chambres, les âges et les dates pour chaque configuration. Les choix guide et hébergement accompagnateur sont indépendants. Les prestations à durée propre peuvent se limiter à une partie du séjour. Laisser zéro pour suivre la durée de l’étape.

Nommer le modèle dans les options de présentation puis enregistrer la version. Le modèle pourra être réutilisé dans l’agence et proposé depuis la fiche client. La photo d’un contenu, d’un contrat ou d’une étape est réduite localement en JPEG avant sa sauvegarde. Sélectionner un JPEG, PNG ou WebP de 12 Mo maximum. Activer le bloc Photos et légendes pour l’inclure dans le document.

## Conventions de calcul à valider

- En mode Net, la majoration porte sur les coûts. En mode Vente, les prix de vente saisis remplacent la majoration et les coûts restent visibles. Une vente manquante, un coût manuel, un palier fixe applicable ou un usage spécial sans prix de vente peuvent bloquer ce mode.
- Pour un départ fixe, le prorata pondère les pourcentages du client ou de la série par le nombre de nuits de chaque saison. Il faut un calendrier complet sans chevauchement. Un départ variable utilise le premier départ et un taux unique.
- Le taux unique est commun aux départs supplémentaires. Le prorata est recalculé par départ et porte uniquement sur la majoration. Commission et remise suivent la saison sélectionnée.
- Au net, le taux spécifique d’une prestation l’emporte sur les pourcentages par rôle. Ces derniers ciblent les prestations et l’hébergement du guide, l’hébergement de l’accompagnateur et le supplément single du voyageur. Une remise forfaitaire ou un coût manuel qui empêche la ventilation bloque ce calcul.
- La commission facultative ajoute un pourcentage du net majoré, (net + majoration) × commission, puis elle est rétrocédée à l’agent. La remise réduit ensuite la vente avec commission. La taxe peut porter sur la majoration positive, la majoration avec commission si positive ou la vente remisée hors frais. Elle peut aussi être désactivée. Les frais de base et complémentaires s’ajoutent en dernier. Ces conventions restent à confirmer avec les vendeurs.
- Pour le transport, le minimum est appliqué par véhicule et par jour avant les extras. Le carburant optionnel est calculé d’après les kilomètres, la consommation en litres pour 100 km et le prix du litre dans la devise du contrat. Le temps indicatif sert au choix de parcours.
- Les services liés sont ajoutés en cascade à la sélection. Ils restent indépendants ensuite, y compris si la ligne principale est retirée.

Le verrouillage d’un devis est un état de travail dans l’interface. Amender ouvre une nouvelle version modifiable. Il ne donne aucun droit de sécurité supplémentaire. Le statut Envoyé n’envoie rien.

Voir [les 31 écrans, leur couverture et les hypothèses métier](COUVERTURE.md). Les tests utilisent une base éphémère. Le connecteur PostgreSQL distant n’a pas été validé sur un serveur externe.

## Recette des tickets 15 à 27

Lancer `SAFARI_EPHEMERAL=1 SAFARI_REFERENCE=1 bun server.js` dans l’agence demo. La base reste en mémoire. La commande `bun test reference.test.js` rejoue les contrôles chiffrés. Le workflow GitHub Actions lance toute la suite sur les propositions de changement et les envois de commits.

Dans **Circuit témoin**, ouvrir **Coûts internes**. Quatre adultes en deux doubles sur trois nuits coûtent 480 € d’hébergement. Les prestations de 32, 24, 20 et 10 € donnent 86 €. Le transfert de deux véhicules reste dans ces prestations. Le circuit coûte 85 + 85 + 95 €, auxquels s’ajoutent 200 € de retour et 8 € de repas chauffeur. Les 473 € de transport portent le net à 1 039 €. Les frais de groupe de 21 € donnent 1 060 €, soit 265 € par personne. Dupliquer depuis Cotations et passer le dernier trajet de 100 à 140 km. La copie atteint 1 070 €, soit 267,50 € par personne. L’original conserve ses montants.

Sur le dossier Madagascar, ouvrir **Ajuster les prix**. À partir de 2 393 € nets et de 60 € de frais, passer de 20 à 25 % fait passer le prix individuel de 732,90 à 762,81 €. Annuler rétablit 732,90 €.

### Règles des calculs

- **Transport** (#20, #21). Dans un contrat Véhicule / jour, activer Mixte et saisir le prix au km. Pour chaque jour et chaque véhicule, retenir le plus élevé du minimum et du prix journalier augmenté des kilomètres. Ajouter ensuite le chauffeur si demandé. Une distance de zéro est valide. Le retour à vide appartient à cette ligne. Le mode Contrat additionne jours × (prix journalier de retour + chauffeur de retour) et kilomètres × prix à vide. Le forfait remplace cette somme. Les tronçons avant et après acceptent leurs propres journées et kilomètres. Le mode Usuel reprend le tarif journalier courant, les kilomètres mixtes et le supplément chauffeur sélectionné, sans minimum. Le carburant à vide est paramétrable séparément. Les jours du retour ne prolongent pas le séjour.
- **Précision** (#23). Les champs de tarif et de cours acceptent six décimales. Le calcul utilise decimal.js pour les produits et les arrondis, additionne les journées avant conversion, puis arrondit le coût converti au centime par ligne et séparément le supplément guide. La majoration, les frais, la taxe et le prix après division sont arrondis au centime. À mi-centime, l’arrondi s’éloigne de zéro sur la représentation décimale du nombre calculé. Ainsi 3 × 10,004 donne 30,01 et 120 × 0,2345 donne 28,14. Deux lignes de 10,004 donnent 20,00.
- **Chauffeur** (#24). Sur un service par personne, choisir Chauffeur ou Mixte, renseigner la quantité et désigner la ligne véhicule si plusieurs circulent à cette date. Le prix chauffeur distinct est défini par contrat ou période. Un zéro explicite est admis. Une valeur manquante rend le calcul provisoire. La part chauffeur rejoint le transport une seule fois. Le contrôle des transports signale les liens ambigus.
- **Protection** (#25). Définir `SAFARI_ADMIN_TOKEN` dans l’environnement du serveur pour activer la modification des trois taux d’agence avec la clé locale. Le serveur refuse cette opération sans clé valide. Ce contrôle ne gère pas les comptes utilisateurs. Dans le contrat, activer les taux propres pour déroger aux trois valeurs générales. Zéro est un taux valide. Le tarif expiré utilise le taux N+1 ou N+2 sans cumul, ou le taux Transport seul pour un transport. Après N+2, Safari alerte et conserve le dernier taux applicable. L’expiration dans la même année et l’absence de source demandent un arbitrage. Les versions conservent leurs valeurs. Une copie ou une actualisation explicite reprend les nouveaux taux. Les montants historiques confirmés restent lisibles.
- **Vente et prorata** (#28). La vente contractuelle remplace la majoration. Une majoration spécifique nulle (M0) conserve le net. En l’absence de vente, autoriser explicitement le repli sur le net majoré pour employer le prorata. Les hypothèses et scénarios figurent dans [la recette](RECETTE.md).
- **Chambres et options** (#29, #30). Répartir les voyageurs par départ ou variante. Dans Options, lier des versions de la même agence et sélectionner les rubriques publiques. Le transport retenu comprend les lignes communes et celles du choix 1 à 5. Les autres choix restent disponibles dans le devis.
- **Statut** (#26). Dans Statut et protection, choisir Tarif renseigné, Gratuit, À obtenir ou Exclu. À obtenir laisse un prix provisoire. Les anciens zéros non justifiés demandent une qualification. Le motif reste interne. Les exclusions restent consultables. Un départ provisoire ne peut pas passer en OPS.
- **Cost Sheet** (#22). Choisir le scénario puis Imprimer / PDF. L’aperçu construit uniquement l’en-tête jusqu’à Validity et Display Dates. Done on reprend la création de la version. Les champs absents affichent un tiret. Les anciens mineurs sans catégorie comptent comme enfants. Les lignes, les prix et les ventilations sont dans Coûts internes.

### Référentiels et éditions

- **Devises** (#15). EUR reste la base des calculs. Le choix de la devise de référence convertit le montant dans Coûts internes et détermine le taux croisé cible / référence de la Cost Sheet. MGA et USD conservent leurs cours dans Cours de change. Les autres devises portent leurs propres cours par euro. Le dernier cours antérieur ou égal à la date choisie sert au calcul. Les achats sont divisés par le cours de coût. La présentation multiplie les euros par le cours de présentation. Le voucher est conservé à titre informatif. La précision règle l’affichage. Une copie conserve ses taux jusqu’à actualisation explicite ou changement de date.
- **Localités** (#16). Relier explicitement chaque fournisseur et chaque extrémité de tronçon à une localité. Le sélecteur indique région, pays et code. Un renommage actualise les noms liés et conserve les textes libres, les descriptions personnalisées et les devis enregistrés. Pour un homonyme ancien, sélectionner la fiche sur chaque lien ambigu.
- **États fournisseurs** (#18). Les états imprimés et le CSV utilisent les fournisseurs visibles après filtrage. Sans contrat exclut les fiches avec contrats expirés. Contrats expirés uniquement exige au moins un contrat et toutes les fins antérieures à la date locale. Le CSV contient les en-têtes puis les colonnes du tableau dans l’ordre affiché. Encodage UTF-8 avec BOM, séparateur point-virgule, fins de ligne CRLF, guillemets doublés, apostrophe de protection pour les formules. Pour les contacts, l’ordre est entreprise, contact, poste, téléphone, courriel. Pour les prestations, fournisseur, service, détail, début, fin. La compatibilité avec un import Flat File historique reste à vérifier.
- **Photothèque** (#19). Les contrats, contenus et textes de trajet partagent des fichiers par identifiant. Les anciennes photos JPEG valides de ces fiches rejoignent la bibliothèque au démarrage. Les versions existantes conservent leurs images. Ajouter des liens avec légende et ordre sur les fiches ou les étapes. Activer Photos et légendes dans le document. Retirer une ligne détache uniquement son lien. La bibliothèque indique les utilisations, fichiers absents et orphelins. Un fichier lié est protégé. Le stockage en base remplace les déplacements de fichiers. Le remplacement réencode le fichier en JPEG sous le même identifiant, sans renommer une extension sur disque.

### Limites de comparaison avec GranIT

Les dix cas de [rapprochement](RECETTE.md) (#17) et le circuit (#27) sont synthétiques. Les résultats attendus sont des calculs indépendants du moteur Safari. Les sorties ligne par ligne de GranIT et le contrat historique n’étaient pas disponibles. La correspondance avec ses règles de retour à vide, d’arrondi et de protection reste donc à établir.

| Cas | Coûts attendus en euros | Vente par personne |
| --- | --- | --- |
| Duo, deux nuits | 160 de chambre et 40 pour 80 km | 100 |
| Famille, enfants de 3 et 12 ans | 120 en partage ou 160 en chambre propre | 30 ou 40 |
| Douze voyageurs, guide gratuit | 490 avec hébergement chauffeur et 85 de véhicule | 47,92 |
| Quatre nuits sur deux saisons | 400 majorés de 17,5 % | 117,50 |
| Vol et hôtel | 500 USD à 1,25 et 1 000 000 MGA à 5 000 donnent 400 et 200, puis 5 de frais | 151,25 |
