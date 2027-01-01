# Journal des versions de Daftar

Les versions sont numérotées `X.Y.Z` (le nom de série, « Ousnou », figure à côté). Le numéro de la version courante
est écrit à un seul endroit : `app/version.js`. Chaque version publiée a son tag `vX.Y.Z` et sa page dans
[Releases](https://github.com/yayayou47/Daftar/releases) (APK Android et zip Ubuntu).

## 1.4.39 — 2027-01-01

- Correction : au début d'un mois, « Mes finances » montrait encore le mois précédent. L'application s'ouvre maintenant
  toujours sur le mois en cours, même sans opération, et « Mes finances » y ramène (‹ › pour voir les autres mois).
- Tests : le parcours dans le navigateur ne dépend plus de la date (il échouait le 1er janvier).

## 1.4.38 — 2026-12-31

- Saisie : nature « Perte » (vol, erreur de comptage, argent perdu, arnaque…) : la somme sort du compte sans compter comme
  une dépense ; tuile « Pertes » du mois et de l'année, à part du solde du mois et du taux d'épargne.
- Saisie : nature « En suspens » pour une opération bancaire qui n'a pas abouti : ni entrée ni sortie tant qu'elle n'est
  pas régularisée. Débitée du compte, elle reste dans le patrimoine sur sa propre ligne ; attendue, elle n'est pas comptée.
  « Régulariser » (Patrimoine › En suspens, ou la ligne du journal), en tout ou en partie : rendue sur un compte, dépense,
  virement arrivé, perte ; somme reçue ou qui ne viendra pas. Alerte au-delà de 7 jours ; feuille Excel « En suspens ».
- Opérations programmées à confirmer : « Plus tard » agit en un seul appui (durée de 1 à 3 jours réglée à côté du bouton)
  et la carte disparaît aussitôt.
- Correction : un réglage des foyers fait sur le téléphone relié pouvait effacer un changement des foyers fait entre-temps
  sur l'ordinateur ; les deux sont maintenant fusionnés, comme pour les autres réglages.
- Plus rapide : solde des comptes, Patrimoine et Statistiques ; tableau des libellés plus léger après chaque saisie
  (le choix des postes n'est rempli qu'en touchant « Modifier »). Résultats affichés inchangés.
- Moins de données échangées : les bibliothèques et les icônes déjà dans l'appareil ne sont plus retéléchargées, un fichier
  inchangé n'est plus renvoyé, et le carnet est compressé entre l'ordinateur et le téléphone.
- Tests : un seul Node pour tous les tests de la page ; nouveaux tests de cohérence des fichiers et du service hors ligne ;
  `outils/mesurer.py` mesure le temps de calcul de chaque écran.

## 1.4.37 — 2026-12-30

- Opérations programmées à confirmer : « Plus tard » remet le rappel de 1, 2 ou 3 jours, dans le bandeau (toutes les
  échéances annoncées) ou dans la fenêtre (les cochées). Le report est commun au téléphone et à l'ordinateur ; l'onglet
  « Programmées » compte les échéances remises et permet de les confirmer tout de suite.
- Un investissement peut être rattaché à un projet sans bien (formation, dossier de promotion…) : bouton « Investir » sur
  la carte du projet et dans la liste des projets sans bien ; dans Une opération, « aucun bien : projet sans bien » et le
  champ « Projet sans bien ». Le projet compte ses investissements avec ses dépenses (dépensé, budget) ; la ligne du
  journal nomme le projet. Avec un bien, le projet sans bien peut aussi être indiqué. Validé par le serveur et le moteur
  du téléphone (mêmes règles).
- Matériaux : un complément de prix sans quantité (« complément », « différence », « échange », « supplément » dans le
  libellé) d'un type acheté dans une seule unité est compris dans son prix moyen, dans le tableau des matériaux et dans le
  rapport d'un projet (ex. 2 fers lisses 3 000 F + complément 1 000 F = 2 000 F la barre).
- Rapport d'un projet : la page ne saute plus en l'ouvrant ni en notant les restes (bilan recalculé après une courte pause,
  champ gardé à sa place à l'écran). Un reste peut s'écrire en fraction : 1/3 (≈ 0,33), 2 1/2, ½ ; le clavier Daftar y
  remplace « − » par « / ».
- Rapport d'un projet : les achats de matériaux sans quantité notée (donc sans reste à estimer) sont listés, repliés, sous
  les restes ; toucher un achat l'ouvre pour noter sa quantité (hors transport, eau, outillage, carburant et tranches de contrat).
- Matériaux : clous distingués par taille (3, 4, 5, 6, 7, 8, 10, 12, 15 cm), en kg, reconnus dans le libellé (« Clous de 8 cm »).
- Rapport d'un projet exporté en PDF (« Exporter en PDF », rapport enregistré ou en cours de saisie) : bilan, matériaux
  achetés (restes, utilisé, coût), contrats, dépensé par catégorie, remarques et note ; A4, pages numérotées. Fait par
  l'application elle-même (aucune bibliothèque, marche aussi dans l'APK, où le fichier se partage).
- Matériaux plus précis : fer à béton de 6, 8, 10 et 12 mm et fer lisse de 6 mm ; lambourde, chevron et planche (5,6 à
  5,8 m) ; sable fin, moyen grain et gros grain ; remblai sablé et remblai argileux ; tôle nervurée (5,8 × 0,9 m) et tôle
  ondulée (2 à 6 m × 0,9 à 1 m) ; briquaillons séparés des briques. Le type se reconnaît dans le libellé (« 6 fers de
  8 mm », « tôles nervurées », « remblai sablé », « lambour »…) ; les anciens types généraux restent (« non précisé »).
- Rapport d'un projet : tous les matériaux achetés y figurent, type par type, y compris les achats sans quantité ; les
  journaux (Mes finances, Maison, projet) nomment le type exact, avec sa dimension habituelle.
- Journal filtré sur un poste : la carte « Par membre du foyer » est repliée, avec le total et le membre en tête ; un toucher
  la déplie. Lignes plus courtes (montant, « propre · commun »), sur deux rangs au téléphone, sans « voir plus ».
- « Pour qui ? » : chaque dépense a une destination parmi quatre : Foyer, Moi, Hors foyer, À préciser. « Faites ailleurs »
  (aucun foyer coché) et les postes généraux sont fusionnés en « Hors foyer ».
- Mois et Année : barre « Pour qui » en tête des dépenses par poste (Foyer, Moi, Hors foyer, À préciser, en % des dépenses
  courantes ; un toucher ouvre la vue Foyer), puis les postes groupés par destination avec un sous-total. Un poste dont
  les lignes vont à plusieurs destinations apparaît dans chacune.
- Vue Foyer : carte « En dehors du foyer » (hors foyer et à préciser, par poste, moyenne par mois, part de vos dépenses,
  évolution) ; en vue Année, un tableau mois par mois de ces dépenses, et un tableau mois par mois de chaque foyer (une
  ligne par membre et pour vous, total du foyer chaque mois) ; un mois touché s'ouvre.
- « Préciser pour qui » : les dépenses à préciser de la période, chacune avec un bouton par réponse (Moi, Commun, chaque
  membre, Hors foyer) ; un toucher l'enregistre, avec « Annuler ».
- Une opération : « Pour » repris de la dernière dépense au même libellé (casse, accents et nombres ignorés), quand aucun
  membre n'est cité.
- Nouveau poste par défaut « Travail et frais professionnels » (hors foyer : publication, colloque, conférence,
  inscription).
- Plus de poste « Foyer » par défaut : il est remplacé par Alimentation, Hygiène et entretien, Cadeaux et fêtes, Sorties et
  loisirs (rattachés au foyer). Le foyer est une entité à part, active seulement quand l'utilisateur en déclare un : la vue
  Foyer regroupe toutes ses dépenses, quel que soit le poste.
- Une opération › Pour : la puce « Moi » est retirée ; « Moi » (chef de famille) se coche dans le menu de chaque foyer,
  seul ou avec des membres (parts égales), avec son poids quand il y a plusieurs foyers.
- Foyer, règle « tout mis en commun » : vos dépenses (Moi, chef de famille) ÷ le nombre de foyers s'ajoutent au commun de
  chaque foyer, et ce total se partage avec un poids 1/nombre de membres pour chaque membre et 1/(nombre de foyers ×
  nombre de membres) pour vous : un seul foyer de 3 membres → 4 parts égales ; 2 foyers → vous pesez ½. Le total du foyer
  ne change pas.

## 1.4.36 — 2026-12-24

- Heure d'un solde noté : affichée dans la carte du compte (« Relevé du 24/12 à 15:09 ») et dans l'historique du compte
  (« Solde noté à 15:09 », ou « sans heure : compté après toutes les opérations du jour ») ; le formulaire d'un solde
  noté (historique › Modifier, ou Noter le solde) a un champ Heure pour l'attribuer ou la corriger.
- Correction : l'heure à laquelle un solde est noté était perdue par l'ordinateur depuis le 30/11 (le motif de l'heure
  des sauvegardes automatiques avait pris le nom de celui des relevés). Une opération notée le même jour APRÈS le solde
  était alors comptée comme déjà comprise dans ce solde, d'où un faux écart. L'heure est de nouveau gardée (saisie sur
  l'ordinateur et soldes envoyés par le téléphone).
- Prix proposés d'après l'historique : en choisissant un matériau, le prix unitaire payé la dernière fois pour le même
  article (libellé le plus proche : « fer de 8 mm » n'a pas le prix du fer de 6 mm) remplit le prix unitaire et le total,
  tant qu'aucun prix n'a été tapé. Rien n'est proposé quand les prix d'un type sont trop différents.
- Projets : rubrique **Devis** (nom, fournisseur, date, lignes avec type, quantité et prix unitaire, prix proposés
  d'après l'historique). Le bouton **Réglé** note en une fois au journal du projet les achats cochés du devis, chacun avec
  son type et sa quantité ; un devis réglé garde sa date et ne se retire plus. Le rapport compte les devis à régler.
- Nouveaux types de matériau : Transport et livraison, Eau de chantier (fûts), Petit matériel (seau, pelle, brouette…) ;
  mots ajoutés (fil d'attache, coffrage, chaux, robinet…). Le rapport signale les matériaux habituels d'un chantier
  absents du projet (gravier, eau, électricité…).
- Foyer : chaque membre montre sa part propre (hors commun) et sa part du commun. « Moi » (chef de famille) est membre
  de chaque foyer : sa part y est de vos dépenses ÷ le nombre de foyers (en entier avec un seul foyer), comptée dans le
  total du foyer, ses indicateurs et « Dépenses par poste » › Par membre du foyer. Il ne prend pas de part du commun.
- Une opération : dès qu'un type de matériau est choisi, **Quantité**, **Prix unitaire** et **Prix total** s'affichent l'un
  sous l'autre ; quantité × prix unitaire donne le prix total (le montant de l'opération) et, dans l'autre sens, le prix
  total ÷ la quantité donne le prix unitaire.
- « Matériaux achetés » (vue Maison, carte d'un projet) : replié, se déplie au toucher.
- Projets : rubrique **Rapport du projet**. On y estime ce qui reste de chaque matériau acheté (briques, sable, tôles…),
  la surface construite et une note ; le rapport calcule le coût réel estimé (dépensé + reste dû aux contrats − valeur des
  restes) sans modifier les achats, le coût au m² et les quantités utilisées par m², la répartition par catégorie, l'écart
  au budget, les écarts de prix d'un même article, les frais de repas des ouvriers, la durée et le rythme des dépenses.

## 1.4.35 — 2026-12-23

- Maison : un achat pour une maison a un **type de matériau** (ciment, fer à béton, briques, sable, tôles, bois, portes et
  fenêtres…) et une **quantité** avec son unité (sacs, barres, bennes, pièces, kg…), remplis d'après le libellé
  (« Ciment 35 cimaf 3 sacs », « Ciment Cimaf 35 (3) », « Brique rouge 4 000 (8 cm) » : la classe du ciment, une
  dimension ou le numéro d'une tranche ne sont pas pris pour une quantité) et modifiables. Le prix par unité s'affiche
  pendant la saisie. La vue Maison et la carte d'un projet ont un tableau « Matériaux achetés » (quantité, montant, prix
  moyen) ; l'export Excel a les colonnes Matériau, Quantité, Unité.

## 1.4.34 — 2026-12-22

- Foyer : les dépenses communes d'un foyer sont réparties à parts égales entre ses membres ; chaque membre montre sa part
  propre et sa part du commun, et chaque ligne (commun, membres, Moi) son évolution en % par rapport à la période
  d'avant. Le coût d'un enfant par mois compte désormais sa part du commun.
- Dépenses par poste : toucher un poste (Foyer, Santé, Habillement…) montre en tête du journal le coût de chaque membre de
  chaque foyer pour ce poste, du plus cher au moins cher, avec sa part du foyer ; le commun y est réparti à parts égales.
- Téléphone relié à l'ordinateur : la corbeille et l'historique des réglages sont aussi DANS le téléphone (reçus à la
  synchronisation). Consulter, rétablir, effacer, vider, changer le délai, revenir en arrière ou aux réglages d'origine
  se fait sans liaison ; ces actions partent à l'ordinateur avec les saisies. « Annuler » après un réglage existe aussi sur
  le téléphone. L'heure des sauvegardes automatiques se change sur le téléphone même hors ligne.

## 1.4.33 — 2026-12-12

- Projets : « Modifier le contrat » aussi dans la carte dépliée d'un contrat, sous l'historique de ses paiements.

## 1.4.32 — 2026-12-12

- Sauvegardes automatiques (téléphone, lien web) : une base devenue vide ne fait plus partir la dernière sauvegarde qui
  contient des opérations ; elle reste gardée, en plus des 3 de chaque sorte, tant qu'aucune nouvelle sauvegarde n'en a.
- Projets : toucher un contrat (nom, barre de progression ou reste à payer) déplie l'historique de ses paiements (du plus récent au plus ancien, payé et reste
  après chacun) ; une ligne se modifie d'un toucher.
- Projets : les champs d'un nouveau contrat n'apparaissent qu'après « Ajouter un contrat » (Annuler les replie).
- Projets : « Modifier » sur chaque contrat (nom, montant convenu, contact ; ses paiements restent rattachés) ; dans l'historique
  d'un contrat, toucher une tranche ouvre ce paiement pour le modifier (date, montant, compte…).
- Données perdues sur le téléphone (plainte d'un utilisateur : tout effacé au réveil, sauvegardes automatiques comprises) :
  - l'APK n'avait pas la permission d'écrire dans Documents sur Android 10 et plus ancien : la copie de secours
    (Documents/Daftar) n'y était jamais écrite. Les permissions sont maintenant déclarées (limitées à ces versions) ;
  - une base vide (données de l'application effacées) n'écrase plus la copie de secours ; avant, elle la remplaçait 3 s
    après le démarrage ;
  - une copie par jour est gardée hors de l'application (Documents/Daftar/sauvegardes, 7 jours) ;
  - au démarrage sur une base vide, Daftar cherche toutes les copies de Documents/Daftar et propose la plus complète ; si
    Android refuse de l'ouvrir, il indique de passer par « Importer ».
  - lien web (le cas de cet utilisateur : rien ne peut être gardé hors du navigateur) : rappel d'export chaque jour si le
    navigateur n'a pas protégé le stockage, tous les 3 jours sinon (7 jours pour l'APK), avec un texte qui dit le risque ;
    l'accueil d'une base vide propose « Reprendre une sauvegarde » (fichier exporté).
  - sauvegarde mensuelle automatique et obligatoire : l'APK écrit une copie par mois dans
    Documents/Daftar/sauvegardes (12 gardées) ; sur le lien web, sans export depuis 30 jours, une fenêtre qui ne se ferme
    qu'une fois le fichier enregistré ou envoyé (WhatsApp, Drive, e-mail).
  - un export annulé dans le partage de l'APK n'est plus compté comme une sauvegarde faite.
  - export avec ou sans mot de passe, au choix à chaque export (AES-GCM 256, clé tirée du mot de passe par
    PBKDF2-SHA256) ; l'import demande le mot de passe d'un fichier protégé.
  - écran Sauvegarde : état des sauvegardes (données, place occupée, dernier export, sauvegardes automatiques, copie
    dans Documents).
- Architecture (revue) : gabarits HTML qui échappent d'eux-mêmes (carte d'un projet et cartes des projets d'abord) ;
  sauvegardes regroupées dans app/sauvegarde.js ; projets sortis de vues.js dans app/projets.js ; listes et valeurs par
  défaut des règles (natures, postes, catégories…) écrites une seule fois dans app/regles.js, lues par le serveur et par
  le moteur du téléphone.

- Remboursement d'un prêt (carte du prêt, liste des prêts, journal) : le compte qui reçoit l'argent est choisi dans le
  formulaire même (« Reçu sur le compte »), et non plus dans « Autres réglages » ; il est proposé à celui du prêt, avec le
  rappel « prêté depuis … » : un prêt en espèces peut être remboursé sur la banque ou Airtel Money. Même champ visible
  pour le paiement d'une dette (« Payé avec »).

- Catégorie « Matériel et outils » pour les travaux d'une maison (pelle, pioche, truelle, brouette, marteau…) et pour les
  engins (cric, clé, tournevis…), reconnue d'après le libellé ; couleur propre dans les graphiques, en clair et en sombre.

- Heure des opérations : le journal (Mes finances, historique d'un compte, Maison, Engins) affiche l'heure de saisie à la
  seconde (« à 14:47:48 », ou « saisie le 06/12/26 à 14:47:48 » pour une opération notée un autre jour), et « modifiée le …
  à … » quand elle a été changée ensuite ; aussi dans le bandeau de modification et dans l'export Excel (colonnes « Saisie
  le » et « Modifiée le »). Ces heures étaient déjà enregistrées : les opérations anciennes les montrent aussi, sauf celles
  reprises de l'ancien carnet, dont l'heure n'est pas connue.

- Opérations programmées (menu ≡ › Programmées) : chaque frais, abonnement ou intérêt se lit en une ligne (libellé,
  montant, périodicité, compte, prochaine échéance) ; « Modifier » ouvre ses champs, avec « Enregistrer » et « Annuler »
  sous la ligne ; une ligne ajoutée s'ouvre directement et redevient une ligne une fois enregistrée.

## 1.4.31 — 2026-12-08

- Projets : un bien peut avoir plusieurs projets, chacun avec son nom, son budget, son échéance et son suivi (par exemple
  la maçonnerie d'une maison à part). Dans Une opération, le champ « Projet » (visible dès que le bien a un projet)
  choisit celui que l'investissement finance (des briques pour la chambre, par exemple) ; il est reconnu par un mot de son nom dans le libellé (« ciment clôture »).
  Sans choix (« — aucun projet — »), l'investissement ne compte pour aucun projet : frais de géomètre, achat du terrain…
  Un projet se nomme dans sa fiche ou directement dans sa carte (proposé d'emblée s'il n'a pas de nom).
- Suivi d'un projet : touchez un projet (Mes biens › Projets, vue Maison, ou « Suivi » dans les réglages) pour ouvrir sa
  carte : budget, dépensé, reste du budget, échéance, avancement, responsable, et « Ce qui reste à faire », une liste de
  tâches à cocher, avec un coût estimé facultatif comparé au reste du budget. Le journal du projet s'y affiche (ses
  opérations seulement, avec le total cumulé ; une ligne touchée s'ouvre pour être modifiée), avec « Voir au journal ».
  Les projets sans bien (voyage, études…) ont la même carte.
- Contrats payés par tranches : un projet peut avoir plusieurs contrats (le maçon à 180 000 FCFA, le menuisier…), chacun
  avec son montant convenu. Chaque paiement désigne son contrat (champ « Contrat payé » de Une opération, reconnu par un mot
  de son nom dans le libellé) : la carte du projet montre, par contrat, le payé, le reste à payer et un bouton « Payer »
  (libellé « tranche 3 … » préparé). Les matériaux du même projet comptent dans son dépensé, pas dans un contrat.
- Icônes des rubriques d'un projet : contrats, ce qui reste à faire, déjà fait, journal du projet, renommer ; projets
  en cours (carte du bien) et projets de la vue Maison.
- Carte d'un bien : ses projets en cours s'affichent dessous (Mes biens et Patrimoine) ; un projet touché ouvre son suivi.
  Dans Mes biens, le groupe « Projets » ne garde que les projets sans bien.
- Vue Maison : le budget des projets (somme de leurs budgets) est comparé aux investissements qui leur sont rattachés ;
  chaque projet est listé avec sa jauge.
- Export Excel (Maison) : feuille « Projets » (budget, dépensé, reste, tâches restantes, coût estimé, total des contrats et
  reste à payer, responsable).

## 1.4.30 — 2026-12-05

- Message d'annulation (« Annuler » en haut de l'écran) : 3 secondes au lieu de 5 (toujours en pause sous le doigt ou la souris).
- Fiche d'un bien : bouton « Investir » à côté de Modifier / Vendre (Une opération pré-remplie : investissement dans ce
  bien) ; le bouton « + Dépense » des projets sur un bien devient « Investir ».
- Textes d'aide repliés : un paragraphe explicatif de plus de 2 lignes est coupé à 2 lignes avec un lien « Voir plus »
  (« Voir moins » une fois ouvert), mesuré à l'écran : partout dans l'application, sans toucher aux messages d'état.
- Icônes : chaque type d'événement a la sienne (mariage, baptême, circoncision, funérailles, fête, voyages, santé, études,
  projet) ; un bien prend celle de son type (voiture, moto, bus, camion, groupe électrogène) ou de son nom (maison,
  terrain…) : Mes biens, Patrimoine, Engins, Maison, réglages.
- Achat et vente d'un bien en une ou plusieurs tranches : « Noter l'achat » (fiche du bien) fixe le prix d'achat, la date et le
  vendeur, et choisit le paiement : en une seule tranche (par défaut, tout le prix noté au journal) ou en plusieurs tranches
  (premier versement noté ; le reste est une dette envers le vendeur, dans Patrimoine › Dettes et en moins du patrimoine ;
  « Payer une tranche » ouvre sa carte). « Vendre » a le même choix (une seule tranche par défaut). Le prix n'est compté
  qu'une fois dans le coût de revient.
- Une opération, investissement : la case « Achat du bien lui-même » n'est cochable que si la fiche du bien n'a pas de
  prix d'achat (sinon l'opération est un frais ou des travaux) ; « Noter l'achat au journal » la garde cochée et figée.
- Biens : sans estimation, la « Valeur actuelle » affiche le coût de revient (achat + investissements), qui était déjà
  la valeur comptée dans le patrimoine ; avant, l'écran disait « non renseignée ».
- Coller une liste et devises : une ligne sur un compte en devise est lue dans sa devise ; une marque dans la ligne ($, €,
  ¥, USD, EUR…, « dollars », « euros ») fixe la devise de la ligne, convertie en francs CFA au taux de Parités. L'aperçu
  montre le montant en devise et son équivalent, avec un choix de devise par ligne. Le mode « en milliers » ne vaut que
  pour les francs CFA ; un solde « ( 250 ) » d'un compte en devise est dans sa devise.
- Engins : type de carburant (essence par défaut, gasoil, autre) et prix du litre (700 FCFA par défaut, réglable) dans la
  fiche de l'engin. Un plein saisi sans litres les calcule (montant ÷ prix du litre), modifiables ; même calcul dans
  Coller une liste. Dans la vue Engins, les anciens pleins sans litres sont estimés (indiqué « dont … L estimés »), et
  comptent dans la consommation ; le prix moyen du litre vient des pleins aux litres notés, sinon du prix réglé.

- Tableaux en cartes sur téléphone : les tableaux larges (mois d'un engin, vidanges, travaux de la maison, tableau par mois
  de l'année, prêts et dettes, Foyer, aperçu de Coller une liste, données des statistiques) se lisent comme un journal,
  une carte par ligne (le mois ou la personne en titre, puis « intitulé : valeur », cases vides masquées), sans
  défilement de côté. Prêts et dettes : 5 cartes, puis « Voir les N autres ». L'ordinateur garde les tableaux.
- Fiche d'un bien : mots-clés d'investissement proposés selon son type (engin : moteur, jante, peinture, tôlerie,
  carrosserie, boîte de transmission ; maison : ciment, brique, fer, toiture… ; terrain : clôture, bornage, forage…),
  à toucher pour les ajouter.

- Remboursements de prêts retirés des entrées courantes (règle de l'utilisateur, 05/12) : le prêt n'étant pas une sortie,
  son remboursement n'est plus une entrée courante ; il ne compte plus dans le solde du mois / de l'année ni dans le taux
  d'épargne (sept. 2026 : la seule entrée, 75 000 remboursés, donnait un solde de +75 000 et un taux de 100 %). Il entre
  toujours sur le compte, dans le journal, les prêts et le solde des opérations (Statistiques) ; « Entrées courantes »
  indique « hors … de prêts remboursés » ; l'export Excel a une colonne « Remboursements reçus ».
- Revue générale (05/12) :
  - garde-fous : une dette qui a des paiements ne se supprime plus (ils resteraient sans dette) ; un achat à crédit est
    rattaché à Espèces et non au compte resté choisi dans le champ masqué ; le relevé bancaire (lu en francs CFA) refuse
    un compte en devise ; le symbole d'une devise saisi dans Parités ne peut plus contenir de caractères HTML ;
  - cohérence : l'export Excel reprend les montants en devise, l'échéance et la dette payée (Journal), la devise et le
    solde en devise (Comptes), et une feuille Dettes ; la page, le serveur et le moteur autonome ont les mêmes natures
    d'opération et les mêmes statuts de projet (vérifié par les tests) ;
  - forme : le journal rappelle le montant en devise d'une opération (« · 20 $ ») ; la confirmation d'un virement montre
    le montant reçu en devise ; la carte d'un compte en devise donne la date du taux (signalé s'il a plus d'un mois) ;
    les projets sans bien apparaissent aussi dans la section Projets ; « 1 ligne » au singulier ;
  - nettoyage : code mort de l'ancienne liste « Relevés » et de l'ancien formulaire de remboursement retiré ; les lignes
    du Foyer ne sont plus traitées deux fois.

## 1.4.29 — 2026-12-04

- Fiche d'un bien (Comptes et biens) : chaque champ a son intitulé visible, en groupes (le bien, achat, description, suivi
  des dépenses, terrain). Nouveaux champs : lieu ou adresse, référence (titre foncier, immatriculation…), vendeur
  (« acheté auprès de »), note. Ils s'affichent sur la carte du bien (Patrimoine) et dans la fiche du terrain (Maison).
- Fiche d'un projet (Événements et projets) : intitulés visibles, en groupes. Nouveaux champs : statut (à l'étude, en
  cours, en pause, terminé), début des travaux, avancement des travaux (%), responsable (maçon, entrepreneur) et son
  contact. La vue Maison les affiche et estime le coût final à partir de l'avancement déclaré (investi ÷ part réalisée),
  comparé au budget.
- Projet sans bien (voyage, vacances, études) : bouton « + Projet sans bien » (Événements et projets › Projets). C'est un
  événement (type Projet, Voyage, nouveau type Études) : ses dépenses sont exceptionnelles, sans rien ajouter à un bien.
  La fiche d'un événement a désormais ses intitulés, une description et un statut ; sa ligne montre « + Dépense » et le
  dépensé face au budget, repris dans le journal filtré sur l'événement.
- Menu ≡ : le groupe « Saisir » passe sous « Personnaliser ».
- Devise d'un compte : chaque compte (espèces, banque à l'étranger…) a sa devise, le franc CFA par défaut, choisie parmi
  les devises de Parités et indépendante de la devise d'affichage. Ses soldes notés et les montants saisis sur lui sont
  dans cette devise (2 décimales) ; chaque opération garde aussi son montant en francs CFA au taux du jour, pour tous les
  totaux. La carte du compte montre son solde dans sa devise et l'équivalent en francs CFA au taux actuel, compté dans
  le patrimoine. Virement vers un compte en devise : « Montant reçu » (sinon converti au taux actuel). La devise ne
  change plus une fois que le compte a des relevés ou des opérations ; une devise utilisée ne peut pas être retirée des
  parités.
- Historique d'un compte : sur la carte du compte (Patrimoine), le bouton « Historique » remplace la liste « Relevés ».
  Il ouvre un écran à part (« ‹ Retour » ramène aux comptes) : opérations et soldes notés du compte, du plus récent au
  plus ancien, groupés par jour, avec le solde après chaque ligne (dans la devise du compte) ; un solde noté montre
  l'attendu et l'écart. Une opération s'y modifie (retour à l'historique) ou se supprime ; un solde noté se corrige (date
  et montant ; date changée = l'ancien est retiré) ou se supprime ; « Noter le solde » y est aussi. En tête, la courbe
  « Évolution du solde » (3 mois, 12 mois ou tout) : solde en fin de journée, en escalier, dans la devise du compte ;
  points pour les soldes notés (cerclés quand il y a un écart) ; bulle au survol, flèches au clavier.
- Bouton retour du téléphone : il ferme d'abord ce qui est ouvert dans la page (« Noter le solde », valeur d'un bien,
  correction d'un solde dans l'historique, clavier Daftar, menus) au lieu de quitter l'écran ; après la modification
  (ou son annulation) d'une opération, il ne ramène plus au formulaire vide mais à l'écran d'avant ; après « ‹ Retour »
  de l'historique d'un compte, il ne rouvre plus l'historique.
- Fiche d'un compte : intitulés visibles, en groupes (le compte, reconnaissance, intérêts, compte d'un tiers).

## 1.4.28 — 2026-12-03

- Prêts et dettes : toucher une ligne du tableau (Patrimoine) ouvre sa carte, seule à l'écran : état (« En cours », « En
  retard », « Remboursé », « Réglée », « Encaissée »), avancement, montants, versements notés. « ‹ Retour » ou le bouton
  retour du téléphone ramène au tableau (ou au journal d'où elle a été ouverte). Le formulaire n'affiche que le montant,
  la date et le bouton « Rembourser » / « Payer » ; compte, poste et montants rapides sont dans « Autres réglages ». Le
  clavier ne s'ouvre plus tout seul.
- Reconnaissance du poste : quand plusieurs postes reconnaissent un mot de la note, le mot-clé le plus long (le plus
  précis) l'emporte, à égalité l'ordre des postes (« données mobile » → Téléphone et non Aides, « sucre bureau » → Bureau).
- Étiquette « Remboursé » sur la ligne d'un prêt remboursé (journal et tableau), « Réglée » pour une dette payée,
  « Encaissée » pour une vente.

## 1.4.27 — 2026-12-02

- Prêts et ventes à crédit : toucher une ligne en cours ouvre, juste dessous, « Remboursement » (« Encaisser » pour une
  vente) avec le montant (le reste dû, modifiable), la date du jour et le compte du dernier prêt ; l'opération est notée
  au nom exact de la personne, sans le retaper. « Voir les opérations » mène au journal. La liste montre les prêts en
  cours du plus récent au plus ancien, 5 lignes visibles puis défilement ; les prêts soldés passent dans « Historique des
  prêts remboursés », replié, sous la liste.
- Dettes : ce que vous devez à une personne ou à une entité. Dans Saisir, nature « Dette (je dois) » (reconnue avec
  « dette » ou « emprunt ») : à qui, échéance, poste. Achat à crédit : une ligne inscrite, aucun compte ne bouge ; le
  paiement, depuis Patrimoine › Dettes (« Payer » sur la ligne), est une dépense du poste à sa date. Emprunt (« Argent
  reçu ») : l'argent entre sur le compte sans être un revenu, et son remboursement en sort sans être une dépense. Le
  reste dû compte en moins dans le patrimoine net (carte « Vous devez ») ; même liste que les prêts (5 lignes,
  historique des dettes payées) ; alerte « Dette en retard » dans Statistiques.
- Prêts et dettes au téléphone : la colonne du nom ne dépasse pas le tiers de l'écran, la date passe sous le nom.
  « Remboursement » / « Payer » ouvre d'abord un récapitulatif à confirmer (montant, date, compte, reste dû avant et
  après).
- Journal : un prêt, une dette ou une vente encore dus portent un bouton « Rembourser » / « Payer » / « Encaisser » sur
  leur ligne (et sur celles de leurs versements) ; il ouvre le formulaire dans une fenêtre. Formulaire revu (Patrimoine et
  journal) : barre d'avancement (versé sur total, reste, échéance), boutons « Tout le reste » et « Moitié », « Reste
  après » mis à jour en tapant (avertit d'un trop-perçu), versements déjà notés, date refusée si elle précède le prêt,
  la dette ou la vente.
- Versements partiels vérifiés : un remboursement s'impute désormais aux prêts les plus anciens d'une personne. Avant,
  l'échéance d'un prêt ancien déjà remboursé restait celle de la personne et pouvait signaler à tort un nouveau prêt
  « en retard » ; « depuis le » et l'échéance sont maintenant ceux des prêts encore dus.
- Message d'annulation : en haut de l'écran, plus visible (fond bleu, contour or), il disparaît après 5 secondes (barre
  de temps ; le temps s'arrête tant que le doigt ou la souris est dessus). Il suit désormais toute saisie (Une opération,
  Coller une liste), toute modification d'une opération et toute suppression.

## 1.4.26 — 2026-12-01

- Corbeille : une opération supprimée n'est plus effacée, elle va dans la corbeille (Sauvegarde et retour), d'où
  « Rétablir » la remet telle quelle. Elle n'est effacée pour de bon qu'à la fin du délai (30 jours par défaut,
  réglable de 1 à 365 jours, le même pour les comptes supprimés), ou en l'effaçant soi-même ou en vidant la corbeille.
  « Annuler » juste après une suppression la reprend de la corbeille (même identifiant). Ordinateur, téléphone relié
  (corbeille de l'ordinateur) et version autonome.
- Retour en arrière : seul le dernier changement est affiché ; « Rétablir… » propose chaque type de réglage (postes,
  budgets, comptes, biens, foyers…) avec la date de son dernier changement, et ne remet que ceux qu'on coche.
- Téléphone relié à l'ordinateur : « Retour en arrière » et « Revenir aux réglages d'origine » marchent (l'historique est
  lu sur l'ordinateur) ; ils étaient toujours grisés.
- Application Android : copie complète des données dans Documents/Daftar après chaque saisie, hors de l'application
  (elle survit à l'effacement des données ou à la désinstallation) ; proposée à la reprise sur une installation vide.
- Sauvegardes automatiques : « Télécharger » sur la ligne de la date.
- Relevés d'un compte : « Modifier » sur chaque relevé (formulaire pré-rempli ; même date = relevé remplacé, heure
  gardée) ; la liste défile de gauche à droite sur téléphone, colonne Date et titres figés.
- Sauvegarde et retour : icônes, et chaque fonction (Corbeille, Sauvegardes automatiques, Retour en arrière, Réglages
  d'origine) dans une carte qui se déplie ; « Importer des données » à côté d'« Exporter », aussi sur l'ordinateur
  (l'état remplacé est gardé dans sauvegardes/avant-import-….json) et sur le téléphone relié (l'import se fait sur
  l'ordinateur, puis le téléphone le recopie).
- Sauvegardes automatiques : « Restaurer » à côté de « Télécharger » remet la base dans l'état de cette sauvegarde ;
  l'état remplacé apparaît dans la liste (« Avant le dernier import ») et se restaure de même.
- Création d'un bien : « Type » (ex-« Rôle », sans parenthèses : Bien simple, Engin : voiture, Maison…) et « + Nouveau
  type » pour un type à vous (Terrain, Bétail…) ; nom en texte de fond ; date du jour par défaut ; prix « déjà possédé »
  (patrimoine seulement) ou « payé depuis un compte » (achat noté au journal).
- Achat d'un bien au journal : « Noter l'achat au journal » (carte du bien dans Patrimoine, vue Maison) crée un
  investissement « Achat du bien lui-même » (case dans Une opération) du prix d'achat : il sort du compte qui a payé et
  compte dans « Investi », sans être compté deux fois dans le coût de revient ni dans les travaux.
- Correction (depuis 1.4.24) : le formulaire Une opération perdait le type de revenu choisi (deviné à la place),
  « Dont ponctuel », « Revenu du mois de », l'événement et « Versé au compte de » (un commentaire avalait la fin de la
  ligne).
- Import d'une sauvegarde (version autonome) : les données remplacées restent téléchargeables (« Avant le dernier
  import »).
- Lien web : l'écran Sauvegarde dit si le navigateur protège le stockage, et comment le protéger (installer Daftar).
- Mes biens : « Modifier » et « Vendre » dans la fiche de chaque bien (vue Engins, vue Maison, carte du bien dans
  Patrimoine), pas dans la liste ; plus de « Modifier les biens » ; un seul « Ajouter un bien », avec icône (le type, engin compris, se choisit dans la fiche).
- Vente d'un bien : prix, date, acheteur, montant perçu (noté au journal, nouvelle nature « Vente d'un bien »), montant
  restant (créance sur l'acheteur, avec échéance), gain ou perte calculés ; « Encaisser » les échéances suivantes ;
  « Annuler la vente ». Un bien vendu sort du patrimoine.
- Maison : fiche du terrain (position GPS, superficie, dimensions) et documents scannés (croquis, titre foncier…),
  recopiés dans la copie miroir et repris par installer.sh.
- Solde du mois / de l'année = entrées − dépenses, courantes et exceptionnelles (l'investi, le prêté et les ventes de
  biens n'y entrent plus ; la variation des comptes reste dans Statistiques, « Solde des opérations »). Taux d'épargne
  réel : même règle, rapportée aux entrées. Prévisionnel : courant seulement, estimé de façon symétrique sur les 12
  derniers mois suivis (revenus courants : médiane mensuelle ; dépenses restantes : médiane des dépenses par jour) ; le
  1er du mois, le rythme d'un seul jour donnait −326,7 %.
- « Versé au compte de » retiré, avec ce qui l'accompagnait (libellés de vos versements et votre nom dans les comptes de
  tiers, rattachement dans « Lignes d'un seul compte ») : un versement à la caisse d'un tiers se note comme un revenu de
  ce compte, plus votre dépense. Les anciennes dépenses liées sont converties ainsi au démarrage (solde du tiers
  inchangé).

## 1.4.25 — 2026-11-30

- Sauvegardes automatiques de toute la base de données, sur l'ordinateur et sur le téléphone : chaque jour à 20:00
  (heure réglable dans Sauvegarde et retour), une copie complète ; le 1er du mois à minuit, la situation à la fin du mois
  écoulé. Les 3 derniers jours et les 3 dernières fins de mois sont gardés, chacun téléchargeable. Une sauvegarde n'est
  faite que si elle est exacte : les données n'ont pas changé depuis l'heure voulue (ordinateur éteint ou téléphone
  fermé à cette heure : elle est faite au réveil, avant toute nouvelle écriture).
- Taux d'épargne : le dernier jour du mois, le prévisionnel ne disparaît plus et le taux réel reste « — » tant qu'un
  revenu habituel (prime…) n'est pas tombé (le 30/11, −14,7 % s'affichait au lieu de « — · 45,7 % »).
- Une opération : « Revenu du mois de » pour un revenu versé un autre mois que celui qu'il concerne (prime de novembre
  reçue en décembre). Entrées, solde du mois, taux d'épargne, revenu attendu et statistiques le comptent dans ce mois ;
  le journal et les soldes des comptes gardent la date du versement.

## 1.4.24 — 2026-11-28

- Une opération : menu des membres d'un foyer ouvert vers le haut ; option « Tous les enfants » (parts égales) ; le
  choix « Pour » affiché, même par défaut, est enregistré ; « Pour » n'apparaît que si un foyer a des membres ;
  Remarque après le bouton Ajouter. Journal, export et confirmation : « pour tous les enfants (nom du foyer) » au lieu
  des prénoms.
- Modifier une ligne puis enregistrer (ou annuler) ramène à l'endroit de la page d'où on l'a ouverte.
- Bouton Foyer (Mes finances) seulement quand un foyer a des membres.
- Ordinateur : la barre des rubriques (Mes finances, Saisir, Mes biens) est aussi en bas de l'écran, avec Saisir au
  milieu au contour doré.
- Saisir ouvre une nouvelle opération à la date du jour (et non à la dernière date saisie ou modifiée).
- Champ « Pour » : les boutons Moi et foyers sont toujours affichés (plus de champ replié pour les dépenses générales,
  qui n'ont simplement rien de coché).
- Champ « Pour » : toucher « Moi » ou le foyer actif le décoche ; rien de coché = dépense faite ailleurs (enregistrée,
  elle l'emporte sur le réglage du poste).
- Foyer : quatre indicateurs (dépenses du foyer, part dans vos dépenses, par enfant et par mois, évolution par rapport
  à la période d'avant).
- Vue Année : tableau par mois et par poste replié par défaut ; tableaux larges (année, foyer, engins, maison) avec la
  ligne des titres, la première colonne et la ligne Total figées pendant le défilement.
- Projets : « + Dépense » (liste des projets, Mes biens › Maison) ouvre Une opération en investissement dans le bien.

## 1.4.23 — 2026-11-27

- Vue Foyer : seulement les dépenses faites pour une personne (le commun du foyer, chaque membre, vous). Les dépenses
  générales (voiture, loyer, aides et dons, bureau…) n'y figurent plus et restent dans Mes finances. Réglage « Pour » d'un
  poste : moi, le foyer, à préciser (santé, transport… : champ « Pour » ouvert à la saisie) ou dépense générale.
- Foyer affiché, les boutons Mois et Année changent sa période sans quitter le Foyer.

## 1.4.22 — 2026-11-27

- Pour qui : chaque poste a un réglage « Pour » (moi, le foyer, ou personne en particulier). Seuls les postes réglés
  « moi » (repas, perso, téléphone…) comptent pour vous ; voiture, aides et dons, bureau… sont des dépenses du poste,
  montrées à part dans la vue Foyer (« Dépenses de poste »). Dans Une opération, le champ « Pour » reste replié pour ces
  postes (« Préciser pour qui » l'ouvre) ; « Moi » peut aussi être choisi à la main.

## 1.4.21 — 2026-11-27

- Foyer : le bouton est à côté du mois ou de l'année (Mes finances › Mois ou Année) et montre le foyer de cette
  période ; il quitte la barre des vues.
- Une opération, champ « Pour » : Moi, Foyer 1, Foyer 2… seulement ; un foyer choisi ouvre un menu déroulant « Tous
  (commun) » ou ses membres à cocher (l'épouse et les enfants de ce foyer), au lieu d'un bouton par membre.
- Téléphone : balayer l'écran à gauche ou à droite passe à la période suivante ou précédente (Mois, Année, Foyer,
  Statistiques par mois ou par année), sans remonter aux flèches.

## 1.4.20 — 2026-11-27

- Serveur : une requête dont le corps n'a pas la bonne forme (une liste au lieu d'un objet, des éléments qui ne sont pas
  des objets) est refusée avec un message (erreur 400) au lieu de provoquer une erreur du serveur (500).

## 1.4.19 — 2026-11-27

- **Foyers** : un ou plusieurs foyers (Foyer 1, Foyer 2…), chacun avec ses membres (épouse, enfants…), dans Données et
  réglages › Foyers. Chaque dépense dit **pour qui** elle est faite : le commun d'un foyer, un ou plusieurs membres
  (parts égales), ou vous (« Moi »). Le prénom d'un membre dans la note le désigne (« pharmacie adam ») ; sans prénom,
  le poste Foyer est commun au premier foyer. Champ « Pour » dans Une opération, colonne « Pour » dans l'export Excel,
  filtre du journal.
- Mes finances › **Foyer** : dépenses du commun et de chaque membre, par mois ou par année, moyenne par mois, coût
  d'un enfant par mois, tableau membres × postes.
- Postes **Habillement** et **Coiffure, parfumerie** (nouveaux carnets ; ajoutés au vôtre).

## 1.4.18 — 2026-11-27

- Téléphone : barre du bas (Mes finances, Saisir, Mes biens) 20 % moins haute (71 → 56 px).

- Réglages en listes : postes, comptes, biens, événements, projets et types de revenus se lisent une ligne par
  élément ; « Modifier » ouvre ses champs, « Enregistrer » ou « Annuler » le referme. Libellés : le poste s'affiche,
  « Modifier » propose la liste.
- Menu ≡ : « Événements et projets » (les événements et les projets dans le même onglet) et « Types de revenus » à
  part. Un projet (budget, échéance, note) se rattache à une maison ou à tout autre bien (terrain, engin…) ; son
  avancement s'affiche dans Mes biens.
- Repères de vidange : dans Mes biens › Engins, sous le tableau des vidanges, pour l'engin affiché (« Modifier les
  repères de vidange ») ; l'onglet des réglages disparaît.

## 1.4.17 — 2026-11-27

- Téléphone : le bouton Saisir est un rectangle arrondi DANS la barre du bas (bleu du logo, contour or), et non plus un
  rond qui dépasse.

## 1.4.16 — 2026-11-27

- Téléphone : bouton Saisir de la barre du bas agrandi, rond, cerclé d'or, au-dessus de la barre.
- Mes biens : plus de « Modifier » sur chaque carte ; on modifie par « Modifier les biens ».

## 1.4.15 — 2026-11-27

- Barre des rubriques : Mes finances à gauche, Saisir au milieu, **Mes biens** à droite. Mes biens présente tous les
  biens (engins, maisons, autres biens) : toucher un bien ouvre son carnet (Engins, Maison) ou le Patrimoine ;
  « Modifier » mène à sa ligne dans Comptes et biens ; « + Ajouter un engin », « + Ajouter un bien ». Barre
  Tous | Engins | Maison dans la rubrique. « House » devient « Maison ».

- Revenu en deux parts : « Dont ponctuel » dans Une opération (revenu d'un type courant, hors événement). Un seul
  virement (salaire + rappel, prime + bonus) reste une seule opération du montant reçu, pour le solde et le
  rapprochement avec le relevé ; la part ponctuelle est comptée dans l'exceptionnel, le reste dans les revenus courants
  (taux d'épargne, revenus attendus). Journal (« dont … »), confirmation et export Excel (colonne « Dont ponctuel »).

## 1.4.14 — 2026-11-25

- La ligne du haut (logo, synchronisation, devise, jour / nuit, ≡) reste figée en haut de l'écran pendant le
  défilement, sur téléphone comme sur ordinateur (elle s'effaçait en descendant et revenait mal en remontant) ; sur
  ordinateur, la barre des rubriques est figée juste dessous.

## 1.4.13 — 2026-11-25

- En-tête : logo, synchronisation, devise, bouton jour / nuit (par défaut, le mode du navigateur) et menu ≡ ; toucher
  le logo ramène à l'accueil (Mes finances, vue Mois, mois en cours).
- Menu ≡ : la liste des réglages seule (icône, nom, description), sans le formulaire de saisie ; un réglage s'ouvre
  seul avec « ‹ Réglages » pour revenir ; l'export Excel y est rangé (groupe « Fichiers »).
- Une opération : Date | Montant, Nature | Payé avec, Poste | Versé au compte de sur une même ligne, aussi sur petit
  téléphone ; Événement sur toute la largeur.
- Téléphone : barre des rubriques (Saisir, Mes finances, Engins, House) en bas de l'écran, cachée pendant le
  défilement et de retour dès qu'on s'arrête.
- Téléphone : la ligne du haut reste collée en haut de l'écran ; elle s'efface quand on descend et réapparaît dès
  qu'on remonte.

## 1.4.12 — 2026-11-25

- Reconnaissance des notes : les pièces d'un engin (filtre, boîte, radiateur, démarreur, injecteur, frein…) et le nom
  propre de l'engin désignent l'engin, avant l'ordre des postes et avant les mots-clés des biens (« filtre huile
  boîte », « réparation pompe boîte ») ; sans engin nommé, c'est l'engin d'un poste réservé aux engins qui est choisi.
  Le type seul (« moto ») ne fait plus d'une note une dépense d'engin : « taxi moto » reste un transport.
- Statistiques : l'alerte « Écarts de relevés » ne compte que les écarts de la période analysée et sépare les sorties
  et les entrées non notées (avant : « 0 FCFA (2 écarts) » quand deux écarts s'annulaient).

## 1.4.11 — 2026-11-25

**Fiabilité**
- Synchronisation téléphone ↔ ordinateur : un réglage fait sur le téléphone n'applique que ce qui a changé (fusion
  élément par élément) et ne remplace plus les listes entières ; un poste ou un compte ajouté entre-temps sur
  l'ordinateur est gardé. Les dates de modification du téléphone sont recalées sur l'horloge de l'ordinateur.
- Reconnaissance des notes : un engin lié à un poste partagé (groupe électrogène et Foyer, moto et Transport) ne prend
  plus toutes les dépenses de ce poste ; « essence moto » va à la moto ; un nombre entre parenthèses n'est plus lu
  comme un compteur hors des lignes d'engin ; « intérêts » est un revenu sur le compte épargne qui les produit, et
  non un virement vers l'épargne.
- Formulaire : choix « — aucun engin — » pour une dépense d'un poste partagé.
- Messages d'erreur identiques sur l'ordinateur et dans la version autonome.
- Les erreurs sans conséquence ne sont plus avalées en silence (notées dans la console) ; un réglage hors ligne qui
  ne peut pas être rejoué sur le téléphone est signalé.

**Nouveau**
- Rappel de sauvegarde sur le téléphone : bandeau quand le dernier export a plus de 7 jours et que des saisies ont
  été faites depuis.
- Petit téléphone : « Une opération » sur une colonne, rubrique « Réglages » abrégée.
- Accessibilité : montants abrégés lus en entier par les lecteurs d'écran ; troisième couleur des graphiques plus
  contrastée.

**Développement**
- `app/index.html` découpé en `style.css` et six scripts (`noyau.js`, `vues.js`, `saisie.js`, `stats.js`,
  `reglages.js`, `demarrage.js`), sans étape de construction.
- Numéro de version à un seul endroit (`app/version.js`) : page, service hors ligne (nom du cache), serveur,
  publication ; le tag doit correspondre.
- Tests automatiques (`python3 -m unittest discover -s tests`), lancés avant chaque publication : API, synchronisation,
  parité `serveur.py` ↔ `moteur.js`, calculs de la page, parcours complet dans Chrome sans interface.
- Contrôle des données personnelles dans le contenu des fichiers (liste de mots gardée hors du dépôt) et crochet
  avant chaque commit.
- `CHANGELOG.md` (ce fichier) ; mode d'emploi réorganisé en Premiers pas, Usage quotidien et Avancé.

## 1.4.10 — 2026-11-20
- Cartes « Dépenses par semaine » et « Dépenses par mois » plus compactes, montants abrégés.

## 1.4.9 — 2026-11-19
- Taux d'épargne réel du mois en cours en attente tant que les revenus habituels ne sont pas arrivés.
- Filtrer un journal (poste, compte, personne, bien, mois) amène directement au journal.
- Engins : pourcentages dans la barre de vidange, comparaison avec l'année précédente, consommation colorée, date
  estimée de la prochaine vidange, coût par km hors carburant.
- Icônes colorées sur toutes les cases d'indicateurs ; Patrimoine : barre de répartition, disponible, épargne,
  intérêts attendus.
- Bas de page : Licence, À propos, Démo.
- Vues Mois et Année réordonnées ; dépenses par semaine et par mois en barres horizontales.
- Montants abrégés (K, M) dans les cartes, réglage pour tout afficher.

## 1.4.8 — 2026-11-18
- Nouveau logo (D monogramme, livre en registre, barres dorées), icône adaptative Android.
- Indicateurs : jours sans dépense, plus grosse journée, mois d'autonomie, non saisi.
- Statistiques : médiane, taux d'épargne réel et prévisionnel, postes en hausse et en baisse, alertes regroupées,
  bilan de la période, graphique des cumuls fusionné.
- Case « Exceptionnel » avec les deux montants (dépensé · reçu).

## 1.4.7 — 2026-11-18
- Passage au nouveau jour sans recharger la page.

## 1.4.6 — 2026-11-17
- Rubriques ouvertes en haut de page ; clavier Daftar avec 1 2 3 en haut.
- Vue Mois : médiane des dépenses par jour ; taux d'épargne du mois, réel et prévisionnel.
- Indicateurs limités à la période suivie ; taux d'épargne de l'année.

## 1.4.5 — 2026-11-17
- Bouton de synchronisation stable pendant les vérifications automatiques ; délai de 20 s au lieu d'une attente sans fin.

## 1.4.4 — 2026-11-16
- En-tête mobile sur une ligne, barre des rubriques figée, bouton retour qui ramène à l'écran précédent.

## 1.4.3 — 2026-11-16
- Ouverture immédiate sur le téléphone (page servie du cache, nouvelle version proposée par un bandeau).

## 1.4.2 — 2026-11-16
- Comptes et biens en deux sections ; corbeille des comptes, rétablissables pendant 30 jours.

## 1.4.1 — 2026-11-16
- Avance sur un compte de tiers comptée comme dette ou mise en sourdine.

## 1.4.0 — 2026-11-16
- Comptes gérés pour des tiers et import de leur historique ; soldes négatifs ; clavier Daftar des montants.

## 1.3.0 à 1.3.3 — 2026-11-15
- Montants saisis en FCFA par défaut (option « en milliers » par appareil).
- Réglages et reclassements hors ligne sur le téléphone synchronisé.
- Bouton « Saisir » en tête des rubriques.

## 1.2.0 à 1.2.2 — 2026-11-14
- Nouvelle identité visuelle (monogramme D).
- « Noter le solde » hors ligne sur le téléphone synchronisé.

## 1.1.0 à 1.1.3 — 2026-11-14
- L'application s'appelle désormais Daftar (dépôt, commande `daftar`, installation dans `~/Daftar`).

## 1.0.0 à 1.0.3 — 2026-11-14
- Première version publiée : suivi financier, engins et maison ; version autonome (lien web, APK) et version
  ordinateur ; événements et revenus ponctuels ; opérations programmées ; lecture des relevés bancaires (PDF, photo) ;
  plusieurs engins et maisons ; démo de trois ans ; annuler et retour en arrière ; licence MIT.
