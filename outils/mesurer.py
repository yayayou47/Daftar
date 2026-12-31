#!/usr/bin/env python3
"""Mesure le temps de calcul de chaque écran de Daftar (sans le dessin du navigateur) et des accès au carnet.
    python3 outils/mesurer.py                       données de démo
    python3 outils/mesurer.py copie-du-carnet.json  un carnet (lu seulement, jamais modifié)
Médiane de 9 passages, en millisecondes. À comparer sur la même machine, avant et après un changement."""
import json
import os
import subprocess
import sys
import time

RACINE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
EXPR = """(()=>{window.scrollTo=()=>{};const R={'opérations (nombre)':all.length};
const N=(nom,f)=>{const t=[];for(let i=0;i<9;i++){const a=performance.now();f();t.push(performance.now()-a)}R[nom]=+t.sort((a,b)=>a-b)[4].toFixed(1)};
const V=(nom,v,f)=>N(nom,()=>{view=v;if(f)f();render()});
V('Mois','mois');V('Année','annee');V('Patrimoine','patrimoine');V('Statistiques (mois)','stats',()=>{statsMode='mois'});
V('Statistiques (tout)','stats',()=>{statsMode='tout'});V('Foyer (année)','foyer',()=>{foyMode='annee'});V('Mes biens','biens');
V('Engins','vehicule');V('Maison','maison');N('Soldes des comptes',()=>TOUS.forEach(etatCompte));
N('Reconnaître 20 notes',()=>{for(let i=0;i<20;i++)guessOp('15000 pharmacie '+i)});
N('Panneaux des réglages',()=>{openPostes();openCB();openEvt();openProg();openFoyers();renderLibs()});return R})()"""


def main():
    source = sys.argv[1] if len(sys.argv) > 1 else "demo"
    jour = time.strftime("%Y-%m-%d")
    sortie = subprocess.run(["node", os.path.join(RACINE, "tests", "page.js"), source, jour], input=json.dumps([{"expr": EXPR}]),
                            capture_output=True, text=True, check=True).stdout
    r = json.loads(sortie)[0]
    if "erreur" in r:
        sys.exit("Erreur : " + r["erreur"])
    for nom, v in r["ok"].items():
        print("%-28s %8s" % (nom, v))


if __name__ == "__main__":
    main()
