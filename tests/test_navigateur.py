"""La vraie page dans Chrome sans interface : chargement des scripts dans l'ordre, puis passage par toutes les vues
(Mois, Année, Patrimoine, Statistiques, Mes biens, Engins, Maison) et tous les onglets de Données et réglages, en relevant toute
erreur JavaScript. Deux modes : ordinateur (serveur.py sur une copie, données de démo) et démo autonome (?demo).
Sauté si Chrome ou Node est absent."""
import json
import os
import re
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import unittest
import urllib.request

RACINE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
CHROME = next((c for c in ("google-chrome", "google-chrome-stable", "chromium", "chromium-browser") if shutil.which(c)), None)

# injecté en tête de la copie de index.html : relève les erreurs, puis parcourt les vues et écrit le bilan dans le titre
ESSAI = r"""<script>
delete window.EventSource;   // « un seul onglet » : connexion permanente qui empêche Chrome sans interface de finir
window.__err=[];addEventListener('error',e=>__err.push((e.filename||'').split('/').pop()+':'+e.lineno+' '+e.message));
addEventListener('unhandledrejection',e=>__err.push('promesse : '+(e.reason&&e.reason.message||e.reason)));
addEventListener('load',()=>setTimeout(async()=>{const vu=[],diag=[];
  const etat=q=>diag.push(q+' : '+JSON.stringify({ready:typeof ready!=='undefined'&&ready,ops:typeof all!=='undefined'?all.length:-1,biens:typeof BIENS!=='undefined'?BIENS.length:-1,foyers:typeof FOYERS!=='undefined'?FOYERS.length:-1,evts:typeof EVTS!=='undefined'?EVTS.length:-1,view}));const pause=()=>new Promise(r=>setTimeout(r,150));
  try{
    // machine lente : la démo (3 ans simulés) peut mettre plusieurs secondes à se générer ; on attend les données
    // (opérations, puis réglages : biens et foyers peuvent arriver après les opérations — vu sur GitHub le 28/11)
    /* Chrome sans interface tourne en temps VIRTUEL : il avance très vite pendant que la page attend des E/S réelles
       (IndexedDB, chargement de demo.js). Compter des pauses ne suffit donc pas sur une machine lente (GitHub, 28/11 :
       parcours fait avant l'arrivée des réglages de la démo). On attend l'annonce de la page : « daftar-donnees ». */
    const pret=()=>typeof ready!=='undefined'&&ready&&all.length&&BIENS.length&&FOYERS.length;
    etat('début');
    if(!pret())await new Promise(r=>{const f=()=>{if(pret()){document.removeEventListener('daftar-donnees',f);r()}};document.addEventListener('daftar-donnees',f)});
    etat('après attente');
    for(const [rub,vues] of [['aFin',['vMois','vAn','vPat','vStats']],['aBiens',['aVeh','aMai','bHub']]]){
      document.getElementById(rub).click();await pause();vu.push(rub);
      for(const v of vues){document.getElementById(v).click();await pause();vu.push(v)}}
    // Mes biens : un engin s'ouvre dans Engins ; « Modifier les biens » mène à Comptes et biens (pas de « Modifier » par carte)
    // (machine lente : attendre que les données, donc les biens, soient chargées)
    for(let i=0;i<60&&!(ready&&BIENS.length);i++)await pause();document.getElementById('bHub').click();await pause();
    // machine lente : un rendu tardif peut remplacer la page ; on réessaie quelques fois
    for(let k=0;k<20;k++){document.getElementById('bHub').click();await pause();const go=document.querySelector('#hubList [data-hv]');
      if(!go)continue;const id=go.dataset.hv;go.click();await pause();await pause();if(view==='vehicule'&&VEH().id===id){vu.push('hub');break}}
    document.getElementById('aBiens').click();await pause();
    // actions d'un bien (01/12) : PAS dans la liste de Mes biens ; dans sa fiche : « Modifier » (vue Maison) ouvre sa fiche
    // dans Comptes et biens ; « Vendre » (vue Engins) calcule reste et gain
    {document.getElementById('aBiens').click();await pause();if(!document.querySelector('#hubList [data-hmod],#hubList [data-hvend]'))vu.push('hubSansActions');
     document.getElementById('aMai').click();await pause();
     {const iv=document.querySelector('#maiActs [data-hinv]');if(iv){const id=iv.dataset.hinv;iv.click();await pause();if($('fNat').value==='investissement'&&$('fBien').value===id)vu.push('investir');resetForm()}
      document.getElementById('aBiens').click();await pause();document.getElementById('aMai').click();await pause()}
     const mb=document.querySelector('#maiActs [data-hmod]');
     if(mb){const id=mb.dataset.hmod;mb.click();await pause();await pause();
      const r=document.querySelector('#bienEdit .cbrow[data-id="'+id+'"]');if(view==='donnees'&&!document.getElementById('cbBox').hidden&&r&&r.classList.contains('edit'))vu.push('hubmod')}
     document.getElementById('aBiens').click();await pause();document.getElementById('aVeh').click();await pause();const vb=document.querySelector('#vehActs [data-hvend]');
     if(vb){vb.click();await pause();const c=etatBien(BIEN[vb.dataset.hvend]).cout;$('vPrix').value=String(c+100000);$('vMode').value='tranches';$('vPercu').value='60000';majVente();
       if(document.getElementById('dlgVente').open&&!document.getElementById('wVEch').hidden&&/Gain/.test($('vPV').textContent)&&$('vReste').value)vu.push('vente');
       document.getElementById('dlgVente').close()}
     // achat d'un bien (05/12) : une seule tranche par défaut (reste caché), en tranches : reste et échéance
     const ab=document.querySelector('#vehActs [data-achat],#hubList [data-achat]')||(()=>{const b=BIENS.find(x=>!x.vente&&!etatBien(x).achatNote);if(!b)return null;const t=document.createElement('button');t.dataset.achat=b.id;document.body.appendChild(t);return t})();
     if(ab){ab.click();await pause();const d=document.getElementById('dlgAchat');$('aPrix').value='500000';majAchatDlg();const une=$('wAReste').hidden;
       $('aMode').value='tranches';$('aPaye').value='200000';majAchatDlg();if(d.open&&une&&!$('wAEch').hidden&&/300/.test($('aReste').value))vu.push('achat');d.close()}}
    // Foyer : bouton à côté de la période ; il garde le mois (vue Mois) ou l'année (vue Année) ; un second appui revient
    document.getElementById('aFin').click();await pause();document.getElementById('vMois').click();await pause();
    document.getElementById('foyBtn').click();await pause();if(view==='foyer'&&foyMode==='mois')vu.push('foyMois');
    document.getElementById('foyBtn').click();await pause();document.getElementById('vAn').click();await pause();
    document.getElementById('foyBtn').click();await pause();if(view==='foyer'&&foyMode==='annee')vu.push('foyAn');
    if(document.querySelectorAll('#foyBody .foyhero .stat').length===4)vu.push('foyInd');
    // Foyer actif : Mois / Année gardent le Foyer, seule la période change
    document.getElementById('vMois').click();await pause();const fm=view==='foyer'&&foyMode==='mois';
    document.getElementById('vAn').click();await pause();if(fm&&view==='foyer'&&foyMode==='annee')vu.push('foyReste');
    document.getElementById('foyBtn').click();await pause();
    // tableau par mois (vue Année) : replié par défaut ; déplié, titres et première colonne figés
    {document.getElementById('vAn').click();await pause();const w=document.getElementById('yearTblWrap'),avant=w.hidden;
     document.getElementById('yearTblBtn').click();await pause();const th=document.querySelector('#yearTbl thead th'),td=document.querySelector('#yearTbl tbody td');
     if(avant&&!w.hidden&&th&&getComputedStyle(th).position==='sticky'&&td&&getComputedStyle(td).position==='sticky')vu.push('tableau');
     document.getElementById('yearTblBtn').click();await pause()}
    // balayage (téléphone) : vers la gauche = période suivante, vers la droite = précédente
    {document.getElementById('vMois').click();await pause();const m0=cur.y*12+cur.m,el=document.getElementById('resumePanel');
     const geste=async(x0,x1)=>{const T=x=>new Touch({identifier:1,target:el,clientX:x,clientY:300});
       el.dispatchEvent(new TouchEvent('touchstart',{touches:[T(x0)],changedTouches:[T(x0)],bubbles:true}));
       el.dispatchEvent(new TouchEvent('touchend',{touches:[],changedTouches:[T(x1)],bubbles:true}));await pause()};
     await geste(300,100);const m1=cur.y*12+cur.m;await geste(100,300);const m2=cur.y*12+cur.m;
     if(m1===m0+1&&m2===m0)vu.push('balayage')}
    // projet : « Investir » ouvre Une opération en investissement dans le bien du projet
    // projets (06/12) : plusieurs projets sur un bien ; « Investir » d'un projet le choisit dans Une opération ; sa carte (Mes
    // biens) montre ce qui reste à faire : une tâche ajoutée puis cochée (pas en démo : ses écritures n'y finissent pas en
    // temps virtuel) ; « Retour » ramène à Mes biens
    {const b=BIENS.find(x=>(x.projets||[]).length>=2);if(b){const p2=b.projets[1];depenseProjet(b.id,p2.id);await pause();
      if($('fNat').value==='investissement'&&$('fBien').value===b.id&&!$('wProjet').hidden&&$('fProjet').value===p2.id)vu.push('pjdep');resetForm();
      document.getElementById('aBiens').click();await pause();const c=document.querySelector(`#hubList [data-pj="b:${b.id}:${p2.id}"]`);
      if(c){c.click();await pause();const seule=!$('projetPanel').hidden&&$('biensHub').hidden,tache=()=>((BIEN[b.id].projets.find(p=>p.id===p2.id)||{}).taches||[]).find(x=>x.texte==='Acheter le portail');
        if(!MODE_DEMO){$('tTexte').value='Acheter le portail';$('tacheForm').requestSubmit()}for(let i=0;i<20&&!MODE_DEMO&&!tache();i++)await pause();const t=tache();
        const cb=t&&document.querySelector(`#projetCorps [data-tf="${t.id}"]`);if(cb){cb.click();for(let i=0;i<20&&!(tache()||{}).fait;i++)await pause()}
        const fait=!!(tache()||{}).fait;$('projetRetour').click();await pause();
        diag.push('projet : '+JSON.stringify({seule,ajout:!!t,fait,retour:!carteProjet,msg:(document.querySelector('#projetCorps .ptmsg')||{}).textContent}));
        if(seule&&(MODE_DEMO||(t&&fait))&&!carteProjet&&!$('biensHub').hidden)vu.push('projetCarte')}}}
    // rapport (28/12) : l'ouvrir ne fait pas sauter la page (titre à la même place) ; noter un reste « 1/3 » se lit 0,33 et ne fait pas
    // bouger le champ à l'écran
    {const k='b:villa:chambre';if(BIEN.villa){ouvrirProjet(k);await pause();const b=document.querySelector('#projetCorps [data-pjrap]');
      if(b){const tr=()=>[...document.querySelectorAll('#projetCorps h3.csous')].find(x=>x.textContent.includes('Rapport du projet'));
        tr().scrollIntoView({block:'center'});const y0=tr().getBoundingClientRect().top;b.click();await pause();const y1=tr().getBoundingClientRect().top;
        const i=document.querySelector('#rapForm [data-rk]');if(i){i.focus();const z0=i.getBoundingClientRect().top;i.value='1/3';i.dispatchEvent(new Event('input',{bubbles:true}));
          await pause();await pause();await pause();const z1=i.getBoundingClientRect().top,R=lireRapport($('rapForm')),v=Object.values(R.restes)[0];
          diag.push('rapport : '+JSON.stringify({y0,y1,z0,z1,v,info:i.closest('li').querySelector('.rkv').textContent}));
          if(Math.abs(y1-y0)<2&&Math.abs(z1-z0)<2&&v===0.33)vu.push('rapportStable')}
        const fe=document.querySelector('#projetCorps [data-rapfermer]');if(fe)fe.click();await pause()}}}
    // devis (24/12) : « Nouveau devis » propose type et prix d'après le libellé et l'historique ; « Réglé » note toutes les lignes
    // au journal du projet (écriture : mode ordinateur seulement)
    {const k='b:villa:chambre';if(BIEN.villa){ouvrirProjet(k);await pause();const n=document.querySelector('#projetCorps [data-devn]');
      if(n){n.click();await pause();const li=document.querySelector('#devForm .devl'),lib=li&&li.querySelector('.dlLib');
        if(lib){lib.value='ciment';lib.dispatchEvent(new Event('input',{bubbles:true}));const q=li.querySelector('.dlQ');q.value='10';q.dispatchEvent(new Event('input',{bubbles:true}));
          const ok=li.querySelector('.dlMat').value==='ciment'&&num(li.querySelector('.dlPU').value)>0&&num(li.querySelector('.dlT').textContent)>0;
          diag.push('devis : '+JSON.stringify({mat:li.querySelector('.dlMat').value,pu:li.querySelector('.dlPU').value,t:li.querySelector('.dlT').textContent}));if(ok)vu.push('devisPrix')}
        document.querySelector('#devForm [data-devano]').click();await pause()}
      const r=document.querySelector('#projetCorps [data-devr="toiture"]');
      if(r&&!MODE_DEMO){r.click();await pause();const f=$('devRegForm');if(f){f.requestSubmit();const notes=()=>all.filter(e=>e.devis==='toiture').length;
        for(let i=0;i<30&&!(notes()===3&&(BIEN.villa.projets.find(p=>p.id==='chambre').devis[0]||{}).regle);i++)await pause();
        diag.push('règlement : '+JSON.stringify({notes:notes(),msg:($('drMsg')||{}).textContent}));
        if(notes()===3&&all.filter(e=>e.devis==='toiture').every(e=>e.materiau&&e.quantite>0&&e.projet==='chambre')&&document.querySelector('#projetCorps .tagc.ok'))vu.push('devisRegle')}}
      carteProjet=null;render()}}
    // pour qui (26/12) : barre en tête des postes (Mois) ; vue Foyer, « À préciser » : un toucher règle « pour » (ordinateur)
    {$('aFin').click();await pause();
     // dernier mois bien rempli : le 1er du mois, le mois en cours est presque vide
     for(let i=0;i<60&&deps(monthItems(cur.y,cur.m)).length<20;i++)$('prev').click();await pause();
     if(document.querySelector('#bars [data-foyvue]')&&document.querySelector('#bars .bargrp'))vu.push('pourQui');
     view='foyer';foyMode='annee';render();await pause();if(document.querySelector('#foyBody .foymm'))vu.push('foyMoisParMois');
     const b=document.querySelector('#foyBody [data-prec][data-pp="aucun"]'),e=b&&all.find(x=>x.id===b.dataset.prec);
     if(b&&!MODE_DEMO){b.click();for(let i=0;i<20&&destDe(all.find(x=>x.id===e.id))!=='hors';i++)await pause();if(destDe(all.find(x=>x.id===e.id))==='hors')vu.push('preciser')}
     diag.push('préciser : '+JSON.stringify({e:!!e,b:!!b}));view='mois';cur={y:now.getFullYear(),m:now.getMonth()};render();await pause()}
    // repères de vidange : dans Engins, pour l'engin affiché
    document.getElementById('aVeh').click();await pause();document.getElementById('vidModif').click();await pause();
    if(!document.getElementById('vidPanel').hidden&&document.getElementById('sInt').value)vu.push('vidange');
    // réglages en listes : « Modifier » ouvre un élément, « Annuler » le referme
    document.getElementById('aDon').click();await pause();document.getElementById('tEvt').click();await pause();
    {const f=document.querySelectorAll('#evtList .fiche,#pjList .fiche');const m=f[0]&&f[0].querySelector('.fmod');
     if(f.length>=2&&m){m.click();await pause();const ouvert=document.querySelector('#evtList .fiche.edit');
       if(ouvert){ouvert.querySelector('.fno').click();await pause();if(!document.querySelector('#evtList .fiche.edit'))vu.push('fiches')}}}
    // historique d'un compte (04/12) : écran à part ; une opération s'y modifie (retour à l'historique) ; Retour → comptes
    {document.getElementById('aFin').click();await pause();document.getElementById('vPat').click();await pause();
     const h=document.querySelector('#comptesList [data-hist]');
     if(h){h.click();await pause();const courbe=!!document.querySelector('#cptHistResume .hcourbe path.hsolde'),ok=courbe&&!document.getElementById('cptHistPanel').hidden&&document.getElementById('comptesPanel').hidden&&document.querySelector('#cptHistList .item');
       const it=document.querySelector('#cptHistList .item .lib');if(ok&&it){it.click();await pause();const ed=view==='donnees'&&!!editId;
         document.getElementById('editCancel').click();await pause();await pause();
         const back=view==='patrimoine'&&carteCompte&&!document.getElementById('cptHistPanel').hidden;
         document.getElementById('cptHistRetour').click();await pause();await pause();
         diag.push('historique : '+JSON.stringify({ok:!!ok,ed,back,fin:!carteCompte}));
         if(ed&&back&&!carteCompte&&!document.getElementById('comptesPanel').hidden)vu.push('histCompte')}}}
    // bouton retour du téléphone (04/12) : il ferme d'abord un formulaire ouvert dans la page ; après la modification d'une
    // opération, il ne ramène plus au formulaire vide (l'étape d'édition est retirée de l'historique)
    // (pas en démo : le bouton retour y est neutralisé, seul « Quitter la démo » en sort)
    if(!MODE_DEMO){const bk=async()=>{history.back();await pause();await pause()};
     document.getElementById('aFin').click();await pause();document.getElementById('vPat').click();await pause();
     document.querySelector('#comptesList [data-rel]').click();await pause();const o1=!!releveOuvert;await bk();
     const r1=o1&&!releveOuvert&&view==='patrimoine';
     document.querySelector('#comptesList [data-hist]').click();await pause();document.querySelector('#cptHistList .item .lib').click();await pause();
     document.getElementById('editCancel').click();await pause();await pause();const r2=view==='patrimoine'&&!!carteCompte;await bk();
     const r3=view==='patrimoine'&&!carteCompte;
     diag.push('retour : '+JSON.stringify({r1,r2,r3}));if(r1&&r2&&r3)vu.push('retourTel')}
    // carburant (05/12) : litres = montant ÷ prix du litre de l'engin (700 F par défaut), tant qu'ils ne sont pas tapés
    {document.getElementById('aSaisir').click();await pause();const l=$('fLib');l.value='carburant';l.dispatchEvent(new Event('input'));await pause();
     $('fAmt').value=SAISIE_K?'14':'14000';$('fAmt').dispatchEvent(new Event('input'));await pause();
     const v=BIEN[$('fVeh').value]||VEH(),att=String(Math.round(14000/prixLitre(v)*100)/100).replace('.',',');
     diag.push('litres : '+JSON.stringify({q:$('fQty').value,att,cat:$('fCatV').value}));if(!$('wVeh').hidden&&$('fQty').value===att)vu.push('litres');resetForm()}
    // projet sans bien (04/12) : un événement de type Projet ; « + Dépense » d'un événement : dépense rattachée à l'événement
    {document.getElementById('aDon').click();await pause();document.getElementById('tEvt').click();await pause();
     document.getElementById('pjAddLibre').click();await pause();const r=[...document.querySelectorAll('#evtList .evrow')].pop();
     const ok1=r&&r.querySelector('.eType').value==='projet'&&r.querySelector('.eStat').value==='etude'&&r.classList.contains('edit');
     openEvt();await pause();const d=document.querySelector('#evtList [data-evdep]');
     if(d){const id=d.dataset.evdep;d.click();await pause();if(ok1&&$('fNat').value==='depense'&&$('fEvt').value===id&&!$('wEvt').hidden)vu.push('projetLibre');resetForm()}}
    document.getElementById('aDon').click();await pause();
    // menu ≡ : aucun panneau visible ; export Excel ouvert depuis le menu
    const S=document.getElementById('saisie');
    if(S.classList.contains('regmenu')&&tabs.every(([,p])=>getComputedStyle(document.getElementById(p)).display==='none'))vu.push('menu');
    document.getElementById('exportBtn').click();await pause();if(!document.getElementById('exportMenu').hidden)vu.push('export');
    document.getElementById('exportBtn').click();await pause();
    // mode jour / nuit : le bouton bascule, et revenir au mode du navigateur efface le choix
    const t0=sombre();document.getElementById('themeBtn').click();await pause();const t1=sombre();
    document.getElementById('themeBtn').click();await pause();if(t1!==t0&&sombre()===t0&&localStorage.getItem('daftar-theme')===null)vu.push('theme');
    for(const [t] of tabs){document.getElementById('aDon').click();await pause();document.getElementById(t).click();await pause();
      if(S.classList.contains('regpage')&&getComputedStyle(document.getElementById(tabs.find(x=>x[0]===t)[1])).display!=='none')vu.push(t)}
    document.getElementById('fDate').value='2024-01-15';document.getElementById('aSaisir').click();await pause();vu.push('aSaisir');
    // Saisir remet la date du jour (et non la dernière date saisie ou modifiée)
    if(document.getElementById('fDate').value===today)vu.push('dateJour');
    // ordinateur aussi : barre des rubriques en bas de l'écran
    if(getComputedStyle(document.querySelector('nav.apptabs')).position==='fixed')vu.push('barreBas');
    // champ « Pour » : Moi | Foyer 1… ; le foyer ouvre son menu : Tous (commun) ou des membres cochés
    if(FOYERS.length&&MEMBRES().length){const F=FOYERS[0],m=F.membres[0];
      document.getElementById('fLib').value='pain';document.getElementById('fLib').dispatchEvent(new Event('input'));await pause();
      // le foyer est déjà choisi (poste Foyer) : le toucher le décocherait ; le menu s'ouvre par son propre bouton
      if(foyerDe(pourEffectif())!==F.id){document.querySelector('#fPour [data-p="'+F.id+'"]').click();await pause()}
      if(document.getElementById('pourList').hidden){document.querySelector('#fPour .pourBtn').click();await pause()}
      const tous=JSON.stringify(pourEffectif())===JSON.stringify([F.id]);
      const c=document.querySelector('#fPour [data-m="'+m.id+'"]');c.checked=true;c.dispatchEvent(new Event('change',{bubbles:true}));await pause();
      if(tous&&JSON.stringify(pourEffectif())===JSON.stringify([m.id])&&!document.querySelector('#fPour [data-p="'+m.id+'"]'))vu.push('pour');
      // « Tous les enfants » : tous les enfants du foyer, parts égales
      const te=document.querySelector('#fPour [data-enfants]');if(te){te.checked=true;te.dispatchEvent(new Event('change',{bubbles:true}));await pause();
        const E=F.membres.filter(x=>x.role==='enfant').map(x=>x.id);if(JSON.stringify(pourEffectif())===JSON.stringify(E))vu.push('enfants')}
      // « Moi » (25/12) : plus de puce ; une case du menu du foyer, avec les membres ; toucher le foyer actif décoche tout
      const cm=document.querySelector('#fPour [data-moi]');if(cm&&!document.querySelector('#fPour [data-p="moi"]')){cm.checked=true;cm.dispatchEvent(new Event('change',{bubbles:true}));await pause();
        const m1=pourEffectif();const fb=document.querySelector('#fPour [data-p="'+F.id+'"]');fb.click();await pause();
        if(m1[0]==='moi'&&m1.length>1&&JSON.stringify(pourEffectif())==='["aucun"]'&&!document.querySelector('#fPour [aria-pressed="true"]'))vu.push('decoche')}
      resetForm();
      // dépense générale (voiture) : puces des foyers affichées, aucune cochée ; on peut cocher
      document.getElementById('fLib').value='lavage voiture';document.getElementById('fLib').dispatchEvent(new Event('input'));await pause();
      const bm=document.querySelector('#fPour [data-p="'+F.id+'"]');if(bm&&!document.querySelector('#fPour [aria-pressed="true"]')&&!document.querySelector('#fPour [data-p="moi"]')){bm.click();await pause();
        if(JSON.stringify(pourEffectif())===JSON.stringify([F.id]))vu.push('pourReplie')}resetForm()}
    // corbeille : une opération supprimée y va ; « Rétablir » la remet (même identifiant) ; « Annuler » aussi
    // (E/S réelles, serveur ou IndexedDB : on attend les promesses de la page, pas des pauses, qui filent en temps virtuel)
    // Mode ordinateur seulement (01/12) : dans la démo, chaque écriture réécrit les 3 ans simulés dans IndexedDB ; sur la
    // machine lente de GitHub, ces attentes réelles laissaient filer le temps virtuel jusqu'au bout du budget.
    if(!MODE_AUTONOME){const e=all.find(x=>x.date<=today),n0=all.length;
     await api.del(e.id);document.getElementById('aDon').click();await pause();document.getElementById('tSav').click();await renderCorbeille();
     const bouton=()=>[...document.querySelectorAll('#corbList [data-cr]')].find(x=>(CORBE[+x.dataset.cr]||{}).id===e.id);
     diag.push('corbeille : '+JSON.stringify({bouton:!!bouton(),n:all.length,n0,c:CORBE.length}));
     if(bouton()&&all.length===n0-1){await corbAgir(CORBE[+bouton().dataset.cr],'retablir');   // l'action du bouton, attendue (E/S réelles)
       if(all.some(x=>x.id===e.id)&&!CORBE.some(x=>x.id===e.id))vu.push('corbeille')}
     // retour en arrière : seul le dernier changement est affiché ; « Rétablir… » propose les types de réglages
     await api.params({budgets:{...budgets,alimentation:12345}});await renderHistorique();
     if(document.querySelectorAll('#histList .histrow').length===1&&document.getElementById('retBtn')){document.getElementById('retBtn').click();
       const c=document.querySelector('#retChoix input[value="budgets"]');
       if(document.getElementById('dlgRet').open&&c){c.click();if(!document.getElementById('retOk').disabled){await retablirSections({budgets:+c.dataset.i});document.getElementById('dlgRet').close();
         if(!budgets.alimentation||budgets.alimentation!==12345)vu.push('retablirType')}}}
     await api.del(e.id);await api.retablir(e);await pause();if(all.filter(x=>x.id===e.id).length===1&&all.length===n0)vu.push('annulerSup')}
    // prêts (02/12, carte 03/12) : toucher une ligne ouvre la CARTE (seule à l'écran, aucun champ ne prend le focus) ;
    // « Rembourser » : récapitulatif à confirmer, noté au nom de la personne ; « Retour » ramène au tableau
    const confirmer=async f=>{const p=noterRemboursement(f),recap=document.getElementById('dlgOp').open&&/Reste dû après/.test(document.getElementById('dlgResume').textContent);document.getElementById('dlgOk').click();await p;if(recap)vu.push('recap')};
    if(!MODE_AUTONOME){document.getElementById('aFin').click();await pause();document.getElementById('vPat').click();await pause();
     const tr=document.querySelector('#pretsList tr[data-ouvre]:not(.solde)');
     if(tr){const k=tr.dataset.ouvre,c=creances().find(x=>x.key===k);tr.click();await pause();const f=document.querySelector('#creditCorps .pretform');
      const seule=!document.getElementById('creditPanel').hidden&&document.getElementById('pretsPanel').hidden&&document.getElementById('resumePanel').hidden;
      diag.push('prêt : '+JSON.stringify({k,form:!!f,seule,focus:document.activeElement&&document.activeElement.id}));
      if(seule&&document.activeElement.tagName!=='INPUT'&&f&&f.querySelector('#prD').value===today&&cfa(f.querySelector('#prM').value)===c.reste){f.querySelector('#prM').value=String(Math.min(1000,c.reste));const n=all.length;
        await confirmer(f);const x=all[all.length-1],c2=creances().find(y=>y.key===k);
        if(all.length===n+1&&x.date===today&&normTxt(x.personne||'')===k&&c2.reste===c.reste-Math.min(1000,c.reste)&&!document.getElementById('creditPanel').hidden)vu.push('remboursement');
        await api.del(x.id)}
      document.getElementById('creditRetour').click();await pause();await pause();if(!carteCredit&&!document.getElementById('pretsPanel').hidden)vu.push('carteRetour');render()}
     // en cours d'abord, du plus récent au plus ancien ; les soldés dans l'historique replié
     const rows=[...document.querySelectorAll('#pretsList > .pretstbl tr[data-ouvre]')].map(r=>creances().find(x=>x.key===r.dataset.ouvre));
     if(rows.length&&rows.every((c,i)=>c.reste>0&&(!i||rows[i-1].dernier>=c.dernier))&&!document.querySelector('#pretsList > .pretstbl tr.solde'))vu.push('pretsOrdre')}
    // dettes (02/12) : achat à crédit inscrit (aucun compte ne bouge, patrimoine net en moins) ; « Payer » note une DÉPENSE
    // liée à la dette ; réglée : étiquette « Réglée » dans la carte et au journal, ligne dans l'historique
    if(!MODE_AUTONOME){const P0=patrimoine(),s0=etatCompte(CPT.especes).solde;
     const d=await api.add({date:today,montant:150000,libelle:'frigo à crédit',nature:'dette',personne:'Boutique Essai',categorie:'alimentation',compte:'especes',cree:new Date().toISOString()});
     render();await pause();const P1=patrimoine(),s1=etatCompte(CPT.especes).solde;
     const tr=document.querySelector('#dettesList tr[data-ouvre="'+d.id+'"]');
     diag.push('dette : '+JSON.stringify({net:P0.net-P1.net,det:P1.det,solde:s1-s0,ligne:!!tr}));
     if(tr&&P0.net-P1.net===150000&&s1===s0){tr.click();await pause();const f=document.querySelector('#creditCorps .pretform');
       if(f&&f.querySelector('#prP')&&f.querySelector('#prP').value==='alimentation'&&cfa(f.querySelector('#prM').value)===150000){await confirmer(f);
         const x=all[all.length-1],P2=patrimoine();
         const tag=/Réglée/.test(document.getElementById('creditCorps').textContent);
         document.getElementById('creditRetour').click();await pause();await pause();
         if(x.nature==='depense'&&x.dette===d.id&&x.categorie==='alimentation'&&P2.det===P0.det&&tag&&document.querySelector('#dettesList .pretshist tr.solde'))vu.push('dette');
         await api.del(x.id)}}
     await api.del(d.id);render()}
    // journal (02/12) : « Rembourser » sur la ligne d'un prêt encore dû ouvre sa carte
    if(!MODE_AUTONOME){const p=all.find(e=>e.nature==='pret'&&(creances().find(c=>c.key===normTxt(e.personne))||{}).reste>0&&PRET_RESTE[e.id]>0);
     if(p){filtre='p:'+normTxt(p.personne);view='annee';cur.y=+p.date.slice(0,4);render();await pause();const b=document.querySelector('#list [data-credit]');
      diag.push('journal : '+JSON.stringify({bouton:!!b}));
      if(b){b.click();await pause();if(view==='patrimoine'&&carteCredit&&document.querySelector('#creditCorps .pretform'))vu.push('journalCredit');
        document.getElementById('creditRetour').click();await pause();await pause()}
      filtre='';view='mois';render()}}
    // programmées (30/12) : « Plus tard » › « Dans 2 jours » dans le bandeau ; il disparaît, l'onglet Programmées compte les
    // échéances remises et « Confirmer maintenant » les rouvre ; dans la fenêtre, seules les cochées sont remises
    if(!MODE_AUTONOME){const $i=i=>document.getElementById(i),n=aConfirmer().length,att=async f=>{for(let i=0;i<40&&!f();i++)await pause()};
     $i('progJours').value='2';$i('progTard').click();const choix=$i('progBandeau').hidden;await att(()=>PROGS.some(p=>p.reports.length));await pause();
     const cache=$i('progBandeau').hidden&&PROGS.some(p=>p.reports.some(r=>r.jusqua===addJ(today,2))),compte=!$i('progRemises').hidden;
     $i('progRemisesVoir').click();await pause();const ouvert=$i('dlgProg').open&&progListe.length===n;
     $i('dlgProgList').querySelectorAll('[data-i]').forEach((c,i)=>{c.checked=i===0});$i('dlgProgJours').value='3';$i('dlgProgTard').click();
     await att(()=>!$i('dlgProg').open);const trois=PROGS.flatMap(p=>p.reports).filter(r=>r.jusqua===addJ(today,3)).length;
     diag.push('plus tard : '+JSON.stringify({n,choix,cache,compte,ouvert,trois}));
     if(n&&choix&&cache&&compte&&ouvert&&trois===1)vu.push('plusTard')}
    // somme en suspens (31/12) : débitée, puis rendue en deux fois par la fenêtre ; les entrées et les sorties ne bougent pas
    if(!MODE_AUTONOME){const $i=i=>document.getElementById(i),att=async f=>{for(let i=0;i<40&&!f();i++)await pause()},cpt=MES()[0].id,bil=()=>{const f=flux(all);return [f.dep,f.ent,f.net].join()};
     const s0=etatCompte(CPT[cpt]).solde,n0=patrimoine().net,b0=bil(),x=await api.add(docOp({date:today,montant:9000,libelle:'retrait non servi',nature:'suspens',compte:cpt,cree:new Date().toISOString()}));
     view='patrimoine';render();await pause();const baisse=etatCompte(CPT[cpt]).solde===s0-9000&&patrimoine().net===n0&&!$i('suspPanel').hidden;
     const reg=async m=>{$i('suspList').querySelector(`[data-reg="${x.id}"]`).click();await pause();$i('rgM').value=versSaisie(m);$i('regForm').querySelector('[type=submit]').click();await att(()=>!$i('dlgReg').open)};
     await reg(4000);const partiel=suspensions().find(s=>s.id===x.id).reste===5000;await reg(5000);
     const fini=suspensions().find(s=>s.id===x.id).reste===0&&etatCompte(CPT[cpt]).solde===s0&&bil()===b0;
     diag.push('suspens : '+JSON.stringify({baisse,partiel,fini}));if(baisse&&partiel&&fini)vu.push('suspens')}
    // libellés (31/12) : le choix du poste n'est rempli qu'en touchant « Modifier », avec le poste actuel sélectionné
    {renderLibs();const b=document.querySelector('#libTbl [data-libmod]'),s=b&&b.closest('td').querySelector('select'),vide=s&&!s.options.length;if(b)b.click();
     if(vide&&!s.hidden&&s.options.length>=CATS.length&&s.value===s.dataset.poste)vu.push('libelles')}
    // logo : retour à l'accueil (Mes finances, vue Mois)
    document.getElementById('aVeh').click();await pause();document.getElementById('logoAccueil').click();await pause();
    if(view==='mois'&&vueFin==='mois')vu.push('logoAccueil');
    const ok=typeof ready!=='undefined'&&ready&&all.length>0;
    etat('fin');document.title='BILAN '+JSON.stringify({ok,n:all.length,vu,err:__err,diag})}
  catch(e){document.title='BILAN '+JSON.stringify({ok:false,exception:e.message,vu,err:__err})}},1500));
</script>
"""


def port_libre():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


@unittest.skipUnless(CHROME and shutil.which("node"), "Chrome ou Node absent")
class Navigateur(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.dossier = tempfile.mkdtemp(prefix="daftar-nav-")
        shutil.copy(os.path.join(RACINE, "serveur.py"), cls.dossier)
        shutil.copytree(os.path.join(RACINE, "app"), os.path.join(cls.dossier, "app"))
        page = os.path.join(cls.dossier, "app", "index.html")
        with open(page, encoding="utf-8") as f:
            html = f.read()
        with open(page, "w", encoding="utf-8") as f:
            f.write(html.replace("<head>\n", "<head>\n" + ESSAI, 1))
        # carnet de démo (graine fixe) comme données de l'ordinateur, à la date du jour (figé au 25/11, le mois et l'année en
        # cours devenaient vides et le parcours échouait le 01/01)
        demo = subprocess.run(["node", os.path.join(RACINE, "tests", "moteur_node.js")], input=json.dumps({"demo": time.strftime("%Y-%m-%d")}),
                              capture_output=True, text=True, check=True).stdout
        demo = json.loads(demo)["demo"]
        # les deux dernières échéances programmées retirées : il y a toujours deux opérations à confirmer (étape plusTard)
        faites = sorted((o for o in demo["operations"] if o.get("prog")), key=lambda o: o["prog_date"])[-2:]
        demo["operations"] = [o for o in demo["operations"] if o not in faites]
        os.makedirs(os.path.join(cls.dossier, "donnees"))
        with open(os.path.join(cls.dossier, "donnees", "carnet.json"), "w", encoding="utf-8") as f:
            json.dump(demo, f)
        cls.port = port_libre()
        cls.proc = subprocess.Popen([sys.executable, os.path.join(cls.dossier, "serveur.py"), "--sans-navigateur", "--port", str(cls.port)],
                                    stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, env=dict(os.environ, HOME=cls.dossier))
        for _ in range(100):
            try:
                urllib.request.urlopen("http://127.0.0.1:%d/api/info" % cls.port, timeout=1)
                break
            except OSError:
                time.sleep(.1)

    @classmethod
    def tearDownClass(cls):
        cls.proc.terminate()
        cls.proc.wait(5)
        shutil.rmtree(cls.dossier, ignore_errors=True)

    def bilan(self, chemin):
        # machine lente de GitHub (1.4.27 et 1.4.28, mode démo) : le temps virtuel de Chrome filait parfois jusqu'au bout du
        # budget avant la fin du parcours (attente d'E/S réelles), alors qu'il passait au lancement suivant. On réessaie
        # deux fois une page qui n'a pas terminé ; une vraie erreur (erreur JS, étape manquante) échoue toujours.
        for essai in range(3):
            m, sortie = self._parcours(chemin)
            if m:
                break
        self.assertIsNotNone(m, "la page n'a pas terminé le parcours (titre : %r)" % re.findall(r"<title>(.*?)</title>", sortie)[:1])
        return json.loads(m.group(1).replace("&amp;", "&").replace("&lt;", "<").replace("&gt;", ">").replace("&quot;", '"'))

    def _parcours(self, chemin):
        profil = tempfile.mkdtemp(prefix="daftar-chrome-")
        # budget de temps VIRTUEL large (01/12) : pendant une écriture IndexedDB de toute la démo (corbeille), les minuteries
        # de la page le font filer bien plus vite que le temps réel ; la page finit en quelques secondes réelles
        try:
            sortie = subprocess.run([CHROME, "--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check",
                                     "--user-data-dir=" + profil, "--window-size=1200,900", "--virtual-time-budget=600000", "--dump-dom",
                                     "http://localhost:%d/%s" % (self.port, chemin)], capture_output=True, text=True, timeout=400).stdout
        finally:
            shutil.rmtree(profil, ignore_errors=True)
        return re.search(r"<title>BILAN (.*?)</title>", sortie, re.S), sortie

    def verifier(self, b, autonome=False):
        self.assertEqual(b.get("err"), [], "erreurs JavaScript : %r" % b.get("err"))
        self.assertTrue(b.get("ok"), "données non chargées : %r" % b)
        self.assertIn("vStats", b["vu"])
        self.assertIn("aSaisir", b["vu"])
        self.assertIn("logoAccueil", b["vu"], "le logo ne ramène pas à l'accueil")
        b_diag = b.get("diag")
        if not autonome:   # corbeille et retour par type : mode ordinateur seulement (voir le parcours)
            for etape in ("corbeille", "annulerSup", "retablirType", "remboursement", "pretsOrdre", "dette", "recap", "journalCredit", "carteRetour", "retourTel", "devisRegle", "preciser", "plusTard", "suspens"):
                self.assertIn(etape, b["vu"], "étape manquante : %s ; état de la page : %r" % (etape, b.get("diag")))
        for etape in ("pourQui", "foyMoisParMois", "hubSansActions", "vente", "achat", "investir", "menu", "export", "theme", "tOne", "tSav", "bHub", "hub", "hubmod", "vidange", "fiches", "tRev", "foyMois", "foyAn", "balayage", "tFoy", "pour", "pourReplie", "foyReste", "enfants", "pjdep", "foyInd", "tableau", "decoche", "dateJour", "barreBas", "projetLibre", "projetCarte", "rapportStable", "devisPrix", "histCompte", "litres", "libelles"):
            self.assertIn(etape, b["vu"], "étape manquante : %s ; état de la page : %r" % (etape, b_diag))

    def test_ordinateur(self):
        self.verifier(self.bilan("index.html"))

    def test_demo(self):
        self.verifier(self.bilan("index.html?demo"), autonome=True)


if __name__ == "__main__":
    unittest.main()
