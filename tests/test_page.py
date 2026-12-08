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


def page(*expressions, autonome=False):
    """Évalue des expressions JS dans la page chargée avec la démo ; rend leurs valeurs (NaN → "NaN").
    autonome : version téléphone / lien web (données dans l'appareil)."""
    sortie = subprocess.run(["node", os.path.join(RACINE, "tests", "page.js"), "demo", JOUR] + (["autonome"] if autonome else []),
                            input=json.dumps([{"expr": e} for e in expressions]), capture_output=True, text=True)
    if sortie.returncode:
        raise AssertionError("tests/page.js a échoué :\n" + sortie.stderr[-3000:])
    res = json.loads(sortie.stdout)
    for e, r in zip(expressions, res):
        if "erreur" in r:
            raise AssertionError("%s → erreur JS : %s" % (e, r["erreur"]))
    return [r["ok"] for r in res]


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
        attendu = {"gasoil groupe": ("foyer", "groupe", "carburant"), "vidange huile moto": ("transport", "yamaha", "entretien"),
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
            ["2026-11-02", 10000, "riz", "depense", "foyer", 0, 0],
            ["2026-11-02", 5000, "pain", "depense", "foyer", 0, 0],            # la date vaut pour les lignes suivantes
            ["2026-11-02", 50000, "retrait banque", "virement", "", 0, 0],
            ["2026-11-02", 25000, "essence corolla", "depense", "voiture", 110882, 35.7],
            ["2026-11-02", 3000, "savon", "depense", "foyer", 0, 0],           # nom de mois final ignoré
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
        # Foyer est partagé avec le groupe électrogène : liste visible, « aucun engin » choisi
        self.assertEqual(self.champs("riz", "foyer"), [False, False, ""])

    def test_poste_partage_engin_cite(self):
        self.assertEqual(self.champs("gasoil groupe", "foyer"), [False, False, "groupe"])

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

    SENS = {"depense": -1, "revenu": 1, "pret": -1, "remboursement": 1, "investissement": -1}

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
                 "const pc=pjCartes(b,true),seul={...b,projets:[b.projets[0]]};BIEN[b.id]=seul;resetForm();$('fNat').value='investissement';$('fBien').value=b.id;majChamps();"
                 "const vis1=!$('wProjet').hidden,v1=$('fProjet').value,cvis=$('wContrat').hidden;BIEN[b.id]=b;resetForm();carteProjet=null;"
                 "const sans=enProjet({nature:'investissement',bien:b.id},b,'construction');"
                 "return [C.map(x=>[x.c.id,x.c.montant,x.paye,x.reste]),P.dep,P.ops.length,/reste <span title=.180.000/.test(resumeProjetTxt(P)),(h.match(/data-pjc=/g)||[]).length,"
                 "(h.match(/data-pjop=/g)||[]).length,h.includes('cumul 240'),h.includes('Maçon Adam Issa'),lib,pv,cv,ch.includes('60'),d.contrat,cite,pc.includes(k),vis1,v1,cvis,sans]})()")[0]
        self.assertEqual(r[0], [["macon", 180000, 120000, 60000], ["menuisier", 120000, 0, 120000]])
        self.assertEqual(r[1:], [240000, 3, True, 2, 3, True, True, "tranche 3 Maçon Adam Issa", "chambre", "macon", True, "menuisier", "menuisier",
                                 True, True, "", True, False])

    def test_icones_des_biens_et_evenements(self):
        # 05/12 : icône selon le type d'engin, puis le nom ou la sorte (maison, terrain), sinon maison / patrimoine ;
        # chaque type d'événement a la sienne, et chaque icône existe dans la page
        r = page("[iconeBien({maison:true,nom:'Terrain Ali'}),iconeBien({maison:true,nom:'Grande House 1'}),iconeBien({vehicule:true,engin:'moto',nom:'Yamaha'}),"
                 "iconeBien({vehicule:true,engin:'voiture'}),iconeBien({nom:'Champ',sorte:''}),iconeBien({nom:'Or'}),iconeBien({maison:true,nom:'Domaine'}),"
                 "Object.keys(TYPES_EVT).every(t=>ICONES_EVT[t]),[...Object.values(ICONES_EVT),...Object.values(ICONES_ENGIN),'i-terrain','i-house','i-patrimoine']]")[0]
        self.assertEqual(r[:8], ["i-terrain", "i-house", "i-moto", "i-car", "i-terrain", "i-patrimoine", "i-house", True])
        html = open(os.path.join(RACINE, "app", "index.html"), encoding="utf-8").read()
        for ic in r[8]:
            self.assertIn('<symbol id="%s"' % ic, html)
        # toute icône appelée par les scripts de la page (icn('i-…'), icnB('i-…')) existe (07/12 : icônes des rubriques d'un projet)
        import re
        for f in ("noyau.js", "vues.js", "saisie.js", "stats.js", "reglages.js", "demarrage.js"):
            src = open(os.path.join(RACINE, "app", f), encoding="utf-8").read()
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
                 "all.push(norm({id:'cr1',date:'2026-11-21',montant:90000,libelle:'frigo',nature:'dette',personne:'Boutique',categorie:'foyer',compte:'especes'}));"
                 "const P3=patrimoine(),s3=etatCompte(CPT.especes).solde,f3=flux(all);"
                 "all.push(norm({id:'dp1',date:'2026-11-22',montant:90000,libelle:'paiement frigo',nature:'depense',categorie:'foyer',dette:'cr1',compte:'especes'}));"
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
                 "P({id:'d1',date:'2026-05-01',montant:90000,libelle:'frigo',nature:'dette',personne:'Boutique',categorie:'foyer'});"
                 "P({id:'q1',date:'2026-06-01',montant:40000,libelle:'paiement frigo',nature:'depense',categorie:'foyer',dette:'d1'});"
                 "const d1=dettes().find(x=>x.id==='d1');"
                 "P({id:'q2',date:'2026-07-01',montant:50000,libelle:'paiement frigo',nature:'depense',categorie:'foyer',dette:'d1'});"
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
                                                   "pourDe({nature:'depense',categorie:'foyer'})", "pourDe({nature:'depense',categorie:'repas'})",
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
        self.assertEqual(p["net"], p["liq"] + p["biens"] + p["cre"])

    def test_niveaux_des_jours(self):
        s = page("seuilsJour()")[0]
        self.assertAlmostEqual(s["bas"], s["min"] + (s["max"] - s["min"]) / 3)
        self.assertAlmostEqual(s["haut"], s["min"] + 2 * (s["max"] - s["min"]) / 3)
        self.assertTrue(s["bas"] <= s["milieu"] <= s["haut"])


if __name__ == "__main__":
    unittest.main()
