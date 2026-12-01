"""Sauvegardes automatiques de serveur.py (2026-11-30) : sauvegarde du jour à l'heure choisie, situation de fin de mois, 3 de chaque
sorte, et règle d'exactitude (pas de sauvegarde si carnet.json a changé après l'instant voulu). Sur une COPIE de serveur.py dans
un dossier temporaire : jamais sur les vraies données."""
import datetime as dt
import importlib.util
import json
import os
import shutil
import tempfile
import unittest

RACINE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")


class SauvegardesAuto(unittest.TestCase):
    def setUp(self):
        self.dossier = tempfile.mkdtemp(prefix="daftar-sauv-auto-")
        shutil.copy(os.path.join(RACINE, "serveur.py"), self.dossier)
        shutil.copytree(os.path.join(RACINE, "app"), os.path.join(self.dossier, "app"))
        os.makedirs(os.path.join(self.dossier, "donnees"))
        spec = importlib.util.spec_from_file_location("serveur_sauv_auto", os.path.join(self.dossier, "serveur.py"))
        self.s = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(self.s)
        self.ecrire_carnet(1, dt.datetime(2026, 11, 30, 10, 0))

    def tearDown(self):
        shutil.rmtree(self.dossier, ignore_errors=True)

    def ecrire_carnet(self, n, quand):
        with open(self.s.FICHIER, "w", encoding="utf-8") as f:
            json.dump({"version": 5, "operations": [{"id": str(i)} for i in range(n)], "parametres": {}}, f)
        ts = quand.timestamp()
        os.utime(self.s.FICHIER, (ts, ts))

    def sauvegardes(self):
        return sorted(f for f in os.listdir(self.s.SAUVEGARDES)) if os.path.isdir(self.s.SAUVEGARDES) else []

    def test_echeances(self):
        e = self.s.echeances_sauv_auto(dt.datetime(2026, 11, 30, 19, 59), "20:00")
        self.assertEqual([c for c, _ in e], ["jour-2026-11-29", "mois-2026-10"])
        self.assertEqual(e[0][1], dt.datetime(2026, 11, 29, 20, 0))
        self.assertEqual(e[1][1], dt.datetime(2026, 11, 1))
        e = self.s.echeances_sauv_auto(dt.datetime(2026, 12, 1, 0, 0), "20:00")
        self.assertEqual([c for c, _ in e], ["jour-2026-11-30", "mois-2026-11"])
        e = self.s.echeances_sauv_auto(dt.datetime(2026, 1, 1, 7, 0), "06:30")
        self.assertEqual([c for c, _ in e], ["jour-2026-01-01", "mois-2025-12"])

    def test_sauvegarde_exacte_et_sautee(self):
        # carnet modifié le 30/11 à 10 h : ni la sauvegarde du 29/11 à 20 h ni la fin d'octobre ne sont prises (elles seraient fausses)
        self.assertEqual(self.s.sauv_auto_si_dues(dt.datetime(2026, 11, 30, 12, 0)), [])
        # à 20 h 05, inchangé depuis 10 h : sauvegarde du 30/11, datée de 20 h
        self.assertEqual(self.s.sauv_auto_si_dues(dt.datetime(2026, 11, 30, 20, 5)), ["jour-2026-11-30"])
        p = os.path.join(self.s.SAUVEGARDES, "sauvegarde-jour-2026-11-30.json")
        self.assertEqual(dt.datetime.fromtimestamp(os.path.getmtime(p)), dt.datetime(2026, 11, 30, 20, 0))
        self.assertEqual(self.s.sauv_auto_si_dues(dt.datetime(2026, 11, 30, 21, 0)), [])   # une seule par jour
        # ordinateur éteint jusqu'au 1/12 à 9 h, carnet inchangé : il EST la fin de novembre
        self.assertEqual(self.s.sauv_auto_si_dues(dt.datetime(2026, 12, 1, 9, 0)), ["mois-2026-11"])
        with open(os.path.join(self.s.SAUVEGARDES, "sauvegarde-mois-2026-11.json"), encoding="utf-8") as f:
            self.assertEqual(len(json.load(f)["operations"]), 1)

    def test_trois_de_chaque(self):
        jour = dt.datetime(2026, 8, 1, 8, 0)
        for i in range(130):   # un peu plus de 4 mois, une écriture chaque matin (ecrire() prend d'abord les sauvegardes dues)
            self.s.sauv_auto_si_dues(jour)
            self.ecrire_carnet(i + 1, jour)
            self.s.sauv_auto_si_dues(jour + dt.timedelta(hours=13))
            jour += dt.timedelta(days=1)
        f = self.sauvegardes()
        self.assertEqual([x for x in f if "jour" in x], ["sauvegarde-jour-2026-12-06.json", "sauvegarde-jour-2026-12-07.json", "sauvegarde-jour-2026-12-08.json"])
        self.assertEqual([x for x in f if "mois" in x], ["sauvegarde-mois-2026-09.json", "sauvegarde-mois-2026-10.json", "sauvegarde-mois-2026-11.json"])
        # fin de novembre = dernière écriture de novembre (le 30, 122e jour) : pas celle du 1er décembre
        with open(os.path.join(self.s.SAUVEGARDES, "sauvegarde-mois-2026-11.json"), encoding="utf-8") as g:
            self.assertEqual(len(json.load(g)["operations"]), 122)
        noms = [p["nom"] for p in self.s.liste_sauv_auto()]
        self.assertEqual(noms[0], "sauvegarde-jour-2026-12-08.json")
        self.assertEqual(noms[3], "sauvegarde-mois-2026-11.json")

    def test_heure_reglable(self):
        self.assertEqual(self.s.heure_sauv_auto(), "20:00")
        self.s.regler_heure_sauv_auto("06:30")
        self.assertEqual(self.s.heure_sauv_auto(), "06:30")
        for mauvais in ("25:00", "6:30", "", None, 630):
            with self.assertRaises(ValueError):
                self.s.regler_heure_sauv_auto(mauvais)
        self.assertEqual(self.s.sauv_auto_si_dues(dt.datetime(2026, 12, 1, 6, 45)), ["jour-2026-12-01", "mois-2026-11"])


    def test_documents_dans_le_miroir(self):
        # copie miroir (01/12) : les documents scannés y sont copiés, et retirés quand ils sont supprimés ici
        miroir = os.path.join(self.dossier, "miroir")
        os.makedirs(miroir)
        with open(self.s.FICHIER_MIROIR, "w", encoding="utf-8") as f:
            f.write(miroir + "\n")
        os.makedirs(self.s.DOCUMENTS)
        doc = os.path.join(self.s.DOCUMENTS, "0123456789abcdef")
        with open(doc, "wb") as f:
            f.write(b"%PDF-1.4 titre foncier")
        with open(os.path.join(miroir, "documents-autre.txt"), "w") as f:
            f.write("à garder")
        self.s.copier_miroir()
        copie = os.path.join(miroir, "documents", "0123456789abcdef")
        with open(copie, "rb") as f:
            self.assertEqual(f.read(), b"%PDF-1.4 titre foncier")
        os.remove(doc)
        self.s.copier_miroir()
        self.assertFalse(os.path.exists(copie))
        self.assertTrue(os.path.exists(os.path.join(miroir, "documents-autre.txt")))


if __name__ == "__main__":
    unittest.main()
