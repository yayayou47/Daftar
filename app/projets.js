/* Daftar — projets : fiches (menu ≡ › Événements et projets), « Investir », carte d'un projet (contrats, tâches, journal),
   petites cartes sous un bien (11/12, revue d'architecture, point 3 : premier morceau sorti de vues.js, 1 500 lignes).
   Chargé juste après vues.js (icn, render, navEtape…) et avant saisie.js ; rien n'y est appelé pendant le chargement.
   Gabarits html`…` (noyau.js) : chaque valeur insérée est échappée. */
/* fiche d'un projet dans menu ≡ › Événements et projets (04/12, puis 06/12 : un nom, plusieurs projets par bien) : intitulés
   visibles ; suivi : statut, début des travaux, avancement (%), responsable (maçon, entrepreneur, maître d'œuvre) et son
   contact. Les tâches se gèrent dans la carte du projet (Mes biens). */
const aProjet=b=>!!(b.projets&&b.projets.length);
/* suivi d'un projet affiché dans la vue Maison (04/12) : statut, début, avancement déclaré, responsable */
function suiviProjet(pj){const t=[];if(pj.statut)t.push(`<span class="tagc${pj.statut==='termine'?' ok':pj.statut==='pause'?' warn':''}">${STATUTS_PJ[pj.statut]}</span>`);
  if(pj.debut)t.push(`début ${dmy(pj.debut)}`);if(pj.avancement!==undefined&&pj.avancement!=='')t.push(`travaux réalisés : <b>${pj.avancement} %</b>`);
  if(pj.responsable)t.push(`responsable : ${esc(pj.responsable)}${pj.contact?` (<a href="tel:${esc(pj.contact.replace(/[^+\d]/g,''))}">${esc(pj.contact)}</a>)`:''}`);
  return t.length?`<p class="pjsuivi">${t.join(' · ')}</p>`:''}
const STATUTS_PJ={etude:"À l'étude",cours:'En cours',pause:'En pause',termine:'Terminé'};
function pjRow(b,pj){pj={budget:0,echeance:'',note:'',nom:'',...(pj||{})};const neuf=!b.id,ch=(l,h,c='')=>`<label class="bChamp${c?' '+c:''}"><span class="bLab">${l}</span>${h}</label>`;
  const l=BIENS.filter(x=>neuf?!x.vente:x.id===b.id);
  return `<div class="evrow pjrow" data-id="${neuf?'':esc(b.id+':'+pj.id)}">
    <fieldset class="bGrp"><legend>Le projet</legend>
      ${ch('Nom du projet',`<input class="jNom" value="${esc(pj.nom)}" maxlength="60" placeholder="Construction, maçonnerie, clôture, forage…">`,'bLarge')}
      ${ch('Bien concerné',`<select class="jBien"${neuf?'':' disabled'}>${l.map(x=>`<option value="${x.id}"${x.id===b.id?' selected':''}>${esc(x.nom)}</option>`).join('')||'<option value="">aucun bien (ajoutez-le dans Comptes et biens)</option>'}</select>`)}
      ${ch('Statut',`<select class="jStat"><option value="">— non précisé —</option>${Object.entries(STATUTS_PJ).map(([k,v])=>`<option value="${k}"${pj.statut===k?' selected':''}>${v}</option>`).join('')}</select>`)}
      ${ch('Description',`<textarea class="jNote" rows="2" maxlength="300" placeholder="3 pièces, forage, clôture…">${esc(pj.note||'')}</textarea>`,'bLarge')}
    </fieldset>
    <fieldset class="bGrp"><legend>Budget et calendrier</legend>
      ${ch(`Budget <span class="hint">(${U_SAISIE()})</span>`,`<input class="jBud" inputmode="decimal" value="${pj.budget?versSaisie(pj.budget):''}" placeholder="0 = non fixé">`)}
      ${ch('Début des travaux',`<input type="date" class="jDeb" value="${pj.debut||''}">`)}
      ${ch('Échéance souhaitée',`<input type="date" class="jEch" value="${pj.echeance||''}">`)}
      ${ch('Avancement des travaux',`<span class="pjAv"><input type="range" class="jAv" min="0" max="100" step="5" value="${pj.avancement||0}" aria-valuetext="${pj.avancement||0} %"><output class="jAvO">${pj.avancement!==undefined&&pj.avancement!==''?pj.avancement+' %':'—'}</output></span>`,'bLarge')}
    </fieldset>
    <fieldset class="bGrp"><legend>Responsable</legend>
      ${ch('Nom',`<input class="jResp" value="${esc(pj.responsable||'')}" maxlength="60" placeholder="maçon, entrepreneur, maître d'œuvre">`)}
      ${ch('Contact',`<input class="jCont" value="${esc(pj.contact||'')}" maxlength="40" inputmode="tel" placeholder="téléphone">`)}
    </fieldset>
    <div class="bSup2"><button type="button" class="btn ghost small danger" data-x>✕ Retirer le projet</button></div></div>`}
function resumeProjet(r){const b=BIEN[r.querySelector('.jBien').value],[,pid]=(r.dataset.id||':').split(':'),pj=b&&pid?(b.projets||[]).find(p=>p.id===pid):null,P=pj?projetParCle('b:'+b.id+':'+pid):null;
  const nom=valIn(r,'.jNom'),bud=valIn(r,'.jBud'),e=valIn(r,'.jEch'),n=valIn(r,'.jNote'),st=r.querySelector('.jStat').value,av=r.querySelector('.jAvO').textContent,T=pj?etatTaches(pj.taches):null;
  return `<b>${icnB(b?iconeBien(b):'i-chantier','bico')} ${esc(nom||(b?b.nom:'Nouveau projet'))}</b>${P?` <button type="button" class="btn ghost small" data-pj="${esc(P.k)}">Suivi</button> <button type="button" class="btn ghost small" data-pjdep="${b.id}" data-pjp="${esc(pid)}">Investir</button>`:''} <span class="hint">${nom&&b?esc(b.nom):b?'':'Projet'}${st?` · ${STATUTS_PJ[st]}`:''}${av&&av!=='—'?` · ${esc(av)} réalisé`:''}${bud?` · budget ${mtS(bud)}`:''}${pj&&pj.contrats&&pj.contrats.length?` · ${pj.contrats.length} contrat${pj.contrats.length>1?'s':''}`:''}${P?` · investi ${fmtM(P.dep)} ${U()}`:''}${T&&T.afaire.length?` · ${T.afaire.length} tâche${T.afaire.length>1?'s':''} à faire`:''}${e?` · échéance ${dmy(e)}`:''}${n?` · ${esc(n)}`:''}</span>`}
/* projets sans bien (revue du 05/12) : ce sont des événements (type Projet, Études, Voyage, ou avec un statut) ; rappelés ici,
   sous les projets sur un bien, pour qu'on les trouve là où on les a créés */
const estProjetLibre=x=>x.type==='projet'||x.type==='etudes'||String(x.type).startsWith('voyage')||!!x.statut;
function renderPjLibres(){const l=EVTS.filter(estProjetLibre);
  $('pjLibres').innerHTML=l.length?`<h4 class="sub" style="margin:10px 0 4px">Projets sans bien <span class="hint">(gérés dans la liste des événements)</span></h4>`+l.map(x=>{const E=etatEvt(x.id);
    return `<div class="fiche"><div class="fres"><span class="fsum"><b>${icnB(iconeEvt(x.type),'bico')} ${esc(x.nom)}</b> <button type="button" class="btn ghost small" data-evdep="${esc(x.id)}">+ Dépense</button> <span class="hint">${esc(TYPES_EVT[x.type]||'')}${x.statut?` · ${STATUTS_PJ[x.statut]}`:''}${E.dep?` · dépensé ${fmtM(E.dep)} ${U()}`:''}${x.budget?` ${E.dep?'sur':'·'} budget ${fmtM(x.budget)} ${U()}${E.pc!==null?` (${Math.round(E.pc)} %)`:''}`:''}</span></span><button type="button" class="btn ghost small" data-evmod="${esc(x.id)}">Modifier</button></div></div>`}).join(''):''}
$('pjLibres').addEventListener('click',ev=>{const d=ev.target.closest('[data-evdep]');if(d){depenseEvt(d.dataset.evdep);return}
  const m=ev.target.closest('[data-evmod]');if(!m)return;const r=$('evtList').querySelector(`.evrow[data-id="${CSS.escape(m.dataset.evmod)}"]`);if(!r)return;
  r.scrollIntoView({block:'center',behavior:doux()});const b=r.querySelector('.fmod');if(b&&!r.classList.contains('edit'))b.click()});
function openProjet(){renderPjLibres();const l=BIENS.flatMap(b=>(b.projets||[]).map(p=>pjRow(b,p)));$('pjList').innerHTML=l.length?l.join(''):'<div class="hint">Aucun projet pour l\'instant.</div>';
  fiches($('pjList'),resumeProjet,'pjSave',openEvt)}
$('pjList').addEventListener('input',ev=>{evtDirty=true;if(ev.target.classList.contains('jAv')){const o=ev.target.closest('.pjAv').querySelector('.jAvO');o.textContent=ev.target.value+' %';o.dataset.touche='1';ev.target.setAttribute('aria-valuetext',ev.target.value+' %')}});

/* « Investir » (05/12, ex « + Dépense » du projet ; aussi dans les actions de la fiche du bien) : Une opération pré-remplie
   (nature Investissement, le bien) */
function depenseProjet(id,pid,cid){const b=BIEN[id];if(!b)return;nouveauJour();resetForm();navEtape(()=>{saisieSeule=true;view='donnees';showTab('tOne');render()});
  $('fNat').value='investissement';$('fBien').value=id;touched.nat=true;touched.bien=true;majChamps();
  // projet choisi (06/12) : gardé dans le champ Projet (visible s'il y en a plusieurs)
  const pj=pid?(b.projets||[]).find(p=>p.id===pid):null;if(pj&&!$('wProjet').hidden){$('fProjet').value=pid;touched.projet=true;majContrat();if(cid&&!$('wContrat').hidden){$('fContrat').value=cid;touched.contrat=true;majContrat()}}
  const X=pj&&cid?etatContrats(projetParCle('b:'+id+':'+pid)).find(x=>x.c.id===cid):null;
  if(X){const n=X.ops.length+1;$('fLib').value=`tranche ${n} ${X.c.nom}`;
    $('addMsg').textContent=`Paiement ${n} du contrat « ${X.c.nom} » (${nomProjet(b,pj)}) : reste à payer ${fmtC(Math.max(0,X.reste))} FCFA sur ${fmtC(X.c.montant)}.`}
  else $('addMsg').textContent=`Investir dans « ${pj&&pj.nom?pj.nom+' » ('+b.nom+')':b.nom+' »'} : travaux, achats, frais… (compté dans son coût de revient).`;window.scrollTo({top:0,behavior:'instant'});$('fAmt').focus()}
$('pjList').addEventListener('click',ev=>{const d=ev.target.closest('[data-pjdep]');if(d){depenseProjet(d.dataset.pjdep,d.dataset.pjp);return}});
$('pjList').addEventListener('click',ev=>{const b=ev.target.closest('[data-x]');if(b&&!b.disabled)retirerLigne(b.closest('.evrow'),'Projet',()=>{evtDirty=true})});
$('pjAdd').onclick=()=>{const l=$('pjList');if(!l.querySelector('.evrow'))l.innerHTML='';l.insertAdjacentHTML('beforeend',pjRow({}));ficher(l.lastElementChild,resumeProjet,true);
  l.lastElementChild.querySelector('.jNom').focus();evtDirty=true};
/* enregistrer : les projets de chaque bien, dans l'ordre de la liste (le premier reçoit les investissements sans projet) ;
   les tâches sont gardées ; un projet qui a des investissements ne peut pas être retiré (refusé par le serveur) */
$('pjSave').onclick=async()=>{const par={};
  for(const r of $('pjList').querySelectorAll('.pjrow')){const id=r.querySelector('.jBien').value;if(!id||!BIEN[id])continue;
    const t=valIn(r,'.jBud'),bud=t?montantSaisi(t):0,nom=valIn(r,'.jNom');if(!(bud>=0)){$('pjMsg').textContent=`Budget invalide pour ${nom||BIEN[id].nom} (${U_SAISIE()}).`;return}
    const o=r.querySelector('.jAvO'),av=o.dataset.touche||o.textContent!=='—'?+r.querySelector('.jAv').value:'';   // avancement : seulement s'il a été réglé
    const pid=(r.dataset.id||'').split(':')[1],old=pid?(BIEN[id].projets||[]).find(p=>p.id===pid):null,l=par[id]=par[id]||[];
    const pris=new Set((BIEN[id].projets||[]).map(p=>p.id).concat(l.map(p=>p.id)));
    l.push({id:old?old.id:nouvelId(nom||'projet',pris),nom,budget:bud,echeance:valIn(r,'.jEch'),note:valIn(r,'.jNote'),
      debut:valIn(r,'.jDeb'),statut:r.querySelector('.jStat').value,avancement:av,responsable:valIn(r,'.jResp'),contact:valIn(r,'.jCont'),taches:old?old.taches||[]:[],contrats:old?old.contrats||[]:[]})}
  const biens=BIENS.map(b=>({...b,projets:par[b.id]||[]}));
  try{await api.params({biens});evtDirty=false;await charger();openEvt();$('pjMsg').textContent='Projets enregistrés.'}catch(e){$('pjMsg').textContent=e.message}};

/* ================= projets (06/12, demande de l'utilisateur) =================
   Un bien peut avoir plusieurs projets, chacun nommé (la maison, sa maçonnerie à part, la clôture…), avec budget, échéance,
   suivi (statut, début, avancement, responsable) et ce qui reste à faire (tâches cochées dans la carte du projet). Un
   investissement porte le projet choisi (« projet ») ; sans projet, il compte pour le PREMIER projet du bien (les
   investissements notés avant le 06/12 restent ainsi au projet d'origine). Les projets sans bien sont des événements
   (voyage, études…) : même carte de suivi, mêmes tâches. Clé d'un projet : « b:<bien>:<projet> » ou « e:<événement> ». */
function nomProjet(b,pj){return pj.nom||(b?b.nom:'Projet')}
/* 07/12 (règle de l'utilisateur) : seul l'investissement qui porte le projet compte pour lui ; sans projet, aucun */
function enProjet(e,b,pid){return e.nature==='investissement'&&e.bien===b.id&&!e.achat&&e.projet===pid}
/* contrats d'un projet (07/12, demande de l'utilisateur : le maçon à 180 000 payé par tranches, plusieurs contrats par projet) :
   payé = paiements (investissements du projet) qui désignent le contrat ; reste = montant convenu − payé */
function etatContrats(P){return (P.bien&&P.pj.contrats||[]).map(c=>{const ops=P.ops.filter(e=>e.contrat===c.id),paye=sum(ops);return {c,ops,paye,reste:c.montant-paye}})}
const resteContrats=C=>C.reduce((a,x)=>a+Math.max(0,x.reste),0);
function opsProjet(b,pj){return all.filter(e=>enProjet(e,b,pj.id))}
function etatTaches(t){t=t||[];const af=t.filter(x=>!x.fait);return {n:t.length,faites:t.length-af.length,afaire:af,coutReste:af.reduce((a,x)=>a+(+x.cout||0),0)}}
function projetParCle(k){if(!k)return null;
  if(k.startsWith('e:')){const x=EVT[k.slice(2)];if(!x)return null;const ops=sorted(all.filter(e=>e.evenement===x.id&&e.nature==='depense'));
    return {k,evt:x,bien:null,pj:x,nom:x.nom,icone:iconeEvt(x.type),ops,dep:sum(ops),ech:x.fin||''}}
  const [,bid,pid]=k.split(':'),b=BIEN[bid],pj=b&&(b.projets||[]).find(p=>p.id===pid);if(!pj)return null;const ops=sorted(opsProjet(b,pj));
  return {k,evt:null,bien:b,pj,nom:nomProjet(b,pj),icone:iconeBien(b),ops,dep:sum(ops),ech:pj.echeance||''}}
const clesProjets=b=>(b.projets||[]).map(p=>'b:'+b.id+':'+p.id);
/* projets d'un bien en petites cartes (07/12 : la carte d'un bien montre ses projets en cours ; un clic ouvre le suivi et le
   journal du projet). enCours : sans les projets terminés */
function pjCartes(b,enCours){const l=clesProjets(b).map(projetParCle).filter(P=>P&&(!enCours||P.pj.statut!=='termine'));if(!l.length)return '';
  return html`<div class="pjcartes">${l.map(P=>{const C=etatContrats(P),ref=P.pj.budget||C.reduce((a,x)=>a+x.c.montant,0),val=P.pj.budget?P.dep:C.reduce((a,x)=>a+x.paye,0);return html`<button type="button" class="pjcarte" data-pj="${P.k}"><b>${icn('i-chantier')} ${P.nom}</b><span class="hint">${brut(resumeProjetTxt(P))}</span>${ref?html`<span class="pbar${P.pj.budget&&P.dep>ref?' trop':''}" aria-hidden="true"><span style="width:${Math.min(100,val/ref*100)}%"></span></span>`:''}<span class="chev" aria-hidden="true">›</span></button>`})}</div>`}
function tousProjets(){return BIENS.filter(b=>!b.vente).flatMap(clesProjets).concat(EVTS.filter(estProjetLibre).map(x=>'e:'+x.id)).map(projetParCle).filter(Boolean)}
/* une ligne de résumé : statut, dépensé / budget, tâches à faire, échéance */
function resumeProjetTxt(P){const pj=P.pj,T=etatTaches(pj.taches),t=[];
  if(pj.statut)t.push(STATUTS_PJ[pj.statut]);
  t.push(pj.budget?`${fmtA(P.dep)} / ${fmtA(pj.budget)} ${U()}`:`dépensé ${fmtA(P.dep)} ${U()}`);
  const C=etatContrats(P);if(C.length){const r=resteContrats(C);t.push(`${C.length} contrat${C.length>1?'s':''} : ${r?`reste ${fmtA(r)} ${U()}`:'payés'}`)}
  if(T.n)t.push(T.afaire.length?`${T.afaire.length} tâche${T.afaire.length>1?'s':''} à faire`:'tout est fait');
  if(P.ech&&pj.statut!=='termine')t.push(`${P.evt?'fin':'échéance'} ${dmy(P.ech)}`);
  return t.join(' · ')}
/* carte d'un projet (06/12) : seule à l'écran dans Mes biens ; « Retour » ramène à la page d'où on vient */
let faitesVu=false;
const ctrVus=new Set();   // contrats dont l'historique est déplié (carte du projet ouverte)
/* champs d'un nouveau contrat : affichés seulement après « Ajouter un contrat » (10/12, demande de l'utilisateur) */
let ctrAjout=false;
/* contrat en cours de modification (12/12, demande de l'utilisateur) : id, ou null ; une seule fiche ouverte à la fois */
let ctrModif=null;
function ouvrirProjet(k){faitesVu=false;ctrVus.clear();ctrAjout=false;ctrModif=null;navEtape(()=>{view='biens';carteProjet=k;render()});window.scrollTo({top:0,behavior:'instant'})}
function fermerProjet(){if(!MODE_DEMO&&history.state&&history.state.j)history.back();else{carteProjet=null;render()}}
function renderCarteProjet(){
  const P=projetParCle(carteProjet),el=$('projetCorps');
  if(!P){$('projetTitre').textContent='Introuvable';el.innerHTML='<div class="empty">Ce projet n\'existe plus.</div>';return}
  const pj=P.pj,T=etatTaches(pj.taches),bud=pj.budget||0,pc=bud?Math.round(P.dep/bud*100):null,resteB=bud?bud-P.dep:null;
  const C=etatContrats(P),totC=C.reduce((a,x)=>a+x.c.montant,0),resteC=resteContrats(C),nomC=Object.fromEntries(C.map(x=>[x.c.id,x.c.nom]));
  const telDe=c=>c?html` <a href="tel:${c.replace(/[^+\d]/g,'')}">${c}</a>`:'';
  /* historique d'un contrat (10/12, demande de l'utilisateur) : toucher le contrat déplie ses paiements, du plus récent au plus
     ancien, avec le payé et le reste après chacun ; une ligne se modifie comme dans le journal du projet */
  const histC=x=>{let c=0;const l=x.ops.map(e=>({e,c:c+=e.montant})).reverse();
    return html`<ul class="cops pjops pctrh" id="ctrh-${x.c.id}"><li class="hint">Touchez un paiement pour le modifier (date, montant, compte…).</li>${l.map(({e,c})=>html`<li><button type="button" class="pjop" data-pjop="${e.id}" title="Modifier ce paiement"><span>${dmy(e.date)}</span><span class="hint">${e.libelle}${CPT[e.compte]?html` · ${CPT[e.compte].nom}`:''}</span><b>${fmtC(e.montant)}</b><span class="hint pjcum">payé ${fmtC(c)} · reste ${fmtC(x.c.montant-c)}</span></button></li>`)}${ctrModif===x.c.id?'':html`<li class="pctrmod"><button type="button" class="btn ghost small" data-cmod="${x.c.id}">${icn('i-crayon')}<span>Modifier le contrat</span></button></li>`}</ul>`};
  /* fiche d'un contrat : ajout (c absent) ou modification (12/12) ; même id de formulaire, data-cid = contrat modifié */
  const formC=c=>html`<form class="ptform" id="ctrForm"${c?html` data-cid="${c.id}"`:''}><label class="sr" for="cNom">Contrat</label><input id="cNom" maxlength="60" autocomplete="off" placeholder="${c?'Nom du contrat':'Nouveau contrat : maçon, menuisier…'}" value="${c?c.nom:''}">
      <label class="sr" for="cMont">Montant convenu</label><input id="cMont" inputmode="decimal" autocomplete="off" placeholder="montant (${U_SAISIE()})" value="${c?fmtC(c.montant):''}">
      <label class="sr" for="cCont">Contact, facultatif</label><input id="cCont" maxlength="40" inputmode="tel" autocomplete="off" placeholder="téléphone (facultatif)" value="${c&&c.contact||''}"><button class="btn small" type="submit">${c?html`${icn('i-coche')}<span>Enregistrer</span>`:html`${icn('i-plus')}<span>Ajouter</span>`}</button><button class="btn ghost small" type="button" data-ctrano>Annuler</button>
      <p class="hint ptmsg" role="status"></p></form>`;
  const titreC=x=>html`<b>${icn('i-contrat')} ${x.c.nom}</b><span>${fmtC(x.paye)} / ${fmtC(x.c.montant)}</span>`;
  const liC=x=>{const vu=ctrVus.has(x.c.id);return html`<li class="pctr"${x.ops.length?html` data-ctrli="${x.c.id}"`:''}>${x.ops.length?html`<button type="button" class="pctr-t pctr-b" data-ctrh="${x.c.id}" aria-expanded="${vu?'true':'false'}" aria-controls="ctrh-${x.c.id}" title="${vu?'Masquer':'Voir'} l'historique des paiements">${titreC(x)}<span class="chev" aria-hidden="true">${vu?'▾':'›'}</span></button>`:html`<div class="pctr-t">${titreC(x)}</div>`}
      <div class="pbar${x.reste<0?' trop':''}" role="img" aria-label="${Math.round(x.paye/x.c.montant*100)} % du contrat payé"><span style="width:${Math.min(100,x.paye/x.c.montant*100)}%"></span></div>
      <div class="pctr-a"><span class="hint">${x.reste>0?html`reste à payer <b>${fmtC(x.reste)}</b>`:x.reste<0?html`<span class="warn">payé en trop : ${fmtC(-x.reste)}</span>`:'entièrement payé'} · ${x.ops.length} paiement${x.ops.length>1?'s':''}${telDe(x.c.contact)}</span>
      ${x.reste>0&&!P.bien.vente?html`<button type="button" class="btn small" data-pjdep="${P.bien.id}" data-pjp="${pj.id}" data-pjc="${x.c.id}">${icn('i-pieces')}<span>Payer</span></button>`:''}<button type="button" class="btn ghost small" data-cmod="${x.c.id}" aria-label="Modifier le contrat « ${x.c.nom} »">${icn('i-crayon')}<span>Modifier</span></button>${x.ops.length?'':html`<button type="button" class="mini danger" data-cx="${x.c.id}" aria-label="Retirer le contrat « ${x.c.nom} »">✕</button>`}</div>${ctrModif===x.c.id?formC(x.c):''}${vu&&x.ops.length?histC(x):''}</li>`};
  const kv=(l,v,c='')=>html`<div><dt>${l}</dt><dd${c?html` class="${c}"`:''}>${v}</dd></div>`;
  $('projetTitre').innerHTML=html`${icnB(P.icone,'bico')} ${P.nom}`;
  const st=pj.statut?html`<span class="tagc${pj.statut==='termine'?' ok':pj.statut==='pause'?' warn':''}">${STATUTS_PJ[pj.statut]}</span>`:'';
  const ou=P.bien?html`<span class="hint">${pj.nom?html`projet de « ${P.bien.nom} »`:'projet du bien'}</span>`:html`<span class="hint">${TYPES_EVT[pj.type]||'Projet'} · projet sans bien</span>`;
  const ech=P.ech?(P.ech<today&&pj.statut!=='termine'?html`<span class="warn">${dmy(P.ech)}</span> <span class="hint">(passée)</span>`:dmy(P.ech)):'';
  const tel=pj.contact?html` <a href="tel:${pj.contact.replace(/[^+\d]/g,'')}">${pj.contact}</a>`:'';
  const liT=t=>html`<li class="ptache${t.fait?' fait':''}"><label class="check"><input type="checkbox" data-tf="${t.id}"${t.fait?' checked':''}> <span>${t.texte}${t.cout?html` <span class="hint">≈ ${fmtC(t.cout)} F</span>`:''}${t.fait&&t.date_fait?html` <span class="hint">· fait le ${dmy(t.date_fait)}</span>`:''}</span></label><button type="button" class="mini danger" data-tx="${t.id}" aria-label="Retirer la tâche « ${t.texte} »">✕</button></li>`;
  // ce qui reste : tâches, et leur coût estimé face au reste du budget
  const bilan=[];
  if(T.coutReste&&resteB!==null)bilan.push(T.coutReste>resteB?html`Le coût estimé de ce qui reste (${fmtC(T.coutReste)} F) dépasse le reste du budget de ${fmtC(T.coutReste-Math.max(0,resteB))} F.`:html`Le coût estimé de ce qui reste (${fmtC(T.coutReste)} F) tient dans le reste du budget (${fmtC(resteB)} F).`);
  if(T.coutReste&&!bud)bilan.push(html`Coût total estimé : ${fmtC(P.dep+T.coutReste)} F (déjà dépensé + coût estimé de ce qui reste).`);
  if(pj.avancement>0&&pj.avancement<100&&P.dep>0&&!P.evt){const fin=P.dep/(pj.avancement/100);bilan.push(html`Réalisé à ${pj.avancement} % pour ${fmtC(P.dep)} F : à ce rythme, le projet coûterait environ ${fmtC(Math.round(fin))} F au total${bud?(fin>bud*1.05?html`, au-dessus du budget`:fin<bud*.95?', sous le budget':', dans le budget'):''}.`)}
  // nom du projet (07/12) : modifiable ici ; proposé d'emblée quand le projet n'en a pas
  const nomF=html`<details class="pjnom"${pj.nom||P.evt?'':' open'}><summary>${icn('i-crayon')} ${pj.nom?'Renommer le projet':'Ce projet n\'a pas de nom : nommez-le'}</summary>
    <form class="ptform" id="pjNomForm"><label class="sr" for="pjNom">Nom du projet</label><input id="pjNom" maxlength="60" autocomplete="off" value="${pj.nom||''}" placeholder="Construction d'une chambre, clôture…"><button class="btn small" type="submit">Enregistrer</button><p class="hint ptmsg" role="status"></p></form></details>`;
  el.innerHTML=html`<div class="cstat">${st}${ou}</div>${nomF}
    ${bud?html`<div class="pavance"><div class="pbar${P.dep>bud?' trop':''}" role="img" aria-label="${pc} % du budget dépensé"><span style="width:${Math.min(100,pc)}%"></span></div></div>`:''}
    <dl class="ckv">${kv('Budget',bud?fmtC(bud):brut('<span class="hint">non fixé</span>'))}${kv('Dépensé',html`${fmtC(P.dep)}${pc!==null?html` <span class="hint">(${pc} %)</span>`:''}`)}${bud?kv(resteB>=0?'Reste du budget':'Dépassement',html`<b>${fmtC(Math.abs(resteB))}</b>`,resteB<0?'warn':''):''}${C.length?[kv(html`Contrats (${C.length})`,fmtC(totC)),kv('Reste à payer',html`<b>${fmtC(resteC)}</b>`)]:''}${T.n?kv('Tâches faites',html`${T.faites} / ${T.n}`):''}${T.coutReste?kv('Coût estimé du reste',fmtC(T.coutReste)):''}${pj.debut?kv('Début',dmy(pj.debut)):''}${ech?kv(P.evt?'Fin':'Échéance',ech):''}${pj.avancement!==undefined&&pj.avancement!==''&&!P.evt?kv('Travaux réalisés',pj.avancement+' %'):''}${pj.responsable?kv('Responsable',html`${pj.responsable}${tel}`):''}</dl>
    ${pj.note?html`<p class="hint">${pj.note}</p>`:''}${bilan.length?html`<ul class="analyse">${bilan.map(t=>html`<li>${t}</li>`)}</ul>`:''}
    <div class="row pjacts">${P.bien?(P.bien.vente?'':html`<button type="button" class="btn small" data-pjdep="${P.bien.id}" data-pjp="${pj.id}">${icn('i-plus')}<span>Investir</span></button>`):html`<button type="button" class="btn small" data-evdep="${pj.id}">${icn('i-plus')}<span>+ Dépense</span></button>`}<button type="button" class="btn ghost small" data-pjmod="${P.k}">${icn('i-crayon')}<span>Modifier le projet</span></button></div>
    ${P.bien?html`<h3 class="csous">${icn('i-contrat')}Contrats${C.length?html` (${C.length})`:''}</h3>
    ${C.length?html`<ul class="pctrs">${C.map(liC)}</ul>`:brut('<p class="hint">Aucun contrat : notez le prix convenu avec le maçon, le menuisier… ; chaque paiement lié au contrat fait baisser son reste.</p>')}
    ${ctrAjout&&!ctrModif?formC(null):html`<button type="button" class="btn ghost small" data-ctra>${icn('i-plus')}<span>Ajouter un contrat</span></button>`}`:''}
    <h3 class="csous">${icn('i-liste')}Ce qui reste à faire${T.afaire.length?html` (${T.afaire.length})`:''}</h3>
    ${T.afaire.length?html`<ul class="ptaches">${T.afaire.map(liT)}</ul>`:html`<p class="hint">${T.n?'Tout est fait.':'Aucune tâche notée : ajoutez ce qui reste à faire (coffrage, crépissage, électricité…), cochez-les au fur et à mesure.'}</p>`}
    <form class="ptform" id="tacheForm"><label class="sr" for="tTexte">Nouvelle tâche</label><input id="tTexte" maxlength="120" autocomplete="off" placeholder="Ajouter une tâche…">
      <label class="sr" for="tCout">Coût estimé, facultatif</label><input id="tCout" inputmode="decimal" autocomplete="off" placeholder="coût estimé (${U_SAISIE()})"><button class="btn small" type="submit">${icn('i-plus')}<span>Ajouter</span></button>
      <p class="hint ptmsg" role="status"></p></form>
    ${T.faites?html`<details class="pfaites"${faitesVu?' open':''}><summary>${icn('i-coche')} Déjà fait (${T.faites})</summary><ul class="ptaches">${(pj.taches||[]).filter(t=>t.fait).map(liT)}</ul></details>`:''}
    ${P.bien?tableMateriaux(P.ops):''}
    <h3 class="csous">${icn('i-journal')}${P.ops.length?html`${P.evt?'Dépenses':'Investissements'} du projet (${P.ops.length})`:html`Aucun${P.evt?'e dépense notée':' investissement noté'}`}</h3>
    ${P.ops.length?(()=>{let c=0;const l=P.ops.map(e=>({e,c:c+=e.montant})).slice(-30).reverse();
      return html`<p class="hint">Touchez une ligne pour la modifier ; cumul = total dépensé à cette date.${C.length?' L\'étiquette nomme le contrat payé.':''}</p>
      <ul class="cops pjops">${l.map(({e,c})=>html`<li><button type="button" class="pjop" data-pjop="${e.id}"><span>${dmy(e.date)}</span><span class="hint">${e.libelle}${tagMat(e)?html` · ${tagMat(e)}`:''}${CPT[e.compte]?html` · ${CPT[e.compte].nom}`:''}</span><b>${fmtC(e.montant)}</b>${e.contrat&&nomC[e.contrat]?html`<span class="tagc pjtr">${nomC[e.contrat]}</span>`:''}<span class="hint pjcum">cumul ${fmtC(c)}</span></button></li>`)}</ul>
      <div class="row" style="gap:8px;margin-top:10px"><button type="button" class="btn ghost small" data-pjj="${P.k}">${P.ops.length>30?html`Tout voir (${P.ops.length})`:'Voir'} au journal</button></div>`})():''}`;
  $('projetTitre').focus({preventScroll:true});   // le titre (pas un champ) : pas de clavier
}
/* écrire un changement d'un projet (tâches) : le bien (ses projets) ou l'événement */
async function changerProjet(k,f){const P=projetParCle(k);if(!P)return;const cp=x=>({...x,taches:(x.taches||[]).map(t=>({...t})),...(x.contrats?{contrats:x.contrats.map(c=>({...c}))}:{})});
  if(P.bien)await api.params({biens:BIENS.map(b=>b.id!==P.bien.id?b:{...b,projets:(b.projets||[]).map(p=>p.id!==P.pj.id?p:f(cp(p)))})});
  else await api.params({evenements:EVTS.map(x=>x.id!==P.evt.id?x:f(cp(x)))});
  await charger()}
$('projetRetour').onclick=fermerProjet;
$('projetCorps').addEventListener('change',async ev=>{const c=ev.target.closest('[data-tf]');if(!c)return;const id=c.dataset.tf,v=c.checked,k=carteProjet;
  try{await changerProjet(k,p=>{const t=p.taches.find(x=>x.id===id);if(t){t.fait=v;if(v)t.date_fait=today;else delete t.date_fait}return p});
    const q=$('projetCorps').querySelector(`[data-tf="${CSS.escape(id)}"]`);if(q)q.focus();status(v?'Tâche faite.':'Tâche remise à faire.')}
  catch(e){c.checked=!v;status('Non enregistré : '+e.message)}});
$('projetCorps').addEventListener('toggle',ev=>{if(ev.target.classList&&ev.target.classList.contains('pfaites'))faitesVu=ev.target.open},true);
$('projetCorps').addEventListener('click',async ev=>{
  const x=ev.target.closest('[data-tx]');
  if(x){if(!x.classList.contains('armed')){x.classList.add('armed');x.textContent='Retirer ?';x.setAttribute('aria-label',x.getAttribute('aria-label')+' : confirmer');return}
    const id=x.dataset.tx;try{await changerProjet(carteProjet,p=>{p.taches=p.taches.filter(t=>t.id!==id);return p});status('Tâche retirée.')}catch(e){status(e.message)}return}
  const j=ev.target.closest('[data-pjj]');
  if(j){const k=j.dataset.pjj,f=k.startsWith('e:')?k:'j:'+k.slice(2);navEtape(()=>{carteProjet=null;vueFin='patrimoine';view='patrimoine';carteCredit=null;carteCompte=null;filtre=f;query='';$('q').value='';shown=80;render()});allerJournal('journal');return}
  const o=ev.target.closest('[data-pjop]');if(o){startEdit(o.dataset.pjop);return}
  const cm=ev.target.closest('[data-cmod]');
  if(cm){ctrModif=ctrModif===cm.dataset.cmod?null:cm.dataset.cmod;ctrAjout=false;renderCarteProjet();const n=$('cNom');if(n){n.focus();n.select()}return}
  if(ev.target.closest('[data-ctra]')){ctrAjout=true;ctrModif=null;renderCarteProjet();const n=$('cNom');if(n)n.focus();return}
  if(ev.target.closest('[data-ctrano]')){const id=ctrModif;ctrAjout=false;ctrModif=null;renderCarteProjet();const a=$('projetCorps').querySelector(id?`[data-cmod="${CSS.escape(id)}"]`:'[data-ctra]');if(a)a.focus({preventScroll:true});return}
  /* tout le contrat se touche (titre, barre de progression, reste à payer : 10/12, demande de l'utilisateur), sauf ses
     boutons, le lien du téléphone et l'historique déplié ; au clavier, c'est le bouton du titre */
  const li=ev.target.closest('[data-ctrli]'),h=ev.target.closest('[data-ctrh]')||(li&&!ev.target.closest('a,button,form,.pctrh')?li.querySelector('[data-ctrh]'):null);
  if(h){const id=h.dataset.ctrh;if(ctrVus.has(id))ctrVus.delete(id);else ctrVus.add(id);renderCarteProjet();
    const q=$('projetCorps').querySelector(`[data-ctrh="${CSS.escape(id)}"]`);if(q)q.focus({preventScroll:true});return}
  const cx=ev.target.closest('[data-cx]');
  if(cx){if(!cx.classList.contains('armed')){cx.classList.add('armed');cx.textContent='Retirer ?';cx.setAttribute('aria-label',cx.getAttribute('aria-label')+' : confirmer');return}
    const id=cx.dataset.cx;try{await changerProjet(carteProjet,p=>{p.contrats=(p.contrats||[]).filter(c=>c.id!==id);return p});status('Contrat retiré.')}catch(e){status(e.message)}return}
  const d=ev.target.closest('[data-pjdep]');if(d){depenseProjet(d.dataset.pjdep,d.dataset.pjp,d.dataset.pjc);return}
  const e=ev.target.closest('[data-evdep]');if(e){depenseEvt(e.dataset.evdep);return}
  const m=ev.target.closest('[data-pjmod]');if(m)modifierProjet(m.dataset.pjmod)});
/* nommer le projet (07/12) */
$('projetCorps').addEventListener('submit',async ev=>{if(ev.target.id!=='pjNomForm')return;ev.preventDefault();const f=ev.target,nom=$('pjNom').value.trim();
  if(!nom)return f.querySelector('.ptmsg').textContent='Écrivez un nom.';
  try{await changerProjet(carteProjet,p=>{p.nom=nom;return p});status(`Projet nommé : ${nom}.`)}catch(e){f.querySelector('.ptmsg').textContent=e.message}});
/* nouveau contrat (07/12) ou contrat modifié (12/12, même id : ses paiements le suivent) : nom, montant convenu, contact */
$('projetCorps').addEventListener('submit',async ev=>{if(ev.target.id!=='ctrForm')return;ev.preventDefault();const f=ev.target,msg=t=>{f.querySelector('.ptmsg').textContent=t};
  const nom=$('cNom').value.trim(),contact=$('cCont').value.trim();let m=montantSaisi($('cMont').value.trim());
  if(!nom)return msg('Nommez le contrat (maçon, menuisier…).');if(!(m>0))return msg(`Montant convenu invalide (${U_SAISIE()}).`);
  const cid=f.dataset.cid,av=cid&&(etatContrats(projetParCle(carteProjet)||{bien:null}).find(y=>y.c.id===cid)||{}).c;
  if(av&&$('cMont').value.trim()===fmtC(av.montant))m=av.montant;   // montant non retouché : gardé tel quel (« 500 » vaudrait 500 000 en saisie en milliers)
  if(cid){try{await changerProjet(carteProjet,p=>{p.contrats=(p.contrats||[]).map(c=>{if(c.id!==cid)return c;const n={id:c.id,nom,montant:Math.round(m)};if(contact)n.contact=contact;return n});return p});
      ctrModif=null;renderCarteProjet();const a=$('projetCorps').querySelector(`[data-cmod="${CSS.escape(cid)}"]`);if(a)a.focus({preventScroll:true});
      const x=etatContrats(projetParCle(carteProjet)||{bien:null}).find(y=>y.c.id===cid);
      status(`Contrat modifié : ${nom}.${x&&x.reste<0?` Attention : déjà payé ${fmtC(x.paye)}, plus que le montant convenu.`:''}`)}catch(e){msg(e.message)}return}
  try{await changerProjet(carteProjet,p=>{const pris=new Set((p.contrats||[]).map(c=>c.id));p.contrats=(p.contrats||[]).concat([{id:nouvelId(nom,pris),nom,montant:Math.round(m),...(contact?{contact}:{})}]);return p});
    ctrAjout=false;renderCarteProjet();const a=$('projetCorps').querySelector('[data-ctra]');if(a)a.focus({preventScroll:true});status(`Contrat ajouté : ${nom}.`)}catch(e){msg(e.message)}});
$('projetCorps').addEventListener('submit',async ev=>{if(ev.target.id!=='tacheForm')return;ev.preventDefault();const f=ev.target,msg=t=>{f.querySelector('.ptmsg').textContent=t};
  const texte=$('tTexte').value.trim(),c=$('tCout').value.trim(),cout=c?montantSaisi(c):0;
  if(!texte)return msg('Écrivez la tâche.');if(!(cout>=0))return msg(`Coût invalide (${U_SAISIE()}).`);
  try{await changerProjet(carteProjet,p=>{p.taches.push({id:nouvelIdOp(),texte,fait:false,...(cout>0?{cout:Math.round(cout)}:{})});return p});
    const t=$('tTexte');if(t)t.focus();status(`Tâche ajoutée : ${texte}.`)}catch(e){msg(e.message)}});
/* ouvrir la fiche d'un projet dans menu ≡ › Événements et projets */
function modifierProjet(k){navEtape(()=>{view='donnees';if(!evtDirty)openEvt();showTab('tEvt');render()});
  setTimeout(()=>{const r=k.startsWith('e:')?$('evtList').querySelector(`.evrow[data-id="${CSS.escape(k.slice(2))}"]`):$('pjList').querySelector(`.pjrow[data-id="${CSS.escape(k.slice(2))}"]`);
    if(!r)return;const b=r.querySelector('.fmod');if(b&&!r.classList.contains('edit'))b.click();r.scrollIntoView({block:'center',behavior:doux()})},0)}
/* nouveau projet sur un bien : fiche vierge dans menu ≡ › Événements et projets, le bien déjà choisi */
function nouveauProjet(bid){navEtape(()=>{view='donnees';if(!evtDirty)openEvt();showTab('tEvt');render()});
  setTimeout(()=>{$('pjAdd').click();const r=$('pjList').lastElementChild;if(!r||!bid)return;const s=r.querySelector('.jBien');if(s&&BIEN[bid]){s.value=bid;r.querySelector('.jNom').focus()}},0)}
document.addEventListener('click',ev=>{const t=ev.target.closest('[data-pj],[data-pjnouv]');if(!t)return;ev.preventDefault();if(t.dataset.pj)ouvrirProjet(t.dataset.pj);else nouveauProjet(t.dataset.pjnouv)});

