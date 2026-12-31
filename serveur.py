#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Daftar — suivi financier et carnet du véhicule, serveur local.

Un seul journal d'opérations : dépenses, revenus, virements entre comptes,
prêts accordés et remboursements, investissements dans les biens.

Lance une petite application web sur http://localhost:8780 et enregistre
les données dans donnees/carnet.json (sauvegarde automatique chaque jour
dans donnees/sauvegardes/).

Utilisation :
    python3 serveur.py                  # localhost uniquement, ouvre le navigateur
    python3 serveur.py --reseau         # accessible aussi depuis le téléphone (même Wi-Fi), avec clé d'accès
    python3 serveur.py --port 9000      # autre port
    python3 serveur.py --sans-navigateur

Aucune dépendance : bibliothèque standard Python 3.8+.
"""
import argparse
import gzip
import datetime as dt
import hmac
import ipaddress
import json
import os
import queue
import re
import secrets
import shutil
import signal
import socket
import sys
import threading
import time
import math
import uuid
import webbrowser
from http.cookies import SimpleCookie
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse, quote



def lire_version():
    """Numéro et nom de la version, lus dans app/version.js (seul endroit où ils sont écrits)."""
    try:
        with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "app", "version.js"), encoding="utf-8") as f:
            t = f.read()
        return (re.search(r"numero:\s*'([^']+)'", t).group(1), re.search(r"nom:\s*'([^']*)'", t).group(1))
    except (OSError, AttributeError):
        return ("?", "")


VERSION, VERSION_NOM = lire_version()
RACINE = os.path.dirname(os.path.abspath(__file__))
APP = os.path.join(RACINE, "app")
DONNEES = os.path.join(RACINE, "donnees")
FICHIER = os.path.join(DONNEES, "carnet.json")
SAUVEGARDES = os.path.join(DONNEES, "sauvegardes")
GARDER_SAUVEGARDES = 60

APP_ID = "appya"


def lire_regles():
    """Règles métier communes avec app/moteur.js (11/12) : le JSON de app/regles.js, de l'accolade qui suit « DAFTAR_REGLES = »
    à la dernière accolade fermante du fichier."""
    with open(os.path.join(APP, "regles.js"), encoding="utf-8") as f:
        t = f.read()
    return json.loads(t[t.index("{", t.index("DAFTAR_REGLES =")):t.rindex("}") + 1])


REGLES = lire_regles()

# Postes par défaut (l'ordre compte : le premier poste dont un mot-clé apparaît dans le libellé l'emporte).
# Modifiables depuis l'application : onglet « Postes et libellés ».
POSTES_DEFAUT = REGLES["postes_defaut"]   # app/regles.js
RE_ID = re.compile(r"^[a-z0-9_-]{1,40}$")
RE_COULEUR = re.compile(r"^#[0-9a-fA-F]{6}$")


def ids_postes(d):
    return {x["id"] for x in d.get("parametres", {}).get("postes", [])} or {x["id"] for x in POSTES_DEFAUT}


# ---------------------------------------------------------------- modèle : journal d'opérations
# Chaque ligne est une opération de montant positif ; sa « nature » dit dans quel sens l'argent va.
#   depense         sort de « compte »                       (dépense courante, classée par poste)
#   revenu          entre sur « compte »                      (salaire, prime, intérêts…)
#   virement        sort de « compte », entre sur « vers »   (retrait = compte → espèces ; épargne)
#   pret            sort de « compte », ouvre une créance sur « personne »
#   remboursement   entre sur « compte », réduit la créance de « personne »
#   investissement  sort de « compte », s'ajoute au coût du « bien » (construction, entretien)
#   dette           ce que VOUS devez à « personne » (personne ou entité) : achat à crédit (rien ne bouge, « categorie » = poste
#                   de la dépense au paiement) ou emprunt (« recu » : l'argent entre sur « compte ») ; échéance facultative
#   paiement        sort de « compte », rembourse un emprunt (« dette » = id de la dette) : ni dépense ni revenu
# Le paiement d'un achat à crédit est une DÉPENSE (« depense » avec « dette » = id) : demande de l'utilisateur, 2026-12-02.
#   perte           sort de « compte » sans être une dépense (vol, erreur de comptage… : « motif ») : demande du 2026-12-31
#   suspens         opération bancaire qui n'a pas abouti : ni entrée ni sortie tant qu'elle n'est pas régularisée. La somme est
#                   débitée de « compte » (à récupérer), ou seulement attendue (« attendu » : aucun compte ne bouge)
#   regularisation  la somme débitée est rendue sur « compte » ; ou la somme attendue ne viendra pas (« attendu »)
# Une régularisation est liée par « suspens » (id) ; les autres issues sont une dépense, un virement ou une perte (déjà
# débités : le compte d'origine ne bouge plus), ou un revenu (somme attendue, enfin reçue).
NATURES = tuple(REGLES["natures"])   # app/regles.js
MOTIFS_PERTE = tuple(m[0] for m in REGLES["motifs_perte"])
RE_ID_DETTE = re.compile(r"^[A-Za-z0-9_-]{1,40}$")
# « cession » (2026-12-01) : argent reçu de la vente d'un bien (vente comptant, ou encaissement d'une échéance du reste dû) ;
# entrée sur le compte, ni revenu ni dépense ; le reste dû est une créance sur l'acheteur (vente du bien, dans biens).
DOCUMENTS = os.path.join(DONNEES, "documents")   # documents scannés des biens (croquis, titre foncier…), un fichier par document
RE_DOC_ID = re.compile(r"^[0-9a-f]{16}$")
RE_GPS = re.compile(r"^(-?\d{1,2}(?:\.\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:\.\d+)?)$")
TAILLE_DOC_MAX = 20_000_000
TYPES_COMPTE = tuple(REGLES["types_compte"])   # app/regles.js
# « tiers » : compte géré pour quelqu'un d'autre (personne ou personne morale), gardé à part de vos comptes ;
# ses opérations ne comptent pas dans vos dépenses ni vos revenus
TYPES_BIEN = tuple(REGLES["types_bien"])   # app/regles.js; actif : prend de la valeur (terrain) ; passif : en perd (voiture)
COMPTES_DEFAUT = REGLES["comptes_defaut"]   # app/regles.js


# ---------------------------------------------------------------- courant / exceptionnel (2026-11-14)
# Types de revenus : « courant » (salaire, intérêts…) ou ponctuel (mission, atelier, jury…). Une opération (dépense ou
# revenu) peut être rattachée à un événement (mariage, baptême, voyage…) : elle devient exceptionnelle. Les soldes des
# comptes comptent tout ; seules les statistiques séparent le courant de l'exceptionnel.
# Valeurs dans app/regles.js (communes avec app/moteur.js depuis le 11/12).
REVENUS_DEFAUT = REGLES["revenus_defaut"]   # app/regles.js
TYPES_EVENEMENT = tuple(REGLES["types_evenement"])   # app/regles.js


# Opérations programmées (frais fixes, abonnements, intérêts) : rien n'est enregistré seul ; la page propose chaque
# échéance passée à confirmer. Une opération confirmée porte prog (id) et prog_date (échéance) ; une échéance
# ignorée est notée dans « ignorees » ; une échéance remise à plus tard (30/12) dans « reports » [{echeance, jusqua}] :
# elle n'est plus proposée avant « jusqua ». mode « interets » : montant = solde du compte × taux du compte.
PERIODES_PROG = tuple(REGLES["periodes_prog"])   # app/regles.js


def ids_revenus(d):
    return {x["id"] for x in d.get("parametres", {}).get("revenus", [])} or {x["id"] for x in REVENUS_DEFAUT}


def ids_de(d, cle):
    return {x["id"] for x in d.get("parametres", {}).get(cle, [])}


def ids_pour(d):
    """« Pour » d'une dépense (2026-11-27) : {id: "foyer" | "membre"} des foyers et de leurs membres."""
    out = {"moi": "moi", "aucun": "aucun"}   # « Moi » choisi à la main ; « aucun » = décoché : dépense faite ailleurs (28/11)
    for f in d.get("parametres", {}).get("foyers", []):
        out[f["id"]] = "foyer"
        for m in f.get("membres", []):
            out[m["id"]] = "membre"
    return out


# ---------------------------------------------------------------- v3 : carnet du véhicule intégré
# Une dépense ou un investissement lié à un véhicule (un bien marqué « vehicule ») peut porter
# km (compteur), quantite + unite (L ou u) et une catégorie véhicule. Les repères de vidange
# sont stockés dans le bien : vidange = {intervalle, dernier, prochain} (km).
CAT_VEHICULE = tuple(REGLES["cat_vehicule"])   # app/regles.js; outils : 09/12
VIDANGE_DEFAUT = REGLES["vidange_defaut"]   # app/regles.js
ENGINS = tuple(REGLES["engins"])   # app/regles.js; type d'un bien « vehicule » (rubrique My Car, plusieurs engins possibles)


# ---------------------------------------------------------------- v4 : carnet de la maison
# Un bien marqué « maison » (terrain, construction) : ses investissements portent cat_maison ; le bien porte
# projets = [{id, nom, budget (CFA, 0 = non fixé), echeance (AAAA-MM-JJ ou ""), note, suivi, taches}] (06/12 ; avant : un seul
# « projet », lu comme le projet « p1 », voir projets_de).
CAT_MAISON = tuple(REGLES["cat_maison"])   # app/regles.js; outils : 09/12
MOTS_CAT_MAISON = [(c, m) for c, m in REGLES["mots_cat_maison"]]   # app/regles.js
# type de matériau d'un investissement dans une maison (22/12) : ciment, fer… ; unité par défaut du type
MATERIAUX = {m["id"]: m for m in REGLES["materiaux"]}   # app/regles.js
UNITES_MATERIAU = tuple(u[0] for u in REGLES["unites_materiau"])   # app/regles.js


def deviner_cat_maison(libelle):
    lib = (libelle or "").lower()
    for cat, mots in MOTS_CAT_MAISON:
        if any(m in lib for m in mots):
            return cat
    return "autre"


def ids_maisons(d):
    return [b["id"] for b in d.get("parametres", {}).get("biens", []) if b.get("maison")]


# ---------------------------------------------------------------- v5 : synchronisation (téléphone hors ligne)
# Chaque écriture reçoit un numéro de révision croissant (d["rev"]) : une opération porte rev (rang de sa
# dernière écriture sur l'ordinateur) et maj (horodatage de sa dernière modification, fixé par l'appareil qui
# l'a modifiée). Une suppression laisse une trace dans d["supprimees"] ({id, maj, rev}) pour ne pas
# « ressusciter » depuis un autre appareil. Un appareil demande « tout ce qui a changé depuis la révision N » :
# rev (ordre d'arrivée sur l'ordinateur) sert de curseur, maj (dernière modification) départage les conflits.
def horodatage():
    return dt.datetime.now(dt.timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def marquer(d, o, maj=None):
    d["rev"] = int(d.get("rev", 0)) + 1
    o["rev"] = d["rev"]
    o["maj"] = maj or horodatage()
    return o


def marquer_parametres(d):
    d["rev"] = int(d.get("rev", 0)) + 1
    d.setdefault("parametres", {})["rev"] = d["rev"]


def vidange_auto(d, o):
    """Une vidange d'huile du véhicule, avec un kilométrage plus récent que le repère, le met à jour
    (utilisé pour les saisies arrivant du téléphone, qui ne peut pas modifier les réglages hors ligne)."""
    lib = (o.get("libelle") or "").lower()
    if not (o.get("vehicule") and o.get("km") and "vidange" in lib and "boîte" not in lib and "boite" not in lib):
        return False
    for b in d.get("parametres", {}).get("biens", []):
        if b.get("id") == o["vehicule"]:
            vd = b.setdefault("vidange", dict(VIDANGE_DEFAUT))
            if o["km"] > (vd.get("dernier") or 0):
                vd["dernier"] = int(o["km"])
                vd["prochain"] = int(o["km"]) + int(vd.get("intervalle") or 3000)
                return True
    return False


RE_MAJ = re.compile(r"^\d{4}-\d{2}-\d{2}T[\d:.]+Z?$")
RE_HEURE = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$")


ABSENT = object()


def _cle_liste(*listes):
    """Clé d'identité des éléments d'une liste de réglages (« id », ou « code » pour les devises), sinon None :
    la liste est alors traitée comme une seule valeur (relevés d'un compte, mots-clés…)."""
    elems = [x for l in listes if isinstance(l, list) for x in l]
    for k in ("id", "code"):
        if elems and all(isinstance(x, dict) and isinstance(x.get(k), str) for x in elems):
            return k
    return None


def fusion3(base, moi, eux, conflits, chemin=""):
    """Fusion à trois voies : « moi » = réglage fait sur le téléphone à partir de « base » ; « eux » = état actuel de
    l'ordinateur. Seul ce que le téléphone a changé par rapport à base est appliqué ; le reste garde la valeur de
    l'ordinateur. Changé des deux côtés différemment : le téléphone l'emporte (son changement arrive en dernier) et le
    chemin est noté dans conflits. ABSENT = clé ou élément inexistant. Même règle que fusion3 dans moteur.js."""
    if moi == base:
        return eux
    if eux == base or eux == moi:
        return moi
    if isinstance(moi, dict) and isinstance(eux, dict):
        b = base if isinstance(base, dict) else {}
        out = {}
        for k in list(eux) + [k for k in moi if k not in eux]:
            v = fusion3(b.get(k, ABSENT), moi.get(k, ABSENT), eux.get(k, ABSENT), conflits, chemin + "/" + str(k))
            if v is not ABSENT:
                out[k] = v
        return out
    cle = _cle_liste(base if isinstance(base, list) else [], moi, eux) if isinstance(moi, list) and isinstance(eux, list) else None
    if cle:
        b = {x[cle]: x for x in base} if isinstance(base, list) else {}
        m = {x[cle]: x for x in moi}
        e = {x[cle]: x for x in eux}
        communs_b = [k for k in b if k in m]
        if [x[cle] for x in moi if x[cle] in b] != communs_b:
            # le téléphone a changé l'ordre (postes) : son ordre, avec les ajouts de l'ordinateur après leur voisin
            ordre, autre = [x[cle] for x in moi], [x[cle] for x in eux]
        else:
            ordre, autre = [x[cle] for x in eux], [x[cle] for x in moi]
        for i, k in enumerate(autre):
            if k not in ordre:
                prec = next((autre[j] for j in range(i - 1, -1, -1) if autre[j] in ordre), None)
                ordre.insert(ordre.index(prec) + 1 if prec is not None else 0, k)
        out = []
        for k in ordre:
            v = fusion3(b.get(k, ABSENT), m.get(k, ABSENT), e.get(k, ABSENT), conflits, chemin + "/" + k)
            if v is not ABSENT:
                out.append(v)
        return out
    conflits.append(chemin or "/")
    return moi


def fusionner_reglages(prm, base, corps):
    """Réglage fait sur le téléphone (corps, à partir de base) recalé sur les réglages actuels de l'ordinateur (prm) :
    chaque section présente dans corps ET dans base est fusionnée (fusion3) ; les autres clés passent telles quelles.
    Rend (corps fusionné, liste des chemins changés des deux côtés)."""
    out, conflits = dict(corps), []
    for k in SECTIONS_REGLAGES:
        if k in corps and k in base:
            v = fusion3(base[k], corps[k], prm.get(k, ABSENT), conflits, k)
            if v is ABSENT:
                out.pop(k)
            else:
                out[k] = v
    return out, conflits


def decalage_horloge(horloge):
    """Avance de l'horloge de l'ordinateur sur celle du téléphone (heure envoyée par le téléphone au moment de la
    synchronisation), si elle dépasse une minute ; sinon 0."""
    try:
        t = dt.datetime.fromisoformat(str(horloge).replace("Z", "+00:00"))
        if t.tzinfo is None:
            return dt.timedelta(0)
        ecart = dt.datetime.now(dt.timezone.utc) - t
    except (TypeError, ValueError):
        return dt.timedelta(0)
    return ecart if abs(ecart) > dt.timedelta(minutes=1) else dt.timedelta(0)


def recaler_maj(maj, ecart):
    """Date de modification du téléphone ramenée à l'horloge de l'ordinateur."""
    if not ecart:
        return maj
    try:
        t = dt.datetime.fromisoformat(maj.replace("Z", "+00:00"))
        if t.tzinfo is None:
            t = t.replace(tzinfo=dt.timezone.utc)
    except ValueError:
        return maj
    return (t + ecart).astimezone(dt.timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def synchroniser(d, corps):
    """Applique les changements d'un appareil puis renvoie tout ce qui a changé depuis sa révision.
    Règle : la modification la plus récente (maj) l'emporte ; une ligne refusée par la validation est
    signalée, jamais perdue (elle reste sur l'appareil). Les dates maj du téléphone sont recalées sur l'horloge de
    l'ordinateur (« horloge » = heure du téléphone à l'envoi). Un réglage porte « base » (état des sections touchées
    vu par le téléphone) : il est fusionné avec les réglages actuels (fusionner_reglages) au lieu de les remplacer."""
    if not isinstance(corps, dict):
        raise ValueError("Corps de requête invalide.")
    try:
        depuis = int(corps.get("depuis") or 0)
    except (TypeError, ValueError):
        raise ValueError("Révision invalide.")
    ops = d.setdefault("operations", [])
    index = {o.get("id"): o for o in ops}
    tombes = {t["id"]: t for t in d.setdefault("supprimees", [])}
    conflits, rejets, a_renvoyer = [], [], set()
    ecart = decalage_horloge(corps.get("horloge"))
    params_modifies = False
    for ch in (corps.get("changements") or [])[:5000]:
        cid, maj = str(ch.get("id", "")), str(ch.get("maj", ""))
        if not re.match(r"^[\w-]{1,40}$", cid) or not RE_MAJ.match(maj):
            rejets.append({"id": cid, "erreur": "Changement mal formé."})
            continue
        maj = recaler_maj(maj, ecart)
        if ch.get("type") == "params":
            # réglages faits sur le téléphone (même hors ligne) : appliqués ici dans l'ordre de saisie
            corps_p = ch.get("corps")
            if not isinstance(corps_p, dict) or corps_p.get("restaurer") is not None or corps_p.get("retablir_sections") is not None:
                rejets.append({"id": cid, "erreur": "Réglage mal formé."})
                continue
            if isinstance(ch.get("base"), dict):
                corps_p, doubles = fusionner_reglages(d.get("parametres", {}), ch["base"], corps_p)
                if doubles:
                    conflits.append({"id": cid, "libelle": "réglages",
                                     "motif": "modifiés aussi sur l'ordinateur (%s) : version du téléphone gardée pour ces éléments"
                                              % ", ".join(doubles[:5])})
            try:
                regler(d, corps_p, "réglages faits sur le téléphone")
            except ValueError as e:
                rejets.append({"id": cid, "erreur": str(e)})
            continue
        if ch.get("type") == "corbeille":
            # corbeille gérée sur le téléphone (2026-12-15, demande de l'utilisateur : tout se fait sur le téléphone, la liaison
            # ne sert qu'à synchroniser) : {"action": "effacer", "ids"} (ce que le téléphone y voyait ; les ids déjà effacés
            # ici sont ignorés) ou {"action": "delai", "jours"} ; rétablir passe par un « set » (même id)
            corps_c = ch.get("corps")
            if not isinstance(corps_c, dict) or corps_c.get("action") not in ("effacer", "delai"):
                rejets.append({"id": cid, "erreur": "Action de corbeille mal formée."})
                continue
            try:
                if corps_c["action"] == "effacer":
                    ids = corps_c.get("ids")
                    if not isinstance(ids, list):
                        raise ValueError("Aucune opération désignée.")
                    la = {x.get("id") for x in d.get("corbeille") or []}
                    ids = [str(i) for i in ids if str(i) in la]
                    if ids:
                        corbeille(d, {"action": "effacer", "ids": ids})
                else:
                    corbeille(d, corps_c)
            except ValueError as e:
                rejets.append({"id": cid, "erreur": str(e)})
            continue
        if ch.get("type") == "releve":
            # solde noté (ou retiré, solde null) sur le téléphone hors ligne : {compte, date, solde}
            try:
                params_modifies = appliquer_releve(d, ch) or params_modifies
            except ValueError as e:
                rejets.append({"id": cid, "erreur": str(e)})
            continue
        ex = index.get(cid)
        if ch.get("type") == "del":
            if ex is None:
                continue
            if ex.get("maj", "") > maj:
                conflits.append({"id": cid, "libelle": ex.get("libelle"), "motif": "modifiée sur l'ordinateur après la suppression : conservée"})
                a_renvoyer.add(cid)
                continue
            ops.remove(ex)
            del index[cid]
            mettre_a_la_corbeille(d, ex, maj)
            t = marquer(d, {"id": cid}, maj)
            d["supprimees"] = [x for x in d["supprimees"] if x["id"] != cid] + [t]
            tombes[cid] = t
        elif ch.get("type") == "set":
            t = tombes.get(cid)
            if t and t.get("maj", "") >= maj:
                conflits.append({"id": cid, "libelle": (ch.get("doc") or {}).get("libelle"), "motif": "supprimée sur l'ordinateur : non recréée"})
                continue
            if ex and ex.get("maj", "") > maj:
                conflits.append({"id": cid, "libelle": ex.get("libelle"), "motif": "modifiée plus récemment sur l'ordinateur : version de l'ordinateur gardée"})
                a_renvoyer.add(cid)
                continue
            try:
                propre = nettoyer(ch.get("doc") or {}, d)
            except ValueError as e:
                rejets.append({"id": cid, "erreur": str(e)})
                continue
            nouv = marquer(d, {"id": cid, **propre}, maj)
            if ex is not None:
                ops[ops.index(ex)] = nouv
            else:
                ops.append(nouv)
            index[cid] = nouv
            hors_corbeille(d, cid)
            if t:
                d["supprimees"] = [x for x in d["supprimees"] if x["id"] != cid]
                tombes.pop(cid, None)
            params_modifies = vidange_auto(d, nouv) or params_modifies
        else:
            rejets.append({"id": cid, "erreur": "Type de changement inconnu."})
    if params_modifies:
        marquer_parametres(d)
    prm = d.get("parametres", {})
    return {"rev": d.get("rev", 0),
            "operations": [o for o in ops if o.get("rev", 0) > depuis or o.get("id") in a_renvoyer],
            "supprimees": [t for t in d.get("supprimees", []) if t.get("rev", 0) > depuis],
            "parametres": prm, "version": d.get("version"), "conflits": conflits, "rejets": rejets,
            # le téléphone garde sa copie de la corbeille et de l'historique des réglages (2026-12-15) : corbeille à chaque
            # fois (petite), historique (≈ 200 ko) seulement si les réglages ont changé depuis sa révision
            "corbeille": d.get("corbeille") or [],
            **({"historique": d.get("historique") or []} if int(prm.get("rev") or 0) > depuis or not depuis else {})}


def appliquer_releve(d, ch):
    """Note (ou retire, si solde est null) le solde d'un compte à une date. Validé comme dans nettoyer_comptes()."""
    date = str(ch.get("date", ""))
    if not RE_DATE.match(date):
        raise ValueError("Date de relevé invalide.")
    for c in d.get("parametres", {}).get("comptes", []):
        if c.get("id") == ch.get("compte"):
            rel = [r for r in c.get("releves") or [] if r.get("date") != date]
            if ch.get("solde") is not None:
                r = {"date": date, "solde": montant_signe(ch.get("solde"), "Solde du relevé de %s" % c.get("nom"))}
                if RE_HEURE.match(str(ch.get("heure") or "")):
                    r["heure"] = ch["heure"]
                rel.append(r)
            c["releves"] = sorted(rel, key=lambda r: r["date"])
            return True
    raise ValueError("Compte introuvable sur l'ordinateur (supprimé ?).")


def ids_vehicules(d):
    return [b["id"] for b in d.get("parametres", {}).get("biens", []) if b.get("vehicule")]


def montant_positif(v, quoi="Montant", zero=False):
    try:
        m = float(v)
    except (TypeError, ValueError):
        raise ValueError("%s invalide." % quoi)
    if m != m or m in (float("inf"), float("-inf")) or m < 0 or (m == 0 and not zero):
        raise ValueError("%s invalide : il doit être positif." % quoi)
    return int(m) if m.is_integer() else round(m, 2)


def montant_signe(v, quoi="Solde"):
    """Solde noté : peut être négatif (découvert, compte d'un tiers avancé de votre poche)."""
    try:
        m = float(v)
    except (TypeError, ValueError):
        raise ValueError("%s invalide." % quoi)
    if m != m or m in (float("inf"), float("-inf")):
        raise ValueError("%s invalide." % quoi)
    return int(m) if m.is_integer() else round(m, 2)


DELAI_CORBEILLE = REGLES["delai_corbeille"]   # app/regles.js; jours, par défaut, avant l'effacement définitif (réglable : parametres.corbeille_jours)
JOURS_CORBEILLE_MAX = REGLES["jours_corbeille_max"]   # app/regles.js


def delai_corbeille(d):
    """Délai de la corbeille choisi par l'utilisateur (1 à 365 jours), sinon DELAI_CORBEILLE."""
    j = d.get("parametres", {}).get("corbeille_jours")
    return j if isinstance(j, int) and not isinstance(j, bool) and 1 <= j <= JOURS_CORBEILLE_MAX else DELAI_CORBEILLE


# Corbeille des opérations (2026-12-01, demande de l'utilisateur : aucune suppression ne doit être définitive d'emblée).
# Une opération supprimée quitte d["operations"] (avec sa trace dans d["supprimees"], pour la synchronisation) et est
# gardée ENTIÈRE dans d["corbeille"], avec « supprimee » = horodatage de la suppression. Elle n'est effacée pour de
# bon que par purger_corbeille (délai écoulé) ou par corbeille() (« effacer », « vider »).
def mettre_a_la_corbeille(d, op, quand=None):
    d["corbeille"] = [x for x in d.get("corbeille") or [] if x.get("id") != op.get("id")] + [dict(op, supprimee=quand or horodatage())]


def hors_corbeille(d, ident):
    """Opération réécrite (rétablie, recréée par le téléphone) : elle ne reste pas aussi dans la corbeille."""
    if any(x.get("id") == ident for x in d.get("corbeille") or []):
        d["corbeille"] = [x for x in d["corbeille"] if x.get("id") != ident]


def _jours_depuis(jour, date_txt):
    """Jours écoulés depuis date_txt (AAAA-MM-JJ…) ; None si la date est illisible (rien n'est alors effacé)."""
    try:
        return (jour - dt.date.fromisoformat(str(date_txt)[:10])).days
    except ValueError:
        return None


def purger_corbeille(d, aujourdhui=None):
    """Efface pour de bon ce qui est dans la corbeille depuis plus que le délai choisi (delai_corbeille) : les opérations
    supprimées, et les comptes supprimés avec leurs opérations (compte ou destination du virement) ; les dépenses qui y
    étaient versées perdent seulement ce lien. Chaque opération effacée laisse sa trace dans d["supprimees"]
    (synchronisation du téléphone). Rend True si modifié."""
    jour = aujourdhui or dt.date.today()
    delai = delai_corbeille(d)
    perime = lambda q: (lambda n: n is not None and n > delai)(_jours_depuis(jour, q))
    corb = d.get("corbeille") or []
    garde_c = [x for x in corb if not perime(x.get("supprimee"))]
    modifie = len(garde_c) != len(corb)
    if modifie:
        d["corbeille"] = garde_c
    prm = d.get("parametres", {})
    perimes = {c["id"] for c in prm.get("comptes", []) if c.get("supprime") and perime(c["supprime"])}
    if not perimes:
        return modifie
    garde = []
    for o in d.get("operations", []):
        if o.get("compte") in perimes or o.get("vers") in perimes:
            d["supprimees"] = [t for t in d.setdefault("supprimees", []) if t["id"] != o.get("id")] + [marquer(d, {"id": o.get("id")})]
            continue
        garde.append(o)
    d["operations"] = garde
    prm["comptes"] = [c for c in prm.get("comptes", []) if c["id"] not in perimes]
    prm["programmees"] = [p for p in prm.get("programmees", []) or [] if p.get("compte") not in perimes]
    marquer_parametres(d)
    return True


def verifier_import(n):
    """Fichier importé : une sauvegarde Daftar au format 5 (même contrôle que verifierImport dans moteur.js)."""
    if not isinstance(n, dict) or n.get("version") != 5 or not isinstance(n.get("operations"), list) or not isinstance(n.get("parametres"), dict):
        raise ValueError("Ce fichier n'est pas une sauvegarde Daftar (format 5).")
    prm = n["parametres"]
    if not isinstance(prm.get("postes"), list) or not isinstance(prm.get("comptes"), list):
        raise ValueError("Sauvegarde incomplète : postes ou comptes absents.")
    if any(not isinstance(o, dict) or not o.get("id") for o in n["operations"]):
        raise ValueError("Sauvegarde abîmée : une ligne sans identifiant.")
    return n


def importer(d, n):
    """POST /api/importer (ordinateur, 2026-12-01) : remplace toutes les données par une sauvegarde. L'état remplacé est
    d'abord copié dans sauvegardes/avant-import-….json. Tout reçoit une révision neuve (le téléphone relié recharge tout),
    et les opérations absentes de la sauvegarde laissent leur trace dans « supprimees »."""
    n = json.loads(json.dumps(verifier_import(n)))
    os.makedirs(SAUVEGARDES, exist_ok=True)
    copie = os.path.join(SAUVEGARDES, "avant-import-%s.json" % dt.datetime.now().strftime("%Y-%m-%d-%H%M%S"))
    with open(copie, "w", encoding="utf-8") as f:
        json.dump(d, f, ensure_ascii=False)
    for vieux in sorted(f for f in os.listdir(SAUVEGARDES) if RE_AVANT_IMPORT.match(f))[:-3]:
        os.remove(os.path.join(SAUVEGARDES, vieux))
    rev = max(int(d.get("rev", 0) or 0), int(n.get("rev", 0) or 0)) + 1
    ids = {o["id"] for o in n["operations"]}
    maj = horodatage()
    tombes = [t for t in n.get("supprimees") or [] if isinstance(t, dict) and t.get("id") not in ids]
    vus = {t.get("id") for t in tombes}
    tombes += [{"id": o.get("id"), "maj": maj, "rev": rev} for o in d.get("operations", []) if o.get("id") not in ids and o.get("id") not in vus]
    for o in n["operations"]:
        o["rev"] = rev
    n["parametres"]["rev"] = rev
    n.update({"rev": rev, "supprimees": tombes, "corbeille": n.get("corbeille") if isinstance(n.get("corbeille"), list) else []})
    n["parametres"].setdefault("biens", [])
    n["parametres"].setdefault("budgets", {})
    d.clear()
    d.update(n)
    convertir_versements_tiers(d)   # sauvegarde d'avant le 01/12 : anciens « Versé au compte de » convertis
    return {"operations": len(n["operations"]), "copie": os.path.basename(copie)}


def etat_corbeille(d):
    """GET /api/corbeille : délai et opérations de la corbeille, la plus récemment supprimée d'abord."""
    return {"jours": delai_corbeille(d),
            "operations": sorted(d.get("corbeille") or [], key=lambda x: str(x.get("supprimee", "")), reverse=True)}


def resume_historique(d):
    """GET /api/historique : les points de retour en arrière, sans les réglages qu'ils contiennent (mêmes rangs) ;
    « sections » = types de réglages que ce changement a modifiés (état d'avant ≠ état d'avant le point suivant, ou
    réglages actuels pour le dernier)."""
    h = d.get("historique") or []
    out = []
    for i, e in enumerate(h):
        avant = e.get("parametres") or {}
        apres = (h[i + 1].get("parametres") or {}) if i + 1 < len(h) else d.get("parametres", {})
        out.append({"date": e.get("date"), "resume": e.get("resume"), "n": len(e.get("ops") or {}),
                    "sections": [k for k in SECTIONS_REGLAGES if avant.get(k) != apres.get(k)]})
    return out


def convertir_versements_tiers(d):
    """« Versé au compte de » retiré le 2026-12-01 (demande de l'utilisateur, qui note un versement au compte d'un tiers
    comme un revenu de ce compte, plus sa propre dépense). Une ancienne dépense liée (champ « tiers ») est convertie à
    cette méthode : la dépense reste, sans le lien, et un revenu du même montant entre sur le compte du tiers (même date,
    même libellé) ; le solde du tiers ne change pas. Idempotent. Rend le nombre de dépenses converties."""
    tiers, n = ids_tiers(d), 0
    for o in list(d.get("operations", [])):
        if "tiers" not in o:
            continue
        t = o.pop("tiers")
        if o.get("nature") == "depense" and t in tiers and t != o.get("compte"):
            d["operations"].append(marquer(d, {"id": uuid.uuid4().hex[:12], "date": o.get("date"), "montant": o.get("montant"),
                                               "libelle": o.get("libelle"), "nature": "revenu", "compte": t, "cat_revenu": "autre",
                                               "cree": o.get("cree") or horodatage()}))
        marquer(d, o)
        n += 1
    return n


def corbeille(d, corps, aujourdhui=None):
    """POST /api/corbeille : {"action": "retablir" | "effacer", "ids": [...]}, {"action": "vider"},
    {"action": "delai", "jours": N}. Rétablir remet l'opération telle quelle (même identifiant) dans le journal."""
    if not isinstance(corps, dict):
        raise ValueError("Corps de requête invalide.")
    action = corps.get("action")
    corb = d.get("corbeille") or []
    if action == "delai":
        j = corps.get("jours")
        if isinstance(j, bool) or not isinstance(j, (int, float)) or j != int(j) or not 1 <= j <= JOURS_CORBEILLE_MAX:
            raise ValueError("Le délai de la corbeille va de 1 à %d jours." % JOURS_CORBEILLE_MAX)
        d.setdefault("parametres", {})["corbeille_jours"] = int(j)
        marquer_parametres(d)
        purger_corbeille(d, aujourdhui)   # délai raccourci : effet immédiat (l'écran l'a annoncé avant de demander)
        return {"jours": int(j)}
    if action == "vider":
        d["corbeille"] = []
        return {"effacees": len(corb)}
    if action not in ("retablir", "effacer"):
        raise ValueError("Action de corbeille inconnue.")
    ids = corps.get("ids")
    if not isinstance(ids, list) or not ids:
        raise ValueError("Aucune opération désignée.")
    ids = {str(i) for i in ids}
    choisies = [x for x in corb if x.get("id") in ids]
    if len(choisies) != len(ids):
        raise ValueError("Opération introuvable dans la corbeille (déjà effacée ?).")
    d["corbeille"] = [x for x in corb if x.get("id") not in ids]
    if action == "effacer":
        return {"effacees": len(choisies)}
    presents = {o.get("id") for o in d.get("operations", [])}
    retablies = []
    for x in choisies:
        if x.get("id") in presents:
            continue
        o = marquer(d, {k: v for k, v in x.items() if k != "supprimee"})
        d.setdefault("operations", []).append(o)
        retablies.append(o)
    d["supprimees"] = [t for t in d.get("supprimees", []) if t["id"] not in ids]
    return {"retablies": retablies}


def ids_tiers(d):
    return {c.get("id") for c in d.get("parametres", {}).get("comptes", []) if c.get("type") == "tiers"}


def texte(v, n):
    return " ".join(str(v or "").split())[:n]


RE_DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
RE_MOIS = re.compile(r"^\d{4}-(0[1-9]|1[0-2])$")
VERROU = threading.Lock()


# ---------------------------------------------------------------- accès réseau
# En mode --reseau, les appareils autres que cet ordinateur doivent présenter la clé
# de donnees/.cle : une fois via le lien  http://IP:PORT/?cle=…  (ou le formulaire),
# puis par un cookie. Cet ordinateur (127.0.0.1) n'a jamais besoin de clé.
FICHIER_CLE = os.path.join(DONNEES, ".cle")
RE_CLE = re.compile(r"^[a-z0-9]{10,64}$")
ALPHABET_CLE = "abcdefghjkmnpqrstuvwxyz23456789"  # sans 0/o, 1/l/i : se recopie sans erreur
RESEAU = False
CLE = ""


def cle_reseau():
    """Lit la clé d'accès réseau, ou en crée une (12 caractères, environ 59 bits)."""
    try:
        with open(FICHIER_CLE, "r", encoding="utf-8") as f:
            c = f.read().strip()
        if RE_CLE.match(c):
            return c
    except OSError:
        pass
    c = "".join(secrets.choice(ALPHABET_CLE) for _ in range(12))
    os.makedirs(DONNEES, exist_ok=True)
    with open(FICHIER_CLE, "w", encoding="utf-8") as f:
        f.write(c + "\n")
    try:
        os.chmod(FICHIER_CLE, 0o600)
    except OSError:  # NTFS/exFAT
        pass
    return c


def hote_autorise(host):
    """Protection contre le « DNS rebinding » : un site malveillant qui fait pointer son
    propre nom de domaine vers 127.0.0.1 envoie Host: son-domaine. On n'accepte que
    localhost, une adresse IP ou le nom de cette machine."""
    if not host:
        return True
    h = host.strip().lower()
    if h.startswith("["):  # IPv6 : [::1]:8780
        h = h[1:h.find("]")] if "]" in h else h[1:]
    elif h.count(":") == 1:
        h = h.rsplit(":", 1)[0]
    try:
        ipaddress.ip_address(h)
        return True
    except ValueError:
        pass
    nom = socket.gethostname().lower()
    # noms Tailscale (MagicDNS, « *.ts.net ») : le domaine appartient à Tailscale et ne pointe que vers
    # les appareils de votre réseau privé ; un site extérieur ne peut pas s'en servir pour viser Daftar
    if h.endswith(".ts.net"):
        return True
    return h in ("localhost", nom, nom + ".local")


PAGE_CLE = """<!doctype html><html lang="fr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Daftar</title>
<style>:root{color-scheme:light dark}body{font-family:system-ui,sans-serif;font-size:105%%;max-width:26em;margin:12vh auto;padding:0 17px;line-height:1.5}
input,button{font:inherit;padding:10px 12px;border-radius:10px;border:1px solid #8888}input{width:100%%;box-sizing:border-box;margin:8px 0}
button{background:#1f4e79;color:#fff;border:0;font-weight:600}.err{color:#c0533a}</style></head><body>
<h1>Daftar</h1><p>Accès protégé. Sur l'ordinateur, tapez <code>daftar etat</code> :
ouvrez le lien affiché, ou recopiez ici la clé (après <code>?cle=</code>).</p>%s
<form method="get" action="/"><input name="cle" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="clé d'accès" required>
<button type="submit">Ouvrir le carnet</button></form></body></html>"""


# ---------------------------------------------------------------- stockage
def lire():
    if not os.path.exists(FICHIER):
        return {"version": 5, "rev": 1, "operations": [], "supprimees": [],
                "parametres": {"rev": 1, "budgets": {}, "postes": json.loads(json.dumps(POSTES_DEFAUT)),
                               "comptes": json.loads(json.dumps(COMPTES_DEFAUT)), "biens": []}}
    with open(FICHIER, "r", encoding="utf-8") as f:
        return json.load(f)


def sauvegarde_du_jour():
    """Copie carnet.json une fois par jour avant la première modification."""
    if not os.path.exists(FICHIER):
        return
    os.makedirs(SAUVEGARDES, exist_ok=True)
    cible = os.path.join(SAUVEGARDES, "carnet-%s.json" % dt.date.today().isoformat())
    if not os.path.exists(cible):
        shutil.copyfile(FICHIER, cible)  # pas de copie des droits : compatible exFAT/NTFS
        anciennes = sorted(f for f in os.listdir(SAUVEGARDES) if re.match(r"^carnet-\d{4}-\d{2}-\d{2}\.json$", f))
        for f in anciennes[:-GARDER_SAUVEGARDES]:
            os.remove(os.path.join(SAUVEGARDES, f))


# Copie miroir : le dossier d'où Daftar a été installé (ex. un second disque) reçoit, dans son
# donnees/, une copie à jour de carnet.json, des sauvegardes et des documents scannés des biens. Ce dossier se copie tel quel sur un autre
# ordinateur : « bash installer.sh » y reprend les données. Le chemin est écrit par l'installateur dans
# donnees/.miroir ; disque absent (non monté) = copie sautée, refaite à l'écriture suivante.
FICHIER_MIROIR = os.path.join(DONNEES, ".miroir")


def dossier_miroir():
    try:
        with open(FICHIER_MIROIR, encoding="utf-8") as f:
            chemin = f.readline().strip()
    except OSError:
        return None
    if not chemin or not os.path.isdir(chemin) or os.path.realpath(chemin) == os.path.realpath(DONNEES):
        return None
    return chemin


def copier_documents_miroir(m):
    """Documents scannés des biens (2026-12-01, demande de l'utilisateur) : chaque fichier de donnees/documents est copié une
    fois dans le miroir (nouveau, ou de taille différente) ; un document supprimé ici est retiré là-bas. Seuls les noms de
    documents (16 caractères hexadécimaux) sont touchés dans le miroir."""
    ici = {f for f in os.listdir(DOCUMENTS) if RE_DOC_ID.match(f)} if os.path.isdir(DOCUMENTS) else set()
    md = os.path.join(m, "documents")
    if not ici and not os.path.isdir(md):
        return
    os.makedirs(md, exist_ok=True)
    for f in sorted(ici):
        src, dst = os.path.join(DOCUMENTS, f), os.path.join(md, f)
        if not os.path.exists(dst) or os.path.getsize(dst) != os.path.getsize(src):
            shutil.copyfile(src, dst + ".tmp")
            os.replace(dst + ".tmp", dst)
    for f in os.listdir(md):
        if RE_DOC_ID.match(f) and f not in ici:
            os.remove(os.path.join(md, f))


def copier_miroir():
    m = dossier_miroir()
    if not m or not os.path.exists(FICHIER):
        return
    try:
        tmp = os.path.join(m, "carnet.json.tmp")
        shutil.copyfile(FICHIER, tmp)  # copyfile : pas de droits copiés, compatible FAT/exFAT/NTFS
        os.replace(tmp, os.path.join(m, "carnet.json"))
        if os.path.isdir(SAUVEGARDES):
            ms = os.path.join(m, "sauvegardes")
            os.makedirs(ms, exist_ok=True)
            ici = set(f for f in os.listdir(SAUVEGARDES) if f.endswith(".json"))
            for f in sorted(ici):
                if not os.path.exists(os.path.join(ms, f)):
                    shutil.copyfile(os.path.join(SAUVEGARDES, f), os.path.join(ms, f))
            for f in os.listdir(ms):   # copies quotidiennes et sauvegardes automatiques élaguées ici : élaguées aussi là-bas
                if (re.match(r"^carnet-\d{4}-\d{2}-\d{2}\.json$", f) or RE_SAUV_AUTO.match(f)) and f not in ici:
                    os.remove(os.path.join(ms, f))
        copier_documents_miroir(m)
    except OSError as e:
        print("  Copie miroir impossible vers %s : %s" % (m, e), file=sys.stderr)


# Sauvegardes automatiques (2026-11-30, demande de l'utilisateur, pour la traçabilité) : chaque jour à l'heure choisie
# (20:00 par défaut, réglable), une copie complète de carnet.json « sauvegarde-jour-AAAA-MM-JJ.json » ; le 1er de chaque mois
# à minuit, « sauvegarde-mois-AAAA-MM.json » = situation à la fin du mois écoulé. On garde les 3 dernières de chaque sorte.
# Principe d'exactitude : carnet.json n'est modifié que par ecrire(), qui prend d'abord les sauvegardes dues. Si le fichier
# n'a pas changé depuis l'instant d'une sauvegarde, il EST l'état à cet instant, même si le serveur ne tournait pas à ce moment
# (ordinateur éteint). S'il a changé après sans sauvegarde (première mise en service), la sauvegarde est sautée plutôt que fausse.
FICHIER_SAUV_AUTO = os.path.join(DONNEES, ".sauvegardes-auto")
HEURE_SAUV_DEFAUT = "20:00"
GARDER_SAUV_AUTO = {"jour": 3, "mois": 3}
RE_HEURE_SAUV = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")   # heure des sauvegardes automatiques (HH:MM) ; NE PAS nommer RE_HEURE : c'est l'heure d'un relevé (bug du 30/11 au 24/12)
RE_SAUV_AUTO = re.compile(r"^sauvegarde-(jour-\d{4}-\d{2}-\d{2}|mois-\d{4}-\d{2})\.json$")
RE_AVANT_IMPORT = re.compile(r"^avant-import-\d{4}-\d{2}-\d{2}-\d{6}\.json$")   # état remplacé par un import (importer), 3 gardés


def heure_sauv_auto():
    try:
        with open(FICHIER_SAUV_AUTO, encoding="utf-8") as f:
            h = json.load(f).get("heure")
    except (OSError, ValueError, AttributeError):
        h = None
    return h if isinstance(h, str) and RE_HEURE_SAUV.match(h) else HEURE_SAUV_DEFAUT


def regler_heure_sauv_auto(h):
    if not isinstance(h, str) or not RE_HEURE_SAUV.match(h):
        raise ValueError("Heure invalide : format HH:MM attendu (ex. 20:00).")
    os.makedirs(DONNEES, exist_ok=True)
    tmp = FICHIER_SAUV_AUTO + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump({"heure": h}, f)
    os.replace(tmp, FICHIER_SAUV_AUTO)


def echeances_sauv_auto(maintenant, heure):
    """[(clé, instant)] : la dernière sauvegarde du jour dont l'heure est passée, et la fin du mois écoulé (minuit du 1er)."""
    hh, mm = (int(x) for x in heure.split(":"))
    t = maintenant.replace(hour=hh, minute=mm, second=0, microsecond=0)
    if t > maintenant:
        t -= dt.timedelta(days=1)
    debut = maintenant.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    return [("jour-%s" % t.date().isoformat(), t),
            ("mois-%s" % (debut - dt.timedelta(days=1)).strftime("%Y-%m"), debut)]


def elaguer_sauv_auto():
    for sorte, garder in GARDER_SAUV_AUTO.items():
        fs = sorted(f for f in os.listdir(SAUVEGARDES) if RE_SAUV_AUTO.match(f) and f.startswith("sauvegarde-%s-" % sorte))
        for f in fs[:-garder]:
            os.remove(os.path.join(SAUVEGARDES, f))


def sauv_auto_si_dues(maintenant=None):
    """Prend les sauvegardes dues (à appeler sous VERROU). Retourne les clés des sauvegardes prises."""
    if not os.path.exists(FICHIER):
        return []
    maintenant = maintenant or dt.datetime.now()
    modifie = dt.datetime.fromtimestamp(os.path.getmtime(FICHIER))
    prises = []
    for cle, instant in echeances_sauv_auto(maintenant, heure_sauv_auto()):
        cible = os.path.join(SAUVEGARDES, "sauvegarde-%s.json" % cle)
        if os.path.exists(cible) or modifie > instant:
            continue
        os.makedirs(SAUVEGARDES, exist_ok=True)
        shutil.copyfile(FICHIER, cible)
        ts = instant.timestamp()
        try:
            os.utime(cible, (ts, ts))   # la date du fichier = l'instant sauvegardé (affichée dans la liste)
        except OSError as e:
            print("  Date de la sauvegarde non posée (%s) : %s" % (cible, e), file=sys.stderr)
        prises.append(cle)
    if prises:
        elaguer_sauv_auto()
    return prises


def liste_sauv_auto():
    if not os.path.isdir(SAUVEGARDES):
        return []
    res = []
    for f in os.listdir(SAUVEGARDES):
        m = RE_SAUV_AUTO.match(f)
        if not m:
            continue
        chemin = os.path.join(SAUVEGARDES, f)
        try:
            with open(chemin, encoding="utf-8") as g:
                n = len(json.load(g).get("operations") or [])
        except (OSError, ValueError, AttributeError):
            n = None
        sorte, cle = m.group(1).split("-", 1)
        res.append({"nom": f, "sorte": sorte, "cle": cle, "operations": n,
                    "quand": dt.datetime.fromtimestamp(os.path.getmtime(chemin)).isoformat(timespec="minutes")})
    res.sort(key=lambda x: (x["sorte"] != "jour", [-ord(c) for c in x["cle"]]))   # jours puis mois, récents d'abord
    avant = sorted(f for f in os.listdir(SAUVEGARDES) if RE_AVANT_IMPORT.match(f))
    if avant:   # le dernier état remplacé par un import, pour pouvoir y revenir
        chemin = os.path.join(SAUVEGARDES, avant[-1])
        try:
            with open(chemin, encoding="utf-8") as g:
                n = len(json.load(g).get("operations") or [])
        except (OSError, ValueError, AttributeError):
            n = None
        res.append({"nom": avant[-1], "sorte": "avant-import", "cle": avant[-1][13:23], "operations": n,
                    "quand": dt.datetime.fromtimestamp(os.path.getmtime(chemin)).isoformat(timespec="minutes")})
    return res


def sauv_auto_en_continu():
    """Fil de fond : vérifie chaque minute si une sauvegarde est due (l'ordinateur allumé à l'heure de la sauvegarde)."""
    while True:
        try:
            with VERROU:
                if sauv_auto_si_dues():
                    copier_miroir()
        except Exception as e:  # noqa — une sauvegarde manquée ne doit pas arrêter le fil ; signalée dans le journal
            print("  Sauvegarde automatique impossible : %s" % e, file=sys.stderr)
        time.sleep(30)


def ecrire(donnees):
    os.makedirs(DONNEES, exist_ok=True)
    sauv_auto_si_dues()   # avant de modifier : carnet.json est encore l'état à l'instant d'une sauvegarde due
    sauvegarde_du_jour()
    tmp = FICHIER + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(donnees, f, ensure_ascii=False, indent=1)
    os.replace(tmp, FICHIER)  # écriture atomique
    copier_miroir()


def nettoyer(doc, d):
    """Valide et normalise une opération reçue du navigateur (seul point de validation)."""
    if not isinstance(doc, dict):
        raise ValueError("Corps de requête invalide.")
    date = str(doc.get("date", ""))
    if not RE_DATE.match(date):
        raise ValueError("Date invalide (format attendu AAAA-MM-JJ).")
    montant = montant_positif(doc.get("montant"))
    libelle = texte(doc.get("libelle"), 200)
    if not libelle:
        raise ValueError("Le libellé est obligatoire.")
    nature = doc.get("nature") or "depense"
    if nature not in NATURES:
        raise ValueError("Nature d'opération inconnue : %s" % nature)
    comptes = ids_de(d, "comptes") or {"especes"}
    compte = doc.get("compte") or "especes"
    if compte not in comptes:
        raise ValueError("Compte inconnu : %s" % compte)
    out = {"date": date, "montant": montant, "libelle": libelle, "nature": nature, "compte": compte}
    # compte en devise (2026-12-04) : « montant » reste en francs CFA (tous les totaux) ; « montant_devise » = le montant dans
    # la devise du compte, « montant_vers » = le montant reçu dans la devise du compte destinataire d'un virement
    for k, quoi in (("montant_devise", "Montant en devise"), ("montant_vers", "Montant reçu en devise")):
        if doc.get(k) not in (None, "", 0) and (k == "montant_devise" or nature == "virement"):
            out[k] = montant_positif(doc.get(k), quoi)
    if nature == "depense":
        out["categorie"] = doc.get("categorie") if doc.get("categorie") in ids_postes(d) else "autre"
    elif nature == "virement":
        vers = doc.get("vers")
        if vers not in comptes:
            raise ValueError("Compte de destination du virement inconnu : %s" % vers)
        if vers == compte:
            raise ValueError("Un virement doit aller d'un compte à un autre.")
        out["vers"] = vers
    elif nature in ("pret", "remboursement"):
        personne = texte(doc.get("personne"), 60)
        if not personne:
            raise ValueError("Indiquez la personne concernée par le prêt.")
        out["personne"] = personne
        ech = str(doc.get("echeance") or "")
        if nature == "pret" and ech:
            if not RE_DATE.match(ech):
                raise ValueError("Échéance invalide (format attendu AAAA-MM-JJ).")
            out["echeance"] = ech
    elif nature == "dette":
        personne = texte(doc.get("personne"), 60)
        if not personne:
            raise ValueError("Indiquez à qui vous devez (personne ou entité).")
        out["personne"] = personne
        ech = str(doc.get("echeance") or "")
        if ech:
            if not RE_DATE.match(ech):
                raise ValueError("Échéance invalide (format attendu AAAA-MM-JJ).")
            out["echeance"] = ech
        if doc.get("recu") is True:
            out["recu"] = True          # emprunt : l'argent est entré sur « compte »
        elif doc.get("categorie") in ids_postes(d):
            out["categorie"] = doc["categorie"]   # achat à crédit : poste de la dépense au moment du paiement
    elif nature == "investissement" and doc.get("bien") in (None, "") and doc.get("evenement"):
        # investissement d'un projet sans bien (28/12, demande de l'utilisateur : formation, dossier de promotion…) : le
        # projet (événement) suffit, sans bien ; la sortie compte dans « Investi », aucun bien n'en prend la valeur
        if doc["evenement"] not in ids_de(d, "evenements"):
            raise ValueError("Projet inconnu : %s" % doc["evenement"])
    elif nature in ("investissement", "cession"):
        if doc.get("bien") not in ids_de(d, "biens"):
            raise ValueError("Choisissez le bien ou le projet concerné par l'investissement." if nature == "investissement" else "Choisissez le bien vendu.")
        out["bien"] = doc["bien"]
        if doc.get("achat") is True and nature == "investissement":
            # achat du bien lui-même (2026-12-01, demande de l'utilisateur) : la sortie d'argent du prix d'achat, notée au
            # journal ; le coût de revient ne le compte qu'une fois (prix d'achat du bien, sinon ces opérations)
            out["achat"] = True
        elif nature == "investissement" and doc.get("projet") not in (None, ""):
            # projet du bien (2026-12-06, demande de l'utilisateur : plusieurs projets par bien, la maçonnerie à part) ;
            # sans projet, l'investissement ne compte pour aucun projet (règle de l'utilisateur, 2026-12-07)
            b = next((x for x in d.get("parametres", {}).get("biens", []) if x.get("id") == out["bien"]), {})
            if doc["projet"] not in [p.get("id") for p in projets_de(b)]:
                raise ValueError("Projet inconnu pour ce bien : %s" % doc["projet"])
            out["projet"] = doc["projet"]
            if doc.get("contrat") not in (None, ""):
                # paiement d'un contrat du projet (2026-12-07 : le maçon payé par tranches ; plusieurs contrats par projet)
                pj = next(p for p in projets_de(b) if p.get("id") == doc["projet"])
                if doc["contrat"] not in [c.get("id") for c in pj.get("contrats") or [] if isinstance(c, dict)]:
                    raise ValueError("Contrat inconnu pour ce projet : %s" % doc["contrat"])
                out["contrat"] = doc["contrat"]
            if doc.get("devis") not in (None, ""):
                # achat réglé d'après un devis du projet (24/12, demande de l'utilisateur)
                pj = next(p for p in projets_de(b) if p.get("id") == doc["projet"])
                if doc["devis"] not in [v.get("id") for v in pj.get("devis") or [] if isinstance(v, dict)]:
                    raise ValueError("Devis inconnu pour ce projet : %s" % doc["devis"])
                out["devis"] = doc["devis"]
    if nature in ("depense", "paiement") and doc.get("dette") not in (None, ""):
        # paiement d'une dette (2026-12-02) : lien vers l'opération « dette » qu'il réduit
        if not RE_ID_DETTE.match(str(doc["dette"])):
            raise ValueError("Dette inconnue : %s" % doc["dette"])
        out["dette"] = str(doc["dette"])
    elif nature == "paiement":
        raise ValueError("Choisissez la dette remboursée.")
    if nature == "perte":
        out["motif"] = doc.get("motif") if doc.get("motif") in MOTIFS_PERTE else "autre"
    if nature in ("suspens", "regularisation") and doc.get("attendu") is True:
        out["attendu"] = True
    if nature in ("depense", "virement", "perte", "revenu", "regularisation") and doc.get("suspens") not in (None, ""):
        if not RE_ID_DETTE.match(str(doc["suspens"])):
            raise ValueError("Somme en suspens inconnue : %s" % doc["suspens"])
        out["suspens"] = str(doc["suspens"])
    elif nature == "regularisation":
        raise ValueError("Choisissez la somme en suspens à régulariser.")
    if nature == "revenu":
        out["cat_revenu"] = doc.get("cat_revenu") if doc.get("cat_revenu") in ids_revenus(d) else "autre"
        if doc.get("ponctuel") not in (None, "", 0):
            # « dont ponctuel » : part exceptionnelle d'un revenu courant reçu en un seul virement (rappel, bonus)
            part = montant_positif(doc.get("ponctuel"), "Part ponctuelle")
            if part >= montant:
                raise ValueError("La part ponctuelle doit être inférieure au montant.")
            out["ponctuel"] = part
            out["cat_ponctuel"] = doc.get("cat_ponctuel") if doc.get("cat_ponctuel") in ids_revenus(d) else "autre"
        mois = str(doc.get("mois") or "")
        if mois:
            # mois concerné (2026-11-30, demande de l'utilisateur : prime de novembre versée en décembre) : les indicateurs
            # la comptent dans ce mois ; le journal, les soldes et les relevés gardent la date. Même mois que la date = rien.
            if not RE_MOIS.match(mois):
                raise ValueError("Mois concerné invalide (format attendu AAAA-MM).")
            ecart = (int(mois[:4]) - int(date[:4])) * 12 + int(mois[5:7]) - int(date[5:7])
            if abs(ecart) > 12:
                raise ValueError("Mois concerné trop éloigné de la date (12 mois au plus).")
            if ecart:
                out["mois"] = mois
    if nature == "depense" and doc.get("pour"):
        # pour qui : un foyer (dépense commune) OU un ou plusieurs membres (part égale de chacun)
        pour, connus = doc["pour"] if isinstance(doc["pour"], list) else [doc["pour"]], ids_pour(d)
        vus = []
        for p in pour:
            if p not in connus:
                raise ValueError("Membre du foyer inconnu : %s" % p)
            if p not in vus:
                vus.append(p)
        # « moi » peut aller avec des membres (25/12 : Moi, chef de famille, se coche parmi les membres d'un foyer)
        if len(vus) > 1 and any(connus[p] in ("foyer", "aucun") for p in vus):
            raise ValueError("Une dépense commune au foyer ou faite ailleurs ne vise pas en plus un membre.")
        out["pour"] = vus
    if nature in ("depense", "revenu", "investissement") and doc.get("evenement"):
        if doc["evenement"] not in ids_de(d, "evenements"):
            raise ValueError("Événement inconnu : %s" % doc["evenement"])
        out["evenement"] = doc["evenement"]
    if doc.get("prog") and doc["prog"] in ids_de(d, "programmees") and RE_DATE.match(str(doc.get("prog_date") or "")):
        out["prog"], out["prog_date"] = doc["prog"], doc["prog_date"]
    if nature == "investissement" and out.get("bien") in ids_maisons(d):
        out["cat_maison"] = doc.get("cat_maison") if doc.get("cat_maison") in CAT_MAISON else deviner_cat_maison(libelle)
        # type de matériau et quantité (22/12, demande de l'utilisateur : « 3 sacs de ciment »)
        if doc.get("materiau") not in (None, ""):
            if not isinstance(doc["materiau"], str) or doc["materiau"] not in MATERIAUX:
                raise ValueError("Type de matériau inconnu : %s" % doc["materiau"])
            out["materiau"] = doc["materiau"]
        if doc.get("quantite") not in (None, "", 0):
            out["quantite"] = montant_positif(doc.get("quantite"), "Quantité")
            defaut = MATERIAUX[out["materiau"]]["unite"] if out.get("materiau") else "u"
            out["unite"] = doc.get("unite") if doc.get("unite") in UNITES_MATERIAU else defaut
    if nature in ("depense", "investissement") and doc.get("vehicule"):
        if doc["vehicule"] not in ids_vehicules(d):
            raise ValueError("Véhicule inconnu : %s" % doc["vehicule"])
        out["vehicule"] = doc["vehicule"]
        out["cat_vehicule"] = doc.get("cat_vehicule") if doc.get("cat_vehicule") in CAT_VEHICULE else "autre"
        for champ, quoi in (("km", "Kilométrage"), ("quantite", "Quantité")):
            if doc.get(champ) not in (None, "", 0):
                out[champ] = montant_positif(doc.get(champ), quoi)
        if "quantite" in out:
            out["unite"] = doc.get("unite") if doc.get("unite") in ("L", "u") else ("L" if out["cat_vehicule"] == "carburant" else "u")
    out["cree"] = str(doc.get("cree") or dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"))
    rem = texte(doc.get("remarque"), 300)
    if rem:
        out["remarque"] = rem
    return out


RE_DEVISE = re.compile(r"^[A-Z]{3}$")


def nettoyer_devises(liste):
    """Parités d'affichage : 1 unité de la devise = « taux » francs CFA (XAF, toujours 1)."""
    out, vus = [], set()
    for x in liste or []:
        code = str(x.get("code", "")).strip().upper()
        if not RE_DEVISE.match(code):
            raise ValueError("Code de devise invalide : %s (3 lettres, par exemple USD)." % code)
        if code in vus:
            raise ValueError("Devise en double : %s" % code)
        vus.add(code)
        if code == "XAF":
            taux = 1
        else:
            try:
                taux = float(x.get("taux"))
            except (TypeError, ValueError):
                raise ValueError("Parité invalide pour %s." % code)
            if not (0 < taux < 1e9):
                raise ValueError("Parité invalide pour %s : elle doit être positive." % code)
            taux = round(taux, 6)
        dv = {"code": code, "nom": texte(x.get("nom"), 40) or code, "symbole": texte(x.get("symbole"), 6) or code, "taux": taux}
        maj = str(x.get("maj") or "")
        if maj:
            if not RE_DATE.match(maj):
                raise ValueError("Date de parité invalide pour %s." % code)
            dv["maj"] = maj
        out.append(dv)
    if "XAF" not in vus:
        out.insert(0, {"code": "XAF", "nom": "Franc CFA", "symbole": "FCFA", "taux": 1})
    return out


def nettoyer_mots(liste):
    mots = []
    for m in (liste or [])[:300]:
        m = texte(m, 80)
        if m and m.lower() not in [k.lower() for k in mots]:
            mots.append(m)
    return mots


def nettoyer_revenus(liste):
    out, vus, noms = [], set(), set()
    for x in liste or []:
        rid, label = str(x.get("id", "")).strip(), texte(x.get("label"), 60)
        if not RE_ID.match(rid):
            raise ValueError("Identifiant de type de revenu invalide : %s" % rid)
        if not label:
            raise ValueError("Chaque type de revenu doit avoir un nom.")
        if rid in vus or label.lower() in noms:
            raise ValueError("Deux types de revenus portent le même nom : %s" % label)
        vus.add(rid); noms.add(label.lower())
        out.append({"id": rid, "label": label, "courant": bool(x.get("courant")),
                    "mots": nettoyer_mots(x.get("mots")) if rid != "autre" else []})
    if "autre" not in vus:
        out.append(dict(REVENUS_DEFAUT[-1]))
    return [x for x in out if x["id"] != "autre"] + [x for x in out if x["id"] == "autre"]


def nettoyer_evenements(liste, d):
    out, vus = [], set()
    for x in liste or []:
        eid, nom = str(x.get("id", "")).strip(), texte(x.get("nom"), 60)
        if not RE_ID.match(eid):
            raise ValueError("Identifiant d'événement invalide : %s" % eid)
        if not nom or eid in vus:
            raise ValueError("Chaque événement doit avoir un nom unique.")
        vus.add(eid)
        ev = {"id": eid, "nom": nom, "type": x.get("type") if x.get("type") in TYPES_EVENEMENT else "autre",
              "budget": montant_positif(x.get("budget") or 0, "Budget de %s" % nom, zero=True),
              "mots": nettoyer_mots(x.get("mots")), "note": texte(x.get("note"), 300)}
        for k in ("debut", "fin"):
            v = str(x.get(k) or "")
            if v and not RE_DATE.match(v):
                raise ValueError("Date invalide pour %s." % nom)
            ev[k] = v
        if ev["debut"] and ev["fin"] and ev["fin"] < ev["debut"]:
            raise ValueError("%s : la fin précède le début." % nom)
        if x.get("statut") in STATUTS_PROJET:
            ev["statut"] = x["statut"]   # projet sans bien (voyage, études…), 2026-12-04 : même statut qu'un projet
        taches = nettoyer_taches(x.get("taches"), nom)
        if taches:
            ev["taches"] = taches   # ce qui reste à faire (06/12), comme un projet sur un bien
        out.append(ev)
    manquants = {o.get("evenement") for o in d.get("operations", []) if o.get("evenement")} - vus
    if manquants:
        raise ValueError("Impossible de supprimer un événement qui a des opérations : %s" % ", ".join(sorted(manquants)))
    return out


def nettoyer_reports(liste, ignorees):
    """Échéances remises à plus tard : une date de rappel par échéance (la dernière donnée), 60 au plus."""
    out = {}
    for r in liste if isinstance(liste, list) else []:
        if not isinstance(r, dict):
            continue
        e, j = str(r.get("echeance") or ""), str(r.get("jusqua") or "")
        if RE_DATE.match(e) and RE_DATE.match(j) and j > e and e not in ignorees:
            out[e] = j
    return [{"echeance": e, "jusqua": out[e]} for e in sorted(out)][-60:]


def nettoyer_programmees(liste, d):
    out, vus = [], set()
    comptes = {c["id"]: c for c in d.get("parametres", {}).get("comptes", [])} or {"especes": {}}
    for x in liste or []:
        pid, lib = str(x.get("id", "")).strip(), texte(x.get("libelle"), 200)
        if not RE_ID.match(pid):
            raise ValueError("Identifiant d'opération programmée invalide : %s" % pid)
        if not lib or pid in vus:
            raise ValueError("Chaque opération programmée doit avoir un libellé unique.")
        vus.add(pid)
        nature = x.get("nature") if x.get("nature") in ("depense", "revenu") else "depense"
        mode = "interets" if x.get("mode") == "interets" else "fixe"
        compte = x.get("compte") if x.get("compte") in comptes else None
        if not compte:
            raise ValueError("%s : compte inconnu." % lib)
        if mode == "interets" and comptes[compte].get("taux") in (None, ""):
            raise ValueError("%s : le compte %s n'a pas de taux d'intérêt (Comptes et biens)." % (lib, comptes[compte].get("nom", compte)))
        try:
            periode, jour = int(x.get("periode") or 1), int(x.get("jour") or 1)
        except (TypeError, ValueError):
            raise ValueError("%s : périodicité ou jour invalide." % lib)
        if periode not in PERIODES_PROG or not 1 <= jour <= 31:
            raise ValueError("%s : périodicité ou jour invalide." % lib)
        debut, fin = str(x.get("debut") or ""), str(x.get("fin") or "")
        if not RE_DATE.match(debut) or (fin and not RE_DATE.match(fin)):
            raise ValueError("%s : date de début (obligatoire) ou de fin invalide." % lib)
        p = {"id": pid, "libelle": lib, "nature": nature, "mode": mode, "compte": compte, "periode": periode, "jour": jour,
             "debut": debut, "fin": fin, "actif": x.get("actif") is not False,
             "montant": montant_positif(x.get("montant") or 0, "Montant de %s" % lib, zero=(mode == "interets")),
             "ignorees": sorted({str(v) for v in (x.get("ignorees") or []) if RE_DATE.match(str(v))})[-60:]}
        reports = nettoyer_reports(x.get("reports"), p["ignorees"])
        if reports:
            p["reports"] = reports
        if nature == "depense":
            p["categorie"] = x.get("categorie") if x.get("categorie") in ids_postes(d) else "autre"
        else:
            p["cat_revenu"] = x.get("cat_revenu") if x.get("cat_revenu") in ids_revenus(d) else ("interets" if mode == "interets" else "autre")
        out.append(p)
    return out


def nettoyer_comptes(liste, d):
    comptes, vus, noms = [], set(), set()
    for x in liste or []:
        cid = str(x.get("id", "")).strip()
        nom = texte(x.get("nom"), 60)
        if not RE_ID.match(cid):
            raise ValueError("Identifiant de compte invalide : %s" % cid)
        if not nom:
            raise ValueError("Chaque compte doit avoir un nom.")
        if cid in vus or nom.lower() in noms:
            raise ValueError("Deux comptes portent le même nom : %s" % nom)
        vus.add(cid); noms.add(nom.lower())
        typ = x.get("type") if x.get("type") in TYPES_COMPTE else "courant"
        rel = {}
        for r in x.get("releves") or []:
            if not RE_DATE.match(str(r.get("date", ""))):
                raise ValueError("Date de relevé invalide pour %s." % nom)
            rel[r["date"]] = {"date": r["date"], "solde": montant_signe(r.get("solde"), "Solde du relevé de %s" % nom)}
            if RE_HEURE.match(str(r.get("heure") or "")):
                rel[r["date"]]["heure"] = r["heure"]   # heure où le solde a été noté (soldes du jour)
        c = {"id": cid, "nom": nom, "type": typ, "mots": nettoyer_mots(x.get("mots")),
             "releves": [rel[k] for k in sorted(rel)]}
        coul = str(x.get("couleur") or "")
        if RE_COULEUR.match(coul):
            c["couleur"] = coul
        dev = str(x.get("devise") or "").strip().upper()
        if dev and dev != "XAF":
            if not RE_DEVISE.match(dev):
                raise ValueError("Devise invalide pour %s : %s (3 lettres, par exemple USD)." % (nom, dev))
            c["devise"] = dev   # devise du compte (2026-12-04) : relevés et montants saisis dans cette devise
        if x.get("taux") not in (None, ""):
            c["taux"] = montant_positif(x.get("taux"), "Taux d'intérêt de %s" % nom, zero=True)
            c["periode"] = int(montant_positif(x.get("periode") or 12, "Période des intérêts"))
        if cid != "especes" and RE_DATE.match(str(x.get("supprime") or "")):
            c["supprime"] = x["supprime"]   # compte supprimé ce jour-là : masqué, rétablissable pendant le délai de la corbeille (purger_corbeille)
        if typ == "tiers":
            c["titulaire"] = texte(x.get("titulaire"), 60) or nom
            c["morale"] = bool(x.get("morale"))          # personne morale (association, famille, entreprise…)
            if x.get("sourdine"):
                c["sourdine"] = True   # solde négatif (avance) gardé dans le compte mais pas compté dans le patrimoine
        comptes.append(c)
    if "especes" not in vus:
        comptes.insert(0, json.loads(json.dumps(COMPTES_DEFAUT[0])))
    ops = d.get("operations", [])
    utilises = {o.get("compte") for o in ops} | {o.get("vers") for o in ops}
    manquants = (utilises - {None}) - {c["id"] for c in comptes}
    if manquants:
        raise ValueError("Impossible de supprimer un compte qui a des opérations : %s" % ", ".join(sorted(manquants)))
    return comptes


def nettoyer_fiche_bien(x, nom):
    """Vente, localisation, dimensions et documents d'un bien (2026-12-01, demande de l'utilisateur)."""
    out = {}
    vt = x.get("vente")
    if vt:
        if not isinstance(vt, dict) or not RE_DATE.match(str(vt.get("date") or "")):
            raise ValueError("Date de vente invalide pour %s." % nom)
        ech = str(vt.get("echeance") or "")
        if ech and not RE_DATE.match(ech):
            raise ValueError("Échéance de la vente invalide pour %s." % nom)
        out["vente"] = {"date": vt["date"], "prix": montant_positif(vt.get("prix"), "Prix de vente de %s" % nom),
                        "acheteur": texte(vt.get("acheteur"), 60), "echeance": ech}
    # achat payé en plusieurs tranches (05/12, demande de l'utilisateur) : le reste du prix d'achat (prix − achats notés au
    # journal) est dû au vendeur ; sans ce champ, le paiement est en une seule tranche (rien n'est dû)
    tr = x.get("tranches")
    if tr not in (None, "", False, 0):   # comme le test de vérité de JS : {} et [] sont examinés
        if not isinstance(tr, dict):
            raise ValueError("Paiement en tranches invalide pour %s." % nom)
        ech = str(tr.get("echeance") or "")
        if ech and not RE_DATE.match(ech):
            raise ValueError("Échéance du paiement de l'achat invalide pour %s." % nom)
        out["tranches"] = {"echeance": ech}
    gps = texte(x.get("gps"), 60)
    if gps:
        m = RE_GPS.match(gps)
        if not m or abs(float(m.group(1))) > 90 or abs(float(m.group(2))) > 180:
            raise ValueError("Position GPS invalide pour %s (ex. 12.1348, 15.0557)." % nom)
        out["gps"] = "%s, %s" % (m.group(1), m.group(2))
    for k, quoi in (("superficie", "Superficie"), ("longueur", "Longueur"), ("largeur", "Largeur")):
        if x.get(k) not in (None, "", 0):
            out[k] = montant_positif(x.get(k), "%s de %s" % (quoi, nom))
    # description (2026-12-04, demande de l'utilisateur) : lieu, vendeur, référence (titre foncier, immatriculation…), note
    for k, n in (("lieu", 100), ("vendeur", 60), ("reference", 60), ("note", 300)):
        v = texte(x.get(k), n)
        if v:
            out[k] = v
    docs = []
    for doc in x.get("documents") or []:
        did = str((doc or {}).get("id") or "")
        if not RE_DOC_ID.match(did):
            raise ValueError("Document invalide pour %s." % nom)
        try:
            taille = max(0, int(float(doc.get("taille") or 0)))
        except (TypeError, ValueError):
            taille = 0
        dd = str(doc.get("date") or "")
        docs.append({"id": did, "type": texte(doc.get("type"), 60) or "Autre", "nom": texte(doc.get("nom"), 120) or "document",
                     "date": dd if RE_DATE.match(dd) else "", "mime": texte(doc.get("mime"), 80), "taille": taille})
    if docs:
        out["documents"] = docs
    return out


STATUTS_PROJET = tuple(REGLES["statuts_projet"])   # app/regles.js


def nettoyer_suivi_projet(pj, nom):
    """Suivi d'un projet (2026-12-04, demande de l'utilisateur) : début des travaux, statut, avancement (%), responsable
    (maçon, entrepreneur, maître d'œuvre) et son contact. Champs absents = non renseignés."""
    out = {}
    deb = str(pj.get("debut") or "")
    if deb:
        if not RE_DATE.match(deb):
            raise ValueError("Date de début du projet invalide pour %s." % nom)
        out["debut"] = deb
    if pj.get("statut") in STATUTS_PROJET:
        out["statut"] = pj["statut"]
    av = pj.get("avancement")
    if av is not None and str(av).strip() != "":
        try:
            a = None if isinstance(av, bool) else float(av)
        except (TypeError, ValueError):
            a = None
        if a is None or not 0 <= a <= 100:
            raise ValueError("Avancement du projet invalide pour %s (0 à 100 %%)." % nom)
        out["avancement"] = int(math.floor(a + 0.5))   # comme Math.round (moteur.js)
    for k, n in (("responsable", 60), ("contact", 40)):
        v = texte(pj.get(k), n)
        if v:
            out[k] = v
    return out


def nettoyer_rapport(r, nom):
    """Rapport final d'un projet (24/12, demande de l'utilisateur) : date, surface construite (m²), note, et les restes
    ESTIMÉS des matériaux achetés [{materiau, unite, quantite}] ; ils ne changent aucun achat, ils servent à estimer le coût
    réel du projet (ce qui reste se réutilise). Absent ou vide = pas de rapport."""
    if r in (None, ""):
        return {}
    if not isinstance(r, dict):
        raise ValueError("Rapport du projet invalide pour %s." % nom)
    out = {}
    dt_ = str(r.get("date") or "")
    if dt_:
        if not RE_DATE.match(dt_):
            raise ValueError("Date du rapport invalide pour %s." % nom)
        out["date"] = dt_
    if r.get("surface") not in (None, "", 0):
        out["surface"] = montant_positif(r.get("surface"), "Surface du rapport de %s" % nom)
    note = texte(r.get("note"), 1000)
    if note:
        out["note"] = note
    restes = r.get("restes")
    if restes not in (None, ""):
        if not isinstance(restes, list) or len(restes) > 50:
            raise ValueError("Restes du rapport invalides pour %s." % nom)
        vus, liste = set(), []
        for x in restes:
            if not isinstance(x, dict) or not isinstance(x.get("materiau"), str) or x["materiau"] not in MATERIAUX:
                raise ValueError("Matériau inconnu dans le rapport de %s." % nom)
            u = x.get("unite") if x.get("unite") in UNITES_MATERIAU else MATERIAUX[x["materiau"]]["unite"]
            if (x["materiau"], u) in vus:
                raise ValueError("Matériau en double dans le rapport de %s : %s" % (nom, x["materiau"]))
            vus.add((x["materiau"], u))
            q = montant_positif(x.get("quantite") if x.get("quantite") not in (None, "") else 0, "Reste de %s dans le rapport de %s" % (x["materiau"], nom), zero=True)
            liste.append({"materiau": x["materiau"], "unite": u, "quantite": q})
        if liste:
            out["restes"] = liste
    return out


def projets_de(b):
    """Projets d'un bien (2026-12-06, demande de l'utilisateur : plusieurs projets nommés par bien, ex. la maçonnerie d'une
    maison à part) : liste « projets ». L'ancien champ « projet » (un seul, avant le 06/12) vaut le projet « p1 » ; celui,
    vide, qu'une maison gardait toujours ne compte pas."""
    if isinstance(b.get("projets"), list):
        return b["projets"]
    pj = b.get("projet")
    if isinstance(pj, dict) and (not b.get("maison") or pj.get("budget") or pj.get("echeance") or pj.get("note")
                                 or any(pj.get(k) not in (None, "") for k in ("debut", "statut", "avancement", "responsable", "contact"))):
        return [dict(pj, id="p1")]
    return []


def nettoyer_contrats(liste, nom):
    """Contrats d'un projet (2026-12-07, demande de l'utilisateur : le maçon à 180 000 payé par tranches, plusieurs contrats
    par projet) : [{id, nom, montant, contact}] ; chaque paiement (investissement) désigne son contrat (« contrat »)."""
    if liste in (None, ""):
        return []
    if not isinstance(liste, list) or len(liste) > 50:
        raise ValueError("Liste des contrats invalide pour %s." % nom)
    out, vus = [], set()
    for c in liste:
        if not isinstance(c, dict):
            raise ValueError("Contrat invalide pour %s." % nom)
        cid = str(c.get("id") or "").strip()
        if not RE_ID.match(cid) or cid in vus:
            raise ValueError("Identifiant de contrat invalide pour %s : %s" % (nom, cid))
        vus.add(cid)
        n = texte(c.get("nom"), 60)
        if not n:
            raise ValueError("Un contrat de %s n'a pas de nom." % nom)
        y = {"id": cid, "nom": n, "montant": montant_positif(c.get("montant"), "Montant du contrat « %s »" % n)}
        ct = texte(c.get("contact"), 40)
        if ct:
            y["contact"] = ct
        out.append(y)
    return out


def nettoyer_devis(liste, nom):
    """Devis d'un projet (24/12, demande de l'utilisateur) : [{id, nom, fournisseur, date, regle, lignes [{libelle,
    materiau, quantite, unite, pu}]}] ; « Réglé » note en une fois les achats du devis (investissements « devis » = id)."""
    if liste in (None, ""):
        return []
    if not isinstance(liste, list) or len(liste) > 50:
        raise ValueError("Liste des devis invalide pour %s." % nom)
    out, vus = [], set()
    for v in liste:
        if not isinstance(v, dict):
            raise ValueError("Devis invalide pour %s." % nom)
        vid = str(v.get("id") or "").strip()
        if not RE_ID.match(vid) or vid in vus:
            raise ValueError("Identifiant de devis invalide pour %s : %s" % (nom, vid))
        vus.add(vid)
        n = texte(v.get("nom"), 60)
        if not n:
            raise ValueError("Un devis de %s n'a pas de nom." % nom)
        y = {"id": vid, "nom": n}
        f = texte(v.get("fournisseur"), 60)
        if f:
            y["fournisseur"] = f
        for k in ("date", "regle"):
            x = str(v.get(k) or "")
            if x:
                if not RE_DATE.match(x):
                    raise ValueError("Date invalide dans le devis « %s »." % n)
                y[k] = x
        lignes = v.get("lignes")
        if lignes in (None, ""):
            lignes = []
        if not isinstance(lignes, list) or len(lignes) > 100:
            raise ValueError("Lignes du devis « %s » invalides." % n)
        y["lignes"] = []
        for l in lignes:
            if not isinstance(l, dict):
                raise ValueError("Ligne invalide dans le devis « %s »." % n)
            lib = texte(l.get("libelle"), 80)
            if not lib:
                raise ValueError("Une ligne du devis « %s » n'a pas de libellé." % n)
            z = {"libelle": lib}
            if l.get("materiau") not in (None, ""):
                if not isinstance(l["materiau"], str) or l["materiau"] not in MATERIAUX:
                    raise ValueError("Type de matériau inconnu dans le devis « %s » : %s" % (n, l["materiau"]))
                z["materiau"] = l["materiau"]
            z["quantite"] = montant_positif(l.get("quantite"), "Quantité de « %s » (devis « %s »)" % (lib, n))
            z["unite"] = l.get("unite") if l.get("unite") in UNITES_MATERIAU else (MATERIAUX[z["materiau"]]["unite"] if "materiau" in z else "u")
            z["pu"] = montant_positif(l.get("pu"), "Prix unitaire de « %s » (devis « %s »)" % (lib, n))
            y["lignes"].append(z)
        out.append(y)
    return out


def nettoyer_taches(liste, nom):
    """Ce qui reste à faire dans un projet (2026-12-06) : [{id, texte, fait, date_fait, cout (estimé, facultatif)}]."""
    if liste in (None, ""):
        return []
    if not isinstance(liste, list) or len(liste) > 300:
        raise ValueError("Liste des tâches invalide pour %s." % nom)
    out, vus = [], set()
    for t in liste:
        if not isinstance(t, dict):
            raise ValueError("Tâche invalide pour %s." % nom)
        tid = str(t.get("id") or "").strip()
        if not RE_ID.match(tid) or tid in vus:
            raise ValueError("Identifiant de tâche invalide pour %s : %s" % (nom, tid))
        vus.add(tid)
        tx = texte(t.get("texte"), 120)
        if not tx:
            raise ValueError("Une tâche de %s n'a pas de texte." % nom)
        y = {"id": tid, "texte": tx, "fait": t.get("fait") is True}
        fd = str(t.get("date_fait") or "")
        if y["fait"] and RE_DATE.match(fd):
            y["date_fait"] = fd
        if t.get("cout") not in (None, "", 0, False):
            y["cout"] = montant_positif(t.get("cout"), "Coût de la tâche « %s »" % tx)
        out.append(y)
    return out


def nettoyer_biens(liste, d):
    biens, vus = [], set()
    postes = ids_postes(d)
    for x in liste or []:
        bid = str(x.get("id", "")).strip()
        nom = texte(x.get("nom"), 60)
        if not RE_ID.match(bid):
            raise ValueError("Identifiant de bien invalide : %s" % bid)
        if not nom or bid in vus:
            raise ValueError("Chaque bien doit avoir un nom unique.")
        vus.add(bid)
        da = str(x.get("date_achat") or "")
        if da and not RE_DATE.match(da):
            raise ValueError("Date d'achat invalide pour %s." % nom)
        est = {}
        for e in x.get("estimations") or []:
            if not RE_DATE.match(str(e.get("date", ""))):
                raise ValueError("Date d'estimation invalide pour %s." % nom)
            est[e["date"]] = montant_positif(e.get("valeur"), "Valeur estimée de %s" % nom, zero=True)
        biens.append({"id": bid, "nom": nom, "type": x.get("type") if x.get("type") in TYPES_BIEN else "actif",
                      "date_achat": da, "prix_achat": montant_positif(x.get("prix_achat") or 0, "Prix d'achat de %s" % nom, zero=True),
                      "poste": x.get("poste") if x.get("poste") in postes else "",
                      "mots": nettoyer_mots(x.get("mots")),
                      "estimations": [{"date": k, "valeur": est[k]} for k in sorted(est)]})
        sorte = texte(x.get("sorte"), 40)
        if sorte and not x.get("vehicule") and not x.get("maison"):
            biens[-1]["sorte"] = sorte   # type choisi par l'utilisateur pour un bien simple (terrain, bétail…), 2026-12-01
        biens[-1].update(nettoyer_fiche_bien(x, nom))
        if x.get("vehicule"):
            vg = x.get("vidange") or {}
            def km(k, defaut=0):
                try:
                    return max(0, int(float(vg.get(k) or defaut)))
                except (TypeError, ValueError):
                    raise ValueError("Repère de vidange invalide pour %s." % nom)
            biens[-1]["vehicule"] = True
            biens[-1]["engin"] = x.get("engin") if x.get("engin") in ENGINS else "voiture"
            biens[-1]["vidange"] = {"intervalle": km("intervalle", 3000) or 3000, "dernier": km("dernier"), "prochain": km("prochain")}
            # carburant (2026-12-05) : type (essence par défaut) et prix du litre (700 FCFA par défaut, page) : litres calculés
            if x.get("carburant") in ("essence", "gasoil", "autre"):
                biens[-1]["carburant"] = x["carburant"]
            if x.get("prix_litre") not in (None, "", 0):
                biens[-1]["prix_litre"] = montant_positif(x.get("prix_litre"), "Prix du litre de %s" % nom)
        if x.get("maison"):
            biens[-1]["maison"] = True
        projets, pids = [], set()
        for pj in projets_de(x):
            if not isinstance(pj, dict):
                raise ValueError("Projet invalide pour %s." % nom)
            pid = str(pj.get("id") or "").strip()
            if not RE_ID.match(pid) or pid in pids:
                raise ValueError("Identifiant de projet invalide pour %s : %s" % (nom, pid))
            pids.add(pid)
            ech = str(pj.get("echeance") or "")
            if ech and not RE_DATE.match(ech):
                raise ValueError("Échéance du projet invalide pour %s." % nom)
            p = {"id": pid, "nom": texte(pj.get("nom"), 60), "budget": montant_positif(pj.get("budget") or 0, "Budget du projet", zero=True),
                 "echeance": ech, "note": texte(pj.get("note"), 300)}
            p.update(nettoyer_suivi_projet(pj, nom))
            taches = nettoyer_taches(pj.get("taches"), nom)
            if taches:
                p["taches"] = taches
            contrats = nettoyer_contrats(pj.get("contrats"), nom)
            if contrats:
                p["contrats"] = contrats
            rapport = nettoyer_rapport(pj.get("rapport"), nom)
            if rapport:
                p["rapport"] = rapport
            devis = nettoyer_devis(pj.get("devis"), nom)
            if devis:
                p["devis"] = devis
            regles = sorted({o.get("devis") for o in d.get("operations", []) if o.get("nature") == "investissement"
                             and o.get("bien") == bid and o.get("projet") == pid and o.get("devis")} - {v["id"] for v in devis})
            if regles:
                raise ValueError("Impossible de retirer un devis de %s qui a des achats notés : %s" % (nom, ", ".join(regles)))
            payes = sorted({o.get("contrat") for o in d.get("operations", []) if o.get("nature") == "investissement"
                            and o.get("bien") == bid and o.get("projet") == pid and o.get("contrat")} - {c["id"] for c in contrats})
            if payes:
                raise ValueError("Impossible de retirer un contrat de %s qui a des paiements : %s" % (nom, ", ".join(payes)))
            projets.append(p)
        if len(projets) > 50:
            raise ValueError("Trop de projets pour %s (50 au plus)." % nom)
        if projets:
            biens[-1]["projets"] = projets
        orphelins = sorted({o.get("projet") for o in d.get("operations", []) if o.get("nature") == "investissement"
                            and o.get("bien") == bid and o.get("projet")} - pids)
        if orphelins:
            raise ValueError("Impossible de retirer un projet de %s qui a des investissements : %s" % (nom, ", ".join(orphelins)))
    manquants = ({o.get("bien") for o in d.get("operations", []) if o.get("nature") in ("investissement", "cession") and o.get("bien")}
                 | {o.get("vehicule") for o in d.get("operations", []) if o.get("vehicule")}) - vus
    if manquants:
        raise ValueError("Impossible de supprimer un bien qui a des investissements : %s" % ", ".join(sorted(manquants)))
    return biens


# ---------------------------------------------------------------- réglages et retour en arrière
# Chaque changement de réglages garde l'état d'AVANT dans d["historique"] (20 derniers), avec les opérations qu'il a
# reclassées. {"restaurer": i} revient à l'état d'avant le changement i ; {"origine": true} remet les réglages
# d'origine (postes, types de revenus, budgets, parités) sans toucher aux opérations, comptes, biens, événements
# et opérations programmées. Restaurer est lui-même un changement : on peut donc l'annuler.
ROLES_MEMBRE = tuple(REGLES["roles_membre"])   # app/regles.js


def nettoyer_foyers(liste, d):
    """Foyers et leurs membres (épouse, enfants…) : identifiants uniques sur l'ensemble (champ « pour » des dépenses)."""
    out, vus, noms = [], set(), set()
    for f in liste or []:
        fid, nom = str(f.get("id", "")).strip(), texte(f.get("nom"), 60)
        if not RE_ID.match(fid) or fid in vus:
            raise ValueError("Identifiant de foyer invalide : %s" % fid)
        if not nom or nom.lower() in noms:
            raise ValueError("Chaque foyer doit avoir un nom unique.")
        vus.add(fid)
        noms.add(nom.lower())
        membres = []
        for m in f.get("membres") or []:
            mid, mnom = str(m.get("id", "")).strip(), texte(m.get("nom"), 60)
            if not RE_ID.match(mid) or mid in vus:
                raise ValueError("Identifiant de membre invalide : %s" % mid)
            if not mnom:
                raise ValueError("Chaque membre du foyer doit avoir un prénom.")
            vus.add(mid)
            nais = str(m.get("naissance") or "")
            if nais and not RE_DATE.match(nais):
                raise ValueError("Date de naissance invalide pour %s." % mnom)
            membres.append({"id": mid, "nom": mnom, "role": m.get("role") if m.get("role") in ROLES_MEMBRE else "autre",
                            "naissance": nais, "mots": nettoyer_mots(m.get("mots"))})
        out.append({"id": fid, "nom": nom, "membres": membres})
    manquants = {p for o in d.get("operations", []) for p in (o.get("pour") or [])} - vus - {"moi", "aucun"}
    if manquants:
        raise ValueError("Impossible de supprimer un foyer ou un membre qui a des dépenses : %s" % ", ".join(sorted(manquants)))
    return out


SECTIONS_REGLAGES = ("postes", "budgets", "revenus", "evenements", "programmees", "comptes", "biens", "devises", "foyers")
NOMS_SECTIONS = {"foyers": "foyers", "postes": "postes", "budgets": "budgets", "revenus": "types de revenus", "evenements": "événements",
                 "programmees": "opérations programmées", "comptes": "comptes", "biens": "biens", "devises": "parités"}
GARDER_HISTORIQUE = REGLES["garder_historique"]   # app/regles.js


def defauts_sections(d):
    """État d'une section absente d'un point d'historique (point plus ancien que la section) : celui de l'installation."""
    return {"postes": POSTES_DEFAUT, "budgets": {}, "revenus": REVENUS_DEFAUT, "evenements": [], "programmees": [],
            "comptes": COMPTES_DEFAUT, "biens": [], "devises": None,
            "foyers": d.get("parametres", {}).get("foyers", [])}   # point d'avant les foyers : on les garde


def regler(d, corps, resume=None):
    if corps.get("origine"):
        return regler(d, {"postes": json.loads(json.dumps(POSTES_DEFAUT)), "budgets": {},
                          "revenus": json.loads(json.dumps(REVENUS_DEFAUT)), "devises": None}, "retour aux réglages d'origine")
    if corps.get("restaurer") is not None:
        h = d.get("historique") or []
        try:
            e = h[int(corps["restaurer"])]
        except (TypeError, ValueError, IndexError):
            raise ValueError("Point de restauration introuvable.")
        snap = e.get("parametres") or {}
        defauts = defauts_sections(d)
        c2 = {k: json.loads(json.dumps(snap[k] if k in snap else defauts[k])) for k in SECTIONS_REGLAGES}
        c2["retablir"] = e.get("ops") or {}
        return regler(d, c2, "retour en arrière")
    if corps.get("retablir_sections") is not None:
        # retour en arrière par type de réglage (2026-12-01, demande de l'utilisateur) : {"postes": rang, "foyers": rang…},
        # chaque section revient à son état d'avant le point d'historique indiqué (son dernier changement, choisi par l'écran)
        rs = corps["retablir_sections"]
        if not isinstance(rs, dict) or not rs:
            raise ValueError("Aucun réglage choisi.")
        h = d.get("historique") or []
        defauts = defauts_sections(d)
        c2, ops = {}, {}
        for k in SECTIONS_REGLAGES:
            if k not in rs:
                continue
            i = rs[k]
            if isinstance(i, bool) or not isinstance(i, int) or not 0 <= i < len(h):
                raise ValueError("Point de restauration introuvable.")
            snap = h[i].get("parametres") or {}
            c2[k] = json.loads(json.dumps(snap[k] if k in snap else defauts[k]))
            champ = {"postes": "categorie", "revenus": "cat_revenu"}.get(k)
            for oid, vals in (h[i].get("ops") or {}).items() if champ else ():
                if champ in vals:
                    ops.setdefault(oid, {})[champ] = vals[champ]
        inconnus = [k for k in rs if k not in SECTIONS_REGLAGES]
        if inconnus:
            raise ValueError("Réglage inconnu : %s" % ", ".join(sorted(map(str, inconnus))))
        c2["retablir"] = ops
        return regler(d, c2, "retour en arrière (%s)" % ", ".join(NOMS_SECTIONS[k] for k in SECTIONS_REGLAGES if k in c2))
    prm = d.setdefault("parametres", {})
    avant = json.loads(json.dumps({k: v for k, v in prm.items() if k != "rev"}))
    modifs = {}   # opérations reclassées par ce changement : {id: {champ: ancienne valeur}}, pour pouvoir revenir en arrière
    def noter(x, champ):
        modifs.setdefault(x.get("id"), {}).setdefault(champ, x.get(champ))
    if "postes" in corps:
        postes, vus, noms = [], set(), set()
        for x in corps.get("postes") or []:
            pid = str(x.get("id", "")).strip()
            label = str(x.get("label", "")).strip()[:60]
            if not RE_ID.match(pid):
                raise ValueError("Identifiant de poste invalide : %s" % pid)
            if not label:
                raise ValueError("Chaque poste doit avoir un nom.")
            if pid in vus or label.lower() in noms:
                raise ValueError("Deux postes portent le même nom : %s" % label)
            vus.add(pid); noms.add(label.lower())
            coul = str(x.get("couleur", "#9a968c"))
            postes.append({"id": pid, "label": label,
                           "couleur": coul if RE_COULEUR.match(coul) else "#9a968c",
                           "mots": nettoyer_mots(x.get("mots")) if pid != "autre" else []})
            # pour qui, par défaut (2026-11-27) : moi, foyer (commun), general (dépense générale, hors foyer) ; absent = à préciser
            if x.get("pour") in ("moi", "foyer", "general"):
                postes[-1]["pour"] = x["pour"]
        if "autre" not in vus:
            postes.append(dict(POSTES_DEFAUT[-1]))
        else:  # « Autre » reste toujours en dernier
            postes = [x for x in postes if x["id"] != "autre"] + [x for x in postes if x["id"] == "autre"]
        prm["postes"] = postes
    ids = ids_postes(d)
    # déplacement des lignes des postes supprimés : {"ancien": "nouveau"}
    deplacer = {str(k): str(v) for k, v in (corps.get("deplacer") or {}).items()}
    n = 0
    for x in d["operations"]:
        if x.get("nature") != "depense":
            continue
        c = x.get("categorie")
        cible = deplacer.get(c, c)
        if cible not in ids:
            cible = "autre"
        if cible != c:
            noter(x, "categorie")
            x["categorie"] = cible
            marquer(d, x)
            n += 1
    if "budgets" in corps:
        budgets = {}
        for k, v in (corps.get("budgets") or {}).items():
            if k not in ids:
                continue
            try:
                v = int(round(float(v)))
            except (TypeError, ValueError):
                raise ValueError("Budget invalide pour %s." % k)
            if v > 0:
                budgets[k] = v
        prm["budgets"] = budgets
    else:
        prm["budgets"] = {k: v for k, v in (prm.get("budgets") or {}).items() if k in ids}
    if "revenus" in corps:
        prm["revenus"] = nettoyer_revenus(corps.get("revenus"))
        rids = ids_revenus(d)
        for x in d["operations"]:   # type de revenu supprimé : ses lignes vont dans « Autre revenu »
            if x.get("nature") == "revenu" and x.get("cat_revenu") and x["cat_revenu"] not in rids:
                noter(x, "cat_revenu")
                x["cat_revenu"] = "autre"
                marquer(d, x)
                n += 1
            if x.get("nature") == "revenu" and x.get("cat_ponctuel") and x["cat_ponctuel"] not in rids:
                noter(x, "cat_ponctuel")
                x["cat_ponctuel"] = "autre"
                marquer(d, x)
                n += 1
    if "evenements" in corps:
        prm["evenements"] = nettoyer_evenements(corps.get("evenements"), d)
    if "programmees" in corps:
        prm["programmees"] = nettoyer_programmees(corps.get("programmees"), d)
    if "foyers" in corps:
        prm["foyers"] = nettoyer_foyers(corps.get("foyers"), d)
    if "comptes" in corps:
        prm["comptes"] = nettoyer_comptes(corps.get("comptes"), d)
    if "biens" in corps:
        prm["biens"] = nettoyer_biens(corps.get("biens"), d)
    if "devises" in corps:
        if corps["devises"] is None:   # parités par défaut de l'application
            prm.pop("devises", None)
        else:
            prm["devises"] = nettoyer_devises(corps.get("devises"))
    for b in prm.get("biens", []):  # un poste supprimé ne reste pas lié à un bien
        if b.get("poste") and b["poste"] not in ids:
            b["poste"] = ""
    # retour en arrière : les lignes reclassées par le changement annulé retrouvent leur poste / type de revenu
    for oid, vals in (corps.get("retablir") or {}).items():
        x = next((o for o in d["operations"] if o.get("id") == oid), None)
        if not x:
            continue
        if x.get("nature") == "depense" and vals.get("categorie") in ids_postes(d) and x.get("categorie") != vals["categorie"]:
            x["categorie"] = vals["categorie"]
            marquer(d, x)
        if x.get("nature") == "revenu" and "cat_revenu" in vals and (vals["cat_revenu"] in ids_revenus(d) or not vals["cat_revenu"]):
            x["cat_revenu"] = vals["cat_revenu"] or "autre"
            marquer(d, x)
    marquer_parametres(d)
    h = d.setdefault("historique", [])
    h.append({"date": horodatage(), "resume": resume or ", ".join(NOMS_SECTIONS[k] for k in SECTIONS_REGLAGES if k in corps) or "réglages",
              "parametres": avant, "ops": modifs})
    del h[:-GARDER_HISTORIQUE]
    return {"parametres": prm, "deplacees": n}


# ---------------------------------------------------------------- HTTP
# ---------------------------------------------------------------- onglets ouverts sur l'ordinateur
# Chaque onglet Daftar de l'ordinateur garde une connexion /api/onglet ouverte (flux d'événements). Le lanceur
# « appya » demande /api/onglets/rappel : s'il y a déjà un onglet, celui-ci se signale (notification, titre)
# au lieu qu'un nouvel onglet soit ouvert. Les téléphones ne s'inscrivent pas (client non local).
ONGLETS = {}                      # identifiant de connexion -> {"file": queue.Queue, "notif": bool}
VERROU_ONGLETS = threading.Lock()


def etat_onglets():
    with VERROU_ONGLETS:
        return {"ouverts": len(ONGLETS), "notif": any(o["notif"] for o in ONGLETS.values())}


class Gestionnaire(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".webmanifest": "application/manifest+json", ".js": "text/javascript"}

    _statique = False

    def __init__(self, *a, **kw):
        super().__init__(*a, directory=APP, **kw)

    def log_message(self, fmt, *args):  # journal discret
        if "/api/" in (self.path or ""):
            sys.stderr.write("  %s %s\n" % (self.command, self.path))

    def end_headers(self):
        # données : jamais gardées par le navigateur ; fichiers de l'application : gardés mais revérifiés à chaque emploi
        # (réponse 304 s'ils n'ont pas changé), pour ne pas renvoyer 850 Ko au téléphone à chaque ouverture (31/12)
        self.send_header("Cache-Control", "no-cache" if self._statique else "no-store")
        super().end_headers()

    def _json(self, code, obj):
        corps = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        # tout le carnet (≈ 440 Ko) tient en ≈ 50 Ko compressé : synchronisation du téléphone plus légère (31/12)
        if len(corps) > 10_000 and "gzip" in (self.headers.get("Accept-Encoding") or ""):
            corps = gzip.compress(corps, 4)
            self.send_header("Content-Encoding", "gzip")
        self.send_header("Vary", "Accept-Encoding")
        self.send_header("Content-Length", str(len(corps)))
        self.end_headers()
        self.wfile.write(corps)

    def _corps(self, liste=False, max_n=2_000_000):
        """Corps JSON de la requête : un objet (ou, si liste, un objet ou une liste d'objets). Autre chose → ValueError
        (400), et non une erreur du serveur (500) plus loin (2026-11-27 : une liste envoyée à /api/reclasser)."""
        n = int(self.headers.get("Content-Length") or 0)
        if n > max_n:
            raise ValueError("Requête trop volumineuse.")
        corps = json.loads(self.rfile.read(n) or b"{}")
        if isinstance(corps, dict) or (liste and isinstance(corps, list) and all(isinstance(x, dict) for x in corps)):
            return corps
        raise ValueError("Corps de requête invalide : un objet JSON est attendu%s." % (" (ou une liste d'objets)" if liste else ""))

    def _origine_ok(self):
        # refuse les requêtes d'écriture venant d'un autre site ouvert dans le navigateur
        o = self.headers.get("Origin")
        if not o:
            return True
        h = urlparse(o).netloc
        return h == self.headers.get("Host")

    def _client_local(self):
        try:
            return ipaddress.ip_address(self.client_address[0]).is_loopback
        except ValueError:
            return False

    def _page_cle(self, erreur=False):
        corps = (PAGE_CLE % ('<p class="err">Clé incorrecte.</p>' if erreur else "")).encode("utf-8")
        self.send_response(401)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(corps)))
        self.end_headers()
        self.wfile.write(corps)

    def _document_ajouter(self):
        """POST /api/documents?bien=…&type=…&nom=… : corps = le fichier (image ou PDF). Il est rangé dans
        donnees/documents/<id> et décrit dans le bien (documents : id, type, nom, date, mime, taille)."""
        q = parse_qs(urlparse(self.path).query)
        n = int(self.headers.get("Content-Length") or 0)
        if n <= 0 or n > TAILLE_DOC_MAX:
            return self._json(400, {"erreur": "Document vide ou trop lourd (%d Mo au plus)." % (TAILLE_DOC_MAX // 1_000_000)})
        data = self.rfile.read(n)
        mime = (self.headers.get("Content-Type") or "").split(";")[0].strip()
        if not (mime.startswith("image/") or mime == "application/pdf"):
            return self._json(400, {"erreur": "Seuls les images et les PDF sont acceptés."})
        bid = q.get("bien", [""])[0]
        did = secrets.token_hex(8)

        def ajouter(d):
            b = next((x for x in d.get("parametres", {}).get("biens", []) if x.get("id") == bid), None)
            if not b:
                raise KeyError(bid)
            doc = {"id": did, "type": texte(q.get("type", [""])[0], 60) or "Autre", "nom": texte(q.get("nom", [""])[0], 120) or "document",
                   "date": dt.date.today().isoformat(), "mime": mime, "taille": len(data)}
            os.makedirs(DOCUMENTS, exist_ok=True)
            with open(os.path.join(DOCUMENTS, did), "wb") as f:
                f.write(data)
            b.setdefault("documents", []).append(doc)
            marquer_parametres(d)
            return doc
        return self._ecriture(ajouter)

    def _controle(self):
        """Contrôle d'accès commun à toutes les requêtes. Retourne False si une réponse
        de refus (ou de redirection) a déjà été envoyée."""
        if not hote_autorise(self.headers.get("Host")):
            self._json(403, {"erreur": "Nom d'hôte refusé."})
            return False
        if not RESEAU or self._client_local():
            return True
        u = urlparse(self.path)
        donnee = parse_qs(u.query).get("cle", [""])[0].strip().lower()
        if donnee:
            if hmac.compare_digest(donnee.encode(), CLE.encode()):
                # la clé passe dans un cookie et disparaît de la barre d'adresse
                self.send_response(303)
                self.send_header("Location", u.path or "/")
                self.send_header("Set-Cookie", "cle=%s; Path=/; Max-Age=31536000; HttpOnly; SameSite=Lax" % CLE)
                self.send_header("Content-Length", "0")
                self.end_headers()
            else:
                time.sleep(1)  # freine les essais au hasard
                self._page_cle(erreur=True)
            return False
        c = SimpleCookie()
        try:
            c.load(self.headers.get("Cookie") or "")
        except Exception:  # noqa — cookie mal formé : traité comme absent
            pass
        if "cle" in c and hmac.compare_digest(c["cle"].value.encode(), CLE.encode()):
            return True
        if u.path.startswith("/api/"):
            self._json(401, {"erreur": "Accès protégé : ouvrez le lien avec la clé "
                                       "(tapez daftar etat sur l'ordinateur)."})
        else:
            self._page_cle()
        return False

    def do_HEAD(self):
        if self._controle():
            self._statique = True
            super().do_HEAD()

    def do_GET(self):
        if not self._controle():
            return
        p = urlparse(self.path).path
        if p == "/api/donnees":
            with VERROU:
                d = lire()
            return self._json(200, d)
        if p == "/api/corbeille":
            with VERROU:
                d = lire()
            return self._json(200, etat_corbeille(d))
        m = re.match(r"^/api/documents/([0-9a-f]{16})$", p)
        if m:   # document scanné d'un bien : servi tel quel (image, PDF)
            with VERROU:
                doc = next((x for b in lire().get("parametres", {}).get("biens", []) for x in b.get("documents") or [] if x.get("id") == m.group(1)), None)
            chemin = os.path.join(DOCUMENTS, m.group(1))
            if not doc or not os.path.exists(chemin):
                return self._json(404, {"erreur": "Document introuvable."})
            with open(chemin, "rb") as f:
                data = f.read()
            self.send_response(200)
            self.send_header("Content-Type", doc.get("mime") or "application/octet-stream")
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Content-Disposition", "inline; filename*=UTF-8''%s" % quote(doc.get("nom") or "document"))
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Content-Security-Policy", "sandbox")
            self.end_headers()
            self.wfile.write(data)
            return
        if p == "/api/historique":   # téléphone relié : il ne garde pas l'historique, il le lit ici pour revenir en arrière
            with VERROU:
                d = lire()
            return self._json(200, resume_historique(d))
        if p == "/api/info":
            return self._json(200, {"version": VERSION, "nom": VERSION_NOM, "fichier": FICHIER, "sauvegardes": SAUVEGARDES, "app": APP_ID,
                                    "reseau": RESEAU})
        if p == "/api/sauvegardes-auto":
            with VERROU:
                return self._json(200, {"heure": heure_sauv_auto(), "garder": GARDER_SAUV_AUTO, "sauvegardes": liste_sauv_auto()})
        m = re.match(r"^/api/sauvegardes-auto/((?:sauvegarde|avant-import)-[\w-]+\.json)$", p)
        if m and (RE_SAUV_AUTO.match(m.group(1)) or RE_AVANT_IMPORT.match(m.group(1))):
            chemin = os.path.join(SAUVEGARDES, m.group(1))
            try:
                with open(chemin, "rb") as f:
                    corps = f.read()
            except OSError:
                return self._json(404, {"erreur": "Sauvegarde introuvable (élaguée ?)."})
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Disposition", 'attachment; filename="daftar-%s"' % m.group(1))
            self.send_header("Content-Length", str(len(corps)))
            self.end_headers()
            self.wfile.write(corps)
            return
        if p == "/api/onglet" and self._client_local():
            q = parse_qs(urlparse(self.path).query)
            return self._flux_onglet(q.get("id", [""])[0][:40] or uuid.uuid4().hex, q.get("notif", [""])[0] == "granted")
        if p == "/api/onglets" and self._client_local():
            return self._json(200, etat_onglets())
        if p.startswith("/api/"):
            return self._json(404, {"erreur": "Adresse inconnue."})
        self._statique = True
        return super().do_GET()

    def _flux_onglet(self, cle, notif):
        """Flux d'événements (text/event-stream) tenu ouvert tant que l'onglet est ouvert."""
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream; charset=utf-8")
        self.end_headers()
        moi = {"file": queue.Queue(), "notif": notif}
        file = moi["file"]
        with VERROU_ONGLETS:
            ONGLETS[cle] = moi   # une reconnexion du même onglet remplace l'ancienne entrée
        try:
            self.wfile.write(b"retry: 1000\n\n")
            self.wfile.flush()
            while True:
                try:
                    evt = file.get(timeout=5)
                    self.wfile.write(("event: %s\ndata: {}\n\n" % evt).encode())
                except queue.Empty:
                    self.wfile.write(b": ping\n\n")   # détecte un onglet fermé
                self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError, OSError):
            pass
        finally:
            with VERROU_ONGLETS:
                if ONGLETS.get(cle) is moi:
                    del ONGLETS[cle]
            self.close_connection = True

    def _ecriture(self, action):
        if not self._origine_ok():
            return self._json(403, {"erreur": "Origine refusée."})
        try:
            with VERROU:
                d = lire()
                purger_corbeille(d)
                res = action(d)
                ecrire(d)
            return self._json(200, res)
        except KeyError:
            return self._json(404, {"erreur": "Ligne introuvable (déjà supprimée ?)."})
        except ValueError as e:
            return self._json(400, {"erreur": str(e)})
        except Exception as e:  # noqa
            return self._json(500, {"erreur": "Erreur du serveur : %s" % e})

    def do_POST(self):
        if not self._controle():
            return
        p = urlparse(self.path).path
        if p == "/api/operations":
            try:
                corps = self._corps(liste=True)
            except ValueError as e:
                return self._json(400, {"erreur": str(e)})
            lignes = corps if isinstance(corps, list) else [corps]

            def ajouter(d):  # un lot est tout ou rien : la validation précède tout ajout
                nouv = [{"id": uuid.uuid4().hex[:12], **nettoyer(doc, d)} for doc in lignes]
                for o in nouv:
                    marquer(d, o)
                d["operations"].extend(nouv)
                return nouv if isinstance(corps, list) else nouv[0]
            return self._ecriture(ajouter)
        if p == "/api/onglets/ferme" and self._client_local():   # envoyé par l'onglet qui se ferme
            n = int(self.headers.get("Content-Length") or 0)
            cle = self.rfile.read(min(n, 100)).decode("utf-8", "replace").strip()
            with VERROU_ONGLETS:
                ONGLETS.pop(cle, None)
            return self._json(200, etat_onglets())
        if p == "/api/onglets/rappel" and self._client_local():
            if not self._origine_ok():
                return self._json(403, {"erreur": "Origine refusée."})
            with VERROU_ONGLETS:
                for o in ONGLETS.values():
                    o["file"].put("rappel")
            return self._json(200, etat_onglets())
        if p == "/api/sync":
            try:
                corps = self._corps()
            except ValueError as e:
                return self._json(400, {"erreur": str(e)})
            return self._ecriture(lambda d: synchroniser(d, corps))
        if p == "/api/corbeille":
            try:
                corps = self._corps()
            except ValueError as e:
                return self._json(400, {"erreur": str(e)})
            return self._ecriture(lambda d: corbeille(d, corps))
        if p == "/api/documents":
            return self._document_ajouter()
        if p == "/api/importer":
            try:
                corps = self._corps(max_n=60_000_000)
            except ValueError as e:
                return self._json(400, {"erreur": str(e)})
            return self._ecriture(lambda d: importer(d, corps))
        if p == "/api/reclasser":
            # {"changements": [{"id": ..., "categorie": ...}, ...]} — dépenses seulement, appliqué en une fois
            try:
                corps = self._corps()
            except ValueError as e:
                return self._json(400, {"erreur": str(e)})

            def reclasser(d):
                ids = ids_postes(d)
                voulu = {}
                changements = corps.get("changements") or []
                if not isinstance(changements, list) or not all(isinstance(c, dict) for c in changements):
                    raise ValueError("« changements » doit être une liste de {id, categorie}.")
                for c in changements:
                    if c.get("categorie") not in ids:
                        raise ValueError("Poste inconnu : %s" % c.get("categorie"))
                    voulu[str(c.get("id"))] = c["categorie"]
                n = 0
                for x in d["operations"]:
                    if x.get("id") in voulu and x.get("nature") == "depense" and x.get("categorie") != voulu[x["id"]]:
                        x["categorie"] = voulu[x["id"]]
                        marquer(d, x)
                        n += 1
                return {"modifiees": n}
            return self._ecriture(reclasser)
        return self._json(404, {"erreur": "Adresse inconnue."})

    def do_PUT(self):
        if not self._controle():
            return
        p = urlparse(self.path).path
        try:
            corps = self._corps()
        except ValueError as e:
            return self._json(400, {"erreur": str(e)})
        m = re.match(r"^/api/operations/([\w-]+)$", p)
        if m:
            ident = m.group(1)

            def remplacer(d):
                for i, x in enumerate(d["operations"]):
                    if x.get("id") == ident:
                        d["operations"][i] = marquer(d, {"id": ident, **nettoyer(corps, d)})
                        return d["operations"][i]
                raise KeyError(ident)
            return self._ecriture(remplacer)
        if p == "/api/parametres":
            return self._ecriture(lambda d: regler(d, corps))
        if p == "/api/sauvegardes-auto":   # {"heure": "HH:MM"} : heure de la sauvegarde du jour (gardée hors de carnet.json)
            if not self._origine_ok():
                return self._json(403, {"erreur": "Origine refusée."})
            try:
                with VERROU:
                    regler_heure_sauv_auto(corps.get("heure"))
                    return self._json(200, {"heure": heure_sauv_auto(), "garder": GARDER_SAUV_AUTO, "sauvegardes": liste_sauv_auto()})
            except ValueError as e:
                return self._json(400, {"erreur": str(e)})
        return self._json(404, {"erreur": "Adresse inconnue."})

    def do_DELETE(self):
        if not self._controle():
            return
        p = urlparse(self.path).path
        md = re.match(r"^/api/documents/([0-9a-f]{16})$", p)
        if md:
            def retirer(d):
                for b in d.get("parametres", {}).get("biens", []):
                    if any(x.get("id") == md.group(1) for x in b.get("documents") or []):
                        b["documents"] = [x for x in b["documents"] if x.get("id") != md.group(1)]
                        if not b["documents"]:
                            del b["documents"]
                        marquer_parametres(d)
                        try:
                            os.remove(os.path.join(DOCUMENTS, md.group(1)))
                        except OSError as e:
                            print("document déjà absent :", e)
                        return {"supprime": md.group(1)}
                raise KeyError(md.group(1))
            return self._ecriture(retirer)
        m = re.match(r"^/api/operations/([\w-]+)$", p)
        if not m:
            return self._json(404, {"erreur": "Adresse inconnue."})
        ident = m.group(1)

        def supprimer(d):
            ex = next((x for x in d["operations"] if x.get("id") == ident), None)
            if ex is None:
                raise KeyError(ident)
            d["operations"] = [x for x in d["operations"] if x.get("id") != ident]
            mettre_a_la_corbeille(d, ex)   # effacée pour de bon seulement à la fin du délai, ou en vidant la corbeille
            d["supprimees"] = [t for t in d.setdefault("supprimees", []) if t["id"] != ident] + [marquer(d, {"id": ident})]
            return {"supprime": ident}
        return self._ecriture(supprimer)


# ---------------------------------------------------------------- démarrage
def deja_lance(port):
    import urllib.request
    try:
        with urllib.request.urlopen("http://127.0.0.1:%d/api/info" % port, timeout=1) as r:
            return json.load(r).get("app") == APP_ID
    except Exception:
        return False


def ip_locale():
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("10.255.255.255", 1))
        return s.getsockname()[0]
    except Exception:
        return None
    finally:
        s.close()


def main():
    ap = argparse.ArgumentParser(description="Daftar — serveur local")
    ap.add_argument("--port", type=int, default=8780)
    ap.add_argument("--reseau", action="store_true", help="accessible depuis les autres appareils du même réseau")
    ap.add_argument("--sans-navigateur", action="store_true")
    a = ap.parse_args()

    if sys.version_info < (3, 8):
        sys.exit("Python 3.8 ou plus récent est nécessaire.")

    if deja_lance(a.port):
        url = "http://localhost:%d" % a.port
        print("Le carnet tourne déjà : %s" % url)
        if not a.sans_navigateur:
            webbrowser.open(url)
        return

    # Daftar ne lit que le format 5 : les conversions des anciens formats (v1 à v4) et la reprise de l'ancien
    # Carnet du véhicule ont été retirées le 2026-11-14, une fois toutes les données converties.
    d = lire()
    if d.get("version") != 5 or not isinstance(d.get("operations"), list):
        sys.exit("Format de données non reconnu (version %s) dans %s : Daftar %s ne lit que le format 5."
                 % (d.get("version"), FICHIER, VERSION_NOM + " " + VERSION))

    with VERROU:
        # corbeille plus vieille que le délai choisi : effacée pour de bon ; anciens « Versé au compte de » : convertis
        if purger_corbeille(d) | bool(convertir_versements_tiers(d)):
            ecrire(d)
        sauv_auto_si_dues()   # ordinateur éteint à l'heure de la sauvegarde : carnet.json inchangé depuis = l'état à cet instant
        copier_miroir()   # au démarrage : rattrape les écritures faites pendant que le disque miroir était absent
    threading.Thread(target=sauv_auto_en_continu, daemon=True).start()

    global RESEAU, CLE
    if a.reseau:
        RESEAU, CLE = True, cle_reseau()  # créée avant l'ouverture du port : les scripts la lisent ensuite

    hote = "0.0.0.0" if a.reseau else "127.0.0.1"
    serveur = None
    for port in range(a.port, a.port + 10):
        try:
            serveur = ThreadingHTTPServer((hote, port), Gestionnaire)
            break
        except OSError:
            continue
    if not serveur:
        sys.exit("Aucun port libre entre %d et %d." % (a.port, a.port + 9))
    port = serveur.server_address[1]
    url = "http://localhost:%d" % port

    print("")
    print("  Daftar %s %s" % (VERSION_NOM, VERSION))
    print("  Ouvert sur        : %s" % url)
    if a.reseau:
        ip = ip_locale()
        if ip:
            print("  Depuis le téléphone (même Wi-Fi) : http://%s:%d/?cle=%s" % (ip, port, CLE))
        print("  (clé d'accès dans %s ; les autres appareils ne voient rien sans elle)" % FICHIER_CLE)
    print("  Données           : %s" % FICHIER)
    print("  Copie miroir      : %s" % (os.path.join(dossier_miroir(), "carnet.json") if dossier_miroir() else "aucune"))
    print("  Pour arrêter      : Ctrl+C (ou : daftar arreter)")
    print("")

    # mémorise l'adresse réelle pour le lanceur (utile si le port 8780 était pris)
    try:
        os.makedirs(DONNEES, exist_ok=True)
        with open(os.path.join(DONNEES, ".adresse"), "w") as f:
            f.write(url + "\n")
    except OSError:
        pass

    # arrêt propre quand systemd envoie SIGTERM
    def _arret(*_):
        raise KeyboardInterrupt
    signal.signal(signal.SIGTERM, _arret)

    if not a.sans_navigateur:
        threading.Timer(0.8, lambda: webbrowser.open(url)).start()
    try:
        serveur.serve_forever()
    except KeyboardInterrupt:
        print("\nArrêt de Daftar.")
    finally:
        serveur.server_close()


if __name__ == "__main__":
    main()
