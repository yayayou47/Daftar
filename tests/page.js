/* Charge les scripts de app/index.html sous Node, avec un faux DOM tolérant (tout appel rend un objet neutre), pour
   tester les VRAIES fonctions de calcul de la page sans les recopier.
   Usage : node tests/page.js <carnet.json | demo> [aujourd'hui AAAA-MM-JJ] [autonome] < cas.json  →  écrit les résultats en JSON.
   cas.json = [{"expr": "cfa('10')"}, …] ; chaque expression est évaluée après chargement des données (charger()). */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const RACINE = path.join(__dirname, '..');

// objet neutre : toute propriété, tout appel, toute construction rend lui-même ; vaut '' / 0 et s'itère à vide
const neutre = new Proxy(function () {}, {
  get(t, k) {
    if (k === Symbol.toPrimitive) return () => '';
    if (k === Symbol.iterator) return function* () {};
    if (k === 'then') return undefined;              // pas une promesse
    if (k === 'length') return 0;
    if (k === 'style' || k === 'dataset') return {};
    if (k === 'classList') return {add() {}, remove() {}, toggle() {}, contains: () => false};
    return neutre;
  },
  set: () => true,
  apply: () => neutre,
  construct: () => neutre,
});

// éléments par id : gardent ce qu'on leur donne (value, innerHTML, hidden…) ; listes de choix à leur valeur habituelle
const VALEURS = {fNat: 'depense', fCpt: 'especes', fVers: 'especes', fCat: 'autre', devise: 'XAF'};
const elements = new Map();
function element(id) {
  if (!elements.has(id)) {
    const etat = {id, value: VALEURS[id] ?? '', checked: false, hidden: false, disabled: false, textContent: '', innerHTML: '',
                  style: {setProperty() {}, removeProperty() {}}, dataset: {}, children: [], options: [], offsetHeight: 60, selectedIndex: 0, open: false, scrollTop: 0, offsetWidth: 800, clientWidth: 800,
                  classList: {add() {}, remove() {}, toggle() {}, contains: () => false}};
    elements.set(id, new Proxy(etat, {get: (t, k) => (k in t ? t[k] : neutre[k]), set: (t, k, v) => { t[k] = k === 'innerHTML' || k === 'textContent' ? String(v ?? '') : v; return true; }}));   // comme le vrai DOM : innerHTML reçoit du texte (gabarits html`…`)
  }
  return elements.get(id);
}
const docu = new Proxy({getElementById: element, querySelector: s => element('?' + s), querySelectorAll: () => [], createElement: () => element('_' + Math.random()),
                        documentElement: element('_html'), body: element('_body'), head: element('_head'), title: '', visibilityState: 'visible', hidden: false,
                        addEventListener() {}, removeEventListener() {}, activeElement: null, fonts: {ready: Promise.resolve()}},
                       {get: (t, k) => (k in t ? t[k] : neutre[k]), set: (t, k, v) => { t[k] = v; return true; }});
const stockage = new Map();
const localStorage = {getItem: k => (stockage.has(k) ? stockage.get(k) : null), setItem: (k, v) => stockage.set(k, String(v)),
                      removeItem: k => stockage.delete(k)};
const contexte = {
  console, setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {},
  requestAnimationFrame: () => 0, queueMicrotask, Intl, Promise, URL, URLSearchParams, structuredClone,
  crypto: require('crypto').webcrypto, TextEncoder, TextDecoder, btoa, atob,   // export protégé par mot de passe (Web Crypto)
  Blob, File: globalThis.File || class extends Blob { constructor(p, n, o) { super(p, o); this.name = n; } },
  // FileReader réduit (lecture en data: URL, pour l'export du téléphone) : Node n'en a pas
  FileReader: class { readAsDataURL(b) { b.arrayBuffer().then(x => { this.result = 'data:' + (b.type || '') + ';base64,' + Buffer.from(x).toString('base64'); this.onload && this.onload(); }, e => { this.error = e; this.onerror && this.onerror(); }); } },
  localStorage, sessionStorage: localStorage,
  document: docu, navigator: {userAgent: 'node', serviceWorker: undefined}, location: {search: '', hash: '', hostname: 'localhost', protocol: 'http:', origin: 'http://localhost', href: 'http://localhost/'},
  history: {pushState() {}, replaceState() {}, state: null},
  matchMedia: () => ({matches: false, addEventListener() {}, addListener() {}}),
  addEventListener() {}, removeEventListener() {}, getComputedStyle: () => neutre,
  fetch: () => new Promise(() => {}),              // jamais de réseau : le démarrage reste en attente
  EventSource: function () { return neutre; }, indexedDB: undefined,
  innerWidth: 1200, innerHeight: 800, devicePixelRatio: 1, scrollY: 0, scrollX: 0,
};
contexte.window = contexte; contexte.self = contexte; contexte.globalThis = contexte;
vm.createContext(contexte);

// les scripts de la page, dans l'ordre de index.html (scripts classiques : déclarations communes, comme dans le navigateur)
const html = fs.readFileSync(path.join(RACINE, 'app', 'index.html'), 'utf8');
const scripts = [...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map(m => m[1]);
if (html.includes('<script>')) throw new Error('index.html contient encore un script en ligne : le mettre dans un fichier');
for (const f of scripts) {
  vm.runInContext(fs.readFileSync(path.join(RACINE, 'app', f), 'utf8'), contexte, {filename: f});
  if (f === 'mode.js' && process.argv[4] === 'autonome') { contexte.APPYA_AUTONOME = true; contexte.indexedDB = {}; }   // version téléphone / lien web (req() est remplacé : la base locale n'est pas lue)
  if (f === 'mode.js' && process.argv[4] === 'sync') {   // téléphone relié (15/12) : base locale en mémoire, ordinateur simulé (reqServeur, plus bas)
    contexte.isSecureContext = true; localStorage.setItem('appya-test-sync', '1'); contexte.navigator = {userAgent: 'node'};
    const kv = new Map(), rq = f => { const q = {}; Promise.resolve().then(() => { q.result = f(); q.onsuccess && q.onsuccess(); }); return q; };
    const tx = () => { const t = {objectStore: () => ({get: k => rq(() => structuredClone(kv.get(k))), put: (v, k) => { kv.set(k, structuredClone(v)); Promise.resolve().then(() => t.oncomplete && t.oncomplete()); }, delete: k => { kv.delete(k); Promise.resolve().then(() => t.oncomplete && t.oncomplete()); }})}; return t; };
    contexte.indexedDB = {open: () => { const q = {}; Promise.resolve().then(() => { q.result = {transaction: tx}; q.onsuccess && q.onsuccess(); }); return q; }};
  }
}

(async () => {
  // données : par le vrai charger() de la page, req() rendant le carnet donné ; « aujourd'hui » fixé par la 2e option
  if (process.argv[3]) vm.runInContext(`today=${JSON.stringify(process.argv[3])};now=new Date(today+'T12:00:00')`, contexte);
  if (process.argv[2] === 'demo') {   // données de démonstration (app/demo.js, graine fixe) : publiques, toujours les mêmes
    vm.runInContext(fs.readFileSync(path.join(RACINE, 'app', 'demo.js'), 'utf8'), contexte, {filename: 'demo.js'});
    contexte.__D__ = vm.runInContext('AppYaDemo.generer(today)', contexte);
  } else contexte.__D__ = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
  if (process.argv[4] === 'sync') {   // l'ordinateur : envoie les données à la 1re synchronisation, puis n'est plus joignable
    vm.runInContext('SYNC_ENVOIS=[];reqServeur=async(m,u,b)=>{if(u==="/api/sync"&&!SYNC_ENVOIS.length){SYNC_ENVOIS.push(b);const d=JSON.parse(JSON.stringify(__D__));return {rev:1,operations:d.operations,supprimees:[],parametres:d.parametres,version:d.version,conflits:[],rejets:[],corbeille:d.corbeille||[],historique:d.historique||[]}}'
      + 'if(typeof SYNC_REPONSE==="function"&&u==="/api/sync"){SYNC_ENVOIS.push(b);return SYNC_REPONSE(b)}const e=new Error("hors ligne");e.horsLigne=true;throw e}', contexte);
  } else
  vm.runInContext('req=async(m,u)=>{if(m==="GET"&&u.startsWith("/api/info"))return {fichier:"test",sauvegardes:"test"};if(m==="GET"&&u.startsWith("/api/donnees"))return JSON.parse(JSON.stringify(__D__));throw new Error("hors test : "+m+" "+u)}', contexte);
  await vm.runInContext('charger()', contexte);
  if (!vm.runInContext('ready', contexte)) throw new Error('charger() a échoué : données non chargées');
  const cas = JSON.parse(fs.readFileSync(0, 'utf8'));
  const res = [];   // une expression peut rendre une promesse (10/12 : copie de secours, asynchrone) : on l'attend
  for (const c of cas) {
    try { res.push({ok: JSON.parse(JSON.stringify(await vm.runInContext(c.expr, contexte), (k, v) => (Number.isNaN(v) ? 'NaN' : v)) ?? null)}); }
    catch (e) { res.push({erreur: String(e && e.message || e)}); }
  }
  process.stdout.write(JSON.stringify(res));
})().catch(e => { console.error(e && e.stack || e); process.exit(1); });
