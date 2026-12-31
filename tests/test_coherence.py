"""Cohérence des fichiers entre eux (31/12, audit), sans navigateur : identifiants, scripts, icônes, noms communs aux scripts,
liste du service hors ligne, version, sections de réglages ; et comportement du service hors ligne (app/sw.js) sous Node."""
import collections
import json
import os
import re
import shutil
import subprocess
import sys
import unittest

RACINE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
sys.path.insert(0, RACINE)
import serveur  # noqa: E402


def lire(*chemin):
    with open(os.path.join(RACINE, *chemin), encoding="utf-8") as f:
        return f.read()


class Fichiers(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.html, cls.css = lire("app", "index.html"), lire("app", "style.css")
        cls.scripts = re.findall(r'<script src="([^"]+)"', cls.html)
        cls.js = {f: lire("app", f) for f in cls.scripts}
        cls.tout = "\n".join(cls.js.values())
        cls.ids = re.findall(r'\bid="([\w-]+)"', cls.html)

    def test_identifiants_uniques(self):
        self.assertEqual([i for i, n in collections.Counter(self.ids).items() if n > 1], [])

    def test_identifiants_employes_existent(self):
        # $('x') : dans index.html, ou écrit par un script (id="x" d'un gabarit)
        connus = set(self.ids) | set(re.findall(r'\bid=\\?"([\w-]+)', self.tout))
        employes = set(re.findall(r"\$\('([\w-]+)'\)", self.tout)) | set(re.findall(r"getElementById\('([\w-]+)'\)", self.tout))
        self.assertGreater(len(employes), 200)
        self.assertEqual(sorted(employes - connus), [])

    def test_aucun_nom_declare_dans_deux_scripts(self):
        # scripts classiques : leurs déclarations de premier niveau sont communes (la deuxième remplacerait la première)
        ou = collections.defaultdict(list)
        for f, src in self.js.items():
            for m in re.finditer(r"^(?:async )?function (\w+)|^(?:const|let|var) (\w+)", src, re.M):
                ou[m.group(1) or m.group(2)].append(f)
        self.assertGreater(len(ou), 300)
        self.assertEqual({k: v for k, v in ou.items() if len(v) > 1}, {})

    def test_fichiers_du_service_hors_ligne(self):
        # un fichier de la page oublié dans sw.js manquerait hors ligne ; un nom faux empêcherait toute l'installation
        liste = re.findall(r"'([^']+)'", re.search(r"const FICHIERS = \[(.*?)\]", lire("app", "sw.js"), re.S).group(1))
        self.assertEqual([f for f in self.scripts + ["style.css", "index.html"] if f not in liste], [])
        self.assertEqual([f for f in liste if not os.path.exists(os.path.join(RACINE, "app", f))], [])

    def test_version_partout_la_meme(self):
        v = re.search(r"numero: '([^']+)'", lire("app", "version.js")).group(1)
        verrou = json.loads(lire("package-lock.json"))
        self.assertEqual([json.loads(lire("package.json"))["version"], verrou["version"], verrou["packages"][""]["version"], serveur.VERSION], [v] * 4)

    @unittest.skipUnless(shutil.which("node"), "Node absent")
    def test_sections_de_reglages(self):
        # une seule liste par moteur, la même des deux côtés ; la page ne la recopie pas (31/12 : « foyers » y manquait)
        js = subprocess.run(["node", "-e", "global.window={};const fs=require('fs');for(const f of process.argv.slice(1))eval(fs.readFileSync(f,'utf8'));"
                             "process.stdout.write(JSON.stringify(window.AppYaMoteur.SECTIONS_REGLAGES))",
                             os.path.join(RACINE, "app", "regles.js"), os.path.join(RACINE, "app", "moteur.js")],
                            capture_output=True, text=True, check=True).stdout
        self.assertEqual(json.loads(js), list(serveur.SECTIONS_REGLAGES))
        self.assertEqual(set(serveur.NOMS_SECTIONS), set(serveur.SECTIONS_REGLAGES))
        self.assertNotIn("'postes','budgets','revenus'", self.js["noyau.js"])


@unittest.skipUnless(shutil.which("node"), "Node absent")
class ServiceHorsLigne(unittest.TestCase):
    ESSAI = r"""
const vm=require('vm'),fs=require('fs'),ec={},copies=new Map(),reseau=[];let texte='neuf',prevenu=0,panne=false;
const rep=t=>({ok:true,type:'basic',t,clone(){return rep(t)},text:async()=>t});
const cache={match:async k=>copies.get(k),put:async(k,r)=>{copies.set(k,r)},addAll:async()=>{}};
const c={URL,Promise,console,Request:class{},importScripts(){c.DAFTAR_VERSION={numero:'1'}},location:{origin:'http://x',href:'http://x/sw.js',toString(){return this.href}},
 addEventListener:(t,f)=>{ec[t]=f},caches:{open:async()=>cache,keys:async()=>[],delete:async()=>{}},clients:{matchAll:async()=>[{postMessage(){prevenu++}}]},
 Response:{error:()=>'erreur'},fetch:async(r,o)=>{reseau.push([new URL(r.url).pathname,(o||{}).cache||'']);if(panne)throw new Error('hors ligne');return rep(texte)}};
c.self=c;vm.createContext(c);vm.runInContext(fs.readFileSync(process.argv[1],'utf8'),c);
const demander=async p=>{let r,att=[];ec.fetch({request:{url:'http://x'+p,method:'GET',mode:'cors'},respondWith(x){r=x},waitUntil(x){att.push(x)}});
 const x=r===undefined?'laissé':await r;await Promise.allSettled(att);const n=reseau.splice(0),a=prevenu;prevenu=0;return [x&&x.t||x,n,a]};
(async()=>{const o={};
 for(const f of ['/xlsx.full.min.js','/daftar-192.png','/noyau.js','/'])copies.set(f==='/'?'/index.html':f,rep('ancien'));
 o.biblio=await demander('/xlsx.full.min.js');o.icone=await demander('/daftar-192.png');o.absent=await demander('/pdf.min.js');o.puis=await demander('/pdf.min.js');
 o.script=await demander('/noyau.js');o.memeScript=await demander('/noyau.js');o.api=await demander('/api/donnees');
 panne=true;o.horsLigne=await demander('/noyau.js');o.page=await demander('/');
 process.stdout.write(JSON.stringify(o))})();
"""

    def test_reseau_et_copies(self):
        sortie = subprocess.run(["node", "-e", self.ESSAI, os.path.join(RACINE, "app", "sw.js")], capture_output=True, text=True, timeout=30)
        self.assertEqual(sortie.returncode, 0, sortie.stderr[-2000:])
        o = json.loads(sortie.stdout)
        # bibliothèques et icônes : la copie, sans rien demander au réseau ; absentes : prises une fois, puis gardées
        self.assertEqual(o["biblio"], ["ancien", [], 0])
        self.assertEqual(o["icone"], ["ancien", [], 0])
        self.assertEqual(o["absent"], ["neuf", [["/pdf.min.js", ""]], 0])
        self.assertEqual(o["puis"], ["neuf", [], 0])
        # scripts de la page : la copie tout de suite, revérifiée (304 si inchangé) ; un changement prévient la page
        self.assertEqual(o["script"], ["ancien", [["/noyau.js", "no-cache"]], 1])
        self.assertEqual(o["memeScript"], ["neuf", [["/noyau.js", "no-cache"]], 0])
        self.assertEqual(o["api"], ["laissé", [], 0])
        self.assertEqual(o["horsLigne"][0], "neuf")
        self.assertEqual(o["page"][0], "ancien")


if __name__ == "__main__":
    unittest.main()
