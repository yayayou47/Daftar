"""Fonctions de calcul de la page (app/index.html), chargée sous Node par tests/page.js avec les données de démo
(app/demo.js, graine fixe). Deux sortes de contrôles :
  - cas écrits à la main (saisie des montants, abréviations, reconnaissance des notes, collage d'une liste) ;
  - grandeurs RECALCULÉES ici en Python à partir des mêmes données (soldes, flux, médiane, patrimoine), sans passer
    par le code de la page.
Demande Node ; sauté s'il est absent."""
import json
import os
import shutil
import statistics
import subprocess
import unittest

RACINE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
JOUR = "2026-11-25"
_cache = {}


def _processus():
    """Un seul Node pour tous les tests (31/12) : il ouvre une page NEUVE à chaque appel de page(), rien ne passe d'un test
    à l'autre ; lancer Node et relire les scripts à chaque appel prenait l'essentiel des 60 à 100 s de ce fichier."""
    p = _cache.get("node")
    if not p:
        p = _cache["node"] = subprocess.Popen(["node", os.path.join(RACINE, "tests", "page.js"), "serveur"], stdin=subprocess.PIPE,
                                              stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True, encoding="utf-8")
    return p


def tearDownModule():
    p = _cache.pop("node", None)
    if p:
        p.stdin.close()
        p.wait(10)
        p.stdout.close()


def page(*expressions, autonome=False, sync=False):
    """Évalue des expressions JS dans la page chargée avec la démo ; rend leurs valeurs (NaN → "NaN").
    autonome : version téléphone / lien web (données dans l'appareil) ; sync : téléphone relié (ordinateur simulé,
    joignable à la 1re synchronisation seulement)."""
    p = _processus()
    p.stdin.write(json.dumps({"jour": JOUR, "mode": "autonome" if autonome else "sync" if sync else "", "cas": [{"expr": e} for e in expressions]}) + "\n")
    p.stdin.flush()
    ligne = p.stdout.readline()
    if not ligne:
        _cache.pop("node", None)
        raise AssertionError("tests/page.js s'est arrêté (code %s ; relancer « node tests/page.js demo %s » pour voir l'erreur)" % (p.wait(), JOUR))
    rep = json.loads(ligne)
    if "echec" in rep:
        raise AssertionError("tests/page.js a échoué :\n" + rep["echec"][-3000:])
    res = rep["res"]
    for e, r in zip(expressions, res):
        if "erreur" in r:
            raise AssertionError("%s → erreur JS : %s" % (e, r["erreur"]))
    return [r["ok"] for r in res]


def lire_app(nom):
    with open(os.path.join(RACINE, "app", nom), encoding="utf-8") as f:
        return f.read()


def demo():
    if "d" not in _cache:
        _cache["d"] = page("__D__")[0]
    return _cache["d"]


@unittest.skipUnless(shutil.which("node"), "Node absent")
class Saisie(unittest.TestCase):
    def test_montants_en_fcfa(self):
        self.assertEqual(page("[cfa('10'),cfa('2,5'),cfa('1 750'),cfa('0'),cfa('-5'),cfa('abc')]")[0],
                         [10, 3, 1750, "NaN", "NaN", "NaN"])

    def test_montants_en_milliers(self):
        r = page("SAISIE_K=true;[cfa('10'),cfa('2,5'),cfa('1750'),cfa('25000'),cfa('5 000'),cfa('1 937')]")[0]
        # 10 → 10 000 ; 2,5 → 2 500 ; 1750 → 1 750 000 ; ≥ 10 000 tel quel ; milliers séparés = montant complet
        self.assertEqual(r, [10000, 2500, 1750000, 25000, 5000, 1937])

    def test_soldes_signes(self):
        self.assertEqual(page("[montantSaisi('−244 000',true),montantSaisi('-5'),montantSaisi('12 500'),montantSaisi('0')]")[0],
                         [-244000, "NaN", 12500, 0])
        self.assertEqual(page("SAISIE_K=true;[montantSaisi('−244',true),montantSaisi('−244 000',true)]")[0], [-244000, -244000])

    def test_abreviations(self):
        self.assertEqual(page("[1234,-2500000,1500000000,12345,123456,1000].map(abr)")[0],
                         ["1,23 K", "−2,5 M", "1,5 Md", "12,3 K", "123 K", "1 K"])


@unittest.skipUnless(shutil.which("node"), "Node absent")
class Reconnaissance(unittest.TestCase):
    def op(self, libelle):
        return page("guessOp(%s)" % json.dumps(libelle))[0]

    def test_retrait_et_virements(self):
        self.assertEqual({k: self.op("retrait 50000 banque")[k] for k in ("nature", "compte", "vers")},
                         {"nature": "virement", "compte": "banque", "vers": "especes"})
        self.assertEqual({k: self.op("épargne")[k] for k in ("nature", "compte", "vers")},
                         {"nature": "virement", "compte": "banque", "vers": "epargne"})
        self.assertEqual({k: self.op("banque > mobile")[k] for k in ("nature", "compte", "vers")},
                         {"nature": "virement", "compte": "banque", "vers": "mobile"})

    def test_prets_revenus_biens_evenements(self):
        self.assertEqual((self.op("remb Ali")["nature"], self.op("remb Ali")["personne"]), ("remboursement", "Ali"))
        self.assertEqual((self.op("prêt à Ali")["nature"], self.op("prêt à Ali")["personne"]), ("pret", "Ali"))
        s = self.op("salaire")
        self.assertEqual((s["nature"], s["cat_revenu"]), ("revenu", "salaire"))
        c = self.op("ciment villa")
        self.assertEqual((c["nature"], c["bien"], c["cat_maison"]), ("investissement", "villa", "materiaux"))
        self.assertEqual(self.op("mariage dot")["evenement"], "mariage-awa")

    def test_vehicule(self):
        v = self.op("vidange huile corolla")
        self.assertEqual((v["categorie"], v["vehicule"], v["cat_vehicule"]), ("voiture", "corolla", "entretien"))

    def test_engins_toujours_reconnus(self):
        """Le correctif des postes partagés ne doit rien retirer : engin cité, mot fort, poste dédié (Voiture)."""
        attendu = {"gasoil groupe": ("loyer", "groupe", "carburant"), "vidange huile moto": ("transport", "yamaha", "entretien"),
                   "assurance corolla": ("voiture", "corolla", "service"), "lavage": ("voiture", "corolla", None),
                   "carburant": ("voiture", "corolla", "carburant")}
        for lib, (cat, veh, catv) in attendu.items():
            with self.subTest(libelle=lib):
                o = self.op(lib)
                self.assertEqual((o["categorie"], o.get("vehicule")), (cat, veh))
                if catv:
                    self.assertEqual(o["cat_vehicule"], catv)

    def test_pieces_et_nom_de_l_engin(self):
        """Pièces d'un engin et nom propre de l'engin : la note va à l'engin, avant l'ordre des postes (2026-11-25)."""
        attendu = {"Nettoyage filtre huile boîte": ("voiture", "corolla"),   # « huile » du Foyer ne l'emporte pas
                   "vidange huile": ("voiture", "corolla"),                  # poste dédié, pas le groupe du Foyer
                   "Réparation Corolla": ("voiture", "corolla"),             # cité par son nom, même sans mot fort
                   "Dépannage démarreur": ("voiture", "corolla")}
        for lib, (cat, veh) in attendu.items():
            with self.subTest(libelle=lib):
                o = self.op(lib)
                self.assertEqual((o["categorie"], o.get("vehicule")), (cat, veh))
        # mot-clé d'un bien qui n'est pas un engin : la pièce d'engin l'emporte, pas sans elle
        r = page("BIEN.villa.mots.push('pompe');[guessOp('Réparation pompe boîte'),guessOp('pompe villa')].map(g=>[g.nature,g.vehicule||g.bien])")[0]
        self.assertEqual(r, [["depense", "corolla"], ["investissement", "villa"]])

    def test_type_seul_ne_fait_pas_une_depense_d_engin(self):
        """« taxi moto » est un transport payé, pas une dépense de la moto ; « bougies » d'éclairage restent hors engin."""
        for lib in ("taxi moto", "moto taxi", "achat bougies"):
            with self.subTest(libelle=lib):
                self.assertEqual(self.op(lib).get("vehicule", ""), "")

    def test_depense_courante_sans_engin(self):
        """Engin lié à un poste PARTAGÉ (groupe électrogène → Foyer, moto → Transport) : seulement s'il est cité ou qu'un
        mot fort est écrit (corrigé le 2026-11-25 : « riz » devenait une dépense du groupe, « taxi » de la moto)."""
        self.assertEqual(self.op("riz").get("vehicule", ""), "")
        self.assertEqual(self.op("taxi").get("vehicule", ""), "")

    def test_interets_d_epargne(self):
        """« intérêts épargne » : un revenu sur le compte épargne, pas un virement vers l'épargne (corrigé le 2026-11-25)."""
        o = self.op("intérêts épargne")
        self.assertEqual((o["nature"], o["compte"]), ("revenu", "epargne"))
        o = self.op("intérêts banque")
        self.assertEqual((o["nature"], o["compte"]), ("revenu", "banque"))
        self.assertEqual(self.op("intérêts")["compte"], "epargne")      # sans compte cité : le compte épargne à taux
        # deux comptes épargne à taux : celui dont le solde est le plus élevé
        r = page("setComptes(TOUS.concat([{id:'livret2',nom:'Livret 2',type:'epargne',mots:[],taux:2,periode:12,"
                 "releves:[{date:'2026-11-01',solde:99000000}]}]));guessOp('intérêts').compte")[0]
        self.assertEqual(r, "livret2")

    def test_type_d_engin_cite(self):
        """Engin cité par son type quand il est le seul de ce type (corrigé le 2026-11-25 : « essence moto » allait à la voiture)."""
        self.assertEqual(self.op("essence moto")["vehicule"], "yamaha")


@unittest.skipUnless(shutil.which("node"), "Node absent")
class Collage(unittest.TestCase):
    def test_liste(self):
        lignes = page("parseList(%s,'especes').map(o=>[o.date,o.montant,o.libelle,o.nature,o.categorie||'',o.km||0,o.quantite||0])" % json.dumps(
            "10000 riz le 02/11/26\n5000 pain\nretrait 50000 banque\n35,7L 25000 essence corolla 110882km\n3000 savon novembre"))[0]
        self.assertEqual(lignes, [
            ["2026-11-02", 10000, "riz", "depense", "alimentation", 0, 0],
            ["2026-11-02", 5000, "pain", "depense", "alimentation", 0, 0],            # la date vaut pour les lignes suivantes
            ["2026-11-02", 50000, "retrait banque", "virement", "", 0, 0],
            ["2026-11-02", 25000, "essence corolla", "depense", "voiture", 110882, 35.7],
            ["2026-11-02", 3000, "savon", "depense", "hygiene", 0, 0],           # nom de mois final ignoré
        ])

    def test_compteur_entre_parentheses_d_un_engin(self):
        """Ancienne forme du carnet : « (110882) » reste un kilométrage quand la ligne concerne un engin."""
        self.assertEqual(page("parseList('25000 essence corolla (110882)','especes')[0].km")[0], 110882)
        self.assertEqual(page("parseList('2000 taxi 12000km','especes')[0].km")[0], 12000)   # « km » écrit : compteur

    def test_cumul_entre_parentheses_hors_vehicule(self):
        """« (12000) » sur une ligne sans engin est un cumul à ignorer, pas un kilométrage (corrigé le 2026-11-25)."""
        self.assertEqual(page("parseList('2000 taxi (12000)','especes')[0].km||0")[0], 0)


@unittest.skipUnless(shutil.which("node"), "Node absent")
class Formulaire(unittest.TestCase):
    """Champs du véhicule dans « Une opération » (majChamps), selon le poste et le libellé."""

    def champs(self, libelle, poste):
        return page("touched={};$('fNat').value='depense';$('fCat').value=%s;$('fLib').value=%s;majChamps();"
                    "[$('wVeh').hidden,$('wVehSel').hidden,$('fVeh').value]" % (json.dumps(poste), json.dumps(libelle)))[0]

    def test_poste_partage_sans_engin_par_defaut(self):
        # Loyer, logement est partagé avec le groupe électrogène (démo) : liste visible, « aucun engin » choisi
        self.assertEqual(self.champs("contribution", "loyer"), [False, False, ""])

    def test_poste_partage_engin_cite(self):
        self.assertEqual(self.champs("gasoil groupe", "loyer"), [False, False, "groupe"])

    def test_poste_dedie(self):
        hidden, sel_cachee, veh = self.champs("lavage", "voiture")
        self.assertFalse(hidden)
        self.assertEqual(veh, "corolla")

    def test_poste_sans_engin(self):
        self.assertTrue(self.champs("médicaments", "sante")[0])


@unittest.skipUnless(shutil.which("node"), "Node absent")
class AlerteEcarts(unittest.TestCase):
    """Alerte « Écarts de relevés » des Statistiques : sorties et entrées non notées séparées, période analysée seulement."""
    TEXTE = "render();$('statsAlertes').innerHTML.replace(/<[^>]+>/g,'\\n').split('\\n').filter(x=>/^ — Épargne :/.test(x)).join('')"

    def test_tout_l_historique(self):
        # la démo a deux écarts d'arrondi sur l'épargne (+1 et −1) : ils ne s'annulent plus en « 0 FCFA »
        t = page("statsMode='tout';view='stats';" + self.TEXTE)[0]
        self.assertIn("sorties non notées −1 FCFA", t)
        self.assertIn("entrées non notées +1 FCFA", t)
        self.assertIn("2 écarts", t)

    def test_periode_sans_ecart(self):
        self.assertEqual(page("statsMode='mois';view='stats';" + self.TEXTE)[0], "")


@unittest.skipUnless(shutil.which("node"), "Node absent")
class RappelSauvegarde(unittest.TestCase):
    """Bandeau « Pensez à sauvegarder » (version autonome seulement)."""
    ETAT = "(()=>{majRappelSauvegarde();return $('savBandeau').hidden})()"

    def test_jamais_sauvegarde(self):
        self.assertEqual(page(self.ETAT, autonome=True), [False])

    def test_sauvegarde_recente(self):
        self.assertEqual(page("lsSet('daftar-sauvegarde-faite',new Date().toISOString());" + self.ETAT, autonome=True), [True])

    def test_sauvegarde_ancienne_avec_saisies_depuis(self):
        vieux = "lsSet('daftar-sauvegarde-faite',new Date(Date.now()-10*864e5).toISOString());all[0].maj=new Date().toISOString();"
        self.assertEqual(page(vieux + self.ETAT, autonome=True), [False])
        # « Dans 3 jours » : silence
        self.assertEqual(page(vieux + "lsSet('daftar-sauvegarde-plus-tard',new Date(Date.now()+3*864e5).toISOString());" + self.ETAT,
                              autonome=True), [True])

    def test_sauvegarde_ancienne_sans_saisie_depuis(self):
        # rien de nouveau depuis le dernier export (2026-11-25 > toutes les saisies de la démo) : pas de rappel
        self.assertEqual(page("lsSet('daftar-sauvegarde-faite','2026-11-26T00:00:00Z');" + self.ETAT, autonome=True), [True])

    def test_ordinateur(self):
        self.assertEqual(page(self.ETAT), [True])


@unittest.skipUnless(shutil.which("node"), "Node absent")
class Calculs(unittest.TestCase):
    """Grandeurs de la page recalculées en Python sur les mêmes données."""

    SENS = {"perte": -1, "suspens": -1, "depense": -1, "revenu": 1, "pret": -1, "remboursement": 1, "investissement": -1}

    def effet(self, o, cid):
        if o["nature"] == "virement":
            return (o["montant"] if o.get("vers") == cid else 0) - (o["montant"] if o["compte"] == cid else 0)
        return self.SENS[o["nature"]] * o["montant"] if o["compte"] == cid else 0

    def test_soldes_des_comptes(self):
        d = demo()
        calc = {}
        for c in d["parametres"]["comptes"]:
            rel = sorted(c.get("releves") or [], key=lambda r: r["date"])
            last = rel[-1] if rel else None
            s = last["solde"] if last else 0
            s += sum(self.effet(o, c["id"]) for o in d["operations"] if not last or o["date"] > last["date"])
            calc[c["id"]] = s
        js = page("Object.fromEntries(COMPTES.map(c=>[c.id,etatCompte(c).solde]))")[0]
        self.assertEqual(js, calc)
        self.assertTrue(all(v >= 0 for v in calc.values()), "la démo promet des soldes positifs : %r" % calc)

    def test_flux_et_mediane_d_un_mois(self):
        d = demo()
        ops = [o for o in d["operations"] if o["date"].startswith("2026-09")]
        courantes = [o for o in ops if o["nature"] == "depense" and not o.get("evenement")]
        jours = [0] * 30
        for o in courantes:
            jours[int(o["date"][8:10]) - 1] += o["montant"]
        js_med, js_flux = page("medianeJours(monthItems(2026,8),30)", "flux(monthItems(2026,8))")
        self.assertEqual(js_med, statistics.median(jours))
        self.assertEqual(js_flux["dep"], sum(o["montant"] for o in courantes))
        self.assertEqual(js_flux["exc"], sum(o["montant"] for o in ops if o["nature"] == "depense" and o.get("evenement")))
        self.assertEqual(js_flux["inv"], sum(o["montant"] for o in ops if o["nature"] == "investissement"))
        self.assertEqual(js_flux["pre"], sum(o["montant"] for o in ops if o["nature"] == "pret"))
        self.assertEqual(js_flux["ent"] + js_flux["entX"],
                         sum(o["montant"] for o in ops if o["nature"] in ("revenu", "remboursement")))
        self.assertEqual(js_flux["net"], js_flux["ent"] + js_flux["entX"] - js_flux["dep"] - js_flux["exc"] - js_flux["inv"] - js_flux["pre"])
        self.assertEqual(js_flux["cour"], js_flux["ent"] + js_flux["entX"] - js_flux["dep"] - js_flux["exc"])

    def test_part_ponctuelle_d_un_revenu(self):
        # « dont ponctuel » : le premier salaire de septembre 2026 reçoit une part ponctuelle (rappel) de 100 000
        sal = "all.find(e=>e.nature==='revenu'&&catRev(e)==='salaire'&&e.date.startsWith('2026-09'))"
        avant, tag0 = page("flux(monthItems(2026,8))", "opTag(%s)" % sal)
        mod = "(()=>{const e=%s;e.ponctuel=100000;e.cat_ponctuel='mission';return 1})()" % sal
        _, apres, ep, filtres, tag, cour = page(mod, "flux(monthItems(2026,8))", "epargneMois(2026,8,monthItems(2026,8),0,false).rev",
                                                "[filtreOk(%s,'x:'),filtreOk(%s,'r:mission'),filtreOk(%s,'r:salaire')]" % (sal, sal, sal),
                                                "opTag(%s)" % sal, "revCourMois(2026,8).salaire")
        self.assertEqual(apres["ent"], avant["ent"] - 100000)
        self.assertEqual(apres["entX"], avant["entX"] + 100000)
        self.assertEqual(apres["net"], avant["net"])   # le solde compte le virement entier
        self.assertEqual(ep, apres["ent"] + apres["entX"])   # taux d'épargne : entrées courantes + exceptionnelles (01/12)
        self.assertEqual(apres["cour"], apres["ent"] + apres["entX"] - apres["dep"] - apres["exc"])   # solde du mois : sans investi ni prêté
        self.assertEqual(filtres, [True, True, True])
        self.assertNotIn("dont", tag0)
        self.assertIn("dont 100 000", tag.replace("\u202f", " ").replace("\xa0", " "))
        self.assertGreater(cour, 0)
        # sans effet sur un revenu déjà exceptionnel (rattaché à un événement)
        exc = page(mod, "(()=>{const e=%s;e.evenement='x';return [partPonct(e),revExc(e)===e.montant]})()" % sal)[1]
        self.assertEqual(exc, [0, True])

    def test_revenu_du_mois_de(self):
        # prime d'octobre versée le 5 novembre, rattachée à octobre : comptée dans les entrées d'octobre et pas de novembre ;
        # le journal de novembre la garde (date), celui d'octobre non
        r = page("(()=>{const av=[flux(monthItemsC(2025,9)).ent,flux(monthItemsC(2025,10)).ent,flux(yearItemsC(2025)).ent];"
                 "all.push(norm({id:'t-mois',date:'2025-11-05',montant:100000,libelle:'prime octobre',nature:'revenu',compte:'especes',cat_revenu:'prime',mois:'2025-10'}));"
                 "return [flux(monthItemsC(2025,9)).ent-av[0],flux(monthItemsC(2025,10)).ent-av[1],flux(yearItemsC(2025)).ent-av[2],"
                 "monthItems(2025,10).some(e=>e.id==='t-mois'),monthItems(2025,9).some(e=>e.id==='t-mois'),"
                 "revCourMois(2025,9).prime>=100000]})()")[0]
        self.assertEqual(r, [100000, 0, 100000, True, False, True])
        # prime de décembre versée en janvier : change d'année pour les indicateurs
        r = page("(()=>{const a=flux(yearItemsC(2025)).ent,b=flux(yearItemsC(2026)).ent;"
                 "all.push(norm({id:'t-an',date:'2026-01-04',montant:50000,libelle:'prime',nature:'revenu',compte:'especes',cat_revenu:'prime',mois:'2025-12'}));"
                 "return [flux(yearItemsC(2025)).ent-a,flux(yearItemsC(2026)).ent-b]})()")[0]
        self.assertEqual(r, [50000, 0])
        # le champ n'est gardé que pour un revenu ; docOp ne l'envoie pas s'il vaut le mois de la date
        self.assertEqual(page("norm({nature:'depense',date:'2026-01-01',mois:'2025-12'}).mois",
                              "docOp({nature:'revenu',date:'2026-01-04',mois:'2026-01',montant:1,libelle:'x',compte:'especes'}).mois",
                              "docOp({nature:'revenu',date:'2026-01-04',mois:'2025-12',montant:1,libelle:'x',compte:'especes'}).mois"),
                         ["", None, "2025-12"])

    def test_achat_du_bien_compte_une_fois(self):
        # achat noté au journal (investissement « achat ») : coût de revient = prix d'achat + travaux, sans double compte ;
        # sans prix d'achat renseigné, l'achat noté en tient lieu ; il n'entre pas dans les travaux de la maison
        r = page("(()=>{const b=MAISON(),s0=etatBien(b),n0=maiOps().length;"
                 "all.push(norm({id:'achat-t',date:'2020-01-01',montant:b.prix_achat||1000000,libelle:'achat',nature:'investissement',bien:b.id,compte:'especes',achat:true}));"
                 "const s1=etatBien(b),n1=maiOps().length,p=b.prix_achat;b.prix_achat=0;const s2=etatBien(b);b.prix_achat=p;all.pop();"
                 "return [s1.cout===s0.cout,s1.I===s0.I,n1===n0,s1.achatNote>0,s2.cout===s0.I+s1.achatNote,docOp(norm({date:'2020-01-01',montant:5,libelle:'a',nature:'investissement',bien:b.id,achat:true})).achat]})()")[0]
        self.assertEqual(r, [True, True, True, True, True, True])

    def test_case_achat_selon_prix_de_la_fiche(self):
        # 05/12 : « Achat du bien lui-même » cochable seulement si la fiche n'a pas de prix d'achat ; « Noter l'achat au
        # journal » la garde cochée et figée
        r = page("(()=>{const b=MAISON(),p=b.prix_achat;b.prix_achat=1000000;resetForm();$('fNat').value='investissement';$('fBien').value=b.id;"
                 "$('fAchat').checked=true;majChamps();const a=[$('fAchat').disabled,$('fAchat').checked];"
                 "achatFixe=b.id;majChamps();a.push($('fAchat').disabled,$('fAchat').checked);"
                 "b.prix_achat=0;achatFixe='';majChamps();a.push($('fAchat').disabled);b.prix_achat=p;resetForm();return a})()")[0]
        self.assertEqual(r, [True, False, True, True, False])

    def test_achat_en_tranches(self):
        # 05/12 : prix d'achat fixé, premier versement noté ; le reste est une dette envers le vendeur (en moins du
        # patrimoine), payée par des investissements « achat » ; sans tranches, rien n'est dû
        r = page("(()=>{const b=MAISON(),sv={...b};Object.assign(b,{prix_achat:1000000,vendeur:'Ali'});delete b.tranches;"
                 "all=all.filter(e=>!(e.bien===b.id&&e.achat));const P0=patrimoine().det;b.tranches={echeance:'2020-01-01'};"
                 "all.push(norm({id:'ach1',date:'2019-06-01',montant:400000,libelle:'achat',nature:'investissement',bien:b.id,compte:'especes',achat:true}));"
                 "const d=dettes().find(x=>x.key==='achat:'+b.id),P1=patrimoine().det,cr=creditDe(all[all.length-1]);"
                 "resetForm();$('fNat').value='investissement';$('fBien').value=b.id;majChamps();const libre=!$('fAchat').disabled;"
                 "all.push(norm({id:'ach2',date:'2019-07-01',montant:600000,libelle:'tranche',nature:'investissement',bien:b.id,compte:'especes',achat:true}));"
                 "const d2=dettes().find(x=>x.key==='achat:'+b.id),cout=etatBien(b).cout-etatBien(b).I;majChamps();const fige=$('fAchat').disabled;"
                 "delete b.tranches;const sans=dettes().some(x=>x.achat);all=all.filter(e=>!e.id.startsWith('ach'));Object.keys(b).forEach(k=>delete b[k]);Object.assign(b,sv);resetForm();"
                 "return [d.reste,d.nom,d.retard,P1-P0,cr&&cr.k,libre,d2.reste,cout,fige,sans]})()")[0]
        self.assertEqual(r, [600000, "Ali", True, 600000, "dette", True, 0, 1000000, True, False])

    def test_plusieurs_projets_par_bien(self):
        # 06/12 : un bien a plusieurs projets nommés ; depuis le 07/12 un investissement sans projet ne compte pour aucun (« — aucun
        # projet — » par défaut) ; le champ Projet de Une opération reconnaît le nom du projet dans le libellé ; tâches et filtre du journal
        r = page("(()=>{const b=MAISON(),I=etatBien(b).I,c0=projetParCle('b:'+b.id+':construction'),k0=projetParCle('b:'+b.id+':cloture');"
                 "all.push(norm({id:'pj1',date:'2026-11-02',montant:70000,libelle:'parpaings clôture',nature:'investissement',bien:b.id,compte:'especes',projet:'cloture'}));"
                 "const c1=projetParCle('b:'+b.id+':construction'),k1=projetParCle('b:'+b.id+':cloture'),nf=all.filter(e=>filtreOk(e,'j:'+b.id+':cloture')).length;"
                 "resetForm();$('fNat').value='investissement';$('fBien').value=b.id;majChamps();const vis=!$('wProjet').hidden,v0=$('fProjet').value;"
                 "$('fLib').value='ciment pour la clôture';deviner();const v1=$('fProjet').value;"
                 "achatFixe=b.id;majChamps();const cache=$('fAchat').checked&&$('wProjet').hidden;"
                 "const d=docOp({date:'2026-11-03',montant:5,libelle:'x',nature:'investissement',compte:'especes',bien:b.id,projet:'cloture'});"
                 "all=all.filter(e=>e.id!=='pj1');resetForm();const T=etatTaches(c0.pj.taches);"
                 "const autres=['chambre'].reduce((a,p)=>a+projetParCle('b:'+b.id+':'+p).dep,0);"
                 "return [c0.dep+autres===I,k0.dep,c1.dep+autres===I,k1.dep,nf,vis,v0,v1,cache,d.projet,T.n,T.faites,tousProjets().some(P=>P.k==='b:'+b.id+':cloture'),"
                 "projetsDe({maison:true,projet:{budget:0,echeance:'',note:''}}).length,projetsDe({projet:{budget:5}})[0].id]})()")[0]
        self.assertEqual(r, [True, 0, True, 70000, 1, True, "", "cloture", True, "cloture", 5, 2, True, 0, "p1"])

    def test_contrats_payes_par_tranches(self):
        # 07/12 : le projet Chambre de la démo a deux contrats (maçon 180 000, menuisier 120 000) ; payé = paiements qui
        # désignent le contrat (les briques comptent dans le dépensé du projet, pas au maçon) ; « Payer » choisit le contrat et
        # numérote le libellé ; journal du projet avec cumul ; la carte du bien montre ses projets en cours ; un investissement
        # sans projet n'est à aucun projet
        r = page("(()=>{window.scrollTo=window.scrollTo||(()=>{});const b=MAISON(),k='b:'+b.id+':chambre',P=projetParCle(k),C=etatContrats(P);carteProjet=k;view='biens';renderCarteProjet();"
                 "const h=$('projetCorps').innerHTML;depenseProjet(b.id,'chambre','macon');const lib=$('fLib').value,pv=$('fProjet').value,cv=$('fContrat').value,ch=$('fContratHint').textContent;"
                 "const d=docOp({date:'2026-11-03',montant:5,libelle:'x',nature:'investissement',compte:'especes',bien:b.id,projet:'chambre',contrat:'menuisier'});"
                 "resetForm();$('fNat').value='investissement';$('fBien').value=b.id;touched.nat=true;touched.bien=true;$('fLib').value='menuisier chambre';deviner();majChamps();const cite=$('fContrat').value;"
                 "const pc=String(pjCartes(b,true)),seul={...b,projets:[b.projets[0]]};BIEN[b.id]=seul;resetForm();$('fNat').value='investissement';$('fBien').value=b.id;majChamps();"
                 "const vis1=!$('wProjet').hidden,v1=$('fProjet').value,cvis=$('wContrat').hidden;BIEN[b.id]=b;resetForm();carteProjet=null;"
                 "const sans=enProjet({nature:'investissement',bien:b.id},b,'construction');"
                 "return [C.map(x=>[x.c.id,x.c.montant,x.paye,x.reste]),P.dep,P.ops.length,/reste <span title=.180.000/.test(resumeProjetTxt(P)),(h.match(/data-pjc=/g)||[]).length,"
                 "(h.match(/data-pjop=/g)||[]).length,h.includes('cumul 240'),h.includes('Maçon Adam Issa'),lib,pv,cv,ch.includes('60'),d.contrat,cite,pc.includes(k),vis1,v1,cvis,sans]})()")[0]
        self.assertEqual(r[0], [["macon", 180000, 120000, 60000], ["menuisier", 120000, 0, 120000]])
        self.assertEqual(r[1:], [240000, 3, True, 2, 3, True, True, "tranche 3 Maçon Adam Issa", "chambre", "macon", True, "menuisier", "menuisier",
                                 True, True, "", True, False])

    def test_type_et_quantite_des_materiaux(self):
        # 22/12 : type de matériau et quantité lus dans le libellé d'un achat pour une maison (libellés d'un vrai chantier,
        # noms changés) ; la classe du ciment (35, 42,5), une dimension (8 cm, 0,9m×5,85m) et le numéro d'une tranche ne sont
        # pas des quantités ; enregistrés par docOp, affichés au journal et dans le tableau des matériaux
        cas = {"Ciments 35 cimaf 3 sacs": ["ciment", 3, "sac"], "1 sac ciment 35": ["ciment", 1, "sac"], "Ciment Cimaf 35 (3)": ["ciment", 3, "sac"],
               "Sac de ciment 35 (1 )": ["ciment", 1, "sac"], "Ciment 35 cimaf ( 1 avec Ali)": ["ciment", 1, "sac"],
               "Brique rouge 4 000 (8 cm)": ["brique", 4000, "u"], "Sable bene": ["sable", 1, "benne"], "Peinture 721 ( 1kg)": ["peinture", 1, "kg"],
               "6 toles nervuré ( 0,9m×5,85m)": ["tole_nervuree", 6, "u"], "6 fer de 8 mm": ["fer8", 6, "barre"], "10 briquaillons": ["briquaillon", 10, "u"],
               "2,5 m3 gravier": ["gravier", 2.5, "m3"], "Remblais": ["remblai", None, None], "tranche 2 2 fenêtres grilles": ["menuiserie", None, None],
               "Frais maçon": [None, None, None], "Seau 2": ["outillage", 2, "u"], "Transport porte": ["transport", None, None],
               "fil d'attache 2 kg": ["quincaillerie", 2, "kg"]}
        libs = list(cas)
        r = page(*["(g=>[g.materiau||null,g.quantite||null,g.unite||null])(guessMat(%s))" % json.dumps(l) for l in libs])
        for l, v in zip(libs, r):
            self.assertEqual(v, cas[l], l)
        d, op, tab, tag, form = page(
            "docOp({date:'2026-11-03',montant:27000,libelle:'ciment (3)',nature:'investissement',compte:'especes',bien:'villa',cat_maison:'materiaux',materiau:'ciment',quantite:3,unite:'sac'})",
            "guessOp('ciment cimaf 2 sacs villa')",
            "String(tableMateriaux([norm({id:'a',date:'2026-11-03',montant:27000,libelle:'c',nature:'investissement',bien:'villa',materiau:'ciment',quantite:3,unite:'sac'}),"
            "norm({id:'b',date:'2026-11-04',montant:20000,libelle:'c',nature:'investissement',bien:'villa',materiau:'ciment',quantite:2,unite:'sac'}),"
            "norm({id:'c',date:'2026-11-04',montant:9000,libelle:'c',nature:'investissement',bien:'villa',materiau:'ciment'})]))",
            "tagMat(norm({nature:'investissement',bien:'villa',materiau:'ciment',quantite:3,unite:'sac',montant:1}))",
            "(()=>{resetForm();$('fNat').value='investissement';$('fBien').value='villa';touched.nat=true;touched.bien=true;$('fLib').value='fer 12 barres';$('fAmt').value='48000';deviner();majChamps();"
            "return [$('wMai').hidden,$('fMat').value,$('fMatQ').value,$('fMatU').value,$('fMatHint').textContent]})()")
        self.assertEqual([d.get("materiau"), d.get("quantite"), d.get("unite")], ["ciment", 3, "sac"])
        self.assertEqual([op.get("materiau"), op.get("quantite"), op.get("unite")], ["ciment", 2, "sac"])
        self.assertIn("5 sacs", tab)
        self.assertIn("dont 9", tab)       # 9 000 sans quantité, hors du prix moyen
        self.assertIn("9 400 F / sac", tab.replace("\u202f", " ").replace("\xa0", " "))
        self.assertEqual(tag, "Ciment · 3 sacs")
        self.assertEqual(form[:4], [False, "fer", "12", "barre"])
        self.assertIn("4 000", form[4].replace("\u202f", " ").replace("\xa0", " "))

    def test_prix_unitaire_et_prix_total(self):
        # 24/12 : un matériau choisi montre Quantité, Prix unitaire, Prix total ; quantité × prix unitaire = total (= montant)
        # et total ÷ quantité = prix unitaire ; changer la quantité garde le prix tapé en dernier
        r = page("(()=>{resetForm();$('fNat').value='investissement';$('fBien').value='villa';touched.nat=true;touched.bien=true;$('fLib').value='tôles';deviner();majChamps();"
                 "const vu=[$('wMatQ').hidden,$('wMatPU').hidden,$('wMatPT').hidden];"
                 "$('fMatQ').value='6';touched.matq=true;syncPrix('q');$('fMatPU').value='13500';syncPrix('pu');const a=[$('fAmt').value,$('fMatPT').value,amtVal()];"
                 "$('fMatQ').value='5';syncPrix('q');const b=[$('fAmt').value,$('fMatPU').value];"
                 "$('fMatPT').value='70000';syncPrix('pt');const c=[$('fAmt').value,$('fMatPU').value];"
                 "$('fMatQ').value='4';syncPrix('q');const e=[$('fAmt').value,$('fMatPU').value];"
                 "$('fAmt').value='36000';syncPrix('amt');const g=[$('fMatPT').value,$('fMatPU').value];"
                 "$('fMat').value='';touched.mat=true;majChamps();const cache=$('wMatQ').hidden&&$('wMatPU').hidden;resetForm();return [vu,a,b,c,e,g,cache]})()")[0]
        self.assertEqual(r[0], [False, False, False])
        self.assertEqual(r[1], ["81000", "81000", 81000])
        self.assertEqual(r[2], ["67500", "13500"])          # le prix unitaire tapé en dernier est gardé
        self.assertEqual(r[3], ["70000", "14000"])          # total tapé : prix unitaire déduit
        self.assertEqual(r[4], ["70000", "17500"])          # le total tapé en dernier est gardé
        self.assertEqual(r[5], ["36000", "9000"])
        self.assertTrue(r[6])

    def test_achats_sans_quantite_dans_le_rapport(self):
        # 28/12 : le formulaire du rapport liste les achats sans quantité (sauf transport, carburant…, et les tranches de contrat)
        r = page("(()=>{rapOuvert=true;const o=(id,m,q,lib)=>norm({id,date:'2026-11-20',montant:45000,libelle:lib,nature:'investissement',compte:'especes',bien:'villa',projet:'chambre',materiau:m,quantite:q,unite:q?MAT[m].unite:undefined});"
                 "const P={...projetParCle('b:villa:chambre')};P.ops=[o('a','remblai_sable',0,'Remblais'),o('b','transport',0,'Transport'),o('c','sable_moyen',1,'Sable')];"
                 "const t=String(sectionRapport(P));rapOuvert=false;return [t.includes('data-pjop=\"a\"'),t.includes('data-pjop=\"b\"'),t.includes('data-rk=\"sable_moyen|benne\"')]})()")[0]
        self.assertEqual(r, [True, False, True])

    def test_clous_par_taille(self):
        # 28/12 : clous distingués par taille (variantes de la quincaillerie), en kg ; la taille n'est pas une quantité
        r = page("['Clous de 8 cm','Clous de 15 cm','2 kg de clous de 5','Pointes 7 cm','clous','vis 6 mm'].map(l=>{const g=guessMat(l);return [g.materiau,g.quantite||0]})")[0]
        self.assertEqual(r, [["clou8", 0], ["clou15", 0], ["clou5", 2], ["clou7", 0], ["quincaillerie", 0], ["quincaillerie", 0]])

    def test_rapport_en_pdf(self):
        # 28/12 : export du rapport d'un projet en PDF (générateur sans bibliothèque) : fichier PDF valide (xref aux bons octets),
        # accents en WinAnsi, chiffres du bilan ; bouton dans la section du rapport
        r = page("(async()=>{const P=projetParCle('b:villa:chambre'),R={date:'2026-11-20',surface:16,note:'Chantier propre',restes:{}};"
                 "const b=rapportPdf(P,R),u=new Uint8Array(await b.arrayBuffer());let t='';for(const c of u)t+=String.fromCharCode(c);"
                 "const xr=+t.match(/startxref\\n(\\d+)/)[1],off=[...t.matchAll(/(\\d{10}) 00000 n /g)].map(m=>+m[1]);"
                 "rapOuvert=false;const sec=String(sectionRapport({...P,pj:{...P.pj,rapport:{...R,restes:[]}}}));"
                 "return [b.type,t.slice(0,8),t.slice(xr,xr+4),off.every((o,i)=>t.slice(o,o+(String(i+1).length+6))===(i+1)+' 0 obj'),"
                 "t.includes('Rapport du projet : '+pdfOctets(P.nom)),t.includes(pdfOctets('Coût réel estimé')),t.includes('Chantier propre'),sec.includes('data-rappdf')]})()")[0]
        self.assertEqual(r, ["application/pdf", "%PDF-1.4", "xref", True, True, True, True, True])

    def test_reste_en_fraction(self):
        # 28/12 : un reste du rapport peut s'écrire 1/3, 2 1/2, ½, 0,33
        r = page("['1/3','2 1/2','½','1 ½','0,33','2','','abc','1/0','0,5 1/2','3 / 4'].map(qteFrac).map(v=>isNaN(v)?null:v)")[0]
        self.assertEqual(r, [0.33, 2.5, 0.5, 1.5, 0.33, 2, None, None, None, None, 0.75])

    def test_rapport_d_un_projet(self):
        # 24/12 : restes estimés des matériaux → coût réel du projet sans toucher aux achats ; formulaire et bilan dans la carte
        r = page("(()=>{window.scrollTo=window.scrollTo||(()=>{});const b=MAISON(),k='b:'+b.id+':chambre',P=projetParCle(k);"
                 "const R={date:'',surface:16,note:'',restes:{'brique|u':200}},B=bilanRapport(P,R),h=String(rapportHtml(P,R));"
                 "carteProjet=k;view='biens';rapOuvert=false;renderCarteProjet();const ferme=$('projetCorps').innerHTML;"
                 "rapOuvert=true;renderCarteProjet();const ouvert=$('projetCorps').innerHTML;rapOuvert=false;carteProjet=null;const n=all.length;"
                 "return [B.A.map(x=>[x.k,x.q,x.r,x.ut,Math.round(x.vr)]),Math.round(B.V),P.dep,B.dus,Math.round(B.reel),h.includes('le m²'),h.includes('Valeur des restes'),"
                 "ferme.includes('data-pjrap'),ferme.includes('rapForm'),ouvert.includes('rapForm'),ouvert.includes('data-rk=\"brique|u\"'),all.length===n]})()")[0]
        self.assertEqual(r[0], [["brique|u", 480, 200, 280, 50000]])   # démo : montants × 0,4 (120 000 F les 480 briques)
        self.assertEqual(r[1], 50000)
        self.assertEqual(r[4], r[2] + r[3] - 50000)
        self.assertEqual(r[5:], [True, True, True, False, True, True, True])

    def test_prix_d_apres_l_historique_et_devis(self):
        # 24/12 : prix unitaire proposé d'après les achats passés (même type et unité ; libellé le plus proche d'abord ; rien si
        # les prix du type sont trop différents) ; devis de la démo : total, carte « À régler » et bouton Réglé ; formulaire
        r = page("(()=>{const add=o=>all.push(norm({nature:'investissement',bien:'villa',compte:'especes',cree:o.date+'T08:00:00Z',...o}));"
                 "add({id:'h1',date:'2026-11-01',montant:16500,libelle:'6 fers de 8 mm',materiau:'fer',quantite:6,unite:'barre'});"
                 "add({id:'h2',date:'2026-11-02',montant:9000,libelle:'6 fers de 6 mm',materiau:'fer',quantite:6,unite:'barre'});"
                 "add({id:'h3',date:'2026-11-03',montant:10000,libelle:'1 sac ciment',materiau:'ciment',quantite:1,unite:'sac'});"
                 "add({id:'h4',date:'2026-11-04',montant:27000,libelle:'ciment (3)',materiau:'ciment',quantite:3,unite:'sac'});"
                 "const p=x=>(x||{}).pu||null,res=[p(prixHabituel('fer','barre','fer de 8 mm')),p(prixHabituel('fer','barre','fer de 6 mm')),p(prixHabituel('fer','barre','barres')),"
                 "p(prixHabituel('ciment','sac','ciment cimaf')),p(prixHabituel('ciment','sac','xyz')),p(prixHabituel('ciment','kg','ciment'))];"
                 "all=all.filter(e=>!/^h\\d$/.test(e.id));"
                 "const P=projetParCle('b:villa:chambre'),v=P.pj.devis[0];devModif=null;devRegle=null;const h=String(sectionDevis(P));devRegle='toiture';const hr=String(sectionDevis(P));"
                 "devRegle=null;devModif='';const hf=String(sectionDevis(P));devModif=null;"
                 "return [res,totDevis(v),h.includes('À régler'),h.includes('data-devr=\"toiture\"'),hr.includes('devRegForm'),(hr.match(/data-dri=/g)||[]).length,hf.includes('devForm'),"
                 "String(rapportHtml(P,rapportDe(P.pj))).includes('Devis à régler')]})()")[0]
        self.assertEqual(r[0], [2750, 1500, None, 9000, None, None])   # « xyz » : prix du ciment trop dispersés dans la démo (≈ 5 000 et 9 000 à 10 000)
        self.assertEqual(r[1], round(12 * 5400) + round(8 * 2800) + round(2 * 600))   # démo : prix × 0,4
        self.assertEqual(r[2:], [True, True, True, 3, True, True])

    def test_heure_d_un_solde_note(self):
        # 24/12 : l'heure d'un solde noté s'affiche (carte du compte, historique) et se saisit en heure locale
        r = page("(()=>{const iso=heureSaisie('2026-11-20','14:09'),c=COMPTES.find(x=>x.type==='especes')||COMPTES[0];"
                 "c.releves=(c.releves||[]).filter(x=>x.date!=='2026-11-20').concat([{date:'2026-11-20',solde:1000,heure:iso}]).sort((a,b)=>a.date<b.date?-1:1);"
                 "carteCompte=c.id;view='patrimoine';renderHistCompte();const h=$('cptHistList').innerHTML;"
                 "histModif={date:'2026-11-20',solde:1000,heure:iso,orig:'2026-11-20'};const f=formRelHist(c,histModif,false);"
                 "return [/Z$/.test(iso),heureRel({heure:iso}),heureSaisie('2026-11-20',''),heureSaisie('2026-11-20','25h'),h.includes('Solde noté à 14:09'),f.includes('value=\"14:09\"')]})()")[0]
        self.assertEqual(r, [True, "14:09", "", None, True, True])

    def test_foyer_part_propre_et_moi_par_foyer(self):
        # 24/12 : chaque membre montre sa part propre (hors commun) et sa part du commun ; Moi (chef de famille) est membre de
        # chaque foyer pour ses dépenses ÷ nombre de foyers, comptées dans le total du foyer
        r = page("(()=>{view='foyer';foyMode='annee';render();const h1=$('foyBody').innerHTML,its=yearItems(cur.y).filter(e=>!DEBUT_SUIVI||e.date>=DEBUT_SUIVI),P=partsPour(its),M1=partsMembres(P);"
                 "FOYERS.push({id:'foyer2',nom:'Foyer 2',membres:[]});render();const h2=$('foyBody').innerHTML,M2=partsMembres(P);FOYERS.pop();render();"
                 "const n=h=>(h.match(/<b>Moi<\\/b>/g)||[]).length,j=String(membresDuPoste(its));"
                 "return [h1.includes('propre '),n(h1),h1.includes('chef de famille'),Math.round(M1['moi:'+FOYERS[0].id].apport)===Math.round(M1.moi.tot),"
                 "n(h2),h2.includes('vos dépenses mises en commun (1/2)'),Math.round(M2['moi:foyer2'].apport*2)===Math.round(M2.moi.tot),j.includes('chef de famille'),M1.moi.tot>0]})()")[0]
        self.assertEqual(r, [True, 1, True, True, 3, True, True, True, True])

    def test_moi_dans_le_menu_du_foyer(self):
        # 25/12 : plus de puce « Moi » dans Pour ; Moi se coche dans le menu de chaque foyer, seul ou avec des membres
        r = page("(()=>{resetForm();$('fNat').value='depense';$('fCat').value='repas';majChamps();const h=$('fPour').innerHTML,p0=pourEffectif();"
                 "const m=FOYERS[0].membres[0].id;pourSel=['moi',m];renderPour();const h2=$('fPour').innerHTML;const P=partsPour([norm({id:'x',date:'2026-11-20',montant:1000,libelle:'x',nature:'depense',categorie:'repas',compte:'especes',pour:['moi',m]})]);resetForm();"
                 "return [h.includes('data-p=\"moi\"'),h.includes('data-moi'),JSON.stringify(p0),h2.includes('Moi, '),P.moi.tot,P[m].tot]})()")[0]
        self.assertEqual(r, [False, True, '["moi"]', True, 500, 500])

    def test_depenses_en_dehors_du_foyer(self):
        # 26/12 : la vue Foyer ramène les dépenses hors foyer (postes généraux ET « aucun » coché, fusionnés) et à préciser, par poste,
        # avec la moyenne par mois et, en vue Année, un tableau mois par mois ; les à préciser se règlent d'un toucher
        r = page("(()=>{const its=yearItems(cur.y).filter(e=>!DEBUT_SUIVI||e.date>=DEBUT_SUIVI);const x=norm({id:'x',date:its[0].date,montant:1000,libelle:'x',nature:'depense',categorie:'alimentation',compte:'especes',pour:['aucun']});"
                 "const y=norm({id:'y',date:its[0].date,montant:700,libelle:'y',nature:'depense',categorie:'sante',compte:'especes'});"
                 "const H=horsFoyer(its.concat([x,y])),H0=horsFoyer(its),t=its.filter(e=>e.nature==='depense'&&perso(e)&&!pourDe(e).length).reduce((a,e)=>a+e.montant,0);"
                 "view='foyer';foyMode='annee';render();const h=$('foyBody').innerHTML;"
                 "return [H0.tot===t,H.hors.tot-H0.hors.tot,H.pre.tot-H0.pre.tot,H.tot===H.hors.tot+H.pre.tot,H.ops.includes(y),h.includes('En dehors du foyer'),h.includes('/mois'),H0.hors.tot>0,h.includes('foyhm'),listePreciser([y]).includes('data-prec=\"y\"')]})()")[0]
        self.assertEqual(r, [True, 1000, 700, True, True, True, True, True, True, True])

    def test_pour_qui_destination_et_historique(self):
        # 26/12 : destDe = foyer | moi | hors | pre ; « pour » repris de la dernière dépense au même libellé (nombres ignorés) ;
        # Mois : barre Pour qui en tête des postes, groupes par destination dont la somme = dépenses courantes
        r = page("(()=>{const f=FOYERS[0],m=f.membres[0];const o=(c,p)=>norm({id:'q'+Math.random(),date:'2026-11-20',montant:100,libelle:'Zz test',nature:'depense',categorie:c,compte:'especes',pour:p});"
                 "const d=[destDe(o('repas',['moi'])),destDe(o('repas',['moi',m.id])),destDe(o('alimentation',[f.id])),destDe(o('alimentation',['aucun'])),destDe(o('loyer')),destDe(o('sante'))];"
                 "const e=o('sante',[m.id]);e.libelle='Pommade 2';all.push(e);const g=[JSON.stringify(guessPour('pommade 15')),JSON.stringify(guessPour('autre chose'))];all.pop();"
                 "view='mois';render();const h=$('bars').innerHTML;const tot=deps(monthItemsC(cur.y,cur.m).filter(e=>!DEBUT_SUIVI||e.date>=DEBUT_SUIVI)).reduce((a,e)=>a+e.montant,0);"
                 "const G={};for(const x of deps(monthItemsC(cur.y,cur.m).filter(e=>!DEBUT_SUIVI||e.date>=DEBUT_SUIVI))){const k=destDe(x);G[k]=(G[k]||0)+x.montant}"
                 "return [d,g,h.includes('data-foyvue'),h.includes('bargrp'),Math.round(Object.values(G).reduce((a,b)=>a+b,0))===Math.round(tot),JSON.stringify([m.id])]})()")[0]
        self.assertEqual(r[0], ['moi', 'foyer', 'foyer', 'hors', 'hors', 'pre'])
        self.assertEqual(r[1], [r[5], '[]'])
        self.assertEqual(r[2:5], [True, True, True])

    def test_carte_par_membre_repliee(self):
        # 26/12 : journal filtré sur un poste : « Par membre du foyer » est un details replié (ouvert au toucher, gardé d'un rendu à
        # l'autre) ; ses textes n'ont pas de « voir plus »
        r = page("(()=>{view='mois';filtre='k:alimentation';render();const h0=$('jFoy').innerHTML;jfoyOuvert=true;render();const h1=$('jFoy').innerHTML;jfoyOuvert=false;filtre='';render();"
                 "return [h0.startsWith('<details class=\"jfoy\">'),h1.startsWith('<details class=\"jfoy\" open'),h0.includes('<summary>'),HORS_AIDE.includes('.jfoy'),HORS_AIDE.includes('.foycard')]})()")[0]
        self.assertEqual(r, [True, True, True, True, True])

    def test_variantes_des_materiaux(self):
        # 28/12 : fer par diamètre (lisse à part), bois (lambourde, chevron, planche), sable par grain, remblai sablé ou argileux,
        # tôle nervurée ou ondulée, briquaillons à part des briques ; le rapport montre aussi les achats sans quantité
        r = page("(()=>{const g=l=>guessMat(l).materiau;const v=[g('6 fers de 8 mm'),g('fer lisse 6'),g('fer 12 barres'),g('Lambour (2)'),g('5 chevrons'),g('3 planches'),g('sable moyen grain'),g('remblai sablé'),g('Remblais'),g('tôles nervurées'),g('tole ondulée 3 m'),g('10 briquaillons'),g('Brique rouge 4 000')];"
                 "const o=(m,q,mt)=>norm({id:'z'+m+q,date:'2026-11-20',montant:mt,libelle:m,nature:'investissement',compte:'especes',bien:'villa',materiau:m,quantite:q,unite:q?MAT[m].unite:undefined});"
                 "const A=achatsMateriaux([o('fer8',6,16500),o('fer6',6,9000),o('fer6',0,1000),o('remblai_sable',0,45000)]);"
                 "return [v,A.map(x=>[x.materiau,x.q,x.m]),FAM('fer8'),FAM('ciment'),nomMat('tole_nervuree')]})()")[0]
        self.assertEqual(r[0], ['fer8', 'fer6l', 'fer', 'lambourde', 'chevron', 'planche', 'sable_moyen', 'remblai_sable', 'remblai', 'tole_nervuree', 'tole_ondulee', 'briquaillon', 'brique'])
        self.assertEqual(r[1], [['fer6', 6, 9000], ['fer6', 0, 1000], ['fer8', 6, 16500], ['remblai_sable', 0, 45000]])
        self.assertEqual(r[2:], ['fer', 'ciment', 'Tôle nervurée (5,8 × 0,9 m)'])
        # complément sans quantité d'un type acheté dans une seule unité : compris dans son prix (2 fers lisses 3 000 + 1 000 = 2 000 F la barre)
        r = page("(()=>{const o=(m,q,mt)=>norm({id:'z'+m+q+mt,date:'2026-11-20',montant:mt,libelle:q?m:'complément '+m,nature:'investissement',compte:'especes',bien:'villa',materiau:m,quantite:q,unite:q?MAT[m].unite:undefined});"
                 "const A=achatsMateriaux([o('fer6l',2,3000),o('fer6l',0,1000),o('transport',0,500)]);const t=String(tableMateriaux([o('fer6l',2,3000),o('fer6l',0,1000)]));"
                 "return [A.map(x=>[x.materiau,x.q,x.m,x.sansQ||0]),/2.000 F \\/ barre/.test(t),t.includes('compris dans le prix moyen')]})()")[0]
        self.assertEqual(r, [[['transport', 0, 500, 0], ['fer6l', 2, 4000, 1000]], True, True])

    def test_investir_dans_un_projet_sans_bien(self):
        # 28/12 : Investir depuis un projet sans bien : nature Investissement, « aucun bien », le projet choisi ; le projet
        # compte ses investissements avec ses dépenses ; la ligne du journal nomme le projet
        r = page("(()=>{window.scrollTo=()=>{};investirEvt('mission-dakar');const s=[$('fNat').value,$('fBien').value,$('fEvt').value,$('wEvt').hidden,$('wMai').hidden];"
                 "const e=norm({id:'zi',date:'2026-11-20',montant:50000,libelle:'inscription',nature:'investissement',compte:'banque',evenement:'mission-dakar'});all.push(e);"
                 "const P=projetParCle('e:mission-dakar'),E=etatEvt('mission-dakar'),t=opTag(e);all.pop();resetForm();"
                 "return [s,P.ops.includes(e),E.dep>=50000,t.includes('Mission à Dakar'),$('fBien').value!=='']})()")[0]
        self.assertEqual(r, [["investissement", "", "mission-dakar", False, True], True, True, True, True])

    def test_foyer_mois_par_mois(self):
        # 26/12 : vue Foyer, Année : tableau mois par mois de chaque foyer ; la ligne Total d'un mois = coût du foyer ce mois-là
        r = page("(()=>{view='foyer';foyMode='annee';render();const h=$('foyBody').innerHTML,f=FOYERS[0];"
                 "const m=new Date(today).getMonth(),P=partsPour(monthItems(cur.y,m).filter(e=>!DEBUT_SUIVI||e.date>=DEBUT_SUIVI)),M=partsMembres(P);"
                 "const tot=f.membres.reduce((a,x)=>a+M[x.id].tot,0)+M['moi:'+f.id].tot,attendu=(P[f.id]||{tot:0}).tot+f.membres.reduce((a,x)=>a+((P[x.id]||{}).tot||0),0)+((P.moi||{}).tot||0)/FOYERS.length;"
                 "return [h.includes('foymm'),h.includes('Mois par mois'),Math.abs(tot-attendu)<0.01]})()")[0]
        self.assertEqual(r, [True, True, True])

    def test_part_du_commun_pour_moi(self):
        # 24/12, règle « tout mis en commun » : vos dépenses ÷ nombre de foyers s'ajoutent au commun de chaque foyer, partagé avec
        # des poids 1/n par membre et 1/(nombre de foyers × n) pour vous ; le total du foyer ne change pas
        r = page("(()=>{const f=FOYERS[0],n=f.membres.length,its=yearItems(cur.y).filter(e=>!DEBUT_SUIVI||e.date>=DEBUT_SUIVI),P=partsPour(its),C=(P[f.id]||{tot:0}).tot,A=(P.moi||{tot:0}).tot;"
                 "const s=M=>f.membres.reduce((a,m)=>a+M[m.id].commun,0)+M['moi:'+f.id].commun;let M=partsMembres(P);"
                 "const un=[M['moi:'+f.id].commun,(C+A)/(n+1),M[f.membres[0].id].commun,s(M),C+A,M['moi:'+f.id].propre,M['moi:'+f.id].apport,A];"
                 "FOYERS.push({id:'foyer2',nom:'Foyer 2',membres:[]});M=partsMembres(P);"
                 "const deux=[M['moi:'+f.id].commun,(C+A/2)*0.5/(n+0.5),s(M),C+A/2,M['moi:foyer2'].apport,A/2];FOYERS.pop();"
                 "view='foyer';foyMode='annee';render();const h=$('foyBody').innerHTML;return [C>0&&A>0,un,deux,h.includes('vous compris')]})()")[0]
        self.assertTrue(r[0])
        un, deux = r[1], r[2]
        for a, b in [(un[0], un[1]), (un[0], un[2]), (un[3], un[4]), (un[6], un[7]), (deux[0], deux[1]), (deux[2], deux[3]), (deux[4], deux[5])]:
            self.assertAlmostEqual(a, b, delta=0.01)
        self.assertEqual(un[5], 0)
        self.assertTrue(r[3])

    def test_historique_d_un_contrat(self):
        # 10/12 : toucher un contrat payé (titre, barre, reste : data-ctrli sur toute la carte) déplie l'historique de SES paiements (plus récent d'abord, payé et reste après
        # chacun) ; un contrat sans paiement n'est pas un bouton ; ouvrir un autre projet replie tout
        r = page("(()=>{window.scrollTo=window.scrollTo||(()=>{});const b=MAISON(),k='b:'+b.id+':chambre';carteProjet=k;view='biens';ctrVus.clear();renderCarteProjet();"
                 "const h0=$('projetCorps').innerHTML;ctrVus.add('macon');renderCarteProjet();const h1=$('projetCorps').innerHTML;"
                 "const u=(h1.match(/<ul class=\"cops pjops pctrh\" id=\"ctrh-macon\">[\\s\\S]*?<\\/ul>/)||[''])[0];"
                 "ouvrirProjet(k);const vide=ctrVus.size;carteProjet=null;"
                 "return [(h0.match(/data-ctrh=/g)||[]).length,(h0.match(/data-ctrli=/g)||[]).length,h0.includes('pctrh'),h0.includes('aria-expanded=\"false\"'),(u.match(/data-pjop=/g)||[]).length,"
                 "/payé 120.000 · reste 60.000/.test(u),u.indexOf('payé 120')<u.indexOf('payé 70'),h1.includes('ctrh-menuisier'),vide]})()")[0]
        self.assertEqual(r, [1, 1, False, True, 2, True, True, False, 0])

    def test_nouveau_contrat_sur_demande(self):
        # 10/12 : les champs d'un nouveau contrat n'apparaissent qu'après « Ajouter un contrat » ; ouvrir un projet les replie
        r = page("(()=>{window.scrollTo=window.scrollTo||(()=>{});const k='b:'+MAISON().id+':chambre';carteProjet=k;view='biens';ctrAjout=false;renderCarteProjet();"
                 "const h0=$('projetCorps').innerHTML;ctrAjout=true;renderCarteProjet();const h1=$('projetCorps').innerHTML;ouvrirProjet(k);const ferme=ctrAjout;carteProjet=null;"
                 "return [h0.includes('ctrForm'),h0.includes('data-ctra'),h1.includes('id=\"cNom\"'),h1.includes('data-ctrano'),h1.includes('data-ctra>'),ferme]})()")[0]
        self.assertEqual(r, [False, True, True, True, False, False])

    def test_telephone_relie_hors_ligne_corbeille_et_retour(self):
        # 15/12 (demande de l'utilisateur : tout se fait sur le téléphone, la liaison ne sert qu'à synchroniser) : hors ligne,
        # la corbeille du téléphone reçoit ses suppressions, rétablit (« set » même id), efface (file « corbeille »), change
        # le délai ; le retour en arrière se calcule sur sa copie de l'historique et part comme un réglage ordinaire
        r = page("(async()=>{const r=[],F=()=>LOC.file.map(c=>c.type).join(','),C=async()=>(await req('GET','/api/corbeille')).operations.map(o=>o.id);const a=all[0].id,b=all[1].id;await api.del(a);r.push((await C()).includes(a),F());await req('POST','/api/corbeille',{action:'retablir',ids:[a]});r.push((await C()).includes(a),LOC.donnees.operations.some(o=>o.id===a),F());await api.del(b);await req('POST','/api/corbeille',{action:'effacer',ids:[b]});r.push((await C()).includes(b),F(),LOC.file[LOC.file.length-1].corps);await api.del(a);LOC.donnees.corbeille=[];reappliquerEnAttente();r.push((await C()).includes(a));const b0=JSON.stringify(LOC.donnees.parametres.budgets||{});const P0=LOC.donnees.parametres.postes[0].id;await api.params({budgets:{[P0]:12345}});const H=await req('GET','/api/historique');await req('PUT','/api/parametres',{restaurer:H.length-1});const q=LOC.file[LOC.file.length-1];r.push(H.length>0,JSON.stringify(LOC.donnees.parametres.budgets||{})===b0,q.type,Object.keys(q.corps),q.corps.budgets[P0]===undefined,q.base.budgets[P0]);await req('POST','/api/corbeille',{action:'delai',jours:9});r.push(LOC.donnees.parametres.corbeille_jours,LOC.file[LOC.file.length-1].corps);return r})()", sync=True)[0]
        self.assertEqual(r[:9], [True, "del", False, True, "set", False, "set,del,corbeille", {"action": "effacer", "ids": ["demo2"]}, True])
        self.assertEqual(r[9:12], [True, True, "params"])
        self.assertIn("budgets", r[12])
        self.assertEqual(r[13:], [True, 12345, 9, {"action": "delai", "jours": 9}])

    def test_etat_de_depart_de_chaque_section_envoye(self):
        # 31/12 (audit) : le téléphone relié envoie avec chaque réglage la section telle qu'il la voyait (base), pour que
        # l'ordinateur fusionne ; « foyers » manquait : les foyers réglés entre-temps sur l'ordinateur étaient écrasés
        r = page("(async()=>{const P=LOC.donnees.parametres,av=JSON.stringify(P.foyers),f=JSON.parse(av);f[0].membres[0].nom='Autre';await api.params({foyers:f});"
                 "const c=LOC.file[LOC.file.length-1],un=JSON.stringify(c.base.foyers)===av;const S=AppYaMoteur.SECTIONS_REGLAGES.filter(k=>k in LOC.donnees.parametres),corps={};"
                 "for(const k of S)corps[k]=JSON.parse(JSON.stringify(LOC.donnees.parametres[k]));await api.params(corps);"
                 "return [un,c.corps.foyers[0].membres[0].nom,S.length>5&&S.includes('foyers'),S.filter(k=>!(k in LOC.file[LOC.file.length-1].base))]})()", sync=True)[0]
        self.assertEqual(r, [True, "Autre", True, []])

    def test_jours_entre_deux_dates(self):
        # 31/12 : nbJ calculé sans lire la date comme un texte ; année bissextile, fin d'année, ordre inverse, date absente
        r = page("[nbJ('2026-11-25','2026-11-25'),nbJ('2024-02-28','2024-03-01'),nbJ('2025-12-31','2026-01-01'),nbJ('2026-03-10','2026-03-01'),nbJ('','2026-01-01'),nbJ(undefined,'2026-01-01')]")[0]
        self.assertEqual(r, [1, 3, 2, -8, "NaN", "NaN"])

    def test_texte_comparable(self):
        # 31/12 : résultats gardés en mémoire ; le même texte, une valeur vide ou un nombre rendent toujours la même chose
        r = page("[normTxt('  Été  À Bongor '),normTxt('  Été  À Bongor '),normTxt(null),normTxt(undefined),normTxt(0),normTxt(12),(()=>{for(let i=0;i<20050;i++)normTxt('m'+i);return [NORM.size<=20001,normTxt('Été')]})()]")[0]
        self.assertEqual(r, ["ete a bongor", "ete a bongor", "", "", "", "12", [True, "ete"]])

    def test_modifier_un_contrat(self):
        # 12/12 : « Modifier » sur chaque contrat ouvre sa fiche pré-remplie (une seule à la fois, l'ajout se replie) ;
        # l'historique dit qu'un paiement se modifie en le touchant
        r = page("(()=>{window.scrollTo=window.scrollTo||(()=>{});const b=MAISON(),k='b:'+b.id+':chambre',c=b.projets.find(p=>p.id==='chambre').contrats[0];"
                 "carteProjet=k;view='biens';ctrAjout=true;ctrModif=c.id;ctrVus.add(c.id);renderCarteProjet();const h=$('projetCorps').innerHTML;"
                 "const r=[h.includes('data-cmod=\"'+c.id+'\"'),h.includes('data-cid=\"'+c.id+'\"'),h.includes('value=\"'+fmtC(c.montant)+'\"'),h.includes('value=\"'+c.nom+'\"'),"
                 "(h.match(/id=\"ctrForm\"/g)||[]).length,h.includes('Touchez un paiement pour le modifier')];ctrModif=null;renderCarteProjet();r.push(/class=\"pctrmod\"><button[^>]*data-cmod/.test($('projetCorps').innerHTML));ouvrirProjet(k);r.push(ctrModif);ctrVus.clear();carteProjet=null;return r})()")[0]
        self.assertEqual(r, [True, True, True, True, 1, True, True, None])

    def test_gabarits_html_echappent(self):
        # 11/12 (revue d'architecture) : html`…` échappe chaque valeur, sauf le HTML sûr (html imbriqué, brut, icônes) ;
        # tableaux mis bout à bout ; null / undefined / false = rien. La carte d'un projet n'injecte plus un nom piégé
        r = page("""(()=>{window.scrollTo=window.scrollTo||(()=>{});const x='<img src=x onerror=alert(1)>';const a=[String(html`<b>${x}</b>`),String(html`<p title="${'a"b'}">${["<1>",html`<i>2</i>`]}</p>`),
          String(html`${null}${undefined}${false}${0}${brut('<hr>')}`),String(html`${icn('i-plus')}`).startsWith('<svg'),String(html`${"l'a"}`)];
          const b=MAISON(),pj=b.projets.find(p=>p.id==='chambre'),n0=pj.nom,c0=pj.contrats[0].nom;pj.nom=x;pj.contrats[0].nom=x;ctrVus.add(pj.contrats[0].id);
          carteProjet='b:'+b.id+':chambre';view='biens';renderCarteProjet();const h=$('projetCorps').innerHTML+$('projetTitre').innerHTML+String(pjCartes(b,true));
          pj.nom=n0;pj.contrats[0].nom=c0;ctrVus.clear();carteProjet=null;a.push(h.includes('<img'),h.includes('&lt;img'));return a})()""")[0]
        self.assertEqual(r, ["<b>&lt;img src=x onerror=alert(1)&gt;</b>", '<p title="a&quot;b">&lt;1&gt;<i>2</i></p>', "0<hr>", True, "l&#39;a", False, True])

    def test_heure_des_operations(self):
        # 09/12 : heure de saisie (cree) et de modification (maj) à la seconde, en heure locale ; un horodatage fabriqué
        # (reprise du 31/10 à 00:00:0N UTC) ne s'affiche pas ; « modifiée » seulement si maj dépasse cree d'une minute
        r = page("(()=>{const c=new Date(2026,11,6,14,47,48),m=new Date(2026,11,7,9,5,3),j=e=>heureOp(e),L=e=>heureOp(e,true);"
                 "return [j({date:'2026-12-06',cree:c.toISOString(),maj:new Date(c.getTime()+1500).toISOString()}),"
                 "j({date:'2026-12-01',cree:c.toISOString(),maj:m.toISOString()}),j({date:'2026-10-02',cree:'2026-10-31T00:00:01.000Z',maj:'2026-10-31T00:00:01.000Z'}),"
                 "j({date:'2026-12-06'}),L({date:'2026-12-06',cree:c.toISOString(),maj:c.toISOString()}),tagHeure({date:'2026-12-06',cree:c.toISOString()})]})()")[0]
        self.assertEqual(r, ["à 14:47:48", "saisie le 06/12/26 à 14:47:48 · modifiée le 07/12/26 à 09:05:03", "", "",
                             "saisie le 06/12/26 à 14:47:48", ' · <span class="hop">à 14:47:48</span>'])

    def test_echeance_remise_a_plus_tard(self):
        # 30/12 : « Plus tard » (1 à 3 jours) retire l'échéance du bandeau jusqu'au jour choisi, puis elle revient ;
        # les reports passés sont effacés et une échéance remise reste confirmable depuis l'onglet Programmées
        r = page("(async()=>{const P=PROGS[0],id=P.id,vu=[];all=all.filter(e=>e.prog!==id||e.prog_date<'2026-10-01');"
                 "P.ignorees=[];P.reports=[{echeance:'2026-09-30',jusqua:'2026-10-02'}];today='2026-11-02';"
                 "const D=()=>aConfirmer().filter(x=>x.p.id===id).map(x=>x.date);vu.push(D());"
                 "let env=null;const ap=api.params,ch=charger;api.params=async b=>{env=b;setProgrammees(b.programmees)};charger=async()=>{};"
                 "await reporterProg(aConfirmer().filter(x=>x.p.id===id),3);api.params=ap;charger=ch;"
                 "vu.push(env.programmees.find(p=>p.id===id).reports,D(),aConfirmer(true).filter(x=>x.p.id===id).length);"
                 "today='2026-11-04';vu.push(D());today='2026-11-05';vu.push(D());"
                 "return vu})()", autonome=True)[0]
        self.assertEqual(r, [["2026-10-30"], [{"echeance": "2026-10-30", "jusqua": "2026-11-05"}], [], 1, [], ["2026-10-30"]])

    def test_categorie_materiel_et_outils(self):
        # 09/12 : « Matériel et outils » dans les catégories de travaux (maison) et des engins, reconnue par le libellé
        r = page("[guessCatM('pelles et truelles'),guessCatM('brouette'),guessCatM('pioche maçon'),guessCatM('ciment'),CATM.outils.l,"
                 "guessCatV('Achat cric 5 tonnes'),guessCatV('Clé filtre huile'),guessCatV('vidange'),CATV.outils.l,colM('outils'),colV('outils')]")[0]
        self.assertEqual(r, ["outils", "outils", "outils", "materiaux", "Matériel et outils", "outils", "outils", "entretien",
                             "Matériel et outils", "var(--cm-outils)", "var(--cv-outils)"])

    def test_remboursement_sur_un_autre_compte(self):
        # 09/12 : le compte de réception d'un remboursement est visible dans le formulaire (plus dans « Autres réglages »),
        # pré-rempli avec le compte du prêt, avec le rappel du compte d'où l'argent a été prêté ; la note cite un autre compte
        r = page("(()=>{const c=LISTES.pret.items().find(x=>x.reste>0),h=formCredit('pret',c),i=h.indexOf('id=\"prC\"'),d=h.indexOf('<details');"
                 "return [i>0&&i<d,h.includes('prêté depuis'),guessOp('remb Ali mobile money').compte]})()")[0]
        self.assertEqual(r, [True, True, "mobile"])

    def test_copie_de_secours_hors_application(self):
        # 10/12 (données d'un utilisateur perdues) : APK simulé (Capacitor + Documents en mémoire). Une base vide n'écrase
        # jamais la copie ; une copie par jour dans Documents/Daftar/sauvegardes, 7 gardées ; à la reprise, la copie la plus
        # complète est proposée, même si le localStorage (nom retenu) a été effacé avec la base
        r = page("""(async()=>{const FS={},t0=Date.now();let k=0;
          const F={writeFile:async o=>{FS[o.path]={data:o.data,mtime:t0+(++k)}},readFile:async o=>{if(!FS[o.path])throw new Error('absent');return {data:FS[o.path].data}},
            readdir:async o=>({files:Object.keys(FS).filter(p=>p.startsWith(o.path+'/')&&!p.slice(o.path.length+1).includes('/')).map(p=>({name:p.slice(o.path.length+1),mtime:FS[p].mtime}))}),
            deleteFile:async o=>{delete FS[o.path]}};
          window.Capacitor={isNativePlatform:()=>true,Plugins:{Filesystem:F}};
          for(let i=1;i<=9;i++)FS['Daftar/sauvegardes/daftar-2026-11-0'+i+'.json']={data:'{}',mtime:i};
          const plein=JSON.parse(JSON.stringify(__D__));LOC.donnees=plein;await ecrireCopieHors();
          const jour='Daftar/sauvegardes/daftar-'+iso(new Date())+'.json',jours=Object.keys(FS).filter(p=>p.startsWith('Daftar/sauvegardes/')&&RE_COPIE_JOUR.test(p.slice(19))).length;
          const avant=FS['Daftar/daftar-donnees.json'].data.length;LOC.donnees=AppYaMoteur.vide();await ecrireCopieHors();const apres=FS['Daftar/daftar-donnees.json'].data.length;
          FS['Daftar/daftar-donnees-2026-12-10-08-00-00.json']={data:JSON.stringify({...AppYaMoteur.vide(),operations:plein.operations.slice(0,3)}),mtime:t0+999};
          lsSet('daftar-copie-nom','');let q='';window.confirm=m=>{q=m;return true};window.alert=()=>{};
          const d=await reprendreCopieHors();delete window.Capacitor;
          return [!!FS[jour],jours,avant===apres,d.operations.length===plein.operations.length,/opérations/.test(q),!FS['Daftar/sauvegardes/daftar-2026-11-01.json']]})()""", autonome=True)[0]
        self.assertEqual(r, [True, 7, True, True, True, True])

    def test_sauvegarde_vide_ne_chasse_pas_les_donnees(self):
        # 12/12 : base vidée (téléphone d'un tiers) → les sauvegardes vides ne font pas partir la dernière qui a des opérations
        r = page("(()=>{const S=(c,n)=>({cle:'jour-'+c,operations:n}),k=l=>aRetirerSauvAuto(l,3).map(p=>p.cle);"
                 "return [k([S('01',5),S('02',6),S('03',7),S('04',0)]),k([S('01',5),S('02',6),S('03',0),S('04',0),S('05',0)]),"
                 "k([S('02',6),S('03',0),S('04',0),S('05',0),S('06',0)]),k([S('01',0),S('02',0),S('03',0),S('04',0)]),k([S('01',5),S('02',6)])]})()")[0]
        self.assertEqual(r, [["jour-01"], ["jour-01"], ["jour-03"], ["jour-01"], []])

    def test_rappel_d_export_du_lien_web(self):
        # 10/12 (lien web : données effacées avec le stockage du navigateur) : rappel chaque jour si le stockage n'est pas
        # protégé, tous les 3 jours sinon ; texte qui dit le risque ; « Reprendre une sauvegarde » sur l'accueil
        r = page("""(()=>{const a=[];STOCK_PROTEGE=false;a.push(delaiRappel());STOCK_PROTEGE=true;a.push(delaiRappel());
          lsSet('daftar-sauvegarde-faite',new Date(Date.now()-2*864e5).toISOString());lsSet('daftar-sauvegarde-plus-tard','');all.push({id:'x',maj:new Date().toISOString()});
          STOCK_PROTEGE=false;majRappelSauvegarde();a.push($('savBandeau').hidden,/navigateur/.test($('savBandeauTxt').textContent),$('savPlusTard').textContent);
          STOCK_PROTEGE=true;majRappelSauvegarde();a.push($('savBandeau').hidden);all.pop();a.push(!!$('accImporter'));return a})()""", autonome=True)[0]
        self.assertEqual(r, [1, 3, False, True, "Demain", True, True])

    def test_sauvegarde_mensuelle_obligatoire(self):
        # 11/12 (demande de l'utilisateur) : lien web, saisies non sauvegardées et aucun export depuis 30 jours → fenêtre qui
        # ne se ferme qu'une fois le fichier enregistré ; APK : la copie du mois dans Documents suffit (fenêtre seulement si la
        # copie échoue) ; un partage annulé n'est pas une sauvegarde
        r = page("""(async()=>{const d=$('dlgSauvOblig');d.showModal=()=>{d.open=true};d.close=()=>{d.open=false};const a=[],J=n=>new Date(Date.now()-n*864e5).toISOString();
          all.push({id:'x',maj:new Date().toISOString()});lsSet('daftar-sauvegarde-plus-tard','');
          lsSet('daftar-sauvegarde-faite',J(40));majRappelSauvegarde();a.push(d.open,/navigateur/.test($('soTxt').textContent));
          lsSet('daftar-sauvegarde-faite',J(10));majRappelSauvegarde();a.push(d.open);
          const tout=all;all=[{id:'y',maj:J(50)}];lsSet('daftar-sauvegarde-faite',J(40));majRappelSauvegarde();a.push(d.open);all=tout;
          window.Capacitor={isNativePlatform:()=>true,Plugins:{Filesystem:{},Share:{share:async()=>{throw new Error('Share canceled')}}}};
          lsSet('daftar-copie-mois',J(2));lsSet('daftar-copie-erreur','');majRappelSauvegarde();a.push(d.open);
          lsSet('daftar-copie-erreur','permission refusée');majRappelSauvegarde();a.push(d.open);
          window.Capacitor.Plugins.Filesystem={writeFile:async o=>({uri:'file:///'+o.path})};choisirExport=async()=>({mdp:''});const avant=lsGet('daftar-sauvegarde-faite');
          a.push(await exporterSauvegarde(),lsGet('daftar-sauvegarde-faite')===avant);
          delete window.Capacitor;lsSet('daftar-copie-erreur','');all.pop();return a})()""", autonome=True)[0]
        self.assertEqual(r, [True, True, False, False, False, True, None, True])

    def test_export_protege_par_mot_de_passe(self):
        # 11/12 : export avec mot de passe = AES-GCM (PBKDF2) ; le fichier ne montre plus rien en clair ; le bon mot de passe
        # rend les données à l'identique, un mauvais est refusé avec un message ; sans mot de passe, le fichier est en clair
        r = page("""(async()=>{const d={version:5,operations:[{id:'a',libelle:'Maçon Adam Issa',montant:180000}],parametres:{}};
          const f=await chiffrerDonnees(d,'sésame-2026'),txt=JSON.stringify(f);const ok=await dechiffrerDonnees(JSON.parse(txt),'sésame-2026');
          let err='';try{await dechiffrerDonnees(f,'faux')}catch(e){err=e.message}
          const x=await fichierExport('sésame-2026'),y=await fichierExport('');const tx=await x.blob.text(),ty=await y.blob.text();
          return [estChiffre(f),txt.includes('Adam'),JSON.stringify(ok)===JSON.stringify(d),err,x.nom.endsWith('-protege.json'),estChiffre(JSON.parse(tx)),estChiffre(JSON.parse(ty)),f.iterations]})()""", autonome=True)[0]
        self.assertEqual(r, [True, False, True, "mot de passe incorrect (ou fichier abîmé).", True, True, False, 310000])

    def test_etat_des_sauvegardes(self):
        # 11/12 : écran Sauvegarde (version autonome) : nombre d'opérations, dernier export (en retard au-delà de 30 jours),
        # sauvegardes automatiques
        r = page("""(async()=>{LOC.donnees=JSON.parse(JSON.stringify(__D__));kvGet=async k=>k==='sauvegardes-auto'?[{cle:'jour-1'},{cle:'mois-1'}]:null;
          lsSet('daftar-sauvegarde-faite',new Date(Date.now()-40*864e5).toISOString());await majSante();const h=$('savSante').innerHTML;
          return [$('savSante').hidden,/opérations/.test(h),/il y a 40 jours/.test(h),/class="warn"/.test(h),/2 sauvegardes automatiques/.test(h)]})()""", autonome=True)[0]
        self.assertEqual(r, [False, True, True, True, True])

    def test_copie_du_mois_dans_documents(self):
        # 11/12 : APK, une copie par mois (la première écriture du mois) dans Documents/Daftar/sauvegardes, 12 gardées
        r = page("""(async()=>{const FS={};const F={writeFile:async o=>{FS[o.path]={data:o.data}},
            readdir:async o=>({files:Object.keys(FS).filter(p=>p.startsWith(o.path+'/')&&!p.slice(o.path.length+1).includes('/')).map(p=>({name:p.slice(o.path.length+1)}))}),
            deleteFile:async o=>{delete FS[o.path]}};
          window.Capacitor={isNativePlatform:()=>true,Plugins:{Filesystem:F}};
          for(let i=1;i<=12;i++)FS['Daftar/sauvegardes/daftar-mois-2025-'+String(i).padStart(2,'0')+'.json']={data:'{}'};
          LOC.donnees=JSON.parse(JSON.stringify(__D__));await ecrireCopieHors();const m='Daftar/sauvegardes/daftar-mois-'+iso(new Date()).slice(0,7)+'.json',ecrit=FS[m].data.length>100;
          FS[m].data='garde';await ecrireCopieHors();const n=Object.keys(FS).filter(p=>/daftar-mois-/.test(p)).length;delete window.Capacitor;
          return [ecrit,FS[m].data,n,!FS['Daftar/sauvegardes/daftar-mois-2025-01.json'],!!lsGet('daftar-copie-mois')]})()""", autonome=True)[0]
        self.assertEqual(r, [True, "garde", 12, True, True])

    def test_icones_des_biens_et_evenements(self):
        # 05/12 : icône selon le type d'engin, puis le nom ou la sorte (maison, terrain), sinon maison / patrimoine ;
        # chaque type d'événement a la sienne, et chaque icône existe dans la page
        r = page("[iconeBien({maison:true,nom:'Terrain Ali'}),iconeBien({maison:true,nom:'Grande House 1'}),iconeBien({vehicule:true,engin:'moto',nom:'Yamaha'}),"
                 "iconeBien({vehicule:true,engin:'voiture'}),iconeBien({nom:'Champ',sorte:''}),iconeBien({nom:'Or'}),iconeBien({maison:true,nom:'Domaine'}),"
                 "Object.keys(TYPES_EVT).every(t=>ICONES_EVT[t]),[...Object.values(ICONES_EVT),...Object.values(ICONES_ENGIN),'i-terrain','i-house','i-patrimoine']]")[0]
        self.assertEqual(r[:8], ["i-terrain", "i-house", "i-moto", "i-car", "i-terrain", "i-patrimoine", "i-house", True])
        html = lire_app("index.html")
        for ic in r[8]:
            self.assertIn('<symbol id="%s"' % ic, html)
        # toute icône appelée par les scripts de la page (icn('i-…'), icnB('i-…')) existe (07/12 : icônes des rubriques d'un projet)
        import re
        for f in re.findall(r'<script src="([\w-]+\.js)"', html):   # tous les scripts de la page (sauvegarde.js depuis le 11/12)
            src = lire_app(f)
            for ic in set(re.findall(r"icnB?\('(i-[\w-]+)'", src)):
                self.assertIn('<symbol id="%s"' % ic, html, "%s : %s" % (f, ic))

    def test_taux_d_epargne(self):
        # réel : entrées et dépenses courantes ET exceptionnelles ; prévisionnel (mois en cours) : courant seulement, dépenses
        # restantes estimées à la moyenne par jour des 12 derniers mois (le 01/12/2026, le rythme d'un seul jour donnait −326,7 %)
        r = page("(()=>{const it=monthItemsC(2026,9),f=flux(it),E=epargneMois(2026,9,it,f.dep,false,31,31);"
                 "const H=depJourHist(2026,10),M=moisPrecedents(2026,10,12);"
                 "const cur=monthItemsC(2026,10).filter(e=>e.date<='2026-11-01'),fc=flux(cur),P=epargneMois(2026,10,cur,fc.dep,true,1,30,1),RH=revMoisHist(2026,10),"
                 "R=Math.max(sumF(cur.filter(perso),revCour),RH.mensuel);"
                 "return [E.te,(f.ent+f.entX-f.dep-f.exc)/(f.ent+f.entX),H.n,M.length,P.tp,(R-(fc.dep+H.parJour*29))/R,RH.n]})()")[0]
        self.assertEqual(r[6], r[3])   # version symétrique : revenus et dépenses sur les mêmes mois
        self.assertAlmostEqual(r[0], r[1])
        self.assertEqual(r[2], r[3])
        self.assertAlmostEqual(r[4], r[5])

    def test_mois_en_cours_meme_vide(self):
        """01/01 : décembre restait affiché en janvier, à l'ouverture (mois encore vide) et par « Mes finances »."""
        r = page("""(async()=>{const J=new Date(),c0=[J.getFullYear(),J.getMonth()],C=()=>[cur.y,cur.m];const r=[];
            D.operations=D.operations.filter(e=>e.date<'2026-11-01');ready=false;cur={y:c0[0],m:c0[1]};await charger();r.push(C().join()===c0.join());
            cur={y:2025,m:3};view='biens';$('aFin').onclick();r.push(C().join()===c0.join(),view,monthItems(cur.y,cur.m).length,
              /NaN|undefined|Infinity/.test($('hero').innerHTML));return r})()""".replace("D.operations", "__D__.operations"))[0]
        self.assertEqual(r, [True, True, "mois", 0, False])

    def test_mediane_des_depenses_par_jour(self):
        # prévisionnel : dépense courante par jour = médiane des 12 mois précédents (01/12), recalculée ici en Python
        import calendar
        d = demo()
        taux = []
        for k in range(1, 13):
            y, m = (2026, 10 - k) if 10 - k >= 0 else (2025, 22 - k)
            pre = "%d-%02d" % (y, m + 1)
            t = sum(o["montant"] for o in d["operations"] if o["date"].startswith(pre) and o["nature"] == "depense" and not o.get("evenement")
                    and o["compte"] not in {c["id"] for c in d["parametres"]["comptes"] if c.get("type") == "tiers"})
            taux.append(t / calendar.monthrange(y, m + 1)[1])
        taux.sort()
        H, debut = page("depJourHist(2026,10)", "DEBUT_SUIVI")
        self.assertLess(debut, "2025-11-01")   # les 12 mois sont entièrement suivis
        self.assertEqual(H["n"], 12)
        self.assertAlmostEqual(H["parJour"], (taux[5] + taux[6]) / 2)

    def test_vente_d_un_bien(self):
        # vente (01/12) : bien hors patrimoine, reste dû = créance sur l'acheteur, encaissements « cession » hors revenus
        r = page("(()=>{const b=BIENS.find(x=>!x.vehicule&&!x.maison)||BIENS[0],c=etatBien(b).cout,f0=flux(all);"
                 "b.vente={date:'2026-11-01',prix:c+500000,acheteur:'Moussa',echeance:'2027-03-01'};"
                 "all.push(norm({id:'v1',date:'2026-11-01',montant:200000,libelle:'vente',nature:'cession',bien:b.id,compte:'especes'}));"
                 "const s=etatBien(b),cr=creances().find(x=>x.key==='vente:'+b.id),f1=flux(all);all.pop();delete b.vente;"
                 "return [s.valeur,s.vente.pv,s.vente.reste,cr&&cr.reste,cr&&cr.filtre===('b:'+b.id),f1.ces-f0.ces,f1.ent===f0.ent,f1.net-f0.net,effet(norm({nature:'cession',montant:5,compte:'especes'}),'especes')]})()")[0]
        valeur, gain, reste, reste_cr, filtre, ces, ent_inchangee, net, effet = r
        self.assertEqual((valeur, gain), (0, 500000))            # vendu : hors patrimoine ; gain = prix − coût de revient
        self.assertGreater(reste, 0)
        self.assertEqual(reste, reste_cr)                         # reste dû = créance sur l'acheteur (On vous doit)
        self.assertEqual((filtre, ces, ent_inchangee, net, effet), (True, 200000, True, 200000, 5))

    def test_dettes(self):
        # dettes (02/12) : emprunt reçu = entrée sur le compte, ni revenu ; patrimoine net inchangé (compte + / dette −) ;
        # remboursement (« paiement ») : sortie, ni dépense ; achat à crédit : rien ne bouge, patrimoine net en moins ;
        # son paiement est une dépense du poste ; reconnaissance des notes
        r = page("(()=>{const P0=patrimoine(),s0=etatCompte(CPT.especes).solde,f0=flux(all);"
                 "all.push(norm({id:'emp1',date:'2026-11-20',montant:200000,libelle:'emprunt Ali',nature:'dette',personne:'Ali',recu:true,compte:'especes'}));"
                 "const P1=patrimoine(),s1=etatCompte(CPT.especes).solde,f1=flux(all);"
                 "all.push(norm({id:'pa1',date:'2026-11-21',montant:50000,libelle:'remb',nature:'paiement',dette:'emp1',compte:'especes'}));"
                 "const P2=patrimoine(),f2=flux(all),D=dettes().find(x=>x.id==='emp1');"
                 "all.push(norm({id:'cr1',date:'2026-11-21',montant:90000,libelle:'frigo',nature:'dette',personne:'Boutique',categorie:'alimentation',compte:'especes'}));"
                 "const P3=patrimoine(),s3=etatCompte(CPT.especes).solde,f3=flux(all);"
                 "all.push(norm({id:'dp1',date:'2026-11-22',montant:90000,libelle:'paiement frigo',nature:'depense',categorie:'alimentation',dette:'cr1',compte:'especes'}));"
                 "const P4=patrimoine(),f4=flux(all),D2=dettes().find(x=>x.id==='cr1');all.splice(-4);"
                 "return [s1-s0,P1.net-P0.net,P1.det,f1.ent+f1.entX-f0.ent-f0.entX,f1.net-f0.net,D.reste,P2.det,f2.dep-f0.dep,f2.net-f1.net,"
                 "s3-s0,P3.net-P2.net,f3.net-f2.net,f4.dep-f3.dep,D2.reste,P4.net-P3.net,"
                 "guessOp('dette 150000 boutique Halima frigo').nature,guessOp('emprunt 200000 Ali').recu,guessOp('crédit Airtel 1000').nature,guessOp('remboursement emprunt Ali').nature]})()")[0]
        self.assertEqual(r[:9], [200000, 0, 200000, 0, 200000, 150000, 150000, 0, -50000])
        self.assertEqual(r[9:15], [150000, -90000, 0, 90000, 0, 0])
        self.assertEqual(r[15:], ["dette", True, "depense", "remboursement"])

    def test_paiements_partiels(self):
        # cohérence des versements partiels (02/12) : un remboursement s'impute aux prêts les plus anciens ; un ancien prêt soldé
        # ne met pas en retard un nouveau prêt (échéance et « depuis » = prêts encore dus) ; patrimoine net inchangé par un
        # versement ; dette payée en plusieurs fois
        r = page("(()=>{const P=x=>all.push(norm({cree:'2026-01-01T00:00:00Z',compte:'especes',...x})),n0=all.length,net0=patrimoine().net;"
                 "P({id:'pA',date:'2025-01-01',montant:100000,libelle:'prêt Moussa',nature:'pret',personne:'Moussa',echeance:'2025-01-31'});"
                 "P({id:'rA',date:'2025-02-01',montant:100000,libelle:'remb Moussa',nature:'remboursement',personne:'Moussa'});"
                 "P({id:'pB',date:'2026-06-01',montant:50000,libelle:'prêt Moussa',nature:'pret',personne:'Moussa',echeance:'2027-06-30'});"
                 "const c1=creances().find(x=>x.key==='moussa');"
                 "P({id:'rB',date:'2026-07-01',montant:30000,libelle:'remb Moussa',nature:'remboursement',personne:'Moussa'});"
                 "const c2=creances().find(x=>x.key==='moussa'),net2=patrimoine().net;"
                 "P({id:'d1',date:'2026-05-01',montant:90000,libelle:'frigo',nature:'dette',personne:'Boutique',categorie:'alimentation'});"
                 "P({id:'q1',date:'2026-06-01',montant:40000,libelle:'paiement frigo',nature:'depense',categorie:'alimentation',dette:'d1'});"
                 "const d1=dettes().find(x=>x.id==='d1');"
                 "P({id:'q2',date:'2026-07-01',montant:50000,libelle:'paiement frigo',nature:'depense',categorie:'alimentation',dette:'d1'});"
                 "const d2=dettes().find(x=>x.id==='d1'),net3=patrimoine().net;all.splice(n0);"
                 "return [c1.reste,c1.retard,c1.echeance,c1.premier,c2.reste,c2.premier,net2-net0,d1.reste,d1.paye,d2.reste,net3-net2,"
                 "creditDe(norm({nature:'pret',personne:'moussa'}))===null]})()")[0]
        self.assertEqual(r, [50000, False, "2027-06-30", "2026-06-01", 20000, "2026-06-01", 0, 50000, 40000, 0, -90000, True])

    def test_mot_cle_le_plus_long(self):
        # règle du 03/12 : le mot-clé trouvé le plus long l'emporte ; à égalité, l'ordre des postes ; libellé exact d'abord
        L = "[{id:'aides',mots:['don','aide']},{id:'tel',mots:['données','forfait']},{id:'foyer',mots:['sucre','halima']},{id:'bureau',mots:['bureau']},{id:'autre',mots:[]}]"
        r = page(f"(()=>{{const L={L};return ['Données mobile','sucre bureau','forfait net halima','don mosquée','aide forfait','rien','halima'].map(x=>guessCat(x,L))}})()")[0]
        self.assertEqual(r, ["tel", "bureau", "tel", "aides", "tel", "autre", "foyer"])

    def test_compte_en_devise(self):
        # devise d'un compte (04/12) : relevé et montants dans la devise ; solde en FCFA = solde en devise × taux actuel ;
        # virement FCFA → USD : montant reçu en USD ; opération sans montant en devise convertie au taux actuel
        r = page("(()=>{const t=devInfo('USD').taux,P0=patrimoine().liq;setComptes(COMPTES.concat([{id:'usd',nom:'Dollars',type:'especes',devise:'USD',mots:[],releves:[{date:'2026-11-01',solde:100}]}]));"
                 "const n0=all.length,P=x=>all.push(norm({cree:'2026-11-02T00:00:00Z',compte:'usd',...x}));"
                 "P({id:'u1',date:'2026-11-02',montant:Math.round(20*t),montant_devise:20,libelle:'repas',nature:'depense',categorie:'repas'});"
                 "P({id:'u2',date:'2026-11-03',montant:30000,montant_vers:50,libelle:'change',nature:'virement',compte:'especes',vers:'usd'});"
                 "P({id:'u3',date:'2026-11-04',montant:Math.round(10*t),libelle:'taxi',nature:'depense',categorie:'transport'});"
                 "const s=etatCompte(CPT.usd),liq=patrimoine().liq;all.splice(n0);setComptes(COMPTES.filter(c=>c.id!=='usd'));"
                 "return [s.dev,s.soldeDev,s.solde===Math.round(120*t),liq-P0===Math.round(120*t)-30000,fmtDev(120,'USD')]})()")[0]
        self.assertEqual(r[:4], ["USD", 120, True, True])
        self.assertIn("120", r[4])

    def test_coller_devise_et_litres(self):
        # Coller une liste (05/12) : marque de devise ($, €, USD) → montant converti au taux ; compte en devise → montant en
        # devise gardé ; plein de carburant sans litres → litres = montant ÷ prix du litre (700 par défaut)
        r = page("(()=>{const t=devInfo('USD').taux,te=devInfo('EUR').taux;setComptes(COMPTES.concat([{id:'usd',nom:'Dollars',type:'especes',devise:'USD',mots:['dollars'],releves:[]}]));"
                 "const L=parseList('20$ taxi\\n15 EUR repas\\n12,5 taxi dollars\\n7000 carburant','2026-11-20','');"
                 "const X=parseList('-30 courses\\n(250)','2026-11-21','usd');setComptes(COMPTES.filter(c=>c.id!=='usd'));"
                 "return [L[0].devise,L[0].montant===Math.round(20*t),L[0].montant_devise,L[1].montant===Math.round(15*te),L[2].compte,L[2].montant_devise,"
                 "L[3].vehicule?L[3].quantite:'pas engin',X[0].devise,X[0].montant_devise,X[0].montant===Math.round(30*t),X[1].solde]})()")[0]
        self.assertEqual(r[0], "USD")
        self.assertTrue(r[1]); self.assertEqual(r[2], 0)            # $ sur Espèces (FCFA) : converti, pas de montant en devise
        self.assertTrue(r[3])
        self.assertEqual((r[4], r[5]), ("usd", 12.5))                # « dollars » = le compte Dollars, en dollars
        self.assertEqual(r[6], 10)                                   # 7 000 F ÷ 700 F/L
        self.assertEqual((r[7], r[8], r[9], r[10]), ("USD", 30, True, 250))

    def test_perte_et_somme_en_suspens(self):
        # 31/12, demande de l'utilisateur : une perte sort du compte sans être une dépense ; une somme en suspens n'est ni une
        # entrée ni une sortie tant qu'elle n'est pas régularisée
        r = page("""(()=>{const D='2026-11-25',c='banque',v='especes';let n=0;const base=all.slice(),S=()=>({b:etatCompte(CPT[c]).solde,e:etatCompte(CPT[v]).solde,p:patrimoine().net});
          const s0=S(),f0=flux(all),op=o=>norm({id:'t'+(++n),date:D,montant:1000,libelle:'x',compte:c,cree:D+'T23:59:59Z',...o});
          const essai=(...L)=>{all=base.concat(L.map(op));const s=S(),f=flux(all);const r={b:s.b-s0.b,e:s.e-s0.e,p:s.p-s0.p,net:f.net-f0.net,dep:f.dep-f0.dep,ent:f.ent+f.entX-f0.ent-f0.entX,per:f.per-f0.per,cour:f.cour-f0.cour};all=base;return r};
          const id='s1',sus=(o={})=>({id,nature:'suspens',...o});
          return {perte:essai({nature:'perte',motif:'vol'}),debit:essai(sus()),attendu:essai(sus({attendu:true})),
            rendue:essai(sus(),{nature:'regularisation',suspens:id}),partie:essai(sus(),{nature:'regularisation',suspens:id,montant:400}),
            depense:essai(sus(),{nature:'depense',categorie:'autre',suspens:id}),virement:essai(sus(),{nature:'virement',vers:v,suspens:id}),
            perdue:essai(sus(),{nature:'perte',suspens:id}),recue:essai(sus({attendu:true}),{nature:'revenu',cat_revenu:'salaire',suspens:id}),
            annulee:essai(sus({attendu:true}),{nature:'regularisation',suspens:id,attendu:true})}})()""")[0]
        def cas(nom, **attendu):
            with self.subTest(cas=nom):
                self.assertEqual(r[nom], {**dict(b=0, e=0, p=0, net=0, dep=0, ent=0, per=0, cour=0), **attendu})
        cas("perte", b=-1000, p=-1000, net=-1000, per=1000)
        cas("debit", b=-1000)
        cas("attendu")
        cas("rendue")
        cas("partie", b=-600)
        cas("depense", b=-1000, p=-1000, net=-1000, dep=1000, cour=-1000)
        cas("virement", b=-1000, e=1000)
        cas("perdue", b=-1000, p=-1000, net=-1000, per=1000)
        cas("recue", b=1000, p=1000, net=1000, ent=1000, cour=1000)
        cas("annulee")

    def test_reconnaissance_perte_et_suspens(self):
        r = page("""['perte marché','argent volé','erreur de comptage','billet perdu','retrait en suspens','salaire en suspens','volets maison','billet avion vol Paris','retrait banque']
          .map(l=>{const g=guessOp(l);return [g.nature,g.motif||'',!!g.attendu]})""")[0]
        self.assertEqual(r[:6], [["perte", "autre", False], ["perte", "vol", False], ["perte", "comptage", False], ["perte", "perdu", False],
                                 ["suspens", "", False], ["suspens", "", True]])
        self.assertNotIn("perte", [x[0] for x in r[6:]])

    def test_lien_d_une_regularisation_garde(self):
        # docOp (enregistrement, annulation, corbeille) garde le lien, le motif et la situation
        r = page("""[{nature:'perte',motif:'vol'},{nature:'suspens',attendu:true},{nature:'virement',vers:'especes',suspens:'s1'},{nature:'pret',personne:'Ali',suspens:'s1'}]
          .map(o=>{const d=docOp(norm({id:'a',date:'2026-11-25',montant:5,libelle:'x',compte:'banque',...o}));return [d.motif||'',!!d.attendu,d.suspens||'']})""")[0]
        self.assertEqual(r, [["vol", False, ""], ["", True, ""], ["", False, "s1"], ["", False, ""]])

    def test_natures_identiques_au_serveur(self):
        # revue du 05/12 : la page (NAT), le serveur et le moteur autonome connaissent les mêmes natures d'opération
        import importlib.util
        spec = importlib.util.spec_from_file_location("serveur_nat", os.path.join(RACINE, "serveur.py"))
        srv = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(srv)
        self.assertEqual(sorted(page("Object.keys(NAT)")[0]), sorted(srv.NATURES))
        self.assertEqual(sorted(page("Object.keys(TYPES_EVT)")[0]), sorted(srv.TYPES_EVENEMENT))

    def test_remboursement_hors_entrees_courantes(self):
        # règle du 05/12 : un remboursement de prêt n'est pas une entrée courante (ni solde du mois, ni taux d'épargne), mais
        # il entre sur le compte (net, solde du compte)
        r = page("(()=>{const it=monthItemsC(2026,9),f0=flux(it),e0=entreesEpargne(it);"
                 "const x=norm({id:'rb9',date:'2026-10-15',montant:50000,libelle:'remb Ali',nature:'remboursement',personne:'Ali',compte:'especes'});"
                 "const f1=flux(it.concat([x])),e1=entreesEpargne(it.concat([x]));return [f1.ent-f0.ent,f1.cour-f0.cour,f1.net-f0.net,f1.rem-f0.rem,e1.rev-e0.rev]})()")[0]
        self.assertEqual(r, [0, 0, 50000, 50000, 0])

    def test_formulaire_sans_champ_en_commentaire(self):
        # 28/11 → 01/12 : un commentaire « // … » suivi, sur la même ligne, de cat_revenu, ponctuel, mois, evenement, tiers
        # les retirait de toute opération enregistrée par le formulaire. Chaque champ lu doit être hors commentaire.
        with open(os.path.join(RACINE, "app", "saisie.js"), encoding="utf-8") as f:
            lignes = f.read().splitlines()
        for champ in ("cat_revenu:$('fCatR')", "ponctuel:ponct", "mois:$('wMoisR')", "evenement:$('wEvt')", "achat:!$('wAchat')"):
            ligne = next((l for l in lignes if champ in l), None)
            self.assertIsNotNone(ligne, champ)
            self.assertNotIn("//", ligne.split(champ)[0], "champ en commentaire : " + champ)

    def test_foyer_pour_qui(self):
        # reconnaissance du prénom, règle par défaut (poste Foyer = commun), partage à parts égales
        # « pour » du poste : Foyer → commun du foyer 1 ; Repas → moi ; Santé (sans réglage) → personne en particulier
        g, deux, defaut, moi, poste, choisi = page("guessOp('15000 pharmacie adam')", "guessOp('rentrée adam zara').pour",
                                                   "pourDe({nature:'depense',categorie:'alimentation'})", "pourDe({nature:'depense',categorie:'repas'})",
                                                   "pourDe({nature:'depense',categorie:'sante'})", "pourDe({nature:'depense',categorie:'sante',pour:['moi']})")
        self.assertEqual((g["categorie"], g["pour"]), ("sante", ["adam"]))
        self.assertEqual(deux, ["adam", "zara"])
        self.assertEqual(defaut, ["foyer1"])
        self.assertEqual(moi, ["moi"])
        self.assertEqual(poste, [])
        self.assertEqual(choisi, ["moi"])
        # décoché (« aucun ») : faite ailleurs, même pour un poste réglé « moi »
        self.assertEqual(page("pourDe({nature:'depense',categorie:'repas',pour:['aucun']})"), [[]])
        # libellé : tous les enfants d'un foyer → « tous les enfants (Foyer 1) », sinon les prénoms
        self.assertEqual(page("libellePour(['zara','adam'])", "libellePour(['halima','adam'])", "libellePour(['foyer1'])"),
                         ["tous les enfants (Foyer 1)", "Halima, Adam", "Foyer 1 (commun)"])
        d = demo()
        ops = [o for o in d["operations"] if o["date"].startswith("2026") and o["nature"] == "depense" and o["date"] >= d["parametres"]["debut_suivi"]]
        parts = page("(()=>{const r=partsPour(yearItems(2026).filter(e=>!DEBUT_SUIVI||e.date>=DEBUT_SUIVI));return Object.fromEntries(Object.entries(r).map(([k,v])=>[k,Math.round(v.tot)]))})()")[0]
        attendu = {}
        for o in ops:
            regle = {x["id"]: x.get("pour", "") for x in d["parametres"]["postes"]}.get(o["categorie"], "")
            p = o.get("pour") or {"foyer": ["foyer1"], "moi": ["moi"], "general": []}.get(regle, ["_hors"])
            for k in p:
                attendu[k] = attendu.get(k, 0) + o["montant"] / len(p)
        self.assertEqual(parts, {k: round(v) for k, v in attendu.items()})
        # dépenses générales (voiture, loyer, aides) : absentes de la répartition par personne
        generales = {x["id"] for x in d["parametres"]["postes"] if x.get("pour") == "general"}
        self.assertEqual(sum(parts.values()), sum(o["montant"] for o in ops if o.get("pour") or o["categorie"] not in generales))
        self.assertTrue(generales >= {"voiture", "loyer", "aides"})

    def test_membres_dans_le_journal_d_un_poste(self):
        # « Dépenses par poste » › Foyer : chaque membre avec son coût, le commun réparti à parts égales ; rien sans filtre de poste
        foy, sante, sans = page("(view='mois',filtre='k:alimentation',render(),$('jFoy').hidden?null:$('jFoy').innerHTML)",
                                "(filtre='k:sante',render(),$('jFoy').innerHTML)", "(filtre='',render(),$('jFoy').hidden)")
        self.assertIn("Par membre du foyer", foy)
        for nom in ("Halima", "Adam", "Zara"):
            self.assertIn(nom, foy)
            self.assertIn(nom, sante)
        self.assertIn("par membre", foy)
        self.assertIn("du commun", foy)
        self.assertTrue(sans)

    def test_part_de_chaque_membre_du_foyer(self):
        # le commun d'un foyer, vos dépenses comprises (24/12, « tout mis en commun »), est réparti à parts égales entre ses
        # membres et Moi (un seul foyer : Moi pèse comme un membre) ; rien ne se perd ; évolution par ligne
        r = page("(()=>{const P=partsPour(yearItems(2026).filter(e=>!DEBUT_SUIVI||e.date>=DEBUT_SUIVI)),M=partsMembres(P),f=FOYERS[0],n=f.membres.length;"
                 "return {n,commun:(P[f.id]||{tot:0}).tot,propres:f.membres.map(m=>(P[m.id]||{tot:0}).tot),"
                 "parts:f.membres.map(m=>[M[m.id].propre,M[m.id].commun,M[m.id].tot]),"
                 "cats:f.membres.map(m=>Object.values(M[m.id].cats).reduce((a,v)=>a+v,0)),moi:M.moi.tot,moiP:(P.moi||{tot:0}).tot,moiC:M['moi:'+f.id].commun}})()",
                 "[evolution(120,100),evolution(80,100),evolution(5,0)]")
        x, evo = r
        self.assertGreater(x["n"], 1)
        self.assertGreater(x["commun"], 0)
        for (propre, commun, tot), p0, c in zip(x["parts"], x["propres"], x["cats"]):
            self.assertAlmostEqual(propre, p0)
            self.assertAlmostEqual(commun, (x["commun"] + x["moiP"]) / (x["n"] + 1))
            self.assertAlmostEqual(tot, p0 + (x["commun"] + x["moiP"]) / (x["n"] + 1))
            self.assertAlmostEqual(c, tot)
        self.assertAlmostEqual(sum(t for _, _, t in x["parts"]) + x["moiC"], sum(x["propres"]) + x["commun"] + x["moiP"])
        self.assertAlmostEqual(x["moi"], x["moiP"])
        self.assertAlmostEqual(evo[0], 0.2)
        self.assertAlmostEqual(evo[1], -0.2)
        self.assertIsNone(evo[2])

    def test_patrimoine(self):
        p, liq, biens = page("patrimoine()", "MES().reduce((s,c)=>s+etatCompte(c).solde,0)", "BIENS.map(b=>etatBien(b).valeur)")
        self.assertEqual(p["liq"], liq)
        self.assertEqual(p["biens"], sum(biens))
        d = demo()
        prete, rendu = {}, {}
        for o in d["operations"]:
            if o["nature"] == "pret":
                prete[o["personne"].lower()] = prete.get(o["personne"].lower(), 0) + o["montant"]
            elif o["nature"] == "remboursement":
                rendu[o["personne"].lower()] = rendu.get(o["personne"].lower(), 0) + o["montant"]
        self.assertEqual(p["cre"], sum(max(0, v - rendu.get(k, 0)) for k, v in prete.items()))
        self.assertEqual(p["net"], p["liq"] + p["biens"] + p["cre"] + p["sus"])

    def test_niveaux_des_jours(self):
        s = page("seuilsJour()")[0]
        self.assertAlmostEqual(s["bas"], s["min"] + (s["max"] - s["min"]) / 3)
        self.assertAlmostEqual(s["haut"], s["min"] + 2 * (s["max"] - s["min"]) / 3)
        self.assertTrue(s["bas"] <= s["milieu"] <= s["haut"])


if __name__ == "__main__":
    unittest.main()
