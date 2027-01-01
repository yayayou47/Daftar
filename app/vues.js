/* Daftar — rendu des vues (Mois, Année, Patrimoine, journal), carnet des engins, carnet de la maison.
   Un des six scripts de la page (app/index.html), chargés DANS L'ORDRE : noyau, vues, saisie, stats, reglages,
   demarrage. Scripts classiques (pas de modules) : leurs déclarations de premier niveau sont communes. Un script ne
   doit donc, en s'exécutant, appeler que ce qui est déclaré dans lui-même ou dans les précédents ; le démarrage
   (premier affichage) est dans demarrage.js, chargé en dernier. */
/* ================= rendu ================= */
const optsComptes=(sel,sauf)=>COMPTES.filter(c=>c.id!==sauf).map(c=>`<option value="${c.id}"${c.id===sel?' selected':''}>${esc(c.nom)}</option>`).join('');
const optsPostes=sel=>CATS.map(c=>`<option value="${c.id}"${c.id===sel?' selected':''}>${esc(c.label)}</option>`).join('');
const optsBiens=sel=>BIENS.map(b=>`<option value="${b.id}"${b.id===sel?' selected':''}>${esc(b.nom)}</option>`).join('');
// « Emprunt remboursé » et « Régularisation » ne se choisissent pas : ils se notent depuis Patrimoine (dette, somme en suspens)
const optsNat=(sel,tout)=>Object.entries(NAT).filter(([k])=>tout||k===sel||(k!=='paiement'&&k!=='regularisation')).map(([k,v])=>`<option value="${k}"${k===sel?' selected':''}>${v.l}</option>`).join('');
const nomCpt=id=>(CPT[id]||{}).nom||id;
/* Couleur d'un compte : celle choisie (charte de la banque), sinon une couleur par type */
const COUL_TYPE={especes:'#F3E3A3',courant:'#6b7b90',epargne:'#2e8a57',carte:'#9363b0',mobile:'#2f97ad',tiers:'#b07a3c'};
const coulCpt=id=>{const c=CPT[id];return (c&&c.couleur)||COUL_TYPE[(c||{}).type]||'#9a968c'};
const dotCpt=id=>`<i aria-hidden="true" class="dot cdot" style="background:${coulCpt(id)}"></i>`;
function filtreOk(e,f){
  if(!f)return true;const t=f[0],v=f.slice(2);
  if(t==='k')return e.nature==='depense'&&e.categorie===v;
  if(t==='n')return e.nature===v;
  if(t==='e')return e.evenement===v;
  if(t==='r')return e.nature==='revenu'&&!e.evenement&&(catRev(e)===v||(partPonct(e)>0&&e.cat_ponctuel===v));
  if(t==='x')return estExc(e)||partPonct(e)>0;
  if(t==='c')return e.compte===v||e.vers===v;
  if(t==='m')return pourDe(e).includes(v)||(!!FOYER[v]&&pourDe(e).some(x=>(MEMBRE[x]||{}).foyer===v));   // foyer : commun + ses membres
  if(t==='o')return e.nature==='depense'&&perso(e)&&pourDe(e).includes('moi');   // Moi
  if(t==='p')return normTxt(e.personne)===v&&(e.nature==='pret'||e.nature==='remboursement');
  if(t==='d')return e.id===v||e.dette===v;   // une dette et ses paiements (02/12)
  if(t==='s')return e.id===v||e.suspens===v;   // une somme en suspens et ses régularisations (31/12)
  if(t==='j'){const [bid,pid]=v.split(':'),b=BIEN[bid];return !!b&&enProjet(e,b,pid)}   // un projet d'un bien (06/12)
  if(t==='b'){const b=BIEN[v];return e.bien===v||(!!b&&!!b.poste&&e.nature==='depense'&&e.categorie===b.poste&&(!b.date_achat||e.date>=b.date_achat))}
  return true;
}
function filtreNom(f){const t=f[0],v=f.slice(2);
  if(t==='k')return (CAT[v]||CAT.autre).label;if(t==='n')return NAT[v].l;if(t==='e')return '★ '+((EVT[v]||{}).nom||v);if(t==='r')return (REV[v]||{label:v}).label;if(t==='x')return 'Exceptionnel';if(t==='c')return nomCpt(v);if(t==='m')return FOYER[v]?FOYER[v].nom:(MEMBRE[v]||{}).nom||v;if(t==='o')return 'Moi';
  if(t==='p'){const c=creances().find(x=>x.key===v);return c?c.nom:v}if(t==='b')return (BIEN[v]||{}).nom||v;
  if(t==='j'){const P=projetParCle('b:'+v);return P?'Projet : '+P.nom:'Projet'}
  if(t==='s'){const x=all.find(e=>e.id===v);return x?'En suspens : '+x.libelle:'En suspens'}
  if(t==='d'){const x=all.find(e=>e.id===v);return x?'Dette : '+x.personne:'Dette'}return f}
/* Filtrer un journal l'amène tout de suite à l'écran (titre, filtre actif et premières lignes), sous la barre figée
   (scroll-padding-top) : poste, compte, personne, bien, mois ou année d'un carnet (demande du 2026-11-19).
   Saut direct puis recalage : les panneaux du dessus (content-visibility:auto) prennent leur vraie hauteur pendant le
   défilement, ce qui décalait la cible (Patrimoine : le journal finissait 400 px trop haut). */
function allerJournal(id){const el=$(id);if(!el||el.hidden)return;let n=0;
  const caler=()=>{el.scrollIntoView({block:'start'});const pad=parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop)||0;
    if(++n<4&&Math.abs(el.getBoundingClientRect().top-pad)>4)requestAnimationFrame(caler)};
  requestAnimationFrame(caler)}
function voirJournal(f){carteCredit=null;filtre=f;query='';$('q').value='';shown=80;render();allerJournal('journal')}

function render(){try{renderVue()}finally{navNoter()}}
function renderVue(){
  majBandeauProg();
  $('demoBandeau').hidden=!MODE_DEMO;
  $('accueil').hidden=MODE_DEMO||!ready||all.length>0||memo('appya-accueil-vu')==='1'||view!=='mois';
  $('accReprise').hidden=!MODE_AUTONOME||MODE_DEMO;   // 10/12 : données disparues (lien web) → reprendre un fichier exporté
  // trois rubriques : Mes finances (Mois, Année, Patrimoine, Statistiques), My Car, Données et réglages ;
  // chaque vue n'affiche que son contenu
  const isM=view==='mois',isA=view==='annee',isP=view==='patrimoine',isS=view==='stats',isFo=view==='foyer',isV=view==='vehicule',isH=view==='maison',isD=view==='donnees',isB=view==='biens',isF=!isV&&!isH&&!isD&&!isB,sm=isS?statsMode:'';
  if(isF)vueFin=view;
  $('aFin').setAttribute('aria-pressed',isF);$('aVeh').setAttribute('aria-pressed',isV);majRubSaisie();$('aMai').setAttribute('aria-pressed',isH);
  $('aBiens').setAttribute('aria-pressed',isB||isV||isH);$('bHub').setAttribute('aria-pressed',isB);$('segBiens').hidden=!(isB||isV||isH);$('biensHub').hidden=!isB||!!carteProjet;
  $('maiAn').setAttribute('aria-pressed',!maiAll);$('maiTout').setAttribute('aria-pressed',maiAll);$('segMai').hidden=!isH;
  $('vMois').setAttribute('aria-pressed',isM);$('vAn').setAttribute('aria-pressed',isA);$('vPat').setAttribute('aria-pressed',isP);$('vStats').setAttribute('aria-pressed',isS);$('foyPanel').hidden=!isFo;
  // Foyer : à côté de la période, en vue Mois ou Année ; il garde la période (mois ou année) de la vue d'où il vient
  $('foyBtn').hidden=!((isM||isA||isFo)&&foyerActif());$('foyBtn').setAttribute('aria-pressed',isFo);
  if(isFo){$('vMois').setAttribute('aria-pressed',foyMode==='mois');$('vAn').setAttribute('aria-pressed',foyMode!=='mois')}
  $('vehAn').setAttribute('aria-pressed',!vehAll);$('vehTout').setAttribute('aria-pressed',vehAll);
  $('segFin').hidden=!isF;$('segVeh').hidden=!isV;$('subCtl').hidden=isD;
  {const lv=VEHS(),cv=VEH(),lm=MAISONS(),cm=MAISON();
    $('segEngins').hidden=!isV||lv.length<2;$('addEngin').hidden=!isV;$('segMaisons').hidden=!isH||lm.length<2;
    if(isV&&lv.length>1)$('segEngins').innerHTML=lv.map(b=>`<button type="button" data-v="${b.id}" aria-pressed="${cv&&b.id===cv.id}">${icnB(iconeBien(b))} ${esc(b.nom)}</button>`).join('');
    if(isH&&lm.length>1)$('segMaisons').innerHTML=lm.map(b=>`<button type="button" data-h="${b.id}" aria-pressed="${cm&&b.id===cm.id}">${icnB(iconeBien(b))} ${esc(b.nom)}</button>`).join('');}
  $('prev').hidden=$('next').hidden=!(isM||isA||isFo||sm==='mois'||sm==='annee'||(isV&&!vehAll)||(isH&&!maiAll));$('navBox').hidden=isD||isB||(isV&&vehAll)||(isH&&maiAll);
  $('perLabel').textContent=isD?'':(isV||isH)?String(cur.y):isP?`au ${now.toLocaleDateString('fr-FR',{day:'numeric',month:'long',year:'numeric'})}`:(isM||sm==='mois'||(isFo&&foyMode==='mois'))?new Date(cur.y,cur.m,1).toLocaleDateString('fr-FR',{month:'long',year:'numeric'}):(isA||sm==='annee'||isFo)?String(cur.y):sm==='periode'?`du ${dmy(statsDu)} au ${dmy(statsAu)}`:"Tout l'historique";
  $('perLabel').style.textTransform=(sm==='periode'||sm==='tout')?'none':'';   // « du … au … » et « Tout l'historique » gardent leur casse
  const tableau=isM||isA||isP;
  $('resumePanel').hidden=$('journal').hidden=!tableau;
  $('postesPanel').hidden=!(isM||isA);$('rythmePanel').hidden=!isA;  // en vue Mois, le rythme hebdomadaire est dans le résumé
  ['comptesPanel','biensPanel','pretsPanel','dettesPanel','suspPanel'].forEach(i=>$(i).hidden=!isP);
  // carte d'un prêt / d'une dette (03/12) : seule à l'écran ; « Retour » ramène au tableau
  if(!isP)carteCredit=null;$('creditPanel').hidden=!(isP&&carteCredit);
  // carte d'un projet (06/12) : seule à l'écran, dans Mes biens
  if(!isB)carteProjet=null;$('projetPanel').hidden=!(isB&&carteProjet);
  // historique d'un compte (04/12) : gardé pendant la modification d'une de ses opérations (vue donnees), pour y revenir
  if(!isP&&!(view==='donnees'&&retourVue==='patrimoine'))carteCompte=null;$('cptHistPanel').hidden=!(isP&&carteCompte&&!carteCredit);
  $('statsBox').hidden=!isS;$('saisie').hidden=!isD;if(!isS)cacherTip();
  ['vehDash','vehStats','vehRecap','vehVid','vehJournal'].forEach(i=>$(i).hidden=!isV);
  ['maiDash','maiFiche','maiStats','maiRecap','maiPersp','maiJournal'].forEach(i=>$(i).hidden=!isH);
  document.title=(isD?'Données et réglages':isB?'Mes biens':isH?'Maison':isV?'Engins · '+(vehAll?'toutes les années':cur.y):isP?'Patrimoine':(isS?'Statistiques · ':'')+$('perLabel').textContent.replace(/^./,c=>c.toUpperCase()))+' · Daftar';
  if(isP&&carteCompte&&!carteCredit){['comptesPanel','biensPanel','pretsPanel','dettesPanel','suspPanel','resumePanel','journal'].forEach(i=>$(i).hidden=true);$('navBox').hidden=true;renderHistCompte();return}
  if(isP&&carteCredit){['comptesPanel','biensPanel','pretsPanel','dettesPanel','suspPanel','resumePanel','journal'].forEach(i=>$(i).hidden=true);$('navBox').hidden=true;renderCarteCredit();return}
  if(isB&&carteProjet){renderCarteProjet();return}
  if(isB){renderHub();return}
  if(isV){renderVehicule();return}
  if(isH){renderMaison();return}
  if(isD)return;
  if(isV&&($('vidPanel').hidden||$('vidPanel').dataset.v!==(VEH()||{}).id))openVidange();
  if(isFo){renderFoyer();return}
  if(!tableau){if(isS)renderStats();return}
  const items=sorted(isP?all.filter(e=>perso(e)||(filtre&&filtre==='c:'+e.compte)):isM?monthItems(cur.y,cur.m):yearItems(cur.y));   // Patrimoine : opérations des tiers seulement sur leur compte
  /* indicateurs (résumé, postes) : seulement les opérations à partir du début du suivi quotidien (DEBUT_SUIVI, 02/10/2026) ;
     avant, seules les dépenses du véhicule étaient notées : non significatif (demande du 2026-11-17). Le journal garde tout. */
  const suivi=e=>!DEBUT_SUIVI||e.date>=DEBUT_SUIVI,itemsI=isP?items:(isM?monthItemsC(cur.y,cur.m):yearItemsC(cur.y)).filter(suivi);   // revenus : mois concerné
  const F=flux(itemsI);const total=F.dep;

  /* résumé */
  const stat=(l,v,s,big,col)=>`<div class="stat"><span class="label">${lblIc(l)}</span><span class="${big?'big':'v'}"${col?` style="color:${col}"`:''}>${valAbr(l,v)}</span><span class="s">${s}</span></div>`;
  const fluxCol=F.cour>=0?'var(--ok)':'var(--warn)';   // solde courant (flux : cour)
  if(isP){
    const P=patrimoine();
    $('hero').innerHTML=`<div class="oeilL"><button class="btn ghost small oeil" id="oeilBtn" type="button" title="Afficher ou masquer le patrimoine, les soldes, les biens et les prêts"></button></div>`+stat('Patrimoine net',fmtM(P.net),`${U()} · comptes + biens + créances${P.sus?' + en suspens':''}${P.det?' − dettes':''}`,true)+
      stat('Comptes',fmtM(P.liq),`${U()} sur ${MES().length} comptes`)+stat('Biens',fmtM(P.biens),`${U()} · valeur actuelle, sinon coût`)+
      stat('On vous doit',fmtM(P.cre),`${U()} · ${creances().filter(c=>c.reste>0).length+P.nTiers} personne(s)`)+
      (P.det?stat('Vous devez',fmtM(P.det),`${U()} · ${dettes().filter(x=>x.reste>0).length} dette(s), en moins du patrimoine`):'')+
      (P.sus?stat('En suspens',fmtM(P.sus),`${U()} · débités, à régulariser`):'')+statsPatrimoine(P,stat);
    majOeil();
    renderComptes();renderBiens();renderPrets();renderDettes();renderSuspens();
  }else if(isM){
    const days=new Date(cur.y,cur.m+1,0).getDate();
    const isCur=cur.y===now.getFullYear()&&cur.m===now.getMonth();
    const elapsed=isCur?now.getDate():days;
    const pm=cur.m===0?{y:cur.y-1,m:11}:{y:cur.y,m:cur.m-1};
    // mois en cours : on compare à la même période du mois précédent (1er → même jour)
    const prevTot=sum(deps(monthItems(pm.y,pm.m).filter(e=>suivi(e)&&(!isCur||+e.date.slice(8,10)<=elapsed))));
    const pmName=new Date(pm.y,pm.m,1).toLocaleDateString('fr-FR',{month:'long'});
    let delta='—',dcol='';
    if(prevTot>0){const d=(total-prevTot)/prevTot*100;delta=(d>=0?'+':'')+fmt1(d)+' %';dcol=d>0?'var(--warn)':'var(--ok)'}
    const btot=Object.values(budgets).reduce((a,b)=>a+b,0);
    // mois du début du suivi : les jours comptent à partir de ce jour-là (le 1er octobre 2026 n'était pas suivi)
    const j0=DEBUT_SUIVI&&DEBUT_SUIVI.slice(0,7)===`${cur.y}-${pad(cur.m+1)}`?+DEBUT_SUIVI.slice(8,10):1,nj=Math.max(1,elapsed-j0+1);
    const mdj=medianeJours(items,elapsed,j0);
    const partiel=DEBUT_SUIVI&&iso(new Date(cur.y,cur.m+1,0))<DEBUT_SUIVI?`<div class="partiel">Suivi partiel : avant le ${dmy(DEBUT_SUIVI)}, seules les dépenses du véhicule (reprises de son carnet) sont notées.</div>`:'';
    if(partiel){$('hero').innerHTML=`<div class="partiel">Mois antérieur au suivi quotidien (commencé le ${dmy(DEBUT_SUIVI)}) : seules les dépenses du véhicule y sont notées, d'où aucun indicateur. Le journal ci-dessous les montre.</div>`}
    else{const J=statsJours(items,`${cur.y}-${pad(cur.m+1)}-${pad(j0)}`,`${cur.y}-${pad(cur.m+1)}-${pad(elapsed)}`,total,stat,'du mois')||{vides:'',gros:''};
      // ordre demandé le 2026-11-19 : dépenses et entrées côte à côte, solde, comparaison, épargne, investi et prêté,
      // plus grosse journée, jours sans dépense ; puis moyenne par jour et exceptionnel ; dépenses par semaine
      $('hero').innerHTML=stat('Dépenses courantes du mois',fmtM(total),`${U()}${btot?` · budget ${fmtM(btot)}`:''} · ${deps(items).length} lignes`,true)+
      stat('Entrées courantes',fmtM(F.ent),`${U()} · revenus courants${F.rem?` · hors ${fmtM(F.rem)} de prêts remboursés`:''}`,true)+
      stat('Solde du mois',sgnM(F.cour),`${U()} · entrées − dépenses (courantes et exceptionnelles)`,false,fluxCol)+
      stat(`Vs ${isCur?'même période':'mois précédent'}`,delta,prevTot?`${fmtM(prevTot)} ${U()} ${isCur?`(1–${elapsed} ${pmName})`:`en ${pmName}`}`:'pas de données',false,dcol)+
      statEpargne(itemsI,total,isCur,elapsed,days,stat,nj)+statPertes(F,stat)+
      stat('Investi et prêté',fmtM(F.inv+F.pre),`${U()} · investi ${fmtM(F.inv)} · prêté ${fmtM(F.pre)}`)+J.gros+J.vides+
      stat('Moyenne par jour',`${fmtM(total/nj)} <span class="sd" title="Médiane des dépenses journalières : un jour sur deux, on dépense moins (jours sans dépense comptés à 0)"><span aria-hidden="true">(médiane ${mdj===null?'—':fmtM(mdj)})</span><span class="sr">, médiane ${mdj===null?'non calculable':fmtM(mdj)+' '+U()}</span></span>`,`${U()} sur ${nj} jours${j0>1?` (depuis le ${j0})`:""}`)+
      (F.exc||F.entX?stat('Exceptionnel',`${fmtM(F.exc)} · <span style="color:var(--ok)">+${fmtM(F.entX)}</span>`,`${U()} · dépensés (événements) · <span style="color:var(--ok)">reçus (revenus ponctuels)</span>`):'')+
      semaines(items,days,isCur?now.getDate():0)}
  }else{
    const months=[...Array(12)].map((_,i)=>sum(deps(monthItems(cur.y,i).filter(suivi))));
    const used=months.filter(v=>v>0).length;const mx=Math.max(...months),mi=months.indexOf(mx);
    const partielA=DEBUT_SUIVI&&`${cur.y}-01-01`<DEBUT_SUIVI?`<div class="partiel">Suivi partiel : avant le ${dmy(DEBUT_SUIVI)}, seules les dépenses du véhicule sont notées ; les indicateurs ne comptent qu'à partir de cette date.</div>`:'';
    if(DEBUT_SUIVI&&`${cur.y}-12-31`<DEBUT_SUIVI)$('hero').innerHTML=`<div class="partiel">Année antérieure au suivi quotidien (commencé le ${dmy(DEBUT_SUIVI)}) : seules les dépenses du véhicule y sont notées, d'où aucun indicateur. Le journal ci-dessous les montre.</div>`;
    else{const J=statsJours(itemsI,DEBUT_SUIVI&&DEBUT_SUIVI>`${cur.y}-01-01`?DEBUT_SUIVI:`${cur.y}-01-01`,cur.y===now.getFullYear()?today:`${cur.y}-12-31`,total,stat,"de l'année")||{vides:'',gros:''};
      // même présentation que la vue Mois (demande du 2026-11-19) ; comparaison avec l'année précédente à la même date, jours suivis seulement
      const y0=cur.y-1,isCurY=cur.y===now.getFullYear(),lim=isCurY?`${y0}${today.slice(4)}`:`${y0}-12-31`,av=sum(deps(yearItems(y0).filter(e=>suivi(e)&&e.date<=lim)));
      let dA='—',cA='';if(av>0){const d=(total-av)/av*100;dA=(d>=0?'+':'')+fmt1(d)+' %';cA=d>0?'var(--warn)':'var(--ok)'}
      const mm=months.map((v,i)=>({v,i})).filter(x=>x.v>0||(isCurY&&x.i<=now.getMonth()&&(!DEBUT_SUIVI||`${cur.y}-${pad(x.i+1)}-31`>=DEBUT_SUIVI))),mmx=Math.max(1,...months);
      const barresMois=mm.length?`<div class="stat semaine"><span class="label">Dépenses par mois</span><div class="hsem">`+mm.map(x=>`<div class="hs${isCurY&&x.i===now.getMonth()?' now':''}" title="${new Date(cur.y,x.i,1).toLocaleDateString('fr-FR',{month:'long'})} : ${fmtM(x.v)} ${U()}"><span class="d">${MOIS[x.i].slice(0,4)}</span><span class="tr"><span class="col" style="width:${x.v?Math.max(1,x.v/mmx*100):0}%"></span></span><span class="v">${x.v?fmtA(x.v):'–'}</span></div>`).join('')+'</div></div>':'';
      $('hero').innerHTML=partielA+stat(`Dépenses courantes ${cur.y}`,fmtM(total),U(),true)+
      stat('Entrées courantes',fmtM(F.ent),`${U()} · revenus courants${F.rem?` · hors ${fmtM(F.rem)} de prêts remboursés`:''}`,true)+
      stat("Solde de l'année",sgnM(F.cour),`${U()} · entrées − dépenses (courantes et exceptionnelles)`,false,fluxCol)+
      stat(`Vs ${y0}${isCurY?' même période':''}`,dA,av?`${fmtM(av)} ${U()} en ${y0}${isCurY?` (au ${dmy(lim)})`:''}`:'pas de données suivies',false,cA)+
      statEpargneAn(itemsI,total,stat)+statPertes(F,stat)+
      stat('Investi et prêté',fmtM(F.inv+F.pre),`${U()} · investi ${fmtM(F.inv)} · prêté ${fmtM(F.pre)}`)+J.gros+J.vides+
      stat('Moyenne mensuelle',used?fmtM(total/used):'—',`sur ${used} mois saisis`)+
      stat('Mois le plus cher',mx?fmtM(mx):'—',mx?new Date(cur.y,mi,1).toLocaleDateString('fr-FR',{month:'long'}):'')+
      (F.exc||F.entX?stat('Exceptionnel',`${fmtM(F.exc)} · <span style="color:var(--ok)">+${fmtM(F.entX)}</span>`,`${U()} · dépensés (événements) · <span style="color:var(--ok)">reçus (revenus ponctuels)</span>`):'')+barresMois}
  }

  if(!isP){
    /* postes */
    const bc=byCat(itemsI);const cats=Object.entries(bc).sort((a,b)=>b[1]-a[1]);
    if(isM)Object.keys(budgets).forEach(k=>{if(!bc[k]&&CAT[k])cats.push([k,0])});
    const scale=Math.max(1,...cats.map(([k,v])=>Math.max(v,isM?(budgets[k]||0):0)));
    const fk=filtre.startsWith('k:')?filtre.slice(2):null;
    const barre1=(id,v,b,pt=v)=>{const c=CAT[id]||CAT.autre;const over=b&&pt>b;   // pt = total du poste (budget)
      return `<button type="button" class="bar${fk===id?' sel':''}" data-c="k:${id}" aria-pressed="${fk===id}"><span class="name"><span class="dot" aria-hidden="true" style="background:${color(c.id)}"></span>${esc(c.label)}</span><div class="track"><div class="fill" style="width:${v/scale*100}%;background:${over?'var(--warn)':color(c.id)}"></div>${b?`<span class="budget" style="left:calc(${b/scale*100}% - 1px)" title="Budget ${fmtM(b)} ${U()}"></span>`:''}</div><span class="amt">${fmtA(v)}<span class="pct">${total?Math.round(v/total*100):0} %</span>${b?`<span class="over" style="color:${over?'var(--warn)':'var(--muted)'}">${over?`dépassé de ${fmtA(pt-b)}`:`reste ${fmtA(b-pt)}`}</span>`:''}</span></button>`};
    /* pour qui (26/12, demande de l'utilisateur) : avec un foyer déclaré, une barre Foyer · Moi · Hors foyer · À préciser en tête
       (dépenses courantes, 100 %), puis les postes groupés par destination, avec un sous-total ; un poste dont les lignes vont à
       plusieurs destinations figure dans chacune (son budget sur la ligne la plus grosse, comparé au poste entier) */
    const G=foyerActif()?(()=>{const g={};for(const [k] of DESTS)g[k]={tot:0,cats:{}};for(const e of deps(itemsI)){const d=destDe(e),x=g[d];x.tot+=e.montant;x.cats[e.categorie]=(x.cats[e.categorie]||0)+e.montant}return g})():null;
    if(!cats.length)$('bars').innerHTML='<div class="empty">Aucune dépense sur cette période.</div>';
    else if(!G)$('bars').innerHTML=cats.map(([id,v])=>barre1(id,v,isM?budgets[id]:0)).join('');
    else{const dDef=id=>{const q=(CAT[id]||{}).pour;return q==='foyer'?'foyer':q==='moi'?'moi':q==='general'?'hors':'pre'};
      const princ={};for(const [id] of cats){let best=dDef(id),mx=-1;for(const [k] of DESTS){const v=G[k].cats[id]||0;if(v>mx){mx=v;best=v?k:best}}princ[id]=best}
      const seg=DESTS.filter(([k])=>G[k].tot).map(([k,l],i)=>`<i class="rp-${k}" style="width:${G[k].tot/(total||1)*100}%" title="${l} ${fmtM(G[k].tot)} ${U()}"></i>`).join('');
      const leg=DESTS.filter(([k])=>G[k].tot).map(([k,l])=>`<span><span class="lk rp-${k}"></span>${l} <b class="num">${total?fmt1(G[k].tot/total*100):0} %</b></span>`).join('');
      let h=`<button type="button" class="repart" data-foyvue title="Ouvrir la vue Foyer"><span class="rptit">Pour qui${G.moi.tot?' · Moi est mis en commun dans le Foyer':''}</span><span class="rpbar">${seg}</span><span class="rpleg">${leg}</span></button>`;
      for(const [k,l] of DESTS){const cs=cats.filter(([id])=>G[k].cats[id]||(princ[id]===k&&!bc[id]));if(!cs.length)continue;
        h+=`<div class="bargrp"><h3 class="csous">${l} <span class="num">${fmtA(G[k].tot)}</span> <span class="hint">${total?Math.round(G[k].tot/total*100):0} %</span></h3>`+cs.map(([id,v])=>{const vk=G[k].cats[id]||0,b=isM&&princ[id]===k?budgets[id]:0;return barre1(id,vk,b,id,v)}).join('')+'</div>'}
      $('bars').innerHTML=h}


    /* rythme (dépenses) */
    if(!isM){
      const months=[...Array(12)].map((_,i)=>monthItems(cur.y,i));
      const tots=months.map(it=>sum(deps(it)));const mx=Math.max(1,...tots);
      $('chartTitle').textContent='Dépenses par mois';$('chartHint').textContent='Touchez un mois pour l\'ouvrir';
      $('chart').style.gridTemplateColumns='repeat(12,1fr)';
      $('chart').innerHTML=tots.map((v,i)=>`<button type="button" class="wk" data-m="${i}" aria-label="${MOIS[i]} : ${fmtM(v)} ${U()}"><span class="v">${v?fmt(v/1000)+'k':''}</span><div class="col" style="height:${v/mx*72}%"></div><span class="d">${MOIS[i].slice(0,4)}</span></button>`).join('');
      const used=CATS.filter(c=>deps(items).some(e=>e.categorie===c.id));
      // tableau mois × postes : replié par défaut (demande du 28/11), le choix est retenu sur l'appareil
      const tv=lsGet('daftar-tableau-mois')==='1';$('yearTblBar').hidden=!items.length;$('yearTblWrap').hidden=!items.length||!tv;
      $('yearTblBtn').textContent=tv?'Masquer le tableau par mois et par poste':'Afficher le tableau par mois et par poste';$('yearTblBtn').setAttribute('aria-expanded',tv);
      const ligne=(lab,it,attr)=>{const b=byCat(it),f=flux(it);return `<tr${attr}><td>${lab}</td>${used.map(c=>`<td>${b[c.id]?fmtM(b[c.id]):'–'}</td>`).join('')}<td><b>${fmtM(f.dep)}</b></td><td>${f.exc?fmtM(f.exc):'–'}</td><td>${f.ent?fmtM(f.ent):'–'}</td><td>${f.entX?fmtM(f.entX):'–'}</td><td>${f.inv+f.pre?fmtM(f.inv+f.pre):'–'}</td><td style="color:${f.net>=0?'var(--ok)':'var(--warn)'}">${sgnM(f.net)}</td></tr>`};
      $('yearTbl').innerHTML=`<thead><tr><th>Mois</th>${used.map(c=>`<th>${esc(c.label)}</th>`).join('')}<th>Dépenses courantes</th><th>Exceptionnel</th><th>Entrées courantes</th><th>Revenus ponctuels</th><th>Investi, prêté</th><th>Solde</th></tr></thead><tbody>`+
        months.map((it,i)=>it.length?ligne(new Date(cur.y,i,1).toLocaleDateString('fr-FR',{month:'long'}),it,` class="click" data-m="${i}"`):'').join('')+
        ligne('Total',items,' class="tot"')+'</tbody>';
    }
  }

  /* filtres : plus d'étiquettes sous la recherche (demande du 2026-11-13) ; on filtre depuis « Dépenses par poste »,
     la vue Patrimoine, ou la recherche, et le filtre actif s'affiche à côté du titre avec « tout afficher » */

  /* journal */
  let jl=items.slice().reverse().filter(e=>filtreOk(e,filtre));
  if(query){const q=normTxt(query);jl=jl.filter(e=>normTxt(e.libelle+' '+e.remarque+' '+e.personne+' '+((EVT[e.evenement]||{}).nom||'')).includes(q))}
  const filt=[];if(filtre)filt.push(filtreNom(filtre));if(query)filt.push(`« ${query} »`);
  const fj=flux(jl);
  // journal filtré sur un événement qui a un budget (04/12) : dépensé en tout / budget
  const evB=filtre.startsWith('e:')&&EVT[filtre.slice(2)]&&EVT[filtre.slice(2)].budget?etatEvt(filtre.slice(2)):null;
  $('jSub').innerHTML=`${nLignes(jl.length)} · dépenses ${fmtM(fj.dep)}${fj.exc?` + ${fmtM(fj.exc)} exceptionnelles`:''}${fj.ent+fj.entX+fj.rem?` · entrées ${fmtM(fj.ent+fj.entX+fj.rem)}`:''} ${U()}`+
    (evB?` · <b>${fmtM(evB.dep)} / budget ${fmtM(evB.budget)} ${U()} (${Math.round(evB.pc)} %)</b>`:'')+(filt.length?` · ${esc(filt.join(', '))} · <a href="#" id="clr" style="color:var(--accent)">tout afficher</a>`:'');
  const jf=filtre.startsWith('k:')?String(membresDuPoste(jl)):'';$('jFoy').innerHTML=jf;$('jFoy').hidden=!jf;
  const clr=$('clr');if(clr)clr.onclick=ev=>{ev.preventDefault();filtre='';query='';$('q').value='';render()};
  const page=jl.slice(0,shown);const dayDep={},dayDepC={},dayEnt={};jl.forEach(e=>{if(e.nature==='depense'){dayDep[e.date]=(dayDep[e.date]||0)+e.montant;if(!e.evenement)dayDepC[e.date]=(dayDepC[e.date]||0)+e.montant}if(sens(e)>0)dayEnt[e.date]=(dayEnt[e.date]||0)+e.montant});
  let html='',curD=null;const SJ=seuilsJour();
  // légende retirée et niveau non écrit à l'écran (demande du 2026-11-13) : seule la couleur de la journée reste visible
  for(const e of page){
    if(e.date!==curD){curD=e.date;const dl=new Date(e.date+'T12:00:00').toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long',...(isP?{year:'numeric'}:{})});
      const nv=SJ&&dayDepC[e.date]?niveauJour(dayDepC[e.date],SJ):null;
      html+=`<div class="dayhead${nv?' j-'+nv.cls:''}"><strong>${dl}</strong><span class="num">${nv?`<span class="sr">dépenses de la journée : niveau ${nv.l}, </span>`:''}${dayEnt[e.date]?`<span class="in">+${fmt(dayEnt[e.date])}</span> `:''}${dayDep[e.date]?fmt(dayDep[e.date]):''}</span></div>`}
    const s=sens(e);
    html+=`<div class="item${editId===e.id?' editing':''}" data-id="${e.id}"><button type="button" class="lib"${editId===e.id?' aria-current="true"':''}><span class="sr">Modifier : </span><span>${esc(e.libelle)}</span><span class="tag">${opTag(e)}${e.remarque?` · ${esc(e.remarque)}`:''}${tagHeure(e)}</span></button>${boutonCredit(e)}<span class="amt${s>0?' in':s===0?' muted':''}">${s>0?'+':''}${fmt(e.montant)}<span class="sr"> ${U()}</span></span><button type="button" class="del" data-del="${e.id}" aria-label="Supprimer ${esc(e.libelle)}">✕</button></div>`;
  }
  const lab=isP?'':isM?' en '+new Date(cur.y,cur.m,1).toLocaleDateString('fr-FR',{month:'long',year:'numeric'}):' en '+cur.y;
  $('list').innerHTML=jl.length?html:`<div class="empty">${filt.length?'Aucune ligne ne correspond à ce filtre.':`Aucune opération${lab}. Ajoutez-en une ci-dessus, ou collez la liste de votre carnet.`}</div>`;
  $('more').hidden=jl.length<=shown;$('more').textContent=`Afficher plus (${jl.length-shown} restantes)`;
}
/* Petit graphique des dépenses par semaine (1–7, 8–14, 15–21, 22–28, 29–fin), placé dans le résumé du mois ;
   la semaine en cours est mise en avant */
/* Médiane des dépenses par jour sur les jours 1 … n de la période (un jour sans dépense compte 0, comme dans la moyenne) ;
   remplace l'écart type σ (1.4.6, demande de l'utilisateur) : les dépenses d'un jour sont très asymétriques (quelques
   grosses journées), la moyenne et σ en sont tirés vers le haut, la médiane dit ce qu'est un jour ordinaire. */
function revCourMois(y,m){const r={};monthItemsC(y,m).forEach(e=>{if(e.nature==='revenu'&&!estExc(e)){const c=catRev(e);r[c]=(r[c]||0)+revCour(e)}});return r}
// les n mois complets qui précèdent (y, m), en s'arrêtant avant le début du suivi (ou la première opération)
function moisPrecedents(y,m,n){const deb=DEBUT_SUIVI||all.reduce((a,e)=>!a||e.date<a?e.date:a,''),L=[];
  for(let i=1;i<=n;i++){const d=new Date(y,m-i,1);if(!deb||iso(new Date(d.getFullYear(),d.getMonth()+1,0))<deb)break;L.push({y:d.getFullYear(),m:d.getMonth()})}return L}
/* Revenu courant attendu pour le mois. Un type de revenu courant est « fixe » s'il est tombé CHACUN des mois suivis parmi les
   3 précédents : on l'attend au montant du mois précédent. Sans revenu fixe : moyenne mensuelle des revenus courants des
   12 derniers mois suivis. manque = ce qui n'est pas encore tombé (vide : le prévisionnel égale le réel). */
function revenuAttendu(y,m){
  const tot=o=>Object.values(o).reduce((a,b)=>a+b,0),recu=revCourMois(y,m),M3=moisPrecedents(y,m,3);if(!M3.length)return null;
  const R3=M3.map(p=>revCourMois(p.y,p.m)),manque=[];let t=tot(recu),fixe=false;
  for(const c of Object.keys(R3[0]))if(R3.every(x=>x[c]>0)){fixe=true;const v=R3[0][c];if((recu[c]||0)<v){t+=v-(recu[c]||0);manque.push({c,v})}}
  if(fixe)return {total:t,mode:'fixe',manque,mensuel:Object.keys(R3[0]).filter(c=>R3.every(x=>x[c]>0)).reduce((a,c)=>a+R3[0][c],0)};
  const M12=moisPrecedents(y,m,12),moy=M12.reduce((a,p)=>a+tot(revCourMois(p.y,p.m)),0)/M12.length;
  return {total:Math.max(t,moy),mode:'moyenne',moy,n:M12.length,mensuel:moy,manque:t<moy?[{c:'',v:moy-t}]:[]};
}
/* Taux d'épargne (règle de l'utilisateur, 01/12, 2e version) :
   RÉEL = (entrées − dépenses) / entrées, entrées et dépenses courantes ET exceptionnelles (événements, revenus ponctuels) ;
   ni l'investi, ni le prêté, ni les ventes de biens.
   PRÉVISIONNEL (période en cours) = courant seulement, version SYMÉTRIQUE (01/12) : (revenus courants prévus − dépenses
   courantes prévues) / revenus courants prévus ; revenus prévus = médiane des revenus courants mensuels des 12 derniers
   mois suivis (revMoisHist ; ce qui est déjà reçu s'il la dépasse) ; dépenses prévues = dépenses courantes à ce jour + dépense courante par jour MÉDIANE des 12 derniers
   mois suivis × jours restants (historique, s'il existe ; sinon le rythme de la période). Le 01/12/2026, le rythme d'un seul
   jour (gros achats du 1er) projeté sur 30 jours donnait −326,7 %. */
function entreesEpargne(items){const f=flux(items);return {rev:f.ent+f.entX,dep:f.dep+f.exc}}
/* dépense courante par jour attendue : MÉDIANE (demande de l'utilisateur, 01/12 : un mois exceptionnel ne doit pas tirer
   l'estimation) des dépenses courantes par jour de chacun des n (12) mois complets suivis avant (y, m) ; jours comptés
   depuis le début du suivi. Nombre pair de mois : moyenne des deux du milieu (médiane usuelle). */
function depJourHist(y,m,n=12){const M=moisPrecedents(y,m,n);if(!M.length)return null;
  const r=M.map(p=>{const fin=new Date(p.y,p.m+1,0).getDate(),d0=DEBUT_SUIVI&&DEBUT_SUIVI.slice(0,7)===`${p.y}-${pad(p.m+1)}`?+DEBUT_SUIVI.slice(8,10):1;
    return sum(deps(monthItems(p.y,p.m).filter(e=>perso(e)&&(!DEBUT_SUIVI||e.date>=DEBUT_SUIVI))))/(fin-d0+1)}).sort((a,b)=>a-b),k=r.length>>1;
  return {parJour:r.length%2?r[k]:(r[k-1]+r[k])/2,n:M.length}}
/* revenus courants d'un mois : MÉDIANE des revenus courants mensuels des mêmes n (12) mois suivis que depJourHist (version
   symétrique, demande de l'utilisateur, 01/12 : un mois exceptionnel, comme la prime d'octobre, pèse des deux côtés) */
function revMoisHist(y,m,n=12){const M=moisPrecedents(y,m,n);if(!M.length)return null;
  const r=M.map(p=>Object.values(revCourMois(p.y,p.m)).reduce((a,b)=>a+b,0)).sort((a,b)=>a-b),k=r.length>>1;
  return {mensuel:r.length%2?r[k]:(r[k-1]+r[k])/2,n:M.length}}
const nMois=n=>`médiane des ${n} dernier${n>1?'s':''} mois`;
function epargneMois(y,m,items,dep,isCur,el,days,nj=el){
  const E=entreesEpargne(items),rev=E.rev,o={rev,depTot:E.dep,te:rev>0?(rev-E.dep)/rev:null,tp:null,det:''};
  /* mois en cours, Y COMPRIS son dernier jour (30/11/2026 : « el<days » faisait disparaître le prévisionnel) */
  if(isCur){const A=revenuAttendu(y,m),recuCour=sumF(items.filter(perso),revCour),RH=revMoisHist(y,m),H=depJourHist(y,m),reste=Math.max(0,days-el);
    // revenus : la médiane des mois passés, ou ce qui est déjà reçu s'il la dépasse ; sans historique : revenu attendu
    const R=RH?Math.max(recuCour,RH.mensuel):A?A.total:recuCour,pj=H?H.parJour:dep/nj,depP=dep+pj*reste;
    /* revenus attendus pas encore tous tombés : le taux réel n'a pas de sens (« — » jusqu'à leur arrivée), le prévisionnel reste */
    if(A&&A.manque.length&&o.te!==null){o.te=null;o.attente=true}
    if(R>0){o.tp=(R-depP)/R;
      o.det=`Prévisionnel de fin de mois (courant seulement) : revenus courants ${fmt(R)} (${RH?(recuCour>RH.mensuel?`reçus ce mois, au-dessus de la ${nMois(RH.n)} (${fmt(RH.mensuel)})`:`${nMois(RH.n)} ; reçus à ce jour ${fmt(recuCour)}`):'revenus attendus'}) ; dépenses courantes ${fmt(depP)} = ${fmt(dep)} à ce jour${reste?` + ${fmt(pj)} par jour × ${reste} jour${reste>1?'s':''} restant${reste>1?'s':''} (${H?nMois(H.n):'rythme du mois'})`:' (dernier jour du mois)'} ${U()}.`}}
  return o;
}
function epargneAn(y,itemsI,dep){
  const E=entreesEpargne(itemsI),rev=E.rev,o={rev,depTot:E.dep,te:rev>0?(rev-E.dep)/rev:null,tp:null,det:''};
  if(y===now.getFullYear()){
    const d0=DEBUT_SUIVI&&DEBUT_SUIVI>`${y}-01-01`?DEBUT_SUIVI:`${y}-01-01`,js=d0<=today?nbJ(d0,today):0,jr=nbJ(today,`${y}-12-31`)-1;
    const mo=now.getMonth(),A=revenuAttendu(y,mo),RH=revMoisHist(y,mo),H=depJourHist(y,mo);
    if(js>0&&(RH||A)){const mr=11-mo,recuCour=sumF(itemsI.filter(perso),revCour),recuMois=Object.values(revCourMois(y,mo)).reduce((a,b)=>a+b,0),
        mens=RH?RH.mensuel:A.mensuel,ceMois=RH?Math.max(0,RH.mensuel-recuMois):A.manque.reduce((a,x)=>a+x.v,0),
        revP=recuCour+ceMois+mens*mr,pj=H?H.parJour:dep/js,depP=dep+pj*jr;
      if(revP>0){o.tp=(revP-depP)/revP;
        o.det=`Prévisionnel de fin d'année (courant seulement) : revenus courants ${fmt(revP)} (reçus ${fmt(recuCour)} + attendus ce mois ${fmt(ceMois)} + ${fmt(mens)} × ${mr} mois, ${RH?nMois(RH.n):'revenu habituel'}) ; dépenses courantes ${fmt(depP)} (${fmt(dep)} à ce jour + ${fmt(pj)} par jour × ${jr} jours restants, ${H?nMois(H.n):"rythme de l'année"}) ${U()}.`}}}
  return o;
}
function pcE(x){return fmt1(x*100)+'\u00a0%'}   // espace insécable : « 6,9 % » ne se coupe pas
// case « Taux d'épargne » : seuls les taux à l'écran (réel · prévisionnel en jaune), le détail dans la bulle
function caseEpargne(o,stat,sansRev){
  const reel=`<span${o.te!==null&&o.te<0?' style="color:var(--warn)"':''}${o.attente?' title="Taux réel affiché quand les revenus attendus du mois (salaire, prime…) seront tombés"':''}>${o.te===null?'—':pcE(o.te)}</span>`;
  if(o.tp!==null)return stat("Taux d'épargne",`${reel} · <span style="color:var(--jm)" title="${esc(o.det)}">${pcE(o.tp)}</span>`,`réel · <span style="color:var(--jm)">prévisionnel (courant)</span>`);
  return stat("Taux d'épargne",reel,o.rev>0?'entrées − dépenses (courantes et exceptionnelles)':sansRev);
}
// fonctions déclarées (et non const) : render() peut être appelé avant cette ligne pendant le chargement du script
function statEpargne(items,dep,isCur,el,days,stat,nj=el){return caseEpargne(epargneMois(cur.y,cur.m,items,dep,isCur,el,days,nj),stat,'pas encore d\'entrée ce mois')}
function statEpargneAn(itemsI,dep,stat){return caseEpargne(epargneAn(cur.y,itemsI,dep),stat,'pas d\'entrée notée')}
/* ---- icônes des indicateurs (2026-11-19) : une icône colorée devant le libellé de chaque case, choisie d'après le libellé.
   La couleur porte sur l'icône seulement (le chiffre reste en couleur de texte, sauf comparaison verte/rouge). ---- */
const statPertes=(F,stat)=>F.per?stat('Pertes',fmtM(F.per),`${U()} · sorties hors dépenses (vol, erreur de comptage…)`,false,'var(--warn)'):'';   // 31/12
const IC_STAT=[[/^Pertes/,'sortie','var(--warn)'],[/^En suspens/,'sablier','var(--jm)'],[/^Patrimoine net/,'patrimoine','var(--accent)'],[/^Comptes/,'banque','var(--viz1)'],[/^Disponible/,'finances','var(--viz1)'],
  [/^Biens acquis/,'house','var(--viz3)'],[/^Biens/,'house','var(--viz3)'],[/^On vous doit/,'main','var(--viz2)'],[/^Vous devez/,'sortie','var(--warn)'],[/^Mois d'autonomie/,'sablier','var(--ok)'],
  [/^Non saisi/,'question','var(--warn)'],[/^Intérêts attendus/,'tendance','var(--ok)'],[/^Épargne/,'cochon','var(--viz3)'],
  [/^(Dépenses|Travaux)/,'sortie','var(--jh)'],[/^(Entrées|Revenus)/,'sauve','var(--ok)'],[/^Moyenne par jour/,'mois','var(--accent)'],
  [/^(Moyenne mensuelle|Par mois de travaux)/,'annee','var(--accent)'],[/^Vs /,'tendance','var(--muted)'],[/^(Taux d'épargne|Mis de côté)/,'cochon','var(--viz3)'],
  [/^Jours sans dépense/,'calok','var(--ok)'],[/^(Plus grosse journée|Mois le plus cher)/,'pic','var(--jm)'],[/^Exceptionnel/,'etoile','var(--jm)'],
  [/^(Investi et prêté|Prêts)/,'main','var(--viz2)'],[/^Investissements/,'chantier','var(--viz2)'],[/^Solde/,'balance','var(--accent)'],
  [/^Carburant/,'pompe','var(--cv-carburant)'],[/^Entretien/,'cle','var(--cv-reparation)'],[/^Prix moyen du litre/,'tag','var(--cv-carburant)'],
  [/^Consommation/,'jauge','var(--accent)'],[/^Prochaine vidange/,'huile','var(--jm)'],[/^(Km parcourus|Heures de marche)/,'route','var(--viz1)'],
  [/^Coût/,'pieces','var(--viz2)'],[/^Poste principal/,'tag','var(--accent)'],[/^Part du terrain/,'house','var(--viz3)']];
/* Montants abrégés dans les cartes (2026-11-19) : 355 162 → 355 K, 1 282 962 → 1,28 M (3 chiffres significatifs), par
   défaut ; réglage par appareil (Données et réglages › Saisie, localStorage daftar-abrege) pour tout afficher. Ne touche
   que la valeur principale des cases (pas le journal, les tableaux, les sous-titres), et pas les km, heures, jours ni mois.
   Le montant complet reste dans la bulle (title). */
let ABREGE=lsGet('daftar-abrege')!=='0';
function abr(n){const a=Math.abs(n),sg=n<0?'−':'',[d,u]=a>=1e9?[1e9,' Md']:a>=1e6?[1e6,' M']:[1e3,' K'],q=a/d;
  return sg+q.toLocaleString('fr-FR',{maximumFractionDigits:q>=100?0:q>=10?1:2})+u}
const RE_NB=/([−+-]?)(\d{1,3}(?:[\u202f\u00a0 ]\d{3})+)(?![\d,])/g,SANS_ABR=/^(Km|Heures|Jours|Mois d'autonomie|Consommation|Biens acquis|Prochaine vidange)/;
function valAbr(l,v){if(!ABREGE||SANS_ABR.test(String(l).replace(/<[^>]*>/g,'')))return v;
  return String(v).replace(/(<[^>]*>)|([^<]+)/g,(m,tag,txt)=>tag?tag:txt.replace(RE_NB,(t,sg,ch)=>{const n=+ch.replace(/\D/g,'')*(sg==='−'||sg==='-'?-1:1);
    // abrégé à l'écran ; montant exact dans la bulle (souris) ET pour les lecteurs d'écran (un title n'est pas lu partout)
    return n>-1000&&n<1000?t:`<span title="${t.trim()}"><span aria-hidden="true">${sg==='+'?'+':''}${abr(n)}</span><span class="sr">${t.trim()}</span></span>`}))}
// même abrègement pour un montant isolé (barres des postes, cartes des biens) ; masqué → reste masqué
function fmtA(n){return valAbr('',fmtM(n))}
function sgnA(n){return valAbr('',sgnM(n))}
function lblIc(l){const t=String(l).replace(/<[^>]*>/g,''),x=IC_STAT.find(([re])=>re.test(t));
  return x?`<svg class="ic sic" style="color:${x[2]}" aria-hidden="true" focusable="false"><use href="#i-${x[1]}"/></svg>${l}`:l}
/* ---- indicateurs complémentaires (1.4.8, liste du 2026-11-17) ---- */
// dépenses courantes par jour, du jour d0 au jour d1 inclus (jours sans dépense = 0)
function depParJour(items,d0,d1){const m=new Map();if(!d0||d1<d0)return m;for(let d=d0;d<=d1;d=addJ(d,1))m.set(d,0);
  deps(items).forEach(e=>{if(m.has(e.date))m.set(e.date,m.get(e.date)+e.montant)});return m}
// jours sans dépense ; plus grosse journée et sa part de la période
function statsJours(items,d0,d1,total,stat,quand){
  const m=depParJour(items,d0,d1);if(!m.size)return null;
  const vides=[...m.values()].filter(v=>v===0).length;let jx='',vx=0;m.forEach((v,d)=>{if(v>vx){vx=v;jx=d}});
  return {vides:stat('Jours sans dépense',`${vides}`,`sur ${m.size} jours suivis`),gros:
    (vx?stat('Plus grosse journée',fmtM(vx),`${U()} · ${new Date(jx+'T12:00:00').toLocaleDateString('fr-FR',{day:'numeric',month:'long'})} · ${total?Math.round(vx/total*100):0} % ${quand}`):'')};
}
// Patrimoine : mois d'autonomie (comptes ÷ dépenses courantes mensuelles moyennes) ; écarts des soldes notés (opérations non saisies)
function statsPatrimoine(P,stat){
  // répartition du patrimoine (barre colorée : comptes, biens, ce qu'on vous doit) ; pourcentages cachés quand les montants le sont
  const tot=P.liq+P.biens+P.cre+P.sus,parts=[['s1','Comptes',P.liq],['s3','Biens',P.biens],['s2','On vous doit',P.cre],['s4','En suspens',P.sus]].filter(x=>x[2]>0);
  const barre=tot>0?`<div class="pcompo" style="grid-column:1/-1"><div class="segbar" role="img" aria-label="${esc(masque?'Répartition du patrimoine':'Répartition : '+parts.map(x=>`${x[1]} ${Math.round(x[2]/tot*100)} %`).join(', '))}">${parts.map(x=>{const q=x[2]/tot*100;return `<span class="${x[0]}" style="flex:${q}">${!masque&&q>=12?`${x[1]} ${Math.round(q)} %`:''}</span>`}).join('')}</div></div>`:'';
  // comptes : disponible (espèces, courants, cartes, mobile money) / épargne ; intérêts attendus sur un an (comptes rémunérés)
  const mes=MES().map(c=>({c,s:etatCompte(c).solde})),epa=mes.filter(x=>x.c.type==='epargne').reduce((a,x)=>a+x.s,0),dispo=P.liq-epa;
  const inter=mes.filter(x=>x.c.taux).reduce((a,x)=>a+x.s*(Math.pow(1+x.c.taux/100,12/(x.c.periode||12))-1),0);
  const plus=(epa?stat('Disponible',fmtM(dispo),`${U()} · espèces, comptes courants, cartes, mobile money`)+stat('Épargne',fmtM(epa),`${U()} · comptes épargne${P.liq>0?` · ${masque?'••':Math.round(epa/P.liq*100)} % des comptes`:''}`):'')+
    (inter>0?stat('Intérêts attendus',fmtM(inter),`${U()} sur un an, au taux de vos comptes rémunérés`):'');
  const d0=DEBUT_SUIVI||debutSuivi(),js=d0<=today?nbJ(d0,today):0,depS=sum(deps(allP().filter(e=>e.date>=d0&&e.date<=today))),mens=js?depS/js*30.44:0;
  let neg=0,pos=0;MES().forEach(c=>etatCompte(c).ecarts.forEach(h=>{if(!d0||h.date>=d0){if(h.ecartF<0)neg-=h.ecartF;else pos+=h.ecartF}}));
  return barre+plus+(mens>0?stat("Mois d'autonomie",masque?'•••':fmt1(P.liq/mens),`mois · comptes ÷ dépenses courantes moyennes (${fmtM(mens)} ${U()} par mois)`):'')+
    (neg||pos?stat('Non saisi (soldes notés)',fmtM(neg),`${U()} de sorties manquantes${pos?` · ${fmtM(pos)} d'entrées manquantes`:''}, d'après les écarts des soldes notés`):'');
}
function medianeJours(items,n,j0=1){
  const k=n-j0+1;if(k<1)return null;const j=new Array(k).fill(0);
  deps(items).forEach(e=>{const d=+e.date.slice(8,10);if(d>=j0&&d<=n)j[d-j0]+=e.montant});
  j.sort((a,b)=>a-b);return k%2?j[(k-1)/2]:(j[k/2-1]+j[k/2])/2;
}
/* Dépenses par semaine (2026-11-19) : 4 semaines (1–7, 8–14, 15–21, 22–fin du mois), barres horizontales */
function semaines(items,days,jour){
  const w=[0,0,0,0];deps(items).forEach(e=>{const d=+e.date.slice(8,10);w[Math.min(3,Math.floor((d-1)/7))]+=e.montant});
  const wl=['1–7','8–14','15–21',`22–${days}`],wm=Math.max(1,...w),sc=jour?Math.min(3,Math.floor((jour-1)/7)):-1;
  return `<div class="stat semaine"><span class="label">Dépenses par semaine</span><div class="hsem">`+
    w.map((v,i)=>`<div class="hs${i===sc?' now':''}" title="Du ${wl[i].replace('–',' au ')} : ${fmtM(v)} ${U()}"><span class="d">${wl[i]}</span><span class="tr"><span class="col" style="width:${v?Math.max(1,v/wm*100):0}%"></span></span><span class="v">${v?fmtA(v):'–'}</span></div>`).join('')+'</div></div>';
}
/* Niveau de dépense d'une journée (dépenses courantes), règle choisie par l'utilisateur le 2026-11-13 : on prend la
   journée la moins chère et la plus chère depuis le début du suivi (jours avec dépense), et on partage cet écart en
   trois tranches égales. Vert : tranche du bas ; jaune : tranche du milieu (elle contient le milieu (min+max)/2) ;
   rouge : tranche du haut. Le niveau est aussi écrit (bas, moyen, élevé). */
function seuilsJour(){
  const j=periodeJours(debutSuivi(),today).filter(v=>v>0);if(j.length<5)return null;
  const mn=Math.min(...j),mx=Math.max(...j),t=(mx-mn)/3;if(!(t>0))return null;
  return {min:mn,max:mx,bas:mn+t,haut:mn+2*t,milieu:(mn+mx)/2,n:j.length};
}
const niveauJour=(v,S)=>v<=S.bas?{cls:'bas',l:'bas'}:v<=S.haut?{cls:'moy',l:'moyen'}:{cls:'haut',l:'élevé'};
/* montant dans la devise du compte, rappelé dans l'étiquette d'une ligne (revue du 05/12) */
function opTag(e){const t=opTag0(e),d=e.montant_devise&&enDevise(e.compte)?fmtDev(e.montant_devise,devCpt(e.compte)):'',v=e.montant_vers&&enDevise(e.vers)?fmtDev(e.montant_vers,devCpt(e.vers))+' reçus':'';
  return t+(d||v?` · <span class="nat">${esc([d,v].filter(Boolean).join(' · '))}</span>`:'')}
const tagSusp=e=>e.suspens?` · <span class="nat">régularise${(x=>x?' : '+esc(x.libelle):' une somme en suspens')(all.find(y=>y.id===e.suspens))}</span>`:'';   // 31/12
function opTag0(e){
  const cn=dotCpt(e.compte)+esc(nomCpt(e.compte));
  const progTag=e.prog?' · <span class="nat" title="opération programmée">programmée</span>':'';
  const evTag=progTag+(e.evenement?` · <span class="nat exc">★ ${esc((EVT[e.evenement]||{}).nom||e.evenement)}</span>`:'');
  switch(e.nature){
    case 'depense':{const p=CAT[e.categorie]||CAT.autre,po=pourDe(e);return `<span class="dot" aria-hidden="true" style="background:${color(p.id)}"></span>${esc(p.label)}${po.length&&(e.pour||[]).length?` · <span class="nat">pour ${esc(po.length===1&&po[0]==='moi'?'moi':libellePour(po))}</span>`:''}${e.compte!=='especes'?` · ${cn}`:''}${e.dette?(x=>` · <span class="nat">paie la dette${x?' : '+esc(x.personne):''}</span>`)(all.find(y=>y.id===e.dette)):''}${tagSusp(e)}${evTag}`}
    case 'revenu':{const r=REV[catRev(e)]||{label:'',courant:true};return `<span class="nat in">Revenu</span> · ${esc(r.label)}${!r.courant&&!e.evenement?' <span class="nat exc">ponctuel</span>':''}${partPonct(e)?` · <span class="nat exc">dont ${fmt(partPonct(e))} ${U()} ${esc(((REV[e.cat_ponctuel]||{label:'autre revenu'}).label).toLowerCase())} (ponctuel)</span>`:''}${e.mois?` · <span class="nat exc">revenu de ${esc(new Date(+e.mois.slice(0,4),+e.mois.slice(5)-1,1).toLocaleDateString('fr-FR',{month:'long',year:'numeric'}))}</span>`:''} · ${cn}${tagSusp(e)}${evTag}`}
    case 'virement':return `<span class="nat">Virement</span> · ${cn} → ${dotCpt(e.vers)}${esc(nomCpt(e.vers))}${tagSusp(e)}`;
    case 'pret':return `<span class="nat out">Prêt</span> · ${esc(e.personne)} · ${cn}${e.echeance?` · échéance ${dmy(e.echeance)}`:''}`;
    case 'remboursement':return `<span class="nat in">Remboursement</span> · ${esc(e.personne)} · ${cn}`;
    case 'investissement':return `<span class="nat inv">Investissement</span>${BIEN[e.bien]?' · '+esc(BIEN[e.bien].nom):''}${e.evenement?` · <span class="nat">★ ${esc((EVT[e.evenement]||{}).nom||e.evenement)}</span>`:''}${tagMat(e)?' · '+esc(tagMat(e)):''} · ${cn}`;   // 28/12 : projet sans bien
    case 'cession':return `<span class="nat in">Vente d'un bien</span> · ${esc((BIEN[e.bien]||{}).nom||'')} · ${cn}`;
    case 'dette':return `<span class="nat out">Dette</span> · ${esc(e.personne)}${e.recu?` · emprunt reçu sur ${cn}`:` · à payer${CAT[e.categorie]?' ('+esc(CAT[e.categorie].label)+')':''}`}${e.echeance?` · échéance ${dmy(e.echeance)}`:''}`;
    case 'perte':return `<span class="nat out">Perte</span> · ${esc(motifNom(e.motif))} · ${cn}${tagSusp(e)}`;
    case 'suspens':return `<span class="nat exc">En suspens</span> · ${e.attendu?`attendu sur ${cn}`:`débité de ${cn}`}`;
    case 'regularisation':return `<span class="nat">Régularisation</span> · ${e.attendu?'somme attendue, annulée':`rendu sur ${cn}`}${tagSusp(e)}`;
    case 'paiement':{const x=all.find(y=>y.id===e.dette);return `<span class="nat">Emprunt remboursé</span>${x?' · '+esc(x.personne):''} · ${cn}`}
  }
  return '';
}

/* ---------- vue patrimoine ---------- */
let releveOuvert=null, estimOuvert=null;
/* relevé noté à corriger (2026-12-01, demande de l'utilisateur) : « Modifier » d'une ligne des relevés rouvre le formulaire
   pré-rempli ; même date = le relevé est remplacé, son heure gardée. Corrections : dans l'historique du compte (04/12). */
let releveModif=null;
function renderComptes(){
  let tot=0;
  const parts=MES().map(c=>({c,v:Math.max(0,etatCompte(c).solde)})).filter(x=>x.v>0),tp=parts.reduce((a,x)=>a+x.v,0);
  const repart=tp?`<div class="stack" role="img" aria-label="Répartition des soldes">${parts.map(x=>`<span style="flex:${x.v};background:${coulCpt(x.c.id)}" title="${esc(x.c.nom)} : ${fmtM(x.v)} ${U()} (${part(x.v/tp*100)} %)"></span>`).join('')}</div>
    <div class="legend">${parts.map(x=>`<button type="button" class="linkbtn" data-f="c:${x.c.id}">${dotCpt(x.c.id)}${esc(x.c.nom)} <span class="muted">${part(x.v/tp*100)} %</span></button>`).join('')}</div>`:'';
  const tiers=TIERS();
  $('comptesList').innerHTML=repart+COMPTES.filter(c=>c.type!=='tiers').concat(tiers).map((c,i,l)=>{const s=etatCompte(c);if(c.type!=='tiers')tot+=s.solde;const L=s.last;
    const ent=c.type==='tiers'&&c===tiers[0]?`<div class="acct tot"><b>Total des comptes</b><span class="acct-s num">${fmtM(tot)}</span></div>
      <h3 class="sub" style="margin-top:14px">Comptes gérés pour des tiers</h3><p class="hint">Gardés à part : ils ne comptent ni dans vos comptes ni dans vos dépenses. Un solde négatif est de l'argent que vous avez avancé : compté comme dette, il entre dans « On vous doit » ; en sourdine, il reste dans le compte sans entrer dans votre patrimoine.</p>`:'';
    const tit=c.type==='tiers'?`<span class="tag">${c.morale?'Personne morale':'Personne'} · ${esc(c.titulaire||c.nom)}</span>`:`<span class="tag">${TYPES_CPT[c.type]||''}</span>`;
    const ec=s.ecarts.length?`<span class="warn">${s.ecarts.length} écart${s.ecarts.length>1?'s':''} entre relevés</span>`:'';
    const interet=c.taux?`<span class="hint">Intérêts : ${fmt1(c.taux)} % tous les ${c.periode||12} mois, soit environ ${fmtM(s.solde*c.taux/100)} ${U()} par période au solde actuel</span>`:'';
    // compte en devise (04/12) : solde, relevés et écarts dans sa devise ; équivalent en francs CFA au taux actuel
    const ED=s.dev!=='XAF',mD=v=>ED?(masquer()?MASQUE:fmtDev(v,s.dev)):fmtM(v),mDs=v=>ED?(masquer()?MASQUE:(v>0?'+':v<0?'−':'')+fmtDev(Math.abs(v),s.dev)):sgnM(v),uD=ED?'':' '+U();
    return ent+`<div class="acct" style="--cc:${coulCpt(c.id)}">
      <div class="acct-h">${dotCpt(c.id)}<button type="button" class="linkbtn" data-f="c:${c.id}"><b>${esc(c.nom)}</b></button>${tit}<span class="acct-s num${s.solde<0?' warn':''}">${ED?`${mD(s.soldeDev)} <span class="hint">≈ ${fmtM(s.solde)} ${U()}</span>`:fmtM(s.solde)}</span></div>
      ${ED?(()=>{const mj=devInfo(s.dev).maj,vieux=!mj||nbJ(mj,today)>31;return `<p class="hint${vieux?' warn':''}" style="margin:0">Taux ${s.dev} : ${String(s.taux).replace('.',',')} FCFA${mj?` du ${dmy(mj)}`:''}${vieux?' · à mettre à jour (menu ≡ › Parités)':''}</p>`})():''}
      ${c.type==='tiers'&&s.solde<0?`<div class="row" style="gap:4px 10px"><span class="hint">Avance de ${fmtM(-s.solde)} ${U()} : ${c.sourdine?'<b>en sourdine</b>, non comptée dans votre patrimoine':'<b>comptée comme dette</b> (« On vous doit »)'}</span><button type="button" class="linkbtn" data-sourd="${c.id}">${c.sourdine?'Compter comme dette':'Mettre en sourdine'}</button></div>`:''}
      <div class="acct-d"><span class="hint">${L?`Relevé du ${dmy(L.date)}${heureRel(L)?` à ${heureRel(L)}`:''} : ${mD(L.solde)}${uD}${s.n?` · ${s.n} opération${s.n>1?'s':''} depuis`:''}`:'Aucun relevé : solde calculé depuis zéro'}</span>${ec}${interet}</div>
      <div class="row"><button type="button" class="btn ghost small" data-rel="${c.id}">Noter le solde</button><button type="button" class="btn ghost small" data-hist="${c.id}">${icn('i-horloge')}<span>Historique${s.hist.length?` · ${s.hist.length} relevé${s.hist.length>1?'s':''}`:''}</span></button></div>
      ${releveOuvert===c.id?`<div class="row relform">${releveModif?`<span class="hint" style="flex-basis:100%">Correction du relevé du ${dmy(releveModif.date)} (noté ${mD(releveModif.solde)}${uD}) :</span>`:''}<input type="date" id="relD" value="${releveModif?releveModif.date:today}" aria-label="Date du relevé"><input type="text" inputmode="decimal" id="relV" value="${releveModif?(ED?String(releveModif.solde).replace('.',','):versSaisie(releveModif.solde)):''}" placeholder="solde ${ED?'en '+esc(s.dev):U_SAISIE()}" data-dev="${ED?esc(s.dev):''}" aria-label="Solde ${U_SAISIE()}" aria-describedby="relH" style="max-width:11em"><span class="hint" id="relH"></span><button type="button" class="btn small" data-relok="${c.id}">Enregistrer</button><button type="button" class="btn ghost small" data-relno>Annuler</button></div>`:''}
    </div>`}).join('')+(tiers.length?'':`<div class="acct tot"><b>Total des comptes</b><span class="acct-s num">${fmtM(tot)}</span></div>`);
  const v=$('relV');if(v){v.focus();v.oninput=()=>{const d=v.dataset.dev,m=soldeSaisi(v.value,d);$('relH').textContent=!isFinite(m)?'':d?`≈ ${fmtC(Math.round(m*(devInfo(d).taux||1)))} FCFA au taux actuel`:`= ${fmtC(m)} FCFA`}}
}
/* solde noté : en francs CFA (milliers possibles) ou, pour un compte en devise, dans sa devise avec 2 décimales */
/* Historique d'un compte (04/12, demande de l'utilisateur) : écran à part (bouton « Historique » de la carte du compte,
   « Retour » ou le bouton retour du téléphone ramène aux comptes). Opérations ET soldes notés, du plus récent au plus
   ancien, avec le solde après chaque ligne (dans la devise du compte) ; un solde noté montre l'attendu et l'écart.
   Une opération se modifie ou se supprime comme dans le journal ; un solde noté se corrige (date, montant) ou se supprime. */
let histShown=100,histModif=null;
// heure d'un solde noté (24/12, demande de l'utilisateur : attribuer ou afficher l'heure du relevé) : enregistrée en ISO UTC
// (« 2026-12-24T14:09:16Z »), affichée et saisie en heure locale (HH:MM) ; '' = sans heure
function heureRel(r){if(!r||!r.heure)return '';const d=new Date(r.heure);return isNaN(d)?'':hms(d).slice(0,5)}
function heureSaisie(date,hhmm){if(!hhmm)return '';if(!/^\d{2}:\d{2}(:\d{2})?$/.test(hhmm))return null;const d=new Date(date+'T'+(hhmm.length===5?hhmm+':00':hhmm));
  return isNaN(d)?null:d.toISOString().slice(0,19)+'Z'}
function ouvrirHistCompte(id){navEtape(()=>{view='patrimoine';carteCredit=null;carteCompte=id;histShown=100;histModif=null;render()});window.scrollTo({top:0,behavior:'instant'})}
// « Retour » : toujours vers les comptes (après une modification, l'étape précédente de l'historique serait le formulaire)
function fermerHistCompte(){if(history.state&&history.state.h)history.back();else{navEtape(()=>{carteCompte=null;render()});window.scrollTo({top:0,behavior:'instant'})}}
function lignesHistCompte(c){
  const s=etatCompte(c),rel=s.hist,clef=e=>e.date+'|'+(e.cree||''),L=[];
  for(const e of all)if(effetD(e,c.id)!==0)L.push({k:clef(e),op:e});
  for(const h of rel)L.push({k:h.date+'|'+(h.heure||'~'),rel:h});   // sans heure : le solde du jour inclut toutes ses opérations
  L.sort((a,b)=>a.k<b.k?-1:a.k>b.k?1:0);
  let solde=rel.length?null:0;const r2=v=>s.dev==='XAF'?v:Math.round(v*100)/100;
  for(const x of L){if(x.rel)solde=x.rel.solde;else{x.eff=effetD(x.op,c.id);if(solde!==null)solde=r2(solde+x.eff)}x.apres=solde}
  return {s,L:L.reverse()}}
function renderHistCompte(){
  const c=CPT[carteCompte];if(!c){$('cptHistTitre').textContent='Compte introuvable';$('cptHistList').innerHTML='';return}
  const {s,L}=lignesHistCompte(c),ED=s.dev!=='XAF',mD=v=>v===null?'–':ED?fmtDev(v,s.dev):fmt(v),mDs=v=>(v>0?'+':v<0?'−':'')+(ED?fmtDev(Math.abs(v),s.dev):fmt(Math.abs(v)));
  $('cptHistTitre').innerHTML=`${dotCpt(c.id)}${esc(c.nom)}`;
  const nOps=L.filter(x=>x.op).length,nRel=L.length-nOps;
  $('cptHistResume').innerHTML=`<p class="hint">Solde actuel <b class="num">${mD(s.soldeDev)}</b>${ED?` (≈ ${fmtM(s.solde)} ${U()})`:` ${U()}`} · ${nOps} opération${nOps>1?'s':''} · ${nRel} solde${nRel>1?'s':''} noté${nRel>1?'s':''}${s.ecarts.length?` · <span class="warn">${s.ecarts.length} écart${s.ecarts.length>1?'s':''}</span>`:''}</p>
    <div class="row"><button type="button" class="btn small" data-hrel="1">Noter le solde</button><button type="button" class="btn ghost small" data-f="c:${c.id}">Voir au journal</button></div>
    ${histModif&&histModif.nouveau?formRelHist(c,histModif,ED):''}
    <figure class="hcourbe"><figcaption><b>Évolution du solde</b><span class="seg hper" role="group" aria-label="Période">${[['3','3 mois'],['12','12 mois'],['0','Tout']].map(([k,l])=>`<button type="button" data-hper="${k}" aria-pressed="${histPer===k}">${l}</button>`).join('')}</span></figcaption>
      <div class="hplot"></div><p class="hint hleg"><i class="hpt" aria-hidden="true"></i> solde noté <i class="hpt ecart" aria-hidden="true"></i> solde noté avec écart</p></figure>`;
  let html='',jour=null;
  for(const x of L.slice(0,histShown)){
    if(x.op?x.op.date!==jour:x.rel.date!==jour){jour=x.op?x.op.date:x.rel.date;html+=`<div class="dayhead"><strong>${new Date(jour+'T12:00:00').toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long',year:'numeric'})}</strong></div>`}
    if(x.rel){const h=x.rel,ed=histModif&&!histModif.nouveau&&histModif.date===h.date;
      html+=`<div class="hrel${h.ecart?' ecart':''}"><div class="hrel-t"><span class="tagc">Solde noté${heureRel(h)?` à ${heureRel(h)}`:''}</span> <b class="num">${mD(h.solde)}</b>${heureRel(h)?'':' <span class="hint">sans heure : compté après toutes les opérations du jour</span>'}${h.attendu!==null?` <span class="hint">attendu ${mD(h.attendu)}${h.ecart?` · <span class="warn">écart ${mDs(h.ecart)}</span>`:' · aucun écart'}</span>`:' <span class="hint">premier solde noté</span>'}</div>
        <div class="hrel-a"><button type="button" class="btn ghost small" data-hrmod="${h.date}">Modifier</button><button type="button" class="btn ghost small" data-hrdel="${h.date}" aria-label="Supprimer le solde noté du ${dmy(h.date)}">✕</button></div>
        ${ed?formRelHist(c,histModif,ED):''}</div>`}
    else{const e=x.op,v=x.eff;
      html+=`<div class="item${editId===e.id?' editing':''}" data-id="${e.id}"><button type="button" class="lib"><span class="sr">Modifier : </span><span>${esc(e.libelle)}</span><span class="tag">${opTag(e)}${e.remarque?` · ${esc(e.remarque)}`:''}${tagHeure(e)}</span></button>${boutonCredit(e)}<span class="amt${v>0?' in':''}">${mDs(v)}<span class="hapres hint">${x.apres===null?'':'solde '+mD(x.apres)}</span></span><button type="button" class="del" data-del="${e.id}" aria-label="Supprimer ${esc(e.libelle)}">✕</button></div>`}}
  $('cptHistList').innerHTML=html||'<div class="empty">Aucune opération ni solde noté sur ce compte.</div>';
  $('cptHistPlus').hidden=L.length<=histShown;$('cptHistPlus').textContent=`Afficher plus (${L.length-histShown} lignes)`;
  const v=$('hrV');if(v)v.oninput=()=>{const m=soldeSaisi(v.value,ED?s.dev:'');$('hrH').textContent=!isFinite(m)?'':ED?`≈ ${fmtC(Math.round(m*s.taux))} FCFA`:`= ${fmtC(m)} FCFA`};
  dessinerSoldeCompte(c,s,L);
  $('cptHistTitre').focus({preventScroll:true})}
/* Évolution du solde d'un compte (04/12, demande de l'utilisateur) : courbe en escalier (le solde ne change qu'aux
   opérations), dans la devise du compte ; points = soldes notés (cerclés d'alerte s'il y a un écart) ; réticule et bulle
   au survol, flèches au clavier ; période 3 mois, 12 mois ou tout. Une seule série : pas de légende de couleurs. */
let histPer='12';
function dessinerSoldeCompte(c,s,L){
  const box=document.querySelector('#cptHistResume .hplot');if(!box)return;
  const ED=s.dev!=='XAF',val=v=>ED?v:v/DEV.taux,txt=v=>ED?fmtDev(v,s.dev):`${fmt(v)} ${U()}`;
  // solde en fin de chaque jour (dernière ligne du jour), du plus ancien au plus récent ; avant le 1er solde noté : inconnu
  const jours=new Map();for(const x of L.slice().reverse()){if(x.apres===null)continue;const d=x.op?x.op.date:x.rel.date,j=jours.get(d)||{d,v:0,rel:null};j.v=x.apres;if(x.rel)j.rel=x.rel;jours.set(d,j)}
  let P=[...jours.values()];if(!P.length){box.innerHTML='<div class="empty">Pas encore de solde connu : notez un solde pour suivre son évolution.</div>';return}
  const fin=today>P[P.length-1].d?today:P[P.length-1].d,deb=histPer==='0'?P[0].d:addJ(fin,-Math.round(+histPer*30.44));
  const avant=P.filter(p=>p.d<deb).pop();P=P.filter(p=>p.d>=deb);if(avant)P.unshift({d:deb,v:avant.v,rel:null,report:true});
  if(!P.length){box.innerHTML='<div class="empty">Aucun mouvement sur cette période.</div>';return}
  const w=Math.max(260,box.clientWidth||600),h=200,pl=PAD.l+6,pr=14,pt=12,pb=26,ih=h-pt-pb,t0=Date.parse(P[0].d),t1=Math.max(t0+864e5,Date.parse(fin));
  let mn=Math.min(0,...P.map(p=>val(p.v))),mx=Math.max(0,...P.map(p=>val(p.v)));if(mx===mn)mx=mn+1;
  const pas=(()=>{const r=(mx-mn)/4,q=Math.pow(10,Math.floor(Math.log10(r))),k=r/q;return (k<=1?1:k<=2?2:k<=2.5?2.5:k<=5?5:10)*q})();
  mn=Math.floor(mn/pas)*pas;mx=Math.ceil(mx/pas)*pas;const tk=[];for(let v=mn;v<=mx+pas/2;v+=pas)tk.push(+v.toFixed(10));
  const X=d=>pl+(Date.parse(d)-t0)/(t1-t0)*(w-pl-pr),Y=v=>pt+ih-(val(v)-mn)/(mx-mn)*ih,Yd=v=>pt+ih-(v-mn)/(mx-mn)*ih;
  const axe=v=>ED?(Math.abs(v)>=1e4?Math.round(v/1e3).toLocaleString('fr-FR')+' k':v.toLocaleString('fr-FR',{maximumFractionDigits:2})):fmtAxe(v);
  let g=tk.map(v=>`<line class="grid" x1="${pl}" x2="${w-pr}" y1="${Yd(v).toFixed(1)}" y2="${Yd(v).toFixed(1)}"/><text class="axe" x="${pl-6}" y="${(Yd(v)+4).toFixed(1)}" text-anchor="end">${esc(axe(v))}</text>`).join('');
  if(mn<0)g+=`<line class="base" x1="${pl}" x2="${w-pr}" y1="${Yd(0).toFixed(1)}" y2="${Yd(0).toFixed(1)}"/>`;
  [P[0].d,fin].forEach((d,i)=>{g+=`<text class="axe" x="${i?w-pr:pl}" y="${h-8}" text-anchor="${i?'end':'start'}">${dmy(d)}</text>`});
  // escalier : horizontal jusqu'au jour suivant, puis vertical ; prolongé jusqu'à aujourd'hui
  let dpath=`M${X(P[0].d).toFixed(1)},${Y(P[0].v).toFixed(1)}`;for(let i=1;i<P.length;i++)dpath+=`H${X(P[i].d).toFixed(1)}V${Y(P[i].v).toFixed(1)}`;dpath+=`H${X(fin).toFixed(1)}`;
  g+=`<path class="hsolde" d="${dpath}"/>`;
  P.forEach(p=>{if(p.rel)g+=`<circle class="hpt${p.rel.ecart?' ecart':''}" cx="${X(p.d).toFixed(1)}" cy="${Y(p.v).toFixed(1)}" r="4.5"/>`});
  const der=P[P.length-1];g+=`<text class="val" x="${(w-pr).toFixed(1)}" y="${(Y(der.v)-7).toFixed(1)}" text-anchor="end">${esc(txt(der.v))}</text>`;
  g+=`<line class="cross" x1="0" x2="0" y1="${pt}" y2="${pt+ih}" visibility="hidden"/><rect class="hit ov" tabindex="0" role="img" aria-label="${esc(`Évolution du solde de ${c.nom} du ${dmy(P[0].d)} au ${dmy(fin)} : de ${txt(P[0].v)} à ${txt(der.v)}, plus bas ${txt(Math.min(...P.map(p=>p.v)))}, plus haut ${txt(Math.max(...P.map(p=>p.v)))}. Flèches gauche et droite pour parcourir.`)}" x="${pl}" y="${pt}" width="${w-pl-pr}" height="${ih}"/>`;
  box.innerHTML=`<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${g}</svg>`;
  const ov=box.querySelector('.ov'),cr=box.querySelector('.cross');let k=P.length-1;
  const montrer=(i,cx,cy)=>{k=Math.max(0,Math.min(P.length-1,i));const p=P[k],x=X(p.d);cr.setAttribute('x1',x);cr.setAttribute('x2',x);cr.setAttribute('visibility','visible');
    const l=[{val:txt(p.v),lab:p.report?'solde reporté':'solde en fin de journée'}];
    if(p.rel){l.push({val:txt(p.rel.solde),lab:'noté'});if(p.rel.attendu!==null)l.push({val:p.rel.ecart?txt(p.rel.ecart):'aucun',lab:p.rel.ecart?'écart avec l\'attendu':'écart'})}
    const r=ov.getBoundingClientRect();montrerTip(cx??r.left+(x-pl),cy??r.top+20,new Date(p.d+'T12:00:00').toLocaleDateString('fr-FR',{weekday:'short',day:'numeric',month:'long',year:'numeric'}),l)};
  const proche=cx=>{const r=ov.getBoundingClientRect(),t=t0+(cx-r.left)/r.width*(t1-t0);let i=0;for(let j=0;j<P.length;j++)if(Date.parse(P[j].d)<=t)i=j;return i};
  ov.addEventListener('pointermove',ev=>montrer(proche(ev.clientX),ev.clientX,ev.clientY));
  ov.addEventListener('pointerleave',()=>{cr.setAttribute('visibility','hidden');cacherTip()});
  ov.addEventListener('focus',()=>setTimeout(()=>{if(document.activeElement===ov)montrer(k)},60));ov.addEventListener('blur',()=>{cr.setAttribute('visibility','hidden');cacherTip()});
  ov.addEventListener('keydown',ev=>{const d={ArrowRight:1,ArrowLeft:-1}[ev.key];if(d){ev.preventDefault();montrer(k+d)}})}
function formRelHist(c,m,ED){return `<div class="row relform hrelform"><label class="bChamp"><span class="bLab">Date</span><input type="date" id="hrD" value="${m.date||today}" max="${today}"></label>
  <label class="bChamp"><span class="bLab">Heure (facultatif)</span><input type="time" step="60" id="hrT" value="${m.nouveau?(m.date===today?hms(new Date()).slice(0,5):''):heureRel(m)}" aria-describedby="hrTH"></label>
  <label class="bChamp"><span class="bLab">Solde ${ED?'en '+esc(c.devise):U_SAISIE()}</span><input type="text" inputmode="decimal" id="hrV" value="${m.solde===undefined?'':ED?String(m.solde).replace('.',','):versSaisie(m.solde)}" aria-describedby="hrH"></label>
  <span class="hint" id="hrTH" style="flex-basis:100%">Heure où le solde a été constaté : les opérations du même jour notées plus tard comptent après lui. Sans heure, il compte après toutes les opérations du jour.</span>
  <span class="hint" id="hrH"></span><span class="row" style="gap:6px"><button type="button" class="btn small" data-hok="1">Enregistrer</button><button type="button" class="btn ghost small" data-hno="1">Annuler</button></span></div>`}
$('cptHistRetour').onclick=fermerHistCompte;
$('cptHistPlus').onclick=()=>{histShown+=200;renderHistCompte()};
$('cptHistList').addEventListener('click',ev=>clicJournal(ev));   // clicJournal est dans saisie.js, chargé après
$('cptHistPanel').addEventListener('click',async ev=>{const b=ev.target.closest('button');if(!b)return;const c=CPT[carteCompte];if(!c)return;
  if(b.dataset.hper){histPer=b.dataset.hper;renderHistCompte();return}
  if(b.dataset.hrel){histModif={nouveau:true,date:today};renderHistCompte();$('hrV').focus();return}
  if(b.dataset.hrmod){const r=(c.releves||[]).find(x=>x.date===b.dataset.hrmod);if(!r)return;histModif={date:r.date,solde:r.solde,heure:r.heure||'',orig:r.date};renderHistCompte();$('hrV').select();return}
  if(b.dataset.hno){histModif=null;renderHistCompte();return}
  if(b.dataset.hrdel){if(!b.classList.contains('armed')){b.classList.add('armed');b.textContent='Supprimer ?';return}
    b.disabled=true;try{await api.releve(c.id,b.dataset.hrdel,null);histModif=null;await charger()}catch(e){status(e.message,true);b.disabled=false}return}
  if(b.dataset.hok){const date=$('hrD').value,solde=soldeSaisi($('hrV').value,c.devise||'');
    if(!date||!isFinite(solde)){$('hrH').textContent='Date et solde requis.';return}if(date>today){$('hrH').textContent='La date ne peut pas être dans le futur.';return}
    const m=histModif,garde=heureSaisie(date,$('hrT').value);if(garde===null){$('hrH').textContent='Heure invalide.';return}b.disabled=true;
    // heure : celle du champ (pré-rempli avec l'heure d'origine) ; date changée = l'ancien solde noté est retiré
    try{await api.releve(c.id,date,solde,garde);if(m&&m.orig&&m.orig!==date)await api.releve(c.id,m.orig,null);histModif=null;await charger()}
    catch(e){$('hrH').textContent=e.message;b.disabled=false}}});
function soldeSaisi(t,dev){if(!dev)return montantSaisi(t,true);const v=num(String(t).replace('−','-'));return isFinite(v)?Math.round(v*100)/100:NaN}
function renderBiens(){
  if(!BIENS.length){$('biensList').innerHTML='<div class="empty">Aucun bien. Ajoutez-en dans l\'onglet « Comptes et biens ».</div>';return}
  $('biensList').innerHTML=BIENS.map(b=>{const s=etatBien(b);const act=b.type==='actif';
    const val=s.V!==null?`${fmtA(s.V)} <span class="hint">(estimée le ${dmy(s.est.date)})</span>`:`${fmtA(s.cout)} <span class="hint">(coût de revient, faute d'estimation)</span>`;
    const pv=s.V!==null?`<div class="kv"><span>${s.pv>=0?'Plus-value':'Moins-value'}</span><b style="color:${s.pv>=0?'var(--ok)':'var(--warn)'}">${sgnA(s.pv)} (${s.cout?pct(s.pv/s.cout):'–'})</b></div>`:'';
    const tx=s.taux!==null?`<div class="kv"><span>${s.taux>=0?'Appréciation':'Dépréciation'} annuelle moyenne</span><b style="color:${s.taux>=0?'var(--ok)':'var(--warn)'}">${pct(s.taux)} par an</b></div>${(s.taux>=0)!==act?`<span class="hint">${act?'Ce bien actif perd de la valeur.':'Ce bien passif prend de la valeur.'}</span>`:''}`:'';
    return `<div class="card">
      <div class="acct-h"><b>${icnB(iconeBien(b),'bico')} ${esc(b.nom)}</b><span class="tag">${b.sorte?esc(b.sorte)+' · ':''}${act?'Actif · prend de la valeur':'Passif · perd de la valeur'}</span></div>
      <div class="hubacts bienacts" style="margin:4px 0 8px">${actionsBien(b)}</div>
      ${b.vente?'':(h=>h?`<h3 class="csous">${icn('i-chantier')}Projets en cours</h3>${h}`:'')(pjCartes(b,true))}
      ${b.lieu||b.reference||b.vendeur||b.note?`<p class="hint bdesc">${[b.lieu,b.reference?'réf. '+b.reference:'',b.vendeur?'acheté auprès de '+b.vendeur:''].filter(Boolean).map(esc).join(' · ')}${b.note?`${b.lieu||b.reference||b.vendeur?'<br>':''}${esc(b.note)}`:''}</p>`:''}
      <div class="kv"><span>Acheté${b.date_achat?` le ${dmy(b.date_achat)}`:''}${s.achatNote?` <span class="hint">· noté au journal${b.tranches?(r=>r>0?`, reste à payer ${fmtC(r)}`:', payé')(etatAchat(b).reste):''}</span>`:''}</span><b>${fmtA(s.prix)}</b></div>
      <div class="kv"><button type="button" class="linkbtn" data-f="b:${b.id}">Investissements (${s.nInv})</button><b>${fmtA(s.I)}</b></div>
      <div class="kv"><span>Coût de revient</span><b>${fmtA(s.cout)}</b></div>
      ${s.vente?`<div class="kv"><span>Vendu le ${dmy(b.vente.date)}${b.vente.acheteur?` à ${esc(b.vente.acheteur)}`:''}</span><b>${fmtA(b.vente.prix)}</b></div>
      <div class="kv"><span>${s.vente.pv>=0?'Gain (plus-value)':'Perte (moins-value)'}</span><b style="color:${s.vente.pv>=0?'var(--ok)':'var(--warn)'}">${sgnA(s.vente.pv)}</b></div>
      <div class="kv"><span>Encaissé · reste dû${b.vente.echeance&&s.vente.reste>0?` (échéance ${dmy(b.vente.echeance)})`:''}</span><b>${fmtA(s.vente.encaisse)} · ${fmtA(Math.max(0,s.vente.reste))}</b></div>`
      :`<div class="kv"><span>Valeur actuelle</span><b>${val}</b></div>${pv}${tx}`}
      ${b.poste?`<div class="kv"><button type="button" class="linkbtn" data-f="b:${b.id}">Frais d'usage (${esc((CAT[b.poste]||{}).label||'')}, ${s.nU})</button><span class="num">${fmtA(s.U)}</span></div>`:''}
      ${estimOuvert===b.id?`<div class="row relform"><input type="date" id="estD" value="${today}" aria-label="Date de l’estimation"><input type="text" inputmode="decimal" id="estV" placeholder="valeur ${U_SAISIE()}" aria-label="Valeur ${U_SAISIE()}" aria-describedby="estH" style="max-width:11em"><span class="hint" id="estH"></span><button type="button" class="btn small" data-estok="${b.id}">Enregistrer</button><button type="button" class="btn ghost small" data-estno>Annuler</button></div>`:`<div class="row"><button type="button" class="btn ghost small" data-est="${b.id}">Mettre à jour la valeur</button></div>`}
    </div>`}).join('');
  const v=$('estV');if(v){v.focus();v.oninput=()=>{const m=montantSaisi(v.value);$('estH').textContent=isFinite(m)?`= ${fmtC(m)} FCFA`:''}}
}
/* Prêts et ventes à crédit, Dettes (demandes de l'utilisateur, 2026-12-02) : même liste pour les deux. En cours d'abord, du
   plus récent au plus ancien, 5 lignes visibles puis défilement ; toucher une ligne en cours ouvre, dessous, le formulaire
   (montant = reste dû, date du jour, compte) : l'opération est notée au nom exact, sans le retaper. Les lignes soldées
   (reste ≤ 0) passent dans un historique replié ; une ligne soldée ouvre son journal.
   Prêt : « remboursement » (ou « cession » pour une vente) ; dette : achat à crédit → DÉPENSE du poste choisi (liée à la
   dette), emprunt reçu → « paiement » (ni dépense ni revenu). */
const LISTES={
  pret:{el:'pretsList',items:()=>creances(),qui:'Personne',col:['Prêté','Remboursé'],hist:'Historique des prêts remboursés',
    vide:'<div class="empty">Aucun prêt. Notez par exemple « prêt 100 Ali échéance 30/07/26 ».</div>',toutSolde:'Aucun prêt en cours : tout a été remboursé.',
    tot:'Total à recevoir',lab:c=>c.key.startsWith('vente:')?'Montant encaissé':'Montant remboursé',cpt:'Reçu sur le compte',
    bouton:c=>c.key.startsWith('vente:')?'Encaisser':'Remboursement'},
  dette:{el:'dettesList',items:()=>dettes(),qui:'Créancier',col:['Dû','Payé'],hist:'Historique des dettes payées',
    vide:'<div class="empty">Aucune dette. Notez-en une dans Saisir, nature « Dette (je dois) » : « dette 150 boutique Halima frigo ».</div>',toutSolde:'Aucune dette en cours : tout a été payé.',
    tot:'Total à payer',lab:()=>'Montant payé',cpt:'Payé avec',bouton:()=>'Payer'}};
const histVu={pret:false,dette:false};
const parRecent=(a,b)=>a.dernier<b.dernier?1:a.dernier>b.dernier?-1:a.premier<b.premier?1:-1;
/* opérations qui ont réduit une créance ou une dette (remboursements, encaissements, paiements), de la plus récente */
function opsCredit(k,c){return all.filter(e=>k==='dette'?(c.achat?e.nature==='investissement'&&e.achat&&e.bien===c.achat:e.dette===c.id):c.key.startsWith('vente:')?e.nature==='cession'&&e.bien===c.key.slice(6)
  :e.nature==='remboursement'&&normTxt(e.personne)===c.key).sort((a,b)=>a.date<b.date?1:a.date>b.date?-1:0)}
const debutCredit=c=>c.debut||c.premier||'';
/* étiquette d'état (03/12) : « Remboursé » (prêt), « Encaissée » (vente), « Réglée » (dette) ; « En retard » ; sinon en cours */
function tagCredit(k,c){
  if(c.reste<=0)return `<span class="tagc ok">${k==='dette'?'Réglée':c.key.startsWith('vente:')?'Encaissée':'Remboursé'}</span>${c.reste<0?` <span class="hint">${k==='pret'?'trop-perçu':'trop payé'} ${fmtC(-c.reste)}</span>`:''}`;
  return c.retard?'<span class="tagc warn">En retard</span>':'<span class="tagc">En cours</span>'}
/* carte d'un prêt / d'une dette (03/12, demande de l'utilisateur) : page à part dans Patrimoine (étape de l'historique :
   « Retour » ou le bouton retour du téléphone ramène au tableau, ou au journal d'où on l'a ouverte). Le formulaire montre
   le montant (reste dû), la date et le bouton ; compte, poste et montants rapides sont dans « Autres réglages ». Aucun
   champ ne prend le focus : le clavier ne s'ouvre que si l'on touche le montant. */
function formCredit(k,c){
  const L=LISTES[k],cpt=c.compte&&CPT[c.compte]&&!CPT[c.compte].supprime&&!estTiers(c.compte)?c.compte:(MES()[0]||{}).id;
  const poste=k==='dette'&&!c.recu&&!c.achat?`<div class="field"><label class="label" for="prP">Poste de la dépense</label><select id="prP">${optsPostes(CAT[c.categorie]?c.categorie:'autre')}</select></div>`:'';
  return `<form class="pretform" data-k="${k}" data-key="${esc(c.key)}" data-min="${esc(debutCredit(c))}">
    <div class="field"><label class="label" for="prM">${L.lab(c)}${SAISIE_K?' <span class="hint">(en milliers)</span>':''}</label><input id="prM" class="prmontant" inputmode="decimal" autocomplete="off" value="${versSaisie(c.reste)}" aria-describedby="prApres">
      <span class="hint" id="prApres" aria-live="polite"></span></div>
    <div class="field"><label class="label" for="prD">Date</label><input id="prD" type="date" value="${today}" min="${esc(debutCredit(c))}" max="${today}"></div>
    <div class="field"><label class="label" for="prC">${L.cpt}</label><select id="prC">${MES().map(x=>`<option value="${x.id}"${x.id===cpt?' selected':''}>${esc(x.nom)}</option>`).join('')}</select>${k==='pret'&&c.compte&&CPT[c.compte]&&!c.key.startsWith('vente:')?`<span class="hint">prêté depuis ${esc(nomCpt(c.compte))} ; le remboursement peut arriver sur un autre compte</span>`:''}</div>
    <div class="pretact"><button class="btn" type="submit">${icn('i-pieces')}<span>${L.bouton(c)==='Remboursement'?'Rembourser':L.bouton(c)}</span></button></div>
    <details class="popts"><summary>Autres réglages${poste?` <span class="hint">· poste <b class="prPnom">${esc((CAT[c.categorie]||CAT.autre).label)}</b></span>`:''}</summary>
      <div class="poptsc"><span class="prapide"><button type="button" class="chip" data-pm="${c.reste}">Tout le reste</button>${c.reste>=2?`<button type="button" class="chip" data-pm="${Math.round(c.reste/2)}">Moitié</button>`:''}</span>
      ${poste}</div></details>
    ${k==='dette'?`<p class="hint" style="flex:1 1 100%;margin:0">${c.achat?"Achat en tranches : le versement est noté comme un achat du bien (investissement), compté une seule fois dans son coût de revient.":c.recu?"Emprunt : le remboursement sort du compte, sans compter comme une dépense (l'argent emprunté n'était pas un revenu).":'Achat à crédit : le paiement est noté comme une dépense, à sa date.'}</p>`:''}
    <p class="hint pretmsg" role="status"></p></form>`}
function renderCarteCredit(){
  const {k,key}=carteCredit,L=LISTES[k],c=L.items().find(x=>x.key===key),el=$('creditCorps');
  if(!c){el.innerHTML='<div class="empty">Cette ligne n\'existe plus.</div>';$('creditTitre').textContent='Introuvable';return}
  const tot=k==='pret'?c.prete:c.du,deja=k==='pret'?c.rembourse:c.paye,pc=tot>0?Math.min(100,Math.round(deja/tot*100)):0,ops=opsCredit(k,c),fil=c.filtre||'p:'+c.key;
  const vu=k==='pret'?(c.key.startsWith('vente:')?'Encaissé':'Remboursé'):'Payé';
  $('creditTitre').textContent=c.nom;
  el.innerHTML=`<div class="cstat">${tagCredit(k,c)}${k==='dette'&&c.libelle&&!normTxt(c.libelle).includes(normTxt(c.nom))?` <span class="hint">${esc(c.libelle)}</span>`:''}${k==='dette'?` <span class="hint">· ${c.achat?'achat en tranches':c.recu?'emprunt':'achat à crédit'}</span>`:''}</div>
    <div class="pavance"><div class="pbar" role="img" aria-label="${pc} % ${vu.toLowerCase()}"><span style="width:${pc}%"></span></div></div>
    <dl class="ckv"><div><dt>${L.col[0]}</dt><dd>${fmtC(tot)}</dd></div><div><dt>${vu}</dt><dd>${fmtC(deja)} <span class="hint">(${pc} %)</span></dd></div>
      <div><dt>Reste dû</dt><dd><b>${fmtC(Math.max(0,c.reste))}</b></dd></div>${c.echeance&&c.reste>0?`<div><dt>Échéance</dt><dd class="${c.retard?'warn':''}">${dmy(c.echeance)}</dd></div>`:''}
      <div><dt>Depuis le</dt><dd>${dmy(c.premier)}</dd></div></dl>
    ${c.reste>0?formCredit(k,c):''}
    <h3 class="csous">${ops.length?`Versements (${ops.length})`:'Aucun versement noté'}</h3>
    ${ops.length?`<ul class="cops">${ops.map(e=>`<li><span>${dmy(e.date)}</span><span class="hint">${esc(nomCpt(e.compte))}</span><b>${fmtC(e.montant)}</b></li>`).join('')}</ul>`:''}
    <div class="row" style="gap:8px;margin-top:10px"><button type="button" class="btn ghost small" data-f="${esc(fil)}">Voir les opérations au journal</button></div>`;
  const f=el.querySelector('.pretform');if(f)majApres(f);
  $('creditTitre').focus({preventScroll:true});   // le titre (pas un champ) : pas de clavier
}
function ouvrirCarte(k,key){navEtape(()=>{retourVue=null;view='patrimoine';carteCredit={k,key};render()});window.scrollTo({top:0,behavior:'instant'})}
function fermerCarte(){if(history.state&&history.state.c)history.back();else{carteCredit=null;render()}}
/* « Reste après » sous le montant, à chaque frappe ; prévient d'un trop-perçu / trop payé */
function majApres(f){const k=f.dataset.k,c=LISTES[k].items().find(x=>x.key===f.dataset.key),o=f.querySelector('#prApres');if(!c||!o)return;
  const m=cfa(f.querySelector('#prM').value);if(!(m>0)){o.textContent='';return}const r=c.reste-m;
  o.className=r<0?'hint warn':'hint';
  o.textContent=r>0?`Reste après : ${fmtC(r)} FCFA (versement partiel).`:r===0?`Reste après : 0 : ${k==='dette'?'réglée':'remboursé'} entièrement.`:`Plus que le reste dû : ${k==='pret'?'trop-perçu':'trop payé'} de ${fmtC(-r)} FCFA.`;
  const sc=f.querySelector('.prCnom'),sp=f.querySelector('.prPnom');if(sc)sc.textContent=nomCpt(f.querySelector('#prC').value);
  if(sp&&f.querySelector('#prP'))sp.textContent=(CAT[f.querySelector('#prP').value]||CAT.autre).label}
function ligneCredit(k,c){
  const fil=c.filtre||'p:'+c.key,rest=c.reste>0?fmtM(c.reste):tagCredit(k,c);
  const nom=`<span class="pnom">${esc(c.nom)}</span>`+(k==='dette'&&c.libelle&&!normTxt(c.libelle).includes(normTxt(c.nom))?`<span class="hint pdet">${esc(c.libelle)}</span>`:'');
  return `<tr class="click${c.reste<=0?' solde':''}" data-ouvre="${esc(c.key)}" data-k="${k}" tabindex="0" aria-label="${esc(c.nom)} : ouvrir sa carte"><td class="pqui">${nom}<span class="hint pdet pdate" title="${c.reste>0?'depuis le '+dmy(c.premier):'dernier versement le '+dmy(c.dernier)}">${dmy(c.reste>0?c.premier:c.dernier)}</span></td><td>${fmtM(k==='pret'?c.prete:c.du)}</td><td>${(k==='pret'?c.rembourse:c.paye)?fmtM(k==='pret'?c.rembourse:c.paye):'–'}</td><td class="${c.retard?'warn':''}"><b>${rest}</b></td><td class="${c.retard?'warn':''}">${c.echeance&&c.reste>0?dmy(c.echeance)+(c.retard?' · en retard':''):'–'}</td></tr>`}
function renderCredits(k){
  const L=LISTES[k],cs=L.items(),el=$(L.el);
  if(!cs.length){el.innerHTML=L.vide;return}
  const enCours=cs.filter(c=>c.reste>0).sort(parRecent),soldes=cs.filter(c=>c.reste<=0).sort(parRecent);
  const tete=`<thead><tr><th>${L.qui}</th><th>${L.col[0]}</th><th>${L.col[1]}</th><th>Reste dû</th><th>Échéance</th></tr></thead>`;
  const tot=enCours.reduce((s,c)=>s+c.reste,0),li=c=>ligneCredit(k,c);
  let h=enCours.length?`<div class="tbl fige pretstbl cartes"><table>${tete}<tbody>${enCours.map(li).join('')}
    <tr class="tot"><td>${L.tot}</td><td></td><td></td><td>${fmtM(tot)}</td><td></td></tr></tbody></table></div>${enCours.length>5?`<button type="button" class="btn ghost small plus5" data-plus5 aria-expanded="false">Voir les ${enCours.length-5} autres</button>`:''}`:`<div class="empty">${L.toutSolde}</div>`;
  if(soldes.length)h+=`<details class="pretshist"${histVu[k]?' open':''}><summary>${L.hist} (${soldes.length})</summary>
    <div class="tbl fige pretstbl cartes"><table>${tete}<tbody>${soldes.map(li).join('')}</tbody></table></div></details>`;
  el.innerHTML=h;
  el.querySelectorAll('.pretstbl').forEach(cinqLignes);
}
const renderPrets=()=>renderCredits('pret'),renderDettes=()=>renderCredits('dette');
/* hauteur du cadre = titres + 5 premières lignes (et le total) ; le reste défile */
function cinqLignes(t){const rows=[...t.querySelectorAll('tbody tr.click')];if(rows.length<=5){t.style.maxHeight='none';return}
  const tab=t.querySelector('table'),r=rows[5],tot=t.querySelector('tr.tot');if(!r.offsetHeight)return;
  t.style.maxHeight=(r.offsetTop-tab.offsetTop+(tot?tot.offsetHeight:0)+2)+'px'}
for(const k of Object.keys(LISTES)){const el=$(LISTES[k].el);
  el.addEventListener('toggle',ev=>{if(ev.target.classList.contains('pretshist')){histVu[k]=ev.target.open;if(histVu[k])ev.target.querySelectorAll('.pretstbl').forEach(cinqLignes)}},true);
  el.addEventListener('click',ev=>{const p=ev.target.closest('[data-plus5]');if(p){const t=p.previousElementSibling,o=!t.classList.contains('tout');t.classList.toggle('tout',o);
      p.setAttribute('aria-expanded',o);p.textContent=o?'Voir moins':`Voir les ${t.querySelectorAll('tbody tr.click').length-5} autres`;return}
    const tr=ev.target.closest('tr[data-ouvre]');if(tr)ouvrirCarte(k,tr.dataset.ouvre)});
  el.addEventListener('keydown',ev=>{const tr=ev.target.closest('tr[data-ouvre]');if(tr&&ev.target===tr&&(ev.key==='Enter'||ev.key===' ')){ev.preventDefault();tr.click()}})}
{const el=$('creditCorps');
  el.addEventListener('input',ev=>{const f=ev.target.closest('.pretform');if(f&&ev.target.id==='prM')majApres(f)});
  el.addEventListener('change',ev=>{const f=ev.target.closest('.pretform');if(f&&(ev.target.id==='prC'||ev.target.id==='prP'))majApres(f)});
  el.addEventListener('click',ev=>{const b=ev.target.closest('[data-pm]');if(!b)return;const f=b.closest('.pretform'),m=f.querySelector('#prM');m.value=versSaisie(+b.dataset.pm);majApres(f)});
  el.addEventListener('submit',ev=>{const f=ev.target.closest('.pretform');if(!f)return;ev.preventDefault();noterRemboursement(f)})}
$('creditRetour').onclick=fermerCarte;
/* depuis le journal (02/12) : bouton « Rembourser » / « Payer » / « Encaisser » sur la ligne d'un prêt, d'une dette ou d'une
   vente encore dus ; il ouvre leur carte. Réglé (03/12) : étiquette « Remboursé » / « Réglée » / « Encaissée » à la place. */
function creditDe(e){
  if(e.nature==='pret'||e.nature==='remboursement'){const c=creances().find(x=>x.key===normTxt(e.personne));return c?{k:'pret',c}:null}
  if(e.nature==='cession'){const c=creances().find(x=>x.key==='vente:'+e.bien);return c?{k:'pret',c}:null}
  const id=e.nature==='investissement'&&e.achat&&BIEN[e.bien]&&BIEN[e.bien].tranches?'achat:'+e.bien:e.nature==='dette'?e.id:e.dette;if(!id)return null;
  const c=dettes().find(x=>x.id===id);return c?{k:'dette',c}:null}
function boutonCredit(e){if(e.nature==='suspens'){const s=suspensions().find(x=>x.id===e.id);   // 31/12
    return !s?'':s.reste>0?`<button type="button" class="btn ghost small jcredit" data-reg="${esc(e.id)}" aria-label="${esc(`Régulariser : ${e.libelle}, reste ${fmtC(s.reste)} FCFA`)}">${icn('i-coche')}<span>Régulariser</span></button>`:'<span class="jcredit tagc ok">Régularisée</span>'}
  if(!['pret','remboursement','cession','dette','paiement'].includes(e.nature)&&!e.dette&&!(e.nature==='investissement'&&e.achat))return '';
  const x=creditDe(e);if(!x)return '';
  // la ligne du prêt lui-même : remboursé quand les remboursements (imputés aux plus anciens) le couvrent
  const regle=e.nature==='pret'?PRET_RESTE[e.id]===0:x.c.reste<=0;
  if(regle)return (e.nature==='pret'||e.nature==='dette'||e.nature==='investissement'||e.nature==='cession'&&x.c.reste<=0)?`<span class="jcredit tagc ok">${e.nature==='dette'||e.nature==='investissement'?'Réglée':e.nature==='cession'?'Encaissée':'Remboursé'}</span>`:'';
  const lab=LISTES[x.k].bouton(x.c)==='Remboursement'?'Rembourser':LISTES[x.k].bouton(x.c);
  return `<button type="button" class="btn ghost small jcredit" data-credit="${x.k}|${esc(x.c.key)}" aria-label="${esc(lab+' : '+x.c.nom+', reste '+fmtC(x.c.reste)+' FCFA')}">${icn('i-pieces')}<span>${lab}</span></button>`}
function ouvrirCredit(k,key){ouvrirCarte(k,key)}
async function noterRemboursement(f){
  const k=f.dataset.k,c=LISTES[k].items().find(x=>x.key===f.dataset.key),msg=t=>{f.querySelector('.pretmsg').textContent=t};if(!c)return;
  const montant=cfa(f.querySelector('#prM').value),date=f.querySelector('#prD').value,compte=f.querySelector('#prC').value,min=f.dataset.min;
  if(!(montant>0))return msg('Montant invalide.');if(!date)return msg('Date ?');if(date>today)return msg('La date ne peut pas être dans le futur.');if(!compte)return msg('Compte ?');
  // cohérence (02/12) : pas de versement daté d'avant le prêt, la dette ou la vente
  if(min&&date<min)return msg(`La date ne peut pas précéder le début (${dmy(min)}).`);
  let op,quoi;
  if(k==='dette'){quoi='Paiement';const lib=c.libelle||c.nom;
    if(c.achat){const b=BIEN[c.achat];if(!b)return;op={nature:'investissement',bien:b.id,achat:true,libelle:`paiement achat ${b.nom}`}}
    else op=c.recu?{nature:'paiement',dette:c.id,libelle:`remboursement emprunt ${c.nom}`}
      :{nature:'depense',dette:c.id,categorie:(f.querySelector('#prP')||{}).value||'autre',libelle:/^paiement\b/i.test(lib)?lib:`paiement ${lib}`}}
  else{const vente=c.key.startsWith('vente:'),b=vente?BIEN[c.key.slice(6)]:null;if(vente&&!b)return;quoi=vente?'Encaissement':'Remboursement';
    op=vente?{nature:'cession',bien:b.id,libelle:`encaissement vente ${b.nom}`}:{nature:'remboursement',personne:c.nom,libelle:`remboursement ${c.nom}`}}
  // récapitulatif à confirmer (demande du 02/12) : montant, date, compte, reste dû avant et après
  const reste=c.reste-montant,apres=reste>0?`${fmtC(reste)} FCFA (versement partiel)`:reste<0?`0 FCFA (${k==='pret'?'trop-perçu':'trop payé'} ${fmtC(-reste)} FCFA)`:`0 FCFA : ${k==='pret'?'soldé':'payé'}`;
  const lignes=[[k==='pret'?'Personne':'Créancier',c.nom],[quoi,`${fmtC(montant)} FCFA`,'montant'],['Date',dmy(date)],[k==='dette'?'Payé avec':'Reçu sur',nomCpt(compte)]];
  if(op.nature==='depense')lignes.push(['Dépense du poste',(CAT[op.categorie]||CAT.autre).label]);
  lignes.push(['Reste dû avant',`${fmtC(Math.max(0,c.reste))} FCFA`],['Reste dû après',apres]);
  const note=[reste<0?`Attention : c'est ${fmtC(-reste)} FCFA de plus que le reste dû.`:'',op.nature==='investissement'?"Tranche de l'achat du bien : comptée une seule fois dans son coût de revient.":op.nature==='paiement'?"Remboursement d'emprunt : il sort du compte sans compter comme une dépense.":op.nature==='depense'?'Le paiement est noté comme une dépense, à cette date.':''].filter(Boolean).join(' ');
  if(!await dialogue(`${quoi} : à confirmer`,lignes,note))return msg('Rien n\'a été enregistré.');
  const bt=f.querySelector('[type=submit]');bt.disabled=true;
  try{const x=await api.add({...op,date,montant,compte,cree:new Date().toISOString()});render();   // la carte reste ouverte, à jour
    const t=`${quoi} de ${fmtC(montant)} FCFA noté (${c.nom}) : ${reste>0?`reste dû ${fmtC(reste)} FCFA`:reste<0?`${k==='pret'?'trop-perçu':'trop payé'} ${fmtC(-reste)} FCFA`:k==='dette'?'réglée':'remboursé'}.`;
    annulable(t,async()=>{await api.del(x.id);render()})}
  catch(e){bt.disabled=false;msg(e.message||"L'enregistrement a échoué.")}}
/* ================= sommes en suspens (31/12, demande de l'utilisateur) =================
   Liste dans Patrimoine et fenêtre « Régulariser » : ce que la somme est devenue, en tout ou en partie. */
let suspVu=false,regId=null;
function ligneSusp(s){
  const etat=s.reste>0?html`<span class="tagc${s.jours>DELAI_SUSPENS?' warn':''}">${s.attendu?'Attendue':'Débitée'} depuis ${s.jours} jour${s.jours>1?'s':''}</span>`:html`<span class="tagc ok">Régularisée</span>`;
  return html`<div class="histrow suspl"><span><b>${s.libelle}</b> ${etat}<br><span class="hint">${dmy(s.date)} · ${s.attendu?'attendue sur':'débitée de'} ${nomCpt(s.compte)}${s.regle?` · régularisé ${fmtM(s.regle)} sur ${fmtM(s.montant)}`:''}</span></span>
    <span class="sact"><b class="num">${fmtM(s.reste>0?s.reste:s.montant)}</b>${s.reste>0?html`<button type="button" class="btn small" data-reg="${s.id}">Régulariser</button>`:''}<button type="button" class="btn ghost small" data-f="s:${s.id}">Journal</button></span></div>`}
function renderSuspens(){const L=suspensions(),ouv=L.filter(s=>s.reste>0),fin=L.filter(s=>s.reste<=0);$('suspPanel').hidden=!L.length;if(!L.length)return;
  const att=ouv.filter(s=>s.attendu);
  $('suspList').innerHTML=String(html`${ouv.length?html`<div class="evlist">${ouv.map(ligneSusp)}</div>`:html`<div class="empty">Tout est régularisé.</div>`}
    ${att.length?html`<p class="hint">Une somme attendue n'est comptée nulle part, ni dans le patrimoine, tant qu'elle n'est pas reçue.</p>`:''}
    ${fin.length?html`<details class="pretshist"${brut(suspVu?' open':'')}><summary>Sommes régularisées (${fin.length})</summary><div class="evlist">${fin.map(ligneSusp)}</div></details>`:''}`);
  const d=$('suspList').querySelector('details');if(d)d.addEventListener('toggle',()=>{suspVu=d.open})}
$('suspList').addEventListener('click',ev=>{const b=ev.target.closest('[data-reg]');if(b)ouvrirReg(b.dataset.reg)});
const ISSUES={rendue:["Rendue sur un compte","La somme revient sur le compte : ni entrée ni sortie."],depense:["Finalement payée : c'est une dépense","Notée comme une dépense à cette date ; le compte, déjà débité, ne bouge plus."],
  virement:["Arrivée sur un autre de mes comptes","Notée comme un virement ; seul le compte d'arrivée bouge."],perte:["Perdue pour de bon","Notée comme une perte ; le compte, déjà débité, ne bouge plus."],
  recue:["Reçue","Notée comme un revenu : elle entre sur le compte et dans les entrées."],annulee:["Ne viendra pas","La somme n'est plus attendue ; aucun compte ne bouge."]};
function ouvrirReg(id){const s=suspensions().find(x=>x.id===id);if(!s||s.reste<=0)return;nouveauJour();regId=id;$('regForm').reset();
  document.querySelectorAll('#regForm .uS-court').forEach(x=>x.textContent=U_SAISIE());
  $('regTitre').textContent=`Régulariser « ${s.libelle} »`;
  $('rgInfo').textContent=`${s.attendu?'Attendue sur':'Débitée de'} ${nomCpt(s.compte)} le ${dmy(s.date)} : ${fmtC(s.montant)} FCFA${s.regle?`, dont ${fmtC(s.regle)} déjà régularisés`:''}.`;
  $('rgIssue').innerHTML=(s.attendu?['recue','annulee']:['rendue','depense','virement','perte']).map(k=>`<option value="${k}">${esc(ISSUES[k][0])}</option>`).join('');
  $('rgM').value=versSaisie(s.reste);$('rgD').value=today;$('rgD').min=s.date;$('rgD').max=today;
  $('rgP').innerHTML=optsPostes(guessCat(s.libelle));$('rgMo').innerHTML=MOTIFS_PERTE.map(m=>`<option value="${m.id}">${esc(m.l)}</option>`).join('');$('rgMo').value='autre';
  $('rgR').innerHTML=REVENUS.map(r=>`<option value="${r.id}">${esc(r.label)}</option>`).join('');$('rgR').value=guessCatR(s.libelle);
  $('rgMsg').textContent='';majReg();if(typeof $('dlgReg').showModal==='function')$('dlgReg').showModal()}
function majReg(){const s=suspensions().find(x=>x.id===regId);if(!s)return;const k=$('rgIssue').value,v=$('rgC').value;$('rgHint').textContent=ISSUES[k][1];
  $('wRgC').hidden=!['rendue','virement','recue'].includes(k);$('rgCLab').textContent=k==='virement'?'Vers le compte':'Reçu sur';
  const cs=COMPTES.filter(c=>k!=='virement'||c.id!==s.compte);$('rgC').innerHTML=cs.map(c=>`<option value="${c.id}">${esc(c.nom)}</option>`).join('');
  $('rgC').value=cs.some(c=>c.id===v)?v:cs.some(c=>c.id===s.compte)?s.compte:(cs[0]||{}).id||'';
  $('wRgP').hidden=k!=='depense';$('wRgR').hidden=k!=='recue';$('wRgMo').hidden=k!=='perte';majRegReste()}
function majRegReste(){const s=suspensions().find(x=>x.id===regId);if(!s)return;const m=cfa($('rgM').value),r=s.reste-m;
  $('rgReste').textContent=!(m>0)?'':r<0?`Plus que la somme en suspens (${fmtC(s.reste)} FCFA).`:r?`Restera en suspens : ${fmtC(r)} FCFA.`:'Entièrement régularisée.'}
$('rgIssue').addEventListener('change',()=>{$('rgC').value='';majReg()});$('rgM').addEventListener('input',majRegReste);$('rgNon').onclick=()=>$('dlgReg').close();
/* opération qui régularise ; compte en devise : part du montant débité, sinon conversion au taux actuel */
function opReg(s,k,m,date,cpt){const o=s.op,part=c=>!enDevise(c)?0:devCpt(c)===devCpt(s.compte)&&o.montant_devise?Math.round(o.montant_devise*m/s.montant*100)/100:Math.round(m/(devInfo(devCpt(c)).taux||1)*100)/100;
  const x={date,montant:m,libelle:s.libelle,suspens:s.id,compte:k==='rendue'||k==='recue'?cpt:s.compte,cree:new Date().toISOString()};
  if(k==='rendue'||k==='annulee'){x.nature='regularisation';if(k==='annulee')x.attendu=true}
  else if(k==='recue')Object.assign(x,{nature:'revenu',cat_revenu:$('rgR').value});
  else if(k==='depense')Object.assign(x,{nature:'depense',categorie:$('rgP').value});
  else if(k==='perte')Object.assign(x,{nature:'perte',motif:$('rgMo').value});
  else Object.assign(x,{nature:'virement',vers:cpt,montant_vers:part(cpt)});
  x.montant_devise=part(x.compte);return docOp(x)}
$('regForm').addEventListener('submit',async ev=>{ev.preventDefault();const s=suspensions().find(x=>x.id===regId),msg=t=>{$('rgMsg').textContent=t};if(!s)return;
  const m=cfa($('rgM').value),date=$('rgD').value,k=$('rgIssue').value,cpt=$('rgC').value;
  if(!(m>0))return msg('Montant invalide.');if(m>s.reste)return msg(`Le montant dépasse la somme en suspens (${fmtC(s.reste)} FCFA).`);
  if(!date||date<s.date||date>today)return msg(`La date va du ${dmy(s.date)} à aujourd'hui.`);if(!$('wRgC').hidden&&!cpt)return msg('Compte ?');
  const bt=$('regForm').querySelector('[type=submit]');bt.disabled=true;
  try{const x=await api.add(opReg(s,k,m,date,cpt));$('dlgReg').close();render();
    annulable(`« ${s.libelle} » : ${fmtC(m)} FCFA ${m<s.reste?'régularisés, reste '+fmtC(s.reste-m)+' FCFA en suspens':'régularisés'}.`,async()=>{await api.del(x.id);render()})}
  catch(e){msg(e.message||"L'enregistrement a échoué.")}bt.disabled=false});
document.querySelector('.wrap').addEventListener('click',ev=>{const t=ev.target.closest('[data-f]');if(t&&!t.closest('#bars,#foyBody'))voirJournal(t.dataset.f)});   // #foyBody a son propre écouteur (période du Foyer)
$('comptesList').addEventListener('click',async ev=>{
  const b=ev.target.closest('button');if(!b)return;
  if(b.dataset.hist){ouvrirHistCompte(b.dataset.hist);return}
  if(b.dataset.rel){releveOuvert=b.dataset.rel;releveModif=null;renderComptes();return}
  if('relno' in b.dataset){releveOuvert=null;releveModif=null;renderComptes();return}
  if(b.dataset.sourd){   // avance d'un compte de tiers : comptée comme dette, ou en sourdine
    const id=b.dataset.sourd,c=CPT[id];if(!c)return;b.disabled=true;
    try{await api.params({comptes:TOUS.map(x=>x.id!==id?x:{...x,sourdine:!x.sourdine})});await charger(true);
      status(c.sourdine?`${c.nom} : l'avance est de nouveau comptée comme dette.`:`${c.nom} : avance mise en sourdine, hors patrimoine.`)}
    catch(e){status(e.message,true);b.disabled=false}return}
  if(b.dataset.relok||b.dataset.delrel){
    let id,date,solde=null;
    if(b.dataset.relok){id=b.dataset.relok;date=$('relD').value;solde=soldeSaisi($('relV').value,$('relV').dataset.dev);if(!date||!isFinite(solde)){$('relH').textContent=`Date et solde (${U_SAISIE()}) requis.`;return}}
    else{[id,date]=b.dataset.delrel.split('|');if(!b.classList.contains('armed')){b.classList.add('armed');b.textContent='Supprimer ?';return}}
    // correction d'un relevé à la même date : son heure est gardée (ordre avec les opérations du jour inchangé)
    const garde=b.dataset.relok&&releveModif&&releveModif.date===date?releveModif.heure:undefined;
    b.disabled=true;try{await api.releve(id,date,solde,garde);releveOuvert=null;releveModif=null;await charger()}
    catch(e){status(e.message,true);if($('relH'))$('relH').textContent=e.message;b.disabled=false}
  }
});
$('biensList').addEventListener('click',async ev=>{
  const b=ev.target.closest('button');if(!b)return;
  if(b.dataset.est){estimOuvert=b.dataset.est;renderBiens();return}
  if('estno' in b.dataset){estimOuvert=null;renderBiens();return}
  if(b.dataset.estok){
    const id=b.dataset.estok,date=$('estD').value,valeur=montantSaisi($('estV').value);
    if(!date||!isFinite(valeur)){$('estH').textContent=`Date et valeur (${U_SAISIE()}) requises.`;return}
    const bs=BIENS.map(x=>x.id!==id?x:{...x,estimations:x.estimations.filter(e=>e.date!==date).concat([{date,valeur}])});
    b.disabled=true;try{await api.params({biens:bs});estimOuvert=null;await charger()}catch(e){status(e.message,true);b.disabled=false}
  }
});

/* ---------- navigation ---------- */
const parMois=()=>view==='mois'||(view==='stats'&&statsMode==='mois')||(view==='foyer'&&foyMode==='mois');   // sinon (Année, Statistiques par année, Véhicule) : l'année
$('prev').onclick=()=>{if(parMois()){cur.m--;if(cur.m<0){cur.m=11;cur.y--}}else cur.y--;shown=80;render()};
$('next').onclick=()=>{if(parMois()){cur.m++;if(cur.m>11){cur.m=0;cur.y++}}else cur.y++;shown=80;render()};
/* Téléphone (2026-11-27, demande de l'utilisateur) : dans Mes finances par mois ou par année (Mois, Année, Foyer,
   Statistiques), balayer l'écran vers la gauche = période suivante, vers la droite = période précédente, comme les
   flèches, sans remonter en haut. Pas depuis un tableau ou un graphique qui défile de côté, ni un champ de saisie. */
let glisse=null;
document.addEventListener('touchstart',ev=>{const t=ev.touches[0];
  glisse=ev.touches.length===1&&['mois','annee','foyer','stats'].includes(view)&&!$('prev').hidden&&!$('navBox').hidden&&
    !ev.target.closest('input,select,textarea,button.del,.tbl,.chart,.plot,.clavier,dialog,nav.apptabs,.seg')?{x:t.clientX,y:t.clientY,t:Date.now()}:null},{passive:true});
document.addEventListener('touchend',ev=>{if(!glisse)return;const t=ev.changedTouches[0],dx=t.clientX-glisse.x,dy=t.clientY-glisse.y,dt=Date.now()-glisse.t;glisse=null;
  if(Math.abs(dx)<70||Math.abs(dx)<2*Math.abs(dy)||dt>800)return;
  $(dx<0?'next':'prev').click();
  // petit glissement des cartes affichées, dans le sens du geste
  const c=dx<0?'glisseG':'glisseD';document.querySelectorAll('main.wrap>section:not([hidden])').forEach(s=>{s.classList.remove('glisseG','glisseD');void s.offsetWidth;s.classList.add(c)});
  setTimeout(()=>document.querySelectorAll('.glisseG,.glisseD').forEach(s=>s.classList.remove('glisseG','glisseD')),400)},{passive:true});
// Foyer affiché : Mois / Année changent seulement sa période, on reste dans le Foyer (demande du 27/11)
$('vMois').onclick=()=>{if(view==='foyer')foyMode='mois';else view='mois';shown=80;render()};
$('vAn').onclick=()=>{if(view==='foyer')foyMode='annee';else view='annee';shown=80;render()};
$('vPat').onclick=()=>{view='patrimoine';carteCompte=null;carteCredit=null;shown=80;render()};
$('foyBtn').onclick=()=>{if(view==='foyer')view=foyMode==='mois'?'mois':'annee';else{foyMode=view==='mois'?'mois':'annee';view='foyer'}shown=80;render()};
$('vStats').onclick=()=>{view='stats';render();window.scrollTo({top:0,behavior:doux()})};
// Saisir = une nouvelle opération, à la date du jour (et non la dernière date saisie ou modifiée, demande du 28/11)
$('aSaisir').onclick=()=>{nouveauJour();if(editId)resetForm();$('fDate').value=today;navEtape(()=>{retourVue=null;saisieSeule=true;view='donnees';showTab('tOne');render()});window.scrollTo({top:0,behavior:'instant'});$('fAmt').focus({preventScroll:true})};
// une rubrique s'ouvre toujours en haut de la page (la barre figée la laisse toucher depuis n'importe où)
const enHaut=()=>window.scrollTo({top:0,behavior:'instant'});
// Mes finances = la période en cours (demande du 01/01 : décembre restait affiché en janvier) ; ‹ › pour les autres
$('aFin').onclick=()=>{nouveauJour();view=vueFin;cur={y:now.getFullYear(),m:now.getMonth()};shown=80;render();enHaut()};
/* logo : retour à l'accueil = premier écran (Mes finances, vue Mois, mois en cours, haut de page), comme à l'ouverture */
$('logoAccueil').onclick=()=>{nouveauJour();if(editId)resetForm();navEtape(()=>{retourVue=null;saisieSeule=false;vueFin='mois';view='mois';
  cur={y:now.getFullYear(),m:now.getMonth()};filtre='';shown=80;render()});enHaut()};
$('aVeh').onclick=()=>{view='vehicule';render();enHaut()};
/* Mes biens : page d'ensemble (engins, maisons, autres biens) ; un bien s'ouvre dans sa rubrique. Chaque carte porte ses
   actions (2026-12-01, demande de l'utilisateur, qui revient sur celle du 27/11) : Modifier (sa fiche dans Comptes et biens),
   Vendre, et pour un bien vendu avec un reste dû : Encaisser, Annuler la vente. Un seul « Ajouter un bien » (engin compris). */
const icn=n=>brut(`<svg class="ic" aria-hidden="true" focusable="false"><use href="#${n}"/></svg>`);
$('aBiens').onclick=$('bHub').onclick=()=>{view='biens';carteProjet=null;render();enHaut()};
function renderHub(){
  const V=VEHS(),M=MAISONS(),A=BIENS.filter(b=>!b.vehicule&&!b.maison);
  // projet d'un bien (maison ou autre) : investi / budget, échéance
  const pjTxt=b=>{const n=(b.projets||[]).length;return n?` · ${n} projet${n>1?'s':''}`:''};
  const carte=(b,sous,attr)=>{const vt=b.vente?etatBien(b).vente:null;
    const etat=vt?`vendu le ${dmy(b.vente.date)} · ${fmtA(b.vente.prix)} ${U()}${vt.reste>0?` · reste dû ${fmtA(vt.reste)} ${U()}`:''}`:sous+pjTxt(b);
    const pjs=b.vente?'':pjCartes(b,true);
    return `<div class="hubcard${b.vente?' vendu':''}${pjs?' avecpj':''}"><button type="button" class="hubgo" ${attr}><b>${icnB(iconeBien(b),'bico')} ${esc(b.nom)}</b><span class="hint">${etat}</span><span class="chev" aria-hidden="true">›</span></button>${pjs}</div>`};
  const groupe=(titre,ic,l,f)=>l.length?`<h3 class="cbsec hubsec"><svg class="ic" aria-hidden="true" focusable="false"><use href="#${ic}"/></svg>${titre}</h3><div class="hubgrid">${l.map(f).join('')}</div>`:'';
  $('hubList').innerHTML=(BIENS.length?'':'<div class="empty">Aucun bien pour l\'instant : ajoutez un engin, une maison ou un terrain.</div>')+
    groupe('Engins','i-car',V,b=>{const k=kmNow(b);return carte(b,`${ENGINS[b.engin]||'Engin'}${k?` · ${nb(k)} ${UK(b)}`:''}`,`data-hv="${b.id}"`)})+
    groupe('Maisons','i-house',M,b=>{const s=etatBien(b);return carte(b,`travaux ${fmtA(s.I)} ${U()}`,`data-hh="${b.id}"`)})+
    groupe('Autres biens','i-patrimoine',A,b=>{const s=etatBien(b);return carte(b,`${s.V!==null?'valeur':'coût'} ${fmtA(s.V!==null?s.V:s.cout)} ${U()}`,`data-hp="${b.id}"`)})+
    // projets (06/12) : ceux d'un bien sont sous la carte du bien (07/12) ; ici les projets sans bien (voyage, études…)
    groupe('Projets sans bien','i-chantier',tousProjets().filter(P=>P.evt),P=>`<div class="hubcard"><button type="button" class="hubgo" data-pj="${esc(P.k)}"><b>${icnB(P.icone,'bico')} ${esc(P.nom)}</b><span class="hint">${P.bien&&P.pj.nom?esc(P.bien.nom)+' · ':P.evt?'sans bien · ':''}${resumeProjetTxt(P)}</span><span class="chev" aria-hidden="true">›</span></button></div>`);
}
/* actions d'un bien, dans SA fiche seulement (demande du 01/12 : pas dans la liste de Mes biens) : vue Engins (#vehActs),
   vue Maison (#maiActs), carte du bien dans Patrimoine */
function actionsBien(b){const vt=b.vente?etatVente(b):null,ac=b.tranches?etatAchat(b):null;
  return `<button type="button" class="btn ghost small" data-hmod="${b.id}">${icn('i-crayon')}<span>Modifier</span></button>`+
    (!b.vente?`<button type="button" class="btn ghost small" data-hinv="${b.id}">${icn('i-plus')}<span>Investir</span></button>`:'')+
    (!b.vente&&!etatBien(b).achatNote?`<button type="button" class="btn ghost small" data-achat="${b.id}">${icn('i-pieces')}<span>Noter l'achat</span></button>`:'')+
    (ac&&ac.reste>0?`<button type="button" class="btn ghost small" data-hpay="${b.id}">${icn('i-pieces')}<span>Payer une tranche</span></button>`:'')+
    (!b.vente?`<button type="button" class="btn ghost small" data-hvend="${b.id}">${icn('i-tag')}<span>Vendre</span></button>`
      :(vt.reste>0?`<button type="button" class="btn ghost small" data-henc="${b.id}">${icn('i-pieces')}<span>Encaisser</span></button>`:'')+`<button type="button" class="btn ghost small" data-hannv="${b.id}">${icn('i-annuler')}<span>Annuler la vente</span></button>`)}
document.addEventListener('click',ev=>{const t=ev.target.closest('[data-hmod],[data-hvend],[data-henc],[data-hannv],[data-hpay],[data-hinv]');if(!t)return;const d=t.dataset;
  if(d.hinv)depenseProjet(d.hinv);else if(d.hpay)ouvrirCarte('dette','achat:'+d.hpay);else if(d.hmod)modifierBien(d.hmod);else if(d.hvend)ouvrirVente(d.hvend);else if(d.henc)encaisser(d.henc);else annulerVente(d.hannv)});
function modifierBien(id,nouveau,type){navEtape(()=>{retourVue=view;view='donnees';showTab('tCB');render()});
  setTimeout(()=>{if(nouveau)$('addBien').click();
    const r=nouveau?$('bienEdit').lastElementChild:id?document.querySelector(`#bienEdit .cbrow[data-id="${CSS.escape(id)}"]`):$('bienEdit').previousElementSibling;
    if(!r)return;
    if(nouveau&&type){const s=r.querySelector('.bRole');s.value=type;if(type.startsWith('v:'))r.querySelector('.bType').value='passif';s.dispatchEvent(new Event('change',{bubbles:true}))}
    if(!nouveau&&id){const m=r.querySelector('.fmod');if(m&&!r.classList.contains('edit'))m.click()}   // la fiche du bien s'ouvre directement
    r.scrollIntoView({block:'center',behavior:doux()});const n=r.querySelector('.bNom');if(n)n.focus({preventScroll:true})},0)}
$('hubList').addEventListener('click',ev=>{const t=ev.target.closest('button');if(!t)return;const d=t.dataset;
  if(d.hv){choisirEngin(d.hv);view='vehicule'}else if(d.hh){choisirMaison(d.hh);view='maison'}else if(d.hp){vueFin='patrimoine';view='patrimoine'}else return;
  render();enHaut();if(d.hp)setTimeout(()=>allerJournal('biensPanel'),0)});
$('hubBien').onclick=()=>modifierBien('',true);
$('addEngin').onclick=()=>modifierBien('',true,'v:voiture');   // depuis Engins : le type est déjà « Engin : voiture », modifiable

/* ================= vente d'un bien (2026-12-01, demande de l'utilisateur) =================
   Prix de vente, date, acheteur, montant perçu (noté au journal : opération « cession » sur le compte choisi), montant
   restant (créance sur l'acheteur, échéance), gain ou perte (prix − coût de revient), calculés en direct. */
let venteBien=null;
function ouvrirVente(id){const b=BIEN[id];if(!b)return;venteBien=id;$('venteForm').reset();$('venteTitre').textContent=`Vendre « ${b.nom} »`;
  const s=etatBien(b);$('vCout').textContent=`Coût de revient : ${fmtC(s.cout)} FCFA (achat ${fmtC(s.prix)} + investissements ${fmtC(s.I)}).`;
  $('vDate').value=today;$('vCpt').innerHTML=MES().map(c=>`<option value="${c.id}">${esc(c.nom)}</option>`).join('');
  document.querySelectorAll('#venteForm .uS-court').forEach(x=>x.textContent=U_SAISIE());
  majVente();$('vMsg').textContent='';if(typeof $('dlgVente').showModal==='function')$('dlgVente').showModal();$('vPrix').focus()}
function lireVente(){const prix=$('vPrix').value.trim()?montantSaisi($('vPrix').value):NaN,t=$('vMode').value==='tranches',percu=!t?prix:$('vPercu').value.trim()?montantSaisi($('vPercu').value):0;
  return {prix,percu,reste:prix-percu}}
function majVente(){const b=BIEN[venteBien];if(!b)return;const v=lireVente(),cout=etatBien(b).cout;
  const t=$('vMode').value==='tranches';$('wVPercu').hidden=$('wVReste').hidden=!t;
  $('vReste').value=isFinite(v.reste)?fmtC(Math.max(0,v.reste))+' FCFA':'';$('wVEch').hidden=!(t&&v.reste>0);
  const pv=v.prix-cout;$('vPV').textContent=v.prix>0?`${pv>=0?'Gain (plus-value)':'Perte (moins-value)'} : ${pv>=0?'+':'−'}${fmtC(Math.abs(pv))} FCFA${cout?` (${fmt1(pv/cout*100)} % du coût de revient)`:''}`:'Indiquez le prix de vente.';
  $('vPV').style.color=v.prix>0?(pv>=0?'var(--ok)':'var(--warn)'):''}
['vPrix','vPercu','vMode'].forEach(i=>$(i).addEventListener(i==='vMode'?'change':'input',majVente));
$('vAnnuler').onclick=()=>$('dlgVente').close();
$('venteForm').addEventListener('submit',async ev=>{ev.preventDefault();const b=BIEN[venteBien];if(!b)return;
  const v=lireVente(),date=$('vDate').value,acheteur=$('vAcheteur').value.trim(),msg=t=>{$('vMsg').textContent=t};
  if(!(v.prix>0))return msg('Prix de vente invalide.');if(!(v.percu>=0)||v.percu>v.prix)return msg('Le premier versement va de 0 au prix de vente.');
  if(!date)return msg('Date de la vente ?');if(v.reste>0&&!acheteur)return msg("Un reste dû : indiquez l'acheteur.");
  const vente={date,prix:v.prix,acheteur,echeance:v.reste>0?$('vEch').value:''};
  try{await api.params({biens:BIENS.map(x=>x.id===b.id?{...x,vente}:x)});
    if(v.percu>0)await api.add({date,montant:v.percu,libelle:`vente ${b.nom}${acheteur?' à '+acheteur:''}`,nature:'cession',bien:b.id,compte:$('vCpt').value,cree:new Date().toISOString()});
    $('dlgVente').close();await charger();
    status(`« ${b.nom} » vendu ${fmtC(v.prix)} FCFA${v.percu>0?` : ${fmtC(v.percu)} FCFA notés au journal sur ${nomCpt($('vCpt').value)}`:''}${v.reste>0?` ; reste dû ${fmtC(v.reste)} FCFA par ${acheteur}`:''}.`)}
  catch(e){msg(e.message)}});
/* encaissement d'une échéance : Une opération pré-remplie (Vente d'un bien, le bien, le reste dû) */
function encaisser(id){const b=BIEN[id];if(!b||!b.vente)return;const s=etatVente(b);nouveauJour();resetForm();navEtape(()=>{saisieSeule=true;view='donnees';showTab('tOne');render()});
  $('fNat').value='cession';$('fBien').value=id;touched.nat=true;touched.bien=true;$('fAmt').value=s.reste>0?versSaisie(s.reste):'';$('fLib').value=`encaissement vente ${b.nom}`;
  majChamps();amtHint();$('addMsg').textContent=`Encaissement d'échéance : reste dû ${fmtC(Math.max(0,s.reste))} FCFA${b.vente.acheteur?' par '+b.vente.acheteur:''}. Montant reçu, compte, puis Ajouter.`;
  window.scrollTo({top:0,behavior:'instant'});$('fAmt').focus()}
async function annulerVente(id){const b=BIEN[id];if(!b||!b.vente)return;const s=etatVente(b);
  if(!await dialogue(`Annuler la vente de « ${b.nom} » ?`,[['Vente',`${dmy(b.vente.date)} · ${fmtC(b.vente.prix)} FCFA`],['Encaissé',`${fmtC(s.encaisse)} FCFA (${s.n} opération${s.n>1?'s':''})`]],
    "Le bien redevient à vous et compte de nouveau dans le patrimoine. Les encaissements restent dans le journal : supprimez-les s'ils n'ont pas eu lieu."))return;
  try{await api.params({biens:BIENS.map(x=>{if(x.id!==id)return x;const y={...x};delete y.vente;return y})});await charger();status(`Vente de « ${b.nom} » annulée.`)}
  catch(e){status(e.message,true)}}
$('aMai').onclick=()=>{view='maison';render();enHaut()};
$('aDon').onclick=()=>{navEtape(()=>{retourVue=null;saisieSeule=false;menuReglages=true;view='donnees';render()});enHaut()};
function openMonth(ev){const t=ev.target.closest('[data-m]');if(!t)return;cur.m=+t.dataset.m;view='mois';render();window.scrollTo({top:0,behavior:doux()})}
$('chart').addEventListener('click',openMonth);$('yearTbl').addEventListener('click',openMonth);
$('accImporter').onclick=()=>$('savFichier').click();
$('accFermer').onclick=()=>{memo('appya-accueil-vu','1');render()};
$('accComptes').onclick=()=>{navEtape(()=>{view='donnees';showTab('tCB');render()});$('saisie').scrollIntoView({behavior:doux()})};
$('accSaisir').onclick=()=>{nouveauJour();if(editId)resetForm();$('fDate').value=today;navEtape(()=>{saisieSeule=true;view='donnees';showTab('tOne');render()});$('fAmt').focus()};
$('demoRecreer').onclick=async()=>{if(!confirm('Effacer les données de démo modifiées et recréer les trois années simulées ?'))return;await locCharger();LOC.donnees=await donneesDemo();await locSauver();await charger();status('Données de démo recréées.')};
$('segEngins').addEventListener('click',ev=>{const b=ev.target.closest('[data-v]');if(!b)return;choisirEngin(b.dataset.v);render()});
$('segMaisons').addEventListener('click',ev=>{const b=ev.target.closest('[data-h]');if(!b)return;choisirMaison(b.dataset.h);render()});
$('bars').addEventListener('click',ev=>{if(ev.target.closest('[data-foyvue]')){$('foyBtn').click();return}const b=ev.target.closest('[data-c]');if(!b)return;filtre=filtre===b.dataset.c?'':b.dataset.c;render();if(filtre)allerJournal('journal')});
let qT;$('q').addEventListener('input',()=>{clearTimeout(qT);qT=setTimeout(()=>{query=$('q').value.trim();render()},200)});
$('more').onclick=()=>{shown+=150;render()};

/* ================= carnet du véhicule ================= */
/* Le véhicule est un bien marqué « vehicule » ; ses opérations (dépenses du poste Voiture et investissements dans le bien)
   portent vehicule, cat_vehicule et, au besoin, km (compteur) et quantite + unite (L ou u). Calculs repris de l'ancien
   My Car : km parcourus = somme des écarts positifs entre relevés successifs ; consommation = litres des pleins
   relevés (sauf le dernier) / distance entre le premier et le dernier plein relevé. */
const CATS_V=[{id:'carburant',l:'Carburant'},{id:'entretien',l:'Entretien'},{id:'reparation',l:'Réparation'},{id:'service',l:'Service'},{id:'achat',l:'Achat'},{id:'investissement',l:'Investissement'},{id:'outils',l:'Matériel et outils'},{id:'autre',l:'Autre'}];
const CATV=Object.fromEntries(CATS_V.map(c=>[c.id,c]));
// outils (09/12) en tête : « clé filtre huile », « achat cric » sont des outils, pas de l'entretien ni des pièces
const MOTS_CATV=[['outils',['outil','cric','clé ','clef','tournevis','manomètre','manometre','câble de démarrage','cable de demarrage']],['carburant',['essence','gasoil','gazoil','carburant','super','diesel']],['entretien',['vidange','huile','filtre','entretien','lavage','graissage','nettoy']],
  ['reparation',['répar','repar','soudure','tôlerie','tolerie','for ','dépannage','depannage','mécan','mecan']],
  ['service',['diagnostic','visite','contrôle','controle','assurance','fiche technique','vignette','parking','électricien','electricien','main-d']],
  ['achat',['achat','pneu','batterie','amortisseur','couverture','pièce','piece','ampoule']],['investissement',['investissement','installation','gps','autoradio','radio']]];
function guessCatV(lib){const L=String(lib||'').toLowerCase();if(/amende/.test(L))return 'autre';for(const [c,ms] of MOTS_CATV)if(ms.some(m=>L.includes(m)))return c;return 'autre'}
/* Plusieurs engins (voitures, motos…) et plusieurs maisons : la rubrique affiche l'engin / la maison choisi(e) */
const ENGINS={voiture:'Voiture',moto:'Moto',bus:'Bus',camion:'Camion',groupe:'Groupe électrogène',autre:'Autre engin'};
const memo=(k,v)=>{if(v===undefined)return lsGet(k)||'';lsSet(k,v)};
let vehSelId=memo('appya-engin'),maiSelId=memo('appya-maison');
const VEHS=()=>BIENS.filter(b=>b.vehicule);
/* unité du compteur : heures de marche pour un groupe électrogène, kilomètres sinon */
const UK=v=>v&&v.engin==='groupe'?'h':'km';
const INTERVALLE_DEFAUT=t=>t==='groupe'?250:3000;
const VEH=()=>{const l=VEHS();return l.find(b=>b.id===vehSelId)||l[0]||null};
function choisirEngin(id){vehSelId=id;memo('appya-engin',id);vehSel=null}
/* engin d'une saisie : bien investi, sinon nom propre de l'engin cité (« yamaha », « corolla »), sinon l'engin affiché
   s'il a ce poste, sinon un engin de ce poste, sinon l'engin affiché */
const MOTS_GENERIQUES=new Set(['voiture','moto','camion','vehicule','engin','auto','bus']);
/* engin CITÉ dans le libellé : un mot propre de son nom (« corolla », « yamaha »), sinon son type quand un seul engin
   est de ce type (« essence moto » → la moto, « gasoil groupe » → le groupe) ; sinon null */
const MOTS_TYPE_ENGIN={voiture:['voiture','auto'],moto:['moto'],bus:['bus'],camion:['camion'],groupe:['groupe','generateur','electrogene']};
const motEntier=(L,w)=>new RegExp(`(^|[^a-z0-9])${w}s?([^a-z0-9]|$)`).test(L);
/* engin cité par un mot PROPRE de son nom (« corolla », « hyundai ») : cela suffit à faire de la note une dépense d'engin */
function enginCiteNom(lib){const L=normTxt(lib);
  return VEHS().find(v=>normTxt(v.nom).split(/[^a-z0-9]+/).some(w=>w.length>=4&&!MOTS_GENERIQUES.has(w)&&hasWord(L,w)))||null}
/* le type seul (« moto ») ne fait que CHOISIR l'engin quand la note est déjà une dépense d'engin (mot fort, poste dédié) :
   « essence moto » → la moto, mais « taxi moto » reste un transport payé */
function enginCite(lib){
  const L=normTxt(lib),l=VEHS();
  const nom=enginCiteNom(lib);
  if(nom)return nom;
  for(const [t,mots] of Object.entries(MOTS_TYPE_ENGIN))if(mots.some(w=>motEntier(L,w))){const u=l.filter(v=>(v.engin||'voiture')===t);if(u.length===1)return u[0]}
  return null;
}
/* poste DÉDIÉ aux engins (2026-11-25) : un de ses mots-clés est un mot fort du véhicule (carburant, vidange, garage…), comme le
   poste « Voiture ». Toute dépense d'un poste dédié est une dépense d'engin. Un poste PARTAGÉ (Foyer avec un groupe
   électrogène, Transport avec une moto) ne donne une dépense d'engin que si l'engin est cité ou qu'un mot fort est écrit :
   sinon « riz » devenait une dépense du groupe et « taxi » une dépense de la moto. */
function posteDedie(p){const c=CAT[p];return !!c&&c.mots.some(m=>{const k=normTxt(m);return k.length>=4&&MOTS_VEH_FORTS.some(f=>k.startsWith(f)||f.startsWith(k))})}
function enginDe(lib,categorie,bien){
  if(bien&&BIEN[bien]&&BIEN[bien].vehicule)return BIEN[bien];
  const l=VEHS();
  const cite=enginCite(lib);
  if(cite)return cite;
  const cur=VEH();if(cur&&categorie&&cur.poste===categorie)return cur;
  return l.find(v=>categorie&&v.poste===categorie)||cur;
}
const MOTS_VEH_FORTS=['vidange','carburant','essence','gasoil','gazoil','diesel','vulcanis','garage','mecanicien','pneu'];   // forme sans accents (normTxt)
/* pièces et organes d'un engin (2026-11-25) : désignent aussi l'engin et passent avant l'ordre des postes (« filtre huile
   boîte » ≠ huile du Foyer ; « réparation pompe boîte » ≠ pompe du terrain). Pas « bougie » (bougie d'éclairage au Foyer).
   Ils ne servent pas à reconnaître un poste dédié (posteDedie). */
const MOTS_VEH_PIECES=['filtre','boite','radiateur','demarreur','injecteur','bobine','alternateur','carburateur','embrayage','frein',
  'courroie','suspension','amortisseur','parallelisme','calandre','diagnostic'];
const motVehFort=L=>MOTS_VEH_FORTS.some(k=>hasWord(L,k))||MOTS_VEH_PIECES.some(k=>hasWord(L,k));
const vidangeDe=v=>({intervalle:INTERVALLE_DEFAUT(v&&v.engin),dernier:0,prochain:0,...((v&&v.vidange)||{})});
const isVidange=e=>/vidange/i.test(e.libelle)&&!/bo[iî]te/i.test(e.libelle);
const nb=(n,d=0)=>(+n).toLocaleString('fr-FR',{minimumFractionDigits:0,maximumFractionDigits:d});   // km, litres : jamais convertis en devise
const colV=id=>`var(--cv-${CATV[id]?id:'autre'})`;
let vehAll=false,vehSel=null,vehQ='',vehShown=60;   // plus d'étiquettes de catégorie (demande du 2026-11-13)
function vehOps(v=VEH()){return v?sorted(all.filter(e=>e.vehicule===v.id&&!e.achat)):[]}   // l'achat du véhicule n'est pas un frais
function chaineKm(list){let prev=null;return list.map(e=>{let diff=null;if(e.km){if(prev!=null)diff=e.km-prev;prev=e.km}return {...e,diff}})}
function statsVeh(items,v=VEH()){
  const total=sum(items),fuel=items.filter(e=>e.cat_vehicule==='carburant'),fuelTot=sum(fuel);
  // pleins sans quantité notée (05/12) : litres ESTIMÉS = montant ÷ prix du litre de l'engin ; le prix moyen ne vient que
  // des pleins aux litres notés (sinon le prix réglé)
  const reels=fuel.filter(e=>e.quantite>0&&e.unite!=='u'),est=fuel.filter(e=>!(e.quantite>0)),q=e=>e.quantite>0?e.quantite:litresDe(e.montant,v);
  const litresEst=est.reduce((a,e)=>a+q(e),0),litres=reels.reduce((a,e)=>a+e.quantite,0)+litresEst,cout=sum(reels);
  const km=items.reduce((a,e)=>a+(e.diff>0?e.diff:0),0),fk=fuel.filter(e=>e.km&&e.unite!=='u').sort((a,b)=>a.km-b.km);
  let conso=null;if(fk.length>=2){const dist=fk[fk.length-1].km-fk[0].km,l=fk.slice(0,-1).reduce((a,e)=>a+q(e),0);if(dist>0)conso=UK(v)==='h'?l/dist:l/dist*100}
  return {total,fuelTot,litres,litresEst,nEst:est.length,prix:cout&&reels.length?cout/reels.reduce((a,e)=>a+e.quantite,0):null,prixRegle:prixLitre(v),km,conso,mois:new Set(items.map(e=>e.date.slice(0,7))).size,n:items.length,inv:ofNat(items,'investissement')};
}
function kmNow(v=VEH()){return Math.max(vidangeDe(v).dernier||0,...vehOps(v).map(e=>e.km||0),0)}
function renderVehicule(){
  const v=VEH();
  ['vehDash','vehRecap','vehVid','vehJournal'].forEach(i=>$(i).hidden=!v);
  if(!v){$('vehHero').innerHTML='<div class="empty">Aucun engin pour l\'instant : voiture, moto, bus, groupe électrogène… Touchez « + Ajouter un engin » ci-dessus.</div>';return}
  const vd=vidangeDe(v),list=chaineKm(vehOps()),k=kmNow();
  /* vidange */
  $('kmNow').textContent=k?nb(k)+' '+UK(v):'—';
  if(vd.prochain&&k){
    const left=vd.prochain-k,span=Math.max(1,vd.prochain-vd.dernier),p=Math.min(100,Math.max(0,(k-vd.dernier)/span*100)),warn=left<=500;
    // pourcentages écrits dans la barre (demande du 2026-11-19) : effectué / restant de l'intervalle ; un segment trop court reste muet
    const pf=Math.round(p),g=$('gauge');g.querySelector('.gfait').style.width=p+'%';g.querySelector('.gfait span').textContent=pf>=10?pf+' %':'';
    g.querySelector('.greste span').textContent=100-pf>=10?(100-pf)+' %':'';g.classList.toggle('warn',warn);
    $('gauge').setAttribute('aria-valuenow',Math.round(p));$('gauge').setAttribute('aria-valuetext',`${Math.round(p)} % de l'intervalle, ${nb(left)} ${UK(v)} avant la vidange`);
    const pill=$('vPill');pill.hidden=!warn;pill.className='pill warn';pill.textContent=left<=0?'Vidange dépassée':'Vidange bientôt';
  }else{const g=$('gauge');g.querySelector('.gfait').style.width='0';g.querySelectorAll('span').forEach(x=>x.textContent='');$('vPill').hidden=true}
  $('tLast').textContent='dernière '+(vd.dernier?nb(vd.dernier)+' '+UK(v):'—');$('tNext').textContent='prochaine '+(vd.prochain?nb(vd.prochain)+' '+UK(v):'—');
  $('vehActs').innerHTML=actionsBien(v);
  $('vehDashNom').innerHTML=`<svg class="ic" style="margin-right:6px" aria-hidden="true" focusable="false"><use href="#${iconeBien(v)}"/></svg>${esc(v.nom)} · ${esc(ENGINS[v.engin]||'Engin')}`;
  /* indicateurs de la période */
  const items=vehAll?list:list.filter(e=>e.date.startsWith(cur.y+'-')),st=statsVeh(items);
  $('vehTitre').innerHTML=`<svg class="ic" style="color:var(--accent);margin-right:6px" aria-hidden="true" focusable="false"><use href="#${iconeBien(v)}"/></svg>${esc(v.nom)} · ${vehAll?'toutes les années':cur.y}`;
  // plus de ligne « N lignes, du … au … » sous le titre (demande du 2026-11-19)
  // couleur : liseré de la catégorie (carburant, entretien) ; comparaisons en vert (mieux) ou rouge (moins bien), avec le signe
  const tile=(l,val,s,o={})=>`<div class="stat"${o.lis?` style="border-left:4px solid ${o.lis};padding-left:8px"`:''}><span class="label">${lblIc(l)}</span><span class="v"${o.col?` style="color:${o.col}"`:''}>${valAbr(l,val)}</span><span class="s">${s}</span></div>`;
  const ent=items.filter(e=>['entretien','reparation','service'].includes(e.cat_vehicule)).reduce((a,e)=>a+e.montant,0);
  const glob=statsVeh(list,v),consoCol=st.conso&&glob.conso&&!vehAll?(st.conso>glob.conso*1.1?'var(--warn)':st.conso<glob.conso*.9?'var(--ok)':''):'';
  // même période de l'année précédente (année en cours : jusqu'au même jour)
  let vs='';if(!vehAll){const y0=cur.y-1,lim=cur.y===now.getFullYear()?`${y0}${today.slice(4)}`:`${y0}-12-31`,av=list.filter(e=>e.date.startsWith(y0+'-')&&e.date<=lim),ta=sum(av);
    if(ta>0){const d=st.total/ta-1;vs=tile(`Vs ${y0}${cur.y===now.getFullYear()?' même période':''}`,pct(d),`${fmtM(ta)} ${U()} en ${y0}`,{col:d>0?'var(--warn)':'var(--ok)'})}}
  // prochaine vidange : date estimée au rythme des 6 derniers mois (km ou heures par jour)
  let pvid='';if(vd.prochain&&k){const left=vd.prochain-k,d0=addJ(today,-182),anc=list.filter(e=>e.km&&e.date>=d0).sort((a,b)=>a.km-b.km)[0];
    const rythme=anc&&k>anc.km?(k-anc.km)/Math.max(1,nbJ(anc.date,today)-1):0;
    if(left<=0)pvid=tile('Prochaine vidange','dépassée',`de ${nb(-left)} ${UK(v)}`,{col:'var(--warn)'});
    else if(rythme>0){const dt=addJ(today,Math.round(left/rythme)),j=nbJ(today,dt)-1;
      pvid=tile('Prochaine vidange',`vers le ${dmy(dt)}`,`dans ${j} jours environ · ${nb(rythme,1)} ${UK(v)}/jour`,{col:j<=30?'var(--warn)':''})}}
  $('vehHero').innerHTML=tile('Dépenses',fmtM(st.total),`${U()}${st.mois?` · ${fmtM(st.total/st.mois)} par mois`:''}`)+vs+
    tile('Carburant',fmtM(st.fuelTot),`${U()} · ${nb(st.litres)} L${st.litresEst?` (dont ${nb(st.litresEst)} L estimés à ${nb(st.prixRegle,2)} F/L)`:''}${st.total?` · ${Math.round(st.fuelTot/st.total*100)} %`:''}`,{lis:colV('carburant')})+
    tile('Entretien et réparations',fmtM(ent),`${U()}${st.total?` · ${Math.round(ent/st.total*100)} % des dépenses`:''}`,{lis:colV('reparation')})+
    tile('Prix moyen du litre',st.prix?fmtM(st.prix):fmtM(st.prixRegle),`${U()}/L · ${st.prix?'pleins aux litres notés':'prix réglé'} · ${CARBURANTS[v.carburant||'essence'].toLowerCase()}`)+tile('Consommation',st.conso?nb(st.conso,1):'—',`${UK(v)==='h'?'L/h':'L/100 km'}${consoCol?` · moyenne ${nb(glob.conso,1)}`:''}`,{col:consoCol})+pvid+
    (UK(v)==='h'?tile('Heures de marche',st.km?nb(st.km):'—',st.km&&st.mois?`h · ${nb(st.km/st.mois)} h/mois`:'h')+tile('Coût par heure',st.km?fmtM(st.total/st.km):'—',`${U()}/h`)
    :tile('Km parcourus',st.km?nb(st.km):'—',st.km&&st.mois?`km · ${nb(st.km/st.mois)} km/mois`:'km')+tile('Coût total par km',st.km?fmtM(st.total/st.km):'—',`${U()}/km${st.km?` · ${fmtM((st.total-st.fuelTot)/st.km)} hors carburant`:''}`));
  /* récapitulatif : mois de l'année, ou années */
  let bk;
  if(vehAll){const ys=[...new Set(list.map(e=>e.date.slice(0,4)))].sort();bk=ys.map(y=>({key:y,label:y,court:y,items:list.filter(e=>e.date.startsWith(y+'-'))}))}
  else bk=MOIS.map((m,i)=>({key:i,label:new Date(cur.y,i,1).toLocaleDateString('fr-FR',{month:'long'}),court:m.slice(0,4),items:items.filter(e=>+e.date.slice(5,7)-1===i)}));
  bk.forEach(b=>{b.st=statsVeh(b.items,v);b.cats={};b.items.forEach(e=>b.cats[e.cat_vehicule]=(b.cats[e.cat_vehicule]||0)+e.montant)});
  $('vehRecTitre').textContent=vehAll?'Récapitulatif annuel':'Récapitulatif mensuel';$('vehRecHint').textContent=vehAll?'Touchez une année pour l\'ouvrir':'Touchez un mois pour filtrer le journal';
  const mx=Math.max(1,...bk.map(b=>b.st.total)),used=CATS_V.filter(c=>items.some(e=>e.cat_vehicule===c.id));
  $('vehChart').style.gridTemplateColumns=`repeat(${bk.length},1fr)`;
  $('vehChart').innerHTML=bk.map(b=>`<div class="vcol${vehSel===b.key?' sel':''}"><button type="button" data-k="${b.key}" aria-label="${esc(b.label)} : ${fmtM(b.st.total)} ${U()}"><span class="vv">${b.st.total?fmtAxeM(b.st.total/DEV.taux):''}</span><div class="vstack" style="height:${b.st.total/mx*78}%">${CATS_V.filter(c=>b.cats[c.id]).map(c=>`<div style="flex:${b.cats[c.id]};background:${colV(c.id)}"></div>`).join('')}</div><span class="m">${esc(b.court)}</span></button></div>`).join('');
  $('vehLegend').innerHTML=used.map(c=>`<span><i class="lk" style="background:${colV(c.id)}" aria-hidden="true"></i>${c.l}</span>`).join('');
  const tot={};used.forEach(c=>tot[c.id]=sum(items.filter(e=>e.cat_vehicule===c.id)));const cell=x=>x?fmtM(x):'–';
  $('vehTbl').innerHTML=!items.length?`<tbody><tr><td class="empty" style="text-align:center">Aucune dépense du véhicule en ${cur.y}.</td></tr></tbody>`:
    `<thead><tr><th>${vehAll?'Année':'Mois'}</th>${used.map(c=>`<th>${c.l}</th>`).join('')}<th>Total</th><th>Litres</th><th>${UK(v)==='h'?'Heures':'Km'}</th>${vehAll?(UK(v)==='h'?'<th>L/h</th><th>Par h</th>':'<th>L/100</th><th>Par km</th>'):''}</tr></thead><tbody>`+
    bk.filter(b=>b.st.n).map(b=>`<tr class="click${vehSel===b.key?' sel':''}" data-k="${b.key}"><td>${esc(b.label)}</td>${used.map(c=>`<td>${cell(b.cats[c.id])}</td>`).join('')}<td><b>${fmtM(b.st.total)}</b></td><td>${b.st.litres?nb(b.st.litres):'–'}</td><td>${b.st.km?nb(b.st.km):'–'}</td>${vehAll?`<td>${b.st.conso?nb(b.st.conso,1):'–'}</td><td>${b.st.km?fmtM(b.st.total/b.st.km):'–'}</td>`:''}</tr>`).join('')+
    `<tr class="tot"><td>Total</td>${used.map(c=>`<td>${cell(tot[c.id])}</td>`).join('')}<td>${fmtM(st.total)}</td><td>${st.litres?nb(st.litres):'–'}</td><td>${st.km?nb(st.km):'–'}</td>${vehAll?`<td>${st.conso?nb(st.conso,1):'–'}</td><td>${st.km?fmtM(st.total/st.km):'–'}</td>`:''}</tr></tbody>`;
  /* vidanges (toutes années) */
  let pv=null;const vr=list.filter(e=>isVidange(e)&&e.km).map(e=>{const r={...e,int:pv!=null?e.km-pv:null};pv=e.km;return r}),ints=vr.filter(r=>r.int!=null).map(r=>r.int);
  $('vidInt').textContent=nb(vd.intervalle);$('vidSub').textContent=ints.length?`intervalle moyen ${nb(moyenne(ints))} ${UK(v)}`:'';
  $('vidTbl').innerHTML=vr.length?`<thead><tr><th>Date</th><th>Nature</th><th>${UK(v)==='h'?'Heures':'Km'}</th><th>Intervalle</th><th>Coût</th></tr></thead><tbody>`+
    vr.slice(-1).map(r=>`<tr><td>${dmy(r.date)}</td><td style="text-align:left;font-family:var(--f-body)">${esc(r.libelle)}</td><td>${nb(r.km)}</td><td class="${r.int>vd.intervalle*1.2?'long':''}">${r.int!=null?nb(r.int)+' '+UK(v):'–'}${r.int>vd.intervalle*1.2?'<span class="sr"> (intervalle trop long)</span>':''}</td><td>${fmtM(r.montant)}</td></tr>`).join('')+
    (vd.prochain?`<tr class="tot"><td>Prochaine</td><td style="text-align:left">prévue</td><td>${nb(vd.prochain)}</td><td>${vd.dernier?nb(vd.prochain-vd.dernier)+' '+UK(v):'–'}</td><td></td></tr>`:'')+'</tbody>'
    :'<tbody><tr><td class="empty" style="text-align:center">Aucune vidange avec compteur enregistrée.</td></tr></tbody>';
  if(vr.length)$('vidTbl').querySelector('tbody tr:first-child td:first-child').innerHTML=`Dernière<br><span class="hint">${dmy(vr[vr.length-1].date)}</span>`;
  /* filtres et journal du véhicule */
  let jl=items.slice().reverse();
  if(vehSel!==null)jl=jl.filter(e=>vehAll?e.date.startsWith(vehSel+'-'):+e.date.slice(5,7)-1===vehSel);
  if(vehQ){const q=normTxt(vehQ);jl=jl.filter(e=>normTxt(e.libelle+' '+e.remarque).includes(q))}
  $('vehJSub').textContent=`${nLignes(jl.length)} · ${fmt(sum(jl))} ${U()}`;
  let html='',jd=null;
  for(const e of jl.slice(0,vehShown)){
    if(e.date!==jd){jd=e.date;html+=`<div class="dayhead"><strong>${new Date(e.date+'T12:00:00').toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long',year:'numeric'})}</strong></div>`}
    const det=[CATV[e.cat_vehicule]?.l||'Autre'].concat(e.nature==='investissement'?['coût du véhicule']:[],e.quantite?[`${nb(e.quantite,2)} ${e.unite==='u'?'u.':'L'}`]:[],e.km?[`${nb(e.km)} ${UK(v)}`]:[],e.diff>0?[`+${nb(e.diff)} ${UK(v)}`]:[]).join(' · ');
    html+=`<div class="item${editId===e.id?' editing':''}" data-id="${e.id}"><button type="button" class="lib"><span class="sr">Modifier : </span><span>${esc(e.libelle)}</span><span class="tag"><span class="dot" aria-hidden="true" style="background:${colV(e.cat_vehicule)}"></span>${esc(det)}${e.remarque&&!/^carnet du véhicule \S+$/.test(e.remarque)?` · ${esc(e.remarque.replace(/ ?·? ?carnet du véhicule \S+/,''))}`:''}${tagHeure(e)}</span></button><span class="amt">${fmt(e.montant)}<span class="sr"> ${U()}</span></span><button type="button" class="del" data-del="${e.id}" aria-label="Supprimer ${esc(e.libelle)}">✕</button></div>`;
  }
  $('vehList').innerHTML=jl.length?html:'<div class="empty">Aucune dépense du véhicule pour ce filtre.</div>';
  $('vehMore').hidden=jl.length<=vehShown;$('vehMore').textContent=`Afficher plus (${jl.length-vehShown} restantes)`;
}
function choixBucketVeh(k){if(vehAll){cur.y=+k;vehAll=false;vehSel=null}else vehSel=vehSel===k?null:k;render();if(vehSel!==null)allerJournal('vehJournal')}
$('vehChart').addEventListener('click',ev=>{const b=ev.target.closest('[data-k]');if(b)choixBucketVeh(vehAll?b.dataset.k:+b.dataset.k)});
$('vehTbl').addEventListener('click',ev=>{const t=ev.target.closest('tr[data-k]');if(t)choixBucketVeh(vehAll?t.dataset.k:+t.dataset.k)});
let vqT;$('vq').addEventListener('input',()=>{clearTimeout(vqT);vqT=setTimeout(()=>{vehQ=$('vq').value.trim();render()},200)});
$('vehMore').onclick=()=>{vehShown+=150;render()};
$('vehAn').onclick=()=>{vehAll=false;vehSel=null;render()};
$('vehTout').onclick=()=>{vehAll=true;vehSel=null;render()};

/* ajouter un engin depuis la rubrique Engins */
/* repères de vidange (Mes biens › Engins › Modifier les repères de vidange) */
function openVidange(){const v=VEH(),vd=vidangeDe(v);$('vidVehNom').textContent=v?v.nom:'aucun engin (Comptes et biens › rôle « Engin »)';$('vidForm').hidden=!v;
  $('vidPanel').dataset.v=v?v.id:'';$('vidChoix').hidden=true;   // l'engin est celui affiché dans Engins
 $('vidVeh').innerHTML=VEHS().map(b=>`<option value="${b.id}"${v&&b.id===v.id?' selected':''}>${esc(b.nom)}</option>`).join('');
  const u=UK(v);$('sIntLab').textContent=`Intervalle de vidange (${u})`;$('sLastLab').textContent=`Dernière vidange (${u})`;$('sNextLab').textContent=`Prochaine vidange (${u})`;
  $('sInt').value=vd.intervalle||'';$('sLast').value=vd.dernier||'';$('sNext').value=vd.prochain||''}
['sInt','sLast'].forEach(i=>$(i).addEventListener('input',()=>{const a=num($('sInt').value),b=num($('sLast').value);if(a>0&&b>0)$('sNext').value=b+a}));
$('vidVeh').addEventListener('change',()=>{choisirEngin($('vidVeh').value);openVidange();render()});
/* repères de vidange : dans Engins, pour l'engin affiché (2026-11-27 ; avant : onglet « Repères vidange » des réglages) */
$('vidModif').onclick=()=>{const p=$('vidPanel'),o=p.hidden;if(o)openVidange();p.hidden=!o;$('vidModif').setAttribute('aria-expanded',o);if(o)$('sInt').focus()};
async function enregistrerVidange(vd,v=VEH()){if(!v)return;await api.params({biens:BIENS.map(b=>b.id===v.id?{...b,vidange:vd}:b)})}
$('vidForm').addEventListener('submit',async ev=>{ev.preventDefault();
  const vd={intervalle:Math.round(num($('sInt').value))||3000,dernier:Math.round(num($('sLast').value))||0,prochain:Math.round(num($('sNext').value))||0};
  try{await enregistrerVidange(vd);await charger();$('vidMsg').textContent='';$('vidPanel').hidden=true;$('vidModif').setAttribute('aria-expanded',false);status('Repères de vidange enregistrés.')}catch(e){$('vidMsg').textContent=e.message}});

/* ================= carnet de la maison ================= */
/* La maison est un bien marqué « maison » ; ses travaux sont des investissements dans ce bien,
   classés par cat_maison. Le bien porte projet = {budget, echeance, note} pour les perspectives. */
const CATS_M=[{id:'terrain',l:'Terrain'},{id:'administratif',l:'Administratif'},{id:'arrosage',l:'Arrosage'},{id:'eau',l:'Eau, pompe, forage'},{id:'maconnerie',l:'Maçonnerie'},
  {id:'materiaux',l:'Matériaux'},{id:'electricite',l:'Électricité'},{id:'main-oeuvre',l:'Main-d\'œuvre'},{id:'outils',l:'Matériel et outils'},{id:'autre',l:'Autre'}];
const CATM=Object.fromEntries(CATS_M.map(c=>[c.id,c]));
const MOTS_CATM=[['terrain',['achat terrain','bornage','lotissement']],['administratif',['titre foncier','permis','notaire','mairie','cadastre','dossier','timbre']],
  ['main-oeuvre',['main d','main-d','ouvrier','gardien','manoeuvre','manœuvre','tâcheron','tacheron']],   // avant maçonnerie : « main-d'œuvre maçon »
  ['outils',['outil','pelle','pioche','truelle','brouette','marteau','burin','scie','machette','houe','daba','râteau','rateau','niveau à','cordeau','décamètre','decametre','mètre ruban','tamis']],   // 09/12 : matériel et outils
  ['arrosage',['arrosage','arroser']],['eau',['pompe','forage','puits','citerne','robinet','eau']],
  ['maconnerie',['fondation','maçon','macon','brique','parpaing','béton','beton','dalle','mur','trou','fouille']],
  ['materiaux',['ciment','sable','gravier','fer ','tôle','tole','bois','planche','matériau','materiau']],['electricite',['électric','electric','câble','cable','solaire','panneau']]];
// matériaux achetés (22/12, demande de l'utilisateur) : par type, quantité par unité, montant, prix moyen (lignes avec quantité)
function tableMateriaux(ops){const G={};
  for(const e of ops){if(e.nature!=='investissement'||!e.materiau)continue;const x=G[e.materiau]=G[e.materiau]||{mont:0,n:0,u:{},sans:0};x.mont+=e.montant;x.n++;
    if(e.quantite>0){const y=x.u[e.unite]=x.u[e.unite]||{q:0,m:0};y.q+=e.quantite;y.m+=e.montant}else{x.sans+=e.montant;if(estComplement(e))x.cpl=(x.cpl||0)+e.montant}}
  // 28/12 : complément (estComplement) d'un type acheté dans une seule unité : compris dans le prix moyen
  for(const id in G){const x=G[id],us=Object.values(x.u);if(x.cpl&&us.length===1){us[0].m+=x.cpl;x.compris=true}}
  const ids=MATERIAUX.map(m=>m.id).filter(id=>G[id]);if(!ids.length)return '';const q2=v=>Math.round(v*100)/100,tot=ids.reduce((a,id)=>a+G[id].mont,0);
  // replié par défaut (24/12, demande de l'utilisateur) ; reste ouvert d'un rendu à l'autre une fois déplié (matOuvert)
  return html`<details class="matdet"${matOuvert?brut(' open'):''}><summary><span class="csous">${icn('i-chantier')}Matériaux achetés</span> <span class="hint">${ids.length} type${ids.length>1?'s':''} · ${fmtM(tot)} ${U()}</span></summary><div class="tbl cartes"><table class="mattbl"><thead><tr><th>Type</th><th>Quantité</th><th>Montant</th><th>Prix moyen</th></tr></thead><tbody>${ids.map(id=>{const x=G[id],us=Object.entries(x.u);
    return html`<tr><td>${nomMat(id)}<span class="hint"> · ${x.n} achat${x.n>1?'s':''}</span></td><td>${us.length?us.map(([u,y])=>fmtQte(q2(y.q),u)).join(' + '):'–'}</td><td>${fmtM(x.mont)}${x.sans&&us.length?html`<span class="hint"> dont ${fmtM(x.sans)} sans quantité${x.compris?(x.cpl===x.sans?', compris dans le prix moyen':html`, dont ${fmtM(x.cpl)} de complément compris dans le prix moyen`):''}</span>`:''}</td><td>${us.length?us.map(([u,y])=>`${fmtC(Math.round(y.m/y.q))} F / ${libUnite(u,1)}`).join(' · '):'–'}</td></tr>`})}</tbody></table></div></details>`}
let matOuvert=false;
document.addEventListener('toggle',ev=>{if(ev.target.classList&&ev.target.classList.contains('matdet'))matOuvert=ev.target.open},true);
function guessCatM(lib){const L=String(lib||'').toLowerCase();for(const [c,ms] of MOTS_CATM)if(ms.some(m=>L.includes(m)))return c;return 'autre'}
const MAISONS=()=>BIENS.filter(b=>b.maison);
const MAISON=()=>{const l=MAISONS();return l.find(b=>b.id===maiSelId)||l[0]||null};
function choisirMaison(id){maiSelId=id;memo('appya-maison',id);maiSel=null}
const colM=id=>`var(--cm-${CATM[id]?id:'autre'})`;
let maiAll=true,maiSel=null;   // plus d'étiquettes de catégorie (demande du 2026-11-13)
function maiOps(){const m=MAISON();return m?sorted(all.filter(e=>e.nature==='investissement'&&e.bien===m.id&&!e.achat)):[]}   // travaux : sans l'achat
function renderMaison(){
  const m=MAISON();
  ['maiDash','maiFiche','maiRecap','maiPersp','maiJournal'].forEach(i=>$(i).hidden=!m);if(m)renderFicheMaison(m);
  if(!m){$('maiHero').innerHTML='<div class="empty">Aucune maison. Dans Données et réglages › Comptes et biens, ajoutez le terrain ou la maison et choisissez son rôle « Maison ».</div>';return}
  const s=etatBien(m),ops=maiOps(),PS=m.projets||[],seul=PS.length<=1;
  // 07/12 : seuls les investissements rattachés à un projet comptent pour son budget (les autres : frais, terrain…)
  const depPj=clesProjets(m).map(projetParCle).filter(Boolean).reduce((a,P)=>a+P.dep,0);
  // plusieurs projets (06/12) : budget des travaux = somme des budgets ; échéance, statut et avancement : ceux du premier projet
  // quand il est seul (sinon chaque projet a sa carte, listée sous la jauge)
  const pj={budget:0,echeance:'',note:'',...(PS[0]||{}),budget:PS.reduce((a,p)=>a+(+p.budget||0),0)};if(!seul){pj.echeance=PS.map(p=>p.echeance).filter(Boolean).sort().pop()||'';delete pj.avancement;delete pj.statut}
  /* bandeau : coût et valeur */
  $('maiNom').innerHTML=`${icnB(iconeBien(m))} ${esc(m.nom)}`;$('maiActs').innerHTML=actionsBien(m);
  $('maiCout').innerHTML=`${fmtM(s.cout)}<small>${esc(U())}</small>`;
  $('maiAchat').textContent=`terrain ${fmtM(s.prix)} ${U()}${m.date_achat?` (acheté le ${dmy(m.date_achat)}${s.achatNote?', noté au journal':''})`:s.achatNote?' (noté au journal)':''} + travaux ${fmtM(s.I)} ${U()}`;
  $('maiValeur').textContent=`${fmtM(s.V!==null?s.V:s.cout)} ${U()}`;
  $('maiValeurS').textContent=s.V!==null?`estimée le ${dmy(s.est.date)} · ${s.pv>=0?'plus':'moins'}-value ${sgnM(s.pv)} ${U()}${s.taux!==null?` · ${pct(s.taux)} par an`:''}`:'coût de revient, faute d\'estimation : notez la valeur dans Mes finances › Patrimoine';
  /* indicateurs de la période */
  const items=maiAll?ops:ops.filter(e=>e.date.startsWith(cur.y+'-')),tot=sum(items),nmois=new Set(items.map(e=>e.date.slice(0,7))).size;
  const pc={};items.forEach(e=>pc[e.cat_maison||'autre']=(pc[e.cat_maison||'autre']||0)+e.montant);const top=Object.entries(pc).sort((a,b)=>b[1]-a[1])[0];
  $('maiTitre').innerHTML=`${icnB(iconeBien(m),'bico')} ${esc(m.nom)} · ${maiAll?'depuis le début':cur.y}`;
  $('maiSub').textContent=items.length?`${items.length} dépense${items.length>1?'s':''} de travaux, du ${dmy(items[0].date)} au ${dmy(items[items.length-1].date)}`:'';
  const tile=(l,val,sub)=>`<div class="stat"><span class="label">${lblIc(l)}</span><span class="v">${valAbr(l,val)}</span><span class="s">${sub}</span></div>`;
  $('maiHero').innerHTML=tile('Travaux',fmtM(tot),`${U()} · ${items.length} opérations`)+tile('Par mois de travaux',nmois?fmtM(tot/nmois):'—',`${U()} · ${nmois} mois avec dépense`)+
    tile('Poste principal',top?`<span style="font-family:var(--f-body)">${esc(CATM[top[0]].l)}</span>`:'—',top?`${fmtM(top[1])} ${U()} · ${Math.round(top[1]/tot*100)} %`:'')+
    tile('Part du terrain',s.cout?Math.round(s.prix/s.cout*100)+' %':'—','du coût de revient');
  /* récapitulatif : années, ou mois de l'année */
  let bk;
  if(maiAll){const ys=[...new Set(ops.map(e=>e.date.slice(0,4)))].sort();bk=ys.map(y=>({key:y,label:y,court:y,items:ops.filter(e=>e.date.startsWith(y+'-'))}))}
  else bk=MOIS.map((x,i)=>({key:i,label:new Date(cur.y,i,1).toLocaleDateString('fr-FR',{month:'long'}),court:x.slice(0,4),items:items.filter(e=>+e.date.slice(5,7)-1===i)}));
  bk.forEach(b=>{b.tot=sum(b.items);b.cats={};b.items.forEach(e=>{const c=e.cat_maison||'autre';b.cats[c]=(b.cats[c]||0)+e.montant})});
  $('maiRecTitre').textContent=maiAll?'Travaux par année':'Travaux par mois';
  const mx=Math.max(1,...bk.map(b=>b.tot)),used=CATS_M.filter(c=>items.some(e=>(e.cat_maison||'autre')===c.id));
  $('maiChart').style.gridTemplateColumns=`repeat(${Math.max(1,bk.length)},1fr)`;
  $('maiChart').innerHTML=bk.map(b=>`<div class="vcol${maiSel===b.key?' sel':''}"><button type="button" data-k="${b.key}" aria-label="${esc(b.label)} : ${fmtM(b.tot)} ${U()}"><span class="vv">${b.tot?fmtAxeM(b.tot/DEV.taux):''}</span><div class="vstack" style="height:${b.tot/mx*78}%">${CATS_M.filter(c=>b.cats[c.id]).map(c=>`<div style="flex:${b.cats[c.id]};background:${colM(c.id)}"></div>`).join('')}</div><span class="m">${esc(b.court)}</span></button></div>`).join('');
  $('maiLegend').innerHTML=used.map(c=>`<span><i class="lk" style="background:${colM(c.id)}" aria-hidden="true"></i>${esc(c.l)}</span>`).join('');
  const cell=x=>x?fmtM(x):'–';
  $('maiTbl').innerHTML=!items.length?`<tbody><tr><td class="empty" style="text-align:center">Aucuns travaux ${maiAll?'notés':'en '+cur.y}.</td></tr></tbody>`:
    `<thead><tr><th>${maiAll?'Année':'Mois'}</th>${used.map(c=>`<th>${esc(c.l)}</th>`).join('')}<th>Total</th></tr></thead><tbody>`+
    bk.filter(b=>b.tot).map(b=>`<tr class="click${maiSel===b.key?' sel':''}" data-k="${b.key}"><td>${esc(b.label)}</td>${used.map(c=>`<td>${cell(b.cats[c.id])}</td>`).join('')}<td><b>${fmtM(b.tot)}</b></td></tr>`).join('')+
    `<tr class="tot"><td>Total</td>${used.map(c=>`<td>${cell(pc[c.id])}</td>`).join('')}<td>${fmtM(tot)}</td></tr></tbody>`;
  $('maiMat').innerHTML=String(tableMateriaux(items));
  /* perspectives : rythme d'investissement, budget du projet, échéance, valeur projetée */
  const p=[],il=addJ(today,-364),inv12=sum(ops.filter(e=>e.date>=il)),prem=ops[0]?ops[0].date:'',ans=prem?Math.max(1/12,(nbJ(prem,today)-1)/365.25):0,parAn=ans?s.I/ans:0;
  const rythme=inv12||parAn,src=inv12?'des 12 derniers mois':'moyen depuis le début des travaux';
  if(ops.length)p.push(`Rythme des travaux : ${fmtM(inv12)} ${U()} sur les 12 derniers mois ; ${fmtM(parAn)} ${U()} par an en moyenne depuis le ${dmy(prem)}.`);
  let jauge='';
  if(pj.budget>0){
    const reste=Math.max(0,pj.budget-depPj),av=Math.min(100,depPj/pj.budget*100);
    jauge=`<div class="mjauge"><div class="mjauge-t"><b>Budget des projets${seul?'':` (${PS.length} projets)`}</b><span>${fmtM(depPj)} / ${fmtM(pj.budget)} ${U()} · ${Math.round(av)} %</span></div><div class="gauge maigauge" role="meter" aria-label="Avancement du budget des projets" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(av)}"><div style="width:${av}%"></div></div></div>`;
    if(reste<=0)p.push(`Le budget des projets (${fmtM(pj.budget)} ${U()}) est atteint${depPj>pj.budget?`, dépassé de ${fmtM(depPj-pj.budget)} ${U()}`:''}.`);
    else{
      p.push(`Reste à investir : ${fmtM(reste)} ${U()} sur un budget de ${fmtM(pj.budget)} ${U()}.`);
      if(rythme>0){const a=reste/rythme,fin=new Date(now.getTime()+a*365.25*864e5);p.push(`Au rythme ${src} (${fmtM(rythme)} ${U()} par an), les travaux seraient financés vers ${fin.toLocaleDateString('fr-FR',{month:'long',year:'numeric'})}, dans environ ${a<1?Math.max(1,Math.round(a*12))+' mois':fmt1(a)+' ans'}.`)}
      if(pj.echeance&&pj.echeance>today){const mo=Math.max(1,(nbJ(today,pj.echeance)-1)/30.44),besoin=reste/mo;
        p.push(`Pour finir à l'échéance du ${dmy(pj.echeance)}, il faudrait investir environ ${fmtM(besoin)} ${U()} par mois, contre ${fmtM(rythme/12)} ${U()} au rythme ${src}${besoin>rythme/12*1.1?' : il faudra accélérer':''}.`)}
      else if(pj.echeance)p.push(`L'échéance du ${dmy(pj.echeance)} est passée : mettez-la à jour dans menu ≡ › Événements et projets › Projets.`);
    }
  }else p.push('Fixez un budget et une échéance à un projet (« Nouveau projet » ci-dessus, ou menu ≡ › Événements et projets) : l\'avancement et la date d\'achèvement s\'afficheront ici.');
  // avancement déclaré (04/12) : coût final estimé = investi ÷ part réalisée, comparé au budget
  if(pj.avancement>0&&pj.avancement<100&&depPj>0){const fin=depPj/(pj.avancement/100);
    p.push(`Travaux réalisés à ${pj.avancement} % pour ${fmtM(depPj)} ${U()} rattachés au projet : à ce rythme, le projet coûterait environ ${fmtM(fin)} ${U()} au total${pj.budget?(fin>pj.budget*1.05?`, soit ${fmtM(fin-pj.budget)} ${U()} de plus que le budget : à surveiller`:fin<pj.budget*.95?`, sous le budget de ${fmtM(pj.budget-fin)} ${U()}`:', dans le budget'):''}.`)}
  if(pj.statut==='pause')p.push('Projet en pause : les projections de rythme supposent une reprise des investissements.');
  if(s.taux!==null&&s.V)p.push(`Valeur projetée au taux observé (${pct(s.taux)} par an) : environ ${fmtM(s.V*(1+s.taux))} ${U()} dans un an et ${fmtM(s.V*Math.pow(1+s.taux,5))} ${U()} dans cinq ans. C'est une extrapolation d'une seule estimation, à revoir à chaque nouvelle valeur notée.`);
  else p.push('Notez une valeur actuelle (Mes finances › Patrimoine › Mettre à jour la valeur) pour calculer l\'appréciation et la valeur projetée.');
  if(pc.autre&&tot)p.push(`${fmt1(pc.autre/tot*100)} % des travaux de la période sont sans détail (« Autre ») : préciser le libellé (ciment, main-d'œuvre, brique…) rendra l'analyse par poste plus juste.`);
  const lpj=clesProjets(m).map(projetParCle).filter(Boolean);
  const listePj=`<h3 class="csous">${icn('i-chantier')}Projets${lpj.length?` (${lpj.length})`:''} <span class="hint">· touchez un projet pour son suivi et ce qui reste à faire</span></h3>`+pjCartes(m,false)+
    `<div class="row"><button type="button" class="btn ghost small" data-pjnouv="${m.id}">${icn('i-plus')}<span>Nouveau projet</span></button></div>`;
  $('maiPerspTxt').innerHTML=`<div class="row"><button type="button" class="btn small" data-pjdep="${m.id}">${icn('i-plus')}<span>Investir (travaux, achats…)</span></button></div>`+jauge+(seul?suiviProjet(pj)+(pj.note?`<p class="hint">Projet : ${esc(pj.note)}</p>`:''):'')+listePj+`<ul class="analyse">${p.map(t=>`<li>${esc(t)}</li>`).join('')}</ul>`;
  /* filtres et journal */
  let jl=items.slice().reverse();
  if(maiSel!==null)jl=jl.filter(e=>maiAll?e.date.startsWith(maiSel+'-'):+e.date.slice(5,7)-1===maiSel);
  $('maiJSub').textContent=`${nLignes(jl.length)} · ${fmt(sum(jl))} ${U()}`;
  $('maiList').innerHTML=jl.length?jl.map(e=>`<div class="item${editId===e.id?' editing':''}" data-id="${e.id}"><button type="button" class="lib"><span class="sr">Modifier : </span><span>${esc(e.libelle)}</span><span class="tag"><span class="dot" aria-hidden="true" style="background:${colM(e.cat_maison)}"></span>${esc((CATM[e.cat_maison]||CATM.autre).l)}${tagMat(e)?' · '+esc(tagMat(e)):''} · ${dmy(e.date)} · ${esc(nomCpt(e.compte))}${e.remarque?` · ${esc(e.remarque)}`:''}${tagHeure(e)}</span></button><span class="amt">${fmt(e.montant)}<span class="sr"> ${U()}</span></span><button type="button" class="del" data-del="${e.id}" aria-label="Supprimer ${esc(e.libelle)}">✕</button></div>`).join(''):'<div class="empty">Aucuns travaux pour ce filtre.</div>';
}
function choixBucketMai(k){if(maiAll){cur.y=+k;maiAll=false;maiSel=null}else maiSel=maiSel===k?null:k;render();if(maiSel!==null)allerJournal('maiJournal')}
$('maiChart').addEventListener('click',ev=>{const b=ev.target.closest('[data-k]');if(b)choixBucketMai(maiAll?b.dataset.k:+b.dataset.k)});
$('maiTbl').addEventListener('click',ev=>{const t=ev.target.closest('tr[data-k]');if(t)choixBucketMai(maiAll?t.dataset.k:+t.dataset.k)});
$('maiAn').onclick=()=>{maiAll=false;maiSel=null;render()};
$('maiTout').onclick=()=>{maiAll=true;maiSel=null;render()};

/* projets (fiches, carte d'un projet, « Investir ») : dans projets.js (11/12) */
/* ================= fiche du terrain et documents (2026-12-01, demande de l'utilisateur) =================
   Maison : position GPS (lien vers la carte), superficie, longueur × largeur ; documents scannés (croquis, attestation de
   vente, titre foncier, arrêté de gré à gré, quittance…). Fichiers : sur l'ordinateur et le téléphone relié, dans
   donnees/documents (POST/GET/DELETE /api/documents) ; version autonome, dans l'appareil (IndexedDB « doc:<id> »). */
const TYPES_DOC=['Croquis','Attestation de vente','Titre foncier','Arrêté de gré à gré','Quittance de paiement','Permis de construire','Plan','Photo'];
const m2=v=>`${nb(v,2)} m²`;
function renderFicheMaison(m){
  const kv=(l,v)=>`<div class="kv"><span>${l}</span><b>${v}</b></div>`;
  const gps=m.gps?`<a href="https://www.openstreetmap.org/?mlat=${encodeURIComponent(m.gps.split(',')[0].trim())}&amp;mlon=${encodeURIComponent((m.gps.split(',')[1]||'').trim())}#map=18/${encodeURIComponent(m.gps.split(',')[0].trim())}/${encodeURIComponent((m.gps.split(',')[1]||'').trim())}" target="_blank" rel="noopener">${esc(m.gps)} ↗</a>`:'<span class="hint">non renseignée</span>';
  const dim=m.longueur&&m.largeur?`${nb(m.longueur,2)} m × ${nb(m.largeur,2)} m`:'<span class="hint">non renseignées</span>';
  const sup=m.superficie?m2(m.superficie)+(m.superficie>=10000?` (${nb(m.superficie/10000,2)} ha)`:''):m.longueur&&m.largeur?m2(m.longueur*m.largeur):'<span class="hint">non renseignée</span>';
  $('maiFicheTxt').innerHTML=(m.lieu?kv('Lieu',esc(m.lieu)):'')+(m.reference?kv('Référence',esc(m.reference)):'')+kv('Position GPS',gps)+kv('Superficie',sup)+kv('Dimensions',dim)+
    (m.vendeur?kv('Acheté auprès de',esc(m.vendeur)):'')+(m.note?`<p class="hint">${esc(m.note)}</p>`:'');
  $('maiFicheMod').dataset.id=m.id;
  const docs=m.documents||[];
  $('maiDocs').innerHTML=docs.length?docs.map(d=>`<div class="histrow ligne"><span><b>${esc(d.type)}</b> <span class="hint">${esc(d.nom)}${d.date?` · ajouté le ${dmy(d.date)}`:''}${d.taille?` · ${nb(d.taille/1e6,1)} Mo`:''}</span></span><span class="savbtns"><button type="button" class="btn ghost small" data-docvoir="${d.id}">Ouvrir</button><button type="button" class="btn ghost small" data-docsup="${d.id}">Supprimer</button></span></div>`).join('')
    :'<p class="hint">Aucun document : croquis, attestation de vente, titre foncier, arrêté de gré à gré, quittance…</p>';
  if(!$('docType').options.length)$('docType').innerHTML=TYPES_DOC.map(t=>`<option>${t}</option>`).join('')+'<option value="">Autre…</option>';
}
$('maiFicheMod').onclick=()=>modifierBien($('maiFicheMod').dataset.id);
$('docType').onchange=()=>{$('docTypeAutre').hidden=$('docType').value!=='';if(!$('docTypeAutre').hidden)$('docTypeAutre').focus()};
$('docAjouter').onclick=()=>$('docFichier').click();
$('docFichier').onchange=async ev=>{const f=ev.target.files[0];ev.target.value='';const m=MAISON();if(!f||!m)return;
  const type=$('docType').value||$('docTypeAutre').value.trim()||'Autre';$('docMsg').textContent='Enregistrement…';
  try{await docAjouter(m,f,type);await charger();$('docMsg').textContent=`« ${type} » ajouté.`}catch(e){$('docMsg').textContent='Document non ajouté : '+e.message}};
$('maiDocs').addEventListener('click',async ev=>{const b=ev.target.closest('[data-docvoir],[data-docsup]');if(!b)return;const m=MAISON();if(!m)return;
  const d=(m.documents||[]).find(x=>x.id===(b.dataset.docvoir||b.dataset.docsup));if(!d)return;
  if(b.dataset.docvoir){try{await docOuvrir(d)}catch(e){$('docMsg').textContent='Ouverture impossible : '+e.message}return}
  if(!b.classList.contains('armed')){b.classList.add('armed');b.textContent='Supprimer ?';return}
  try{await docSupprimer(m,d);await charger();$('docMsg').textContent=`« ${d.type} » supprimé.`}catch(e){$('docMsg').textContent=e.message}});
async function docAjouter(m,f,type){
  if(f.size>20e6)throw new Error('fichier trop lourd (20 Mo au plus).');
  if(!(f.type.startsWith('image/')||f.type==='application/pdf'))throw new Error('seuls les images et les PDF sont acceptés.');
  if(MODE_AUTONOME){const id=[...crypto.getRandomValues(new Uint8Array(8))].map(x=>x.toString(16).padStart(2,'0')).join('');
    await kvSet('doc:'+id,{blob:f,mime:f.type,nom:f.name});
    try{await api.params({biens:BIENS.map(x=>x.id!==m.id?x:{...x,documents:(x.documents||[]).concat([{id,type,nom:f.name,date:today,mime:f.type,taille:f.size}])})})}
    catch(e){await kvDel('doc:'+id);throw e}return}
  let r;try{r=await fetch(`/api/documents?bien=${encodeURIComponent(m.id)}&type=${encodeURIComponent(type)}&nom=${encodeURIComponent(f.name)}`,{method:'POST',headers:{'Content-Type':f.type},body:f})}
  catch(e){throw new Error(MODE_SYNC?"l'ordinateur n'est pas joignable (les documents sont rangés sur l'ordinateur).":'le serveur ne répond pas.')}
  const j=await r.json().catch(()=>null);if(!r.ok)throw new Error((j&&j.erreur)||('erreur '+r.status));
  if(MODE_SYNC)await synchroniser()}
async function docOuvrir(d){
  let url;
  if(MODE_AUTONOME){const x=await kvGet('doc:'+d.id);if(!x)throw new Error('fichier absent de cet appareil.');url=URL.createObjectURL(x.blob)}
  else url='/api/documents/'+d.id;
  if(window.Capacitor&&MODE_AUTONOME){const x=await kvGet('doc:'+d.id);await enregistrerFichier(d.nom||'document',x.blob);return}
  const a=document.createElement('a');a.href=url;a.target='_blank';a.rel='noopener';document.body.appendChild(a);a.click();a.remove();
  if(MODE_AUTONOME)setTimeout(()=>URL.revokeObjectURL(url),60000)}
async function docSupprimer(m,d){
  if(MODE_AUTONOME){await api.params({biens:BIENS.map(x=>x.id!==m.id?x:{...x,documents:(x.documents||[]).filter(y=>y.id!==d.id)})});await kvDel('doc:'+d.id);return}
  let r;try{r=await fetch('/api/documents/'+d.id,{method:'DELETE'})}catch(e){throw new Error("l'ordinateur n'est pas joignable.")}
  const j=await r.json().catch(()=>null);if(!r.ok)throw new Error((j&&j.erreur)||('erreur '+r.status));if(MODE_SYNC)await synchroniser()}

/* achat d'un bien (2026-12-01, puis 05/12 : demande de l'utilisateur, prix fixé et paiement en tranches) : prix d'achat, date,
   vendeur (gardés dans la fiche), paiement en une seule tranche (défaut : tout le prix est noté au journal) ou en plusieurs
   tranches (premier versement noté, b.tranches = {echeance} : le reste est une dette envers le vendeur, voir etatAchat).
   Le prix n'est compté qu'une fois dans le coût de revient (etatBien). */
let achatBien=null;
function ouvrirAchat(id){const b=BIEN[id];if(!b)return;achatBien=id;$('achatForm').reset();$('achatTitre').textContent=`Noter l'achat de « ${b.nom} »`;
  $('aPrix').value=b.prix_achat?versSaisie(b.prix_achat):'';$('aDate').value=b.date_achat&&b.date_achat<=today?b.date_achat:today;$('aVendeur').value=b.vendeur||'';
  $('aCpt').innerHTML=MES().map(c=>`<option value="${c.id}">${esc(c.nom)}</option>`).join('');
  document.querySelectorAll('#achatForm .uS-court').forEach(x=>x.textContent=U_SAISIE());
  majAchatDlg();$('aMsg').textContent='';if(typeof $('dlgAchat').showModal==='function')$('dlgAchat').showModal();(b.prix_achat?$('aCpt'):$('aPrix')).focus()}
function lireAchat(){const prix=$('aPrix').value.trim()?montantSaisi($('aPrix').value):NaN,t=$('aMode').value==='tranches',
    paye=!t?prix:$('aPaye').value.trim()?montantSaisi($('aPaye').value):0;return {prix,paye,reste:prix-paye,t}}
function majAchatDlg(){const v=lireAchat();$('wAPaye').hidden=$('wAReste').hidden=!v.t;$('wAEch').hidden=!(v.t&&v.reste>0);
  $('aReste').value=isFinite(v.reste)?fmtC(Math.max(0,v.reste))+' FCFA':''}
['aPrix','aPaye','aMode'].forEach(i=>$(i).addEventListener(i==='aMode'?'change':'input',majAchatDlg));
$('aAnnuler').onclick=()=>$('dlgAchat').close();
$('achatForm').addEventListener('submit',async ev=>{ev.preventDefault();const b=BIEN[achatBien];if(!b)return;
  const v=lireAchat(),date=$('aDate').value,vendeur=$('aVendeur').value.trim(),compte=$('aCpt').value,msg=t=>{$('aMsg').textContent=t};
  if(!(v.prix>0))return msg("Prix d'achat invalide.");if(!(v.paye>=0)||v.paye>v.prix)return msg("Le premier versement va de 0 au prix d'achat.");
  if(!date)return msg("Date de l'achat ?");if(date>today)return msg('La date ne peut pas être dans le futur.');
  if(v.paye>0&&!compte)return msg('Payé avec quel compte ?');if(etatBien(b).achatNote)return msg("L'achat de ce bien est déjà noté au journal.");
  const y={...b,prix_achat:v.prix,date_achat:date,...(vendeur?{vendeur}:{})};if(v.reste>0)y.tranches={echeance:$('aEch').value||''};else delete y.tranches;
  try{await api.params({biens:BIENS.map(x=>x.id===b.id?y:x)});
    if(v.paye>0)await api.add({date,montant:v.paye,libelle:`achat ${b.nom}${vendeur?' à '+vendeur:''}`,nature:'investissement',bien:b.id,achat:true,compte,cree:new Date().toISOString()});
    $('dlgAchat').close();await charger();
    status(`Achat de « ${b.nom} » : ${fmtC(v.prix)} FCFA${v.paye>0?`, ${fmtC(v.paye)} FCFA notés au journal sur ${nomCpt(compte)}`:''}${v.reste>0?` ; reste à payer ${fmtC(v.reste)} FCFA${vendeur?' à '+vendeur:''}`:''}.`)}
  catch(e){msg(e.message)}});
document.addEventListener('click',ev=>{const a=ev.target.closest('[data-achat]');if(a){ev.preventDefault();ev.stopPropagation();ouvrirAchat(a.dataset.achat)}},true);
/* ================= vue Foyer (Mes finances › Foyer, 2026-11-27) =================
   Dépenses (courantes et exceptionnelles, vos comptes, depuis le début du suivi) réparties selon « pour » : le commun de
   chaque foyer, chaque membre (part égale quand une dépense vise plusieurs membres), et vous (« Moi »). */
let foyMode='mois';
function partsPour(items){const r={};
  const add=(k,e,v)=>{const x=r[k]=r[k]||{tot:0,cats:{},n:0};x.tot+=v;x.cats[e.categorie]=(x.cats[e.categorie]||0)+v;x.n++};
  for(const e of items){if(e.nature!=='depense'||!perso(e))continue;const p=pourDe(e);if(!p.length){if((CAT[e.categorie]||{}).pour!=='general')add('_hors',e,e.montant)}else p.forEach(id=>add(id,e,e.montant/p.length))}
  return r}
// part de chacun (demande du 19/12) : le commun d'un foyer est réparti entre ses membres déclarés ; un foyer sans membre
// garde son commun. Moi = chef de famille, membre de CHAQUE foyer (24/12, demandes de l'utilisateur, règle « tout mis en
// commun ») : vos dépenses ÷ nombre de foyers (« apport ») s'AJOUTENT au commun du foyer, et ce total se partage avec des poids
// 1/n pour chaque membre déclaré et 1/(nombre de foyers × n) pour vous, ramenés à 1 : un foyer de 3 membres → 4 parts égales ;
// 2 foyers → vous pesez ½. Le total du foyer ne change pas (membres + commun + apport). {tot, propre, commun, cats} par
// membre, « moi » (toutes vos dépenses) et « moi:<foyer> » (propre 0, commun = sa part, apport).
function poidsCommun(f){const n=f.membres.length,w=n&&FOYERS.length?1/FOYERS.length:0,den=n+w;return {n,w,den,membre:den?1/den:0,moi:den?w/den:0}}
function partsMembres(P){const r={},M=P.moi||{tot:0,cats:{}},nF=FOYERS.length;
  r.moi={propre:M.tot,commun:0,tot:M.tot,cats:{...M.cats}};
  for(const f of FOYERS){const C=P[f.id]||{tot:0,cats:{}},q=poidsCommun(f),A=M.tot/nF;
    if(!q.n){const c={};for(const k in M.cats)c[k]=M.cats[k]/nF;r['moi:'+f.id]={propre:A,commun:0,tot:A,apport:A,cats:c};continue}
    const pool=C.tot+A,pc={...C.cats};for(const k in M.cats)pc[k]=(pc[k]||0)+M.cats[k]/nF;
    const mo=r['moi:'+f.id]={propre:0,commun:pool*q.moi,tot:pool*q.moi,apport:A,cats:{}};for(const k in pc)mo.cats[k]=pc[k]*q.moi;
    for(const m of f.membres){const x=P[m.id]||{tot:0,cats:{}},y=r[m.id]={propre:x.tot,commun:pool*q.membre,tot:x.tot+pool*q.membre,cats:{...x.cats}};
      for(const k in pc)y.cats[k]=(y.cats[k]||0)+pc[k]*q.membre}}
  return r}
const sousMoi=()=>'chef de famille · vos dépenses mises en commun'+(FOYERS.length>1?` (1/${FOYERS.length})`:'');
// « commun 30 000 ÷ 4 = 7 500 par membre » ; avec plusieurs foyers : « ÷ 3,5 parts : 8 571 par membre, 4 286 pour vous »
// A = vos dépenses mises dans ce foyer (÷ nombre de foyers)
function texteCommun(f,C,A){const q=poidsCommun(f),r0=v=>Math.round(v),T=C+(A||0);if(!q.n)return '';
  const t=A?`commun ${fmtM(r0(C))} + vos dépenses ${fmtM(r0(A))} = ${fmtM(r0(T))}`:`commun ${fmtM(r0(C))}`;
  return q.w===1?`${t} ÷ ${q.den} = ${fmtM(r0(T*q.membre))} par membre, vous compris`:`${t} ÷ ${String(Math.round(q.den*100)/100).replace('.',',')} parts : ${fmtM(r0(T*q.membre))} par membre, ${fmtM(r0(T*q.moi))} pour vous`}
// journal filtré sur un poste (demande du 19/12, « Dépenses par poste » › Foyer…) : pour chaque foyer, le coût de chaque
// membre dans ce poste (ses dépenses + sa part du commun, réparti à parts égales), du plus cher au moins cher, et sa part
// du foyer ; puis Moi, et ce qui n'a pas de personne. ops = lignes du journal affichées.
function membresDuPoste(ops){
  if(!foyerActif())return '';
  const P=partsPour(ops),M=partsMembres(P),r0=v=>Math.round(v);
  const fs=FOYERS.filter(f=>(f.membres.length&&((P[f.id]||{}).tot||f.membres.some(m=>(P[m.id]||{}).tot)))||M.moi.tot);
  if(!fs.length)return '';
  const mx=Math.max(1,...MEMBRES().map(m=>(M[m.id]||{tot:0}).tot),M.moi.tot),w=v=>Math.max(v?1.5:0,v/mx*100);
  // 26/12 (demande de l'utilisateur) : carte repliée, dépliée au toucher (jfoyOuvert garde l'état d'un rendu à l'autre) ; lignes
  // courtes, sans « voir plus » : nom et rôle, barre, montant, détail sur une ligne (propre · commun), % du foyer
  const ligne=(nom,sous,x,tot)=>html`<div class="foyl fixe"><span class="foyn"><b>${nom}</b>${sous?html`<span class="hint">${sous}</span>`:''}</span><span class="foyb"><i style="width:${w(x.propre)}%"></i>${x.commun?html`<i class="c" style="width:${w(x.commun)}%"></i>`:''}</span><span class="foym num">${fmtM(r0(x.tot))}${x.commun&&x.propre?html`<span class="hint">${fmtM(r0(x.propre))} · ${fmtM(r0(x.commun))} commun</span>`:x.commun?html`<span class="hint">part du commun</span>`:''}</span><span class="foyevo">${tot?fmt1(x.tot/tot*100)+' %':''}${tot?html`<span class="sr"> du foyer</span>`:''}</span></div>`;
  let tg=0,tete=null;
  const blocs=fs.map(f=>{const n=f.membres.length,C=(P[f.id]||{tot:0}).tot,ms=f.membres.map(m=>({m,x:M[m.id]})).concat((M['moi:'+f.id]||{}).tot?[{m:{nom:'Moi',moi:true},x:M['moi:'+f.id]}]:[]).filter(o=>o.x).sort((a,b)=>b.x.tot-a.x.tot);
    const tot=ms.reduce((a,o)=>a+o.x.tot,0);tg+=tot;if(ms[0]&&(!ms[1]||ms[0].x.tot>ms[1].x.tot+0.5)&&(!tete||ms[0].x.tot>tete.x.tot))tete=ms[0];
    const com=(C||(P.moi||{}).tot)&&n?texteCommun(f,C,((P.moi||{}).tot||0)/FOYERS.length):'';
    return html`<div class="foycard">${fs.length>1?html`<div class="phead"><h3 class="sub">${f.nom}</h3><span class="hint num">${fmtM(r0(tot))} ${U()}</span></div>`:''}
      <div class="foybars">${ms.map(o=>ligne(o.m.nom,o.m.moi?'chef de famille':ROLES[o.m.role]||'',o.x,tot))}</div>${com?html`<p class="hint foycom">${com}</p>`:''}</div>`});
  const H=(P._hors||{}).tot||0;
  return html`<details class="jfoy"${jfoyOuvert?' open':''}><summary><span class="jfoyt">${icn('i-foyer')}Par membre du foyer</span><span class="jfoyr"><b class="num">${fmtM(r0(tg))} ${U()}</b>${tete?html`<span class="hint">${tete.m.nom} en tête</span>`:''}</span></summary>${blocs}
    <p class="hint foyleg"><span class="lk k-s1"></span>dépenses du membre <span class="lk k-c"></span>part du commun, vos dépenses comprises · % : part du foyer${H?` · ${fmtM(r0(H))} ${U()} sans personne, non réparties`:''}</p></details>`}
let jfoyOuvert=false;
document.addEventListener('toggle',ev=>{if(ev.target.matches&&ev.target.matches('details.jfoy'))jfoyOuvert=ev.target.open},true);
// dépenses hors du foyer (vos comptes) : hors = postes « general » ou « aucun » coché (fusionnés le 26/12), pre = à préciser
function horsFoyer(items){const r={tot:0,ops:[]},z=()=>({tot:0,cats:{}});r.hors=z();r.pre=z();
  for(const e of items){if(e.nature!=='depense'||!perso(e))continue;const g=destDe(e);if(g!=='hors'&&g!=='pre')continue;const x=r[g];
    x.tot+=e.montant;x.cats[e.categorie]=(x.cats[e.categorie]||0)+e.montant;r.tot+=e.montant;if(g==='pre')r.ops.push(e)}
  return r}
// « À préciser » (26/12, demande de l'utilisateur) : chaque dépense sans destination, avec un bouton par réponse (Moi, commun
// d'un foyer, chaque membre, Hors foyer) ; un toucher enregistre « pour » (annulable)
function listePreciser(ops){if(!ops.length)return '';const L=ops.slice().sort((a,b)=>b.montant-a.montant),n=12;
  const ch=(e,p,lab)=>`<button type="button" class="chip" data-prec="${esc(e.id)}" data-pp="${esc(p)}">${esc(lab)}</button>`;
  const choix=e=>[ch(e,'moi','Moi'),...FOYERS.flatMap(f=>[ch(e,f.id,FOYERS.length>1?f.nom+' (commun)':'Commun'),...f.membres.map(m=>ch(e,m.id,m.nom))]),ch(e,'aucun','Hors foyer')].join('');
  return `<details class="foyprec"${precOuvert?' open':''}><summary>${icn('i-liste')} Préciser pour qui (${ops.length} ligne${ops.length>1?'s':''})</summary><ul class="foyprl">${L.slice(0,n).map(e=>`<li><div><b>${esc(e.libelle)}</b> <span class="num">${fmtM(e.montant)} ${U()}</span> <span class="hint">${dmy(e.date)} · ${esc((CAT[e.categorie]||CAT.autre).label)}</span></div><div class="chips">${choix(e)}</div></li>`).join('')}</ul>${ops.length>n?`<p class="hint">Les ${n} plus gros montants ; les ${ops.length-n} autres après.</p>`:''}</details>`}
let precOuvert=false;
async function preciserPour(id,p){const e=all.find(x=>x.id===id);if(!e)return;const avant=docOp(e);
  try{await api.put(id,docOp({...e,pour:[p]}));precOuvert=true;render();
    annulable(`« ${e.libelle} » : ${p==='aucun'?'hors foyer':nomPour(p)}.`,async()=>{await api.put(id,avant);render()})}
  catch(x){status(x.message,true)}}
// en dehors du foyer, mois par mois (26/12, demande de l'utilisateur) : une ligne par mois suivi de l'année y (jusqu'au mois en
// cours), colonnes = hors foyer et à préciser, total et part de vos dépenses du mois ; une ligne Total ; toucher un mois l'ouvre
function tableHorsMois(y){const r0=v=>Math.round(v),L=[];let a=0,b=11;if(y===now.getFullYear())b=now.getMonth();if(DEBUT_SUIVI&&+DEBUT_SUIVI.slice(0,4)===y)a=+DEBUT_SUIVI.slice(5,7)-1;
  const T={hors:0,pre:0,tot:0,dep:0};
  for(let m=a;m<=b;m++){const its=monthItems(y,m).filter(e=>!DEBUT_SUIVI||e.date>=DEBUT_SUIVI),H=horsFoyer(its),dep=its.filter(e=>e.nature==='depense'&&perso(e)).reduce((s,e)=>s+e.montant,0);
    L.push({m,H,dep});for(const k of ['hors','pre'])T[k]+=H[k].tot;T.tot+=H.tot;T.dep+=dep}
  if(!T.tot)return '';const cols=[['hors','Hors foyer'],['pre','À préciser']].filter(([k])=>T[k]);
  const c=v=>v?fmtM(r0(v)):'–',pc=(v,d)=>d?fmt1(v/d*100)+' %':'–';
  return `<div class="tbl fige cartes foyhm"><table><thead><tr><th>Mois</th>${cols.map(([,l])=>`<th>${l}</th>`).join('')}<th>Total</th><th>Part de vos dépenses</th></tr></thead><tbody>${L.map(o=>`<tr class="click" data-foymois="${o.m}"><td>${MOIS[o.m]}</td>${cols.map(([k])=>`<td>${c(o.H[k].tot)}</td>`).join('')}<td><b>${c(o.H.tot)}</b></td><td>${pc(o.H.tot,o.dep)}</td></tr>`).join('')}
    <tr class="tot"><td>Total</td>${cols.map(([k])=>`<td>${c(T[k])}</td>`).join('')}<td><b>${c(T.tot)}</b></td><td>${pc(T.tot,T.dep)}</td></tr></tbody></table></div>`}
// évolution par rapport à la même période d'avant : null si rien à comparer
const evolution=(a,b)=>b>0?(a-b)/b:null;
// mois de l'année y comptés pour la moyenne mensuelle : depuis le début du suivi, jusqu'au mois en cours
function moisDeLAnnee(y){let a=0,b=11;if(y===now.getFullYear())b=now.getMonth();if(DEBUT_SUIVI&&+DEBUT_SUIVI.slice(0,4)===y)a=+DEBUT_SUIVI.slice(5,7)-1;return Math.max(1,b-a+1)}
function renderFoyer(){
  $('foySous').textContent=foyMode==='mois'?'du mois':'de l\'année, moyenne par mois';
  if(!FOYERS.length){$('foyBody').innerHTML=`<div class="empty">Aucun foyer pour l'instant. <button type="button" class="btn ghost small" id="foyOuvrir">Déclarer le foyer et ses membres</button></div>`;
    $('foyOuvrir').onclick=()=>{navEtape(()=>{view='donnees';showTab('tFoy');render()});openFoyers()};return}
  const its=(foyMode==='mois'?monthItems(cur.y,cur.m):yearItems(cur.y)).filter(e=>!DEBUT_SUIVI||e.date>=DEBUT_SUIVI),P=partsPour(its);
  const nm=foyMode==='mois'?1:moisDeLAnnee(cur.y),r0=v=>Math.round(v);
  const lignes=[];
  for(const f of FOYERS)lignes.push({k:f.id,lab:'Commun',f},...f.membres.map(m=>({k:m.id,lab:m.nom,sous:ROLES[m.role]+(m.naissance&&ageDe(m.naissance)!==null?` · ${ageDe(m.naissance)} ans`:''),f})),{k:'moi:'+f.id,lab:'Moi',sous:sousMoi(),f,moi:true});
  const tousTot=lignes.reduce((a,l)=>a+((P[l.k]||{}).tot||0),0)+((P.moi||{}).tot||0)||1;   // lignes « moi:… » absentes de P : Moi compté une fois
  // même période d'avant : mois (ou année) précédent, jusqu'au même jour si la période est en cours
  const enCours=foyMode==='mois'?cur.y===now.getFullYear()&&cur.m===now.getMonth():cur.y===now.getFullYear();
  const av=foyMode==='mois'?(cur.m?{y:cur.y,m:cur.m-1}:{y:cur.y-1,m:11}):{y:cur.y-1};
  const jusqu=d=>{if(!enCours)return true;const j=new Date(d+'T12:00');return foyMode==='mois'?j.getDate()<=now.getDate():(j.getMonth()<now.getMonth()||(j.getMonth()===now.getMonth()&&j.getDate()<=now.getDate()))};
  const itsAv=(foyMode==='mois'?monthItems(av.y,av.m):yearItems(av.y)).filter(e=>(!DEBUT_SUIVI||e.date>=DEBUT_SUIVI)&&jusqu(e.date));
  const PA=partsPour(itsAv),M=partsMembres(P),MA=partsMembres(PA);
  const perAv=foyMode==='mois'?'le mois précédent':'l\'année précédente';
  // une ligne : membre = sa part propre + sa part du commun ; Commun = total (réparti) ; Moi
  const totL=(l,A,B)=>l.moi?((B[l.k]||{}).tot||0):l.lab==='Commun'?((A[l.k]||{}).tot||0):l.k==='moi'||l.f&&l.f.membres.length?((B[l.k]||{}).tot||0):((A[l.k]||{}).tot||0);
  const puce=l=>{const a=totL(l,P,M),b=totL(l,PA,MA),e=evolution(a,b);
    const t=b>0?`${fmtC(r0(b))} ${U()} ${perAv}${enCours?' à la même date':''}`:`rien ${perAv}${enCours?' à la même date':''}`;
    return `<span class="foyevo"${e===null?'':` style="color:${e>0?'var(--warn)':'var(--ok)'}"`} title="${esc(t)}">${e===null?(a?'nouveau':'—'):`${e>0?'+':''}${fmt1(e*100)} %`}<span class="sr"> par rapport à ${esc(t)}</span></span>`};
  const barre=l=>{const memb=l.f&&l.lab!=='Commun'&&(l.moi||l.f.membres.length),x=memb?M[l.k]:l.k==='moi'?M.moi:(P[l.k]||{tot:0}),n=l.f?l.f.membres.length:0;
    const w=v=>Math.max(v?1.5:0,v/tousTot*100);
    const seg=memb?`<i style="width:${w(x.propre)}%"></i><i class="c" style="width:${w(x.commun)}%"></i>`:`<i style="width:${w(x.tot)}%"></i>`;
    // 24/12 (demande de l'utilisateur) : le montant propre du membre, hors commun, écrit à part de sa part du commun
    const det=l.moi&&x.apport&&l.f.membres.length?`<span class="hint">part du commun, vos ${fmtM(r0(x.apport))} compris</span>`:memb&&x.commun?`<span class="hint">propre ${fmtM(r0(x.propre))} + commun ${fmtM(r0(x.commun))}</span>`:l.lab==='Commun'&&n&&x.tot?`<span class="hint">${texteCommun(l.f,x.tot,((P.moi||{}).tot||0)/FOYERS.length)}</span>`:'';
    return `<button type="button" class="foyl" data-f="${l.k==='moi'||l.moi?'o:':'m:'+l.k}"><span class="foyn"><b>${esc(l.lab)}</b>${l.sous?`<span class="hint">${esc(l.sous)}</span>`:''}</span>
    <span class="foyb">${seg}</span><span class="foym num">${fmtM(r0(x.tot))}${det}${foyMode!=='mois'&&x.tot?`<span class="hint">${fmtM(r0(x.tot/nm))}/mois</span>`:''}</span>${puce(l)}</button>`};
  // tableau par poste : membres avec leur part du commun ; la ligne Commun n'y reste que si le foyer n'a pas de membre
  const table=ls=>{ls=ls.filter(l=>!(l.lab==='Commun'&&l.f.membres.length));const src=l=>(l.lab==='Commun'?P[l.k]:M[l.k])||{tot:0,cats:{}};
    const cats=CATS.filter(c=>ls.some(l=>src(l).cats[c.id]));if(!cats.length)return '';return `<div class="tbl fige cartes"><table><thead><tr><th>Pour</th>${cats.map(c=>`<th>${esc(c.label)}</th>`).join('')}<th>Total</th></tr></thead><tbody>${ls.map(l=>{const x=src(l);
    return `<tr class="click" data-f="${l.moi?'o:':'m:'+l.k}"><td>${esc(l.lab)}</td>${cats.map(c=>`<td>${x.cats[c.id]?fmtM(r0(x.cats[c.id])):'–'}</td>`).join('')}<td><b>${fmtM(r0(x.tot))}</b></td></tr>`}).join('')}</tbody></table></div>`};
  // tableau mois par mois d'un foyer (26/12, demande de l'utilisateur), vue Année : une ligne par membre (sa part propre + sa
  // part du commun), Moi (sa part du commun), Commun si le foyer n'a pas de membre ; colonnes = mois suivis, total ; la ligne
  // Total = coût du foyer chaque mois ; toucher un mois l'ouvre
  const PM=foyMode==='mois'?[]:(()=>{const r=[];let a=0,b=11;if(cur.y===now.getFullYear())b=now.getMonth();if(DEBUT_SUIVI&&+DEBUT_SUIVI.slice(0,4)===cur.y)a=+DEBUT_SUIVI.slice(5,7)-1;
    for(let m=a;m<=b;m++){const P1=partsPour(monthItems(cur.y,m).filter(e=>!DEBUT_SUIVI||e.date>=DEBUT_SUIVI));r.push({m,P:P1,M:partsMembres(P1)})}return r})();
  const tableMois=ls=>{ls=ls.filter(l=>!(l.lab==='Commun'&&l.f.membres.length));if(PM.length<2||!ls.length)return '';
    const v=(l,o)=>totL(l,o.P,o.M),tl=l=>PM.reduce((a,o)=>a+v(l,o),0),tm=o=>ls.reduce((a,l)=>a+v(l,o),0);
    if(!PM.some(o=>tm(o)))return '';const c=x=>x?fmtM(r0(x)):'–';
    return `<div class="tbl fige cartes foymm"><table><thead><tr><th>Mois par mois</th>${PM.map(o=>`<th><button type="button" class="linkbtn" data-foymois="${o.m}">${MOIS[o.m]}</button></th>`).join('')}<th>Total</th></tr></thead><tbody>${ls.map(l=>`<tr><td>${esc(l.lab)}</td>${PM.map(o=>`<td>${c(v(l,o))}</td>`).join('')}<td><b>${c(tl(l))}</b></td></tr>`).join('')}
      <tr class="tot"><td>Total</td>${PM.map(o=>`<td>${c(tm(o))}</td>`).join('')}<td><b>${c(PM.reduce((a,o)=>a+tm(o),0))}</b></td></tr></tbody></table></div>`};
  // indicateurs (demande du 28/11) : coût du foyer, sa part dans vos dépenses, coût d'un enfant par mois, évolution
  // valeur d'une ligne dans le total du foyer : Moi n'y apporte que ses dépenses (sa part du commun est dans la ligne Commun)
  const vL=l=>l.moi?((M[l.k]||{}).apport||0):((P[l.k]||{}).tot||0);
  const totFoy=lignes.reduce((a,l)=>a+vL(l),0),totDep=its.filter(e=>e.nature==='depense'&&perso(e)).reduce((a,e)=>a+e.montant,0);
  const E=MEMBRES().filter(m=>m.role==='enfant'),totE=E.reduce((a,m)=>a+((M[m.id]||{}).tot||0),0);
  const totAv=FOYERS.reduce((a,f)=>a+((PA[f.id]||{}).tot||0)+f.membres.reduce((b,m)=>b+((PA[m.id]||{}).tot||0),0),0)+(FOYERS.length?((PA.moi||{}).tot||0):0);
  const evo=totAv>0?(totFoy-totAv)/totAv:null;
  const tuile=(l,v,sous,col)=>`<div class="stat"><span class="label">${lblIc(l)}</span><span class="v"${col?` style="color:${col}"`:''}>${valAbr(l,v)}</span><span class="s">${sous}</span></div>`;
  let h=`<div class="hero foyhero">`+
    tuile('Dépenses du foyer',fmtM(r0(totFoy)),`${U()}${foyMode!=='mois'?` · ${fmtM(r0(totFoy/nm))}/mois`:''} · commun, membres et vous`)+
    tuile('Part dans vos dépenses',totDep?`${fmt1(totFoy/totDep*100)} %`:'—',`de ${fmtM(r0(totDep))} ${U()} dépensés en tout`)+
    tuile('Par enfant et par mois',E.length?fmtM(r0(totE/E.length/nm)):'—',E.length?`${U()} · ${E.length} enfant${E.length>1?'s':''}`:'aucun enfant déclaré')+
    tuile(foyMode==='mois'?'Vs mois précédent':'Vs année précédente',evo===null?'—':`${evo>=0?'+':''}${fmt1(evo*100)} %`,totAv?`${fmtM(r0(totAv))} ${U()}${enCours?' à la même date':''}`:'pas de dépense à comparer',evo===null?'':evo>0?'var(--warn)':'var(--ok)')+
    `</div>`;
  for(const f of FOYERS){const ls=lignes.filter(l=>l.f===f&&(!l.moi||vL(l)||totL(l,PA,MA))),tot=ls.reduce((a,l)=>a+vL(l),0);
    const enf=f.membres.filter(m=>m.role==='enfant'),te=enf.reduce((a,m)=>a+((M[m.id]||{}).tot||0),0);
    h+=`<div class="foycard"><div class="phead"><h3 class="sub">${esc(f.nom)}</h3><span class="hint">${fmtM(r0(tot))} ${U()}${foyMode!=='mois'?` · ${fmtM(r0(tot/nm))} ${U()}/mois`:''}${FOYERS.length>1&&enf.length&&te?` · enfants ${fmtM(r0(te/enf.length/nm))} ${U()} par enfant et par mois`:''}</span></div>
      <div class="foybars">${ls.map(barre).join('')}</div>${f.membres.length?`<p class="hint foyleg"><span class="lk k-s1"></span>part propre <span class="lk k-c"></span>part du commun et de vos dépenses, répartis entre les ${f.membres.length} membre${f.membres.length>1?'s':''} et vous (poids ${FOYERS.length>1?'1/'+FOYERS.length:'1'}) · % : évolution par rapport ${perAv==='le mois précédent'?'au mois précédent':'à l\'année précédente'}${enCours?' à la même date':''}</p>`:''}${table(ls)}${tableMois(ls)}</div>`}
  // Moi est dans chaque foyer ; avec plusieurs foyers, rappel de vos dépenses entières et de leur partage
  const moi={k:'moi',lab:'Moi',sous:'toutes vos dépenses'},nF=FOYERS.length,mt=M.moi.tot;
  if(mt&&nF>1)h+=`<div class="foycard"><div class="foybars">${barre(moi)}</div><p class="hint">Réparties à parts égales entre les ${nF} foyers : <b>${fmtM(r0(mt/nF))} ${U()}</b> dans chacun${foyMode!=='mois'?` (${fmtM(r0(mt/nF/nm))} ${U()}/mois)`:''}.</p></div>`;
  // en dehors du foyer (26/12, demande de l'utilisateur) : dépenses générales (voiture, loyer, aides, bureau…), dépenses
  // faites ailleurs (« aucun » coché) et postes « à préciser » sans personne : comptées dans Mes finances, ramenées ici par
  // poste, avec leur moyenne par mois et l'évolution par rapport à la même période d'avant
  const HF=horsFoyer(its),HA=horsFoyer(itsAv);
  if(HF.tot||HA.tot){const grp=(g,lab,sous)=>{const x=HF[g],cs=CATS.filter(c=>x.cats[c.id]).sort((a,b)=>x.cats[b.id]-x.cats[a.id]);if(!x.tot)return '';
      const e=evolution(x.tot,HA[g].tot);
      return `<div class="foyhg"><div class="foyht"><b>${esc(lab)}</b> <span class="num">${fmtM(r0(x.tot))} ${U()}</span>${foyMode!=='mois'?` <span class="hint">${fmtM(r0(x.tot/nm))}/mois</span>`:''}${e===null?'':` <span class="hint" style="color:${e>0?'var(--warn)':'var(--ok)'}">${e>0?'+':''}${fmt1(e*100)} %</span>`}<span class="hint"> · ${esc(sous)}</span></div>
        <div class="foyhp">${cs.map(c=>`<button type="button" class="linkbtn" data-f="k:${c.id}">${esc(c.label)} ${fmtM(r0(x.cats[c.id]))}${foyMode!=='mois'?` (${fmtM(r0(x.cats[c.id]/nm))}/mois)`:''}</button>`).join(' · ')}</div></div>`};
    const e=evolution(HF.tot,HA.tot);
    h+=`<div class="foycard foyhors"><div class="phead"><h3 class="sub">En dehors du foyer</h3><span class="hint">${fmtM(r0(HF.tot))} ${U()}${foyMode!=='mois'?` · ${fmtM(r0(HF.tot/nm))} ${U()}/mois`:''}${totDep?` · ${fmt1(HF.tot/totDep*100)} % de vos dépenses`:''}${e===null?'':` · <span style="color:${e>0?'var(--warn)':'var(--ok)'}">${e>0?'+':''}${fmt1(e*100)} %</span> vs ${perAv}${enCours?' à la même date':''}`}</span></div>
      ${grp('hors','Hors foyer','postes généraux (voiture, loyer, aides…) et dépenses sans foyer coché')}${grp('pre','À préciser','poste sans destination, aucune personne choisie')}${listePreciser(HF.ops)}
      ${foyMode!=='mois'?tableHorsMois(cur.y):''}<p class="hint">Non réparties entre les membres ; comptées dans Mes finances. Touchez un poste pour son journal${foyMode!=='mois'?', un mois pour le voir':''}.</p></div>`}
  $('foyBody').innerHTML=h;
}
// une ligne (commun, membre, Moi) : son journal, sur la même période
$('foyBody').addEventListener('toggle',ev=>{if(ev.target.matches&&ev.target.matches('details.foyprec'))precOuvert=ev.target.open},true);
$('foyBody').addEventListener('click',ev=>{const pr=ev.target.closest('[data-prec]');if(pr){preciserPour(pr.dataset.prec,pr.dataset.pp);return}const mo=ev.target.closest('[data-foymois]');if(mo){cur.m=+mo.dataset.foymois;foyMode='mois';render();return}
  const t=ev.target.closest('[data-f]');if(!t)return;filtre=t.dataset.f;view=foyMode==='mois'?'mois':'annee';shown=80;render();allerJournal('journal')});

$('maiPerspTxt').addEventListener('click',ev=>{const d=ev.target.closest('[data-pjdep]');if(d)depenseProjet(d.dataset.pjdep)});
$('yearTblBtn').onclick=()=>{lsSet('daftar-tableau-mois',lsGet('daftar-tableau-mois')==='1'?'0':'1');render()};
