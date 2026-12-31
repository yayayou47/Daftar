"""Parité serveur.py ↔ app/moteur.js : mêmes entrées, mêmes résultats (y compris les messages d'erreur).
Couvre les constantes partagées, le carnet vide, nettoyer (toutes les opérations de la démo + cas limites), regler,
reclasser et purger_corbeille. Demande Node ; sauté s'il est absent.
Rappel (CLAUDE.md) : toute règle changée dans l'un se reporte dans l'autre ; ce test le vérifie."""
import copy
import datetime as dt
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest

RACINE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
sys.path.insert(0, RACINE)
import serveur  # noqa: E402

JOUR = "2026-11-25"
CARNET = {"$carnet": True}         # copie neuve du carnet de démo
PARTAGE = {"$carnet": "partage"}    # le même carnet (fonctions qui ne le modifient pas)


def node(appels):
    sortie = subprocess.run(["node", os.path.join(RACINE, "tests", "moteur_node.js")],
                            input=json.dumps({"demo": JOUR, "appels": appels}), capture_output=True, text=True, check=True).stdout
    return json.loads(sortie)


def sans_volatil(x):
    """Retire ce qui dépend de l'heure (maj, horodatage de l'historique) ; rev reste comparé."""
    if isinstance(x, dict):
        return {k: sans_volatil(v) for k, v in x.items() if k not in ("maj",)}
    if isinstance(x, list):
        return [sans_volatil(v) for v in x]
    return x


def sans_dates_historique(d):
    d = copy.deepcopy(d)
    for h in d.get("historique") or []:
        h.pop("date", None)
    return d


def py(fn, *args):
    try:
        ok = fn(*args)
        return {"ok": ok, "apres": args[0] if args else None}
    except (ValueError, KeyError) as e:
        return {"erreur": str(e.args[0]) if e.args else str(e)}


@unittest.skipUnless(shutil.which("node"), "Node absent")
class Parite(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.demo = node([])["demo"]

    def comparer(self, appels, appels_py, quoi):
        js = node(appels)["res"]
        for i, (a, p) in enumerate(zip(js, appels_py)):
            with self.subTest(quoi=quoi, cas=i, entree=json.dumps(appels[i]["args"][-1], ensure_ascii=False)[:200]):
                self.assertEqual("erreur" in a, "erreur" in p, "l'un refuse, l'autre accepte : JS %r / Python %r"
                                 % (a.get("erreur"), p.get("erreur")))
                if "erreur" in a:
                    self.assertEqual(a["erreur"], p["erreur"])
                else:
                    self.assertEqual(sans_volatil(a["ok"]), sans_volatil(json.loads(json.dumps(p["ok"]))))
                    self.assertEqual(sans_volatil(sans_dates_historique(a["apres"])),
                                     sans_volatil(sans_dates_historique(json.loads(json.dumps(p["apres"])))))

    def test_constantes(self):
        js = node([])
        sortie = subprocess.run(["node", "-e", "global.window={};eval(require('fs').readFileSync(process.argv[1].replace(/moteur\\.js$/,'regles.js'),'utf8'));eval(require('fs').readFileSync(process.argv[1],'utf8'));"
                                 "const M=window.AppYaMoteur;process.stdout.write(JSON.stringify({p:M.POSTES_DEFAUT,c:M.COMPTES_DEFAUT,"
                                 "r:M.REVENUS_DEFAUT,t:M.TYPES_EVENEMENT,d:M.DELAI_CORBEILLE,v:M.vide(),s:M.STATUTS_PROJET,n:M.NATURES}))",
                                 os.path.join(RACINE, "app", "moteur.js")], capture_output=True, text=True, check=True).stdout
        m = json.loads(sortie)
        self.assertTrue(js["demo"]["operations"])
        self.assertEqual(m["p"], serveur.POSTES_DEFAUT)
        self.assertEqual(m["c"], serveur.COMPTES_DEFAUT)
        self.assertEqual(m["r"], serveur.REVENUS_DEFAUT)
        self.assertEqual(m["t"], list(serveur.TYPES_EVENEMENT))
        self.assertEqual(m["d"], serveur.DELAI_CORBEILLE)
        self.assertEqual(m["s"], list(serveur.STATUTS_PROJET))   # statuts des projets et événements (05/12)
        self.assertEqual(m["n"], list(serveur.NATURES))
        with tempfile.TemporaryDirectory() as t:
            ancien, serveur.FICHIER = serveur.FICHIER, os.path.join(t, "absent.json")
            try:
                self.assertEqual(m["v"], serveur.lire())
            finally:
                serveur.FICHIER = ancien

    def test_nettoyer_operations_de_la_demo(self):
        docs = [{k: v for k, v in o.items() if k not in ("id", "rev", "maj")} for o in self.demo["operations"]]
        appels = [{"fn": "nettoyer", "args": [doc, PARTAGE]} for doc in docs]
        js = node(appels)["res"]
        for i, doc in enumerate(docs):
            p = py(serveur.nettoyer, doc, self.demo)   # nettoyer ne modifie pas le carnet
            with self.subTest(cas=i, libelle=doc.get("libelle")):
                self.assertNotIn("erreur", js[i])
                self.assertNotIn("erreur", p)
                self.assertEqual(js[i]["ok"], json.loads(json.dumps(p["ok"])))

    def test_nettoyer_cas_limites(self):
        base = {"date": "2026-11-20", "montant": 1500, "libelle": "pain", "nature": "depense", "compte": "especes", "categorie": "alimentation",
                "cree": "2026-11-20T08:00:00Z"}   # sans cree, chaque côté prend l'heure du moment
        variantes = [
            {}, {"montant": 0}, {"montant": -5}, {"montant": "abc"}, {"montant": "1500"}, {"montant": 1500.5}, {"montant": 1e13},
            {"date": "2026-13-01"}, {"date": "20/11/2026"}, {"date": ""}, {"libelle": ""}, {"libelle": "  pain   chaud  "},
            {"libelle": "x" * 500}, {"nature": "vol"}, {"compte": "inconnu"}, {"categorie": "inconnu"},
            {"nature": "virement", "vers": "banque"}, {"nature": "virement", "vers": "especes"}, {"nature": "virement", "vers": ""},
            {"nature": "pret", "personne": "Ali", "echeance": "2026-12-31"}, {"nature": "pret", "personne": ""},
            {"nature": "remboursement", "personne": "Ali"}, {"nature": "investissement", "bien": "villa", "cat_maison": "materiaux"},
            {"nature": "investissement", "bien": ""}, {"nature": "investissement", "bien": "inconnu"},
            {"nature": "investissement", "bien": "villa", "achat": True}, {"nature": "investissement", "bien": "villa", "achat": "oui"},
            {"achat": True},
            # montants en devise (04/12)
            {"montant_devise": 12.5}, {"montant_devise": "12,5"}, {"montant_devise": -3}, {"montant_devise": 0}, {"montant_vers": 20},
            {"nature": "virement", "vers": "banque", "montant_devise": 10, "montant_vers": 15.25}, {"nature": "virement", "vers": "banque", "montant_vers": "x"},
            # dettes (2026-12-02)
            {"nature": "dette", "personne": "Boutique Halima", "categorie": "alimentation", "echeance": "2027-01-31"},
            {"nature": "dette", "personne": "Ali", "recu": True, "categorie": "alimentation"}, {"nature": "dette", "personne": ""},
            {"nature": "dette", "personne": "Ali", "echeance": "31/01/2027"}, {"nature": "dette", "personne": "Ali", "recu": "oui"},
            {"nature": "dette", "personne": "Ali", "categorie": "inconnu"}, {"dette": "a1b2c3d4e5f6"}, {"dette": "a b"},
            {"dette": 12}, {"nature": "paiement", "dette": "a1b2c3d4e5f6"}, {"nature": "paiement"}, {"nature": "paiement", "dette": ""},
            {"nature": "revenu", "dette": "a1b2c3d4e5f6"},
            # perte, somme en suspens et régularisation (31/12)
            {"nature": "perte", "motif": "vol"}, {"nature": "perte", "motif": "inconnu"}, {"nature": "perte"}, {"motif": "vol"},
            {"nature": "suspens"}, {"nature": "suspens", "attendu": True}, {"nature": "suspens", "attendu": "oui"}, {"attendu": True},
            {"nature": "suspens", "suspens": "a1b2"}, {"nature": "regularisation"}, {"nature": "regularisation", "suspens": ""},
            {"nature": "regularisation", "suspens": "a1b2"}, {"nature": "regularisation", "suspens": "a1b2", "attendu": True},
            {"suspens": "a1b2"}, {"suspens": "a b"}, {"nature": "perte", "suspens": "a1b2"}, {"nature": "pret", "personne": "Ali", "suspens": "a1b2"},
            {"nature": "virement", "vers": "banque", "suspens": "a1b2"}, {"nature": "revenu", "suspens": "a1b2"},
            {"nature": "revenu", "compte": "banque", "cat_revenu": "salaire"}, {"nature": "revenu", "cat_revenu": "inconnu"},
            {"categorie": "voiture", "vehicule": "corolla", "cat_vehicule": "carburant", "km": 120000, "quantite": 30.5},
            {"categorie": "voiture", "vehicule": "corolla", "km": -3}, {"vehicule": "inconnu"},
            {"evenement": "mariage-awa"}, {"evenement": "inconnu"}, {"remarque": "note"}, {"tiers": "banque"},
            {"nature": "revenu", "cat_revenu": "salaire", "ponctuel": 500, "cat_ponctuel": "mission"},
            {"nature": "revenu", "cat_revenu": "salaire", "ponctuel": "500,5"}, {"nature": "revenu", "ponctuel": 1500},
            {"nature": "revenu", "ponctuel": -3}, {"nature": "revenu", "ponctuel": "abc"}, {"nature": "revenu", "ponctuel": 0},
            {"nature": "revenu", "ponctuel": 200, "cat_ponctuel": "inconnu"}, {"ponctuel": 200, "cat_ponctuel": "mission"},
            # mois concerné d'un revenu (2026-11-30)
            {"nature": "revenu", "cat_revenu": "salaire", "mois": "2026-10"}, {"nature": "revenu", "mois": "2026-11"},
            {"nature": "revenu", "mois": "2025-11"}, {"nature": "revenu", "mois": "2025-10"}, {"nature": "revenu", "mois": "2026-13"},
            {"nature": "revenu", "mois": "2026-1"}, {"nature": "revenu", "mois": ""}, {"mois": "2026-10"},
            # « pour » (foyers, 2026-11-27)
            {"pour": ["adam"]}, {"pour": ["adam", "zara", "adam"]}, {"pour": "halima"}, {"pour": ["foyer1"]}, {"pour": []},
            {"pour": ["foyer1", "adam"]}, {"pour": ["inconnu"]}, {"nature": "revenu", "pour": ["adam"]},
            {"pour": ["moi"]}, {"pour": ["moi", "adam"]}, {"pour": ["moi", "moi"]}, {"pour": ["aucun"]}, {"pour": ["aucun", "foyer1"]},
            {"prog": "frais-banque", "prog_date": "2026-11-30"}, {"cree": "2026-11-20T08:00:00Z"}, {"cree": "n'importe quoi"},
            # projet d'un investissement (06/12) : projet du bien, inconnu, vide, sur un autre bien, avec un achat (ignoré), hors investissement
            {"nature": "investissement", "bien": "villa", "projet": "cloture"}, {"nature": "investissement", "bien": "villa", "projet": "inconnu"},
            {"nature": "investissement", "bien": "villa", "projet": ""}, {"nature": "investissement", "bien": "villa", "projet": 5},
            {"nature": "investissement", "bien": "corolla", "projet": "cloture"}, {"nature": "investissement", "bien": "villa", "achat": True, "projet": "cloture"},
            {"projet": "cloture"},
            # paiement d'un contrat (07/12) : contrat du projet choisi seulement
            {"nature": "investissement", "bien": "villa", "projet": "chambre", "contrat": "macon"}, {"nature": "investissement", "bien": "villa", "projet": "chambre", "contrat": "inconnu"},
            {"nature": "investissement", "bien": "villa", "projet": "cloture", "contrat": "macon"}, {"nature": "investissement", "bien": "villa", "contrat": "macon"},
            {"nature": "depense", "projet": "chambre", "contrat": "macon"}, {"nature": "investissement", "bien": "villa", "projet": "chambre", "contrat": ""},
            # type de matériau et quantité (22/12) : maison seulement ; unité par défaut du type ; inconnu refusé
            {"nature": "investissement", "bien": "villa", "materiau": "ciment", "quantite": 3}, {"nature": "investissement", "bien": "villa", "materiau": "ciment", "quantite": 3, "unite": "kg"},
            {"nature": "investissement", "bien": "villa", "materiau": "sable", "quantite": 1.5, "unite": "zz"}, {"nature": "investissement", "bien": "villa", "quantite": 4},
            {"nature": "investissement", "bien": "villa", "materiau": "beton"}, {"nature": "investissement", "bien": "villa", "materiau": 5},
            {"nature": "investissement", "bien": "villa", "materiau": "ciment", "quantite": -2}, {"nature": "investissement", "bien": "villa", "materiau": "ciment", "quantite": "abc"},
            {"nature": "investissement", "bien": "villa", "materiau": "", "quantite": 0}, {"nature": "investissement", "bien": "villa", "materiau": "toString"},
            {"nature": "depense", "materiau": "ciment", "quantite": 3}, {"nature": "investissement", "bien": "corolla", "materiau": "ciment"},
        ]
        docs = [{**base, **v} for v in variantes]
        appels = [{"fn": "nettoyer", "args": [doc, PARTAGE]} for doc in docs]
        js = node(appels)["res"]
        for i, doc in enumerate(docs):
            p = py(serveur.nettoyer, doc, self.demo)
            with self.subTest(variante=variantes[i]):
                self.assertEqual("erreur" in js[i], "erreur" in p, "JS %r / Python %r" % (js[i], p))
                if "erreur" in p:
                    self.assertEqual(js[i]["erreur"], p["erreur"])
                else:
                    self.assertEqual(js[i]["ok"], json.loads(json.dumps(p["ok"])))

    def test_regler(self):
        prm = self.demo["parametres"]
        postes = copy.deepcopy(prm["postes"])
        corps = [
            {"postes": postes[:-1] + [{"id": "sport", "label": "Sport", "couleur": "#123456", "mots": ["foot", "sport"]}] + postes[-1:]},
            {"postes": [p for p in postes if p["id"] != "repas"], "deplacer": {"repas": "alimentation"}},
            {"postes": [p for p in postes if p["id"] != "repas"]},
            {"postes": [{**postes[0], "label": postes[1]["label"]}] + postes[1:]},
            {"postes": [{**p, "pour": {"sante": "moi", "voiture": "n'importe quoi", "foyer": ""}.get(p["id"], p.get("pour"))} for p in postes]},
            {"postes": [{**postes[0], "id": "mauvais id !"}] + postes[1:]},
            {"budgets": {"alimentation": 150000, "inconnu": 5, "loyer": 0}},
            {"budgets": {"alimentation": "abc"}},
            {"comptes": prm["comptes"] + [{"id": "coffre", "nom": "Coffre", "type": "epargne", "mots": [], "releves": [{"date": "2026-11-01", "solde": 5000}]}]},
            {"comptes": [c for c in prm["comptes"] if c["id"] != "mobile"]},
            # devise d'un compte (04/12) : code de 3 lettres (minuscules acceptées), XAF = rien, code invalide refusé
            {"comptes": prm["comptes"] + [{"id": "usd", "nom": "Dollars", "type": "especes", "devise": "usd", "mots": [], "releves": [{"date": "2026-11-01", "solde": 120.5}]}]},
            {"comptes": prm["comptes"] + [{"id": "xaf", "nom": "Coffre", "type": "especes", "devise": "XAF", "mots": []}]},
            {"comptes": prm["comptes"] + [{"id": "bad", "nom": "Mauvais", "type": "especes", "devise": "DOLLAR", "mots": []}]},
            {"comptes": prm["comptes"] + [{"id": "frere", "nom": "Compte du frère", "type": "tiers", "titulaire": "Frère", "moi": ["ali"],
                                           "contrib": ["contribution"], "releves": [{"date": "2026-11-01", "solde": -244000}]}]},
            {"biens": [b for b in prm["biens"] if b["id"] != "villa"]},
            {"biens": prm["biens"] + [{"id": "champ", "nom": "Champ", "type": "actif", "date_achat": "2025-01-01", "prix_achat": 800000,
                                       "poste": "", "mots": ["champ"], "estimations": [{"date": "2026-01-01", "valeur": 900000}]}]},
            # projet sur un bien qui n'est pas une maison (2026-11-27), échéance invalide, projet retiré d'une maison
            {"biens": prm["biens"] + [{"id": "champ", "nom": "Champ", "type": "actif", "mots": [],
                                       "projet": {"budget": 500000, "echeance": "2027-06-30", "note": "clôture"}}]},
            {"biens": prm["biens"] + [{"id": "champ", "nom": "Champ", "type": "actif", "mots": [], "projet": {"echeance": "demain"}}]},
            {"biens": [{**b, "maison": False, "projet": None} if b["id"] == "villa" else b for b in prm["biens"]]},
            # plusieurs projets nommés par bien et ce qui reste à faire (06/12) : tâches (coût estimé, date de fin), identifiants
            # en double, tâche sans texte, liste invalide, ancien « projet » (= projet « p1 ») à côté d'une liste
            {"biens": [{**b, "projets": [{"id": "gros-oeuvre", "nom": "  Gros  œuvre ", "budget": 9000000, "statut": "cours", "taches": [
                {"id": "t1", "texte": " Dalle ", "fait": False, "cout": 2500000}, {"id": "t2", "texte": "Murs", "fait": True, "date_fait": "2026-11-02"},
                {"id": "t3", "texte": "Toit", "fait": "oui", "date_fait": "2026-11-02", "cout": 0}, {"id": "t4", "texte": "Porte", "cout": "150000"}]},
                {"id": "maconnerie", "nom": "Maçonnerie", "budget": "4000000", "taches": []}]} if b.get("maison") else b for b in prm["biens"]]},
            *[{"biens": [{**b, "projets": l} if b.get("maison") else b for b in prm["biens"]]} for l in (
                [{"id": "a", "nom": "A"}, {"id": "a", "nom": "B"}], [{"id": "Mauvais id", "nom": "A"}], ["texte"], [],
                [{"id": "a", "taches": [{"id": "t1", "texte": "  "}]}], [{"id": "a", "taches": [{"id": "t1", "texte": "x"}, {"id": "t1", "texte": "y"}]}],
                [{"id": "a", "taches": "dalle"}], [{"id": "a", "taches": [{"id": "t1", "texte": "x", "cout": -5}]}], [{"id": "a", "echeance": "bientôt"}])],
            {"biens": [{**b, "projets": {"id": "a"}, "projet": {"budget": 100}} if b.get("maison") else b for b in prm["biens"]]},
            {"biens": [{**{k: v for k, v in b.items() if k != "projets"}, "projet": {"budget": 0, "echeance": "", "note": ""}} if b.get("maison") else b for b in prm["biens"]]},
            {"evenements": [{**e, "taches": [{"id": "t1", "texte": "Billets", "fait": True}]} for e in prm["evenements"]]},
            {"evenements": [{**e, "taches": [{"id": "t1"}]} for e in prm["evenements"]]},
            # type choisi par l'utilisateur (sorte) : gardé pour un bien simple, ignoré pour une maison ou un engin
            {"biens": prm["biens"] + [{"id": "champ", "nom": "Champ", "type": "actif", "mots": [], "sorte": "  Terrain   agricole "}]},
            {"biens": [{**b, "sorte": "Terrain"} for b in prm["biens"]]},
            # événement = projet sans bien (04/12) : type « études », statut connu ou ignoré
            {"evenements": prm["evenements"] + [{"id": "etudes-zara", "nom": "Études Zara", "type": "etudes", "statut": "cours", "budget": 900000, "note": " licence "}]},
            {"evenements": [{**e, "statut": "fini"} for e in prm["evenements"]]},
            # carburant d'un engin (05/12) : type connu ou ignoré, prix du litre positif (décimales), invalide refusé
            {"biens": [{**b, "carburant": "gasoil", "prix_litre": 715.5} if b.get("vehicule") else b for b in prm["biens"]]},
            {"biens": [{**b, "carburant": "diesel", "prix_litre": "700"} if b.get("vehicule") else b for b in prm["biens"]]},
            {"biens": [{**b, "prix_litre": -5} if b.get("vehicule") else b for b in prm["biens"]]},
            {"biens": [{**b, "prix_litre": "abc"} if b.get("vehicule") else b for b in prm["biens"]]},
            {"biens": [{**b, "carburant": "essence", "prix_litre": 700} if not b.get("vehicule") else b for b in prm["biens"]]},
            # description d'un bien et suivi d'un projet (04/12) : textes coupés, statut connu, avancement 0–100 arrondi, dates
            {"biens": [{**b, "lieu": "  Koundoul,  quartier  Nord ", "vendeur": "Ali", "reference": "TF 1234", "note": "x" * 400} for b in prm["biens"]]},
            {"biens": [{**b, "projet": {"budget": 500000, "debut": "2026-01-10", "statut": "cours", "avancement": 12.5, "responsable": " Adam ", "contact": "66 00 00 00"}}
                       if b.get("maison") else b for b in prm["biens"]]},
            *[{"biens": [{**b, "projet": {"avancement": v}} if b.get("maison") else b for b in prm["biens"]]}
              for v in (0, 100, 101, -1, "50", "abc", "  ", True, [50], 99.5)],
            {"biens": [{**b, "projet": {"statut": "fini", "debut": "10/01/2026"}} if b.get("maison") else b for b in prm["biens"]]},
            {"biens": [{**b, "projet": {"statut": "pause", "debut": ""}} if b.get("maison") else b for b in prm["biens"]]},
            # contrats d'un projet (07/12) : nom requis, montant positif, ids uniques, contact facultatif
            *[{"biens": [{**b, "projets": [{"id": "p1", "nom": "Chambre", "contrats": v}]} if b.get("maison") else b for b in prm["biens"]]}
              for v in ([{"id": "macon", "nom": " Maçon ", "montant": "180000", "contact": "66"}], [{"id": "m", "nom": "", "montant": 5}],
                        [{"id": "m", "nom": "A", "montant": 0}], [{"id": "m", "nom": "A", "montant": -5}], [{"id": "m", "nom": "A", "montant": "abc"}],
                        [{"id": "m", "nom": "A", "montant": 5}, {"id": "m", "nom": "B", "montant": 6}], [{"id": "", "nom": "A", "montant": 5}],
                        ["x"], "oui", [], None, "", [{"id": "m", "nom": "A", "montant": 12.5}])],
            # achat payé en tranches (05/12) : échéance valide ou vide, objet vide, valeurs refusées, ignoré si faux ou vide
            *[{"biens": [{**b, "tranches": t} for b in prm["biens"]]}
              for t in ({"echeance": "2027-01-31"}, {"echeance": ""}, {}, {"echeance": "31/01/2027"}, "oui", [1], [], True, False, "", 0, None)],
            # foyers : membre ajouté, membre utilisé retiré (refus), identifiants en double, date invalide, foyer sans nom
            {"foyers": [{**prm["foyers"][0], "membres": prm["foyers"][0]["membres"] + [{"id": "ali", "nom": "Ali", "role": "enfant", "mots": ["ali"]}]},
                        {"id": "foyer2", "nom": "Foyer 2", "membres": []}]},
            {"foyers": [{**prm["foyers"][0], "membres": prm["foyers"][0]["membres"][:1]}]},
            {"foyers": [{**prm["foyers"][0], "membres": prm["foyers"][0]["membres"] + [{"id": "adam", "nom": "Adam 2"}]}]},
            {"foyers": [{**prm["foyers"][0], "membres": prm["foyers"][0]["membres"] + [{"id": "ali", "nom": "Ali", "naissance": "2020-13-45"}]}]},
            {"foyers": prm["foyers"] + [{"id": "foyer2", "nom": ""}]},
            {"devises": [{"code": "XAF", "taux": 1}, {"code": "EUR", "taux": 655}, {"code": "usd", "taux": "592,13"}]},
            {"devises": [{"code": "EURO", "taux": 655}]},
            {"revenus": [{"id": "salaire", "label": "Salaire", "courant": True, "mots": ["salaire"]}]},
            {"evenements": prm["evenements"][:1]},
            {"programmees": prm["programmees"] + [{"id": "interets", "libelle": "Intérêts", "nature": "revenu", "mode": "interets",
                                                   "compte": "epargne", "cat_revenu": "interets", "periode": 6, "jour": 31, "debut": "2026-01-01"}]},
            # échéances remises à plus tard (30/12) : doublon (la dernière gagne), ignorée, dates invalides, valeurs mal formées
            *[{"programmees": [{**prm["programmees"][0], "ignorees": ["2026-10-30"], "reports": t}]} for t in (
                [{"echeance": "2026-11-30", "jusqua": "2026-12-01"}, {"echeance": "2026-09-30", "jusqua": "2026-10-02"},
                 {"echeance": "2026-11-30", "jusqua": "2026-12-03"}],
                [{"echeance": "2026-10-30", "jusqua": "2026-11-01"}, {"echeance": "2026-11-30", "jusqua": "2026-11-30"},
                 {"echeance": "30/11/2026", "jusqua": "2026-12-01"}, {"echeance": "2026-11-30"}, None, [], "x", 3],
                [], None, "oui", {"echeance": "2026-11-30"}, 5)],
            {"origine": True},
        ]
        appels = [{"fn": "regler", "args": [CARNET, c]} for c in corps]
        attendu = [py(serveur.regler, copy.deepcopy(self.demo), copy.deepcopy(c)) for c in corps]
        self.comparer(appels, attendu, "regler")

    def test_projet_retire_avec_investissements(self):
        # un projet qui porte des investissements ne peut pas être retiré (06/12) ; sans eux, il peut l'être
        d = copy.deepcopy(self.demo)
        for o in d["operations"]:
            if o.get("bien") == "villa":
                o.pop("projet", None)
                o.pop("contrat", None)
        op = next(o for o in d["operations"] if o.get("nature") == "investissement" and o.get("bien") == "villa")
        op["projet"] = "cloture"
        villa = lambda ps: [{**b, "projets": ps} if b["id"] == "villa" else b for b in d["parametres"]["biens"]]
        pj = next(b for b in d["parametres"]["biens"] if b["id"] == "villa")["projets"]
        corps = [{"biens": villa(pj[:1])}, {"biens": villa(pj[1:])}, {"biens": villa(pj[::-1])}]
        appels = [{"fn": "regler", "args": [d, c]} for c in corps]
        attendu = [py(serveur.regler, copy.deepcopy(d), copy.deepcopy(c)) for c in corps]
        self.assertIn("erreur", attendu[0])
        self.assertNotIn("erreur", attendu[1])
        self.comparer(appels, attendu, "regler")

    def test_contrat_retire_avec_paiements(self):
        # un contrat payé ne peut pas être retiré (07/12) ; l'autre (aucun paiement) peut l'être
        d = copy.deepcopy(self.demo)
        villa = next(b for b in d["parametres"]["biens"] if b["id"] == "villa")
        sans = lambda cid: [{**b, "projets": [{**p, "contrats": [c for c in p.get("contrats", []) if c["id"] != cid]} for p in b["projets"]]}
                            if b["id"] == "villa" else b for b in d["parametres"]["biens"]]
        corps = [{"biens": sans("macon")}, {"biens": sans("menuisier")}]
        appels = [{"fn": "regler", "args": [d, c]} for c in corps]
        attendu = [py(serveur.regler, copy.deepcopy(d), copy.deepcopy(c)) for c in corps]
        self.assertIn("erreur", attendu[0])
        self.assertNotIn("erreur", attendu[1])
        self.assertTrue(villa)
        self.comparer(appels, attendu, "regler")

    def test_rapport_d_un_projet(self):
        # rapport final d'un projet (24/12) : date, surface, note, restes estimés par matériau ; mêmes résultats et messages
        d = copy.deepcopy(self.demo)
        avec = lambda r: [{**b, "projets": [{**p, "rapport": r} if p["id"] == "chambre" else p for p in b["projets"]]}
                          if b["id"] == "villa" else b for b in d["parametres"]["biens"]]
        rapports = [
            {"date": "2026-12-24", "surface": 16, "note": "  chambre   finie ", "restes": [{"materiau": "brique", "unite": "u", "quantite": 120},
                                                                                          {"materiau": "ciment", "quantite": "2"}, {"materiau": "sable", "unite": "zz", "quantite": 0.5}]},
            {}, "", None, {"restes": []}, {"restes": [{"materiau": "ciment"}]}, {"surface": 0},
            "x", [], {"date": "24/12/2026"}, {"surface": -3}, {"restes": "ciment"}, {"restes": [{"materiau": "beton", "quantite": 1}]},
            {"restes": [{"materiau": "ciment", "quantite": -1}]}, {"restes": [{"materiau": "ciment", "quantite": 1}, {"materiau": "ciment", "unite": "sac", "quantite": 2}]},
            {"restes": [{"materiau": "ciment", "quantite": 1}, {"materiau": "ciment", "unite": "kg", "quantite": 2}]}, {"restes": [5]},
        ]
        corps = [{"biens": avec(r)} for r in rapports]
        appels = [{"fn": "regler", "args": [d, c]} for c in corps]
        attendu = [py(serveur.regler, copy.deepcopy(d), copy.deepcopy(c)) for c in corps]
        self.assertNotIn("erreur", attendu[0])
        self.assertIn("erreur", attendu[7])
        self.comparer(appels, attendu, "rapport")

    def test_investissement_d_un_projet_sans_bien(self):
        # 28/12 : un investissement peut viser un projet sans bien (événement) au lieu d'un bien ; sans l'un ni l'autre, refusé ;
        # projet inconnu refusé ; avec un bien, le projet sans bien est gardé en plus ; mêmes résultats et messages
        base = {"date": "2026-11-20", "montant": 50000, "libelle": "inscription colloque", "nature": "investissement", "compte": "banque", "cree": "2026-11-20T08:00:00Z"}
        docs = [{**base, "evenement": "mission-dakar"}, {**base}, {**base, "evenement": "inconnu"}, {**base, "bien": "villa", "evenement": "mission-dakar"},
                {**base, "bien": "", "evenement": "mission-dakar"}, {**base, "nature": "cession", "evenement": "mission-dakar"}]
        js = node([{"fn": "nettoyer", "args": [x, PARTAGE]} for x in docs])["res"]
        res = []
        for i, x in enumerate(docs):
            p = py(serveur.nettoyer, x, self.demo)
            self.assertEqual("erreur" in js[i], "erreur" in p, x)
            self.assertEqual(js[i].get("erreur", js[i].get("ok")), p.get("erreur", json.loads(json.dumps(p.get("ok")))))
            res.append(p)
        self.assertEqual(res[0]["ok"]["evenement"], "mission-dakar")
        self.assertNotIn("bien", res[0]["ok"])
        self.assertIn("erreur", res[1])
        self.assertIn("erreur", res[2])
        self.assertEqual((res[3]["ok"]["bien"], res[3]["ok"]["evenement"]), ("villa", "mission-dakar"))
        self.assertNotIn("erreur", res[4])
        self.assertIn("erreur", res[5])

    def test_devis_d_un_projet(self):
        # devis d'un projet (24/12) : mêmes résultats et messages ; un devis dont des achats sont notés ne se retire pas
        d = copy.deepcopy(self.demo)
        avec = lambda v: [{**b, "projets": [{**p, "devis": v} if p["id"] == "chambre" else p for p in b["projets"]]}
                          if b["id"] == "villa" else b for b in d["parametres"]["biens"]]
        L = {"libelle": " tôles ", "materiau": "tole", "quantite": 2, "unite": "u", "pu": 13500}
        variantes = [[{"id": "toiture", "nom": "Toiture", "fournisseur": "Ali", "date": "2026-12-01", "regle": "2026-12-02", "lignes": [L, {**L, "materiau": "", "unite": "zz"}]}],
                     [], None, "x", [{"id": "a b", "nom": "x"}], [{"id": "t", "nom": ""}], [{"id": "t", "nom": "T", "lignes": [{**L, "libelle": ""}]}],
                     [{"id": "t", "nom": "T", "lignes": [{**L, "quantite": 0}]}], [{"id": "t", "nom": "T", "lignes": [{**L, "pu": -1}]}],
                     [{"id": "t", "nom": "T", "lignes": [{**L, "materiau": "beton"}]}], [{"id": "t", "nom": "T", "date": "1/2/2026"}],
                     [{"id": "t", "nom": "T"}, {"id": "t", "nom": "U"}], [{"id": "t", "nom": "T", "lignes": "x"}]]
        corps = [{"biens": avec(v)} for v in variantes]
        appels = [{"fn": "regler", "args": [d, c]} for c in corps]
        attendu = [py(serveur.regler, copy.deepcopy(d), copy.deepcopy(c)) for c in corps]
        self.assertNotIn("erreur", attendu[0])
        self.comparer(appels, attendu, "devis")
        # opération rattachée au devis : devis du projet seulement ; puis le devis ne se retire plus
        base = {"date": "2026-11-20", "montant": 27000, "libelle": "tôles", "nature": "investissement", "compte": "banque", "bien": "villa",
                "projet": "chambre", "cree": "2026-11-20T08:00:00Z"}
        docs = [{**base, "devis": "toiture"}, {**base, "devis": "inconnu"}, {**base, "projet": "construction", "devis": "toiture"}, {**base, "devis": ""}]
        js = node([{"fn": "nettoyer", "args": [x, PARTAGE]} for x in docs])["res"]
        for i, x in enumerate(docs):
            p = py(serveur.nettoyer, x, self.demo)
            self.assertEqual("erreur" in js[i], "erreur" in p, x)
            self.assertEqual(js[i].get("erreur", js[i].get("ok")), p.get("erreur", json.loads(json.dumps(p.get("ok")))))
        d2 = copy.deepcopy(self.demo)
        d2["operations"].append({**base, "id": "x1", "devis": "toiture"})
        c = {"biens": [{**b, "projets": [{**p, "devis": []} if p["id"] == "chambre" else p for p in b["projets"]]} if b["id"] == "villa" else b for b in d2["parametres"]["biens"]]}
        self.assertIn("erreur", py(serveur.regler, copy.deepcopy(d2), copy.deepcopy(c)))
        self.comparer([{"fn": "regler", "args": [d2, c]}], [py(serveur.regler, copy.deepcopy(d2), copy.deepcopy(c))], "devis retiré")

    def test_aucun_nom_defini_deux_fois_dans_le_serveur(self):
        # 24/12 : RE_HEURE (heure d'un relevé) avait été redéfini plus bas pour l'heure des sauvegardes : Python garde la
        # seconde définition sans rien dire. Tout nom de premier niveau (fonction, classe, constante, méthode) est unique.
        import ast, collections
        with open(os.path.join(RACINE, "serveur.py"), encoding="utf-8") as f:
            arbre = ast.parse(f.read())
        vus = collections.defaultdict(list)
        def parcourir(corps, pref):
            for n in corps:
                if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
                    vus[pref + n.name].append(n.lineno)
                    if isinstance(n, ast.ClassDef):
                        parcourir(n.body, pref + n.name + ".")
                elif isinstance(n, ast.Assign):
                    for c in n.targets:
                        for x in ast.walk(c):
                            if isinstance(x, ast.Name):
                                vus[pref + x.id].append(n.lineno)
        parcourir(arbre.body, "")
        self.assertEqual({k: v for k, v in vus.items() if len(v) > 1}, {})

    def test_heure_d_un_releve_gardee(self):
        # 24/12 : l'heure où un solde est noté (soldes du jour : les opérations saisies ensuite comptent après lui) était
        # perdue par l'ordinateur du 30/11 au 24/12 (RE_HEURE redéfini pour les sauvegardes automatiques)
        d = copy.deepcopy(self.demo)
        h = "2026-12-24T14:09:00Z"
        comptes = [{**c, "releves": (c.get("releves") or []) + [{"date": "2026-12-24", "solde": 69350, "heure": h}]} if c["id"] == "especes" else c
                   for c in d["parametres"]["comptes"]]
        corps = [{"comptes": comptes}, {"comptes": [{**c, "releves": [{"date": "2026-12-24", "solde": 1, "heure": "14:09"}]} if c["id"] == "especes" else c for c in comptes]}]
        attendu = [py(serveur.regler, copy.deepcopy(d), copy.deepcopy(c)) for c in corps]
        rel = next(c for c in attendu[0]["ok"]["parametres"]["comptes"] if c["id"] == "especes")["releves"][-1] if "ok" in attendu[0] and "parametres" in attendu[0]["ok"] else None
        self.comparer([{"fn": "regler", "args": [d, c]} for c in corps], attendu, "heure d'un relevé")
        d2 = copy.deepcopy(self.demo)
        serveur.appliquer_releve(d2, {"compte": "especes", "date": "2026-12-24", "solde": 69350, "heure": h})
        self.assertEqual(next(c for c in d2["parametres"]["comptes"] if c["id"] == "especes")["releves"][-1].get("heure"), h)
        d3 = copy.deepcopy(self.demo)
        serveur.regler(d3, corps[0])
        self.assertEqual(next(c for c in d3["parametres"]["comptes"] if c["id"] == "especes")["releves"][-1].get("heure"), h)
        self.assertTrue(rel is None or rel.get("heure") == h)

    def test_retablir_par_type(self):
        # retour en arrière par type de réglage (2026-12-01) : historique construit par serveur.py, puis mêmes retours des deux côtés
        d = copy.deepcopy(self.demo)
        prm = d["parametres"]
        serveur.regler(d, {"postes": [p for p in prm["postes"] if p["id"] != "repas"], "deplacer": {"repas": "alimentation"}})
        serveur.regler(d, {"foyers": [{**prm["foyers"][0], "nom": "Maison A"}]})
        serveur.regler(d, {"budgets": {"alimentation": 50000}})
        n = len(d["historique"])
        corps = [{"retablir_sections": {"postes": n - 3}}, {"retablir_sections": {"foyers": n - 2, "budgets": n - 1}},
                 {"retablir_sections": {}}, {"retablir_sections": {"postes": n}}, {"retablir_sections": {"postes": -1}},
                 {"retablir_sections": {"inconnu": 0}}, {"retablir_sections": {"postes": True}}, {"retablir_sections": []}]
        appels = [{"fn": "regler", "args": [d, c]} for c in corps]
        attendu = [py(serveur.regler, copy.deepcopy(d), copy.deepcopy(c)) for c in corps]
        self.comparer(appels, attendu, "retablir_sections")
        apres = attendu[0]["apres"]
        self.assertIn("repas", [p["id"] for p in apres["parametres"]["postes"]])
        self.assertEqual(apres["parametres"]["foyers"][0]["nom"], "Maison A")            # les autres types ne bougent pas
        self.assertTrue(any(o.get("categorie") == "repas" for o in apres["operations"]))   # lignes déplacées revenues
        res = serveur.resume_historique(d)
        self.assertEqual(res[-2]["sections"], ["foyers"])
        self.assertEqual(res[-1]["sections"], ["budgets"])
        self.assertIn("postes", res[-3]["sections"])
        self.assertEqual(node([{"fn": "resumeHistorique", "args": [d]}])["res"][0]["ok"], json.loads(json.dumps(res)))

    def test_convertir_versements_tiers(self):
        # « Versé au compte de » retiré (2026-12-01) : même conversion des deux côtés (identifiants des revenus créés mis à part)
        d = copy.deepcopy(self.demo)
        d["parametres"]["comptes"].append({"id": "caisse", "nom": "Caisse", "type": "tiers", "mots": [], "releves": []})
        d["operations"][0].update({"nature": "depense", "tiers": "caisse", "compte": "especes"})
        d["operations"][1]["tiers"] = "inconnu"
        js = node([{"fn": "convertirVersementsTiers", "args": [d]}])["res"][0]
        p = py(serveur.convertir_versements_tiers, copy.deepcopy(d))
        sans_id = lambda x: [{k: v for k, v in o.items() if k != "id"} for o in x["apres"]["operations"]]
        self.assertEqual(js["ok"], p["ok"])
        self.assertEqual(sans_volatil(sans_id(js)), sans_volatil(json.loads(json.dumps(sans_id(p)))))

    def test_reclasser(self):
        ops = self.demo["operations"]
        dep = [o["id"] for o in ops if o["nature"] == "depense"][:5]
        rev = [o["id"] for o in ops if o["nature"] == "revenu"][:1]
        corps = [{"changements": [{"id": i, "categorie": "aides"} for i in dep + rev]},
                 {"changements": [{"id": dep[0], "categorie": "inconnu"}]},
                 {"changements": []}]
        appels = [{"fn": "reclasser", "args": [CARNET, c]} for c in corps]

        def reclasser_py(d, corps):
            # même corps que la route POST /api/reclasser de serveur.py (fonction locale au gestionnaire)
            ids = serveur.ids_postes(d)
            voulu = {}
            for c in (corps.get("changements") or []):
                if c.get("categorie") not in ids:
                    raise ValueError("Poste inconnu : %s" % c.get("categorie"))
                voulu[str(c.get("id"))] = c["categorie"]
            n = 0
            for x in d["operations"]:
                if x.get("id") in voulu and x.get("nature") == "depense" and x.get("categorie") != voulu[x["id"]]:
                    x["categorie"] = voulu[x["id"]]
                    serveur.marquer(d, x)
                    n += 1
            return {"modifiees": n}
        self.comparer(appels, [py(reclasser_py, copy.deepcopy(self.demo), c) for c in corps], "reclasser")

    def test_purger_corbeille(self):
        d = copy.deepcopy(self.demo)
        for c in d["parametres"]["comptes"]:
            if c["id"] == "mobile":
                c["supprime"] = "2026-10-01"      # plus de 30 jours avant JOUR : effacé
            if c["id"] == "epargne":
                c["supprime"] = "2026-11-10"      # moins de 30 jours : gardé
        js = node([{"fn": "purgerCorbeille", "args": [d, JOUR]}])["res"][0]
        p = py(serveur.purger_corbeille, copy.deepcopy(d), dt.date.fromisoformat(JOUR))
        self.assertTrue(p["ok"])
        self.assertEqual(js["ok"], p["ok"])
        self.assertEqual(sans_volatil(js["apres"]), sans_volatil(json.loads(json.dumps(p["apres"]))))
        self.assertNotIn("mobile", [c["id"] for c in p["apres"]["parametres"]["comptes"]])
        self.assertIn("epargne", [c["id"] for c in p["apres"]["parametres"]["comptes"]])


    def test_corbeille(self):
        # corbeille des opérations : purge au délai (réglable), retablir / effacer / vider / délai, refus identiques
        d = copy.deepcopy(self.demo)
        ops = d["operations"]
        d["corbeille"] = [dict(ops[0], supprimee="2026-10-01T08:00:00.000Z"), dict(ops[1], supprimee="2026-11-20T08:00:00.000Z"),
                          dict(ops[2], supprimee="2026-11-24T08:00:00.000Z")]
        d["operations"] = ops[3:]
        for c in d["parametres"]["comptes"]:
            if c["id"] == "mobile":
                c["supprime"] = "2026-11-12"
        corps = [{"action": "retablir", "ids": [ops[1]["id"]]}, {"action": "effacer", "ids": [ops[2]["id"]]}, {"action": "vider"},
                 {"action": "delai", "jours": 10}, {"action": "delai", "jours": 400}, {"action": "delai", "jours": 2.5},
                 {"action": "retablir", "ids": []}, {"action": "retablir", "ids": ["inconnu"]}, {"action": "x"}, []]
        appels = [{"fn": "purgerCorbeille", "args": [d, JOUR]}] + [{"fn": "corbeille", "args": [d, c, JOUR]} for c in corps]
        jour = dt.date.fromisoformat(JOUR)
        attendus = [py(serveur.purger_corbeille, copy.deepcopy(d), jour)] + [py(serveur.corbeille, copy.deepcopy(d), c, jour) for c in corps]
        self.comparer(appels, attendus, "corbeille")
        self.assertEqual([x["id"] for x in attendus[0]["apres"]["corbeille"]], [ops[1]["id"], ops[2]["id"]])   # plus de 30 jours : effacée
        self.assertIn(ops[1]["id"], [o["id"] for o in attendus[1]["apres"]["operations"]])
        self.assertNotIn("mobile", [c["id"] for c in attendus[4]["apres"]["parametres"]["comptes"]])            # délai 10 j : compte effacé
        e = copy.deepcopy(d)
        jsr = node([{"fn": "etatCorbeille", "args": [e]}, {"fn": "resumeHistorique", "args": [e]}])["res"]
        self.assertEqual(jsr[0]["ok"], json.loads(json.dumps(serveur.etat_corbeille(e))))
        self.assertEqual(jsr[1]["ok"], serveur.resume_historique(e))


if __name__ == "__main__":
    unittest.main()
