/* Daftar — saisie d'une opération, annulation, collage d'une liste, postes et libellés, comptes et biens, devises.
   Un des six scripts de la page (app/index.html), chargés DANS L'ORDRE : noyau, vues, saisie, stats, reglages,
   demarrage. Scripts classiques (pas de modules) : leurs déclarations de premier niveau sont communes. Un script ne
   doit donc, en s'exécutant, appeler que ce qui est déclaré dans lui-même ou dans les précédents ; le démarrage
   (premier affichage) est dans demarrage.js, chargé en dernier. */
/* ================= saisie d'une opération ================= */
let touched={};  // champs réglés à la main : la reconnaissance du libellé ne les écrase plus
function fillSelects(){
  const keep=id=>$(id).value;
  const v={nat:keep('fNat'),cpt:keep('fCpt'),cat:keep('fCat'),vers:keep('fVers'),bien:keep('fBien')};
  const sansBien=$('fBien').options.length>0&&$('fBien').value==='';   // « aucun bien : projet sans bien » choisi (28/12) : gardé
  $('fNat').innerHTML=optsNat(v.nat||'depense',true);if(!$('fMotif').options.length)$('fMotif').innerHTML=MOTIFS_PERTE.map(m=>`<option value="${m.id}">${esc(m.l)}</option>`).join('');$('fCpt').innerHTML=optsComptes(v.cpt||'especes');
  $('fCat').innerHTML=optsPostes(CAT[v.cat]?v.cat:'autre');$('fVers').innerHTML=optsComptes(v.vers);$('fBien').innerHTML=optsBiens(v.bien)+(EVTS.some(estProjetLibre)?'<option value="">— aucun bien : projet sans bien —</option>':'');$('fBien').value=sansBien&&EVTS.some(estProjetLibre)?'':v.bien||(BIENS[0]||{}).id||'';
  $('dlPers').innerHTML=creances().map(c=>`<option value="${esc(c.nom)}">`).join('');
  const mt=$('fMat').value,mu=$('fMatU').value;$('fMat').innerHTML=`<option value="">— aucun —</option>`+MATERIAUX.map(m=>`<option value="${m.id}">${esc(m.label)}</option>`).join('');$('fMat').value=mt;
  $('fMatU').innerHTML=Object.entries(UNITES_MAT).map(([id,u])=>`<option value="${id}">${esc(u.pl)}</option>`).join('');$('fMatU').value=UNITES_MAT[mu]?mu:'sac';
  const cm=$('fCatM').value;$('fCatM').innerHTML=CATS_M.map(c=>`<option value="${c.id}"${c.id===cm?' selected':''}>${esc(c.l)}</option>`).join('');
  const cr=$('fCatR').value;$('fCatR').innerHTML=REVENUS.map(r=>`<option value="${r.id}"${r.id===cr?' selected':''}>${esc(r.label)} (${r.courant?'courant':'ponctuel'})</option>`).join('');
  const cp=$('fCatP').value,RP=REVENUS.filter(r=>!r.courant);$('fCatP').innerHTML=RP.map(r=>`<option value="${r.id}"${r.id===cp?' selected':''}>${esc(r.label)}</option>`).join('');
  const pc=$('pasteCpt').value;$('pasteCpt').innerHTML='<option value="">— non : compte reconnu dans chaque ligne —</option>'+COMPTES.map(c=>`<option value="${c.id}"${c.id===pc?' selected':''}>${esc(c.nom)}${c.type==='tiers'?' (tiers)':''}</option>`).join('');
  const ce=$('fEvt').value;$('fEvt').innerHTML='<option value="">— aucun : opération courante —</option>'+[...EVTS].sort((a,b)=>(b.debut||'').localeCompare(a.debut||'')).map(x=>`<option value="${x.id}"${x.id===ce?' selected':''}>★ ${esc(x.nom)}</option>`).join('');
  const ve=$('fVeh').value;$('fVeh').innerHTML='<option value="">— aucun engin —</option>'+VEHS().map(b=>`<option value="${b.id}"${b.id===ve?' selected':''}>${esc(b.nom)}</option>`).join('');
  const cv=$('fCatV').value;$('fCatV').innerHTML=CATS_V.map(c=>`<option value="${c.id}"${c.id===cv?' selected':''}>${c.l}</option>`).join('');
  if(!editId&&!touched.nat)deviner();majChamps();
}
/* « Pour » (foyers) : pourSel = choix fait à la main ; sinon membres reconnus dans la note (pourAuto) ; sinon la règle par
   défaut (poste Foyer → commun du premier foyer, sinon Moi). Seul un choix à la main ou reconnu est enregistré. */
let pourSel=null,pourAuto=null;
const pourEffectif=()=>pourSel||pourAuto||pourDe({nature:'depense',categorie:$('fCat').value,pour:[]});
/* Champ « Pour » (2026-11-27, demande de l'utilisateur) : Moi | Foyer 1 | Foyer 2… ; un foyer choisi ouvre son menu
   déroulant : « Tous (commun) » ou un ou plusieurs de ses membres (épouse, enfants…), cochés (parts égales). */
let pourOuvert=false;
// foyer affiché : celui du 1er foyer ou membre choisi ; « Moi » (chef de famille, membre de chaque foyer, 25/12) : le foyer
// dont le menu a été ouvert en dernier (pourFoyerVu), sinon le premier
let pourFoyerVu='';
const foyerDe=p=>{const x=p.find(i=>i!=='moi');if(x)return FOYER[x]?x:(MEMBRE[x]||{}).foyer||'';return p.includes('moi')&&FOYERS.length?(FOYER[pourFoyerVu]?pourFoyerVu:FOYERS[0].id):''};
function renderPour(){if($('wPour').hidden)return;const p=pourEffectif(),fo=foyerDe(p),F=FOYER[fo];
  // puces des foyers toujours visibles (demande du 28/11 ; « Moi » retiré des puces le 25/12 : il se coche dans le menu de
  // chaque foyer, avec son poids) : dépense générale = aucun coché ; on coche ou décoche
  const chip=(id,lab)=>`<button type="button" data-p="${id}" aria-pressed="${id===fo}">${esc(lab)}</button>`;
  let h=`<div class="chips">${FOYERS.map(f=>chip(f.id,f.nom)).join('')}</div>`;
  // rien de coché : dépense faite ailleurs (pour aucun foyer) — on décoche en touchant le choix actif
  if(!F)h+=`<span class="hint">${(CAT[$('fCat').value]||{}).pour==='general'&&!pourSel?'Dépense générale : ':''}aucun foyer coché : hors foyer.</span>`;
  if(F){const moi=p.includes('moi'),mb=p.filter(x=>MEMBRE[x]),tous=!mb.length&&!moi,nF=FOYERS.length;
    const noms=(moi?['Moi']:[]).concat(mb.map(x=>MEMBRE[x].nom));
    const lab=tous?'Tous (commun)':!moi&&/^tous les enfants/.test(libellePour(mb))?`Tous les enfants (${mb.length})`:noms.join(', ')+(noms.length>1?` (${noms.length})`:'');
    h+=`<div class="pourdd"><button type="button" class="pourBtn" aria-expanded="${pourOuvert}" aria-controls="pourList">${esc(F.nom)} : <b>${esc(lab)}</b> <span aria-hidden="true">▾</span></button>
      <div class="pourList" id="pourList"${pourOuvert?'':' hidden'}>
        <label class="check"><input type="checkbox" data-tous${tous?' checked':''}> Tous (commun)</label>
        ${(()=>{const E=F.membres.filter(m=>m.role==='enfant');if(E.length<2)return '';const tousE=E.every(m=>mb.includes(m.id))&&mb.length===E.length;
          return `<label class="check"><input type="checkbox" data-enfants${tousE?' checked':''}> Tous les enfants (${E.length}) <span class="hint">parts égales</span></label>`})()}
        <label class="check"><input type="checkbox" data-moi${moi?' checked':''}> Moi <span class="hint">chef de famille${nF>1?` · poids 1/${nF} dans chaque foyer`:''}</span></label>
        ${F.membres.map(m=>`<label class="check"><input type="checkbox" data-m="${m.id}"${mb.includes(m.id)?' checked':''}> ${esc(m.nom)} <span class="hint">${esc(ROLES[m.role]||'')}</span></label>`).join('')||'<span class="hint">Aucun membre : ajoutez-les dans Données et réglages › Foyers.</span>'}
      </div></div>`}
  $('fPour').innerHTML=h;$('fPourHint').hidden=!F}
$('fPour').addEventListener('click',ev=>{const t=ev.target.closest('[data-p],.pourBtn');if(!t)return;
  if(t.classList.contains('pourBtn')){pourOuvert=!pourOuvert;renderPour();return}
  const id=t.dataset.p,p=pourEffectif();
  // toucher le choix actif le décoche (demande du 28/11) : « aucun » = dépense faite ailleurs
  if(foyerDe(p)===id){pourSel=['aucun'];pourOuvert=false}
  else{pourSel=[id];pourFoyerVu=id;pourOuvert=true}
  touched.pour=true;renderPour()});
$('fPour').addEventListener('change',ev=>{const c=ev.target;if(c.type!=='checkbox')return;const fo=foyerDe(pourEffectif());if(!fo)return;
  if(c.dataset.tous!==undefined)pourSel=[fo];
  else if(c.dataset.enfants!==undefined){const E=FOYER[fo].membres.filter(m=>m.role==='enfant').map(m=>m.id);pourSel=c.checked?E:[fo]}
  else{pourFoyerVu=fo;const id=c.dataset.moi!==undefined?'moi':c.dataset.m;let mb=pourEffectif().filter(x=>MEMBRE[x]||x==='moi');
    mb=c.checked?mb.concat([id]):mb.filter(x=>x!==id);pourSel=mb.length?(mb.includes('moi')?['moi'].concat(mb.filter(x=>x!=='moi')):mb):[fo]}
  touched.pour=true;renderPour()});
/* carburant (05/12) : litres = montant ÷ prix du litre de l'engin, tant que la quantité n'est pas tapée à la main */
// type de matériau et quantité d'un achat pour une maison (22/12) : lus dans le libellé tant qu'ils ne sont pas touchés.
// 24/12 (demande de l'utilisateur) : dès qu'un matériau est choisi, Quantité, Prix unitaire et Prix total, l'un sous
// l'autre ; quantité × prix unitaire = prix total (= le montant de l'opération) et, dans l'autre sens, prix total ÷
// quantité = prix unitaire. matDernier : le prix tapé en dernier (pu | pt) est celui qu'on garde quand la quantité change.
let matDernier='pt',prixAuto=null;   // prixAuto : prix proposé d'après l'historique, remplacé tant qu'on n'a rien tapé
const pu2=v=>String(Math.round(v*100)/100).replace('.',',');
function majMat(){const g=guessMat($('fLib').value);
  if(!touched.mat)$('fMat').value=g.materiau||'';
  const q0=$('fMatQ').value;
  if(!touched.matq)$('fMatQ').value=g.quantite?String(g.quantite).replace('.',','):'';
  if(!touched.matu)$('fMatU').value=(!touched.matq&&g.unite)||(MAT[$('fMat').value]||MAT.autre).unite;
  const avec=!!$('fMat').value,fcfa=devSaisie()==='XAF';
  $('wMatQ').hidden=!avec;$('wMatPU').hidden=$('wMatPT').hidden=!avec||!fcfa;   // compte en devise : le montant seul
  // prix proposé d'après l'historique (24/12) tant qu'aucun prix n'a été tapé (ni montant, ni prix unitaire)
  const h=avec&&fcfa&&!touched.matpu&&(prixAuto||!$('fAmt').value.trim())?prixHabituel($('fMat').value,$('fMatU').value,$('fLib').value,editId):null;
  if(h){$('fMatPU').value=pu2(h.pu);matDernier='pu';prixAuto=h;syncPrix('q');if(!(num($('fMatQ').value)>0))$('fMatHint').textContent='';
    $('fMatHint').textContent=($('fMatHint').textContent?$('fMatHint').textContent+' · ':'')+`prix du ${dmy(h.date)} (« ${h.libelle} »), modifiable`}
  else if(avec&&fcfa){if(prixAuto&&!touched.matpu){prixAuto=null;$('fMatPU').value='';if(document.activeElement!==$('fAmt'))$('fAmt').value=''}syncPrix($('fMatQ').value!==q0?'q':'init')}
  else $('fMatHint').textContent=''}
// src : 'pu' (prix unitaire tapé), 'pt' (prix total tapé), 'q' (quantité changée), 'amt' (montant de l'opération tapé)
function syncPrix(src){if(!$('fMat').value||devSaisie()!=='XAF')return;
  const q=num($('fMatQ').value)||0,PU=$('fMatPU'),PT=$('fMatPT'),pose=(el,v)=>{if(document.activeElement!==el)el.value=v};
  const total=t=>{pose(PT,t>0?String(t):'');if(t>0&&document.activeElement!==$('fAmt'))$('fAmt').value=versSaisie(t)};
  if(src==='pu'||(src==='q'&&matDernier==='pu')){if(src==='pu')matDernier='pu';const pu=num(PU.value);if(q>0&&pu>0)total(Math.round(q*pu))}
  else if(src==='pt'){matDernier='pt';const t=Math.round(num(PT.value));if(t>0&&document.activeElement!==$('fAmt'))$('fAmt').value=versSaisie(t);pose(PU,q>0&&t>0?pu2(t/q):'')}
  else{if(src==='amt')matDernier='pt';const t=amtVal();pose(PT,t>0?String(t):'');pose(PU,q>0&&t>0?pu2(t/q):'')}
  const t=amtVal(),pu=num(PU.value),u=$('fMatU').value;
  $('fMatHint').textContent=q>0&&t>0?`${fmtQte(q,u)} × ${fmtC(Math.round(pu>0?pu:t/q))} = ${fmtC(t)} FCFA`:'';
  if(src==='pu'||src==='pt'||src==='q')amtHint()}
function majLitres(v){const h=$('fQtyHint');if(!h)return;
  if(!v||$('fCatV').value!=='carburant'||$('fUnit').value!=='L'){h.textContent='';return}
  const m=amtVal(),p=prixLitre(v);
  if(!touched.qty){$('fQty').value=m>0?String(litresDe(m,v)).replace('.',','):'';h.textContent=m>0?`calculé : ${fmtC(m)} ÷ ${String(p).replace('.',',')} F/L (${CARBURANTS[v.carburant||'essence'].toLowerCase()}) · modifiable`:`prix du litre : ${String(p).replace('.',',')} F (fiche de l'engin)`}
  else h.textContent=num($('fQty').value)>0&&m>0?`soit ${fmtC(Math.round(m/num($('fQty').value)))} F/L`:''}
let suspLien='';    // opération modifiée qui régularise une somme en suspens (31/12) : le lien est gardé
let detteLien='';   // dépense ou paiement modifié qui paie une dette (02/12) : le lien est gardé
/* case « Achat du bien lui-même » (05/12, règle de l'utilisateur) : cochable seulement si la fiche du bien n'a pas de prix
   d'achat ; sinon le prix est déjà dans le coût de revient et l'opération est un frais ou des travaux. Exceptions : un achat en
   tranches avec un reste à payer ; une opération d'achat qu'on modifie (achatFixe = id du bien) : coché, figé. */
var achatFixe='';  // var : majChamps s'exécute au chargement, avant cette ligne
function majAchat(n){const c=$('fAchat'),h=$('fAchatHint'),b=n==='investissement'?BIEN[$('fBien').value]:null;
  if(!b){c.disabled=false;h.textContent='';return}
  // achat en tranches avec un reste à payer (05/12) : la case reste libre, pour noter une tranche
  const tr=b.tranches?etatAchat(b):null;
  if(tr&&tr.reste>0){c.disabled=false;h.textContent=`Achat en tranches : reste à payer ${fmtC(tr.reste)} FCFA${b.vendeur?' à '+b.vendeur:''}. Cochez pour noter une tranche.`;return}
  if(b.prix_achat>0){c.disabled=true;c.checked=achatFixe===b.id;
    h.textContent=c.checked?`Achat au prix de la fiche (${fmtC(b.prix_achat)} FCFA) : compté une seule fois dans le coût de revient.`
      :`Le prix d'achat (${fmtC(b.prix_achat)} FCFA) est déjà dans la fiche du bien : cette opération est un frais ou des travaux.`;return}
  c.disabled=false;const deja=etatBien(b).achatNote;
  h.textContent=deja&&!(editId&&c.checked)?`Achat déjà noté : ${fmtC(deja)} FCFA. Cocher ajoute un versement au prix d'achat.`:''}
/* projet d'un investissement (06/12) : champ visible dès que le bien a un projet (07/12) ; sinon l'investissement va au projet
   unique, ou au premier (projet principal). Reconnaissance : un mot du nom du projet dans le libellé (« maçonnerie… »). */
function projetCite(b,lib){const L=normTxt(lib||'');let best=null,lg=0;
  for(const p of b.projets||[])for(const w of normTxt(p.nom||'').split(/[^a-z0-9]+/))if(w.length>=4&&w.length>lg&&wordPos(L,w)>=0){best=p.id;lg=w.length}
  return best}
function majProjetSaisie(n){const w=$('wProjet'),s=$('fProjet'),b=n==='investissement'&&!$('fAchat').checked?BIEN[$('fBien').value]:null,ps=b?b.projets||[]:[];
  w.hidden=!ps.length;if(w.hidden){majContrat();return}   // 07/12 : visible dès un projet ; « aucun projet » par défaut
  const v=s.value;s.innerHTML='<option value="">— aucun projet —</option>'+ps.map(p=>`<option value="${esc(p.id)}">${esc(p.nom||'Projet sans nom')}${p.statut==='termine'?' · terminé':''}</option>`).join('');
  s.value=touched.projet&&(v===''||ps.some(p=>p.id===v))?v:projetCite(b,$('fLib').value)||'';majContrat()}
/* contrat payé (07/12) : champ visible si le projet choisi a des contrats ; chaque option rappelle le reste à payer ; un mot du
   nom du contrat dans le libellé (« tranche maçon ») le choisit */
function majContrat(){const w=$('wContrat'),s=$('fContrat'),b=BIEN[$('fBien').value],pid=$('wProjet').hidden?'':$('fProjet').value,pj=b&&pid?(b.projets||[]).find(p=>p.id===pid):null,cs=pj&&pj.contrats||[];
  w.hidden=!cs.length;if(w.hidden){$('fContratHint').textContent='';return}
  const paye=c=>sum(all.filter(e=>e.id!==editId&&enProjet(e,b,pid)&&e.contrat===c.id)),v=s.value;
  s.innerHTML='<option value="">— aucun contrat —</option>'+cs.map(c=>`<option value="${esc(c.id)}">${esc(c.nom)}</option>`).join('');
  s.value=touched.contrat&&(v===''||cs.some(c=>c.id===v))?v:projetCite({projets:cs},$('fLib').value)||'';
  const c=cs.find(x=>x.id===s.value);$('fContratHint').textContent=c?`Contrat de ${fmtC(c.montant)} FCFA : reste à payer ${fmtC(Math.max(0,c.montant-paye(c)))} FCFA avant ce paiement.`:''}
function majChamps(){
  const n=$('fNat').value;
  $('wPour').hidden=!(n==='depense'&&foyerActif()&&!estTiers($('fCpt').value));renderPour();
  // dette (02/12) : à qui, échéance, poste au paiement (achat à crédit) ; « Argent reçu » = emprunt, seul cas où un compte bouge
  const recu=n==='dette'&&$('fRecu').checked;
  $('wCat').hidden=!(n==='depense'||(n==='dette'&&!recu));$('wVers').hidden=n!=='virement';$('wPers').hidden=!(n==='pret'||n==='remboursement'||n==='dette');
  $('wEch').hidden=!(n==='pret'||n==='dette');$('wRecu').hidden=n!=='dette';$('fCpt').closest('.field').hidden=n==='dette'&&!recu;
  $('fPersLab').textContent=n==='dette'?'À qui (personne ou entité)':'Personne';$('fCatLab').textContent=n==='dette'?'Poste de la dépense au paiement':'Poste';$('wBien').hidden=!(n==='investissement'||n==='cession');$('wAchat').hidden=n!=='investissement';
  majAchat(n);majProjetSaisie(n);
  {// vente d'un bien : encaissement (comptant ou échéance d'un reste dû), avec le reste dû avant et après (01/12)
   const b=BIEN[$('fBien').value],vs=n==='cession'&&b&&b.vente?etatVente(b):null,m=cfa($('fAmt').value);
   $('fBienHint').textContent=n!=='cession'?'':!b?'':!b.vente?"Ce bien n'a pas de vente enregistrée : « Vendre » sur sa carte (Mes biens) fixe le prix et le reste dû.":
     `Encaissement d'échéance : reste dû ${fmtC(Math.max(0,vs.reste))} FCFA${b.vente.acheteur?' par '+b.vente.acheteur:''}${m>0?` → après : ${fmtC(Math.max(0,vs.reste-(editId&&(all.find(e=>e.id===editId)||{}).bien===b.id?m-(all.find(e=>e.id===editId)||{}).montant:m)))} FCFA`:''}.`}
  $('wRev').hidden=n!=='revenu';$('wEvt').hidden=!(((n==='depense'||n==='revenu')&&EVTS.length)||(n==='investissement'&&EVTS.some(estProjetLibre)));
  // investissement (28/12) : la liste ne propose que les projets sans bien ; « Projet sans bien » au lieu d'« Événement »
  {const inv=n==='investissement',lab=document.querySelector('label[for="fEvt"]');if(lab)lab.textContent=inv?'Projet sans bien (facultatif avec un bien)':'Événement (facultatif)';
   $('fEvtHint').textContent=inv?"Investissement d'un projet sans bien (formation, dossier…) : choisissez « aucun bien » plus haut, ou gardez le bien.":"Rattachée à un événement, l'opération compte comme exceptionnelle.";
   [...$('fEvt').options].forEach(o=>{if(o.value){const x=EVT[o.value];o.hidden=o.disabled=inv&&!(x&&estProjetLibre(x))}});
   if(inv&&$('fEvt').value&&!estProjetLibre(EVT[$('fEvt').value]||{}))$('fEvt').value=''}
  // « dont ponctuel » : seulement pour un revenu courant hors événement (un revenu ponctuel l'est déjà en entier)
  $('wPonct').hidden=!(n==='revenu'&&(REV[$('fCatR').value]||{}).courant&&!($('fEvt').value&&!$('wEvt').hidden));
  // revenu du mois de (prime de novembre versée en décembre) : mois de la date par défaut, sinon de 3 mois avant à 1 mois après
  $('wMoisR').hidden=n!=='revenu';
  if(n==='revenu'){const d=$('fDate').value||today,v=$('fMoisR').value,y=+d.slice(0,4),m=+d.slice(5,7)-1,L=[];
    for(let k=-3;k<=1;k++){const x=new Date(y,m+k,1);L.push(`${x.getFullYear()}-${pad(x.getMonth()+1)}`)}
    const nom=k=>new Date(+k.slice(0,4),+k.slice(5)-1,1).toLocaleDateString('fr-FR',{month:'long',year:'numeric'});
    $('fMoisR').innerHTML=L.map(k=>`<option value="${k===d.slice(0,7)?'':k}">${k===d.slice(0,7)?`${nom(k)} (mois de la date)`:nom(k)}</option>`).join('');
    $('fMoisR').value=L.includes(v)&&v!==d.slice(0,7)?v:''}
  // champs du véhicule : dépense du poste du véhicule, ou investissement dans un bien véhicule
  const bInv=n==='investissement'&&BIEN[$('fBien').value]&&BIEN[$('fBien').value].vehicule?BIEN[$('fBien').value]:null;
  const ctx=VEHS().length>0&&(bInv||(n==='depense'&&VEHS().some(b=>b.poste===$('fCat').value)));
  // poste partagé avec un engin (Foyer + groupe électrogène) : « aucun engin » par défaut, sauf engin reconnu dans le libellé
  const partage=ctx&&!bInv&&!posteDedie($('fCat').value);
  if(ctx&&!bInv&&!touched.veh){if(partage)$('fVeh').value=guessOp($('fLib').value).vehicule||'';else{const g=enginDe($('fLib').value,$('fCat').value,'');if(g)$('fVeh').value=g.id}}
  const v=bInv||BIEN[$('fVeh').value]||VEH();
  $('wVeh').hidden=!ctx;$('wVehSel').hidden=!!bInv||(VEHS().length<2&&!partage);
  const sansEngin=ctx&&!bInv&&!$('wVehSel').hidden&&!$('fVeh').value;
  document.querySelectorAll('#wVeh .vehdet').forEach(x=>{x.hidden=sansEngin});if(sansEngin)$('vidBox').hidden=true;
  $('wMai').hidden=!(n==='investissement'&&BIEN[$('fBien').value]&&BIEN[$('fBien').value].maison);
  if(ctx&&!sansEngin){const k=kmNow(v),km=num($('fKm').value),vd=vidangeDe(v);$('fKmLab').textContent=`Compteur (${UK(v)})`;$('fKmHint').textContent=k?`Dernier relevé (${v.nom}) : ${nb(k)} ${UK(v)}`:'';
    const vid=$('fCatV').value==='entretien'&&isVidange({libelle:$('fLib').value})&&km>0;$('vidBox').hidden=!vid;
    if(vid){if(!touched.vidnext)$('fVidNext').value=Math.round(km+vd.intervalle);$('fVidU').textContent=UK(v);$('fVidInt').textContent=`(compteur + intervalle de ${nb(vd.intervalle)}, modifiable)`}}
  majLitres(ctx&&!sansEngin?v:null);
  if(!$('wMai').hidden)majMat();
  $('fCptLab').textContent={revenu:'Reçu sur',remboursement:'Reçu sur',virement:'Depuis le compte',dette:'Reçu sur',perte:'Compte touché',suspens:$('fAtt').value?'Attendue sur':'Débitée de',regularisation:'Rendue sur'}[n]||'Payé avec';
  // perte et somme en suspens (31/12)
  $('wMotif').hidden=n!=='perte';$('wAtt').hidden=n!=='suspens';
  $('fAttHint').textContent=$('fAtt').value?"Rien n'est compté tant que la somme n'est pas reçue.":"Le solde du compte baisse, la somme reste à vous : ni entrée ni sortie jusqu'à « Régulariser ».";
  majDevise();   // devise du compte choisi (04/12) ; l'aide du montant suit au changement de champ
  // « Emprunt remboursé » : seulement en modifiant un paiement existant (il se note depuis Patrimoine › Dettes)
  // et « Régularisation » (31/12), qui se note depuis la somme en suspens
  for(const k of ['paiement','regularisation']){const op=$('fNat').querySelector(`option[value="${k}"]`);if(op)op.hidden=op.disabled=n!==k}
}
function deviner(){
  const lib=$('fLib').value;if(!lib.trim()){$('fLibHint').textContent='';return}const g=guessOp(lib);
  if(!touched.nat)$('fNat').value=g.nature;
  if(!touched.cpt)$('fCpt').value=g.compte;
  if(!touched.vers&&g.vers)$('fVers').value=g.vers;
  if(!touched.pers&&g.personne)$('fPers').value=g.personne;
  if(!touched.motif&&g.motif)$('fMotif').value=g.motif;
  if(!touched.att&&g.nature==='suspens')$('fAtt').value=g.attendu?'1':'';
  if(!touched.recu&&g.nature==='dette')$('fRecu').checked=!!g.recu;
  if(!touched.bien&&g.bien)$('fBien').value=g.bien;
  if(!touched.cat)$('fCat').value=g.nature==='depense'||g.nature==='dette'?g.categorie||guessCat(lib):guessCat(lib);
  if(!touched.catv&&g.cat_vehicule)$('fCatV').value=g.cat_vehicule;
  if(!touched.catm&&g.cat_maison)$('fCatM').value=g.cat_maison;
  if(!touched.rev&&g.cat_revenu)$('fCatR').value=g.cat_revenu;
  if(!touched.evt)$('fEvt').value=g.evenement||'';
  pourAuto=g.pour&&g.pour.length?g.pour:null;
  majChamps();amtHint();
  // ce que la reconnaissance a réglé (champs non modifiés à la main), affiché sous le libellé
  const n=$('fNat').value,bits=[];
  if(!touched.nat)bits.push(NAT[n].l.toLowerCase());
  if(n==='depense'&&!touched.cat)bits.push('poste '+((CAT[$('fCat').value]||{}).label||''));
  if(n==='virement'&&!touched.vers)bits.push(`${nomCpt($('fCpt').value)} → ${nomCpt($('fVers').value)}`);
  else if(!touched.cpt&&!(n==='dette'&&!$('fRecu').checked))bits.push(($('fCptLab').textContent||'').toLowerCase()+' '+nomCpt($('fCpt').value));
  if(n==='investissement'&&!touched.bien&&BIEN[$('fBien').value])bits.push('bien '+BIEN[$('fBien').value].nom);
  if(n==='revenu'&&!touched.rev&&REV[$('fCatR').value]){const r=REV[$('fCatR').value];bits.push(`${r.label} (${r.courant?'courant':'ponctuel'})`)}
  if(n==='perte'&&!touched.motif)bits.push(motifNom($('fMotif').value).toLowerCase());
  if(!$('wEvt').hidden&&!touched.evt&&EVT[$('fEvt').value])bits.push('★ '+EVT[$('fEvt').value].nom+' (exceptionnel)');
  if((n==='pret'||n==='remboursement'||n==='dette')&&!touched.pers&&$('fPers').value)bits.push($('fPers').value);
  if(n==='dette'&&!touched.recu)bits.push($('fRecu').checked?'emprunt (argent reçu)':'achat à crédit');
  if(!$('wPour').hidden&&!touched.pour&&pourAuto)bits.push('pour '+pourAuto.map(nomPour).join(', '));
  $('fLibHint').textContent=bits.length?'Reconnu : '+bits.join(' · ')+' (modifiable ci-dessous)':'';
}
$('fDate').value=today;
$('fDate').addEventListener('change',()=>{if($('fNat').value==='revenu')majChamps()});   // « Revenu du mois de » suit la date
/* Nouveau jour (1.4.7) : la page reste ouverte (onglet de l'ordinateur, application du téléphone en arrière-plan) d'un jour
   à l'autre ; « aujourd'hui » était figé au chargement, et Saisir proposait encore la date de la veille. Au retour sur la
   page, à l'ouverture de Saisir et chaque minute : nouvelle date, formulaire remis à aujourd'hui (sauf modification en
   cours), mois affiché avancé s'il était le mois en cours, période des Statistiques « 30 derniers jours » décalée. */
function nouveauJour(){
  const t=iso(new Date());if(t===today)return false;
  const ancien=today,etaitCourant=cur.y===now.getFullYear()&&cur.m===now.getMonth();
  now=new Date();today=t;
  if(!editId)$('fDate').value=today;
  if(etaitCourant)cur={y:now.getFullYear(),m:now.getMonth()};
  if(statsAu===ancien){statsAu=today;statsDu=addJ(today,-29)}
  if(ready)render();return true;
}
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')nouveauJour()});
addEventListener('focus',nouveauJour);addEventListener('pageshow',nouveauJour);setInterval(nouveauJour,60000);
fillSelects();
const AMT_HINT=()=>SAISIE_K?'10 = 10 000 · 0,5 = 500':'par exemple 10000';   // court : le champ est sur une demi-ligne
/* Une opération : le montant est toujours positif ; un signe − tapé devant veut dire « sortie » (dépense) */
/* compte en devise (04/12) : le montant se tape dans la devise du compte choisi (2 décimales, sans « milliers ») ; amtVal()
   rend toujours des francs CFA (au taux actuel), amtDev() le montant dans la devise */
function devSaisie(){return $('fNat').value==='dette'&&!$('fRecu').checked?'XAF':devCpt($('fCpt').value)}
function amtNeg(){return /^\s*[-−]/.test($('fAmt').value)}
function amtBrut(){return $('fAmt').value.replace(/^\s*[-−]\s*/,'')}
function amtDev(){if(devSaisie()==='XAF')return 0;const v=num(amtBrut());return v>0?Math.round(v*100)/100:NaN}
function amtVal(){const d=devSaisie();if(d==='XAF')return cfa(amtBrut());const v=amtDev();return v>0?Math.round(v*(devInfo(d).taux||1)):NaN}
/* virement vers un compte en devise : montant reçu (sinon converti au taux actuel) */
function montantVers(){const v=$('fVers').value;if($('fNat').value!=='virement'||!enDevise(v))return 0;const t=$('fMV').value.trim();
  if(t){const x=num(t);return x>0?Math.round(x*100)/100:NaN}const m=amtVal();return m>0?Math.round(m/(devInfo(devCpt(v)).taux||1)*100)/100:0}
function majDevise(){const d=devSaisie(),D=devInfo(d);
  document.querySelectorAll('#oneForm .uS').forEach(x=>x.textContent=d==='XAF'?(SAISIE_K?'(en milliers)':'(FCFA)'):`(en ${D.code})`);
  const v=$('fVers').value,dv=$('fNat').value==='virement'&&enDevise(v);$('wMV').hidden=!dv;
  if(dv){const Dv=devInfo(devCpt(v)),m=amtVal();$('fMVLab').textContent=`Montant reçu sur ${nomCpt(v)} (en ${Dv.code})`;$('fMV').placeholder=m>0?String(Math.round(m/(Dv.taux||1)*100)/100).replace('.',','):''}}
function amtHint(){majDevise();const v=amtVal(),d=devSaisie();
  $('fAmtHint').textContent=v>0?(d==='XAF'?`= ${fmtC(v)} FCFA`:`≈ ${fmtC(v)} FCFA au taux de ${String(devInfo(d).taux).replace('.',',')} FCFA pour 1 ${d}`)+(amtNeg()?' · sortie':''):($('fAmt').value.trim()?'Montant non reconnu':d==='XAF'?AMT_HINT():`Montant en ${d}, par exemple 12,50`)}
$('fQty').addEventListener('input',()=>{touched.qty=!!$('fQty').value.trim();majChamps()});
$('fMat').addEventListener('change',()=>{touched.mat=true;majChamps()});
$('fMatQ').addEventListener('input',()=>{touched.matq=!!$('fMatQ').value.trim();syncPrix('q')});
$('fMatPU').addEventListener('input',()=>{touched.matpu=true;prixAuto=null;syncPrix('pu')});
$('fMatPT').addEventListener('input',()=>{touched.matpu=true;prixAuto=null;syncPrix('pt')});
$('fAmt').addEventListener('input',()=>{prixAuto=null;if(!$('wMatPT').hidden){touched.matpu=true;syncPrix('amt')}});
$('fMatU').addEventListener('change',()=>{touched.matu=true;majChamps()});
$('fAmt').addEventListener('input',()=>{amtHint();if(!$('wVeh').hidden)majChamps();if($('fNat').value==='cession')majChamps();if(amtNeg()&&!touched.nat&&['revenu','remboursement'].includes($('fNat').value)){$('fNat').value='depense';majChamps()}});
['input','change','compositionend'].forEach(t=>$('fLib').addEventListener(t,deviner));
$('fAchat').addEventListener('change',()=>majProjetSaisie($('fNat').value));   // achat du bien : pas de projet (06/12)   // claviers de téléphone : la saisie prédictive n'émet pas toujours « input »
[['fNat','nat'],['fCpt','cpt'],['fCat','cat'],['fVers','vers'],['fBien','bien'],['fPers','pers'],['fRecu','recu'],['fMotif','motif'],['fAtt','att'],['fCatV','catv'],['fCatM','catm'],['fCatR','rev'],['fEvt','evt'],['fVeh','veh'],['fProjet','projet'],['fContrat','contrat']].forEach(([i,k])=>$(i).addEventListener(i==='fPers'?'input':'change',()=>{touched[k]=true;majChamps();amtHint()}));
$('fKm').addEventListener('input',majChamps);
$('fVidNext').addEventListener('input',()=>{touched.vidnext=true});
const tabs=[['tOne','oneForm'],['tPaste','pasteBox'],['tRel','relBox'],['tPostes','posteBox'],['tCB','cbBox'],['tEvt','evtBox'],['tRev','revBox'],['tFoy','foyBox'],['tProg','progBox'],['tSai','saisieBox'],['tPar','paritesBox'],['tSav','savBox']];
/* garderMenu : rétablissement par le bouton retour (le menu ou la page est décidé par l'étape rétablie) ; sinon, choisir un
   onglet ouvre sa PAGE (le menu ≡ se ferme) */
function showTab(t,focus,garderMenu){if(t!=='tOne')saisieSeule=false;if(!garderMenu)menuReglages=false;tabs.forEach(([tt,p])=>{const on=tt===t;$(tt).setAttribute('aria-selected',on);$(tt).tabIndex=on?0:-1;$(p).hidden=!on});majRubSaisie();navNoter();if(focus)$(t).focus()}
/* « Saisir » montre seulement la carte de saisie (onglets cachés) ; « Données et réglages » montre tout */
/* trois façons de montrer Données et réglages : « seule » (bouton Saisir : la carte de saisie), « menu » (≡ : la liste des
   réglages, aucun panneau), « page » (un réglage choisi dans le menu, avec « ‹ Réglages » pour y revenir) */
function majRubSaisie(){const d=view==='donnees',s=d&&saisieSeule,m=d&&!s&&menuReglages;$('saisie').classList.toggle('seule',s);
  $('saisie').classList.toggle('regmenu',m);$('saisie').classList.toggle('regpage',d&&!s&&!m);
  const t=ongletActif();$('titrePage').textContent=t?$(t).querySelector('span').textContent:'';$('saisie').setAttribute('aria-label',s?'Saisir une opération':'Données et réglages');$('aSaisir').setAttribute('aria-pressed',s);$('aDon').setAttribute('aria-pressed',d&&!s)}
tabs.forEach(([t,p])=>{$(t).setAttribute('aria-controls',p);$(t).type='button';$(p).setAttribute('role','tabpanel');$(p).setAttribute('aria-labelledby',t)});
document.querySelector('.tabs').addEventListener('keydown',ev=>{
  const i=tabs.findIndex(([t])=>t===ev.target.id);if(i<0)return;
  const j={ArrowRight:i+1,ArrowLeft:i-1,Home:0,End:tabs.length-1}[ev.key];if(j===undefined)return;
  ev.preventDefault();showTab(tabs[(j+tabs.length)%tabs.length][0],true)});
tabs.forEach(([t])=>$(t).onclick=()=>{if(t==='tSav'){renderHistorique();renderCorbeille();renderSauvAuto();majStockage();majSante()}if((t==='tEvt'||t==='tRev')&&!evtDirty)openEvt();if(t==='tFoy'&&!foyDirty)openFoyers();if(t==='tProg'&&!progDirty)openProg();if(t==='tRel')initReleve();showTab(t);enHaut()});
$('retourReglages').onclick=()=>{navEtape(()=>{menuReglages=true;render()});enHaut();$(ongletActif()).focus({preventScroll:true})};showTab('tOne');
/* modifications non enregistrées : point orange sur l'onglet et bouton « Enregistrer » mis en évidence ; avertissement si on ferme la page */
const BROUILLONS=[['tPostes',()=>dirty,['savePostes']],['tCB',()=>cbDirty,['saveCpt','saveBien']],['tEvt',()=>evtDirty,['evtSave','pjSave']],['tRev',()=>evtDirty,['revSave']],['tFoy',()=>foyDirty,['foySave']],['tProg',()=>progDirty,['progSave']],['tPar',()=>devDirty,['saveDev']]];
function majBrouillons(){BROUILLONS.forEach(([t,d,bs])=>{const on=!!d();$(t).classList.toggle('brouillon',on);$(t).title=on?'Modifications non enregistrées':'';bs.forEach(b=>$(b).classList.toggle('brouillon',on))})}
['input','change','click'].forEach(e=>$('saisie').addEventListener(e,()=>setTimeout(majBrouillons,0)));
setInterval(majBrouillons,1500);
window.addEventListener('beforeunload',ev=>{if(BROUILLONS.some(([,d])=>d())){ev.preventDefault();ev.returnValue=''}});
/* unité de saisie : textes, exemples et champs suivent l'option */
function U_SAISIE(){return SAISIE_K?'en milliers':'en FCFA'}
function majSaisie(){
  document.querySelectorAll('.uS').forEach(x=>x.textContent=SAISIE_K?'(en milliers)':'(FCFA)');
  document.querySelectorAll('.uS-court').forEach(x=>x.textContent=U_SAISIE());
  document.querySelectorAll('.uS-acc').forEach(x=>x.textContent=SAISIE_K?'les montants se tapent en milliers':'les montants se tapent en francs CFA');
  document.querySelectorAll('[data-k]').forEach(x=>x.textContent=exK(+x.dataset.k));
  $('fAmt').placeholder=exK(10);
  $('pasteK').checked=SAISIE_K;
  $('pasteText').placeholder=[`${exK(10)} vivres le 02/10/26`,`${exK(4)} dej`,`${exK(200)} salaire banque le 27/10/26`,`${exK(80)} retrait banque`,`${exK(100)} épargne banque > mobile`,`prêt ${exK(100)} Ali échéance 30/07/26`,`remb ${exK(75)} Ali`,`${exK(50)} ciment maison`,`${exK(25)} carburant 35,7L 110882km`,`${exK(17)} vidange huile 110818km`,`${exK(12)} pharmacie`,`${exK(30)} scolarité banque`,`${exK(5)} crédit mobile`].join('\n');
  $('saisieK').checked=SAISIE_K;
  $('saisieKInfo').textContent=SAISIE_K?'Activé : tapez 10 pour 10 000 FCFA. Un nombre de 10 000 ou plus est pris tel quel.':'Désactivé : tapez le vrai montant, par exemple 10000 pour 10 000 FCFA.';
  amtHint();
}
$('saisieK').addEventListener('change',()=>{SAISIE_K=$('saisieK').checked;lsSet('daftar-saisie-milliers',SAISIE_K?'1':'0');
  majSaisie();if(!dirty)openPostes();if(!cbDirty)openCB();if(!evtDirty)openEvt();openProjet();render();status(SAISIE_K?'Montants en milliers sur cet appareil.':'Montants en francs CFA sur cet appareil.')});
majSaisie();
/* clavier Daftar des montants : remplace le clavier du téléphone (qui n'a pas toujours le signe −) dans les champs de montant ;
   chiffres, virgule, signe −, 00 et 000. Réglage par appareil (Données et réglages › Saisie), actif par défaut sur écran tactile. */
let CLAVIER=(()=>{const v=lsGet('daftar-clavier');if(v!==null)return v==='1';return matchMedia('(pointer:coarse)').matches})();
let clavCible=null,clavTel=null;
const champClav=el=>!!el&&el.tagName==='INPUT'&&(el.getAttribute('inputmode')==='decimal'||el.dataset.clav==='1')&&!el.closest('dialog')&&!el.disabled&&!el.readOnly;
function clavApercu(){const el=clavCible;$('clavApercu').textContent=el?(el.getAttribute('aria-label')||(el.labels&&el.labels[0]?el.labels[0].textContent:'')||'').trim():''}
function clavOuvrir(el){const mb=$('clavier').querySelector('[data-c="moins"]');if(mb){const fr=el.dataset.frac==='1';mb.textContent=fr?'/':'−';mb.setAttribute('aria-label',fr?'Fraction (barre)':'Signe moins')}   // 28/12 : « / » pour 1/3
  clavCible=el;el.dataset.clav='1';el.setAttribute('inputmode','none');$('clavier').hidden=false;document.body.classList.add('avec-clavier');clavApercu();
  setTimeout(()=>el.scrollIntoView({block:'center',behavior:doux()}),50)}
function clavFermer(){const el=clavCible;clavCible=null;$('clavier').hidden=true;document.body.classList.remove('avec-clavier');if(el)el.setAttribute('inputmode','decimal')}
document.addEventListener('focusin',ev=>{const el=ev.target;if(CLAVIER&&champClav(el)&&el.dataset.telephone!=='1')clavOuvrir(el);else if(clavCible&&el!==clavCible)clavFermer()});
document.addEventListener('focusout',ev=>{const el=ev.target;if(el!==clavTel&&el.dataset&&el.dataset.telephone==='1'){delete el.dataset.telephone}
  setTimeout(()=>{if(clavCible&&document.activeElement!==clavCible)clavFermer()},0)});
$('clavier').addEventListener('pointerdown',ev=>{if(ev.target.closest('button'))ev.preventDefault()});   // garde le curseur dans le champ
$('clavier').addEventListener('click',ev=>{const b=ev.target.closest('[data-c]'),el=clavCible;if(!b||!el)return;const c=b.dataset.c;
  if(c==='ok'){el.blur();clavFermer();return}
  /* clavier du téléphone pour ce champ : on le quitte puis on y revient DANS le même toucher (sinon Android n'ouvre pas son
     clavier) ; clavTel empêche la sortie du champ d'effacer la marque « telephone » (avant 1.4.6, le clavier Daftar revenait) */
  if(c==='tel'){el.dataset.telephone='1';clavTel=el;clavFermer();el.blur();el.focus({preventScroll:true});clavTel=null;return}
  let a=el.selectionStart??el.value.length,z=el.selectionEnd??a;
  if(c==='del'){if(a===z&&a>0)a--;el.setRangeText('',a,z,'end')}
  else if(c==='moins'&&el.dataset.frac==='1')el.setRangeText('/',a,z,'end');
  else if(c==='moins'){const neg=/^\s*[-−]/.test(el.value);el.value=neg?el.value.replace(/^\s*[-−]\s*/,''):'-'+el.value;const p=el.value.length;el.setSelectionRange(p,p)}
  else if(c===','){if(!el.value.includes(',')||el.dataset.frac==='1')el.setRangeText(el.value?',':'0,',a,z,'end')}
  else el.setRangeText(c,a,z,'end');
  el.dispatchEvent(new Event('input',{bubbles:true}))});
function majClavier(){$('clavierK').checked=CLAVIER;$('clavierKInfo').textContent=CLAVIER?'Activé : toucher un champ de montant ouvre le clavier Daftar ; « ⌨ Clavier du téléphone » revient au clavier habituel.':'Désactivé : le clavier du téléphone s\'ouvre dans les champs de montant.'}
$('clavierK').addEventListener('change',()=>{CLAVIER=$('clavierK').checked;lsSet('daftar-clavier',CLAVIER?'1':'0');majClavier();status(CLAVIER?'Clavier Daftar activé sur cet appareil.':'Clavier du téléphone sur cet appareil.')});
majClavier();
function majAbrege(){$('abregeK').checked=ABREGE;$('abregeKInfo').textContent=ABREGE?'Activé : les grands montants des cartes sont abrégés (K = milliers, M = millions) ; le montant exact apparaît en survolant le chiffre. Le journal et les tableaux restent en entier.':'Désactivé : les cartes affichent les montants en entier.'}
$('abregeK').addEventListener('change',()=>{ABREGE=$('abregeK').checked;lsSet('daftar-abrege',ABREGE?'1':'0');majAbrege();render();status(ABREGE?'Montants abrégés dans les cartes.':'Montants en entier dans les cartes.')});
majAbrege();
function resetForm(){if(!$('fBien').value&&BIENS[0])$('fBien').value=BIENS[0].id;   // « aucun bien » ne reste pas d'une saisie à l'autre (28/12)
  $('fMat').value='';$('fMatPU').value='';$('fMatPT').value='';matDernier='pt';prixAuto=null;['fAmt','fLib','fRem','fPers','fEch','fKm','fQty','fMatQ'].forEach(i=>$(i).value='');$('fAchat').checked=false;achatFixe='';$('fRecu').checked=false;detteLien='';suspLien='';$('fMotif').value='autre';$('fAtt').value='';$('fMV').value='';$('fPonct').value='';$('fMoisR').value='';pourSel=null;pourAuto=null;pourOuvert=false;$('fLibHint').textContent='';$('fUnit').value='L';$('fVid').checked=true;touched={};$('fVidNext').value='';$('fNat').value='depense';$('fCpt').value='especes';$('fCat').value='autre';$('fEvt').value='';editId=null;$('editBar').hidden=true;$('addBtn').textContent='Ajouter';majChamps();amtHint();render()}
/* fenêtre de confirmation : résumé lisible de l'opération avant l'enregistrement (Échap ou « Modifier » = annuler) */
/* ================= annuler : message en bas de l'écran, 10 secondes ================= */
let toastT=null,HIST=null;
/* demande du 02/12 : en haut de l'écran, mis en valeur, 3 secondes depuis le 05/12, demande de l'utilisateur (barre qui se vide) ; le temps s'arrête tant que le doigt
   ou la souris est dessus, ou que le bouton a le focus ; pour toute saisie, modification et suppression */
const DUREE_TOAST=3000;
function annulable(msg,annuler){
  clearTimeout(toastT);const T=$('toast');$('toastTxt').textContent=msg;$('toastBtn').hidden=!annuler;T.hidden=false;
  T.classList.remove('court');void T.offsetWidth;T.classList.add('court');T.style.setProperty('--duree',DUREE_TOAST+'ms');
  $('toastBtn').onclick=async()=>{fermerToast();try{await annuler();status('Annulé.')}catch(e){status(e.message||"L'annulation a échoué.",true)}};
  toastT=setTimeout(fermerToast,DUREE_TOAST);
}
function fermerToast(){clearTimeout(toastT);$('toast').hidden=true;$('toast').classList.remove('court','pause')}
['pointerenter','focusin'].forEach(t=>$('toast').addEventListener(t,()=>{if($('toast').hidden)return;clearTimeout(toastT);$('toast').classList.add('pause')}));
['pointerleave','focusout'].forEach(t=>$('toast').addEventListener(t,()=>{if($('toast').hidden)return;$('toast').classList.remove('pause');clearTimeout(toastT);toastT=setTimeout(fermerToast,2500)}));
$('toastX').onclick=fermerToast;
/* une ligne d'une liste de réglages retirée (pas encore enregistrée) peut revenir à sa place */
function retirerLigne(row,quoi,salir,fem){const parent=row.parentNode,next=row.nextSibling;row.remove();salir();
  annulable(`${quoi} retiré${fem?'e':''} (pas encore enregistré${fem?'e':''})`,()=>{parent.insertBefore(row,next);salir()})}
/* Réglages en listes (2026-11-27, demande de l'utilisateur) : chaque élément se lit en une ligne (resume) ; « Modifier »
   ouvre SES champs ; « Enregistrer » lance l'enregistrement de la section (son bouton), « Annuler » la rouvre telle
   qu'enregistrée (rouvrir). Un élément nouveau s'ouvre directement. Le bouton de la section n'apparaît que s'il reste un
   changement sans élément ouvert (élément retiré, ordre changé) : majSale. */
const selTxt=s=>s&&s.selectedIndex>=0&&s.options[s.selectedIndex]?s.options[s.selectedIndex].text:'';
const mtS=v=>{const m=montantSaisi(v);return isFinite(m)?fmtC(m)+' FCFA':esc(v)};   // montant tapé (milliers ou non) → « 7 200 000 FCFA »
const valIn=(r,c)=>{const e=r.querySelector(c);return e?e.value.trim():''};
function ficher(r,resume,ouverte){if(r.querySelector(':scope>.fres'))return;r.classList.add('fiche');r.classList.toggle('edit',!!ouverte);
  r.insertAdjacentHTML('afterbegin',`<div class="fres"><span class="fsum">${resume(r)}</span><button type="button" class="btn ghost small fmod">Modifier</button></div>`);
  r.insertAdjacentHTML('beforeend',`<div class="fact"><button type="button" class="btn small fok">Enregistrer</button><button type="button" class="btn ghost small fno">Annuler</button></div>`)}
function fiches(liste,resume,saveId,rouvrir){
  liste.querySelectorAll(':scope>.cbrow,:scope>.evrow,:scope>.prow').forEach(r=>ficher(r,resume,!r.dataset.id&&!r.classList.contains('prow')));
  if(liste.dataset.fiches)return;liste.dataset.fiches='1';
  liste.addEventListener('click',ev=>{const b=ev.target.closest('.fmod,.fok,.fno');if(!b)return;const r=b.closest('.fiche');
    if(b.classList.contains('fmod')){r.classList.add('edit');const f=r.querySelector(':scope>input:not([type=color]),:scope>select,:scope>span>input:not([type=color]),:scope>.pmain>input,:scope .bChamp>input');if(f)f.focus()}
    else if(b.classList.contains('fok'))$(saveId).click();
    else rouvrir();majSale()})}
const SALES=[['savePostes',()=>dirty,['posteList']],['saveCpt',()=>cbDirty,['cptEdit','cptEditT']],['saveBien',()=>cbDirty,['bienEdit']],
  ['evtSave',()=>evtDirty,['evtList']],['pjSave',()=>evtDirty,['pjList']],['revSave',()=>evtDirty,['revList']],['progSave',()=>progDirty,['progList']],['foySave',()=>foyDirty,['foyList']]];
function majSale(){for(const [b,d,ls] of SALES){const el=$(b);if(el)el.classList.toggle('voir',!!d()&&!ls.some(l=>$(l)&&$(l).querySelector('.fiche.edit')))}}
['input','change','click'].forEach(t=>document.addEventListener(t,()=>setTimeout(majSale,0)));
/* annuler le dernier changement de réglages = revenir au point de restauration le plus récent */
async function annulerDernierReglage(){if(MODE_SYNC)HIST=await req('GET','/api/historique');   // téléphone relié : le dernier point est celui de l'ordinateur, relu
  if(!HIST||!HIST.length)throw new Error('Aucun changement à annuler.');await req('PUT','/api/parametres',{restaurer:HIST.length-1});await charger()}
/* fenêtre de confirmation générique (titre, lignes [libellé, valeur], note) */
function dialogue(titre,lignes,note){
  const dlg=$('dlgOp');$('dlgTitre').textContent=titre;
  $('dlgResume').innerHTML=lignes.map(([k,v,c])=>`<dt>${k}</dt><dd${c?` class="${c}"`:''}>${esc(v)}</dd>`).join('');
  $('dlgNote').textContent=note||'';$('dlgNote').hidden=!note;
  if(typeof dlg.showModal!=='function')return Promise.resolve(confirm(titre+'\n'+lignes.map(([k,v])=>k+' : '+v).join('\n')));
  return new Promise(res=>{
    const fin=v=>{dlg.removeEventListener('cancel',annul);$('dlgOk').onclick=$('dlgNon').onclick=null;if(dlg.open)dlg.close();res(v)};
    const annul=ev=>{ev.preventDefault();fin(false)};
    dlg.addEventListener('cancel',annul);$('dlgOk').onclick=()=>fin(true);$('dlgNon').onclick=()=>fin(false);
    dlg.showModal();$('dlgOk').focus();
  });
}
function confirmerOp(doc,opt={}){
  const dlg=$('dlgOp');
  const lignes=[['Date',new Date(doc.date+'T12:00').toLocaleDateString('fr-FR',{weekday:'long',day:'numeric',month:'long',year:'numeric'})],
    ['Montant',doc.montant_devise&&enDevise(doc.compte)?`${fmtDev(doc.montant_devise,devCpt(doc.compte))} (≈ ${fmtC(doc.montant)} FCFA)`:`${fmtC(doc.montant)} FCFA`,'montant'],['Libellé',doc.libelle],['Nature',NAT[doc.nature].l]];
  if(doc.nature==='virement')lignes.push(['Virement',`${nomCpt(doc.compte)} → ${nomCpt(doc.vers)}`]);
  else if(doc.nature==='dette')lignes.push(doc.recu?['Emprunt',`reçu sur ${nomCpt(doc.compte)} ; remboursé plus tard sans compter comme une dépense`]:['Achat à crédit',"rien n'est payé maintenant : la dette est inscrite et compte en moins dans le patrimoine ; payée plus tard depuis Patrimoine › Dettes, elle deviendra une dépense"+(CAT[doc.categorie]?` (${CAT[doc.categorie].label})`:'')]);
  else if(doc.nature==='suspens')lignes.push(['Situation',doc.attendu?`attendue sur ${nomCpt(doc.compte)} : aucun compte ne bouge`:`débitée de ${nomCpt(doc.compte)}, pas arrivée`],['Comptée','ni dans les entrées ni dans les sorties, jusqu\'à sa régularisation']);
  else if(doc.nature==='perte')lignes.push(['Compte touché',nomCpt(doc.compte)],['Motif',motifNom(doc.motif)],['Comptée','comme une sortie, pas comme une dépense']);
  else lignes.push([{revenu:'Reçu sur',remboursement:'Reçu sur',regularisation:'Rendue sur'}[doc.nature]||'Payé avec',nomCpt(doc.compte)]);
  if(doc.nature==='depense')lignes.push(['Poste',(CAT[doc.categorie]||{}).label||doc.categorie]);
  if(doc.montant_vers&&enDevise(doc.vers))lignes.push([`Reçu sur ${nomCpt(doc.vers)}`,fmtDev(doc.montant_vers,devCpt(doc.vers))]);
  if(doc.dette){const x=all.find(y=>y.id===doc.dette);if(x)lignes.push(['Paie la dette',`${x.personne} · ${x.libelle}`])}
  if(doc.suspens){const x=all.find(y=>y.id===doc.suspens);if(x)lignes.push(['Régularise',x.libelle])}
  if(doc.cat_revenu){const r=REV[doc.cat_revenu]||{label:doc.cat_revenu};lignes.push(['Type de revenu',`${r.label} (${r.courant?'courant':'ponctuel'})`])}
  if(doc.ponctuel){const p=REV[doc.cat_ponctuel]||{label:'Autre revenu'};lignes.push(['Dont ponctuel',`${fmtC(doc.ponctuel)} FCFA ${p.label.toLowerCase()} · courant : ${fmtC(doc.montant-doc.ponctuel)} FCFA`])}
  if(doc.nature==='depense'&&FOYERS.length&&!estTiers(doc.compte)){const p=pourDe(doc);if(p.length)lignes.push(['Pour',libellePour(p)+(p.length>1?` : ${fmtC(Math.round(doc.montant/p.length))} FCFA chacun`:'')])}
  if(estTiers(doc.compte))lignes.push(['Compte d\'un tiers','gardé à part : ne compte pas dans vos dépenses ni vos revenus']);
  if(doc.evenement)lignes.push(['Événement',`★ ${(EVT[doc.evenement]||{}).nom||doc.evenement} : opération exceptionnelle`]);
  if(doc.personne)lignes.push([doc.nature==='dette'?'À qui':'Personne',doc.personne]);
  if(doc.echeance)lignes.push(['Échéance',dmy(doc.echeance)]);
  if(doc.bien)lignes.push(['Bien',(BIEN[doc.bien]||{}).nom||doc.bien]);
  if(doc.cat_maison)lignes.push(['Travaux',(CATS_M.find(c=>c.id===doc.cat_maison)||{}).l||doc.cat_maison]);
  if(doc.cat_maison&&(doc.materiau||doc.quantite))lignes.push(['Matériau',tagMat({nature:'investissement',...doc})+(doc.quantite>0?` · ${fmtC(Math.round(doc.montant/doc.quantite))} FCFA par ${libUnite(doc.unite,1)}`:'')]);
  if(doc.vehicule){lignes.push(['Engin',((BIEN[doc.vehicule]||{}).nom||doc.vehicule)+' · '+((CATS_V.find(c=>c.id===doc.cat_vehicule)||{}).l||doc.cat_vehicule)]);
    if(doc.km)lignes.push(['Compteur',`${nb(doc.km)} ${UK(BIEN[doc.vehicule])}`]);if(doc.quantite)lignes.push(['Quantité',`${String(doc.quantite).replace('.',',')} ${doc.unite}`])}
  if(doc.remarque)lignes.push(['Remarque',doc.remarque]);
  $('dlgTitre').textContent=opt.edition?'Enregistrer ces modifications ?':'Ajouter cette opération ?';
  $('dlgResume').innerHTML=lignes.map(([k,v,c])=>`<dt>${k}</dt><dd${c?` class="${c}"`:''}>${esc(v)}</dd>`).join('');
  $('dlgNote').textContent=opt.vidange?`Prochaine vidange : ${nb(opt.vidange)} ${UK(BIEN[doc.vehicule])}.`:'';
  $('dlgNote').hidden=!opt.vidange;
  if(typeof dlg.showModal!=='function')return Promise.resolve(confirm(lignes.map(([k,v])=>k+' : '+v).join('\n')));
  return new Promise(res=>{
    const fin=v=>{dlg.removeEventListener('cancel',annul);$('dlgOk').onclick=$('dlgNon').onclick=null;if(dlg.open)dlg.close();res(v)};
    const annul=ev=>{ev.preventDefault();fin(false)};
    dlg.addEventListener('cancel',annul);$('dlgOk').onclick=()=>fin(true);$('dlgNon').onclick=()=>fin(false);
    dlg.showModal();$('dlgOk').focus();
  });
}
/* modifier une ligne depuis un journal : le formulaire s'ouvre dans Données et réglages, puis on revient à la vue d'origine */
let retourVue=null;
/* après une modification (ou son annulation) : retour à la vue ET à la position d'où on l'a ouverte (demande du 28/11) */
let retourY=0;
/* 04/12 : la modification avait ajouté une étape (formulaire) à l'historique du navigateur ; on la RETIRE (history.back) au
   lieu d'en empiler une nouvelle, sinon le bouton retour du téléphone ramenait au formulaire vide */
let editEtape=false;
function revenir(){if(retourVue&&editEtape&&history.state&&history.state.v==='donnees'){editEtape=false;retourPop={y:retourY};retourVue=null;history.back();return}
  editEtape=false;
  if(retourVue){view=retourVue;retourVue=null;render();const y=retourY;let n=0;
  // les cartes (content-visibility) prennent leur hauteur au défilement : on recale quelques fois
  const caler=()=>{window.scrollTo({top:y,behavior:'instant'});if(++n<5&&Math.abs(window.scrollY-y)>4)requestAnimationFrame(caler)};requestAnimationFrame(caler)}}
$('editCancel').onclick=()=>{resetForm();$('addMsg').textContent='';revenir()};
function startEdit(id){
  const e=all.find(x=>x.id===id);if(!e)return;
  navEtape(()=>{editId=id;saisieSeule=false;if(view!=='donnees'){retourVue=view;retourY=window.scrollY;view='donnees';editEtape=true}showTab('tOne')});
  $('fDate').value=e.date;$('fAmt').value=e.montant_devise&&enDevise(e.compte)?String(e.montant_devise).replace('.',','):versSaisie(e.montant);$('fMV').value=e.montant_vers?String(e.montant_vers).replace('.',','):'';$('fLib').value=e.libelle;$('fNat').value=e.nature;$('fCpt').value=e.compte;
  $('fCat').value=e.categorie||'autre';$('fVers').value=e.vers;$('fPers').value=e.personne;$('fEch').value=e.echeance;$('fBien').value=e.bien||'';$('fAchat').checked=!!e.achat;achatFixe=e.achat?e.bien:'';$('fRecu').checked=!!e.recu;detteLien=e.dette||'';suspLien=e.suspens||'';$('fMotif').value=e.motif||'autre';$('fAtt').value=e.attendu?'1':'';$('fRem').value=e.remarque;
  $('fCatM').value=e.cat_maison||guessCatM(e.libelle);$('fCatV').value=e.cat_vehicule||guessCatV(e.libelle);$('fKm').value=e.km||'';$('fQty').value=e.quantite?String(e.quantite).replace('.',','):'';$('fUnit').value=e.unite==='u'?'u':'L';$('fVid').checked=false;
  {const g=e.materiau||(e.quantite>0&&!e.vehicule)?{materiau:e.materiau,quantite:e.quantite,unite:e.unite}:guessMat(e.libelle);   // ancienne ligne : lu dans le libellé
    $('fMat').value=g.materiau||'';$('fMatQ').value=g.quantite?String(g.quantite).replace('.',','):'';$('fMatU').value=UNITES_MAT[g.unite]?g.unite:(MAT[g.materiau]||MAT.autre).unite}
  $('fCatR').value=e.nature==='revenu'?catRev(e):'autre';$('fEvt').value=e.evenement||'';
  $('fProjet').innerHTML=e.projet?`<option value="${esc(e.projet)}"></option>`:'';$('fProjet').value=e.projet||'';
  $('fContrat').innerHTML=e.contrat?`<option value="${esc(e.contrat)}"></option>`:'';$('fContrat').value=e.contrat||'';   // gardé par majContrat   // gardé par majProjetSaisie
  pourSel=e.pour&&e.pour.length?e.pour.slice():null;pourAuto=null;
  $('fMoisR').innerHTML=e.mois?`<option value="${e.mois}"></option>`:'';$('fMoisR').value=e.nature==='revenu'&&e.mois?e.mois:'';   // gardé par majChamps
  $('fPonct').value=e.nature==='revenu'&&e.ponctuel?versSaisie(e.ponctuel):'';if(e.cat_ponctuel&&REV[e.cat_ponctuel])$('fCatP').value=e.cat_ponctuel;
  $('fVeh').value=e.vehicule&&BIEN[e.vehicule]?e.vehicule:'';
  touched={qty:e.quantite>0?1:0,mat:1,matq:1,matu:1,matpu:1,nat:1,cpt:1,cat:1,vers:1,pers:1,recu:1,motif:1,att:1,bien:1,catv:1,catm:1,rev:1,evt:1,veh:1,pour:1,projet:1,contrat:1};majChamps();
  $('editBar').hidden=false;$('editWhat').textContent=`${e.libelle}, ${fmtC(e.montant)} FCFA${heureOp(e,true)?' · '+heureOp(e,true):''}`;
  $('addBtn').textContent='Enregistrer les modifications';$('addMsg').textContent='';amtHint();render();
  window.scrollTo({top:0,behavior:doux()});
}
function docOp(o){
  const d={date:o.date,montant:o.montant,libelle:o.libelle,nature:o.nature,compte:o.compte,cree:o.cree};
  if(o.nature==='depense')d.categorie=o.categorie;
  if(o.nature==='virement')d.vers=o.vers;
  if(o.montant_devise>0)d.montant_devise=o.montant_devise;if(o.nature==='virement'&&o.montant_vers>0)d.montant_vers=o.montant_vers;   // comptes en devise (04/12)
  if(o.nature==='pret'||o.nature==='remboursement'){d.personne=o.personne;if(o.nature==='pret'&&o.echeance)d.echeance=o.echeance}
  if(o.nature==='dette'){d.personne=o.personne;if(o.echeance)d.echeance=o.echeance;if(o.recu)d.recu=true;else if(o.categorie)d.categorie=o.categorie}
  if(o.nature==='perte')d.motif=o.motif||'autre';   // 31/12
  if((o.nature==='suspens'||o.nature==='regularisation')&&o.attendu)d.attendu=true;
  if(o.suspens&&['depense','virement','perte','revenu','regularisation'].includes(o.nature))d.suspens=o.suspens;
  if((o.nature==='depense'||o.nature==='paiement')&&o.dette)d.dette=o.dette;   // paiement d'une dette (02/12)
  if(o.nature==='investissement'){d.bien=o.bien;if(o.achat)d.achat=true;else if(o.projet){d.projet=o.projet;if(o.contrat)d.contrat=o.contrat;if(o.devis)d.devis=o.devis}}   // projet du bien (06/12)
  if(o.nature==='cession')d.bien=o.bien;
  if(o.vehicule&&(o.nature==='depense'||o.nature==='investissement')){d.vehicule=o.vehicule;d.cat_vehicule=o.cat_vehicule||'autre';
    if(o.km>0)d.km=o.km;if(o.quantite>0){d.quantite=o.quantite;d.unite=o.unite||'L'}}
  if(o.nature==='investissement'&&o.cat_maison){d.cat_maison=o.cat_maison;   // maison : type de matériau et quantité (22/12)
    if(o.materiau)d.materiau=o.materiau;if(!o.vehicule&&o.quantite>0){d.quantite=o.quantite;d.unite=o.unite||(MAT[o.materiau]||MAT.autre).unite}}
  if(o.nature==='revenu'){d.cat_revenu=o.cat_revenu||guessCatR(o.libelle);if(o.ponctuel>0){d.ponctuel=o.ponctuel;d.cat_ponctuel=o.cat_ponctuel||'autre'}if(o.mois&&o.mois!==String(o.date).slice(0,7))d.mois=o.mois}
  if((o.nature==='depense'||o.nature==='revenu'||o.nature==='investissement')&&o.evenement)d.evenement=o.evenement;   // investissement d'un projet sans bien (28/12)
  if(o.nature==='depense'&&Array.isArray(o.pour)&&o.pour.length)d.pour=o.pour.slice();
  if(o.prog&&o.prog_date){d.prog=o.prog;d.prog_date=o.prog_date}
  if(o.remarque)d.remarque=o.remarque;
  return d;
}
$('oneForm').addEventListener('submit',async ev=>{
  ev.preventDefault();
  const montant=amtVal();const libelle=$('fLib').value.trim();
  if(devSaisie()!=='XAF'&&!(montant>0)){$('addMsg').textContent=`Montant invalide : tapez le montant en ${devSaisie()}, par exemple 12,50.`;return}
  if(devSaisie()!=='XAF'&&devInfo(devSaisie()).inconnue){$('addMsg').textContent=`La devise ${devSaisie()} n'est plus dans Parités : ajoutez-la (avec son taux) pour saisir sur ce compte.`;return}
  if(Number.isNaN(montantVers())){$('addMsg').textContent='Montant reçu invalide.';return}
  if(!(montant>0)){$('addMsg').textContent=(SAISIE_K?'Montant invalide : tapez un nombre en milliers, par exemple 10 pour 10 000 CFA.':'Montant invalide : tapez le montant en francs CFA, par exemple 10000.');return}
  if(!ready){$('addMsg').textContent="Les données ne sont pas encore chargées.";return}
  const nature=$('fNat').value;
  if(amtNeg()&&['revenu','remboursement'].includes(nature)){$('addMsg').textContent='Montant précédé de « − » : c\'est une sortie. Choisissez une dépense, ou retirez le signe.';return}
  if((nature==='pret'||nature==='remboursement')&&!$('fPers').value.trim()){$('addMsg').textContent='Indiquez la personne.';return}
  if(nature==='dette'&&!$('fPers').value.trim()){$('addMsg').textContent='Indiquez à qui vous devez (personne ou entité).';return}
  if(nature==='paiement'&&!detteLien){$('addMsg').textContent="Un emprunt se rembourse depuis Patrimoine › Dettes (touchez la ligne de la dette).";return}
  {// somme en suspens et ses régularisations (31/12) : le total régularisé ne dépasse jamais la somme
    const av=editId?all.find(x=>x.id===editId):null,S=av&&suspensions().find(x=>x.id===(av.nature==='suspens'?av.id:av.suspens));
    if(nature==='regularisation'&&!suspLien){$('addMsg').textContent='Une somme se régularise depuis Patrimoine › En suspens, ou sa ligne du journal.';return}
    if(av&&av.suspens&&nature!==av.nature){$('addMsg').textContent='Cette opération régularise une somme en suspens : pour changer sa nature, supprimez-la puis régularisez de nouveau.';return}
    if(S&&av.suspens&&montant>S.reste+av.montant){$('addMsg').textContent=`Le montant dépasse la somme en suspens (${fmtC(S.reste+av.montant)} FCFA).`;return}
    if(S&&av.nature==='suspens'&&S.regle&&(nature!=='suspens'||montant<S.regle||!!$('fAtt').value!==av.attendu)){$('addMsg').textContent=`Cette somme est déjà régularisée pour ${fmtC(S.regle)} FCFA : supprimez d'abord ses régularisations.`;return}}
  if(nature==='investissement'&&!$('fBien').value&&!(!$('wEvt').hidden&&$('fEvt').value)){$('addMsg').textContent="Choisissez le bien, ou le projet sans bien de cet investissement.";return}
  if(nature==='cession'&&!$('fBien').value){$('addMsg').textContent="Choisissez le bien (ajoutez-le d'abord dans « Comptes et biens »).";return}
  // engin : celui choisi dans la liste (vide = aucun) ; liste cachée (un seul engin, poste dédié) = l'engin affiché
  const vehChoisi=$('wVeh').hidden?'':nature==='investissement'?$('fBien').value:$('wVehSel').hidden?VEH().id:$('fVeh').value;
  const avecVeh=!!vehChoisi,km=avecVeh?Math.round(num($('fKm').value))||0:0,qte=avecVeh?num($('fQty').value)||0:0;
  if(km>0){const avant=vehOps().filter(x=>x.km&&x.id!==editId&&x.date<=$('fDate').value).map(x=>x.km),prev=Math.max(0,...avant);
    if(km<prev){$('addMsg').textContent=`Kilométrage inférieur à un relevé antérieur (${nb(prev)} km). Vérifiez le compteur ou la date.`;return}}
  const ponct=$('wPonct').hidden||!$('fPonct').value.trim()?0:cfa($('fPonct').value);
  if(!(ponct>=0)||ponct>=montant){$('addMsg').textContent=ponct>=montant?'La part ponctuelle doit être inférieure au montant.':'Part ponctuelle invalide.';return}
  $('addBtn').disabled=true;
  try{
    const old=editId?all.find(x=>x.id===editId):null;
    // achat à crédit (dette sans argent reçu) : aucun compte ne bouge ; rattaché à Espèces, jamais au compte resté choisi
    // dans le champ masqué (il empêcherait ensuite de supprimer ce compte) — revue du 05/12
    const doc=docOp({date:$('fDate').value,montant,libelle,nature,compte:nature==='dette'&&!$('fRecu').checked?'especes':$('fCpt').value,categorie:$('fCat').value,vers:$('fVers').value,
      personne:nature==='pret'||nature==='remboursement'?personneConnue($('fPers').value.trim()):nature==='dette'?$('fPers').value.trim():'',
      recu:nature==='dette'&&$('fRecu').checked,dette:detteLien,motif:$('fMotif').value,attendu:nature==='regularisation'?!!(all.find(x=>x.id===editId)||{}).attendu:!!$('fAtt').value,suspens:suspLien,montant_devise:amtDev()||0,montant_vers:montantVers()||0,echeance:$('fEch').value,bien:$('fBien').value,
      vehicule:vehChoisi,cat_maison:$('wMai').hidden?'':$('fCatM').value,cat_vehicule:$('fCatV').value,km,quantite:avecVeh?qte:$('wMai').hidden?0:num($('fMatQ').value)||0,unite:avecVeh?$('fUnit').value:$('fMatU').value,materiau:$('wMai').hidden?'':$('fMat').value,
      pour:$('wPour').hidden?[]:pourEffectif(),   // le choix affiché, même par défaut, est enregistré (demande du 28/11)
      achat:!$('wAchat').hidden&&$('fAchat').checked,projet:$('wProjet').hidden?'':$('fProjet').value,contrat:$('wContrat').hidden?'':$('fContrat').value,
      cat_revenu:$('fCatR').value,ponctuel:ponct,cat_ponctuel:$('fCatP').value,mois:$('wMoisR').hidden?'':$('fMoisR').value,evenement:$('wEvt').hidden?'':$('fEvt').value,
      remarque:$('fRem').value.trim(),cree:old?old.cree:new Date().toISOString()});
    const nouvVid=avecVeh&&!$('vidBox').hidden&&$('fVid').checked&&km>0,vehOp=BIEN[doc.vehicule];
    const prochVid=nouvVid?Math.round(num($('fVidNext').value))||km+vidangeDe(vehOp).intervalle:0;
    if(nouvVid&&prochVid<=km){$('addMsg').textContent='La prochaine vidange doit être au-delà du compteur actuel.';$('addBtn').disabled=false;return}
    if(!await confirmerOp(doc,{edition:!!editId,vidange:prochVid})){$('addMsg').textContent='Rien n\'a été enregistré : corrigez puis validez à nouveau.';$('addBtn').disabled=false;return}
    if(editId){const id=editId,avant=docOp(old);await api.put(id,doc);$('addMsg').textContent='Modifications enregistrées.';
      annulable(`« ${libelle} » modifiée.`,async()=>{await api.put(id,avant);render()})}
    else{const x=await api.add(doc);$('addMsg').textContent=`Ajouté : ${NAT[nature].l.toLowerCase()}, ${fmtC(montant)} FCFA, ${libelle}`;
      annulable(`Ajouté : ${libelle}, ${fmtC(montant)} FCFA.`,async()=>{await api.del(x.id);$('addMsg').textContent='';render()})}
    const [y,m]=doc.date.split('-').map(Number);const vr=retourVue||view;if(vr==='mois')cur={y,m:m-1};else if(vr==='annee'||vr==='vehicule'||vr==='maison')cur.y=y;
    if(nouvVid&&MODE_SYNC)$('addMsg').textContent+=' Le repère de vidange sera mis à jour à la synchronisation.';
    else if(nouvVid){const vd=vidangeDe(vehOp);await enregistrerVidange({...vd,dernier:km,prochain:prochVid},vehOp);await charger(true);$('addMsg').textContent+=` Vidange (${vehOp.nom}) : prochaine à ${nb(prochVid)} ${UK(vehOp)}.`}
    const keepDate=doc.date,etaitEdition=!!editId;resetForm();fillSelects();$('fDate').value=keepDate;if(etaitEdition)revenir();else $('fAmt').focus();
  }catch(e){$('addMsg').textContent=e.message||"L'enregistrement a échoué. Réessayez."}
  $('addBtn').disabled=false;
});
async function clicJournal(ev){
  const cr=ev.target.closest('[data-credit]');   // « Rembourser » / « Payer » sur la ligne (02/12)
  if(cr){ev.stopPropagation();const i=cr.dataset.credit.indexOf('|');ouvrirCredit(cr.dataset.credit.slice(0,i),cr.dataset.credit.slice(i+1));return}
  const rg=ev.target.closest('[data-reg]');if(rg){ev.stopPropagation();ouvrirReg(rg.dataset.reg);return}   // « Régulariser » (31/12)
  const b=ev.target.closest('.del');
  if(b){ev.stopPropagation();
    if(!b.classList.contains('armed')){desarmer();b.classList.add('armed');b.textContent='Supprimer ?';b.dataset.lab=b.getAttribute('aria-label');b.setAttribute('aria-label','Confirmer : '+b.dataset.lab.toLowerCase());return}
    {const e0=all.find(x=>x.id===b.dataset.del),np=e0&&e0.nature==='dette'?all.filter(x=>x.dette===e0.id).length:0;   // garde-fou (revue du 05/12)
     if(np){desarmer();status(`Cette dette a ${np} paiement${np>1?'s':''} noté${np>1?'s':''} : supprimez-les d'abord (journal filtré sur la dette), sinon ils resteraient sans dette.`,true);return}}
    {const ns=all.filter(x=>x.suspens&&x.suspens===b.dataset.del).length;
     if(ns){desarmer();status(`Cette somme en suspens a ${ns} régularisation${ns>1?'s':''} : supprimez-${ns>1?'les':'la'} d'abord (journal filtré sur la somme).`,true);return}}
    b.disabled=true;
    try{const id=b.dataset.del,e=all.find(x=>x.id===id);await api.del(id);if(editId===id)resetForm();else render();
      if(e)annulable(`« ${e.libelle} » mise à la corbeille.`,async()=>{await api.retablir(e);render()})}catch(e){status(e.message||'La suppression a échoué.',true);b.disabled=false}
    return}
  const it=ev.target.closest('.item');if(it)startEdit(it.dataset.id);
}
$('list').addEventListener('click',clicJournal);$('vehList').addEventListener('click',clicJournal);$('maiList').addEventListener('click',clicJournal);
$('vehList').addEventListener('keydown',ev=>{if(ev.key==='Escape')desarmer()});
function desarmer(){document.querySelectorAll('.del.armed').forEach(x=>{x.classList.remove('armed');x.textContent='✕';if(x.dataset.lab)x.setAttribute('aria-label',x.dataset.lab)})}
$('list').addEventListener('keydown',ev=>{if(ev.key==='Escape')desarmer()});

/* ================= coller une liste ================= */
let parsed=[];
const RE_MONTANT='(\\d{1,3}(?:[\\s\\u00a0\\u202f]\\d{3})+|\\d+(?:[.,]\\d+)?)';
/* montant et libellé d'une ligne de note (le montant ouvre la ligne, ou suit un mot : « prêt 100 Ali ») */
function montantLibelle(txt){
  const line=txt.replace(/\(\s*[\d.,\s]*\)/g,'').replace(/\b(janvier|février|fevrier|mars|avril|mai|juin|juillet|août|aout|septembre|octobre|novembre|décembre|decembre)\s*$/i,'').trim();
  let am=line.match(new RegExp('^'+RE_MONTANT+'\\.?\\s*(.*)$')),pre='';
  if(!am){const m2=line.match(new RegExp('^([^\\d\\s]+)\\s+'+RE_MONTANT+'\\.?\\s*(.*)$'));if(m2){pre=m2[1];am=[m2[0],m2[2],m2[3]]}}
  if(!am)return null;
  return {montant:cfa(am[1]),brut:num(am[1]),libelle:((pre?pre+' ':'')+am[2]).replace(/\s+(le|du)\s*$/i,'').replace(/\s+/g,' ').trim()||'(sans libellé)'};
}
/* Coller une liste et devises (05/12, demande de l'utilisateur) : une ligne sur un compte en devise est lue dans SA devise ;
   une marque dans la ligne ($, €, ¥, USD, EUR… ou « dollars », « euros ») fixe la devise de la ligne. Le montant en francs
   CFA vient du taux de Parités ; « montant_devise » est gardé quand la devise est celle du compte. Le mode « en milliers »
   ne vaut que pour les francs CFA. Choix modifiable ligne par ligne dans l'aperçu. */
const SYMB_DEV={'$':'USD','€':'EUR','¥':'CNY'},MOTS_DEV={dollar:'USD',dollars:'USD',euro:'EUR',euros:'EUR',yuan:'CNY',yuans:'CNY',fcfa:'XAF',cfa:'XAF',xaf:'XAF'};
function deviseMarquee(line){let code='';
  line=line.replace(/(\d)\s*([$€¥])|([$€¥])\s*(?=\d)/,(m0,d,s1,s2)=>{code=SYMB_DEV[s1||s2];return d?d+' ':' '});
  if(!code)line=line.replace(/(\d)\s*([A-Z]{3})\b/,(m0,d,c)=>{if(DEVISES.some(x=>x.code===c)){code=c;return d+' '}return m0});
  if(!code){const w=normTxt(line).split(/\s+/).find(x=>MOTS_DEV[x]);if(w)code=MOTS_DEV[w]}   // le mot reste (il peut désigner un compte)
  return {code,line}}
/* montant en francs CFA (et en devise du compte) d'une ligne collée, selon sa devise ; litres d'un plein calculés */
function appliquerDevise(e){if(e.type||e.brut===undefined)return e;const d=e.devise||'XAF';
  if(d==='XAF'){e.montant=e.montantXAF;e.montant_devise=0}
  else{const t=devInfo(d).taux||1,b=Math.round(e.brut*100)/100;e.montant=Math.round(b*t);e.montant_devise=d===devCpt(e.compte)?b:0}
  if(e.vehicule&&e.cat_vehicule==='carburant'&&(!e.quantite||e.qteCalc)&&e.montant>0){e.quantite=litresDe(e.montant,BIEN[e.vehicule]);e.unite='L';e.qteCalc=true}
  return e}
function parseList(text,fallback,impose){
  const out=[];let date=fallback;let py=null,pm=null;const X=impose?CPT[impose]:null,pris=new Set();
  const an=y=>{y=+y;return y<100?y+2000:y};
  for(const raw of text.split(/\n/)){
    const neg=/^\s*[-−]/.test(raw);
    let line=raw.trim().replace(/^[+\-−]\s*/,'');if(!line)continue;
    let ech='';
    const em=line.match(/\(?\s*(?:échéance|echeance|délai|delai)\s*:?\s*(?:le\s+|au\s+)?(\d{1,2})\/(\d{1,2})\/(\d{2,4})\s*\)?/i);
    if(em){ech=`${an(em[3])}-${pad(+em[2])}-${pad(+em[1])}`;line=line.replace(em[0],' ')}
    const dm=line.match(/\b(?:le\s+|du\s+)?(\d{1,2})\/(\d{1,2})\/(\d{2,4})\b/i);
    if(dm){let d=+dm[1],m=+dm[2],y=an(dm[3]);
      if(py&&m===pm&&y!==py)y=py; // coquille d'année
      date=`${y}-${pad(m)}-${pad(d)}`;py=y;pm=m;line=line.replace(dm[0],' ')}
    const dvm=deviseMarquee(line);line=dvm.line;const marque=dvm.code;
    if(X){const r=ligneCompte(line,neg,date,X,pris);r.forEach(e=>{if(!e.type&&e.brut!==undefined){e.marque=marque;e.devise=marque||devCpt(e.compte)}});out.push(...r);continue}
    // véhicule : « 35,7L » et « 110882km », ou l'ancienne forme du carnet « (35,71) » = litres, « (106183) » = km.
    // Ces lectures ne valent que si la ligne concerne le véhicule : « 8 huile 5l » (foyer) garde son texte, et un
    // petit entier entre parenthèses (« (458) ») reste un cumul ignoré.
    let km=0,qte=0,unite='',kmEcrit=false;
    let lv=line.replace(/\b(\d{1,3}(?:[\s\u00a0\u202f]\d{3})+|\d{3,7})\s*km\b/i,(m0,x)=>{km=num(x);kmEcrit=true;return ' '});
    lv=lv.replace(/(^|\s)(\d+(?:[.,]\d+)?)\s*l(?![\wàâäéèêëîïôöùûüç])/i,(m0,p0,x)=>{qte=num(x);unite='L';return p0+' '});
    lv=lv.replace(/\(\s*([\d\s.,\u00a0\u202f]+?)\s*\)/g,(m0,x)=>{const t=x.trim(),v=num(t);
      if(/[.,]\d/.test(t)&&v<500&&!qte){qte=v;unite='L';return ' '}if(v>=10000&&/^[\d\s\u00a0\u202f]+$/.test(t)&&!km){km=v;return ' '}return m0});
    let r=montantLibelle(lv);
    if(!r)continue;
    let g=guessOp(r.libelle);
    // un kilométrage écrit « …km » désigne le véhicule, quel que soit le libellé ; un nombre entre parenthèses, non
    // (« 2000 taxi (12000) » : cumul de la note, pas un compteur)
    if(!g.vehicule&&km&&kmEcrit&&VEHS().length&&g.nature==='depense'){const v=enginDe(r.libelle,g.categorie,'');g={...g,categorie:v.poste||g.categorie,vehicule:v.id,cat_vehicule:guessCatV(r.libelle)}}
    if(!g.vehicule){km=0;qte=0;unite='';r=montantLibelle(line);if(!r)continue;g=guessOp(r.libelle)}
    if(!(r.montant>0))continue;
    out.push({date,montant:r.montant,montantXAF:r.montant,brut:r.brut,marque,devise:marque||devCpt(g.compte),libelle:r.libelle,...g,echeance:g.nature==='pret'?ech:'',km,quantite:qte,unite:qte?(unite||'L'):''});
  }
  return out.map(appliquerDevise);
}
/* « Lignes d'un seul compte » : − = dépense de ce compte, sans signe = entrée ; « ( −244 000 ) » = solde du compte ce jour-là.
   Sur le compte d'un tiers, toute entrée (dont votre part, « prt Ali ») est un revenu de ce compte ; votre propre dépense
   se note à part (méthode de l'utilisateur, 2026-12-01 : plus de « Versé au compte de »). */
function ligneCompte(line,neg,date,X,pris){
  const out=[];
  line=line.replace(/\(\s*([-−+]?)\s*(\d{1,3}(?:[\s\u00a0\u202f]\d{3})+|\d+(?:[.,]\d+)?)\s*\)/,(m0,sg,v)=>{const m=enDevise(X.id)?Math.round(num(v)*100)/100:cfa(v);   // compte en devise : solde dans sa devise
    if(m>0||v.trim()==='0')out.push({type:'releve',compte:X.id,date,solde:(sg==='-'||sg==='−'?-1:1)*(m||0),garder:true});return ' '});
  const r=montantLibelle(line);if(!r||!(r.montant>0))return out;
  const L=normTxt(r.libelle),base={date,montant:r.montant,montantXAF:r.montant,brut:r.brut,libelle:r.libelle,vers:'',personne:'',bien:'',evenement:'',vehicule:'',km:0,quantite:0,unite:'',echeance:'',garder:true};
  if(neg){out.unshift({...base,nature:'depense',compte:X.id,categorie:guessCat(r.libelle)});return out}
  if(X.type==='tiers'){out.unshift({...base,nature:'revenu',compte:X.id,cat_revenu:guessCatR(r.libelle)});return out}
  const g=guessOp(r.libelle);out.unshift({...base,...g,compte:X.id,vers:g.nature==='virement'&&g.vers!==X.id?g.vers:'',nature:g.nature==='virement'&&(!g.vers||g.vers===X.id)?'revenu':g.nature,date,montant:r.montant,libelle:r.libelle,garder:true});
  return out;
}
function pvDetail(e,i){
  const evt=e.evenement&&EVT[e.evenement]?` <span class="nat exc">★ ${esc(EVT[e.evenement].nom)}</span>`:'';
  if(e.nature==='revenu')return `<select data-i="${i}" data-k="cat_revenu" aria-label="Type de revenu, ligne ${i+1}">${REVENUS.map(r=>`<option value="${r.id}"${r.id===e.cat_revenu?' selected':''}>${esc(r.label)}</option>`).join('')}</select>${evt}`;
  if(e.nature==='depense')return pvDetailBase(e,i)+evt;
  return pvDetailBase(e,i);
}
function pvDetailBase(e,i){
  const veh=e.vehicule?` <span class="hint">${esc([CATV[e.cat_vehicule]?.l||'Autre'].concat(e.quantite?[nb(e.quantite,2)+' '+(e.unite==='u'?'u.':'L')]:[],e.km?[nb(e.km)+' km']:[]).join(' · '))}</span>`:'';
  if(e.nature==='depense')return `<select data-i="${i}" data-k="categorie" aria-label="Poste, ligne ${i+1}">${optsPostes(e.categorie)}</select>${veh}`;
  if(e.nature==='perte')return `<select data-i="${i}" data-k="motif" aria-label="Motif de la perte, ligne ${i+1}">${MOTIFS_PERTE.map(m=>`<option value="${m.id}"${m.id===(e.motif||'autre')?' selected':''}>${esc(m.l)}</option>`).join('')}</select>`;
  if(e.nature==='suspens')return `<span class="hint">${e.attendu?'attendue':'débitée du compte'}</span>`;
  if(e.nature==='virement')return `→ <select data-i="${i}" data-k="vers" aria-label="Vers le compte, ligne ${i+1}">${optsComptes(e.vers,e.compte)}</select>`;
  if(e.nature==='pret'||e.nature==='remboursement')return `<input data-i="${i}" data-k="personne" value="${esc(e.personne)}" placeholder="personne" aria-label="Personne, ligne ${i+1}" style="max-width:11em">${e.echeance?` <span class="hint">éch. ${dmy(e.echeance)}</span>`:''}`;
  const mai=e.cat_maison?` <span class="hint">${esc((CATM[e.cat_maison]||CATM.autre).l)}</span>`:'';
  if(e.nature==='cession')return BIENS.length?`<select data-i="${i}" data-k="bien" aria-label="Bien vendu, ligne ${i+1}">${optsBiens(e.bien)}</select>`:'<span class="warn">aucun bien</span>';
  if(e.nature==='investissement')return BIENS.length?`<select data-i="${i}" data-k="bien" aria-label="Bien, ligne ${i+1}">${optsBiens(e.bien)}</select>${veh}${mai}`:'<span class="warn">aucun bien</span>';
  return '';
}
function pvRender(){
  const garde=(e,i)=>`<input type="checkbox" data-i="${i}" data-k="garder"${e.garder?' checked':''} aria-label="Garder la ligne ${i+1}">`;
  $('pvBody').innerHTML=parsed.map((e,i)=>e.type==='releve'?`<tr class="solde"><td>${dmy(e.date)}</td><td class="${e.solde<0?'warn':''}">${fmt(e.solde)}</td><td style="text-align:left;font-family:var(--f-body)">Solde noté</td><td colspan="2">${esc(nomCpt(e.compte))}</td><td style="text-align:left">${garde(e,i)}</td></tr>`
    :`<tr><td>${garde(e,i)} ${dmy(e.date)}</td><td>${(e.devise||'XAF')==='XAF'?fmt(e.montant):`${esc(fmtDev(e.brut,e.devise))}<br><span class="hint">≈ ${fmt(e.montant)}</span>`}<br><select class="pvdev" data-i="${i}" data-k="devise" aria-label="Devise, ligne ${i+1}">${['XAF',...DEVISES.map(d=>d.code).filter(c=>c!=='XAF')].map(c=>`<option value="${c}"${c===(e.devise||'XAF')?' selected':''}>${c==='XAF'?'FCFA':esc(c)}</option>`).join('')}</select></td><td style="text-align:left;font-family:var(--f-body);white-space:normal">${esc(e.libelle)}</td><td><select data-i="${i}" data-k="nature" aria-label="Nature, ligne ${i+1}">${optsNat(e.nature)}</select></td><td><select data-i="${i}" data-k="compte" aria-label="Compte, ligne ${i+1}">${optsComptes(e.compte)}</select></td><td style="text-align:left">${pvDetail(e,i)}${e.tiers?` <span class="hint">→ versé au compte ${esc(nomCpt(e.tiers))}${e.note?` (« ${esc(e.note)} »)`:''}</span>`:''}</td></tr>`).join('');
  const ops=parsed.filter(e=>e.garder&&!e.type),n=parsed.filter(e=>e.garder).length,f=flux(ops);
  $('importBtn').textContent=`Importer ${n} ligne${n>1?'s':''}`;
  $('pvMsg').textContent=`Dépenses ${fmt(f.dep)} · entrées ${fmt(f.ent)} · investi ${fmt(f.inv)} · prêté ${fmt(f.pre)} ${U()}`;
}
$('parseBtn').onclick=()=>{
  const sv=SAISIE_K;SAISIE_K=$('pasteK').checked;   // unité des montants de ce collage
  try{parsed=parseList($('pasteText').value,$('fDate').value||today,$('pasteCpt').value).map(e=>({garder:true,...e}))}finally{SAISIE_K=sv}
  if(!parsed.length){$('pastePreview').hidden=true;status("Aucune ligne reconnue. Chaque ligne doit contenir un montant, par exemple « 10 vivres ».",true);return}
  status('');pvRender();$('pastePreview').hidden=false;
};
$('pvBody').addEventListener('change',ev=>{const s=ev.target.closest('[data-i]');if(!s)return;const e=parsed[+s.dataset.i],k=s.dataset.k;
  if(k==='garder'){e.garder=s.checked;pvRender();return}
  e[k]=k==='personne'?s.value.trim():s.value;
  if(k==='nature'){const g=guessOp(e.libelle);if(e.nature==='depense')e.categorie=e.categorie||g.categorie||guessCat(e.libelle);
    if(e.nature==='revenu')e.cat_revenu=e.cat_revenu||guessCatR(e.libelle);
    if(e.nature==='virement'&&(!e.vers||e.vers===e.compte))e.vers=COMPTES.find(c=>c.id!==e.compte).id;
    if((e.nature==='pret'||e.nature==='remboursement')&&!e.personne)e.personne=extrairePersonne(e.libelle);
    if(!(e.nature==='depense'||e.nature==='investissement'))e.vehicule='';
    e.cat_maison=e.nature==='investissement'&&BIEN[e.bien]&&BIEN[e.bien].maison?(e.cat_maison||guessCatM(e.libelle)):'';
    if(e.cat_maison&&!e.materiau)Object.assign(e,guessMat(e.libelle));
    if((e.nature==='investissement'||e.nature==='cession')&&!e.bien&&BIENS.length)e.bien=g.bien||BIENS[0].id}
  if(k==='compte'&&e.nature==='virement'&&e.vers===e.compte)e.vers=COMPTES.find(c=>c.id!==e.compte).id;
  if(k==='compte'&&!e.marque)e.devise=devCpt(e.compte);   // sans marque, la devise suit le compte
  if(k==='devise')e.marque=e.devise;appliquerDevise(e);
  if(k!=='personne')pvRender()});
$('importBtn').onclick=async()=>{
  if(!ready||!parsed.length)return;
  const ops=parsed.filter(e=>e.garder&&!e.type),soldes=parsed.filter(e=>e.garder&&e.type==='releve');
  if(!ops.length&&!soldes.length){$('pvMsg').textContent='Aucune ligne gardée.';return}
  const manque=parsed.findIndex(e=>e.garder&&!e.type&&((e.nature==='pret'||e.nature==='remboursement')&&!e.personne)||((e.nature==='investissement'||e.nature==='cession')&&!e.bien));
  if(manque>=0){$('pvMsg').textContent=`Ligne ${manque+1} : indiquez la personne ou le bien.`;return}
  $('importBtn').disabled=true;
  const base=Date.now();const docs=ops.map((e,i)=>docOp({...e,personne:e.personne?personneConnue(e.personne):'',cree:new Date(base+i).toISOString()}));
  try{const ajout=docs.length?await api.addMany(docs):[];let msg=`${docs.length} opération${docs.length>1?'s':''} importée${docs.length>1?'s':''}.`;
    for(const e of soldes)await api.releve(e.compte,e.date,e.solde);
    if(soldes.length){msg+=` ${soldes.length} solde${soldes.length>1?'s':''} noté${soldes.length>1?'s':''}.`;await charger(true)}
    // une vidange d'huile avec kilométrage plus récent que le repère le met à jour
    for(const v of VEHS()){const vd=vidangeDe(v),vid=docs.filter(d=>d.vehicule===v.id&&d.km>vd.dernier&&isVidange({libelle:d.libelle})).sort((a,b)=>b.km-a.km)[0];if(!vid)continue;
      if(MODE_SYNC)msg+=` Vidange ${v.nom} à ${nb(vid.km)} km : le repère sera mis à jour à la synchronisation.`;
      else{await enregistrerVidange({...vd,dernier:vid.km,prochain:vid.km+vd.intervalle},v);await charger(true);msg+=` Vidange ${v.nom} à ${nb(vid.km)} km : prochaine à ${nb(vid.km+vd.intervalle)} km.`}}
    $('pvMsg').textContent=msg;$('pasteText').value='';$('pastePreview').hidden=true;
    if(docs.length){const [y,m]=docs[0].date.split('-').map(Number);cur={y,m:m-1}}parsed=[];fillSelects();render();
    if(ajout.length)annulable(`${ajout.length} opération${ajout.length>1?'s':''} importée${ajout.length>1?'s':''}.`,async()=>{for(const x of ajout)await api.del(x.id);render()})}
  catch(e){$('pvMsg').textContent=`Import refusé : ${e.message}. Aucune ligne n'a été ajoutée.`}
  $('importBtn').disabled=false;
};

/* ================= postes et libellés ================= */
let draft=[], dirty=false;
const PALETTE=['#2f6fa8','#c58b2a','#c0533a','#2e8a57','#d9772f','#6b7b90','#2f97ad','#8a9a2e','#9363b0','#cc5f86','#4f8f8f','#a0522d'];
function statsPoste(id){const it=allP().filter(e=>e.nature==='depense'&&e.categorie===id);return {n:it.length,t:sum(it)}}
function openPostes(){
  draft=CATS.map(c=>({id:c.id,label:c.label,couleur:c.couleur,pour:c.pour||'',mots:c.mots.join(', '),budget:budgets[c.id]?versSaisie(budgets[c.id]):'',del:false,cible:'autre'}));
  dirty=false;renderDraft();
}
function renderDraft(){
  const live=draft.filter(d=>!d.del&&d.id);
  $('posteList').innerHTML=draft.map((d,i)=>{
    const st=d.id?statsPoste(d.id):{n:0,t:0};const isA=d.id==='autre';const last=draft.length-2;
    return `<div class="prow${d.del?' del':''}" data-i="${i}"${d.id?` data-id="${d.id}"`:''}>
      <input type="color" class="pcol" value="${d.couleur}" aria-label="Couleur du poste ${esc(d.label)}" ${d.del?'disabled':''}>
      <div class="pmain">
        <input class="pname" value="${esc(d.label)}" aria-label="Nom du poste" maxlength="60" ${d.del?'disabled':''}>
        ${isA?'<span class="hint">Lignes dont aucun mot-clé n\'est reconnu. Toujours en dernier.</span>':`<textarea class="pmots" rows="2" placeholder="mots-clés séparés par des virgules : riz, vivres, marché…" aria-label="Mots-clés de ${esc(d.label)}" ${d.del?'disabled':''}>${esc(d.mots)}</textarea>`}
        <select class="ppour" aria-label="Pour qui, par défaut" ${d.del?'disabled':''}><option value="general"${d.pour==='general'?' selected':''}>Dépense générale (hors foyer)</option><option value=""${!d.pour?' selected':''}>Pour : à préciser à chaque dépense</option><option value="moi"${d.pour==='moi'?' selected':''}>Pour : moi</option><option value="foyer"${d.pour==='foyer'?' selected':''}>Pour : le foyer (commun)</option></select>
        <span class="pcount">${d.id?`${st.n} ligne${st.n>1?'s':''} · ${fmtM(st.t)} ${U()}`:'nouveau poste'}</span>
      </div>
      <input class="pbud" inputmode="decimal" value="${esc(d.budget)}" placeholder="budget / mois" aria-label="Budget mensuel ${U_SAISIE()}" ${d.del?'disabled':''}>
      <div class="pact">${isA?'':`<button type="button" class="mini" data-a="up" aria-label="Monter" ${i===0||d.del?'disabled':''}>↑</button><button type="button" class="mini" data-a="down" aria-label="Descendre" ${i>=last||d.del?'disabled':''}>↓</button><button type="button" class="mini danger" data-a="del" aria-label="Supprimer le poste" ${d.del?'disabled':''}>✕</button>`}</div>
      ${d.del?`<div class="pdel">${st.n?`Ses ${st.n} lignes iront dans <select class="pcible" aria-label="Poste de destination">${live.map(x=>`<option value="${x.id}"${x.id===d.cible?' selected':''}>${esc(x.label)}</option>`).join('')}</select>`:'Poste supprimé à l\'enregistrement.'}<button type="button" class="btn ghost" data-a="undo">Annuler la suppression</button></div>`:''}
    </div>`}).join('');
  // en liste : couleur, nom, mots-clés, budget ; « Modifier » ouvre le poste (gardé ouvert si l'ordre change)
  $('posteList').querySelectorAll('.prow').forEach(r=>{const d=draft[+r.dataset.i];ficher(r,resumePoste,d.edit||!d.id||d.del)});
  fiches($('posteList'),resumePoste,'savePostes',openPostes);
}
function resumePoste(r){const d=draft[+r.dataset.i],st=d.id?statsPoste(d.id):{n:0,t:0},m=String(d.mots||'').trim();
  return `<i class="pdot" style="background:${d.couleur}" aria-hidden="true"></i><b>${esc(d.label)}</b> <span class="hint">${m?esc(m.length>70?m.slice(0,70)+'…':m)+' · ':''}${d.pour?`${{moi:'pour moi',foyer:'pour le foyer',general:'dépense générale'}[d.pour]} · `:''}${d.budget?`budget ${mtS(d.budget)}/mois · `:''}${st.n} ligne${st.n>1?'s':''}</span>`}
$('posteList').addEventListener('click',ev=>{const b=ev.target.closest('.fmod');if(b){const r=b.closest('.prow');if(r)draft[+r.dataset.i].edit=true}},true);
function touch(){const first=!dirty;dirty=true;$('posteMsg').textContent='Modifications non enregistrées.';if(first)renderLibs()}
$('posteList').addEventListener('input',ev=>{
  const row=ev.target.closest('.prow');if(!row)return;const d=draft[+row.dataset.i];
  if(ev.target.classList.contains('pname'))d.label=ev.target.value;
  else if(ev.target.classList.contains('pmots'))d.mots=ev.target.value;
  else if(ev.target.classList.contains('pbud'))d.budget=ev.target.value;
  else if(ev.target.classList.contains('ppour'))d.pour=ev.target.value;
  else if(ev.target.classList.contains('pcol'))d.couleur=ev.target.value;
  touch();
});
$('posteList').addEventListener('change',ev=>{if(ev.target.classList.contains('pcible')){draft[+ev.target.closest('.prow').dataset.i].cible=ev.target.value;touch()}});
$('posteList').addEventListener('click',ev=>{
  const b=ev.target.closest('[data-a]');if(!b)return;const i=+b.closest('.prow').dataset.i;const a=b.dataset.a;
  if(a==='up'&&i>0)[draft[i-1],draft[i]]=[draft[i],draft[i-1]];
  if(a==='down'&&i<draft.length-2)[draft[i+1],draft[i]]=[draft[i],draft[i+1]];
  if(a==='del'){if(!draft[i].id){draft.splice(i,1)}else{draft[i].del=true;draft[i].cible='autre'}}
  if(a==='undo')draft[i].del=false;
  touch();renderDraft();
});
$('addPoste').onclick=()=>{
  const used=new Set(draft.map(d=>d.couleur));const c=PALETTE.find(x=>!used.has(x))||PALETTE[draft.length%PALETTE.length];
  draft.splice(draft.length-1,0,{id:null,label:'Nouveau poste',couleur:c,mots:'',budget:'',del:false});
  touch();renderDraft();const rows=$('posteList').querySelectorAll('.prow');const inp=rows[rows.length-2].querySelector('.pname');inp.focus();inp.select();
};
function slug(t){return normTxt(t).replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,30)||'poste'}
function nouvelId(label,pris){let id=slug(label),k=2;while(pris.has(id))id=slug(label)+'-'+(k++);pris.add(id);return id}
$('savePostes').onclick=async()=>{
  const postes=[],deplacer={},budg={},ids=new Set(draft.filter(d=>d.id).map(d=>d.id)),noms=new Set();
  for(const d of draft){
    if(d.del){if(d.id)deplacer[d.id]=d.cible;continue}
    const label=d.label.trim();if(!label){$('posteMsg').textContent='Chaque poste doit avoir un nom.';return}
    if(noms.has(label.toLowerCase())){$('posteMsg').textContent=`Deux postes s'appellent « ${label} ».`;return}noms.add(label.toLowerCase());
    const id=d.id||nouvelId(label,ids);
    const mots=d.id==='autre'?[]:d.mots.split(/[,;\n]/).map(x=>x.trim()).filter(Boolean);
    if(d.budget.trim()){const n=cfa(d.budget);if(!(n>0)){$('posteMsg').textContent=`Budget invalide pour « ${label} ».`;return}budg[id]=n}
    postes.push({id,label,couleur:d.couleur,mots,...(d.pour?{pour:d.pour}:{})});
  }
  $('savePostes').disabled=true;
  try{const r=await api.params({postes,budgets:budg,deplacer});dirty=false;await charger();
    $('posteMsg').textContent='Postes enregistrés'+(r.deplacees?` · ${r.deplacees} ligne${r.deplacees>1?'s':''} déplacée${r.deplacees>1?'s':''}`:'')+'.'}
  catch(e){$('posteMsg').textContent=e.message}
  $('savePostes').disabled=false;
};
let proposals=[];
$('checkRules').onclick=()=>{
  if(dirty){$('rulesBox').hidden=false;$('rulesBox').innerHTML='<span class="hint">Enregistrez d\'abord les postes modifiés.</span>';return}
  proposals=sorted(deps(all)).map(e=>({e,g:guessCat(e.libelle)})).filter(x=>x.g!=='autre'&&x.g!==x.e.categorie);
  $('rulesBox').hidden=false;
  if(!proposals.length){$('rulesBox').innerHTML='<span class="hint">Toutes les dépenses correspondent déjà aux mots-clés.</span>';return}
  $('rulesBox').innerHTML=`<div class="tbl"><table><thead><tr><th></th><th>Date</th><th>Libellé</th><th>Montant</th><th>Actuel</th><th>Proposé</th></tr></thead><tbody>${proposals.map((x,i)=>`<tr><td><input type="checkbox" id="rp${i}" checked aria-label="Déplacer ${esc(x.e.libelle)}"></td><td>${dmy(x.e.date)}</td><td style="text-align:left;font-family:var(--f-body)">${esc(x.e.libelle)}</td><td>${fmt(x.e.montant)}</td><td style="font-family:var(--f-body);text-align:left">${esc(CAT[x.e.categorie].label)}</td><td style="font-family:var(--f-body);text-align:left"><b>${esc(CAT[x.g].label)}</b></td></tr>`).join('')}</tbody></table></div>
    <div class="row"><button class="btn" type="button" id="applyRules">Déplacer les lignes cochées</button><span class="muted" id="rulesMsg">${proposals.length} proposition${proposals.length>1?'s':''}</span></div>`;
  $('applyRules').onclick=async()=>{
    const ch=proposals.filter((x,i)=>$('rp'+i).checked).map(x=>({id:x.e.id,categorie:x.g}));
    if(!ch.length){$('rulesMsg').textContent='Aucune ligne cochée.';return}
    $('applyRules').disabled=true;
    try{const r=await api.reclasser(ch);await charger();$('rulesBox').innerHTML=`<span class="hint">${r.modifiees} ligne${r.modifiees>1?'s':''} déplacée${r.modifiees>1?'s':''}.</span>`}
    catch(e){$('rulesMsg').textContent=e.message;$('applyRules').disabled=false}
  };
};
function libGroups(){
  const g=new Map();
  for(const e of deps(all)){const k=normTxt(e.libelle);if(!k)continue;let x=g.get(k);if(!x){x={key:k,label:e.libelle.trim(),ids:[],total:0,cats:new Set()};g.set(k,x)}x.ids.push(e.id);x.total+=e.montant;x.cats.add(e.categorie)}
  return [...g.values()].sort((a,b)=>b.total-a.total);
}
let groups=[];
function renderLibs(){
  groups=libGroups();const q=normTxt($('libQ').value);
  const rows=groups.map((g,i)=>({g,i})).filter(({g})=>!q||g.key.includes(q)||[...g.cats].some(c=>normTxt(CAT[c]?.label).includes(q)));
  $('libTbl').innerHTML=`<thead><tr><th>Libellé</th><th>Lignes</th><th>Total</th><th>Poste</th></tr></thead><tbody>`+
    rows.map(({g,i})=>{const one=g.cats.size===1?[...g.cats][0]:'';const auto=one&&guessCat(g.label)===one;
      return `<tr><td>${esc(g.label)}${auto?'':' <span class="auto">· classé à la main</span>'}</td><td>${g.ids.length}</td><td>${fmtM(g.total)}</td><td><span class="libp">${one?esc((CAT[one]||{}).label||''):'Plusieurs postes'} <button type="button" class="linkbtn" data-libmod aria-label="Modifier le poste de ${esc(g.label)}">Modifier</button></span><select hidden data-g="${i}" aria-label="Poste de ${esc(g.label)}" ${dirty?'disabled':''} data-poste="${one}"></select></td></tr>`}).join('')+
    (rows.length?'':`<tr><td colspan="4" class="empty" style="text-align:center">Aucun libellé ne correspond.</td></tr>`)+'</tbody>';
}
$('libQ').addEventListener('input',renderLibs);
$('libTbl').addEventListener('click',ev=>{const b=ev.target.closest('[data-libmod]');if(!b)return;const td=b.closest('td'),s=td.querySelector('select'),one=s.dataset.poste;
  // choix des postes écrits seulement ici (31/12) : ce tableau est refait après chaque saisie, avec un choix par libellé
  if(!s.options.length)s.innerHTML=(one?'':'<option value="" selected>Plusieurs postes</option>')+CATS.map(c=>`<option value="${c.id}"${c.id===one?' selected':''}>${esc(c.label)}</option>`).join('');
  td.querySelector('.libp').hidden=true;s.hidden=false;s.focus()});
$('libTbl').addEventListener('change',async ev=>{
  const sel=ev.target.closest('select[data-g]');if(!sel||!sel.value)return;
  if(dirty){$('libMsg').textContent="Enregistrez d'abord les postes modifiés.";return}
  const g=groups[+sel.dataset.g];const cat=sel.value;sel.disabled=true;
  try{
    const r=await api.reclasser(g.ids.map(id=>({id,categorie:cat})));
    // retenir l'association : le libellé exact devient un mot-clé du poste choisi (et quitte les autres)
    let postes=CATS.map(c=>({...c,mots:c.mots.filter(m=>normTxt(m)!==g.key)}));
    if(guessCat(g.label,postes)!==cat)postes=postes.map(c=>c.id===cat?{...c,mots:[...c.mots,g.label.trim().toLowerCase()]}:c);
    await api.params({postes});
    await charger();
    $('libMsg').textContent=`« ${g.label} » → ${CAT[cat].label} : ${r.modifiees} ligne${r.modifiees>1?'s':''} déplacée${r.modifiees>1?'s':''}, association retenue.`;
  }catch(e){$('libMsg').textContent=e.message;sel.disabled=false}
});

/* ================= comptes et biens ================= */
let cbDirty=false;
const finCorb=c=>addJ(c.supprime,DELAI_CORB);
function renderCorb(){
  $('cptCorb').innerHTML=CORB.length?`<h4 class="cbsec">Comptes supprimés <span class="hint">rétablissables ${DELAI_CORB} jours, puis effacés pour de bon avec leurs opérations</span></h4>`+
    CORB.map(c=>`<div class="corb"><span>${dotCpt(c.id)} <b>${esc(c.nom)}</b> <span class="hint">${esc(TYPES_CPT[c.type]||'')} · supprimé le ${dmy(c.supprime)} · rétablissable jusqu'au ${dmy(finCorb(c))}${OPS_CORB[c.id]?` · ${OPS_CORB[c.id]} opération${OPS_CORB[c.id]>1?'s':''} masquée${OPS_CORB[c.id]>1?'s':''}`:''}</span></span><button type="button" class="btn ghost small" data-retab="${c.id}">Rétablir</button></div>`).join(''):'';
}
/* fiche d'un compte (04/12, demande de l'utilisateur) : intitulés visibles, en groupes ; DEVISE du compte (franc CFA par
   défaut, ou une devise de Parités), indépendante de la devise d'affichage. Elle ne change plus une fois que le compte a des
   relevés ou des opérations (ses montants y sont exprimés). */
function cptRow(c){const used=c.id==='especes',ch=(l,h,cl='')=>`<label class="bChamp${cl?' '+cl:''}"><span class="bLab">${l}</span>${h}</label>`;
  const dev=c.devise||'XAF',fige=!!c.id&&((c.releves||[]).length>0||all.some(e=>e.compte===c.id||e.vers===c.id));
  const devs=DEVISES.some(d=>d.code===dev)?DEVISES:DEVISES.concat([{code:dev,nom:dev+' (absente des parités)'}]);
  return `<div class="cbrow cpt" data-id="${c.id||''}">
    <fieldset class="bGrp"><legend>Le compte</legend>
      <label class="bChamp bLarge"><span class="bLab">Nom et couleur</span><span class="cNomL"><input type="color" class="cCoul" value="${c.id?coulCpt(c.id):(c.couleur||'#6b7b90')}" aria-label="Couleur du compte"><input class="cNom" value="${esc(c.nom)}" maxlength="60" placeholder="ex. Banque, Airtel Money, Dollars"></span></label>
      ${ch('Type',`<select class="cType">${Object.entries(TYPES_CPT).map(([k,v])=>`<option value="${k}"${k===c.type?' selected':''}>${v}</option>`).join('')}</select>`)}
      ${ch('Devise du compte',`<select class="cDev"${fige?' disabled title="Le compte a déjà des relevés ou des opérations dans sa devise"':''}>${devs.map(d=>`<option value="${d.code}"${d.code===dev?' selected':''}>${esc(d.code==='XAF'?'Franc CFA (FCFA)':`${d.nom} (${d.code})`)}</option>`).join('')}</select>`)}
      <p class="hint bLarge" style="margin:0">${fige?'Devise fixée : le compte a déjà des relevés ou des opérations dans cette devise.':'Soldes et montants de ce compte se saisissent dans sa devise ; les totaux les convertissent en francs CFA au taux de Parités. Autre devise : ajoutez-la d\'abord dans Parités.'}</p>
    </fieldset>
    <fieldset class="bGrp"><legend>Reconnaissance</legend>
      ${ch('Mots-clés',`<input class="cMots" value="${esc((c.mots||[]).join(', '))}" placeholder="banque, carte, airtel…">`,'bLarge')}
    </fieldset>
    <fieldset class="bGrp"><legend>Intérêts <span class="hint">(compte rémunéré, facultatif)</span></legend>
      ${ch('Taux (%)',`<input class="cTaux" inputmode="decimal" value="${c.taux!=null?String(c.taux).replace('.',','):''}" placeholder="ex. 3,5">`)}
      ${ch('Versés tous les (mois)',`<input class="cPer" inputmode="numeric" value="${c.taux!=null?(c.periode||12):''}" placeholder="12">`)}
    </fieldset>
    <fieldset class="bGrp cTiers"${c.type==='tiers'?'':' hidden'}><legend>Compte d'un tiers</legend>
      ${ch('Titulaire',`<input class="cTit" value="${esc(c.titulaire||'')}" maxlength="60" placeholder="frère, maison familiale…">`)}
      ${ch('Personne',`<select class="cMor"><option value="">Personne physique</option><option value="1"${c.morale?' selected':''}>Personne morale (famille, association…)</option></select>`)}
      ${ch('Solde négatif (avance)',`<select class="cSourd"><option value="">Compté comme dette (« On vous doit »)</option><option value="1"${c.sourdine?' selected':''}>En sourdine</option></select>`,'bLarge')}
    </fieldset>
    <div class="bSup2"><button type="button" class="btn ghost small danger" ${c.id?`data-supcpt="${c.id}"`:'data-x'} ${used?'disabled title="Le compte Espèces ne se supprime pas"':''}>✕ Supprimer le compte</button></div></div>`}
/* Bien (2026-12-01, demande de l'utilisateur) : « Type » (ex-« Rôle ») = bien simple, un type ajouté par l'utilisateur
   (« + Nouveau type » : terrain, bétail…, champ sorte), un engin ou une maison ; nom en texte de fond, date du jour par
   défaut ; prix : bien déjà possédé (prix ajouté au patrimoine seulement) ou payé depuis un compte (investissement
   « achat » noté au journal à l'enregistrement, compté une seule fois dans le coût de revient). */
const SORTES_AJOUTEES=new Set();
const sortesBiens=()=>[...new Set([...BIENS.map(b=>b.sorte).filter(Boolean),...SORTES_AJOUTEES])].sort((a,b)=>a.localeCompare(b,'fr'));
const achatNoteDe=id=>!!id&&all.some(e=>e.nature==='investissement'&&e.bien===id&&e.achat);
function optionsTypeBien(b){const so=b.sorte||'';
  return `<option value="">Bien simple</option>${sortesBiens().map(t=>`<option value="s:${esc(t)}"${!b.vehicule&&!b.maison&&so===t?' selected':''}>${esc(t)}</option>`).join('')}`+
    Object.entries(ENGINS).map(([k,l])=>`<option value="v:${k}"${b.vehicule&&(b.engin||'voiture')===k?' selected':''}>Engin : ${l.toLowerCase()}</option>`).join('')+
    `<option value="maison"${b.maison?' selected':''}>Maison</option>`}
/* fiche d'un bien (04/12, demande de l'utilisateur) : chaque champ a son intitulé visible, en groupes (le bien, l'achat,
   description, suivi des dépenses, terrain) ; champs ajoutés : lieu, vendeur, référence, note */
/* mots-clés d'investissement proposés selon le type du bien (05/12, demande de l'utilisateur) : ce qui AJOUTE de la valeur
   au bien (pas l'entretien courant, qui reste une dépense du poste) ; touchés, ils s'ajoutent au champ */
function roleBien(b){return b.vehicule?'v:'+(b.engin||'voiture'):b.maison?'maison':b.sorte?'s:'+b.sorte:''}
function motsInvType(ro){
  if(ro==='v:groupe')return ['moteur','alternateur','révision complète','abri'];
  if(ro.startsWith('v:'))return ['moteur','jante','peinture','tôlerie','carrosserie','boîte de transmission'];
  if(ro==='maison')return ['ciment','brique','fer','sable','gravier','toiture','carrelage','plomberie','électricité','peinture','forage'];
  const so=normTxt(ro.slice(2));
  if(/terrain|champ|parcelle|jardin|verger/.test(so)||!ro)return ['clôture','bornage','forage','arrosage','plantation','titre foncier'];
  if(/betail|troupeau|elevage/.test(so))return ['enclos','abreuvoir','vaccin'];
  return ['aménagement','agrandissement','rénovation']}
function htmlSugg(ro,deja){const d=new Set((deja||[]).map(normTxt)),l=motsInvType(ro).filter(m=>!d.has(normTxt(m)));
  return l.length?`<span class="hint">Proposés pour ce type :</span> ${l.map(m=>`<button type="button" class="chip" data-mot="${esc(m)}">+ ${esc(m)}</button>`).join(' ')}`:''}
function majSugg(r){const ro=r.querySelector('.bRole').value,i=r.querySelector('.bMots');i.placeholder=motsInvType(ro).slice(0,3).join(', ')+'…';r.querySelector('.bSugg').innerHTML=htmlSugg(ro,listeMots(i.value))}
const champ=(l,html,cls='')=>`<label class="bChamp${cls?' '+cls:''}"><span class="bLab">${l}</span>${html}</label>`;
function bienRow(b){const used=all.some(e=>(e.nature==='investissement'||e.nature==='cession')&&e.bien===b.id),neuf=!b.id;
  const paie=achatNoteDe(b.id)?'':champ("Paiement du prix d'achat",`<select class="bPaie"><option value="">Bien déjà possédé : prix ajouté au patrimoine seulement</option>${MES().filter(c=>!c.supprime).map(c=>`<option value="${c.id}">Payé depuis ${esc(c.nom)} : noté au journal</option>`).join('')}</select>`,'bLarge');
  return `<div class="cbrow bien" data-id="${b.id||''}">
    <fieldset class="bGrp"><legend>Le bien</legend>
      ${champ('Nom du bien',`<input class="bNom" value="${esc(b.nom)}" placeholder="ex. Terrain Koundoul" maxlength="60">`,'bLarge')}
      <div class="bChamp bLarge"><span class="bLab" id="bRoleL${esc(b.id||'n')}">Type</span><span class="bRoleW"><select class="bRole" aria-labelledby="bRoleL${esc(b.id||'n')}">${optionsTypeBien(b)}</select><button type="button" class="btn ghost small" data-ntype>+ Nouveau type</button>
        <span class="bNType" hidden><input class="bNTypeIn" placeholder="nouveau type (ex. Terrain, Bétail)" aria-label="Nom du nouveau type" maxlength="40"><button type="button" class="btn small" data-ntypeok>Ajouter</button></span></span></div>
      ${champ('Évolution de la valeur',`<select class="bType"><option value="actif"${b.type==='actif'?' selected':''}>Actif : prend de la valeur</option><option value="passif"${b.type==='passif'?' selected':''}>Passif : perd de la valeur</option></select>`)}
    </fieldset>
    <fieldset class="bGrp"><legend>Achat</legend>
      ${champ("Date d'achat",`<input type="date" class="bDate" value="${b.date_achat||(neuf?today:'')}">`)}
      ${champ(`Prix d'achat <span class="hint">(${U_SAISIE()})</span>`,`<input class="bPrix" inputmode="decimal" value="${b.prix_achat?versSaisie(b.prix_achat):''}" placeholder="0">`)}
      ${champ('Acheté auprès de',`<input class="bVend" value="${esc(b.vendeur||'')}" maxlength="60" placeholder="vendeur, concessionnaire…">`)}
      ${paie}
    </fieldset>
    <fieldset class="bGrp"><legend>Description</legend>
      ${champ('Lieu, adresse',`<input class="bLieu" value="${esc(b.lieu||'')}" maxlength="100" placeholder="quartier, ville">`)}
      ${champ('Référence',`<input class="bRef" value="${esc(b.reference||'')}" maxlength="60" placeholder="n° titre foncier, immatriculation…">`)}
      ${champ('Note',`<textarea class="bNote" rows="2" maxlength="300" placeholder="état, particularités, voisinage…">${esc(b.note||'')}</textarea>`,'bLarge')}
    </fieldset>
    <fieldset class="bGrp"><legend>Suivi des dépenses</legend>
      ${champ("Poste des frais d'usage",`<select class="bPoste"><option value="">— pas de frais d'usage —</option>${CATS.filter(c=>c.id!=='autre').map(c=>`<option value="${c.id}"${c.id===b.poste?' selected':''}>${esc(c.label)}</option>`).join('')}</select>`)}
      ${champ("Mots-clés d'investissement",`<input class="bMots" value="${esc((b.mots||[]).join(', '))}" placeholder="${esc(motsInvType(roleBien(b)).slice(0,3).join(', '))}…">`,'bLarge')}
      <div class="bSugg bLarge">${htmlSugg(roleBien(b),b.mots||[])}</div>
    </fieldset>
    <fieldset class="bGrp bCarb"${b.vehicule?'':' hidden'}><legend>Carburant</legend>
      ${champ('Type de carburant',`<select class="bCarbT">${Object.entries(CARBURANTS).map(([k,l])=>`<option value="${k}"${(b.carburant||'essence')===k?' selected':''}>${l}</option>`).join('')}</select>`)}
      ${champ('Prix du litre <span class="hint">(FCFA)</span>',`<input class="bPL" inputmode="decimal" value="${String(b.prix_litre||PRIX_LITRE_DEFAUT).replace('.',',')}">`)}
      <p class="hint bLarge" style="margin:0">Un plein noté sans litres est calculé : montant ÷ prix du litre.</p>
    </fieldset>
    <fieldset class="bGrp bMai"${b.maison?'':' hidden'}><legend>Terrain</legend>
      <label class="bChamp bLarge"><span class="bLab">Position GPS (latitude, longitude)</span><span class="bGpsL"><input class="bGps" value="${esc(b.gps||'')}" placeholder="12.1348, 15.0557" inputmode="decimal"><button type="button" class="btn ghost small" data-gps>Ma position</button></span></label>
      ${champ('Superficie (m²)',`<input class="bSup" inputmode="decimal" value="${b.superficie?String(b.superficie).replace('.',','):''}" placeholder="sinon longueur × largeur">`)}
      ${champ('Longueur (m)',`<input class="bLong" inputmode="decimal" value="${b.longueur?String(b.longueur).replace('.',','):''}">`)}
      ${champ('Largeur (m)',`<input class="bLarg" inputmode="decimal" value="${b.largeur?String(b.largeur).replace('.',','):''}">`)}
    </fieldset>
    <div class="bSup2"><button type="button" class="btn ghost small danger" data-x ${used?'disabled title="Bien avec investissements : impossible à supprimer"':''}>✕ Supprimer le bien</button></div></div>`}
function openCB(){$('cptEdit').innerHTML=COMPTES.filter(c=>c.type!=='tiers').map(cptRow).join('');$('cptEditT').innerHTML=COMPTES.filter(c=>c.type==='tiers').map(cptRow).join('');renderCorb();$('bienEdit').innerHTML=BIENS.map(bienRow).join('');cbDirty=false;
  fiches($('cptEdit'),resumeCpt,'saveCpt',openCB);fiches($('cptEditT'),resumeCpt,'saveCpt',openCB);fiches($('bienEdit'),resumeBien,'saveBien',openCB)}
function resumeCpt(r){const t=r.querySelector('.cType').value,tx=valIn(r,'.cTaux'),m=valIn(r,'.cMots'),dv=r.querySelector('.cDev').value;
  return `<i class="pdot" style="background:${r.querySelector('.cCoul').value}" aria-hidden="true"></i><b>${esc(valIn(r,'.cNom')||'Nouveau compte')}</b> <span class="hint">${esc(selTxt(r.querySelector('.cType')))}${dv&&dv!=='XAF'?` · en ${esc(dv)}`:''}${t==='tiers'&&valIn(r,'.cTit')?` · ${esc(valIn(r,'.cTit'))}`:''}${m?` · ${esc(m)}`:''}${tx?` · ${esc(tx)} % tous les ${esc(valIn(r,'.cPer')||'12')} mois`:''}</span>`}
function resumeBien(r){const ro=r.querySelector('.bRole').value,p=valIn(r,'.bPrix'),d=valIn(r,'.bDate'),po=r.querySelector('.bPoste').value,pa=r.querySelector('.bPaie');
  const ico=iconeBien({nom:valIn(r,'.bNom'),vehicule:ro.startsWith('v:'),engin:ro.slice(2),maison:ro==='maison',sorte:ro.startsWith('s:')?ro.slice(2):''});
  return `<b>${icnB(ico,'bico')} ${esc(valIn(r,'.bNom')||'Nouveau bien')}</b> <span class="hint">${valIn(r,'.bLieu')?esc(valIn(r,'.bLieu'))+' · ':''}${ro.startsWith('v:')?esc(ENGINS[ro.slice(2)]||'Engin'):ro==='maison'?'Maison':ro.startsWith('s:')?esc(ro.slice(2)):'Bien simple'} · ${esc(selTxt(r.querySelector('.bType')))}${d?` · acheté le ${dmy(d)}`:''}${p?` · ${mtS(p)}`:''}${po?` · frais : ${esc(selTxt(r.querySelector('.bPoste')))}`:''}${pa&&pa.value&&p?` · payé depuis ${esc(nomCpt(pa.value))}, noté au journal`:''}${achatNoteDe(r.dataset.id)?' · achat noté au journal':''}</span>`}
$('cbBox').addEventListener('input',()=>{cbDirty=true});
$('cbBox').addEventListener('change',ev=>{if(ev.target.classList.contains('cType'))ev.target.closest('.cbrow').querySelector('.cTiers').hidden=ev.target.value!=='tiers'});
$('bienEdit').addEventListener('click',ev=>{const t=ev.target.closest('[data-ntype],[data-ntypeok]');if(!t)return;const w=t.closest('.bRoleW'),n=w.querySelector('.bNType');
  if(t.dataset.ntype!==undefined){n.hidden=false;t.hidden=true;n.querySelector('input').focus();return}
  const nom=texteCourt(n.querySelector('input').value);if(!nom){n.querySelector('input').focus();return}
  SORTES_AJOUTEES.add(nom);const sel=w.querySelector('.bRole');   // proposé aussi aux autres biens de la liste
  $('bienEdit').querySelectorAll('.bRole').forEach(x=>{const v=x.value;x.innerHTML=optionsTypeBien({});x.value=[...x.options].some(o=>o.value===v)?v:''});
  sel.value='s:'+nom;n.hidden=true;n.querySelector('input').value='';w.querySelector('[data-ntype]').hidden=false;cbDirty=true;sel.focus()});
$('bienEdit').addEventListener('change',ev=>{if(ev.target.classList.contains('bRole')){const r=ev.target.closest('.cbrow');r.querySelector('.bMai').hidden=ev.target.value!=='maison';r.querySelector('.bCarb').hidden=!ev.target.value.startsWith('v:');majSugg(r)}});
$('bienEdit').addEventListener('click',ev=>{const c=ev.target.closest('[data-mot]');if(!c)return;const r=c.closest('.cbrow'),i=r.querySelector('.bMots'),l=listeMots(i.value);
  if(!l.map(normTxt).includes(normTxt(c.dataset.mot)))i.value=l.concat([c.dataset.mot]).join(', ');cbDirty=true;majSale();majSugg(r)});
$('bienEdit').addEventListener('click',ev=>{const g=ev.target.closest('[data-gps]');if(!g)return;const inp=g.closest('.bMai').querySelector('.bGps');
  if(!navigator.geolocation){inp.placeholder='position indisponible ici';return}g.disabled=true;g.textContent='Recherche…';
  navigator.geolocation.getCurrentPosition(p=>{inp.value=`${p.coords.latitude.toFixed(6)}, ${p.coords.longitude.toFixed(6)}`;cbDirty=true;g.disabled=false;g.textContent='Ma position'},
    e=>{g.disabled=false;g.textContent='Ma position';$('bienMsg').textContent='Position indisponible : '+(e.message||'refusée')+'. Saisissez-la (ex. 12.1348, 15.0557).'},{enableHighAccuracy:true,timeout:20000})});
$('bienEdit').addEventListener('keydown',ev=>{if(ev.key==='Enter'&&ev.target.classList.contains('bNTypeIn')){ev.preventDefault();ev.target.closest('.bNType').querySelector('[data-ntypeok]').click()}});
const texteCourt=v=>String(v||'').split(/\s+/).filter(Boolean).join(' ').slice(0,40);
$('cbBox').addEventListener('click',ev=>{const b=ev.target.closest('[data-x]');if(b&&!b.disabled){const r=b.closest('.cbrow');retirerLigne(r,r.classList.contains('bien')?'Bien':'Compte',()=>{cbDirty=true})}});
$('addCpt').onclick=()=>{$('cptEdit').insertAdjacentHTML('beforeend',cptRow({id:'',nom:'',type:'mobile',mots:[]}));ficher($('cptEdit').lastElementChild,resumeCpt,true);cbDirty=true;$('cptEdit').lastElementChild.querySelector('.cNom').focus()};
$('addCptT').onclick=()=>{$('cptEditT').insertAdjacentHTML('beforeend',cptRow({id:'',nom:'',type:'tiers',mots:[]}));ficher($('cptEditT').lastElementChild,resumeCpt,true);cbDirty=true;$('cptEditT').lastElementChild.querySelector('.cNom').focus()};
/* supprimer un compte enregistré : en deux temps, puis dans la corbeille (masqué avec ses opérations, rétablissable DELAI_CORB jours) */
$('cbBox').addEventListener('click',async ev=>{const b=ev.target.closest('[data-supcpt],[data-retab]');if(!b||b.disabled)return;
  if(cbDirty){$('cptMsg').textContent="Enregistrez d'abord vos modifications des comptes.";return}
  if(b.dataset.supcpt){const c=CPT[b.dataset.supcpt];if(!c)return;
    if(!b.classList.contains('armed')){b.classList.add('armed');b.textContent='Supprimer ?';b.setAttribute('aria-label',`Confirmer la suppression de ${c.nom}`);return}
    b.disabled=true;try{await api.params({comptes:TOUS.map(x=>x.id!==c.id?x:{...x,supprime:today})});await charger(true);
      $('cptMsg').textContent=`« ${c.nom} » supprimé : rétablissable jusqu'au ${dmy(addJ(today,DELAI_CORB))} (Comptes supprimés, ci-dessous).`}
    catch(e){$('cptMsg').textContent=e.message;b.disabled=false}return}
  const c=CPT[b.dataset.retab];if(!c)return;b.disabled=true;
  try{await api.params({comptes:TOUS.map(x=>{if(x.id!==c.id)return x;const y={...x};delete y.supprime;return y})});await charger(true);$('cptMsg').textContent=`« ${c.nom} » rétabli, avec ses opérations.`}
  catch(e){$('cptMsg').textContent=e.message;b.disabled=false}});
$('addBien').onclick=()=>{$('bienEdit').insertAdjacentHTML('beforeend',bienRow({id:'',nom:'',type:'actif',mots:[]}));ficher($('bienEdit').lastElementChild,resumeBien,true);cbDirty=true;$('bienEdit').lastElementChild.querySelector('.bNom').focus()};
const listeMots=s=>s.split(/[,;\n]/).map(x=>x.trim()).filter(Boolean);
$('saveCpt').onclick=async()=>{
  const pris=new Set(TOUS.map(c=>c.id)),out=[];
  for(const r of [...$('cptEdit').querySelectorAll('.cbrow'),...$('cptEditT').querySelectorAll('.cbrow')]){
    const nom=r.querySelector('.cNom').value.trim();if(!nom){$('cptMsg').textContent='Chaque compte doit avoir un nom.';return}
    const old=CPT[r.dataset.id];const c={id:old?old.id:nouvelId(nom,pris),nom,couleur:r.querySelector('.cCoul').value,type:r.querySelector('.cType').value,mots:listeMots(r.querySelector('.cMots').value),releves:old?old.releves:[]};
    {const d=r.querySelector('.cDev').value;if(d&&d!=='XAF')c.devise=d}   // devise du compte (04/12)
    if(c.type==='tiers')Object.assign(c,{titulaire:r.querySelector('.cTit').value.trim()||nom,morale:!!r.querySelector('.cMor').value,sourdine:!!r.querySelector('.cSourd').value});
    const t=r.querySelector('.cTaux').value.trim();if(t){const v=num(t);if(!(v>=0)){$('cptMsg').textContent=`Taux invalide pour « ${nom} ».`;return}c.taux=v;c.periode=Math.max(1,Math.round(num(r.querySelector('.cPer').value)||12))}
    out.push(c);
  }
  $('saveCpt').disabled=true;
  try{await api.params({comptes:out.concat(CORB)});cbDirty=false;await charger();$('cptMsg').textContent='Comptes enregistrés.'}catch(e){$('cptMsg').textContent=e.message}
  $('saveCpt').disabled=false;
};
$('saveBien').onclick=async()=>{
  const pris=new Set(BIENS.map(b=>b.id)),out=[],achats=[];
  for(const r of $('bienEdit').querySelectorAll('.cbrow')){
    const nom=r.querySelector('.bNom').value.trim();if(!nom){$('bienMsg').textContent='Chaque bien doit avoir un nom.';return}
    const p=r.querySelector('.bPrix').value.trim(),prix=p?montantSaisi(p):0;if(!isFinite(prix)){$('bienMsg').textContent=`Prix invalide pour « ${nom} ».`;return}
    const old=BIEN[r.dataset.id];
    out.push({id:old?old.id:nouvelId(nom,pris),nom,type:r.querySelector('.bType').value,date_achat:r.querySelector('.bDate').value,prix_achat:prix,
      poste:r.querySelector('.bPoste').value,mots:listeMots(r.querySelector('.bMots').value),estimations:old?old.estimations:[],
      lieu:r.querySelector('.bLieu').value.trim(),vendeur:r.querySelector('.bVend').value.trim(),reference:r.querySelector('.bRef').value.trim(),note:r.querySelector('.bNote').value.trim(),projets:old?old.projets||[]:[],
      ...(old&&old.vente?{vente:old.vente}:{}),documents:old?old.documents||[]:[],   // vente et documents se gèrent ailleurs (carte, fiche Maison)
      ...(()=>{const ro=r.querySelector('.bRole').value;
        if(ro.startsWith('v:')){const pl=num(r.querySelector('.bPL').value);   // carburant (05/12)
          return {vehicule:true,engin:ro.slice(2),vidange:(old&&old.vidange)||{intervalle:INTERVALLE_DEFAUT(ro.slice(2)),dernier:0,prochain:0},
            carburant:r.querySelector('.bCarbT').value,...(pl>0?{prix_litre:Math.round(pl*100)/100}:{})}}
        if(ro==='maison'){   // fiche du terrain (01/12) : GPS, superficie (sinon longueur × largeur), dimensions
          const nb2=c=>{const v=num(r.querySelector(c).value);return v>0?Math.round(v*100)/100:0},lo=nb2('.bLong'),la=nb2('.bLarg');
          return {maison:true,gps:r.querySelector('.bGps').value.trim(),superficie:nb2('.bSup')||(lo&&la?Math.round(lo*la*100)/100:0),longueur:lo,largeur:la}}
        if(ro.startsWith('s:'))return {sorte:ro.slice(2)};return {}})()});
    const pa=r.querySelector('.bPaie');   // prix payé depuis un compte : investissement « achat » au journal, après l'enregistrement
    if(pa&&pa.value&&prix>0&&!achatNoteDe(out[out.length-1].id)){const b=out[out.length-1];
      achats.push({date:b.date_achat||today,montant:prix,libelle:'achat '+nom,nature:'investissement',bien:b.id,achat:true,compte:pa.value,cree:new Date().toISOString()})}
  }
  $('saveBien').disabled=true;
  try{await api.params({biens:out});cbDirty=false;
    let msg='Biens enregistrés.';
    if(achats.length){try{await api.addMany(achats);msg+=` Achat noté au journal : ${achats.map(a=>`${a.libelle} (${fmtC(a.montant)} FCFA, ${nomCpt(a.compte)})`).join(' ; ')}.`}
      catch(e){msg+=` L'achat n'a pas pu être noté au journal (${e.message}) : utilisez « Noter l'achat au journal » dans Patrimoine.`}}
    await charger();$('bienMsg').textContent=msg}catch(e){$('bienMsg').textContent=e.message}
  $('saveBien').disabled=false;
};

/* messages de résultat annoncés par les lecteurs d'écran */
['addMsg','pvMsg','posteMsg','libMsg','cptMsg','bienMsg','parMsg'].forEach(i=>$(i).setAttribute('aria-live','polite'));

/* ================= devises ================= */
function setDevises(l){
  DEVISES=(Array.isArray(l)&&l.length?l:DEVISES_DEFAUT).map(x=>({code:x.code,nom:x.nom,symbole:x.symbole,taux:x.code==='XAF'?1:+x.taux,maj:x.maj||''}));
  if(!DEVISES.some(d=>d.code==='XAF'))DEVISES.unshift(DEVISES_DEFAUT[0]);
  const voulu=lsGet('devise')||DEV.code;DEV=DEVISES.find(d=>d.code===voulu)||DEVISES[0];
  $('devise').innerHTML=DEVISES.map(d=>`<option value="${d.code}" title="${esc(d.nom)}"${d.code===DEV.code?' selected':''}>${esc(d.symbole)}</option>`).join('');
  majDevNote();if(!devDirty)openParites();
}
function majDevNote(){
  const n=$('devNote');n.hidden=DEV.code==='XAF';
  if(DEV.code!=='XAF')n.textContent=`Montants affichés en ${DEV.nom.toLowerCase()} (1 ${DEV.symbole} = ${fmt1(DEV.taux).replace(/,0$/,'')} FCFA${DEV.maj?`, parité du ${dmy(DEV.maj)}`:''}). La saisie reste en francs CFA.`;
}
$('devise').onchange=()=>{DEV=DEVISES.find(d=>d.code===$('devise').value)||DEVISES[0];lsSet('devise',DEV.code);majDevNote();render();renderDraft();renderLibs()};  // render() redessine aussi les statistiques
let devDirty=false;
const parRow=d=>{const ref=d.code==='XAF';return `<div class="parrow" data-code="${esc(d.code||'')}">
  <input class="dCode" value="${esc(d.code||'')}" maxlength="3" placeholder="USD" aria-label="Code ISO" ${ref?'disabled':''} style="text-transform:uppercase">
  <input class="dNom" value="${esc(d.nom||'')}" maxlength="40" placeholder="Nom" aria-label="Nom de la devise">
  <input class="dSym" value="${esc(d.symbole||'')}" maxlength="6" placeholder="$" aria-label="Symbole">
  <input class="dTaux" inputmode="decimal" value="${ref?'1':d.taux?String(d.taux).replace('.',','):''}" placeholder="FCFA pour 1 unité" aria-label="Francs CFA pour une unité" ${ref?'disabled':''}>
  ${ref?'<span class="hint">référence</span>':`<input type="date" class="dMaj" value="${d.maj||''}" aria-label="Date de la parité">`}
  <button type="button" class="mini danger" data-x ${ref?'disabled title="Devise de référence"':''} aria-label="Supprimer la devise">✕</button></div>`};
function openParites(){$('parList').innerHTML=DEVISES.map(parRow).join('');devDirty=false}

$('parList').addEventListener('input',ev=>{devDirty=true;if(ev.target.classList.contains('dTaux')){const r=ev.target.closest('.parrow').querySelector('.dMaj');if(r)r.value=today}});
$('parList').addEventListener('click',ev=>{const b=ev.target.closest('[data-x]');if(b&&!b.disabled){retirerLigne(b.closest('.parrow'),'Devise',()=>{devDirty=true},true)}});
$('addDev').onclick=()=>{$('parList').insertAdjacentHTML('beforeend',parRow({code:'',nom:'',symbole:'',taux:'',maj:today}));devDirty=true;$('parList').lastElementChild.querySelector('.dCode').focus()};
$('saveDev').onclick=async()=>{
  const out=[];
  for(const r of $('parList').querySelectorAll('.parrow')){
    const code=r.querySelector('.dCode').value.trim().toUpperCase();
    if(!/^[A-Z]{3}$/.test(code)){$('parMsg').textContent='Code de devise : 3 lettres (USD, EUR, CNY…).';return}
    const taux=code==='XAF'?1:num(r.querySelector('.dTaux').value);
    if(!(taux>0)){$('parMsg').textContent=`Parité invalide pour ${code}.`;return}
    out.push({code,nom:r.querySelector('.dNom').value.trim()||code,symbole:r.querySelector('.dSym').value.trim()||code,taux,maj:(r.querySelector('.dMaj')||{}).value||''});
  }
  {const manque=TOUS.filter(c=>c.devise&&!out.some(d=>d.code===c.devise));   // devise d'un compte (04/12) : ne pas la retirer
   if(manque.length){$('parMsg').textContent=`${manque[0].devise} est la devise du compte « ${manque[0].nom} » : gardez-la dans les parités.`;return}}
  $('saveDev').disabled=true;
  try{await api.params({devises:out});devDirty=false;await charger();$('parMsg').textContent='Parités enregistrées.'}catch(e){$('parMsg').textContent=e.message}
  $('saveDev').disabled=false;
};
setDevises(null);

