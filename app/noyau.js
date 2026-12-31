/* Daftar — référentiels, outils, données, stockage local et synchronisation du téléphone, calculs, reconnaissance des notes.
   Un des six scripts de la page (app/index.html), chargés DANS L'ORDRE : noyau, vues, saisie, stats, reglages,
   demarrage. Scripts classiques (pas de modules) : leurs déclarations de premier niveau sont communes. Un script ne
   doit donc, en s'exécutant, appeler que ce qui est déclaré dans lui-même ou dans les précédents ; le démarrage
   (premier affichage) est dans demarrage.js, chargé en dernier. */
/* erreur sans conséquence pour les données (stockage du navigateur refusé, notification, historique…) : notée dans la
   console au lieu d'être avalée en silence (revue du 2026-11-25 : plus aucun catch vide sans raison écrite) */
/* gabarits HTML qui échappent d'eux-mêmes (11/12, revue d'architecture) : html`<b>${nom}</b>` échappe CHAQUE valeur insérée,
   sauf du HTML déjà sûr (HtmlSur : un autre html`…`, brut(…), les icônes icn / icnB). Tableau : ses éléments, mis bout à
   bout (plus de .join('')) ; null, undefined et false : rien. Pour du code nouveau, à la place de `…${esc(x)}…`. */
class HtmlSur{constructor(s){this.s=s}toString(){return this.s}valueOf(){return this.s}}
const brut=s=>s instanceof HtmlSur?s:new HtmlSur(String(s??''));
const valHtml=v=>v==null||v===false?'':v instanceof HtmlSur?v.s:Array.isArray(v)?v.map(valHtml).join(''):String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function html(parts,...vals){let o=parts[0];for(let i=0;i<vals.length;i++)o+=valHtml(vals[i])+parts[i+1];return new HtmlSur(o)}
function note(quoi,e){try{console.warn('[Daftar] '+quoi+' :',e&&e.message||e)}catch(_){}}
const lsGet=k=>{try{return localStorage.getItem(k)}catch(e){note('lecture du réglage '+k,e);return null}};
/* réglage propre à l'appareil : si le navigateur refuse le stockage (navigation privée…), on le dit une fois */
const lsSet=(k,v)=>{try{localStorage.setItem(k,v);return true}catch(e){note('réglage non mémorisé ('+k+')',e);
  if(!lsSet.dit){lsSet.dit=1;setTimeout(()=>status('Ce réglage ne sera pas retenu sur cet appareil : le navigateur refuse de le mémoriser.',true),0)}return false}};
/* ================= référentiels : postes, comptes, biens (chargés depuis parametres) ================= */
let CATS=[{id:'autre',label:'Autre',couleur:'#9a968c',mots:[]}], CAT={autre:CATS[0]};
function setPostes(p){
  if(Array.isArray(p)&&p.length)CATS=p.map(x=>({id:x.id,label:x.label,couleur:x.couleur||'#9a968c',mots:Array.isArray(x.mots)?x.mots:[],pour:['moi','foyer','general'].includes(x.pour)?x.pour:''}));
  if(!CATS.some(c=>c.id==='autre'))CATS.push({id:'autre',label:'Autre',couleur:'#9a968c',mots:[]});
  CAT=Object.fromEntries(CATS.map(c=>[c.id,c]));
}
const ESPECES={id:'especes',nom:'Espèces',type:'especes',mots:['espèces','especes','cash','liquide'],releves:[]};
let COMPTES=[ESPECES], TOUS=[ESPECES], CORB=[], CPT={especes:ESPECES};
let DELAI_CORB=30;   // délai de la corbeille (opérations et comptes supprimés), en jours : parametres.corbeille_jours, lu par charger() (delai_corbeille dans serveur.py)
function setComptes(c){
  if(Array.isArray(c)&&c.length)COMPTES=c.map(x=>({id:x.id,nom:x.nom,type:x.type||'courant',mots:Array.isArray(x.mots)?x.mots:[],releves:Array.isArray(x.releves)?x.releves:[],taux:x.taux,periode:x.periode,couleur:x.couleur||'',titulaire:x.titulaire||'',morale:!!x.morale,sourdine:!!x.sourdine,supprime:x.supprime||'',devise:x.devise&&x.devise!=='XAF'?String(x.devise):''}));
  if(!COMPTES.some(c=>c.id==='especes'))COMPTES.unshift({...ESPECES});
  // compte supprimé (supprime = date) : masqué partout avec ses opérations, rétablissable DELAI_CORBEILLE jours
  TOUS=COMPTES;CORB=TOUS.filter(c=>c.supprime);COMPTES=TOUS.filter(c=>!c.supprime);
  CPT=Object.fromEntries(TOUS.map(c=>[c.id,c]));
}
/* comptes gérés pour des tiers (personne ou personne morale) : gardés à part de vos comptes ; leurs opérations ne comptent
   ni dans vos dépenses ni dans vos revenus. perso(e) = opération faite sur un de VOS comptes */
const estTiers=id=>(CPT[id]||{}).type==='tiers';
const MES=()=>COMPTES.filter(c=>c.type!=='tiers'),TIERS=()=>COMPTES.filter(c=>c.type==='tiers');
const perso=e=>!estTiers(e.compte);
const allP=()=>all.filter(perso);
let BIENS=[], BIEN={};
/* projets d'un bien (06/12, demande de l'utilisateur : plusieurs projets nommés par bien, ex. la maçonnerie d'une maison à
   part ; chacun a son suivi et ce qui reste à faire) : liste « projets ». L'ancien « projet » (un seul) = projet « p1 » ; celui,
   vide, qu'une maison gardait toujours ne compte pas (même règle que projets_de de serveur.py et projetsDe de moteur.js) */
function projetsDe(x){if(Array.isArray(x.projets))return x.projets.filter(p=>p&&p.id);const pj=x.projet;
  if(pj&&typeof pj==='object'&&(!x.maison||pj.budget||pj.echeance||pj.note||['debut','statut','avancement','responsable','contact'].some(k=>![undefined,null,''].includes(pj[k]))))return [{...pj,id:'p1'}];
  return []}
function setBiens(b){
  BIENS=(Array.isArray(b)?b:[]).map(x=>({id:x.id,nom:x.nom,type:x.type==='passif'?'passif':'actif',date_achat:x.date_achat||'',prix_achat:+x.prix_achat||0,poste:x.poste||'',mots:Array.isArray(x.mots)?x.mots:[],estimations:Array.isArray(x.estimations)?x.estimations:[],...(x.sorte?{sorte:String(x.sorte)}:{}),
    // fiche (2026-12-01) : vente (date, prix, acheteur, échéance du reste dû), position GPS, superficie et dimensions, documents scannés
    ...(x.vente?{vente:x.vente}:{}),...(x.tranches?{tranches:x.tranches}:{}),...(x.gps?{gps:x.gps}:{}),...(x.superficie?{superficie:+x.superficie}:{}),...(x.longueur?{longueur:+x.longueur}:{}),...(x.largeur?{largeur:+x.largeur}:{}),
    // description (04/12) : lieu, vendeur, référence, note — gardés ici, sinon perdus à la prochaine sauvegarde des biens
    ...(x.lieu?{lieu:String(x.lieu)}:{}),...(x.vendeur?{vendeur:String(x.vendeur)}:{}),...(x.reference?{reference:String(x.reference)}:{}),...(x.note?{note:String(x.note)}:{}),
    documents:Array.isArray(x.documents)?x.documents:[],...(x.carburant?{carburant:x.carburant}:{}),...(x.prix_litre?{prix_litre:+x.prix_litre}:{}),vehicule:!!x.vehicule,engin:x.engin||'voiture',vidange:x.vidange||null,maison:!!x.maison,
    projets:projetsDe(x).map(p=>({nom:'',budget:0,echeance:'',note:'',...p,taches:Array.isArray(p.taches)?p.taches:[],contrats:Array.isArray(p.contrats)?p.contrats:[]}))}));
  BIEN=Object.fromEntries(BIENS.map(b=>[b.id,b]));
}
/* Courant / exceptionnel : types de revenus (courants ou ponctuels) et événements (mariage, voyage…) ; une dépense ou un
   revenu rattaché à un événement, ou un revenu d'un type ponctuel, est EXCEPTIONNEL. Les soldes comptent tout. */
let REVENUS=[], REV={};
function setRevenus(r){
  const def=(window.AppYaMoteur&&window.AppYaMoteur.REVENUS_DEFAUT)||[];
  REVENUS=(Array.isArray(r)&&r.length?r:def).map(x=>({id:x.id,label:x.label,courant:!!x.courant,mots:Array.isArray(x.mots)?x.mots:[]}));
  if(!REVENUS.some(x=>x.id==='autre'))REVENUS.push({id:'autre',label:'Autre revenu',courant:false,mots:[]});
  REV=Object.fromEntries(REVENUS.map(x=>[x.id,x]));
}
setRevenus();
let EVTS=[], EVT={};
function setEvenements(l){
  EVTS=(Array.isArray(l)?l:[]).map(x=>({id:x.id,nom:x.nom,type:x.type||'autre',debut:x.debut||'',fin:x.fin||'',budget:+x.budget||0,mots:Array.isArray(x.mots)?x.mots:[],note:x.note||'',...(x.statut?{statut:x.statut}:{}),taches:Array.isArray(x.taches)?x.taches:[]}));
  EVT=Object.fromEntries(EVTS.map(x=>[x.id,x]));
}
/* Foyers (2026-11-27, demande de l'utilisateur) : un ou plusieurs foyers, chacun avec ses membres (épouse, enfants…).
   Une dépense porte « pour » = ['moi'], [foyer] (commune) ou [membres] (part égale de chacun). Sans « pour », c'est le
   réglage de son poste qui décide (« pour » du poste : moi, ou foyer = commun du premier foyer). Sinon [] : dépense
   GÉNÉRALE (poste « general » : voiture, loyer, aides, bureau… — jamais dans la vue Foyer, comptée dans Mes finances)
   ou À PRÉCISER (poste sans réglage : santé, transport… — comptée dans le Foyer seulement si une personne est choisie).
   Le poste dit QUOI, « pour » dit POUR QUI. */
let FOYERS=[],FOYER={},MEMBRE={};
const ROLES={epouse:'Épouse',enfant:'Enfant',autre:'Autre membre'};
function setFoyers(l){FOYERS=(Array.isArray(l)?l:[]).map(f=>({id:f.id,nom:f.nom,membres:(Array.isArray(f.membres)?f.membres:[]).map(m=>({id:m.id,nom:m.nom,role:m.role||'autre',naissance:m.naissance||'',mots:Array.isArray(m.mots)?m.mots:[],foyer:f.id}))}));
  FOYER=Object.fromEntries(FOYERS.map(f=>[f.id,f]));MEMBRE=Object.fromEntries(FOYERS.flatMap(f=>f.membres).map(m=>[m.id,m]))}
const MEMBRES=()=>FOYERS.flatMap(f=>f.membres);
// foyer actif : au moins un foyer déclaré avec ses membres (bouton Foyer, champ « Pour » : seulement dans ce cas)
const foyerActif=()=>FOYERS.some(f=>f.membres.length>0);
// pour qui : liste enregistrée, sinon la règle par défaut (poste Foyer → commun du premier foyer ; sinon [] = Moi)
function pourDe(e){if(e.nature!=='depense')return [];if((e.pour||[]).includes('aucun'))return [];   // décoché : faite ailleurs
  const p=(e.pour||[]).filter(x=>x==='moi'||FOYER[x]||MEMBRE[x]);if(p.length)return p;
  const d=(CAT[e.categorie]||{}).pour;return d==='moi'?['moi']:d==='foyer'&&FOYERS.length?[FOYERS[0].id]:[]}
/* destination d'une dépense (26/12, demande de l'utilisateur : une seule question « pour qui ? », quatre réponses) : 'moi' (Moi
   seul), 'foyer' (commun, membres, ou Moi avec des membres), 'hors' (poste général ou « aucun » coché : hors foyer), 'pre'
   (à préciser : poste sans destination, aucune personne choisie) ; '' pour une ligne qui n'est pas une dépense */
function destDe(e){if(e.nature!=='depense')return '';const p=pourDe(e);
  if(!p.length)return (e.pour||[]).includes('aucun')||(CAT[e.categorie]||{}).pour==='general'?'hors':'pre';
  return p.length===1&&p[0]==='moi'?'moi':'foyer'}
const DESTS=[['foyer','Foyer'],['moi','Moi'],['hors','Hors foyer'],['pre','À préciser']];
const nomPour=id=>id==='moi'?'Moi':FOYER[id]?FOYER[id].nom+' (commun)':MEMBRE[id]?MEMBRE[id].nom:id;
/* texte de « pour » (journal, export, confirmation) : tous les enfants d'un foyer → « tous les enfants (Foyer 1) » plutôt
   que leurs prénoms (demande du 28/11) ; sinon les noms */
function libellePour(p){if(p.length>1){const fo=(MEMBRE[p[0]]||{}).foyer,F=FOYER[fo];
    if(F&&p.every(x=>(MEMBRE[x]||{}).foyer===fo)){const E=F.membres.filter(m=>m.role==='enfant').map(m=>m.id);
      if(E.length>1&&E.length===p.length&&E.every(x=>p.includes(x)))return `tous les enfants (${F.nom})`}}
  return p.map(nomPour).join(', ')}
const textePour=e=>libellePour(pourDe(e));
// membres cités dans une note (prénom ou mot-clé du membre) : « pharmacie adam » → Adam
function guessPour(lib){const L=normTxt(lib);const p=MEMBRES().filter(m=>[m.nom,...m.mots].some(k=>{const n=normTxt(k);return n&&hasWord(L,n)})).map(m=>m.id);
  return p.length?p:pourHabituel(lib)}
/* « pour » d'après l'historique (26/12, demande de l'utilisateur) : la dépense la plus récente au MÊME libellé (casse, accents
   et nombres ignorés) dont le « pour » a été choisi reprend ce choix, s'il vise encore des foyers ou membres connus */
const clePour=lib=>normTxt(lib).replace(/[0-9]+/g,' ').replace(/\s+/g,' ').trim();
function pourHabituel(lib){const k=clePour(lib);if(!k||!FOYERS.length)return [];let best=null;
  for(const e of all){if(e.nature!=='depense'||!(e.pour||[]).length||clePour(e.libelle)!==k)continue;if(!best||(e.date+(e.cree||''))>(best.date+(best.cree||'')))best=e}
  if(!best)return [];const p=best.pour.filter(x=>x==='moi'||x==='aucun'||FOYER[x]||MEMBRE[x]);return p.length===best.pour.length?p.slice():[]}
let PROGS=[];
function setProgrammees(l){PROGS=(Array.isArray(l)?l:[]).map(x=>({...x,ignorees:Array.isArray(x.ignorees)?x.ignorees:[],reports:Array.isArray(x.reports)?x.reports:[],actif:x.actif!==false,periode:+x.periode||1,jour:+x.jour||1,montant:+x.montant||0}))}
const PERIODES={1:'chaque mois',2:'tous les 2 mois',3:'chaque trimestre',6:'chaque semestre',12:'chaque année'};
/* icônes (05/12, demande de l'utilisateur) : une par type d'événement ; un bien prend celle de son type (engin), sinon
   celle que suggère son nom ou sa sorte (maison, terrain…), sinon maison pour un bien « Maison », sinon patrimoine */
const ICONES_EVT={mariage:'i-anneaux',bapteme:'i-bebe',circoncision:'i-cadeau',funerailles:'i-fleur',fete:'i-fete','voyage-tourisme':'i-avion',
  'voyage-mission':'i-valise','voyage-vacances':'i-parasol',sante:'i-sante',etudes:'i-diplome',projet:'i-chantier',autre:'i-etoile'};
const ICONES_ENGIN={voiture:'i-car',moto:'i-moto',bus:'i-bus',camion:'i-camion',groupe:'i-groupe',autre:'i-car'};
const iconeEvt=t=>ICONES_EVT[t]||'i-etoile';
function iconeBien(b){if(!b)return 'i-patrimoine';if(b.vehicule)return ICONES_ENGIN[b.engin]||'i-car';
  const t=' '+normTxt(`${b.nom||''} ${b.sorte||''}`)+' ';
  if(/ (maison|house|villa|appartement|immeuble|batiment|logement|chambre|studio)/.test(t))return 'i-house';
  if(/ (terrain|parcelle|champ|ferme|verger|jardin|lot)/.test(t))return 'i-terrain';
  if(/ (moto|voiture|camion|bus) /.test(t))return ICONES_ENGIN[t.match(/ (moto|voiture|camion|bus) /)[1]];
  return b.maison?'i-house':'i-patrimoine'}
const icnB=(n,c='')=>brut(`<svg class="ic${c?' '+c:''}" aria-hidden="true" focusable="false"><use href="#${n}"/></svg>`);
const TYPES_EVT={mariage:'Mariage',bapteme:'Baptême',circoncision:'Circoncision',funerailles:'Funérailles',fete:'Fête','voyage-tourisme':'Voyage (tourisme)','voyage-mission':'Voyage (mission)','voyage-vacances':'Voyage (vacances)',sante:'Santé',etudes:'Études',projet:'Projet',autre:'Autre'};
/* Nature d'une opération : s = sens sur le compte (+1 entrée, −1 sortie, 0 virement) */
const VERSION_APP=DAFTAR_VERSION.nom+' '+DAFTAR_VERSION.numero;   // nom et numéro : app/version.js (seul endroit)
const NAT={depense:{l:'Dépense',s:-1},revenu:{l:'Revenu',s:1},virement:{l:'Virement',s:0},pret:{l:'Prêt accordé',s:-1},remboursement:{l:'Remboursement reçu',s:1},investissement:{l:'Investissement',s:-1},cession:{l:"Vente d'un bien",s:1},
  dette:{l:'Dette (je dois)',s:0},paiement:{l:'Emprunt remboursé',s:-1},
  perte:{l:'Perte',s:-1},suspens:{l:'En suspens',s:0},regularisation:{l:'Régularisation',s:0}};
/* Perte et somme en suspens (31/12, demande de l'utilisateur). Perte : sortie d'un compte sans être une dépense (vol, erreur de
   comptage…). En suspens : opération bancaire qui n'a pas abouti ; ni entrée ni sortie tant qu'elle n'est pas régularisée.
   Débitée du compte : le solde baisse (la banque l'a prise), la somme reste dans le patrimoine, à part ; attendue : rien ne
   bouge. Régularisée par une opération liée (« suspens » = id) : rendue sur un compte (« regularisation »), ou devenue une
   dépense, un virement ou une perte (déjà débités : le compte d'origine ne bouge plus) ; attendue : reçue (« revenu ») ou
   annulée (« regularisation » avec « attendu »). */
const MOTIFS_PERTE=DAFTAR_REGLES.motifs_perte.map(([id,l])=>({id,l})),motifNom=id=>(MOTIFS_PERTE.find(m=>m.id===id)||{l:'Autre'}).l;
/* sens d'une opération pour le journal et les soldes : une dette n'entre sur un compte que si c'est un emprunt reçu (02/12) */
const sens=e=>e.nature==='dette'?(e.recu?1:0):NAT[e.nature].s;
/* mouvement sur le compte « compte » (solde) : comme sens(), sauf pour une somme en suspens et ce qui la régularise */
const DELAI_SUSPENS=7;   // jours : au-delà, une somme en suspens est signalée
const mvt=e=>e.nature==='suspens'?(e.attendu?0:-1):e.nature==='regularisation'?(e.attendu?0:1):e.suspens&&e.nature!=='revenu'?0:sens(e);
const TYPES_CPT={especes:'Espèces',courant:'Compte courant',epargne:'Épargne',carte:'Carte prépayée',mobile:'Mobile money',tiers:"Compte d'un tiers"};
const MOTS_REVENU=['salaire','salary','prime','revenu','interet','honoraire','indemnite','bourse','vacation','perdiem','per diem','prodes','frais de mission','consultance','jury','soutenance','seminaire','atelier'];

/* ================= outils ================= */
const sombre=()=>{const t=document.documentElement.getAttribute('data-theme');return t?t==='dark':!!(window.matchMedia&&matchMedia('(prefers-color-scheme: dark)').matches)};
/* mode jour / nuit (2026-11-25) : par défaut celui du navigateur ; le bouton de l'en-tête bascule et le choix est retenu sur
   l'appareil (daftar-theme) ; rebasculer vers le mode du navigateur efface le choix (on suit de nouveau le navigateur) */
const themeNavigateur=()=>window.matchMedia&&matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';
function appliquerTheme(){const t=lsGet('daftar-theme');
  if(t==='light'||t==='dark')document.documentElement.setAttribute('data-theme',t);else document.documentElement.removeAttribute('data-theme');majThemeBtn()}
function majThemeBtn(){const b=document.getElementById('themeBtn');if(!b)return;const s=sombre();b.setAttribute('aria-pressed',s);
  b.title=s?'Mode nuit (toucher pour le mode jour)':'Mode jour (toucher pour le mode nuit)';b.querySelector('use').setAttribute('href',s?'#i-lune':'#i-soleil')}
function basculerTheme(){const voulu=sombre()?'light':'dark';
  if(voulu===themeNavigateur()){try{localStorage.removeItem('daftar-theme')}catch(e){note('thème',e)}}else lsSet('daftar-theme',voulu);appliquerTheme()}
appliquerTheme();
/* Les couleurs de poste sont choisies sur fond clair ; en mode sombre on les éclaircit de 35 % vers le blanc. */
function eclaircir(h,f){const m=/^#([0-9a-f]{6})$/i.exec(h);if(!m)return h;const n=parseInt(m[1],16);return '#'+[16,8,0].map(s=>{const v=(n>>s)&255;return Math.round(v+(255-v)*f).toString(16).padStart(2,'0')}).join('')}
const color=id=>{const c=((CAT[id]||CAT.autre||{}).couleur)||'#9a968c';return sombre()?eclaircir(c,.35):c};
/* texte comparable (sans casse ni accents) ; résultats gardés (31/12, audit : les mêmes mots-clés et libellés étaient
   recalculés des milliers de fois par écran). Mémoire bornée : vidée au-delà de 20 000 textes */
const NORM=new Map();
const normTxt=s=>{const k=String(s||'');let v=NORM.get(k);if(v===undefined){v=k.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/\s+/g,' ').trim();if(NORM.size>20000)NORM.clear();NORM.set(k,v)}return v};
function wordPos(L,k){let i=L.indexOf(k);while(i>=0){if(i===0||!/[a-z0-9]/.test(L[i-1]))return i;i=L.indexOf(k,i+1)}return -1}
const hasWord=(L,k)=>wordPos(L,k)>=0;
/* Poste d'une dépense : 1) libellé associé exactement à un poste ; 2) sinon le poste dont le mot-clé trouvé (en début de mot)
   est le PLUS LONG, à égalité le premier dans l'ordre des postes (règle de l'utilisateur, 2026-12-03 : le mot le plus précis
   l'emporte — « données » sur « don », « bureau » sur « sucre », « forfait » sur un prénom) */
function guessCat(lib,list=CATS){
  const L=normTxt(lib);if(!L)return 'autre';
  for(const c of list)if(c.mots.some(m=>normTxt(m)===L))return c.id;
  let best='autre',lg=0;
  for(const c of list){if(c.id==='autre')continue;for(const m of c.mots){const k=normTxt(m);if(k&&k.length>lg&&hasWord(L,k)){best=c.id;lg=k.length}}}
  return best;
}
const $=id=>document.getElementById(id);
const doux=()=>window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth';
const pad=n=>String(n).padStart(2,'0');
const iso=d=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
/* heure d'une opération (09/12, demande de l'utilisateur) : « cree » = instant de l'enregistrement, « maj » = dernière
   modification, à la seconde, gardés depuis toujours. Les horodatages fabriqués à la reprise de l'ancien carnet (31/10,
   00:00:0N UTC) ne disent pas l'heure : ils ne sont pas affichés. */
const hms=d=>`${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
function heureVraie(t){return !!t&&!/T00:00:\d\d/.test(t)&&!isNaN(new Date(t).getTime())}
function quandOp(t){const d=new Date(t);return {jour:iso(d),h:hms(d)}}
function heureOp(e,long){if(!heureVraie(e.cree))return '';const c=quandOp(e.cree);
  let s=c.jour===e.date&&!long?`à ${c.h}`:`saisie le ${dmy(c.jour)} à ${c.h}`;
  if(heureVraie(e.maj)&&new Date(e.maj)-new Date(e.cree)>60000){const m=quandOp(e.maj);s+=` · modifiée le ${dmy(m.jour)} à ${m.h}`}
  return s}
const tagHeure=e=>{const h=heureOp(e);return h?` · <span class="hop">${h}</span>`:''};
const nLignes=n=>`${n} ligne${n>1?'s':''}`;   // « 1 ligne », « 2 lignes » (revue du 05/12)
const dmy=s=>s?`${s.slice(8)}/${s.slice(5,7)}/${s.slice(2,4)}`:'';
/* Devises d'affichage : taux = francs CFA pour 1 unité. Les données restent en francs CFA. */
const DEVISES_DEFAUT=[{code:'XAF',nom:'Franc CFA',symbole:'FCFA',taux:1},{code:'EUR',nom:'Euro',symbole:'€',taux:655,maj:'2026-11-12'},
  {code:'USD',nom:'Dollar américain',symbole:'$',taux:592.13,maj:'2026-11-12'},{code:'CNY',nom:'Yuan chinois',symbole:'¥',taux:88.67,maj:'2026-11-12'}];
let DEVISES=DEVISES_DEFAUT, DEV=DEVISES[0];
/* Formatage rapide : chaque toLocaleString(…, options) crée un nouveau formateur (≈ 80 µs pour un nombre, 190 µs pour une
   date, des centaines de fois par vue). On garde un formateur par jeu d'options ; résultat identique (même Intl). */
(()=>{const cache=new Map(),f=(K,o)=>{const k=K.name+JSON.stringify(o||{});let x=cache.get(k);if(!x){x=new K('fr-FR',o);cache.set(k,x)}return x};
  const nTL=Number.prototype.toLocaleString,dTL=Date.prototype.toLocaleDateString;
  Number.prototype.toLocaleString=function(loc,o){return loc==='fr-FR'?f(Intl.NumberFormat,o).format(this):nTL.call(this,loc,o)};
  Date.prototype.toLocaleDateString=function(loc,o){return loc==='fr-FR'&&o&&!isNaN(this)?f(Intl.DateTimeFormat,o).format(this):dTL.call(this,loc,o)}})();
const fmtC=n=>Math.round(n).toLocaleString('fr-FR');   // toujours en francs CFA (aides de saisie)
const fmt=n=>{const v=n/DEV.taux;if(DEV.taux===1)return fmtC(v);const d=Math.abs(v)<1000?2:0;return v.toLocaleString('fr-FR',{minimumFractionDigits:d,maximumFractionDigits:d})};
const U=()=>DEV.symbole;
const fmt1=n=>(Math.round(n*10)/10).toLocaleString('fr-FR',{maximumFractionDigits:1});
const part=x=>x>0&&x<.05?'< 0,1':fmt1(x);  // part en % : un petit solde n'affiche pas « 0 % »
const sgn=n=>(n>0?'+':n<0?'−':'')+fmt(Math.abs(n));
/* Montants du Patrimoine (patrimoine net, comptes, biens, prêts) : masqués à chaque ouverture et quand l'application
   passe en arrière-plan ; le bouton 👁 (visible dans la vue Patrimoine) les affiche. Les autres vues ne sont jamais
   masquées (demande du 2026-11-13) : fmtM ne masque que si la vue affichée est le Patrimoine. */
let masque=true;
const MASQUE='•••••',masquer=()=>masque&&view==='patrimoine';
const fmtM=n=>masquer()?MASQUE:fmt(n),sgnM=n=>masquer()?MASQUE:sgn(n),fmtAxeM=v=>masquer()?'':fmtAxe(v);
const pct=x=>(x>0?'+':x<0?'−':'')+fmt1(Math.abs(x*100))+' %';
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const MOIS=['janv.','févr.','mars','avr.','mai','juin','juil.','août','sept.','oct.','nov.','déc.'];
/* Saisie des montants. Par défaut : le vrai montant en francs CFA (10000 = 10 000 FCFA).
   Option (Données et réglages › Saisie, propre à chaque appareil) : en milliers, 10 → 10 000 CFA,
   2,65 → 2 650 ; dans ce mode, un nombre de 10 000 ou plus reste un montant complet (25000 → 25 000). */
var navCle='',navRetour=false,navPret=false,menuReglages=false,carteCredit=null,carteCompte=null,carteProjet=null;   // carteCompte (04/12) : id du compte dont l'historique est ouvert ; carteProjet (06/12) : clé du projet dont la carte est ouverte (Mes biens)
   // carteCredit (03/12) : {k, key} de la carte d'un prêt / d'une dette ouverte dans Patrimoine
   // menuReglages : Données et réglages montre son MENU (≡), pas une page   // bouton retour (voir « bouton retour ») ; var : lisibles dès le premier affichage
let saisieSeule=false;   // vrai quand Données et réglages a été ouvert par le bouton « Saisir »
let SAISIE_K=lsGet('daftar-saisie-milliers')==='1';
const num=s=>parseFloat(String(s).replace(',','.').replace(/[\s  ]/g,''));
/* quantité qui peut s'écrire en fraction (28/12, demande de l'utilisateur : « il reste un tiers » d'un sac) : « 1/3 », « 2 1/2 »,
   « 0,33 », « ½ » ; rend le nombre arrondi au centième (1/3 → 0,33), NaN si illisible */
const FRAC_U={'¼':'1/4','½':'1/2','¾':'3/4','⅓':'1/3','⅔':'2/3','⅕':'1/5','⅛':'1/8'};
function qteFrac(s){const t=String(s==null?'':s).replace(/[¼½¾⅓⅔⅕⅛]/g,c=>' '+FRAC_U[c]).replace(/,/g,'.').replace(/\s+/g,' ').trim();if(!t)return NaN;
  const m=t.match(/^(?:(\d+(?:\.\d+)?)(?: |$))?(?:(\d+) ?\/ ?(\d+))?$/);if(!m||(!m[1]&&!m[2]))return NaN;
  let v=m[1]?parseFloat(m[1]):0;if(m[2]){const d=+m[3];if(!d||(m[1]&&m[1].includes('.')))return NaN;v+=+m[2]/d}
  return Math.round(v*100)/100}
/* un nombre écrit avec ses milliers séparés (« 5 000 ») est toujours un montant complet, même en saisie en milliers */
const groupeMilliers=s=>/\d[\s\u00a0\u202f]\d{3}(?!\d)/.test(String(s));
function cfa(s){const v=num(s);if(!isFinite(v)||v<=0)return NaN;return Math.round(SAISIE_K&&v<10000&&!groupeMilliers(s)?v*1000:v)}
/* soldes, prix, valeurs et budgets : même unité de saisie, zéro accepté (en milliers : toujours × 1000) */
function montantSaisi(s,signe){const v=num(String(s).replace('−','-'));if(!isFinite(v)||(v<0&&!signe))return NaN;return Math.round(SAISIE_K&&!groupeMilliers(s)?v*1000:v)}   // signe : solde noté, peut être négatif
/* montant enregistré → texte dans un champ de saisie, dans l'unité choisie */
const versSaisie=m=>SAISIE_K?(m/1000>=10000?String(Math.round(m)):String(Math.round(m)/1000).replace('.',',')):String(Math.round(m));
const exK=k=>SAISIE_K?String(k).replace('.',','):String(Math.round(k*1000));   // exemple d'un montant donné en milliers

/* ================= données ================= */
let OPS_CORB={};   // nombre d'opérations masquées par compte supprimé
let all=[], budgets={}, ready=false, DEBUT_SUIVI='';   // début du suivi quotidien : avant, seul le véhicule est noté
let now=new Date(), today=iso(now);   // remis à jour par nouveauJour() quand la page reste ouverte au-delà de minuit
let vueFin='mois',view='mois', cur={y:now.getFullYear(),m:now.getMonth()}, filtre='', query='', shown=80, editId=null;
async function reqServeur(method,url,body){
  let r;
  // téléphone : une liaison Tailscale endormie peut laisser la requête pendante sans fin ; au-delà du délai, on la tient pour hors ligne
  const ac=MODE_SYNC&&typeof AbortController!=='undefined'?new AbortController():null,minu=ac?setTimeout(()=>ac.abort(),LOC.donnees?20000:60000):0;
  try{r=await fetch(url,{method,headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined,signal:ac?ac.signal:undefined})}
  catch(e){clearTimeout(minu);const err=new Error(MODE_SYNC?"L'ordinateur n'est pas joignable (Tailscale, ordinateur allumé ?).":'Le serveur local ne répond pas. Vérifiez que le carnet est lancé (commande : appya).');err.horsLigne=true;throw err}
  let j=null;try{j=await r.json()}catch(e){/* réponse sans JSON : le code HTTP suffit au message */}
  clearTimeout(minu);
  if(!r.ok)throw new Error((j&&j.erreur)||('Erreur '+r.status));
  return j;
}
/* ================= téléphone : stockage local et synchronisation ================= */
/* Sur l'ordinateur (localhost), Daftar parle directement au serveur, comme avant. Ailleurs (téléphone, en https via
   Tailscale), les données vivent dans le téléphone (IndexedDB) : chaque saisie est enregistrée localement et placée
   dans une file d'attente, puis envoyée à l'ordinateur par /api/sync, qui renvoie tout ce qui a changé depuis la
   dernière révision reçue. Les réglages (postes, comptes, biens, parités) se modifient en direct sur l'ordinateur. */
/* Version autonome (lien web GitHub Pages, APK Android) : mode.js y met APPYA_AUTONOME = true. Les données vivent
   seulement dans l'appareil (IndexedDB), sans ordinateur ; moteur.js applique les règles du serveur. */
/* Démo (adresse « ?demo ») : version autonome avec trois ans de données simulées, rangées à part (base « appya-demo ») */
const MODE_DEMO=(()=>{try{return new URLSearchParams(location.search).has('demo')}catch(e){return false}})()&&!!window.indexedDB&&!!window.AppYaMoteur;
const MODE_AUTONOME=(window.APPYA_AUTONOME===true||MODE_DEMO)&&!!window.indexedDB&&!!window.AppYaMoteur;
const MODE_SYNC=!MODE_AUTONOME&&(()=>{let force=false;force=lsGet('appya-test-sync')==='1';
  return !!(window.isSecureContext&&window.indexedDB&&(force||!['localhost','127.0.0.1','[::1]'].includes(location.hostname)))})();
let IDB=null;
function ouvrirIDB(){return new Promise((res,rej)=>{const r=indexedDB.open(MODE_DEMO?'appya-demo':'appya',1);r.onupgradeneeded=()=>r.result.createObjectStore('kv');r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)})}
async function kvGet(k){IDB=IDB||await ouvrirIDB();return new Promise((res,rej)=>{const t=IDB.transaction('kv').objectStore('kv').get(k);t.onsuccess=()=>res(t.result);t.onerror=()=>rej(t.error)})}
async function kvSet(k,v){IDB=IDB||await ouvrirIDB();return new Promise((res,rej)=>{const tx=IDB.transaction('kv','readwrite');tx.objectStore('kv').put(v,k);tx.oncomplete=()=>res();tx.onerror=()=>rej(tx.error)})}
async function kvDel(k){IDB=IDB||await ouvrirIDB();return new Promise((res,rej)=>{const tx=IDB.transaction('kv','readwrite');tx.objectStore('kv').delete(k);tx.oncomplete=()=>res();tx.onerror=()=>rej(tx.error)})}
const LOC={donnees:null,file:[],rev:0,dernier:'',etat:'',msg:'',lu:false,demoV:0,occupe:false,manuel:false,modifie:''};
async function locCharger(){if(LOC.lu)return;const e=await kvGet('etat');if(e)Object.assign(LOC,{donnees:e.donnees||null,file:e.file||[],rev:e.rev||0,dernier:e.dernier||'',demoV:e.demoV||0,modifie:e.modifie||''});LOC.lu=true}
async function locSauver(){
  try{await sauvAutoDues()}catch(e){note('sauvegarde automatique',e)}   // avant d'écrire : l'état enregistré est encore celui de l'instant d'une sauvegarde due
  LOC.modifie=new Date().toISOString();
  await kvSet('etat',{donnees:LOC.donnees,file:LOC.file,rev:LOC.rev,dernier:LOC.dernier,demoV:LOC.demoV,modifie:LOC.modifie});
  copieHorsBientot()}

/* copie hors de l'application et sauvegardes automatiques : dans sauvegarde.js (11/12) */
const maintenant=()=>new Date().toISOString();
const nouvelIdOp=()=>'t'+Date.now().toString(36)+Math.random().toString(36).slice(2,7);
function verifLocale(d){if(!/^\d{4}-\d{2}-\d{2}$/.test(d.date||''))throw new Error('Date invalide.');if(!(+d.montant>0))throw new Error('Le montant doit être positif.');if(!String(d.libelle||'').trim())throw new Error('Le libellé est obligatoire.')}
function appliquerReleve(prm,ch){(prm.comptes||[]).forEach(c=>{if(c.id!==ch.compte)return;
  c.releves=(c.releves||[]).filter(r=>r.date!==ch.date).concat(ch.solde==null?[]:[{date:ch.date,solde:ch.solde,...(ch.heure?{heure:ch.heure}:{})}]).sort((a,b)=>a.date<b.date?-1:1)})}
/* après une synchronisation, les données reçues de l'ordinateur remplacent les réglages du téléphone : on y rejoue,
   dans l'ordre, ce qui est encore en attente d'envoi (soldes notés, réglages faits hors ligne) */
function reappliquerEnAttente(){const M=window.AppYaMoteur;
  for(const c of LOC.file){if(c.type==='releve')appliquerReleve(LOC.donnees.parametres,c);
    else if(c.type==='del'&&M){if(c.doc&&c.doc.id===c.id)M.mettreALaCorbeille(LOC.donnees,c.doc,c.maj)}   // supprimée ici, pas encore reçue
    else if(c.type==='set'&&M)M.horsCorbeille(LOC.donnees,c.id)
    else if(c.type==='corbeille'&&M){try{const k=c.corps||{};if(k.action==='effacer'){const la=new Set((LOC.donnees.corbeille||[]).map(x=>x.id)),ids=(k.ids||[]).filter(i=>la.has(i));if(ids.length)M.corbeille(LOC.donnees,{action:'effacer',ids})}
      else M.corbeille(LOC.donnees,k)}catch(e){note('corbeille en attente',e)}}
    else if(c.type==='params'&&M){try{   // avec base : fusion avec ce que l'ordinateur a changé entre-temps (sinon remplacement)
      const corps=c.base&&M.fusionnerReglages?M.fusionnerReglages(LOC.donnees.parametres,c.base,c.corps).corps:JSON.parse(JSON.stringify(c.corps));
      M.regler(LOC.donnees,corps)}catch(e){c.erreur='Réglage non appliqué sur ce téléphone : '+e.message;note('réglage en attente',e)}}}}
async function releveLocal(compte,date,solde,heure){await locPret();
  const ch={type:'releve',id:nouvelIdOp(),maj:maintenant(),compte,date,solde,...(heure?{heure}:{}),doc:{libelle:`solde de ${nomCpt(compte)} au ${dmy(date)}`}};
  LOC.file=LOC.file.filter(x=>!(x.type==='releve'&&x.compte===compte&&x.date===date)).concat([ch]);   // le dernier solde noté à cette date remplace le précédent
  appliquerReleve(LOC.donnees.parametres,ch);await locSauver();syncBientot()}
function enFile(ch){LOC.file=LOC.file.filter(x=>x.id!==ch.id).concat([ch])}   // le dernier changement d'une ligne remplace le précédent
async function locPret(){
  await locCharger();
  if(!LOC.donnees){await synchroniser();
    if(!LOC.donnees)throw new Error("Première ouverture : reliez le téléphone à l'ordinateur (Tailscale actif, ordinateur allumé) pour charger vos données une première fois.")}
}
function chargerScript(src){return new Promise((res,rej)=>{const s=document.createElement('script');s.src=src;s.onload=res;s.onerror=()=>rej(new Error('Module introuvable : '+src));document.head.appendChild(s)})}
async function donneesDemo(){if(!window.AppYaDemo)await chargerScript('demo.js');LOC.demoV=window.AppYaDemo.version||1;return window.AppYaDemo.generer(today)}
/* démo enregistrée par une version précédente des données simulées : elle est recréée */
async function demoAJour(){if(!MODE_DEMO||!LOC.donnees)return;if(!window.AppYaDemo)await chargerScript('demo.js');if(LOC.demoV!==(window.AppYaDemo.version||1))LOC.donnees=null}
async function reqAutonome(method,url,body){
  const p=url.split('?')[0],M=window.AppYaMoteur;
  await locCharger();
  await demoAJour();
  if(!LOC.donnees){LOC.donnees=MODE_DEMO?await donneesDemo():(await reprendreCopieHors())||M.vide();await locSauver()}
  if(M.purgerCorbeille(LOC.donnees))await locSauver();   // corbeille plus vieille que le délai choisi : effacée pour de bon
  if(!MODE_DEMO&&M.convertirVersementsTiers(LOC.donnees,nouvelIdOp))await locSauver();   // anciens « Versé au compte de » (retirés le 01/12)
  const d=LOC.donnees,ops=d.operations;
  if(method==='GET'&&p==='/api/info')return MODE_DEMO?{version:'',fichier:'données de démonstration (simulées)',sauvegardes:'aucune',app:'appya'}:{version:'',fichier:'dans cet appareil (rien ne quitte le téléphone)',sauvegardes:'Données et réglages › Sauvegarde',app:'appya'};
  if(method==='GET'&&p==='/api/donnees')return JSON.parse(JSON.stringify(d));
  if(method==='GET'&&p==='/api/corbeille')return M.etatCorbeille(d);
  if(method==='GET'&&p==='/api/historique')return M.resumeHistorique(d);
  // chaque écriture travaille sur une copie : une erreur de validation ne laisse rien à moitié fait
  const essai=JSON.parse(JSON.stringify(d));let res;
  const m=p.match(/^\/api\/operations\/([\w-]+)$/);
  if(p==='/api/operations'&&method==='POST'){const docs=Array.isArray(body)?body:[body];
    const nouv=docs.map(doc=>({id:nouvelIdOp(),...M.nettoyer(doc,essai)}));nouv.forEach(o=>M.marquer(essai,o));essai.operations.push(...nouv);
    res=Array.isArray(body)?nouv:nouv[0]}
  else if(m&&method==='PUT'){const i=essai.operations.findIndex(o=>o.id===m[1]);if(i<0)throw new Error('Ligne introuvable (déjà supprimée ?).');
    res=essai.operations[i]=M.marquer(essai,{id:m[1],...M.nettoyer(body,essai)})}
  else if(m&&method==='DELETE'){const i=essai.operations.findIndex(o=>o.id===m[1]);if(i<0)throw new Error('Ligne introuvable (déjà supprimée ?).');
    M.mettreALaCorbeille(essai,essai.operations[i]);essai.operations.splice(i,1);essai.supprimees=(essai.supprimees||[]).filter(t=>t.id!==m[1]).concat([M.marquer(essai,{id:m[1]})]);res={supprime:m[1]}}
  else if(p==='/api/parametres'&&method==='PUT')res=M.regler(essai,body||{});
  else if(p==='/api/reclasser'&&method==='POST')res=M.reclasser(essai,body||{});
  else if(p==='/api/corbeille'&&method==='POST')res=M.corbeille(essai,body||{});
  else throw new Error('Action indisponible dans la version autonome.');
  LOC.donnees=essai;await locSauver();return JSON.parse(JSON.stringify(res));
}
async function reqLocale(method,url,body){
  if(MODE_AUTONOME)return reqAutonome(method,url,body);
  const p=url.split('?')[0];
  if(method==='GET'&&p==='/api/info'){try{return await reqServeur(method,url)}catch(e){return {version:'',fichier:"dans le téléphone, synchronisé avec l'ordinateur",sauvegardes:"sur l'ordinateur",app:'appya'}}}
  /* 15/12 (demande de l'utilisateur : tout ce qui est sur l'ordinateur se consulte et se modifie sur le téléphone, la liaison
     ne sert qu'à synchroniser) : le téléphone garde sa copie de la corbeille et de l'historique des réglages (reçues à la
     synchronisation) ; il agit dessus hors ligne, et ses actions partent à l'ordinateur dans la file, comme les saisies */
  await locPret();
  const M=window.AppYaMoteur;
  if(method==='GET'&&p==='/api/corbeille')return M.etatCorbeille(LOC.donnees);
  if(method==='GET'&&p==='/api/historique')return M.resumeHistorique(LOC.donnees);
  const ops=LOC.donnees.operations;
  if(method==='GET'&&p==='/api/donnees')return JSON.parse(JSON.stringify(LOC.donnees));
  if(p==='/api/operations'&&method==='POST'){const docs=Array.isArray(body)?body:[body];docs.forEach(verifLocale);
    const out=docs.map(x=>{const o={...x,id:nouvelIdOp(),maj:maintenant(),cree:x.cree||new Date().toISOString().slice(0,19)+'Z'};ops.push(o);enFile({type:'set',id:o.id,maj:o.maj,doc:o});return o});
    await locSauver();syncBientot();return Array.isArray(body)?out:out[0]}
  const m=p.match(/^\/api\/operations\/([\w-]+)$/);
  if(m&&method==='PUT'){verifLocale(body);const i=ops.findIndex(o=>o.id===m[1]);if(i<0)throw new Error('Ligne introuvable.');
    const o={...body,id:m[1],maj:maintenant()};ops[i]=o;enFile({type:'set',id:o.id,maj:o.maj,doc:o});await locSauver();syncBientot();return o}
  if(m&&method==='DELETE'){const i=ops.findIndex(o=>o.id===m[1]);if(i<0)throw new Error('Ligne introuvable.');
    const maj=maintenant();M.mettreALaCorbeille(LOC.donnees,ops[i],maj);ops.splice(i,1);enFile({type:'del',id:m[1],maj,doc:LOC.donnees.corbeille[LOC.donnees.corbeille.length-1]});
    await locSauver();syncBientot();return {supprime:m[1]}}
  /* réglages et reclassements : faits dans le téléphone (même hors ligne), mis en file d'attente comme les saisies et
     appliqués par l'ordinateur à la synchronisation. Retour en arrière et réglages d'origine (15/12) : calculés ici sur
     l'historique du téléphone, puis envoyés comme un réglage ordinaire (les sections qui changent) + les lignes reclassées */
  if(p==='/api/parametres'&&method==='PUT'&&M&&body&&(body.restaurer!=null||body.retablir_sections!=null||body.origine)){
    const SECT=M.SECTIONS_REGLAGES,prm=LOC.donnees.parametres||{};
    const essai=JSON.parse(JSON.stringify(LOC.donnees)),res=M.regler(essai,JSON.parse(JSON.stringify(body))),apres=essai.parametres||{};
    const corps={},base={},js=JSON.stringify;
    for(const k of SECT){const a=k in prm?prm[k]:undefined,b=k in apres?apres[k]:undefined;if(js(a)!==js(b)){corps[k]=b===undefined?null:JSON.parse(js(b));if(a!==undefined)base[k]=JSON.parse(js(a))}}
    const avant=new Map(ops.map(o=>[o.id,js([o.categorie,o.cat_revenu])])),maj=maintenant();
    LOC.donnees=essai;
    if(Object.keys(corps).length)LOC.file=LOC.file.concat([{type:'params',id:nouvelIdOp(),maj,corps,base,doc:{libelle:'retour en arrière : '+Object.keys(corps).join(', ')}}]);
    for(const o of essai.operations)if(avant.has(o.id)&&avant.get(o.id)!==js([o.categorie,o.cat_revenu])){o.maj=maj;enFile({type:'set',id:o.id,maj,doc:o})}
    await locSauver();syncBientot();return JSON.parse(JSON.stringify(res))}
  if(p==='/api/parametres'&&method==='PUT'&&M&&body){
    /* base = sections touchées telles que le téléphone les voyait : l'ordinateur n'appliquera que ce qui a changé
       (fusion élément par élément), sans effacer ce qui a été réglé sur l'ordinateur entre-temps */
    const prm=LOC.donnees.parametres||{},base={};
    for(const k of M.SECTIONS_REGLAGES)if(k in body&&k in prm)base[k]=JSON.parse(JSON.stringify(prm[k]));
    const essai=JSON.parse(JSON.stringify(LOC.donnees)),res=M.regler(essai,JSON.parse(JSON.stringify(body)));
    LOC.donnees=essai;LOC.file=LOC.file.concat([{type:'params',id:nouvelIdOp(),maj:maintenant(),corps:body,base,doc:{libelle:'réglages : '+Object.keys(body).join(', ')}}]);
    await locSauver();syncBientot();return JSON.parse(JSON.stringify(res))}
  if(p==='/api/reclasser'&&method==='POST'&&M){
    const avant=new Map(ops.map(o=>[o.id,o.categorie])),res=M.reclasser(LOC.donnees,body||{});
    for(const o of LOC.donnees.operations)if(avant.get(o.id)!==o.categorie){o.maj=maintenant();enFile({type:'set',id:o.id,maj:o.maj,doc:o})}
    await locSauver();syncBientot();return res}
  if(p==='/api/corbeille'&&method==='POST'&&M){
    const essai=JSON.parse(JSON.stringify(LOC.donnees)),b=body||{},maj=maintenant(),lib=t=>({libelle:'corbeille : '+t});
    let corps=b,res;
    if(b.action==='vider'){const ids=(essai.corbeille||[]).map(x=>x.id);corps={action:'effacer',ids};res={effacees:ids.length};if(ids.length)M.corbeille(essai,corps)}
    else res=M.corbeille(essai,b);
    LOC.donnees=essai;
    if(b.action==='retablir')for(const o of res.retablies||[]){const x={...o,maj};delete x.rev;enFile({type:'set',id:o.id,maj,doc:x})}   // l'ordinateur la retire de sa corbeille (même id)
    else if(corps.action!=='effacer'||corps.ids.length)LOC.file=LOC.file.concat([{type:'corbeille',id:nouvelIdOp(),maj,corps,doc:lib(corps.action==='delai'?`délai ${corps.jours} j`:`${corps.ids.length} effacée(s)`)}]);
    await locSauver();syncBientot();return JSON.parse(JSON.stringify(res))}
  try{const r=await reqServeur(method,url,body);await synchroniser();return r}
  catch(e){throw new Error(e.horsLigne?"Ce réglage se fait quand le téléphone est relié à l'ordinateur (Tailscale actif, ordinateur allumé). Les saisies, elles, marchent hors ligne.":e.message)}
}
async function req(method,url,body){return MODE_SYNC||MODE_AUTONOME?reqLocale(method,url,body):reqServeur(method,url,body)}
let syncEnCours=null,syncT=null,syncEncore=false;
function syncBientot(){clearTimeout(syncT);syncT=setTimeout(()=>synchroniser(),2500);majSync()}
/* une demande arrivée pendant un échange en cours déclenche un second passage juste après : rien de ce qui a été
   saisi entre-temps n'attend la synchronisation suivante */
function synchroniser(){
  if(!MODE_SYNC)return Promise.resolve();
  if(syncEnCours){syncEncore=true;return syncEnCours}
  LOC.occupe=true;
  syncEnCours=(async()=>{do{syncEncore=false;await unPassage()}while(syncEncore&&LOC.etat==='ok')})().finally(()=>{syncEnCours=null;LOC.occupe=false;LOC.manuel=false;majSync()});
  return syncEnCours;
}
async function unPassage(){
    majSync();
    try{
      await locCharger();
      const envoi=LOC.file.map(({erreur,...c})=>c),cle=c=>c.id+'|'+c.maj,envoyes=new Set(envoi.map(cle));
      const r=await reqServeur('POST','/api/sync',{depuis:LOC.donnees?LOC.rev:0,horloge:maintenant(),changements:envoi});
      const rejets=new Map((r.rejets||[]).map(x=>[x.id,x.erreur]));
      // retirer de la file ce qui est arrivé ; garder (avec le motif) ce qui a été refusé, et ce qui a été saisi pendant l'échange
      LOC.file=LOC.file.filter(c=>!envoyes.has(cle(c))||rejets.has(c.id)).map(c=>envoyes.has(cle(c))&&rejets.has(c.id)?{...c,erreur:rejets.get(c.id)}:c);
      if(!LOC.donnees)LOC.donnees={version:r.version,parametres:r.parametres,operations:[]};
      const attente=new Set(LOC.file.map(c=>c.id)),ops=LOC.donnees.operations,idx=new Map(ops.map((o,i)=>[o.id,i]));
      for(const o of r.operations||[]){if(attente.has(o.id))continue;const i=idx.get(o.id);if(i===undefined){idx.set(o.id,ops.length);ops.push(o)}else ops[i]=o}
      const sup=new Set((r.supprimees||[]).filter(t=>!attente.has(t.id)).map(t=>t.id));
      if(sup.size)LOC.donnees.operations=ops.filter(o=>!sup.has(o.id));
      Object.assign(LOC.donnees,{parametres:r.parametres,version:r.version});
      if(Array.isArray(r.corbeille))LOC.donnees.corbeille=r.corbeille;   // ordinateur d'avant le 15/12 : rien reçu, copie gardée
      if(Array.isArray(r.historique))LOC.donnees.historique=r.historique;
      reappliquerEnAttente();   // soldes et réglages notés sur le téléphone, pas encore reçus par l'ordinateur
      LOC.rev=r.rev;LOC.dernier=maintenant();LOC.etat='ok';LOC.msg='';
      await locSauver();
      if((r.conflits||[]).length)status(`Synchronisation : ${r.conflits.length} conflit${r.conflits.length>1?'s':''} réglé${r.conflits.length>1?'s':''} — `+r.conflits.map(c=>`« ${c.libelle||c.id} » ${c.motif}`).join(' ; ')+'.');
      if(ready)await charger(true);
    }catch(e){LOC.etat=e.horsLigne?'horsligne':'erreur';LOC.msg=e.message}
    majSync();
}
function majSync(){
  if(!MODE_SYNC)return;const b=$('syncBtn');b.hidden=false;
  const n=LOC.file.length,refus=LOC.file.filter(c=>c.erreur).length,h=LOC.dernier?new Date(LOC.dernier).toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'}):'';
  let t,cls='';
  // « Synchronisation… » seulement s'il y a quelque chose à envoyer, si on a touché le bouton ou au tout premier échange ;
  // les vérifications automatiques (ouverture, toutes les 2 min) gardent l'état connu (« ✓ À jour »)
  if(LOC.occupe&&(n||LOC.manuel||!LOC.dernier))t='⟳ Synchronisation…';
  else if(refus){t=`⚠ ${refus} ligne${refus>1?'s':''} refusée${refus>1?'s':''}`;cls='err'}
  else if(LOC.etat==='horsligne'||LOC.etat==='erreur'){t=`Hors ligne${n?` · ${n} en attente`:''}`;cls='off'}
  else if(n)t=`⟳ ${n} en attente`;
  else t=`✓ À jour${h?' · '+h:''}`;
  // sur téléphone, le détail après « · » (heure, nombre en attente) se cache pour tenir sur la ligne du logo
  const i=t.indexOf(' · ');b.innerHTML=i<0?esc(t):`${esc(t.slice(0,i))}<span class="syncdet">${esc(t.slice(i))}</span>`;b.className='btn ghost syncpill '+cls;
  b.title=(LOC.dernier?`Dernière synchronisation : ${new Date(LOC.dernier).toLocaleString('fr-FR')}. `:'')+'Toucher pour synchroniser maintenant.';
}
$('syncBtn').onclick=async()=>{
  LOC.manuel=true;majSync();await synchroniser();const refus=LOC.file.filter(c=>c.erreur);
  if(refus.length)status("Lignes refusées par l'ordinateur : "+refus.map(c=>`« ${(c.doc&&c.doc.libelle)||c.id} » : ${c.erreur}`).join(' ; ')+'. Modifiez-les ou supprimez-les, puis synchronisez.',true);
  else if(LOC.etat==='horsligne')status("Pas de liaison avec l'ordinateur : vérifiez que Tailscale est actif sur le téléphone et que l'ordinateur est allumé. Vos saisies restent en attente dans le téléphone.",true);
  else status('');
};

const norm=x=>{const n=NAT[x.nature]?x.nature:'depense';return {id:x.id,date:String(x.date||''),montant:+x.montant||0,libelle:String(x.libelle||''),nature:n,
  compte:x.compte||'especes',vers:x.vers||'',personne:String(x.personne||''),echeance:x.echeance||'',bien:x.bien||'',achat:n==='investissement'&&x.achat===true,contrat:n==='investissement'&&x.projet&&x.contrat?String(x.contrat):'',devis:n==='investissement'&&x.projet&&x.devis?String(x.devis):'',projet:n==='investissement'&&x.projet?String(x.projet):'',
  motif:n==='perte'?String(x.motif||'autre'):'',attendu:(n==='suspens'||n==='regularisation')&&x.attendu===true,suspens:['depense','virement','perte','revenu','regularisation'].includes(n)?String(x.suspens||''):'',
  recu:n==='dette'&&x.recu===true,dette:(n==='depense'||n==='paiement')?String(x.dette||''):'',
  categorie:n==='depense'?(CAT[x.categorie]?x.categorie:'autre'):n==='dette'&&CAT[x.categorie]?x.categorie:'',remarque:String(x.remarque||''),cree:String(x.cree||''),
  montant_devise:+x.montant_devise||0,montant_vers:n==='virement'?+x.montant_vers||0:0,
  vehicule:x.vehicule||'',cat_vehicule:x.cat_vehicule||'',cat_maison:x.cat_maison||'',materiau:n==='investissement'?String(x.materiau||''):'',km:+x.km||0,quantite:+x.quantite||0,unite:x.unite||'',
  cat_revenu:n==='revenu'?String(x.cat_revenu||''):'',pour:n==='depense'&&Array.isArray(x.pour)?x.pour.slice():[],ponctuel:n==='revenu'?+x.ponctuel||0:0,cat_ponctuel:n==='revenu'&&x.ponctuel?String(x.cat_ponctuel||'autre'):'',mois:n==='revenu'&&/^\d{4}-\d{2}$/.test(x.mois||'')?x.mois:'',evenement:(n==='depense'||n==='revenu'||n==='investissement')?String(x.evenement||''):'',prog:x.prog||'',prog_date:x.prog_date||''}};
const api={
  async add(doc){const x=await req('POST','/api/operations',doc);all.push(norm(x));return x},
  async addMany(docs){const xs=await req('POST','/api/operations',docs);xs.forEach(x=>all.push(norm(x)));return xs},
  async put(id,doc){const x=await req('PUT','/api/operations/'+encodeURIComponent(id),doc);all=all.map(e=>e.id===id?norm(x):e);return x},
  async del(id){await req('DELETE','/api/operations/'+encodeURIComponent(id));all=all.filter(e=>e.id!==id)},
  /* « Annuler » juste après une suppression : l'opération revient de la corbeille, même identifiant. Téléphone relié :
     la suppression est peut-être encore en attente d'envoi ; la remise (même id, plus récente) la remplace dans la file,
     et l'ordinateur la retire de sa corbeille s'il l'avait déjà reçue (synchroniser → hors_corbeille). */
  async retablir(e){
    if(MODE_SYNC){await locPret();const o={...docOp(e),id:e.id,cree:e.cree||new Date().toISOString().slice(0,19)+'Z',maj:maintenant()};
      LOC.donnees.operations.push(o);window.AppYaMoteur.horsCorbeille(LOC.donnees,o.id);enFile({type:'set',id:o.id,maj:o.maj,doc:o});await locSauver();syncBientot();all.push(norm(o));return}
    await req('POST','/api/corbeille',{action:'retablir',ids:[e.id]});await charger(true)},
  async params(body){const r=await req('PUT','/api/parametres',body);annulable('Réglages enregistrés.',annulerDernierReglage);return r},
  async reclasser(changements){return req('POST','/api/reclasser',{changements})},
  /* noter (ou retirer, solde null) le solde d'un compte à une date. Téléphone synchronisé : file d'attente, comme
     une saisie, donc possible hors ligne ; ailleurs : réglage direct (liste des comptes). */
  async releve(compte,date,solde,heureGardee){
    // solde noté pour aujourd'hui : on retient l'heure, pour que les opérations du jour saisies ensuite comptent après lui ;
    // correction d'un relevé existant : son heure d'origine (heureGardee) est gardée
    const heure=solde===null?'':heureGardee!==undefined?heureGardee:date===today?new Date().toISOString().slice(0,19)+'Z':'';
    if(MODE_SYNC)return releveLocal(compte,date,solde,heure);
    return this.params({comptes:TOUS.map(c=>c.id!==compte?c:{...c,releves:c.releves.filter(r=>r.date!==date).concat(solde===null?[]:[{date,solde,...(heure?{heure}:{})}])})})}
};
function status(msg,err){const s=$('status');s.hidden=!msg;s.setAttribute('role',err?'alert':'status');if(msg){s.textContent=msg;s.className='note'+(err?' err':'')}}
/* Panneaux de Données et réglages (postes, comptes, événements, programmées, libellés) : préparés tout de suite si on les
   regarde, sinon juste après l'affichage de la vue, pour que les chiffres apparaissent d'abord */
let panT=0;
function panneauxReglages(){clearTimeout(panT);const go=()=>{if(!dirty)openPostes();if(!cbDirty)openCB();if(!evtDirty)openEvt();if(!progDirty)openProg();if(!foyDirty)openFoyers();renderLibs()};
  if(view==='donnees')go();else requestAnimationFrame(()=>{panT=setTimeout(go,0)})}
let REV_VU=null;   // ordinateur : révision des données déjà affichée (rien à redessiner si elle n'a pas changé)
async function charger(silencieux){
  try{
    const d=await req('GET','/api/donnees');
    if(silencieux&&ready&&!MODE_SYNC&&!MODE_AUTONOME&&d.rev!=null&&d.rev===REV_VU)return;
    REV_VU=d.rev;
    const p=d.parametres||{};
    setPostes(p.postes);setComptes(p.comptes);setBiens(p.biens);setRevenus(p.revenus);setEvenements(p.evenements);setProgrammees(p.programmees);setFoyers(p.foyers);setDevises(p.devises);DEBUT_SUIVI=p.debut_suivi||'';
    const enCorb=new Set(CORB.map(c=>c.id));OPS_CORB={};
    all=(d.operations||[]).map(norm).filter(e=>{if(!e.date)return false;const k=enCorb.has(e.compte)?e.compte:enCorb.has(e.vers)?e.vers:'';if(k){OPS_CORB[k]=(OPS_CORB[k]||0)+1;return false}return true});HIST=Array.isArray(d.historique)?d.historique:MODE_SYNC?HIST:null;   // téléphone relié : lu sur l'ordinateur par renderHistorique
    DELAI_CORB=Number.isInteger(p.corbeille_jours)&&p.corbeille_jours>=1&&p.corbeille_jours<=365?p.corbeille_jours:30;if(!$('savBox').hidden){renderHistorique();renderCorbeille()}
    budgets=p.budgets||{};
    if(!ready){ready=true;
      // au premier chargement, se placer sur le dernier mois saisi si le mois courant est vide
      if(!monthItems(cur.y,cur.m).length&&all.length){const last=all.map(e=>e.date).filter(d=>d<=today).sort().pop()||all[0].date;cur={y:+last.slice(0,4),m:+last.slice(5,7)-1}}}
    status('');if(editId&&!all.some(e=>e.id===editId))resetForm();
    fillSelects();render();panneauxReglages();
    // annonce « données affichées » (opérations ET réglages) : le test navigateur l'attend au lieu de compter le temps
    document.dispatchEvent(new Event('daftar-donnees'));
  }catch(e){if(!silencieux)status(e.message,true);if(!ready)$('list').innerHTML='<div class="empty">Impossible de lire les données.</div>'}
}

/* ================= calculs ================= */
const sorted=a=>[...a].sort((x,y)=>x.date<y.date?-1:x.date>y.date?1:(x.cree<y.cree?-1:1));
function monthItems(y,m){const p=`${y}-${pad(m+1)}`;return all.filter(e=>perso(e)&&e.date.startsWith(p))}
function yearItems(y){return all.filter(e=>perso(e)&&e.date.startsWith(y+'-'))}
/* mois concerné d'un revenu (champ « mois », AAAA-MM ; 2026-11-30, demande de l'utilisateur : prime de novembre versée en
   décembre). Les INDICATEURS (entrées, solde du mois, taux d'épargne, revenu attendu, statistiques) le comptent dans ce
   mois ; le journal, les soldes des comptes et les relevés gardent sa date. rattacher(ops, dans) : retire des opérations
   d'une période les revenus rattachés à un mois hors période, et ajoute ceux d'ailleurs rattachés à un mois de la période. */
function rattacher(ops,dans){const ici=new Set(ops);
  return ops.filter(e=>!(e.nature==='revenu'&&e.mois&&!dans(e.mois))).concat(all.filter(e=>e.nature==='revenu'&&e.mois&&!ici.has(e)&&perso(e)&&dans(e.mois)))}
function monthItemsC(y,m){const p=`${y}-${pad(m+1)}`;return rattacher(monthItems(y,m),k=>k===p)}
function yearItemsC(y){return rattacher(yearItems(y),k=>k.startsWith(y+'-'))}
const sum=a=>a.reduce((s,e)=>s+e.montant,0);
/* type de revenu (enregistré, sinon deviné du libellé) ; exceptionnel = rattaché à un événement, ou revenu ponctuel */
function guessCatR(lib){return guessCat(lib,REVENUS)}
const catRev=e=>REV[e.cat_revenu]?e.cat_revenu:guessCatR(e.libelle);
const estExc=e=>(e.nature==='depense'||e.nature==='revenu')&&(!!e.evenement||(e.nature==='revenu'&&!(REV[catRev(e)]||{}).courant));
/* « dont ponctuel » : part exceptionnelle d'un revenu courant reçu en un seul virement (rappel, bonus versé avec le
   salaire). L'opération garde le montant du virement (solde, relevé) ; seuls les calculs courant / exceptionnel la
   partagent. Sans effet sur un revenu déjà exceptionnel (type ponctuel ou événement). */
const partPonct=e=>e.nature==='revenu'&&e.ponctuel>0&&!estExc(e)?Math.min(e.ponctuel,e.montant):0;
const revCour=e=>e.nature==='revenu'&&!estExc(e)?e.montant-partPonct(e):0;   // part courante d'un revenu
const revExc=e=>e.nature!=='revenu'?0:estExc(e)?e.montant:partPonct(e);     // part exceptionnelle d'un revenu
const sumF=(a,f)=>a.reduce((s,e)=>s+f(e),0);
function guessEvt(lib){const L=normTxt(lib);const ev=EVTS.find(x=>x.mots.some(m=>{const k=normTxt(m);return k&&hasWord(L,k)}));return ev?ev.id:''}
const deps=a=>a.filter(e=>e.nature==='depense'&&!e.evenement&&perso(e));      // dépenses COURANTES (statistiques, postes, couleurs des jours)
const depsExc=a=>a.filter(e=>e.nature==='depense'&&e.evenement&&perso(e));    // dépenses exceptionnelles (rattachées à un événement)
const ofNat=(a,...n)=>sum(a.filter(e=>n.includes(e.nature)));
function byCat(items){const r={};deps(items).forEach(e=>r[e.categorie]=(r[e.categorie]||0)+e.montant);return r}
/* Flux d'une période : entrées − sorties ; les virements sont neutres.
   ent = entrées courantes = revenus courants SEULEMENT (règle de l'utilisateur, 2026-12-05 : un remboursement de prêt n'est
   pas une entrée courante, puisque le prêt n'était pas une sortie ; sept. 2026, seule entrée = 75 000 remboursés : solde
   +75 000 et taux d'épargne 100 %) ; rem = remboursements reçus (dans net seulement) ; entX = revenus exceptionnels ; dep = dépenses courantes,
   exc = dépenses exceptionnelles ; net compte TOUT (aucune opération n'échappe au solde) */
function flux(items){items=items.filter(perso);const ent=sumF(items,revCour),rem=ofNat(items,'remboursement'),entX=sumF(items,revExc),
  dep=sum(deps(items)),exc=sum(depsExc(items)),inv=ofNat(items,'investissement'),pre=ofNat(items,'pret'),ces=ofNat(items,'cession'),
  emp=sum(items.filter(e=>e.nature==='dette'&&e.recu)),rde=ofNat(items,'paiement'),per=ofNat(items,'perte');
  // cour = « Solde du mois / de l'année » (règle de l'utilisateur, 01/12, 2e version) : entrées courantes et exceptionnelles
  // − dépenses courantes et exceptionnelles ; ni l'investi, ni le prêté, ni les ventes de biens. net = toutes entrées −
  // toutes sorties (variation des comptes, vue Statistiques)
  // ces = argent reçu de la vente de biens (01/12) : ni revenu ni entrée courante, mais il entre sur les comptes (net)
  // emp / rde (02/12) : argent emprunté reçu, emprunts remboursés : ni revenu ni dépense, mais ils passent par les comptes (net)
  // per (31/12) : pertes, une sortie (net) sans être une dépense ; les sommes en suspens n'entrent dans aucun total
  return {ent,entX,dep,exc,inv,pre,rem,ces,emp,rde,per,cour:ent+entX-dep-exc,net:ent+entX+rem+ces+emp-dep-exc-inv-pre-rde-per}}
/* Carburant d'un engin (2026-12-05, demande de l'utilisateur) : type (essence par défaut, gasoil, autre) et prix du litre
   (700 FCFA par défaut, réglable dans sa fiche) ; un plein sans quantité notée vaut montant ÷ prix du litre (litres calculés
   à la saisie, estimés dans les statistiques pour les anciens pleins). */
const PRIX_LITRE_DEFAUT=700,CARBURANTS={essence:'Essence',gasoil:'Gasoil',autre:'Autre'};
const prixLitre=v=>v&&v.prix_litre>0?v.prix_litre:PRIX_LITRE_DEFAUT;
const litresDe=(montant,v)=>Math.round(montant/prixLitre(v)*100)/100;
/* Devise d'un compte (2026-12-04, demande de l'utilisateur) : un compte peut être tenu en dollars, en euros…, indépendamment
   de la devise d'affichage. Ses relevés et les montants saisis sur lui sont dans sa devise (« montant_devise » de
   l'opération, « montant_vers » pour le compte destinataire d'un virement) ; « montant » reste en francs CFA, au taux du jour
   de la saisie, pour tous les totaux. Le solde du compte se calcule dans sa devise, puis vaut en francs CFA au taux ACTUEL
   (Parités) dans le patrimoine. Une opération sans montant en devise (ancienne, collée) est convertie au taux actuel. */
const devCpt=cid=>{const c=CPT[cid];return c&&c.devise?c.devise:'XAF'};
const devInfo=code=>DEVISES.find(x=>x.code===code)||{code,nom:code,symbole:code,taux:1,inconnue:code!=='XAF'};
const enDevise=cid=>devCpt(cid)!=='XAF';
function effetD(e,cid){if(!enDevise(cid))return effet(e,cid);const t=devInfo(devCpt(cid)).taux||1;
  if(e.nature==='virement')return (e.vers===cid?(e.montant_vers||(e.compte===cid?0:e.montant/t)):0)-(e.compte===cid&&!e.suspens?(e.montant_devise||e.montant/t):0);
  return e.compte===cid?mvt(e)*(e.montant_devise||e.montant/t):0}
/* montant dans la devise d'un compte : 2 décimales, symbole de la devise */
const fmtDev=(v,code)=>{const d=devInfo(code);return `${v.toLocaleString('fr-FR',{minimumFractionDigits:Math.abs(v)<1e5&&!Number.isInteger(Math.round(v*100)/100)?2:0,maximumFractionDigits:2})} ${String(d.symbole||code).replace(/[<>&"']/g,'')}`};   // symbole saisi dans Parités : sans caractère HTML (revue du 05/12)
/* Effet d'une opération sur le solde d'un compte */
function effet(e,cid){
  if(e.nature==='virement')return (e.vers===cid?e.montant:0)-(e.compte===cid&&!e.suspens?e.montant:0);return e.compte===cid?mvt(e)*e.montant:0}
/* Solde d'un compte = dernier relevé noté + opérations datées APRÈS ce relevé (un relevé inclut les opérations de son jour).
   Chaque relevé est comparé au précédent + opérations intermédiaires : l'écart révèle une opération oubliée. */
/* une opération compte après un solde noté si elle est datée d'un jour suivant, ou du même jour mais saisie après
   l'heure où le solde a été noté (soldes notés « aujourd'hui ») ; sans heure, le solde inclut toutes les opérations de son jour */
const apresReleve=(e,r)=>!r||e.date>r.date||(e.date===r.date&&!!r.heure&&String(e.cree||'')>r.heure);
function etatCompte(c){
  const rel=[...c.releves].sort((a,b)=>a.date<b.date?-1:1);
  // compte en devise (04/12) : relevés, attendus et écarts dans SA devise ; solde (francs CFA) = solde en devise × taux actuel
  const dev=c.devise||'XAF',t=dev==='XAF'?1:devInfo(dev).taux||1,ef=e=>effetD(e,c.id),r2=v=>dev==='XAF'?v:Math.round(v*100)/100;
  const siennes=all.filter(e=>e.compte===c.id||e.vers===c.id);   // les autres opérations n'ont aucun effet sur lui (31/12 : tout le carnet était relu pour chaque relevé)
  const hist=rel.map((r,i)=>{if(!i)return {...r,attendu:null,ecart:0,ecartF:0};const p=rel[i-1];const att=r2(p.solde+siennes.filter(e=>apresReleve(e,p)&&!apresReleve(e,r)).reduce((s,e)=>s+ef(e),0));const ec=r2(r.solde-att);return {...r,attendu:att,ecart:ec,ecartF:Math.round(ec*t)}});
  const last=rel[rel.length-1];
  const apres=siennes.filter(e=>apresReleve(e,last)&&ef(e)!==0),soldeDev=r2((last?last.solde:0)+apres.reduce((s,e)=>s+ef(e),0));
  return {solde:dev==='XAF'?soldeDev:Math.round(soldeDev*t),soldeDev,dev,taux:t,last,n:apres.length,hist,ecarts:hist.filter(h=>h.ecart)};
}
/* Créances : un compte par personne, ouvert par un prêt, réduit par les remboursements jusqu'à zéro */
const PRET_RESTE={};   // id d'un prêt → ce qui en reste dû (rempli par creances)
function creances(){
  const g=new Map();
  for(const e of sorted(all)){
    if(e.nature!=='pret'&&e.nature!=='remboursement')continue;const k=normTxt(e.personne);if(!k)continue;
    let x=g.get(k);if(!x){x={key:k,nom:e.personne,prete:0,rembourse:0,debut:e.date,premier:e.date,dernier:e.date,echeance:'',prets:[]};g.set(k,x)}
    if(e.nature==='pret'){x.prete+=e.montant;if(e.compte)x.compte=e.compte;x.prets.push(e)}else x.rembourse+=e.montant;
    x.dernier=e.date;
  }
  /* remboursements partiels (vérifié le 02/12) : imputés aux prêts les plus anciens d'abord. « Depuis le » et l'échéance sont
     ceux des prêts PAS encore remboursés : un ancien prêt soldé ne met plus en retard un nouveau prêt à la même personne */
  for(const x of g.values()){let r=x.rembourse;const ouverts=[];
    for(const p of x.prets){const imp=Math.min(r,p.montant);r-=imp;PRET_RESTE[p.id]=p.montant-imp;if(p.montant-imp>0)ouverts.push(p)}
    if(ouverts.length){x.premier=ouverts[0].date;x.echeance=ouverts.filter(p=>p.echeance).map(p=>p.echeance).sort()[0]||''}
    delete x.prets}
  // vente d'un bien avec un reste dû (01/12) : une créance sur l'acheteur, réduite par les encaissements (opérations « cession »)
  for(const b of BIENS){if(!b.vente)continue;const s=etatVente(b);
    g.set('vente:'+b.id,{key:'vente:'+b.id,filtre:'b:'+b.id,nom:`${b.vente.acheteur||'Acheteur'} · vente de ${b.nom}`,prete:b.vente.prix,rembourse:s.encaisse,
      premier:b.vente.date,dernier:s.dernier||b.vente.date,echeance:b.vente.echeance||''})}
  return [...g.values()].map(x=>({...x,reste:x.prete-x.rembourse,retard:x.prete>x.rembourse&&x.echeance&&x.echeance<today})).sort((a,b)=>(b.reste>0)-(a.reste>0)||b.reste-a.reste);
}
/* Dettes (demande de l'utilisateur, 2026-12-02) : ce que vous devez, une ligne par dette (opération « dette »), réduite par
   ses paiements (dépense liée pour un achat à crédit, « paiement » pour un emprunt : champ « dette » = id). Tant que rien
   n'est payé, la dette n'est qu'une ligne inscrite (sauf emprunt reçu) ; elle compte en moins dans le patrimoine. */
function dettes(){
  const paye={},der={};for(const e of all)if(e.dette){paye[e.dette]=(paye[e.dette]||0)+e.montant;if(!der[e.dette]||e.date>der[e.dette])der[e.dette]=e.date}
  return all.filter(e=>e.nature==='dette').map(e=>{const p=paye[e.id]||0,reste=e.montant-p;
    return {id:e.id,key:e.id,filtre:'d:'+e.id,nom:e.personne,libelle:e.libelle,du:e.montant,paye:p,reste,recu:e.recu,categorie:e.categorie,compte:e.compte,
      premier:e.date,dernier:der[e.id]&&der[e.id]>e.date?der[e.id]:e.date,echeance:e.echeance,retard:reste>0&&!!e.echeance&&e.echeance<today}})
    .concat(BIENS.filter(b=>b.tranches).map(b=>{const a=etatAchat(b);
      return {id:'achat:'+b.id,key:'achat:'+b.id,achat:b.id,filtre:'b:'+b.id,nom:b.vendeur||'Vendeur',libelle:`achat de ${b.nom}`,du:a.prix,paye:a.paye,reste:a.reste,
        recu:false,compte:a.compte,premier:a.debut,dernier:a.dernier||a.debut,echeance:b.tranches.echeance||'',retard:a.reste>0&&!!b.tranches.echeance&&b.tranches.echeance<today}}))}
/* achat payé en plusieurs tranches (05/12, demande de l'utilisateur) : prix fixé dans la fiche (prix_achat), versements =
   investissements « achat » du bien ; le reste est dû au vendeur (dans dettes(), donc en moins du patrimoine). Sans
   b.tranches, le paiement est en une seule tranche : rien n'est dû. */
function etatAchat(b){const ops=all.filter(e=>e.nature==='investissement'&&e.achat&&e.bien===b.id).sort((x,y)=>x.date<y.date?-1:1),paye=sum(ops);
  const prix=b.prix_achat||paye,dern=ops[ops.length-1];
  return {prix,paye,reste:b.tranches?prix-paye:0,n:ops.length,debut:b.date_achat||(ops[0]||{}).date||today,dernier:dern?dern.date:'',compte:dern?dern.compte:''}}
/* sommes en suspens (31/12), de la plus récente ; reste = pas encore régularisé */
function suspensions(){const R={},D={};for(const e of all)if(e.suspens){R[e.suspens]=(R[e.suspens]||0)+e.montant;if(!D[e.suspens]||e.date>D[e.suspens])D[e.suspens]=e.date}
  return all.filter(e=>e.nature==='suspens').map(e=>{const regle=R[e.id]||0;
    return {id:e.id,op:e,libelle:e.libelle,montant:e.montant,attendu:e.attendu,compte:e.compte,date:e.date,regle,reste:Math.max(0,e.montant-regle),dernier:D[e.id]||'',jours:nbJ(e.date,today)-1}})
    .sort((a,b)=>a.date<b.date?1:a.date>b.date?-1:0)}
function personneConnue(nom){const k=normTxt(nom);if(!k)return nom;const cs=creances();const ex=cs.find(c=>c.key===k);if(ex)return ex.nom;
  const m=cs.filter(c=>c.key.startsWith(k+' ')||k.startsWith(c.key+' '));return m.length===1?m[0].nom:nom}
/* Bien : coût de revient = prix d'achat + investissements ; la valeur actuelle (estimée à la main) donne la plus- ou moins-value
   et un taux annuel moyen depuis l'achat : (valeur / coût)^(1/années) − 1.
   Achat noté au journal (investissement « achat », 2026-12-01) : c'est la sortie d'argent du prix d'achat ; il n'est compté
   qu'une fois (prix d'achat du bien, ou, s'il n'est pas renseigné, ces opérations) et ne fait pas partie des travaux. */
/* Vente d'un bien (2026-12-01) : prix convenu, encaissé (opérations « cession » du bien : comptant puis échéances), reste dû
   (créance sur l'acheteur), plus- ou moins-value = prix de vente − coût de revient. Un bien vendu ne compte plus dans les biens. */
function etatVente(b){const v=b.vente;if(!v)return null;const ops=all.filter(e=>e.nature==='cession'&&e.bien===b.id),encaisse=sum(ops);
  return {encaisse,reste:v.prix-encaisse,n:ops.length,dernier:ops.reduce((a,e)=>e.date>a?e.date:a,'')}}
function etatBien(b){
  const tout=all.filter(e=>e.nature==='investissement'&&e.bien===b.id),inv=tout.filter(e=>!e.achat),I=sum(inv);
  const achatNote=sum(tout.filter(e=>e.achat)),prix=b.prix_achat||achatNote;
  const usage=b.poste?all.filter(e=>e.nature==='depense'&&e.categorie===b.poste&&(!b.date_achat||e.date>=b.date_achat)):[];
  const cout=prix+I;const est=[...b.estimations].sort((x,y)=>x.date<y.date?-1:1).pop()||null;
  let V=null,pv=null,taux=null,ans=null;
  if(est){V=est.valeur;pv=V-cout;if(b.date_achat&&cout>0&&V>0){ans=(new Date(est.date)-new Date(b.date_achat))/(365.25*864e5);if(ans>=.25)taux=Math.pow(V/cout,1/ans)-1}}
  const vente=b.vente?{...etatVente(b),pv:b.vente.prix-cout}:null;
  return {nInv:inv.length,I,prix,achatNote,U:sum(usage),nU:usage.length,cout,est,V,pv,taux,ans,vente,valeur:b.vente?0:V!==null?V:cout};
}
function patrimoine(){
  const liq=MES().reduce((s,c)=>s+etatCompte(c).solde,0);
  const biens=BIENS.reduce((s,b)=>s+etatBien(b).valeur,0);
  // compte d'un tiers à découvert : vous avez avancé l'argent, il vous le doit (sauf avance « en sourdine » : gardée dans
  // le compte, pas comptée) ; un solde positif lui appartient (non compté)
  const av=TIERS().filter(c=>!c.sourdine).map(c=>Math.max(0,-etatCompte(c).solde)).filter(v=>v>0);
  const cre=creances().reduce((s,c)=>s+Math.max(0,c.reste),0)+av.reduce((a,v)=>a+v,0);
  const det=dettes().reduce((s,x)=>s+Math.max(0,x.reste),0);   // dettes (02/12) : en moins
  // en suspens (31/12) : débité d'un de vos comptes, pas encore régularisé : toujours à vous ; une somme attendue n'est pas comptée
  const sus=suspensions().filter(s=>!s.attendu&&perso(s.op)).reduce((a,s)=>a+s.reste,0);
  return {liq,biens,cre,det,sus,nTiers:av.length,net:liq+biens+cre+sus-det};
}

/* ================= reconnaissance d'une note ================= */
function comptesCites(L){
  const r=[];for(const c of COMPTES){let best=-1;for(const k of [...c.mots,c.nom].map(normTxt).filter(Boolean)){const i=wordPos(L,k);if(i>=0&&(best<0||i<best))best=i}if(best>=0)r.push({id:c.id,pos:best})}
  return r.sort((a,b)=>a.pos-b.pos).map(x=>x.id);
}
const defCourant=()=>(COMPTES.find(c=>c.type==='courant')||COMPTES[0]).id;
const defEpargne=()=>(COMPTES.find(c=>c.type==='epargne')||{}).id||'';
/* intérêts sans compte cité : le compte épargne qui les produit, c'est-à-dire celui qui porte un taux (s'il y en a
   plusieurs, celui dont le solde est le plus élevé : il produit le plus d'intérêts) ; à défaut, le premier compte épargne */
function compteInterets(){const l=MES().filter(c=>c.type==='epargne'&&+c.taux>0);
  if(l.length>1)return l.map(c=>[c.id,etatCompte(c).solde]).sort((a,b)=>b[1]-a[1])[0][0];return l.length?l[0].id:defEpargne()}
const MOTS_VIDES=new Set(['a','au','aux','de','du','des','la','le','par','pour','en','et','pret','prete','prets','avance','remb','rembourse','remboursement','remboursements','dette','dettes','emprunt','credit','achat','je','dois','doit','chez']);
function extrairePersonne(lib){
  const cpt=new Set(COMPTES.flatMap(c=>[...c.mots,c.nom]).map(normTxt));
  const t=String(lib).split(/\s+/).filter(w=>{const n=normTxt(w);return n&&!MOTS_VIDES.has(n)&&!n.startsWith('remb')&&!cpt.has(n)&&!/^[\d.,]+$/.test(n)});
  return personneConnue(t.join(' ').trim());
}
/* Nature, comptes, poste, bien et personne devinés à partir du seul libellé (aucun signe dans les notes) */
/* ===== type de matériau et quantité d'un achat pour une maison (22/12, demande de l'utilisateur : ciment, fer…) =====
   Listes : app/regles.js (materiaux, unites_materiau), validées par nettoyer (serveur.py ET moteur.js).
   guessMat(lib) → {materiau, quantite, unite} (quantite et unite seulement si un nombre est lu), ou {} sans matériau reconnu. */
const MATERIAUX=DAFTAR_REGLES.materiaux,MAT=Object.fromEntries(MATERIAUX.map(m=>[m.id,m]));
const UNITES_MAT=Object.fromEntries(DAFTAR_REGLES.unites_materiau.map(([id,un,pl])=>[id,{un,pl}]));
const libUnite=(u,q)=>{const x=UNITES_MAT[u]||UNITES_MAT.u;return q>=2?x.pl:x.un};
const fmtQte=(q,u)=>`${(+q).toLocaleString('fr-FR',{maximumFractionDigits:2})} ${libUnite(u,q)}`;
// une unité écrite (pluriels, faute courante « bene »)
const MOTS_UNITE=[['sac',/^sacs?$/],['barre',/^barres?$/],['benne',/^ben+es?$/],['voyage',/^voyages?$/],['kg',/^(kg|kgs|kilos?)$/],['L',/^(l|litres?)$/],
  ['m2',/^(m2|m²)$/],['m3',/^(m3|m³)$/],['rouleau',/^rouleaux?$/],['paquet',/^paquets?$/]];
const uniteEcrite=w=>(MOTS_UNITE.find(([,r])=>r.test(w))||[''])[0];
// mot propre du matériau : mot entier, ou début de mot pour un mot-clé de 5 lettres et plus (« briquaillons »)
// 28/12 (demande de l'utilisateur) : un type peut avoir des variantes (famille = le type général, motif = ce qui la distingue
// dans le libellé : « fer de 8 mm », « lisse », « sable moyen », « remblai sablé », « tôles nervurées », « lambour ») ; la
// famille se trouve par ses mots, puis la première variante dont le motif est dans le libellé, sinon le type général
const FAM=id=>(MAT[id]||{}).famille||id;
const VARIANTES={};for(const m of MATERIAUX)if(m.famille)(VARIANTES[m.famille]=VARIANTES[m.famille]||[]).push({id:m.id,re:new RegExp(m.motif)});
function matDe(L){const mots=L.split(/[^a-z0-9²³]+/).filter(Boolean);
  for(const m of MATERIAUX)if(!m.famille&&m.mots.some(k=>mots.some(w=>w===k||(k.length>=5&&w.startsWith(k))))){
    const v=(VARIANTES[m.id]||[]).find(x=>x.re.test(L));return v?v.id:m.id}
  return ''}
const NOMBRE_Q='(\\d{1,3}(?: \\d{3})+(?![\\d,.])|\\d+(?:[.,]\\d+)?)';
const DIM_Q=/^\s*(mm|cm|ml\b|m\b|[x×*]\s*\d|%|f\b|fcfa|cfa|frs?\b)/;   // dimension (8 cm, 0,9m×5,85m, 90×210) ou prix
const CLASSE_Q=['ciment','ciments','cimaf','cpj','cem','tranche','n','no','fer','fers','lisse','lisses','rond','ronds','clou','clous','pointe','pointes'];   // « ciment 35 » : classe du ciment ; « fer 12 », « lisse 6 » : diamètre (28/12) ; « clous 8 » : taille ; pas une quantité
function qteDe(L){
  if(/^tranche\b/.test(L))return null;   // paiement en tranches : la quantité est celle de la commande, pas de ce paiement
  const n=s=>+s.replace(/ /g,'').replace(',','.');let x;
  // 1. nombre suivi d'une unité : « 3 sacs », « ( 1kg) », « 2 bennes »
  const r1=new RegExp(NOMBRE_Q+'\\s*([a-z²³][a-z0-9²³]*)','g');
  while((x=r1.exec(L))){const u=uniteEcrite(x[2]);if(u)return {q:n(x[1]),u}}
  // 2. entre parenthèses : « (3) », « ( 1 avec Ali) » ; pas « (8 cm) » ni « (0,9m×5,85m) »
  const r2=new RegExp('\\(\\s*'+NOMBRE_Q+'([^)]*)\\)','g');
  while((x=r2.exec(L)))if(!DIM_Q.test(x[2]))return {q:n(x[1])};
  // 3. premier nombre hors parenthèses qui n'est ni une dimension, ni un prix, ni la classe d'un ciment : « 6 toles », « brique 4 000 »
  const r3=new RegExp(NOMBRE_Q,'g');
  while((x=r3.exec(L))){const av=L.slice(0,x.index),ap=L.slice(x.index+x[0].length);
    if(DIM_Q.test(ap)||av.lastIndexOf('(')>av.lastIndexOf(')')||CLASSE_Q.includes(av.trim().split(' ').pop()))continue;
    return {q:n(x[1])}}
  // 4. unité écrite sans nombre : « sable bene » = 1 benne
  for(const w of L.split(/[^a-z0-9²³]+/)){const u=uniteEcrite(w);if(['sac','benne','voyage','barre','rouleau','paquet'].includes(u))return {q:1,u}}
  return null}
function guessMat(lib){const L=normTxt(lib),m=matDe(L);if(!m)return {};
  const q=qteDe(L),r={materiau:m};if(q&&q.q>0){r.quantite=q.q;r.unite=q.u||MAT[m].unite}return r}
// prix habituel (24/12, demande de l'utilisateur : prix remplis d'après l'historique) : prix unitaire payé pour ce type et
// cette unité ; l'achat dont le libellé partage le plus de mots propres (« tôles nervurées », « fer 8 mm ») d'abord, puis le
// plus récent. Sans mot commun, le dernier prix seulement si les prix de ce type sont proches (sinon : articles différents).
const motsPrix=lib=>{const L=normTxt(lib),d=(L.match(/\d+(?:[.,]\d+)?\s*(?:mm|cm)\b/g)||[]).map(x=>x.replace(/\s/g,''));
  return d.concat(L.split(/[^a-z]+/).filter(w=>w.length>=4&&!['sacs','avec','pour','tranche','achat'].includes(w)).map(w=>w.replace(/s$/,'')))};
function prixHabituel(materiau,unite,lib,sauf){
  const L=all.filter(e=>e.nature==='investissement'&&e.materiau===materiau&&e.unite===unite&&e.quantite>0&&e.id!==sauf).sort((a,b)=>(b.date+b.cree).localeCompare(a.date+a.cree));
  if(!L.length)return null;const M=motsPrix(lib);let best=null,sc=0;
  for(const e of L){const m=motsPrix(e.libelle),s=M.filter(w=>m.includes(w)).length;if(s>sc){sc=s;best=e}}
  const pus=L.map(x=>x.montant/x.quantite);
  if(!best){if(Math.max(...pus)>Math.min(...pus)*1.5)return null;best=L[0]}
  return {pu:Math.round(best.montant/best.quantite*100)/100,date:best.date,libelle:best.libelle}}
// « Ciment · 3 sacs » : étiquette d'un achat pour une maison
// nom d'un type de matériau, avec sa dimension habituelle (tôle nervurée 5,8 × 0,9 m…) si le libellé ne la dit pas
const nomMat=id=>{const m=MAT[id]||MAT.autre;return m.dim&&!m.label.includes('(')?`${m.label} (${m.dim})`:m.label};
// complément de prix d'un achat (28/12 : « complément 1 000 F » pour échanger 2 fers contre du fer lisse) : un achat SANS
// quantité dont le libellé le dit ; compris dans le prix moyen de son type (les autres achats sans quantité n'y entrent pas)
const estComplement=e=>!(e.quantite>0)&&/\b(complement|difference|echange|supplement)/.test(normTxt(e.libelle));
const tagMat=e=>e.nature==='investissement'&&(e.materiau||(!e.vehicule&&e.quantite>0))?[e.materiau?nomMat(e.materiau):'',e.quantite>0?fmtQte(e.quantite,e.unite):''].filter(Boolean).join(' · '):'';
function guessOp(lib){
  const L=normTxt(lib),cites=comptesCites(L),dc=defCourant(),de=defEpargne();
  const r={nature:'depense',compte:cites[0]||'especes',vers:'',personne:'',bien:'',categorie:''};
  const fleche=/(>|→|\bvers\b)/.test(L);
  // en suspens, perte (31/12) : mots entiers (« volets » et « vol Paris » ne sont pas une perte)
  if(/\bsuspens\b/.test(L)){r.nature='suspens';r.compte=cites[0]||dc;r.attendu=MOTS_REVENU.some(k=>hasWord(L,k))}
  else if(/\b(pertes?|perdue?s?|volee?s?|arnaques?|erreurs? de comptage)\b/.test(L)){r.nature='perte';
    r.motif=/\bvol(ee?s?|e?s)?\b/.test(L)?'vol':/comptage/.test(L)?'comptage':/arnaque/.test(L)?'arnaque':/perdu/.test(L)?'perdu':'autre'}
  else if(hasWord(L,'retrait')){r.nature='virement';r.compte=cites.find(x=>x!=='especes')||dc;r.vers='especes'}
  // intérêts (« intérêts épargne ») : un revenu sur le compte cité, pas un virement vers l'épargne
  else if(hasWord(L,'interet')){r.nature='revenu';r.compte=cites[0]||compteInterets()||dc}
  else if(hasWord(L,'epargne')&&de){r.nature='virement';r.compte=cites[0]||dc;r.vers=cites[1]||(cites[0]===de?'':de);if(!r.vers||r.vers===r.compte){r.vers=de;r.compte=r.compte===de?dc:r.compte}}
  else if((fleche||hasWord(L,'transfert')||hasWord(L,'virement'))&&cites.length>=2){r.nature='virement';r.compte=cites[0];r.vers=cites[1]}
  // dette (02/12) : « dette 50000 boutique Halima », « emprunt 200000 Ali » (l'argent reçu) ; avant « remb » et « prêt »
  // (pas « crédit » : « crédit Airtel » est une recharge ; « remboursement emprunt » se note depuis Patrimoine › Dettes)
  else if((hasWord(L,'dette')||hasWord(L,'emprunt'))&&!hasWord(L,'remb')){r.nature='dette';r.personne=extrairePersonne(lib);r.recu=hasWord(L,'emprunt')}
  else if(hasWord(L,'remb')){r.nature='remboursement';r.personne=extrairePersonne(lib)}
  else if(hasWord(L,'pret')||hasWord(L,'avance')){r.nature='pret';r.personne=extrairePersonne(lib)}
  else if(MOTS_REVENU.some(k=>hasWord(L,k))||(hasWord(L,'virement')&&hasWord(L,'recu'))){r.nature='revenu';r.compte=cites[0]||dc}
  // mot-clé d'un bien → investissement, sauf un bien qui n'est pas un engin quand la note parle d'un engin (« réparation pompe
  // boîte » : la pompe du terrain ne l'emporte pas sur la boîte de la voiture)
  else{const b=BIENS.find(b=>b.mots.some(m=>{const k=normTxt(m);return k&&hasWord(L,k)}));if(b&&(b.vehicule||!(VEHS().length&&motVehFort(L)))){r.nature='investissement';r.bien=b.id}}
  if(r.nature==='depense'||(r.nature==='dette'&&!r.recu))r.categorie=guessCat(lib);
  // véhicule : dépense du poste du véhicule, ou investissement dans un bien véhicule.
  // Quelques mots désignent sans ambiguïté la voiture et passent avant l'ordre des postes (« vidange huile » ≠ huile du Foyer)
  let v=enginDe(lib,r.nature==='depense'?r.categorie:'',r.nature==='investissement'?r.bien:'');
  // mot fort (carburant, vidange, pièce…) ou engin cité par son nom : le poste de l'engin passe avant l'ordre des postes
  const fort=motVehFort(L);
  // mot fort sans engin cité : l'engin d'un poste dédié (l'engin affiché d'abord), pas celui qui partage par hasard le poste
  // trouvé (« vidange huile » rangé au Foyer par « huile » n'est pas une vidange du groupe électrogène)
  if(r.nature==='depense'&&fort&&!enginCite(lib)){const d=[VEH(),...VEHS()].find(x=>x&&posteDedie(x.poste));if(d)v=d}
  const nom=!!v&&enginCiteNom(lib)===v;
  if(v&&v.poste&&r.nature==='depense'&&(fort||nom))r.categorie=v.poste;
  // poste partagé (posteDedie) : engin seulement s'il est cité par son nom ou qu'un mot fort est écrit
  if(v&&((r.nature==='depense'&&r.categorie===v.poste&&(posteDedie(v.poste)||fort||nom))||(r.nature==='investissement'&&BIEN[r.bien]&&BIEN[r.bien].vehicule))){
    r.vehicule=r.nature==='investissement'?r.bien:v.id;const c=guessCatV(lib);r.cat_vehicule=r.nature==='investissement'?(c==='achat'||c==='outils'?c:'investissement'):c}
  if(r.nature==='investissement'&&BIEN[r.bien]&&BIEN[r.bien].maison){r.cat_maison=guessCatM(lib);Object.assign(r,guessMat(lib))}
  if(r.nature==='revenu')r.cat_revenu=guessCatR(lib);
  if(r.nature==='depense'||r.nature==='revenu')r.evenement=guessEvt(lib);
  if(r.nature==='depense'){const p=guessPour(lib);if(p.length)r.pour=p}
  return r;
}

/* ================= tableaux en cartes (2026-12-05, demande de l'utilisateur) =================
   Sur téléphone, un tableau large (.tbl.cartes : mois d'un engin, vidanges, travaux, tableau de l'année, prêts et dettes,
   Foyer, aperçu de Coller une liste, données des statistiques) se lit comme un journal : une carte par ligne, la 1re case en
   titre, puis « intitulé : valeur » ; les cases vides (« – ») sont masquées. Les intitulés viennent de l'en-tête : posés
   ici sur chaque case (data-l), à chaque nouveau contenu (observateur), sans toucher aux fonctions de rendu. */
function poserIntitules(t){const ths=[...t.querySelectorAll('thead tr:last-child th')].map(th=>th.textContent.trim());if(!ths.length)return;
  for(const tr of t.querySelectorAll('tbody tr')){let i=0;for(const td of tr.children){const n=+(td.getAttribute('colspan')||1);
    if(n===1&&ths[i]!==undefined)td.dataset.l=ths[i];const v=td.textContent.trim();td.classList.toggle('vide',i>0&&(v===''||v==='–'||v==='-')&&!td.querySelector('input,select,button'));i+=n}}}
function intitulesTableaux(racine=document){racine.querySelectorAll('.tbl.cartes table').forEach(poserIntitules)}
if(typeof MutationObserver!=='undefined'){let prevu=false;
  new MutationObserver(()=>{if(prevu)return;prevu=true;queueMicrotask(()=>{prevu=false;intitulesTableaux()})}).observe(document.documentElement,{childList:true,subtree:true})}
/* textes d'aide repliés (05/12, demande de l'utilisateur) : un paragraphe explicatif (.hint) de plus de 2 lignes est coupé à
   2 lignes, suivi d'un lien « Voir plus » (« Voir moins » une fois ouvert). Mesuré à l'écran (ResizeObserver : à l'affichage
   d'un panneau, au changement de largeur ou de texte) : un texte court n'a pas de lien. Exclus : messages d'état ([role],
   [aria-live]), textes déjà dans un « Comment ça marche ? » (details.aide), textes dans un intitulé, une case de tableau, un bouton, une étiquette. */
const SEL_AIDE='p.hint,div.hint,span.hint';
const HORS_AIDE='label,.label,th,td,summary,button,h1,h2,h3,legend,.kv,.tag,.fres,.voirplus,.plier .hint,details.aide,.foyl,.foycard,.jfoy,.foyhors';
function estAide(el){if(el.closest('[role=status],[role=alert],[aria-live]')||el.closest(HORS_AIDE)||el.closest('#exportMenu'))return false;
  if(el.tagName!=='SPAN')return true;const pd=getComputedStyle(el.parentElement).display;
  return getComputedStyle(el).display!=='inline'||/flex|grid/.test(pd)}
function majAide(el){if(!el.isConnected||el.classList.contains('ouvert'))return;
  let b=el.nextElementSibling;if(b&&!b.classList.contains('voirplus'))b=null;
  if(!el.offsetHeight)return;
  const depasse=el.scrollHeight>el.clientHeight+2;
  if(depasse&&!b){b=document.createElement('button');b.type='button';b.className='linkbtn voirplus';b.setAttribute('aria-expanded','false');b.textContent='Voir plus';el.after(b)}
  else if(!depasse&&b)b.remove()}
// le lien est posé hors du rappel du ResizeObserver (sinon « ResizeObserver loop completed with undelivered notifications »)
const aideAMesurer=new Set();let aideMesure=0;
const roAide=typeof ResizeObserver!=='undefined'?new ResizeObserver(es=>{for(const x of es)aideAMesurer.add(x.target);
  if(!aideMesure)aideMesure=setTimeout(()=>{aideMesure=0;const l=[...aideAMesurer];aideAMesurer.clear();l.forEach(majAide)},0)}):null;
function poserAides(racine=document){if(!roAide)return;
  racine.querySelectorAll(SEL_AIDE).forEach(el=>{if(el.dataset.aide)return;if(el.tagName==='SPAN'&&!el.getClientRects().length)return;   // span caché : sa mise en page n'est pas connue, décidé à son affichage
    el.dataset.aide='1';if(!estAide(el))return;el.classList.add('plier');roAide.observe(el)})}
document.addEventListener('click',ev=>{const b=ev.target.closest('.voirplus');if(!b)return;const el=b.previousElementSibling;if(!el)return;
  const o=!el.classList.contains('ouvert');el.classList.toggle('ouvert',o);b.setAttribute('aria-expanded',o);b.textContent=o?'Voir moins':'Voir plus'});
if(typeof MutationObserver!=='undefined'&&roAide){let prevu=false;const touches=new Set();
  new MutationObserver(ms=>{for(const m of ms){const t=m.target.nodeType===1?m.target:m.target.parentElement;const a=t&&t.closest('.plier');if(a)touches.add(a)}
    if(prevu)return;prevu=true;setTimeout(()=>{prevu=false;poserAides();touches.forEach(majAide);touches.clear()},30)})
    .observe(document.documentElement,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['hidden','open']})}
/* ================= bouton retour ================= */
/* Chaque changement de rubrique, de vue ou d'onglet de Données et réglages est une étape de l'historique du navigateur :
   le bouton retour (téléphone, navigateur, APK via @capacitor/app) ramène à l'étape précédente au lieu de fermer Daftar.
   Une fenêtre ouverte (confirmation, engin…) se ferme d'abord. Seul le premier écran laisse sortir de l'application. */
function ongletActif(){const t=tabs.find(([tt])=>$(tt).getAttribute('aria-selected')==='true');return t?t[0]:'tOne'}
function etatNav(){return {v:view,t:view==='donnees'?ongletActif():'',s:view==='donnees'&&saisieSeule?1:0,m:view==='donnees'&&!saisieSeule&&menuReglages?1:0,c:view==='patrimoine'&&carteCredit?carteCredit.k+'|'+carteCredit.key:'',h:view==='patrimoine'&&carteCompte?carteCompte:'',j:view==='biens'&&carteProjet?carteProjet:''}}
/* plusieurs changements (vue + onglet) = une seule étape de l'historique */
function navEtape(fn){const r=navRetour;navRetour=true;try{fn()}finally{navRetour=r;navNoter()}}
/* appelée par render() et showTab() ; ignore les affichages faits pendant le chargement du script (navPret) */
function navNoter(){if(!navPret||navRetour||!history.pushState)return;const st=etatNav(),k=JSON.stringify(st);if(k===navCle)return;
  try{if(!navCle)history.replaceState(st,'');else history.pushState(st,'')}catch(e){note('historique (bouton retour)',e)}navCle=k}
/* ce qui est ouvert DANS la page (formulaire « Noter le solde », valeur d'un bien, correction d'un solde dans l'historique,
   clavier Daftar, menus) se ferme au retour, avant de quitter l'écran (2026-12-04, demande de l'utilisateur) */
function fermerOuvertDansPage(){let f=false;
  if(typeof clavCible!=='undefined'&&!$('clavier').hidden){clavFermer();f=true}
  if(typeof releveOuvert!=='undefined'&&releveOuvert){releveOuvert=null;releveModif=null;f=true}
  if(typeof estimOuvert!=='undefined'&&estimOuvert){estimOuvert=null;f=true}
  if(typeof histModif!=='undefined'&&histModif){histModif=null;f=true}
  if(!$('exportMenu').hidden){$('exportMenu').hidden=true;f=true}
  if(typeof pourOuvert!=='undefined'&&pourOuvert){pourOuvert=false;f=true}
  return f}
let retourPop=null;   // retour d'une modification : la position à retrouver une fois l'étape précédente rétablie
addEventListener('popstate',ev=>{
  const ouv=[...document.querySelectorAll('dialog[open]')];
  if(ouv.length){ouv.forEach(d=>{if(!d.dataset.oblig)d.close()});try{history.pushState(etatNav(),'')}catch(e){note('historique (bouton retour)',e)}return}   // retour = fermer la fenêtre
  if(!retourPop&&fermerOuvertDansPage()){render();if(typeof renderPour==='function')renderPour();try{history.pushState(etatNav(),'')}catch(e){note('historique (bouton retour)',e)}return}
  const st=ev.state;if(!st||!st.v)return;
  navRetour=true;try{if(st.v!=='donnees'&&editId)resetForm();view=st.v;saisieSeule=!!st.s;menuReglages=!!st.m;carteCredit=st.c?{k:st.c.slice(0,st.c.indexOf('|')),key:st.c.slice(st.c.indexOf('|')+1)}:null;carteCompte=st.h||null;carteProjet=st.j||null;if(st.t)showTab(st.t,false,true);render();
    if(retourPop){const y=retourPop.y;retourPop=null;let n=0;const caler=()=>{window.scrollTo({top:y,behavior:'instant'});if(++n<5&&Math.abs(window.scrollY-y)>4)requestAnimationFrame(caler)};requestAnimationFrame(caler)}
    else window.scrollTo(0,0)}finally{navRetour=false}
  navCle=JSON.stringify(etatNav())});
