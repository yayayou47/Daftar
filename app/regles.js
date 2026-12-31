/* Daftar — règles métier communes (11/12, revue d'architecture, point 4) : listes et valeurs par défaut écrites UNE SEULE
   fois, lues par serveur.py (lire_regles : le JSON qui suit « DAFTAR_REGLES = ») ET par app/moteur.js
   (version autonome). Avant, chacune était recopiée dans les deux fichiers. Ce fichier ne contient QUE du JSON après le
   signe = : pas de commentaire à l'intérieur, pas de virgule finale, guillemets doubles.
   L'ordre de postes_defaut et de mots_cat_maison compte : le premier qui correspond l'emporte. */
(typeof self !== 'undefined' ? self : globalThis).DAFTAR_REGLES = {
 "natures": [
  "depense",
  "revenu",
  "virement",
  "pret",
  "remboursement",
  "investissement",
  "cession",
  "dette",
  "paiement",
  "perte",
  "suspens",
  "regularisation"
 ],
 "motifs_perte": [
  ["vol", "Vol"],
  ["comptage", "Erreur de comptage"],
  ["perdu", "Argent perdu"],
  ["arnaque", "Arnaque"],
  ["autre", "Autre"]
 ],
 "types_compte": [
  "especes",
  "courant",
  "epargne",
  "carte",
  "mobile",
  "tiers"
 ],
 "types_bien": [
  "actif",
  "passif"
 ],
 "postes_defaut": [
  {
   "id": "alimentation",
   "label": "Alimentation, vivres",
   "pour": "foyer",
   "couleur": "#2f6fa8",
   "mots": [
    "riz",
    "huile",
    "sucre",
    "farine",
    "alimentaire",
    "vivres",
    "lait",
    "pain",
    "viande",
    "poisson",
    "légumes",
    "marché"
   ]
  },
  {
   "id": "hygiene",
   "label": "Hygiène et entretien",
   "pour": "foyer",
   "couleur": "#4a9bb5",
   "mots": [
    "savon",
    "détergent",
    "javel",
    "lessive",
    "pommade",
    "blanchisseur"
   ]
  },
  {
   "id": "cadeaux",
   "label": "Cadeaux et fêtes",
   "pour": "foyer",
   "couleur": "#b0466e",
   "mots": [
    "fête",
    "anniversaire"
   ]
  },
  {
   "id": "sorties",
   "label": "Sorties et loisirs",
   "pour": "foyer",
   "couleur": "#6b5bab",
   "mots": [
    "sortie",
    "loisir",
    "promenade"
   ]
  },
  {
   "id": "loyer",
   "label": "Loyer, logement",
   "pour": "general",
   "couleur": "#c58b2a",
   "mots": [
    "loyer",
    "contribution",
    "logement"
   ]
  },
  {
   "id": "aides",
   "label": "Aides et dons",
   "pour": "general",
   "couleur": "#c0533a",
   "mots": [
    "aide",
    "aumône",
    "aumone",
    "prestation",
    "baptême",
    "mariage",
    "funéraire",
    "don"
   ]
  },
  {
   "id": "enfants",
   "label": "Enfants, école",
   "pour": "foyer",
   "couleur": "#2e8a57",
   "mots": [
    "scolarité",
    "école",
    "fourniture",
    "enfant"
   ]
  },
  {
   "id": "sante",
   "label": "Santé",
   "couleur": "#d9772f",
   "mots": [
    "médic",
    "soin",
    "examen",
    "pharmacie",
    "hôpital",
    "analyse",
    "clinique"
   ]
  },
  {
   "id": "voiture",
   "label": "Voiture",
   "pour": "general",
   "couleur": "#6b7b90",
   "mots": [
    "carburant",
    "essence",
    "gasoil",
    "assurance",
    "fiche technique",
    "amende",
    "vidange",
    "lavage",
    "garage",
    "pneu",
    "mécan",
    "voiture"
   ]
  },
  {
   "id": "tel",
   "label": "Téléphone, internet",
   "pour": "moi",
   "couleur": "#2f97ad",
   "mots": [
    "crédit",
    "forfait",
    "internet",
    "téléphone"
   ]
  },
  {
   "id": "transport",
   "label": "Transport",
   "couleur": "#8a9a2e",
   "mots": [
    "transport",
    "taxi",
    "moto",
    "clando",
    "bus"
   ]
  },
  {
   "id": "repas",
   "label": "Repas, boissons",
   "pour": "moi",
   "couleur": "#9363b0",
   "mots": [
    "dej",
    "déj",
    "diner",
    "dîner",
    "café",
    "jus",
    "boisson",
    "repas"
   ]
  },
  {
   "id": "habillement",
   "label": "Habillement",
   "couleur": "#4f6dbf",
   "mots": [
    "vêtement",
    "habit",
    "chaussure",
    "tissu",
    "pagne",
    "couture",
    "tailleur"
   ]
  },
  {
   "id": "coiffure",
   "label": "Coiffure, parfumerie",
   "couleur": "#a0663c",
   "mots": [
    "coiff",
    "tresse",
    "mèche",
    "parfum",
    "crème",
    "cosmétique"
   ]
  },
  {
   "id": "perso",
   "label": "Perso",
   "pour": "moi",
   "couleur": "#cc5f86",
   "mots": [
    "cadeau"
   ]
  },
  {
   "id": "travail",
   "label": "Travail et frais professionnels",
   "pour": "general",
   "couleur": "#5a6b7d",
   "mots": [
    "publication",
    "colloque",
    "conférence",
    "inscription"
   ]
  },
  {
   "id": "autre",
   "label": "Autre",
   "couleur": "#9a968c",
   "mots": []
  }
 ],
 "comptes_defaut": [
  {
   "id": "especes",
   "nom": "Espèces",
   "type": "especes",
   "mots": [
    "espèces",
    "especes",
    "cash",
    "liquide"
   ],
   "releves": []
  }
 ],
 "revenus_defaut": [
  {
   "id": "salaire",
   "label": "Salaire",
   "courant": true,
   "mots": [
    "salaire",
    "paie",
    "traitement",
    "salary"
   ]
  },
  {
   "id": "prime",
   "label": "Primes et indemnités",
   "courant": true,
   "mots": [
    "prime",
    "indemnité",
    "indemnite"
   ]
  },
  {
   "id": "interets",
   "label": "Intérêts",
   "courant": true,
   "mots": [
    "intérêt",
    "interet",
    "intérêts",
    "interets"
   ]
  },
  {
   "id": "mission",
   "label": "Frais de mission",
   "courant": false,
   "mots": [
    "frais de mission",
    "mission",
    "perdiem",
    "per diem"
   ]
  },
  {
   "id": "atelier",
   "label": "Ateliers, séminaires",
   "courant": false,
   "mots": [
    "atelier",
    "séminaire",
    "seminaire",
    "colloque",
    "formation"
   ]
  },
  {
   "id": "consultance",
   "label": "Consultance, expertise",
   "courant": false,
   "mots": [
    "consultance",
    "consultant",
    "expertise",
    "consultation"
   ]
  },
  {
   "id": "enseignement",
   "label": "Enseignement, vacations",
   "courant": false,
   "mots": [
    "vacation",
    "cours",
    "enseignement",
    "heures complémentaires"
   ]
  },
  {
   "id": "jury",
   "label": "Jury, soutenance, correction",
   "courant": false,
   "mots": [
    "jury",
    "soutenance",
    "correction",
    "surveillance"
   ]
  },
  {
   "id": "autre",
   "label": "Autre revenu",
   "courant": false,
   "mots": []
  }
 ],
 "types_evenement": [
  "mariage",
  "bapteme",
  "circoncision",
  "funerailles",
  "fete",
  "voyage-tourisme",
  "voyage-mission",
  "voyage-vacances",
  "sante",
  "etudes",
  "projet",
  "autre"
 ],
 "statuts_projet": [
  "etude",
  "cours",
  "pause",
  "termine"
 ],
 "periodes_prog": [
  1,
  2,
  3,
  6,
  12
 ],
 "cat_vehicule": [
  "carburant",
  "entretien",
  "reparation",
  "service",
  "achat",
  "investissement",
  "outils",
  "autre"
 ],
 "engins": [
  "voiture",
  "moto",
  "bus",
  "camion",
  "groupe",
  "autre"
 ],
 "vidange_defaut": {
  "intervalle": 3000,
  "dernier": 0,
  "prochain": 0
 },
 "materiaux": [
  {
   "id": "transport",
   "label": "Transport, livraison",
   "unite": "voyage",
   "mots": [
    "transport",
    "transports",
    "livraison",
    "charroi",
    "pousse",
    "porteur",
    "porteurs"
   ]
  },
  {
   "id": "ciment",
   "label": "Ciment",
   "unite": "sac",
   "mots": [
    "ciment",
    "ciments",
    "cimaf",
    "cpj",
    "cem"
   ]
  },
  {
   "id": "fer",
   "label": "Fer à béton (diamètre non précisé)",
   "unite": "barre",
   "mots": [
    "fer",
    "fers",
    "ferraille",
    "armature",
    "armatures",
    "etrier",
    "etriers",
    "treillis",
    "ronds"
   ]
  },
  {
   "id": "fer6l",
   "label": "Fer lisse 6 mm",
   "unite": "barre",
   "mots": [],
   "famille": "fer",
   "motif": "\\blisses?\\b"
  },
  {
   "id": "fer6",
   "label": "Fer à béton 6 mm",
   "unite": "barre",
   "mots": [],
   "famille": "fer",
   "motif": "(^|[^0-9,.])6 ?mm\\b|\\b(fers?|ronds?) (de )?6\\b(?! ?(barres?|pieces?|u)\\b)|\\bfer6\\b"
  },
  {
   "id": "fer8",
   "label": "Fer à béton 8 mm",
   "unite": "barre",
   "mots": [],
   "famille": "fer",
   "motif": "(^|[^0-9,.])8 ?mm\\b|\\b(fers?|ronds?) (de )?8\\b(?! ?(barres?|pieces?|u)\\b)|\\bfer8\\b"
  },
  {
   "id": "fer10",
   "label": "Fer à béton 10 mm",
   "unite": "barre",
   "mots": [],
   "famille": "fer",
   "motif": "(^|[^0-9,.])10 ?mm\\b|\\b(fers?|ronds?) (de )?10\\b(?! ?(barres?|pieces?|u)\\b)|\\bfer10\\b"
  },
  {
   "id": "fer12",
   "label": "Fer à béton 12 mm",
   "unite": "barre",
   "mots": [],
   "famille": "fer",
   "motif": "(^|[^0-9,.])12 ?mm\\b|\\b(fers?|ronds?) (de )?12\\b(?! ?(barres?|pieces?|u)\\b)|\\bfer12\\b"
  },
  {
   "id": "briquaillon",
   "label": "Briquaillons",
   "unite": "u",
   "mots": [
    "briquaillon",
    "briquaillons"
   ]
  },
  {
   "id": "brique",
   "label": "Briques, parpaings",
   "unite": "u",
   "mots": [
    "brique",
    "briques",
    "parpaing",
    "parpaings",
    "agglo",
    "agglos",
    "hourdis"
   ]
  },
  {
   "id": "remblai",
   "label": "Remblai, latérite (non précisé)",
   "unite": "benne",
   "mots": [
    "remblai",
    "remblais",
    "laterite",
    "terre"
   ]
  },
  {
   "id": "remblai_sable",
   "label": "Remblai sablé",
   "unite": "benne",
   "mots": [],
   "famille": "remblai",
   "motif": "\\bsabl"
  },
  {
   "id": "remblai_argile",
   "label": "Remblai argileux",
   "unite": "benne",
   "mots": [],
   "famille": "remblai",
   "motif": "\\bargil"
  },
  {
   "id": "sable",
   "label": "Sable (grain non précisé)",
   "unite": "benne",
   "mots": [
    "sable",
    "sables"
   ]
  },
  {
   "id": "sable_fin",
   "label": "Sable fin",
   "unite": "benne",
   "mots": [],
   "famille": "sable",
   "motif": "\\bfins?\\b"
  },
  {
   "id": "sable_moyen",
   "label": "Sable moyen grain",
   "unite": "benne",
   "mots": [],
   "famille": "sable",
   "motif": "\\bmoyens?\\b"
  },
  {
   "id": "sable_gros",
   "label": "Sable gros grain",
   "unite": "benne",
   "mots": [],
   "famille": "sable",
   "motif": "\\bgros\\b"
  },
  {
   "id": "gravier",
   "label": "Gravier",
   "unite": "benne",
   "mots": [
    "gravier",
    "graviers",
    "gravillon",
    "gravillons",
    "caillou",
    "cailloux",
    "concasse"
   ]
  },
  {
   "id": "tole",
   "label": "Tôles (type non précisé)",
   "unite": "u",
   "mots": [
    "tole",
    "toles"
   ]
  },
  {
   "id": "tole_nervuree",
   "label": "Tôle nervurée",
   "unite": "u",
   "mots": [],
   "famille": "tole",
   "motif": "\\bnervur",
   "dim": "5,8 × 0,9 m"
  },
  {
   "id": "tole_ondulee",
   "label": "Tôle ondulée",
   "unite": "u",
   "mots": [],
   "famille": "tole",
   "motif": "\\bondul",
   "dim": "2 à 6 m ou plus × 0,9 à 1 m"
  },
  {
   "id": "bois",
   "label": "Bois (autre)",
   "unite": "u",
   "mots": [
    "bois",
    "chevron",
    "chevrons",
    "planche",
    "planches",
    "lambourde",
    "lambourdes",
    "lambour",
    "lambours",
    "madrier",
    "madriers",
    "piquet",
    "piquets",
    "contreplaque",
    "coffrage",
    "perche",
    "perches",
    "bambou"
   ]
  },
  {
   "id": "lambourde",
   "label": "Lambourde (5,6 à 5,8 m)",
   "unite": "u",
   "mots": [],
   "famille": "bois",
   "motif": "\\blambour",
   "dim": "5,6 à 5,8 m"
  },
  {
   "id": "chevron",
   "label": "Chevron (5,6 à 5,8 m)",
   "unite": "u",
   "mots": [],
   "famille": "bois",
   "motif": "\\bchevron",
   "dim": "5,6 à 5,8 m ; près de deux fois l'épaisseur d'une lambourde"
  },
  {
   "id": "planche",
   "label": "Planche (5,6 à 5,8 m)",
   "unite": "u",
   "mots": [],
   "famille": "bois",
   "motif": "\\bplanche",
   "dim": "5,6 à 5,8 m"
  },
  {
   "id": "quincaillerie",
   "label": "Clous (taille non précisée), quincaillerie",
   "unite": "kg",
   "mots": [
    "clou",
    "clous",
    "pointe",
    "pointes",
    "vis",
    "boulon",
    "boulons",
    "charniere",
    "charnieres",
    "cadenas",
    "attache",
    "recuit",
    "agrafe",
    "agrafes",
    "crochet",
    "crochets",
    "faitiere"
   ]
  },
  {
   "id": "clou3",
   "label": "Clous de 3 cm",
   "unite": "kg",
   "mots": [],
   "famille": "quincaillerie",
   "motif": "\\b(clous?|pointes?)\\b[^0-9]*\\b3 ?(cm\\b|$|[^0-9,.])|\\b3 ?cm\\b.*\\b(clous?|pointes?)\\b"
  },
  {
   "id": "clou4",
   "label": "Clous de 4 cm",
   "unite": "kg",
   "mots": [],
   "famille": "quincaillerie",
   "motif": "\\b(clous?|pointes?)\\b[^0-9]*\\b4 ?(cm\\b|$|[^0-9,.])|\\b4 ?cm\\b.*\\b(clous?|pointes?)\\b"
  },
  {
   "id": "clou5",
   "label": "Clous de 5 cm",
   "unite": "kg",
   "mots": [],
   "famille": "quincaillerie",
   "motif": "\\b(clous?|pointes?)\\b[^0-9]*\\b5 ?(cm\\b|$|[^0-9,.])|\\b5 ?cm\\b.*\\b(clous?|pointes?)\\b"
  },
  {
   "id": "clou6",
   "label": "Clous de 6 cm",
   "unite": "kg",
   "mots": [],
   "famille": "quincaillerie",
   "motif": "\\b(clous?|pointes?)\\b[^0-9]*\\b6 ?(cm\\b|$|[^0-9,.])|\\b6 ?cm\\b.*\\b(clous?|pointes?)\\b"
  },
  {
   "id": "clou7",
   "label": "Clous de 7 cm",
   "unite": "kg",
   "mots": [],
   "famille": "quincaillerie",
   "motif": "\\b(clous?|pointes?)\\b[^0-9]*\\b7 ?(cm\\b|$|[^0-9,.])|\\b7 ?cm\\b.*\\b(clous?|pointes?)\\b"
  },
  {
   "id": "clou8",
   "label": "Clous de 8 cm",
   "unite": "kg",
   "mots": [],
   "famille": "quincaillerie",
   "motif": "\\b(clous?|pointes?)\\b[^0-9]*\\b8 ?(cm\\b|$|[^0-9,.])|\\b8 ?cm\\b.*\\b(clous?|pointes?)\\b"
  },
  {
   "id": "clou10",
   "label": "Clous de 10 cm",
   "unite": "kg",
   "mots": [],
   "famille": "quincaillerie",
   "motif": "\\b(clous?|pointes?)\\b[^0-9]*\\b10 ?(cm\\b|$|[^0-9,.])|\\b10 ?cm\\b.*\\b(clous?|pointes?)\\b"
  },
  {
   "id": "clou12",
   "label": "Clous de 12 cm",
   "unite": "kg",
   "mots": [],
   "famille": "quincaillerie",
   "motif": "\\b(clous?|pointes?)\\b[^0-9]*\\b12 ?(cm\\b|$|[^0-9,.])|\\b12 ?cm\\b.*\\b(clous?|pointes?)\\b"
  },
  {
   "id": "clou15",
   "label": "Clous de 15 cm",
   "unite": "kg",
   "mots": [],
   "famille": "quincaillerie",
   "motif": "\\b(clous?|pointes?)\\b[^0-9]*\\b15 ?(cm\\b|$|[^0-9,.])|\\b15 ?cm\\b.*\\b(clous?|pointes?)\\b"
  },
  {
   "id": "menuiserie",
   "label": "Portes et fenêtres",
   "unite": "u",
   "mots": [
    "porte",
    "portes",
    "fenetre",
    "fenetres",
    "grille",
    "grilles",
    "portail",
    "portails",
    "persienne",
    "persiennes"
   ]
  },
  {
   "id": "peinture",
   "label": "Peinture",
   "unite": "kg",
   "mots": [
    "peinture",
    "peintures",
    "vernis",
    "diluant",
    "enduit",
    "chaux",
    "badigeon"
   ]
  },
  {
   "id": "carrelage",
   "label": "Carrelage",
   "unite": "m2",
   "mots": [
    "carreau",
    "carreaux",
    "carrelage",
    "faience"
   ]
  },
  {
   "id": "plomberie",
   "label": "Plomberie",
   "unite": "u",
   "mots": [
    "tuyau",
    "tuyaux",
    "pvc",
    "raccord",
    "raccords",
    "coude",
    "coudes",
    "lavabo",
    "wc",
    "douche",
    "robinet",
    "robinets",
    "vanne",
    "siphon",
    "fosse"
   ]
  },
  {
   "id": "electricite",
   "label": "Électricité",
   "unite": "u",
   "mots": [
    "cable",
    "cables",
    "interrupteur",
    "interrupteurs",
    "prise",
    "prises",
    "ampoule",
    "ampoules",
    "disjoncteur",
    "gaine",
    "gaines",
    "douille",
    "douilles",
    "tableau",
    "compteur"
   ]
  },
  {
   "id": "eau",
   "label": "Eau de chantier",
   "unite": "fut",
   "mots": [
    "eau",
    "citerne",
    "fut",
    "futs",
    "barrique",
    "barriques",
    "bidon",
    "bidons"
   ]
  },
  {
   "id": "outillage",
   "label": "Petit matériel (seau, pelle…)",
   "unite": "u",
   "mots": [
    "seau",
    "seaux",
    "pelle",
    "pelles",
    "brouette",
    "brouettes",
    "truelle",
    "truelles",
    "pioche",
    "pioches",
    "marteau",
    "marteaux",
    "tamis",
    "cordeau",
    "gants",
    "niveau",
    "burin",
    "scie",
    "houe",
    "daba"
   ]
  },
  {
   "id": "carburant",
   "label": "Carburant",
   "unite": "L",
   "mots": [
    "essence",
    "gasoil",
    "gazoil",
    "carburant"
   ]
  },
  {
   "id": "autre",
   "label": "Autre",
   "unite": "u",
   "mots": []
  }
 ],
 "unites_materiau": [
  [
   "sac",
   "sac",
   "sacs"
  ],
  [
   "barre",
   "barre",
   "barres"
  ],
  [
   "benne",
   "benne",
   "bennes"
  ],
  [
   "voyage",
   "voyage",
   "voyages"
  ],
  [
   "fut",
   "fût",
   "fûts"
  ],
  [
   "u",
   "pièce",
   "pièces"
  ],
  [
   "kg",
   "kg",
   "kg"
  ],
  [
   "L",
   "L",
   "L"
  ],
  [
   "m",
   "m",
   "m"
  ],
  [
   "m2",
   "m²",
   "m²"
  ],
  [
   "m3",
   "m³",
   "m³"
  ],
  [
   "rouleau",
   "rouleau",
   "rouleaux"
  ],
  [
   "paquet",
   "paquet",
   "paquets"
  ]
 ],
 "cat_maison": [
  "terrain",
  "administratif",
  "arrosage",
  "eau",
  "maconnerie",
  "materiaux",
  "electricite",
  "main-oeuvre",
  "outils",
  "autre"
 ],
 "mots_cat_maison": [
  [
   "terrain",
   [
    "achat terrain",
    "bornage",
    "lotissement"
   ]
  ],
  [
   "administratif",
   [
    "titre foncier",
    "permis",
    "notaire",
    "mairie",
    "cadastre",
    "dossier",
    "timbre"
   ]
  ],
  [
   "main-oeuvre",
   [
    "main d",
    "main-d",
    "ouvrier",
    "gardien",
    "manoeuvre",
    "manœuvre",
    "tâcheron",
    "tacheron"
   ]
  ],
  [
   "outils",
   [
    "outil",
    "pelle",
    "pioche",
    "truelle",
    "brouette",
    "marteau",
    "burin",
    "scie",
    "machette",
    "houe",
    "daba",
    "râteau",
    "rateau",
    "niveau à",
    "cordeau",
    "décamètre",
    "decametre",
    "mètre ruban",
    "tamis"
   ]
  ],
  [
   "arrosage",
   [
    "arrosage",
    "arroser"
   ]
  ],
  [
   "eau",
   [
    "pompe",
    "forage",
    "puits",
    "citerne",
    "robinet",
    "eau"
   ]
  ],
  [
   "maconnerie",
   [
    "fondation",
    "maçon",
    "macon",
    "brique",
    "parpaing",
    "béton",
    "beton",
    "dalle",
    "mur",
    "trou",
    "fouille"
   ]
  ],
  [
   "materiaux",
   [
    "ciment",
    "sable",
    "gravier",
    "fer ",
    "tôle",
    "tole",
    "bois",
    "planche",
    "matériau",
    "materiau"
   ]
  ],
  [
   "electricite",
   [
    "électric",
    "electric",
    "câble",
    "cable",
    "solaire",
    "panneau"
   ]
  ]
 ],
 "delai_corbeille": 30,
 "jours_corbeille_max": 365,
 "roles_membre": [
  "epouse",
  "enfant",
  "autre"
 ],
 "garder_historique": 20,
 "materiaux_chantier": [
  "ciment",
  "sable",
  "gravier",
  "fer",
  "quincaillerie",
  "brique",
  "bois",
  "tole",
  "menuiserie",
  "eau",
  "electricite",
  "peinture"
 ]
};
