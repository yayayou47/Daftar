/* Daftar — sauvegardes : tout ce qui protège les données, en un seul endroit (11/12, revue d'architecture, point 2 ; avant,
   réparti entre noyau.js et reglages.js). Chargé après reglages.js et avant demarrage.js : ses fonctions ne sont appelées
   qu'à l'exécution (charger(), locSauver(), écran Sauvegarde), jamais pendant le chargement des scripts précédents.
   Politique, de la plus proche à la plus sûre :
   1. sauvegardes automatiques DANS l'appareil (jour à l'heure choisie, fin de mois ; IndexedDB sauv:*, ou fichiers de
      l'ordinateur) : contre une erreur de saisie, pas contre un effacement des données ;
   2. APK : copie hors de l'application (Documents/Daftar : à chaque saisie, une par jour (7), une par mois (12)) ;
   3. fichier exporté (avec ou sans mot de passe) : seul moyen de sortir les données du téléphone ; rappel, puis fenêtre
      obligatoire au bout de SAUV_OBLIG jours (lien web, ou APK dont la copie échoue) ;
   4. reprise : base vide → copie de Documents (APK) ou « Reprendre une sauvegarde » (fichier), écran Sauvegarde. */
/* ================= APK Android : copie hors de l'application (2026-12-01, demande de l'utilisateur) =================
   Dans l'application Android, les données vivent dans la WebView (IndexedDB), effacées avec les données de l'application
   ou sa désinstallation. Après chaque écriture (3 s plus tard, une fois pour une rafale), une copie complète va dans le
   stockage partagé du téléphone : Documents/Daftar/daftar-donnees.json (même format que l'export, réimportable). Android
   ne laisse pas une nouvelle installation réécrire le fichier d'une ancienne : on en prend alors un autre, daté. À la
   première ouverture (base vide), si la copie se lit, Daftar propose de la reprendre. Un navigateur (lien web), lui,
   ne peut rien écrire hors de son propre stockage. */
const COPIE_DOSSIER='Daftar';
const copieHors=()=>{const C=window.Capacitor;return MODE_AUTONOME&&!MODE_DEMO&&C&&C.isNativePlatform&&C.isNativePlatform()&&C.Plugins&&C.Plugins.Filesystem?C.Plugins.Filesystem:null};
let copieT=0;
function copieHorsBientot(){if(!copieHors())return;clearTimeout(copieT);copieT=setTimeout(()=>{ecrireCopieHors().catch(e=>note('copie dans Documents',e))},3000)}
const COPIE_SAUV=COPIE_DOSSIER+'/sauvegardes',GARDER_COPIES_JOUR=7,RE_COPIE_JOUR=/^daftar-\d{4}-\d{2}-\d{2}\.json$/;
/* copie du mois (11/12, demande de l'utilisateur : sauvegarde mensuelle automatique et obligatoire) : la 1re écriture du mois,
   gardée 12 mois ; les copies du jour ne remontent qu'à 7 jours */
const GARDER_COPIES_MOIS=12,RE_COPIE_MOIS=/^daftar-mois-\d{4}-\d{2}\.json$/;
const nomFichier=f=>typeof f==='string'?f:f&&f.name||'';
async function ecrireCopieHors(){
  const F=copieHors();if(!F||!LOC.donnees)return;
  // jamais une base vide (10/12) : après un effacement des données de l'application, la base recréée vide écrasait 3 s plus
  // tard la seule copie qui restait
  if(!(LOC.donnees.operations||[]).length)return;
  const data=JSON.stringify(LOC.donnees),ecrire=n=>F.writeFile({path:COPIE_DOSSIER+'/'+n,data,directory:'DOCUMENTS',encoding:'utf8',recursive:true});
  let nom=lsGet('daftar-copie-nom')||'daftar-donnees.json';
  try{await ecrire(nom)}
  catch(e){const n2='daftar-donnees-'+new Date().toISOString().slice(0,19).replace(/[T:]/g,'-')+'.json';
    try{await ecrire(n2);nom=n2;lsSet('daftar-copie-nom',n2)}
    catch(e2){lsSet('daftar-copie-erreur',String(e2&&e2.message||e2));throw e2}}
  lsSet('daftar-copie-faite',new Date().toISOString());lsSet('daftar-copie-erreur','');
  // une copie par jour (10/12) : Documents/Daftar/sauvegardes/daftar-AAAA-MM-JJ.json, les 7 derniers jours ; hors de
  // l'application, elles survivent à l'effacement de ses données (les sauvegardes automatiques, elles, sont dans IndexedDB)
  try{await F.writeFile({path:COPIE_SAUV+'/daftar-'+iso(new Date())+'.json',data,directory:'DOCUMENTS',encoding:'utf8',recursive:true});
    const l=((await F.readdir({path:COPIE_SAUV,directory:'DOCUMENTS'})).files||[]).map(nomFichier).filter(n=>RE_COPIE_JOUR.test(n)).sort();
    for(const n of l.slice(0,Math.max(0,l.length-GARDER_COPIES_JOUR)))await F.deleteFile({path:COPIE_SAUV+'/'+n,directory:'DOCUMENTS'}).catch(e=>note('ancienne copie du jour',e))}
  catch(e){note('copie du jour dans Documents',e)}
  try{const l=((await F.readdir({path:COPIE_SAUV,directory:'DOCUMENTS'})).files||[]).map(nomFichier).filter(n=>RE_COPIE_MOIS.test(n)).sort(),m='daftar-mois-'+iso(new Date()).slice(0,7)+'.json';
    if(!l.includes(m)){await F.writeFile({path:COPIE_SAUV+'/'+m,data,directory:'DOCUMENTS',encoding:'utf8',recursive:true});l.push(m)}
    lsSet('daftar-copie-mois',new Date().toISOString());
    for(const n of l.slice(0,Math.max(0,l.length-GARDER_COPIES_MOIS)))await F.deleteFile({path:COPIE_SAUV+'/'+n,directory:'DOCUMENTS'}).catch(e=>note('ancienne copie du mois',e))}
  catch(e){note('copie du mois dans Documents',e)}
}
/* base vide dans l'APK : reprendre une copie de Documents/Daftar (10/12 : toutes, pas seulement le nom retenu dans le
   localStorage, effacé avec la base). La plus complète (le plus d'opérations), à égalité la plus récente, est proposée.
   Une copie qui ne se lit pas (Android 11 et plus : écrite par une installation précédente) : on dit d'utiliser « Importer »,
   dont le sélecteur de fichiers, lui, peut l'ouvrir. */
async function listerCopiesHors(F){const noms=[];
  for(const dos of [COPIE_DOSSIER,COPIE_SAUV]){let l=[];try{l=(await F.readdir({path:dos,directory:'DOCUMENTS'})).files||[]}catch(e){note('dossier '+dos,e)}
    for(const f of l){const n=nomFichier(f);if(/^daftar-.*\.json$/.test(n))noms.push({chemin:dos+'/'+n,mtime:+(f&&f.mtime)||0})}}
  const retenu=lsGet('daftar-copie-nom')||'daftar-donnees.json';
  if(!noms.some(x=>x.chemin===COPIE_DOSSIER+'/'+retenu))noms.push({chemin:COPIE_DOSSIER+'/'+retenu,mtime:0});   // dossier illisible : le nom connu
  return noms}
async function reprendreCopieHors(){
  const F=copieHors();if(!F)return null;
  let best=null,illisibles=0;
  for(const c of await listerCopiesHors(F)){
    try{const r=await F.readFile({path:c.chemin,directory:'DOCUMENTS',encoding:'utf8'}),d=window.AppYaMoteur.verifierImport(JSON.parse(r.data));
      const n=d.operations.length;if(n&&(!best||n>best.n||(n===best.n&&c.mtime>best.mtime)))best={d,n,mtime:c.mtime,chemin:c.chemin}}
    catch(e){if(c.mtime)illisibles++;note('copie de Documents illisible ou absente : '+c.chemin,e)}}
  if(best){const q=best.mtime?` du ${new Date(best.mtime).toLocaleString('fr-FR')}`:'';
    if(confirm(`Une copie de vos données Daftar a été trouvée${q} dans Documents (${best.chemin}, ${best.n} opérations). La reprendre ?`))return best.d;return null}
  if(illisibles)alert(`Des copies de Daftar sont dans Documents/Daftar, mais cette installation ne peut pas les ouvrir seule. Menu ≡ › Sauvegarde › « Importer », puis choisissez le fichier le plus récent dans Documents/Daftar.`);
  return null}

/* ================= sauvegardes automatiques (2026-11-30, demande de l'utilisateur : traçabilité) =================
   Chaque jour à l'heure choisie (20:00 par défaut), une copie complète des données ; le 1er du mois à minuit, la
   situation à la fin du mois écoulé ; 3 de chaque sorte. Sur l'ordinateur, c'est serveur.py qui les prend (sauv_auto_si_dues,
   même règle). Ici (téléphone, version autonome), dans IndexedDB : « sauvegarde:jour-AAAA-MM-JJ », « sauvegarde:mois-AAAA-MM »,
   liste dans « sauvegardes ». Le téléphone ne travaille que Daftar ouvert : la sauvegarde est prise à l'heure si Daftar est ouvert,
   sinon à la prochaine ouverture ou avant la prochaine écriture, à partir de l'état ENREGISTRÉ, qui est exactement celui
   de l'instant voulu tant qu'il n'a pas été modifié depuis (LOC.modifie). Modifié depuis (ou date inconnue) : sauvegarde sautée. */
const HEURE_SAUV_DEFAUT='20:00',GARDER_SAUV_AUTO={jour:3,mois:3},RE_HEURE=/^([01]\d|2[0-3]):[0-5]\d$/;
const heureSauvAuto=()=>{const h=lsGet('daftar-sauvegarde-heure');return h&&RE_HEURE.test(h)?h:HEURE_SAUV_DEFAUT};
function echeancesSauvAuto(m,heure){
  const [hh,mm]=heure.split(':').map(Number),t=new Date(m.getFullYear(),m.getMonth(),m.getDate(),hh,mm);
  if(t>m)t.setDate(t.getDate()-1);
  const debut=new Date(m.getFullYear(),m.getMonth(),1),fin=new Date(m.getFullYear(),m.getMonth(),0);
  return [['jour-'+iso(t),t],['mois-'+iso(fin).slice(0,7),debut]];
}
/* sauvegardes à retirer d'une sorte (L triée de la plus ancienne à la plus récente) : les plus anciennes au-delà de « garder »,
   SAUF la plus récente qui a des opérations quand toutes les gardées sont vides (12/12, demande de l'utilisateur, après le
   téléphone d'un tiers vidé : une base vide ne doit pas chasser en quelques jours la dernière sauvegarde qui contient ses données) */
function aRetirerSauvAuto(L,garder){
  const trop=L.slice(0,Math.max(0,L.length-garder));if(!trop.length)return trop;
  if(L.slice(trop.length).some(p=>p.operations>0))return trop;
  const pleine=trop.filter(p=>p.operations>0).pop();return pleine?trop.filter(p=>p!==pleine):trop}
const sauvAutoLocales=()=>(MODE_SYNC||MODE_AUTONOME)&&!MODE_DEMO&&!!window.indexedDB;
let sauvAutoEnCours=null;
function sauvAutoDues(m){
  if(!sauvAutoLocales()||!LOC.lu)return Promise.resolve([]);
  return sauvAutoEnCours=(sauvAutoEnCours||Promise.resolve()).catch(()=>{}).then(async()=>{   // une à la fois (minuterie et écriture)
    const liste=(await kvGet('sauvegardes-auto'))||[],prises=[];
    for(const [cle,instant] of echeancesSauvAuto(m||new Date(),heureSauvAuto())){
      if(liste.some(p=>p.cle===cle)||!LOC.modifie||LOC.modifie>instant.toISOString())continue;
      const e=await kvGet('etat');if(!e||!e.donnees)continue;
      await kvSet('sauv:'+cle,{quand:instant.toISOString(),donnees:e.donnees});
      liste.push({cle,quand:instant.toISOString(),operations:(e.donnees.operations||[]).length});prises.push(cle)}
    if(!prises.length)return prises;
    for(const [sorte,garder] of Object.entries(GARDER_SAUV_AUTO)){
      const L=liste.filter(p=>p.cle.startsWith(sorte+'-')).sort((a,b)=>a.cle<b.cle?-1:1);
      for(const p of aRetirerSauvAuto(L,garder)){await kvDel('sauv:'+p.cle);liste.splice(liste.indexOf(p),1)}}
    await kvSet('sauvegardes-auto',liste);return prises});
}

/* ================= sauvegarde : exporter / importer (fichier JSON au format de donnees/carnet.json) ================= */
$('savTexte').innerHTML=MODE_AUTONOME
  ?"Vos données n'existent <b>que dans cet appareil</b>. Exportez-les régulièrement (fichier <code>appya-AAAA-MM-JJ.json</code>, à garder dans un endroit sûr : Drive, ordinateur, envoi à vous-même) : sans ce fichier, désinstaller l'application ou changer de téléphone efface tout. Pour les retrouver sur un autre appareil, importez ce fichier."
  :MODE_SYNC?"Les données du téléphone sont une copie de celles de l'ordinateur. Exporter en garde une copie dans ce téléphone (Téléchargements)."
  :"L'ordinateur garde déjà une copie chaque jour (donnees/sauvegardes). Exporter en fait une copie à déplacer où vous voulez, qui s'importe aussi dans la version autonome (téléphone). « Importer des données » remplace les données de cet ordinateur par un tel fichier ; l'état actuel est d'abord gardé dans le dossier des sauvegardes.";
/* Importer (2026-12-01, à côté d'Exporter) : version autonome = base de l'appareil ; ordinateur = POST /api/importer (copie
   avant-import dans sauvegardes/). Téléphone relié : l'import se fait sur l'ordinateur, que le téléphone recopie. */
$('savImporter').onclick=()=>$('savFichier').click();
const icone=n=>`<svg class="ic" aria-hidden="true" focusable="false"><use href="#${n}"/></svg>`;
/* lien web : le navigateur peut effacer les données d'un site (manque de place, « effacer les données de navigation ») ;
   le stockage « persistant » l'en empêche, Chrome l'accorde surtout à un site installé. On dit où on en est. */
function majStockage(){const b=$('savStock');
  if(typeof copieHors==='function'&&copieHors()){   // APK : copie hors de l'application (noyau.js, ecrireCopieHors)
    const f=lsGet('daftar-copie-faite'),err=lsGet('daftar-copie-erreur');b.hidden=false;
    b.innerHTML=err?`<b>Copie hors de l'application impossible</b> : ${esc(err)}. Exportez vos données régulièrement.`
      :`Copie hors de l'application : <code>Documents/Daftar/${esc(lsGet('daftar-copie-nom')||'daftar-donnees.json')}</code>, ${f?`mise à jour le ${esc(quand(f))}`:'faite à la prochaine saisie'}. Elle reste dans le téléphone si l'application est effacée ou désinstallée ; « Importer » la reprend.`;
    return}
  if(!MODE_AUTONOME||MODE_DEMO||window.Capacitor||!navigator.storage||!navigator.storage.persisted){b.hidden=true;return}
  navigator.storage.persisted().then(p=>p||!navigator.storage.persist?p:navigator.storage.persist()).then(p=>{b.hidden=false;
    b.innerHTML=p?"Stockage protégé : le navigateur ne videra pas ces données de lui-même. Elles disparaissent quand même si les « données des sites » sont effacées dans les réglages du navigateur : gardez un export."
      :"<b>Stockage non protégé</b> : le navigateur peut effacer ces données s'il manque de place, et elles disparaissent si les « données des sites » sont effacées (nettoyage du téléphone, navigation privée, autre navigateur). Un navigateur ne peut pas garder vos données ailleurs que chez lui : pour qu'elles soient aussi copiées hors du navigateur (dossier Documents du téléphone), prenez l'<a href='https://github.com/yayayou47/Daftar/releases/latest' target='_blank' rel='noopener'>application Android</a>. Sinon, installez Daftar (menu ⋮ › « Installer l'application ») et exportez régulièrement."})
  .catch(e=>{b.hidden=true;note('stockage persistant',e)})}
/* fichier d'export (toutes les données) ; envoyer = partage du téléphone (WhatsApp, Drive…) au lieu de Téléchargements.
   Rend le message, ou null si l'export n'a pas eu lieu (partage annulé) : rien n'est alors compté comme sauvegardé */
/* export protégé par mot de passe (11/12, demande de l'utilisateur : proposer à chaque export, avec ou sans) : AES-GCM 256,
   clé tirée du mot de passe par PBKDF2-SHA256 (CHIFFRE_ITER tours, sel de 16 octets), API Web Crypto du navigateur. Le fichier
   reste un JSON ({daftar_chiffre: 1, …, donnees: base64}) ; l'import le reconnaît et demande le mot de passe. Aucun moyen de
   l'ouvrir sans lui (rien n'est gardé ailleurs) : c'est dit à la personne. */
const CHIFFRE_ITER=310000;
const versB64=u=>{let s='';for(let i=0;i<u.length;i+=0x8000)s+=String.fromCharCode.apply(null,u.subarray(i,i+0x8000));return btoa(s)};
const deB64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
async function cleMdp(mdp,sel,iter){const k=await crypto.subtle.importKey('raw',new TextEncoder().encode(mdp),'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2',salt:sel,iterations:iter,hash:'SHA-256'},k,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])}
async function chiffrerDonnees(d,mdp){const sel=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
  const ct=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},await cleMdp(mdp,sel,CHIFFRE_ITER),new TextEncoder().encode(JSON.stringify(d))));
  return {daftar_chiffre:1,application:'Daftar',algo:'AES-GCM-256',kdf:'PBKDF2-SHA256',iterations:CHIFFRE_ITER,sel:versB64(sel),iv:versB64(iv),donnees:versB64(ct)}}
const estChiffre=d=>!!d&&d.daftar_chiffre===1;
async function dechiffrerDonnees(f,mdp){let t;
  try{t=await crypto.subtle.decrypt({name:'AES-GCM',iv:deB64(f.iv)},await cleMdp(mdp,deB64(f.sel),+f.iterations||CHIFFRE_ITER),deB64(f.donnees))}
  catch(e){throw new Error('mot de passe incorrect (ou fichier abîmé).')}
  return JSON.parse(new TextDecoder().decode(t))}
/* choix à chaque export : sans ou avec mot de passe (dernier choix proposé d'abord). Rend {mdp} ('' = sans) ou null (annulé) */
function choisirExport(envoi){const d=$('dlgExport');
  if(!d||typeof d.showModal!=='function'||!(window.crypto&&crypto.subtle))return Promise.resolve({mdp:''});   // pas de Web Crypto : export simple
  const avec=lsGet('daftar-export-protege')==='1';$('exSans').checked=!avec;$('exAvec').checked=avec;$('exMdp1').value=$('exMdp2').value='';$('exErr').textContent='';
  $('exOk').textContent=envoi?'Envoyer':'Exporter';
  const maj=()=>{$('exMdpW').hidden=!$('exAvec').checked};maj();$('exSans').onchange=$('exAvec').onchange=maj;
  return new Promise(res=>{let r=null;
    const fini=()=>{d.removeEventListener('close',fini);$('exOk').onclick=$('exNon').onclick=null;res(r)};
    d.addEventListener('close',fini);
    $('exNon').onclick=()=>d.close();
    $('exOk').onclick=()=>{const p=$('exAvec').checked;
      if(p){const a=$('exMdp1').value,b=$('exMdp2').value;
        if(a.length<6){$('exErr').textContent='Mot de passe trop court : 6 caractères au moins.';$('exMdp1').focus();return}
        if(a!==b){$('exErr').textContent='Les deux mots de passe ne sont pas identiques.';$('exMdp2').focus();return}
        r={mdp:a}}else r={mdp:''};
      lsSet('daftar-export-protege',p?'1':'0');d.close()};
    d.showModal();(avec?$('exMdp1'):$('exOk')).focus()})}
/* mot de passe d'un fichier protégé, à l'import : la fenêtre reste ouverte tant qu'il est faux ; null si annulé */
function demanderMdp(nom,ouvrir){const d=$('dlgMdp');
  if(!d||typeof d.showModal!=='function'){const m=prompt(`Mot de passe du fichier ${nom} :`);return m===null?Promise.resolve(null):ouvrir(m)}
  $('mdpTxt').textContent=`Le fichier ${nom} est protégé par un mot de passe.`;$('mdpVal').value='';$('mdpErr').textContent='';
  return new Promise(res=>{let r=null;
    const fini=()=>{d.removeEventListener('close',fini);$('mdpOk').onclick=$('mdpNon').onclick=$('mdpVal').onkeydown=null;res(r)};
    d.addEventListener('close',fini);$('mdpNon').onclick=()=>d.close();
    const ok=async()=>{$('mdpOk').disabled=true;$('mdpErr').textContent='';
      try{r=await ouvrir($('mdpVal').value);d.close()}catch(e){$('mdpErr').textContent=e.message[0].toUpperCase()+e.message.slice(1);$('mdpVal').select()}
      $('mdpOk').disabled=false};
    $('mdpOk').onclick=ok;$('mdpVal').onkeydown=ev=>{if(ev.key==='Enter'){ev.preventDefault();ok()}};
    d.showModal();$('mdpVal').focus()})}
async function fichierExport(mdp){const d=await req('GET','/api/donnees'),jour=new Date().toISOString().slice(0,10);
  const contenu=mdp?await chiffrerDonnees(d,mdp):d,nom=mdp?`appya-${jour}-protege.json`:`appya-${jour}.json`;
  return {d,nom,mdp:!!mdp,blob:new Blob([JSON.stringify(contenu,null,mdp?0:1)],{type:'application/json'})}}
function sauvegardeFaite(x){lsSet('daftar-sauvegarde-faite',new Date().toISOString());majRappelSauvegarde();majSante();
  return `Fichier ${x.nom} : ${x.d.operations.length} ligne${x.d.operations.length>1?'s':''}${x.mdp?', protégé par votre mot de passe':''}.`}
async function exporterSauvegarde(){const ch=await choisirExport(false);if(!ch)return null;
  const x=await fichierExport(ch.mdp);if(await enregistrerFichier(x.nom,x.blob)===false)return null;return sauvegardeFaite(x)}
async function envoyerSauvegarde(){const ch=await choisirExport(true);if(!ch)return null;
  const x=await fichierExport(ch.mdp),f=new File([x.blob],x.nom,{type:'application/json'});
  try{await navigator.share({files:[f],title:x.nom})}catch(e){if(e&&e.name==='AbortError')return null;throw e}
  return sauvegardeFaite(x)}
const peutEnvoyer=()=>{try{return !!(navigator.share&&navigator.canShare&&navigator.canShare({files:[new File(['{}'],'a.json',{type:'application/json'})]}))}catch(e){return false}};
/* état des sauvegardes (11/12, revue : la taille des « données stockées » d'un tiers ne disait rien à elle seule) : ce que
   l'appareil occupe (application + données, navigator.storage.estimate), taille des données, dernier fichier exporté,
   sauvegardes automatiques, copie hors de l'application (APK). Version autonome seulement (l'ordinateur a ses fichiers). */
const moTxt=o=>o>=1048576?(o/1048576).toLocaleString('fr-FR',{maximumFractionDigits:1})+' Mo':Math.max(1,Math.round(o/1024))+' Ko';
async function majSante(){const u=$('savSante');if(!u)return;if(!MODE_AUTONOME||MODE_DEMO){u.hidden=true;return}
  const L=[],li=(ok,t)=>L.push(html`<li class="${ok?'ok':'warn'}"><span aria-hidden="true">${ok?'✓':'!'}</span><span>${t}</span></li>`);
  let taille=0;try{taille=new Blob([JSON.stringify(LOC.donnees||{})]).size}catch(e){note('taille des données',e)}
  let occ='';try{if(navigator.storage&&navigator.storage.estimate){const e=await navigator.storage.estimate();if(e&&e.usage)occ=` ; l'appareil occupe ${moTxt(e.usage)} pour Daftar (application, données et sauvegardes automatiques)`}}catch(e){note('espace occupé',e)}
  li(true,`Données : ${all.length} opération${all.length>1?'s':''}, ${moTxt(taille)}${occ}.`);
  const fait=lsGet('daftar-sauvegarde-faite'),j=fait?Math.floor((Date.now()-Date.parse(fait))/864e5):null;
  li(fait&&j<SAUV_OBLIG,fait?`Dernier fichier exporté : ${quand(fait)}${j?` (il y a ${j} jour${j>1?'s':''})`:''}.`:'Aucun fichier exporté : vos données n\'existent que sur cet appareil.');
  let n=0;try{n=((await kvGet('sauvegardes-auto'))||[]).length}catch(e){note('liste des sauvegardes automatiques',e)}
  li(n>0,`${n} sauvegarde${n>1?'s':''} automatique${n>1?'s':''} dans l'appareil${lienWeb()?' (effacées avec les données du navigateur)':''}.`);
  if(typeof copieHors==='function'&&copieHors()){const c=lsGet('daftar-copie-faite'),e=lsGet('daftar-copie-erreur');
    li(!!c&&!e,e?`Copie dans Documents impossible : ${e}`:c?`Copie dans Documents/Daftar : ${quand(c)} ; copie du mois : ${quand(lsGet('daftar-copie-mois')||c)}.`:'Copie dans Documents/Daftar : à la prochaine saisie.')}
  u.innerHTML=html`${L}`;u.hidden=false}
$('savExport').onclick=async()=>{
  try{const m=await exporterSauvegarde();$('savMsg').textContent=m||'Export annulé : rien n\'a été enregistré.'}
  catch(e){$('savMsg').textContent="L'export a échoué : "+(e.message||'erreur')}
};
/* Importer / restaurer (2026-12-01, demande de l'utilisateur : « à quoi servent les sauvegardes si on ne peut pas les
   importer ») : un fichier choisi, ou une sauvegarde automatique (« Restaurer »), remplace toutes les données.
   Version autonome : base de l'appareil (copie « avant-import » gardée). Ordinateur ET téléphone relié : l'ordinateur
   remplace carnet.json (POST /api/importer, copie avant-import-….json) ; le téléphone envoie d'abord ses saisies en
   attente, puis recopie les données importées. */
async function importerDonnees(d,origine){
  d=window.AppYaMoteur.verifierImport(JSON.parse(JSON.stringify(d)));
  const ou=MODE_AUTONOME?'cet appareil':MODE_SYNC?"l'ordinateur (et ce téléphone)":'cet ordinateur';
  if(!await dialogue('Remplacer toutes les données ?',[['Depuis',origine],['Opérations',String(d.operations.length)],['Remplace','toutes les données de '+ou]],
    MODE_AUTONOME?"L'état actuel est d'abord gardé : Sauvegardes automatiques › « Avant le dernier import ».":"L'état actuel est d'abord copié dans le dossier des sauvegardes de l'ordinateur (avant-import-….json)."))return null;
  if(!MODE_AUTONOME){
    if(MODE_SYNC){await synchroniser();if(LOC.file.length)throw new Error(`${LOC.file.length} saisie(s) du téléphone pas encore envoyée(s) à l'ordinateur : synchronisez d'abord (Tailscale actif, ordinateur allumé).`)}
    let r;try{r=await reqServeur('POST','/api/importer',d)}catch(e){throw new Error(e.horsLigne?"L'ordinateur n'est pas joignable : l'import se fait sur l'ordinateur (Tailscale actif, ordinateur allumé).":e.message)}
    if(MODE_SYNC)await synchroniser();await charger();
    return `${r.operations} lignes. Ancien état gardé sur l'ordinateur : ${r.copie}.`}
  await locCharger();
  // les données remplacées ne sont pas perdues : une copie « avant-import » (la dernière seulement) reste téléchargeable
  if(sauvAutoLocales()&&LOC.donnees&&(LOC.donnees.operations||[]).length){const q=new Date().toISOString();
    await kvSet('sauv:avant-import',{quand:q,donnees:LOC.donnees});
    await kvSet('sauvegardes-auto',((await kvGet('sauvegardes-auto'))||[]).filter(p=>p.cle!=='avant-import').concat([{cle:'avant-import',quand:q,operations:LOC.donnees.operations.length}]))}
  LOC.donnees=d;await locSauver();await charger();
  lsSet('daftar-sauvegarde-faite',new Date().toISOString());majRappelSauvegarde();
  return `${d.operations.length} lignes. L'état d'avant reste dans « Avant le dernier import ».`}
$('savFichier').onchange=async ev=>{
  const f=ev.target.files[0];ev.target.value='';if(!f)return;
  try{let d;try{d=JSON.parse(await f.text())}catch(e){throw new Error("ce fichier n'est pas un JSON valide.")}
    if(estChiffre(d)){d=await demanderMdp(f.name,m=>dechiffrerDonnees(d,m));if(!d)return}   // fichier protégé (11/12)
    const m=await importerDonnees(d,'fichier '+f.name);if(m){$('savMsg').textContent='Données importées : '+m;status('Données importées : '+m);renderSauvAuto();renderCorbeille()}}
  catch(e){$('savMsg').textContent='Import impossible : '+e.message;status('Import impossible : '+e.message,true)}
};

/* ================= sauvegardes automatiques : liste et heure (prises par serveur.py sauv_auto_si_dues, ou noyau.js sauvAutoDues) ======= */
let SAUV_AUTO=[];
const MOIS_LONGS=['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre'];
const heureDe=q=>{const x=new Date(q);return isNaN(x)?'':x.toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'})};
function libSauvAuto(p){
  if(p.sorte==='avant-import')return {titre:'Avant le dernier import',detail:`données remplacées le ${quand(p.quand)}`};
  if(p.sorte==='mois'){const [y,m]=p.cle.split('-').map(Number);return {titre:`Fin ${MOIS_LONGS[m-1]} ${y}`,detail:`situation au 1er ${MOIS_LONGS[m%12]} à minuit`}}
  const d=new Date(p.cle+'T12:00');return {titre:`Jour du ${d.toLocaleDateString('fr-FR',{weekday:'short',day:'2-digit',month:'2-digit'})}`,detail:`état à ${heureDe(p.quand)}`};
}
async function lireSauvAuto(){
  if(!sauvAutoLocales())return reqServeur('GET','/api/sauvegardes-auto');   // ordinateur : sauvegardes du serveur
  await locCharger();await sauvAutoDues();
  if(MODE_SYNC&&!lsGet('daftar-sauvegarde-heure')){try{const r=await reqServeur('GET','/api/sauvegardes-auto');if(r&&RE_HEURE.test(r.heure||''))lsSet('daftar-sauvegarde-heure',r.heure)}   // même heure que l'ordinateur
    catch(e){note("heure des sauvegardes de l'ordinateur",e)}}
  const L=((await kvGet('sauvegardes-auto'))||[]).map(p=>p.cle==='avant-import'?{...p,local:p.cle,sorte:p.cle,cle:p.quand.slice(0,10)}:({...p,local:p.cle,sorte:p.cle.slice(0,4),cle:p.cle.slice(5)}));
  const rang={jour:0,mois:1,'avant-import':2};
  L.sort((a,b)=>(a.sorte!==b.sorte)?rang[a.sorte]-rang[b.sorte]:(a.cle<b.cle?1:-1));
  return {heure:heureSauvAuto(),sauvegardes:L};
}
async function renderSauvAuto(){
  const box=$('sauvList');
  if(MODE_DEMO){box.innerHTML='<p class="hint">Pas de sauvegardes automatiques dans la démonstration.</p>';$('sauvHeure').disabled=true;return}
  try{const r=await lireSauvAuto();SAUV_AUTO=r.sauvegardes||[];$('sauvHeure').value=r.heure;
    box.innerHTML=SAUV_AUTO.length?SAUV_AUTO.map((p,i)=>{const l=libSauvAuto(p);return `<div class="histrow ligne"><span><b>${esc(l.titre)}</b> <span class="hint">${esc(l.detail)}${p.operations!=null?` · ${p.operations} opérations`:''}</span></span><span class="savbtns"><button type="button" class="btn ghost small" data-sauv="${i}">${icone('i-sauve')}<span>Télécharger</span></button><button type="button" class="btn ghost small" data-restaurer="${i}">${icone('i-annuler')}<span>Restaurer</span></button></span></div>`}).join('')
      :`<p class="hint">Aucune sauvegarde automatique pour l'instant : la première sera faite à ${esc(r.heure)}${sauvAutoLocales()?', Daftar ouvert (sinon à sa prochaine ouverture)':''}.</p>`}
  catch(e){box.innerHTML=`<p class="hint">Sauvegardes automatiques indisponibles : ${esc(e.message)}</p>`}
}
async function lireSauvegarde(p){
  if(p.local){const x=await kvGet('sauv:'+p.local);if(!x)throw new Error('sauvegarde introuvable (déjà remplacée ?).');return x.donnees}
  return reqServeur('GET','/api/sauvegardes-auto/'+encodeURIComponent(p.nom))}
$('sauvList').addEventListener('click',async ev=>{const r=ev.target.closest('[data-restaurer]');if(!r)return;const p=SAUV_AUTO[+r.dataset.restaurer];if(!p)return;
  r.disabled=true;
  try{const m=await importerDonnees(await lireSauvegarde(p),libSauvAuto(p).titre+' ('+libSauvAuto(p).detail+')');if(m)$('sauvAutoMsg').textContent='Sauvegarde restaurée : '+m}
  catch(e){$('sauvAutoMsg').textContent='Restauration impossible : '+e.message}
  r.disabled=false;renderSauvAuto();renderCorbeille()});
$('sauvList').addEventListener('click',async ev=>{const b=ev.target.closest('[data-sauv]');if(!b)return;const p=SAUV_AUTO[+b.dataset.sauv];
  try{let d;
    if(p.local){const x=await kvGet('sauv:'+p.local);if(!x)throw new Error('sauvegarde introuvable (déjà remplacée ?).');d=x.donnees}
    else d=await reqServeur('GET','/api/sauvegardes-auto/'+encodeURIComponent(p.nom));
    const nom=`daftar-sauvegarde-${p.sorte}-${p.cle}.json`;
    await enregistrerFichier(nom,new Blob([JSON.stringify(d,null,1)],{type:'application/json'}));
    $('sauvAutoMsg').textContent=`Fichier ${nom} : ${(d.operations||[]).length} lignes.`}
  catch(e){$('sauvAutoMsg').textContent='Téléchargement impossible : '+e.message}});
$('sauvHeure').onchange=async()=>{const h=$('sauvHeure').value;
  if(!RE_HEURE.test(h)){$('sauvAutoMsg').textContent='Heure invalide.';return}
  /* téléphone relié (15/12) : l'heure vaut d'abord pour ce téléphone, même hors ligne ; l'ordinateur la prend s'il est joignable */
  if(MODE_SYNC&&sauvAutoLocales()){lsSet('daftar-sauvegarde-heure',h);let pc=true;try{await reqServeur('PUT','/api/sauvegardes-auto',{heure:h})}catch(e){pc=false;note("heure des sauvegardes de l'ordinateur",e)}
    $('sauvAutoMsg').textContent=`Sauvegarde du jour à ${h}${pc?'':" sur ce téléphone (l'ordinateur, pas joignable, garde la sienne)"}.`;renderSauvAuto();return}
  try{if(!sauvAutoLocales())await reqServeur('PUT','/api/sauvegardes-auto',{heure:h});
    if(sauvAutoLocales())lsSet('daftar-sauvegarde-heure',h);
    $('sauvAutoMsg').textContent=`Sauvegarde du jour à ${h}.`;renderSauvAuto()}
  catch(e){$('sauvAutoMsg').textContent=(MODE_SYNC?"Heure non changée : l'ordinateur doit être joignable. ":'')+e.message;renderSauvAuto()}};

/* rappel de sauvegarde (version autonome : téléphone, lien web) : les données n'existent que dans l'appareil. Bandeau si
   des opérations ont été saisies ou modifiées depuis le dernier export et que celui-ci date d'au moins RAPPEL_SAV jours
   (jamais exporté : compté depuis la première saisie). « Dans 3 jours » le fait taire 3 jours. Pas dans la démo. */
const RAPPEL_SAV=7;
/* lien web (10/12, données d'un utilisateur effacées avec le stockage du navigateur) : rien n'est gardé hors du navigateur ;
   rappel chaque jour si le stockage n'est pas protégé (persist refusé), tous les 3 jours sinon ; l'APK (copie dans
   Documents) garde 7 jours */
let STOCK_PROTEGE=null;
function majStockProtege(){if(!MODE_AUTONOME||MODE_DEMO||window.Capacitor||!navigator.storage||!navigator.storage.persisted)return;
  navigator.storage.persisted().then(p=>{STOCK_PROTEGE=!!p;majRappelSauvegarde()}).catch(e=>note('stockage persistant',e))}
const lienWeb=()=>MODE_AUTONOME&&!MODE_DEMO&&!window.Capacitor;
const delaiRappel=()=>lienWeb()?(STOCK_PROTEGE?3:1):RAPPEL_SAV;
function majRappelSauvegarde(){
  const b=$('savBandeau');if(!MODE_AUTONOME||MODE_DEMO||!ready||!all.length){b.hidden=true;return}
  const fait=lsGet('daftar-sauvegarde-faite')||'',tard=lsGet('daftar-sauvegarde-plus-tard')||'',maintenant=new Date().toISOString();
  const marques=all.map(e=>e.maj||e.cree||'').filter(Boolean).sort(),derniere=marques[marques.length-1]||'',premiere=marques[0]||maintenant;
  const jours=Math.floor((Date.now()-Date.parse(fait||premiere))/864e5);
  b.hidden=!(derniere>fait&&jours>=delaiRappel()&&tard<=maintenant);
  if(!b.hidden)$('savBandeauTxt').textContent=(fait?`Dernière sauvegarde il y a ${jours} jour${jours>1?'s':''}`:'Aucune sauvegarde pour l\'instant')+
    (lienWeb()?` : vos données n'existent que dans ce navigateur${STOCK_PROTEGE===false?', dont le stockage n\'est pas protégé':''}. Un nettoyage du téléphone ou des données des sites peut les effacer, sauvegardes automatiques comprises : un fichier exporté (dans Téléchargements) est la seule copie qui reste.`
      :" : vos données n'existent que dans cet appareil. Un fichier exporté les protège si le téléphone est perdu ou changé.");
  if(!b.hidden){const n=Math.min(3,delaiRappel());$('savPlusTard').textContent=n===1?'Demain':`Dans ${n} jours`}
  majSauvObligatoire(fait,derniere,premiere);
}
/* sauvegarde mensuelle obligatoire (11/12, demande de l'utilisateur, après les données effacées d'un tiers) : version
   autonome hors démo, des saisies non sauvegardées et aucun export depuis SAUV_OBLIG jours (jamais : depuis la 1re saisie).
   APK : la copie du mois dans Documents (ecrireCopieHors) EST la sauvegarde automatique ; la fenêtre ne vient que si cette
   copie échoue. Lien web : un navigateur ne peut rien écrire hors de lui-même sans un geste de la personne, d'où une fenêtre
   qui ne se ferme qu'une fois le fichier enregistré ou envoyé (ni Échap, ni bouton retour). */
const SAUV_OBLIG=30;
function sauvObligDue(fait,derniere,premiere){if(!MODE_AUTONOME||MODE_DEMO||!ready||!all.length||!(derniere>fait))return false;
  const copie=lsGet('daftar-copie-mois')||lsGet('daftar-copie-faite');
  if(window.Capacitor&&copie&&!lsGet('daftar-copie-erreur')&&(Date.now()-Date.parse(copie))/864e5<SAUV_OBLIG)return false;
  return (Date.now()-Date.parse(fait||premiere))/864e5>=SAUV_OBLIG}
function majSauvObligatoire(fait,derniere,premiere){const d=$('dlgSauvOblig');if(!d||!d.showModal)return;
  if(!sauvObligDue(fait,derniere,premiere)){if(d.open)d.close();return}
  if(d.open)return;
  const j=Math.floor((Date.now()-Date.parse(fait||premiere))/864e5);
  $('soTxt').textContent=`${fait?`Dernière sauvegarde il y a ${j} jours`:`Aucune sauvegarde depuis votre première saisie, il y a ${j} jours`}. Vos données n'existent que sur ce téléphone${lienWeb()?', dans ce navigateur : un nettoyage peut les effacer, sauvegardes automatiques comprises':''}. Une sauvegarde par mois est obligatoire : elle ne prend qu'un instant.`;
  $('soMsg').textContent='';$('soEnvoyer').hidden=!peutEnvoyer();d.showModal()}
$('dlgSauvOblig').addEventListener('cancel',ev=>ev.preventDefault());
for(const [id,f] of [['soSauver',exporterSauvegarde],['soEnvoyer',envoyerSauvegarde]])$(id).onclick=async()=>{
  try{const m=await f();if(!m){$('soMsg').textContent='Rien n\'a été enregistré : recommencez.';return}$('dlgSauvOblig').close();status(m+' Sauvegarde du mois faite.')}
  catch(e){$('soMsg').textContent='La sauvegarde a échoué : '+(e.message||'erreur')}};
$('savMaintenant').onclick=()=>$('savExport').click();
$('savPlusTard').onclick=()=>{lsSet('daftar-sauvegarde-plus-tard',new Date(Date.now()+Math.min(3,delaiRappel())*864e5).toISOString());$('savBandeau').hidden=true};


