/* Daftar — moteur local (version autonome : téléphone ou navigateur seul, sans ordinateur).
   Portage fidèle des règles de serveur.py : validation des opérations (nettoyer), réglages (postes, budgets,
   comptes, biens, parités), reclassement, repère de vidange automatique, carnet vide de départ.
   TOUTE MODIFICATION DES RÈGLES DANS serveur.py DOIT ÊTRE REPORTÉE ICI (et inversement). */
(function () {
  'use strict';
  /* règles métier communes avec serveur.py (11/12) : app/regles.js, chargé AVANT ce fichier (page, tests) */
  const R = (typeof self !== 'undefined' ? self : globalThis).DAFTAR_REGLES;
  if (!R) throw new Error('app/regles.js doit être chargé avant app/moteur.js');
  const POSTES_DEFAUT = R.postes_defaut;
  const COMPTES_DEFAUT = R.comptes_defaut;
  // courant / exceptionnel : types de revenus et d'événements (app/regles.js, communs avec serveur.py)
  const REVENUS_DEFAUT = R.revenus_defaut;
  const TYPES_EVENEMENT = R.types_evenement;
  // cession : vente d'un bien (01/12) ; dette / paiement : ce que vous devez et le remboursement d'un emprunt (02/12)
  // perte, suspens, regularisation (31/12) : voir serveur.py
  const NATURES = R.natures;
  const MOTIFS_PERTE = R.motifs_perte.map(m => m[0]);
  const RE_ID_DETTE = /^[A-Za-z0-9_-]{1,40}$/;
  const STATUTS_PROJET = R.statuts_projet;   // projets et événements (04/12), comme serveur.py
  const RE_DOC_ID = /^[0-9a-f]{16}$/, RE_GPS = /^(-?\d{1,2}(?:\.\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:\.\d+)?)$/;
  const TYPES_COMPTE = R.types_compte;   // tiers : compte géré pour quelqu'un d'autre
  const TYPES_BIEN = R.types_bien;
  const CAT_VEHICULE = R.cat_vehicule;   // outils : 09/12
  const CAT_MAISON = R.cat_maison;
  const MOTS_CAT_MAISON = R.mots_cat_maison;
  const MATERIAUX = Object.fromEntries(R.materiaux.map(m => [m.id, m]));   // 22/12
  const UNITES_MATERIAU = R.unites_materiau.map(u => u[0]);
  const RE_ID = /^[a-z0-9_-]{1,40}$/, RE_COULEUR = /^#[0-9a-fA-F]{6}$/, RE_DATE = /^\d{4}-\d{2}-\d{2}$/, RE_MOIS = /^\d{4}-(0[1-9]|1[0-2])$/, RE_DEVISE = /^[A-Z]{3}$/;
  const copie = x => JSON.parse(JSON.stringify(x));
  const erreur = m => { throw new Error(m); };
  const horodatage = () => new Date().toISOString();
  const texte = (v, n) => String(v == null ? '' : v).split(/\s+/).filter(Boolean).join(' ').slice(0, n);
  const ids = (d, cle) => new Set(((d.parametres || {})[cle] || []).map(x => x.id));
  // « Pour » d'une dépense (2026-11-27) : {id: 'foyer' | 'membre'} des foyers et de leurs membres (même règle que serveur.py)
  const idsPour = d => { const out = {moi: 'moi', aucun: 'aucun'}; for (const f of (d.parametres || {}).foyers || []) { out[f.id] = 'foyer'; for (const m of f.membres || []) out[m.id] = 'membre'; } return out; };
  const idsPostes = d => { const s = ids(d, 'postes'); return s.size ? s : new Set(POSTES_DEFAUT.map(x => x.id)); };
  const biens = d => (d.parametres || {}).biens || [];
  const idsRevenus = d => { const s = ids(d, 'revenus'); return s.size ? s : new Set(REVENUS_DEFAUT.map(x => x.id)); };
  const idsMaisons = d => biens(d).filter(b => b.maison).map(b => b.id);
  const idsVehicules = d => biens(d).filter(b => b.vehicule).map(b => b.id);

  function montantPositif(v, quoi = 'Montant', zero = false) {
    const m = typeof v === 'number' ? v : (v === '' || v == null ? NaN : Number(v));
    if (Number.isNaN(m)) erreur(`${quoi} invalide.`);   // illisible (serveur.py : float() échoue)
    if (!Number.isFinite(m) || m < 0 || (m === 0 && !zero)) erreur(`${quoi} invalide : il doit être positif.`);
    return Number.isInteger(m) ? m : Math.round(m * 100) / 100;
  }
  // corbeille (même règle que serveur.py) : délai réglable, parametres.corbeille_jours (1 à 365), 30 par défaut
  const DELAI_CORBEILLE = R.delai_corbeille, JOURS_CORBEILLE_MAX = R.jours_corbeille_max;
  function delaiCorbeille(d) {
    const j = (d.parametres || {}).corbeille_jours;
    return Number.isInteger(j) && j >= 1 && j <= JOURS_CORBEILLE_MAX ? j : DELAI_CORBEILLE;
  }
  // opération supprimée : gardée entière dans d.corbeille (supprimee = horodatage), effacée à la fin du délai ou à la demande
  function mettreALaCorbeille(d, op, quand) {
    d.corbeille = (d.corbeille || []).filter(x => x.id !== op.id).concat([Object.assign(copie(op), {supprimee: quand || horodatage()})]);
  }
  function horsCorbeille(d, id) { if ((d.corbeille || []).some(x => x.id === id)) d.corbeille = d.corbeille.filter(x => x.id !== id); }
  function purgerCorbeille(d, aujourdhui) {
    const jour = aujourdhui || new Date().toISOString().slice(0, 10), prm = d.parametres || {}, delai = delaiCorbeille(d);
    const perime = q => { const t = Date.parse(String(q || '').slice(0, 10)); return RE_DATE.test(String(q || '').slice(0, 10)) && Number.isFinite(t) && Math.round((Date.parse(jour) - t) / 864e5) > delai; };
    const corb = d.corbeille || [], gardeC = corb.filter(x => !perime(x.supprimee)), modifie = gardeC.length !== corb.length;
    if (modifie) d.corbeille = gardeC;
    const perimes = new Set((prm.comptes || []).filter(c => c.supprime && perime(c.supprime)).map(c => c.id));
    if (!perimes.size) return modifie;
    d.supprimees = d.supprimees || [];
    d.operations = (d.operations || []).filter(o => {
      if (perimes.has(o.compte) || perimes.has(o.vers)) { d.supprimees = d.supprimees.filter(t => t.id !== o.id).concat([marquer(d, {id: o.id})]); return false; }
      return true;
    });
    prm.comptes = (prm.comptes || []).filter(c => !perimes.has(c.id));
    prm.programmees = (prm.programmees || []).filter(p => !perimes.has(p.compte));
    marquerParametres(d);
    return true;
  }
  const etatCorbeille = d => ({jours: delaiCorbeille(d), operations: copie(d.corbeille || []).sort((a, b) => String(b.supprimee || '') < String(a.supprimee || '') ? -1 : String(b.supprimee || '') > String(a.supprimee || '') ? 1 : 0)});
  const resumeHistorique = d => (d.historique || []).map((e, i, h) => {
    const avant = e.parametres || {}, apres = i + 1 < h.length ? h[i + 1].parametres || {} : d.parametres || {};
    return {date: e.date, resume: e.resume, n: Object.keys(e.ops || {}).length,
            sections: SECTIONS_REGLAGES.filter(k => !egal(k in avant ? avant[k] : null, k in apres ? apres[k] : null))};
  });
  // « Versé au compte de » retiré (même règle que convertir_versements_tiers dans serveur.py) : une ancienne dépense liée
  // garde sa dépense, et un revenu du même montant entre sur le compte du tiers. nouvelId : identifiant des revenus créés.
  function convertirVersementsTiers(d, nouvelId) {
    const tiers = idsTiers(d); let n = 0;
    for (const o of (d.operations || []).slice()) {
      if (!('tiers' in o)) continue;
      const t = o.tiers; delete o.tiers;
      if (o.nature === 'depense' && tiers.has(t) && t !== o.compte)
        d.operations.push(marquer(d, {id: nouvelId ? nouvelId() : 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
          date: o.date, montant: o.montant, libelle: o.libelle, nature: 'revenu', compte: t, cat_revenu: 'autre', cree: o.cree || horodatage()}));
      marquer(d, o); n++;
    }
    return n;
  }
  function corbeille(d, corps, aujourdhui) {
    if (!corps || typeof corps !== 'object' || Array.isArray(corps)) erreur('Corps de requête invalide.');
    const action = corps.action, corb = d.corbeille || [];
    if (action === 'delai') {
      const j = corps.jours;
      if (typeof j !== 'number' || !Number.isInteger(j) || j < 1 || j > JOURS_CORBEILLE_MAX) erreur(`Le délai de la corbeille va de 1 à ${JOURS_CORBEILLE_MAX} jours.`);
      (d.parametres = d.parametres || {}).corbeille_jours = j;
      marquerParametres(d);
      purgerCorbeille(d, aujourdhui);
      return {jours: j};
    }
    if (action === 'vider') { d.corbeille = []; return {effacees: corb.length}; }
    if (action !== 'retablir' && action !== 'effacer') erreur('Action de corbeille inconnue.');
    if (!Array.isArray(corps.ids) || !corps.ids.length) erreur('Aucune opération désignée.');
    const ids = new Set(corps.ids.map(String)), choisies = corb.filter(x => ids.has(x.id));
    if (choisies.length !== ids.size) erreur('Opération introuvable dans la corbeille (déjà effacée ?).');
    d.corbeille = corb.filter(x => !ids.has(x.id));
    if (action === 'effacer') return {effacees: choisies.length};
    const presents = new Set((d.operations || []).map(o => o.id)), retablies = [];
    for (const x of choisies) {
      if (presents.has(x.id)) continue;
      const o = copie(x); delete o.supprimee; marquer(d, o);
      (d.operations = d.operations || []).push(o); retablies.push(o);
    }
    d.supprimees = (d.supprimees || []).filter(t => !ids.has(t.id));
    return {retablies};
  }
  function montantSigne(v, quoi = 'Solde') {   // solde noté : peut être négatif
    const m = typeof v === 'number' ? v : (v === '' || v == null ? NaN : Number(v));
    if (!Number.isFinite(m)) erreur(`${quoi} invalide.`);
    return Number.isInteger(m) ? m : Math.round(m * 100) / 100;
  }
  const idsTiers = d => new Set(((d.parametres || {}).comptes || []).filter(c => c.type === 'tiers').map(c => c.id));
  function devinerCatMaison(libelle) {
    const lib = String(libelle || '').toLowerCase();
    for (const [cat, mots] of MOTS_CAT_MAISON) if (mots.some(m => lib.includes(m))) return cat;
    return 'autre';
  }
  function marquer(d, o, maj) { d.rev = (+d.rev || 0) + 1; o.rev = d.rev; o.maj = maj || horodatage(); return o; }
  function marquerParametres(d) { d.rev = (+d.rev || 0) + 1; (d.parametres = d.parametres || {}).rev = d.rev; }

  function vide() {
    return {version: 5, rev: 1, operations: [], supprimees: [],
            parametres: {rev: 1, budgets: {}, postes: copie(POSTES_DEFAUT), comptes: copie(COMPTES_DEFAUT), biens: []}};
  }

  function nettoyer(doc, d) {
    if (!doc || typeof doc !== 'object') erreur('Corps de requête invalide.');
    const date = String(doc.date || '');
    if (!RE_DATE.test(date)) erreur('Date invalide (format attendu AAAA-MM-JJ).');
    const montant = montantPositif(doc.montant);
    const libelle = texte(doc.libelle, 200);
    if (!libelle) erreur('Le libellé est obligatoire.');
    const nature = doc.nature || 'depense';
    if (!NATURES.includes(nature)) erreur("Nature d'opération inconnue : " + nature);
    let comptes = ids(d, 'comptes'); if (!comptes.size) comptes = new Set(['especes']);
    const compte = doc.compte || 'especes';
    if (!comptes.has(compte)) erreur('Compte inconnu : ' + compte);
    const out = {date, montant, libelle, nature, compte};
    for (const [k, quoi] of [['montant_devise', 'Montant en devise'], ['montant_vers', 'Montant reçu en devise']])   // compte en devise (04/12)
      if (![undefined, null, '', 0].includes(doc[k]) && (k === 'montant_devise' || nature === 'virement')) out[k] = montantPositif(doc[k], quoi);
    if (nature === 'depense') out.categorie = idsPostes(d).has(doc.categorie) ? doc.categorie : 'autre';
    else if (nature === 'virement') {
      if (!comptes.has(doc.vers)) erreur('Compte de destination du virement inconnu : ' + doc.vers);
      if (doc.vers === compte) erreur("Un virement doit aller d'un compte à un autre.");
      out.vers = doc.vers;
    } else if (nature === 'pret' || nature === 'remboursement') {
      const personne = texte(doc.personne, 60);
      if (!personne) erreur('Indiquez la personne concernée par le prêt.');
      out.personne = personne;
      const ech = String(doc.echeance || '');
      if (nature === 'pret' && ech) { if (!RE_DATE.test(ech)) erreur('Échéance invalide (format attendu AAAA-MM-JJ).'); out.echeance = ech; }
    } else if (nature === 'dette') {   // même règle que serveur.py
      const personne = texte(doc.personne, 60);
      if (!personne) erreur('Indiquez à qui vous devez (personne ou entité).');
      out.personne = personne;
      const ech = String(doc.echeance || '');
      if (ech) { if (!RE_DATE.test(ech)) erreur('Échéance invalide (format attendu AAAA-MM-JJ).'); out.echeance = ech; }
      if (doc.recu === true) out.recu = true;
      else if (idsPostes(d).has(doc.categorie)) out.categorie = doc.categorie;
    } else if (nature === 'investissement' && [undefined, null, ''].includes(doc.bien) && doc.evenement) {
      // investissement d'un projet sans bien (28/12, même règle que serveur.py)
      if (!ids(d, 'evenements').has(doc.evenement)) erreur('Projet inconnu : ' + doc.evenement);
    } else if (nature === 'investissement' || nature === 'cession') {
      if (!ids(d, 'biens').has(doc.bien)) erreur(nature === 'investissement' ? "Choisissez le bien ou le projet concerné par l'investissement." : 'Choisissez le bien vendu.');
      out.bien = doc.bien;
      if (doc.achat === true && nature === 'investissement') out.achat = true;   // achat du bien lui-même (même règle que serveur.py)
      else if (nature === 'investissement' && ![undefined, null, ''].includes(doc.projet)) {
        // projet du bien (06/12, même règle que serveur.py) : sans projet, l'investissement ne compte pour aucun projet (07/12)
        const b = ((d.parametres || {}).biens || []).find(x => x.id === out.bien) || {};
        if (!projetsDe(b).map(p => p.id).includes(doc.projet)) erreur('Projet inconnu pour ce bien : ' + doc.projet);
        out.projet = doc.projet;
        if (![undefined, null, ''].includes(doc.contrat)) {
          // paiement d'un contrat du projet (07/12, même règle que serveur.py)
          const pj = projetsDe(b).find(p => p.id === doc.projet);
          if (!(pj.contrats || []).filter(c => c && typeof c === 'object').map(c => c.id).includes(doc.contrat)) erreur('Contrat inconnu pour ce projet : ' + doc.contrat);
          out.contrat = doc.contrat;
        }
        if (![undefined, null, ''].includes(doc.devis)) {
          // achat réglé d'après un devis du projet (24/12, même règle que serveur.py)
          const pj = projetsDe(b).find(p => p.id === doc.projet);
          if (!(pj.devis || []).filter(v => v && typeof v === 'object').map(v => v.id).includes(doc.devis)) erreur('Devis inconnu pour ce projet : ' + doc.devis);
          out.devis = doc.devis;
        }
      }
    }
    if ((nature === 'depense' || nature === 'paiement') && ![undefined, null, ''].includes(doc.dette)) {
      if (!RE_ID_DETTE.test(String(doc.dette))) erreur('Dette inconnue : ' + doc.dette);
      out.dette = String(doc.dette);
    } else if (nature === 'paiement') erreur('Choisissez la dette remboursée.');
    if (nature === 'perte') out.motif = MOTIFS_PERTE.includes(doc.motif) ? doc.motif : 'autre';   // 31/12, même règle que serveur.py
    if ((nature === 'suspens' || nature === 'regularisation') && doc.attendu === true) out.attendu = true;
    if (['depense', 'virement', 'perte', 'revenu', 'regularisation'].includes(nature) && ![undefined, null, ''].includes(doc.suspens)) {
      if (!RE_ID_DETTE.test(String(doc.suspens))) erreur('Somme en suspens inconnue : ' + doc.suspens);
      out.suspens = String(doc.suspens);
    } else if (nature === 'regularisation') erreur('Choisissez la somme en suspens à régulariser.');
    if (nature === 'revenu') {
      out.cat_revenu = idsRevenus(d).has(doc.cat_revenu) ? doc.cat_revenu : 'autre';
      if (![undefined, null, '', 0].includes(doc.ponctuel)) {
        // « dont ponctuel » : part exceptionnelle d'un revenu courant reçu en un seul virement (même règle que serveur.py)
        const part = montantPositif(doc.ponctuel, 'Part ponctuelle');
        if (part >= montant) erreur('La part ponctuelle doit être inférieure au montant.');
        out.ponctuel = part;
        out.cat_ponctuel = idsRevenus(d).has(doc.cat_ponctuel) ? doc.cat_ponctuel : 'autre';
      }
      const mois = String(doc.mois || '');
      if (mois) {   // mois concerné (prime de novembre versée en décembre ; même règle que serveur.py)
        if (!RE_MOIS.test(mois)) erreur('Mois concerné invalide (format attendu AAAA-MM).');
        const ecart = (+mois.slice(0, 4) - +date.slice(0, 4)) * 12 + +mois.slice(5, 7) - +date.slice(5, 7);
        if (Math.abs(ecart) > 12) erreur('Mois concerné trop éloigné de la date (12 mois au plus).');
        if (ecart) out.mois = mois;
      }
    }
    if (nature === 'depense' && doc.pour && (!Array.isArray(doc.pour) || doc.pour.length)) {
      // pour qui : un foyer (dépense commune) OU un ou plusieurs membres (part égale de chacun)
      const pour = Array.isArray(doc.pour) ? doc.pour : [doc.pour], connus = idsPour(d), vus = [];
      for (const p of pour) { if (!(p in connus)) erreur('Membre du foyer inconnu : ' + p); if (!vus.includes(p)) vus.push(p); }
      // « moi » peut aller avec des membres (25/12 : Moi, chef de famille, se coche parmi les membres d'un foyer)
      if (vus.length > 1 && vus.some(p => ['foyer', 'aucun'].includes(connus[p]))) erreur('Une dépense commune au foyer ou faite ailleurs ne vise pas en plus un membre.');
      out.pour = vus;
    }
    if ((nature === 'depense' || nature === 'revenu' || nature === 'investissement') && doc.evenement) {
      if (!ids(d, 'evenements').has(doc.evenement)) erreur('Événement inconnu : ' + doc.evenement);
      out.evenement = doc.evenement;
    }
    if (doc.prog && ids(d, 'programmees').has(doc.prog) && RE_DATE.test(String(doc.prog_date || ''))) { out.prog = doc.prog; out.prog_date = doc.prog_date; }
    if (nature === 'investissement' && idsMaisons(d).includes(out.bien)) {
      out.cat_maison = CAT_MAISON.includes(doc.cat_maison) ? doc.cat_maison : devinerCatMaison(libelle);
      // type de matériau et quantité (22/12, même règle que serveur.py)
      if (![undefined, null, ''].includes(doc.materiau)) {
        if (typeof doc.materiau !== 'string' || !Object.prototype.hasOwnProperty.call(MATERIAUX, doc.materiau)) erreur('Type de matériau inconnu : ' + doc.materiau);
        out.materiau = doc.materiau;
      }
      if (![undefined, null, '', 0].includes(doc.quantite)) {
        out.quantite = montantPositif(doc.quantite, 'Quantité');
        const defaut = out.materiau ? MATERIAUX[out.materiau].unite : 'u';
        out.unite = UNITES_MATERIAU.includes(doc.unite) ? doc.unite : defaut;
      }
    }
    if ((nature === 'depense' || nature === 'investissement') && doc.vehicule) {
      if (!idsVehicules(d).includes(doc.vehicule)) erreur('Véhicule inconnu : ' + doc.vehicule);
      out.vehicule = doc.vehicule;
      out.cat_vehicule = CAT_VEHICULE.includes(doc.cat_vehicule) ? doc.cat_vehicule : 'autre';
      for (const [champ, quoi] of [['km', 'Kilométrage'], ['quantite', 'Quantité']])
        if (![undefined, null, '', 0].includes(doc[champ])) out[champ] = montantPositif(doc[champ], quoi);
      if ('quantite' in out) out.unite = ['L', 'u'].includes(doc.unite) ? doc.unite : (out.cat_vehicule === 'carburant' ? 'L' : 'u');
    }
    out.cree = String(doc.cree || new Date().toISOString().slice(0, 19) + 'Z');
    const rem = texte(doc.remarque, 300);
    if (rem) out.remarque = rem;
    return out;
  }

  function vidangeAuto(d, o) {
    const lib = String(o.libelle || '').toLowerCase();
    if (!(o.vehicule && o.km && lib.includes('vidange') && !lib.includes('boîte') && !lib.includes('boite'))) return false;
    for (const b of biens(d)) if (b.id === o.vehicule) {
      const vd = b.vidange = b.vidange || {intervalle: 3000, dernier: 0, prochain: 0};
      if (o.km > (vd.dernier || 0)) { vd.dernier = Math.trunc(o.km); vd.prochain = Math.trunc(o.km) + Math.trunc(vd.intervalle || 3000); return true; }
    }
    return false;
  }

  function nettoyerMots(liste) {
    const mots = [];
    for (let m of (liste || []).slice(0, 300)) { m = texte(m, 80); if (m && !mots.some(k => k.toLowerCase() === m.toLowerCase())) mots.push(m); }
    return mots;
  }
  function nettoyerDevises(liste) {
    const out = [], vus = new Set();
    for (const x of liste || []) {
      const code = String(x.code || '').trim().toUpperCase();
      if (!RE_DEVISE.test(code)) erreur(`Code de devise invalide : ${code} (3 lettres, par exemple USD).`);
      if (vus.has(code)) erreur('Devise en double : ' + code);
      vus.add(code);
      let taux = 1;
      if (code !== 'XAF') {
        taux = x.taux == null || x.taux === '' ? NaN : Number(x.taux);
        if (Number.isNaN(taux)) erreur(`Parité invalide pour ${code}.`);
        if (!(taux > 0 && taux < 1e9)) erreur(`Parité invalide pour ${code} : elle doit être positive.`);
        taux = Math.round(taux * 1e6) / 1e6;
      }
      const dv = {code, nom: texte(x.nom, 40) || code, symbole: texte(x.symbole, 6) || code, taux};
      const maj = String(x.maj || '');
      if (maj) { if (!RE_DATE.test(maj)) erreur('Date de parité invalide pour ' + code + '.'); dv.maj = maj; }
      out.push(dv);
    }
    if (!vus.has('XAF')) out.unshift({code: 'XAF', nom: 'Franc CFA', symbole: 'FCFA', taux: 1});
    return out;
  }
  function nettoyerRevenus(liste) {
    const out = [], vus = new Set(), noms = new Set();
    for (const x of liste || []) {
      const rid = String(x.id || '').trim(), label = texte(x.label, 60);
      if (!RE_ID.test(rid)) erreur('Identifiant de type de revenu invalide : ' + rid);
      if (!label) erreur('Chaque type de revenu doit avoir un nom.');
      if (vus.has(rid) || noms.has(label.toLowerCase())) erreur('Deux types de revenus portent le même nom : ' + label);
      vus.add(rid); noms.add(label.toLowerCase());
      out.push({id: rid, label, courant: !!x.courant, mots: rid !== 'autre' ? nettoyerMots(x.mots) : []});
    }
    if (!vus.has('autre')) out.push(copie(REVENUS_DEFAUT[REVENUS_DEFAUT.length - 1]));
    return out.filter(x => x.id !== 'autre').concat(out.filter(x => x.id === 'autre'));
  }
  function nettoyerEvenements(liste, d) {
    const out = [], vus = new Set();
    for (const x of liste || []) {
      const eid = String(x.id || '').trim(), nom = texte(x.nom, 60);
      if (!RE_ID.test(eid)) erreur("Identifiant d'événement invalide : " + eid);
      if (!nom || vus.has(eid)) erreur('Chaque événement doit avoir un nom unique.');
      vus.add(eid);
      const ev = {id: eid, nom, type: TYPES_EVENEMENT.includes(x.type) ? x.type : 'autre',
                  budget: montantPositif(x.budget || 0, 'Budget de ' + nom, true), mots: nettoyerMots(x.mots), note: texte(x.note, 300)};
      for (const k of ['debut', 'fin']) { const v = String(x[k] || ''); if (v && !RE_DATE.test(v)) erreur('Date invalide pour ' + nom + '.'); ev[k] = v; }
      if (ev.debut && ev.fin && ev.fin < ev.debut) erreur(nom + ' : la fin précède le début.');
      if (STATUTS_PROJET.includes(x.statut)) ev.statut = x.statut;   // projet sans bien (04/12)
      const taches = nettoyerTaches(x.taches, nom);
      if (taches.length) ev.taches = taches;   // ce qui reste à faire (06/12), comme un projet sur un bien
      out.push(ev);
    }
    const manquants = [...new Set(d.operations.map(o => o.evenement).filter(Boolean))].filter(e => !vus.has(e));
    if (manquants.length) erreur('Impossible de supprimer un événement qui a des opérations : ' + manquants.sort().join(', '));
    return out;
  }
  const PERIODES_PROG = R.periodes_prog;
  // échéances remises à plus tard (30/12) : une date de rappel par échéance (la dernière donnée), 60 au plus
  function nettoyerReports(liste, ignorees) {
    const out = {};
    for (const r of Array.isArray(liste) ? liste : []) {
      if (!r || typeof r !== 'object' || Array.isArray(r)) continue;
      const e = String(r.echeance || ''), j = String(r.jusqua || '');
      if (RE_DATE.test(e) && RE_DATE.test(j) && j > e && !ignorees.includes(e)) out[e] = j;
    }
    return Object.keys(out).sort().slice(-60).map(e => ({echeance: e, jusqua: out[e]}));
  }
  function nettoyerProgrammees(liste, d) {
    const out = [], vus = new Set();
    const cs = Object.fromEntries(((d.parametres || {}).comptes || []).map(c => [c.id, c]));
    if (!Object.keys(cs).length) cs.especes = {};
    for (const x of liste || []) {
      const pid = String(x.id || '').trim(), lib = texte(x.libelle, 200);
      if (!RE_ID.test(pid)) erreur("Identifiant d'opération programmée invalide : " + pid);
      if (!lib || vus.has(pid)) erreur('Chaque opération programmée doit avoir un libellé unique.');
      vus.add(pid);
      const nature = ['depense', 'revenu'].includes(x.nature) ? x.nature : 'depense';
      const mode = x.mode === 'interets' ? 'interets' : 'fixe';
      const compte = x.compte in cs ? x.compte : null;
      if (!compte) erreur(lib + ' : compte inconnu.');
      if (mode === 'interets' && [undefined, null, ''].includes(cs[compte].taux))
        erreur(`${lib} : le compte ${cs[compte].nom || compte} n'a pas de taux d'intérêt (Comptes et biens).`);
      const periode = parseInt(x.periode || 1, 10), jour = parseInt(x.jour || 1, 10);
      if (!PERIODES_PROG.includes(periode) || !(jour >= 1 && jour <= 31)) erreur(lib + ' : périodicité ou jour invalide.');
      const debut = String(x.debut || ''), fin = String(x.fin || '');
      if (!RE_DATE.test(debut) || (fin && !RE_DATE.test(fin))) erreur(lib + ' : date de début (obligatoire) ou de fin invalide.');
      const p = {id: pid, libelle: lib, nature, mode, compte, periode, jour, debut, fin, actif: x.actif !== false,
                 montant: montantPositif(x.montant || 0, 'Montant de ' + lib, mode === 'interets'),
                 ignorees: [...new Set((x.ignorees || []).map(String).filter(v => RE_DATE.test(v)))].sort().slice(-60)};
      const reports = nettoyerReports(x.reports, p.ignorees);
      if (reports.length) p.reports = reports;
      if (nature === 'depense') p.categorie = idsPostes(d).has(x.categorie) ? x.categorie : 'autre';
      else p.cat_revenu = idsRevenus(d).has(x.cat_revenu) ? x.cat_revenu : (mode === 'interets' ? 'interets' : 'autre');
      out.push(p);
    }
    return out;
  }
  function nettoyerComptes(liste, d) {
    const comptes = [], vus = new Set(), noms = new Set();
    for (const x of liste || []) {
      const cid = String(x.id || '').trim(), nom = texte(x.nom, 60);
      if (!RE_ID.test(cid)) erreur('Identifiant de compte invalide : ' + cid);
      if (!nom) erreur('Chaque compte doit avoir un nom.');
      if (vus.has(cid) || noms.has(nom.toLowerCase())) erreur('Deux comptes portent le même nom : ' + nom);
      vus.add(cid); noms.add(nom.toLowerCase());
      const rel = {};
      for (const r of x.releves || []) {
        if (!RE_DATE.test(String(r.date || ''))) erreur('Date de relevé invalide pour ' + nom + '.');
        rel[r.date] = {date: r.date, solde: montantSigne(r.solde, 'Solde du relevé de ' + nom)};
        if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(String(r.heure || ''))) rel[r.date].heure = r.heure;   // heure où le solde a été noté
      }
      const c = {id: cid, nom, type: TYPES_COMPTE.includes(x.type) ? x.type : 'courant', mots: nettoyerMots(x.mots),
                 releves: Object.keys(rel).sort().map(k => rel[k])};
      if (RE_COULEUR.test(String(x.couleur || ''))) c.couleur = x.couleur;
      const dev = String(x.devise || '').trim().toUpperCase();   // devise du compte (04/12, même règle que serveur.py)
      if (dev && dev !== 'XAF') { if (!RE_DEVISE.test(dev)) erreur('Devise invalide pour ' + nom + ' : ' + dev + ' (3 lettres, par exemple USD).'); c.devise = dev; }
      if (![undefined, null, ''].includes(x.taux)) {
        c.taux = montantPositif(x.taux, "Taux d'intérêt de " + nom, true);
        c.periode = Math.trunc(montantPositif(x.periode || 12, 'Période des intérêts'));
      }
      if (cid !== 'especes' && RE_DATE.test(String(x.supprime || ''))) c.supprime = x.supprime;   // rétablissable pendant le délai de la corbeille
      if (c.type === 'tiers') {
        c.titulaire = texte(x.titulaire, 60) || nom; c.morale = !!x.morale;
        if (x.sourdine) c.sourdine = true;   // avance non comptée dans le patrimoine
      }
      comptes.push(c);
    }
    if (!vus.has('especes')) comptes.unshift(copie(COMPTES_DEFAUT[0]));
    const garde = new Set(comptes.map(c => c.id));
    const manquants = [...new Set(d.operations.flatMap(o => [o.compte, o.vers]).filter(Boolean))].filter(c => !garde.has(c));
    if (manquants.length) erreur('Impossible de supprimer un compte qui a des opérations : ' + manquants.sort().join(', '));
    return comptes;
  }
  // vente, localisation, dimensions et documents d'un bien (même règle que nettoyer_fiche_bien dans serveur.py)
  function nettoyerFicheBien(x, nom) {
    const out = {}, vt = x.vente;
    if (vt) {
      if (typeof vt !== 'object' || !RE_DATE.test(String(vt.date || ''))) erreur('Date de vente invalide pour ' + nom + '.');
      const ech = String(vt.echeance || '');
      if (ech && !RE_DATE.test(ech)) erreur('Échéance de la vente invalide pour ' + nom + '.');
      out.vente = {date: vt.date, prix: montantPositif(vt.prix, 'Prix de vente de ' + nom), acheteur: texte(vt.acheteur, 60), echeance: ech};
    }
    // achat payé en plusieurs tranches (05/12) : reste du prix dû au vendeur (même règle que serveur.py)
    const tr = x.tranches;
    if (tr) {
      if (typeof tr !== 'object' || Array.isArray(tr)) erreur('Paiement en tranches invalide pour ' + nom + '.');
      const ech = String(tr.echeance || '');
      if (ech && !RE_DATE.test(ech)) erreur("Échéance du paiement de l'achat invalide pour " + nom + '.');
      out.tranches = {echeance: ech};
    }
    const gps = texte(x.gps, 60);
    if (gps) {
      const m = gps.match(RE_GPS);
      if (!m || Math.abs(parseFloat(m[1])) > 90 || Math.abs(parseFloat(m[2])) > 180) erreur('Position GPS invalide pour ' + nom + ' (ex. 12.1348, 15.0557).');
      out.gps = m[1] + ', ' + m[2];
    }
    for (const [k, quoi] of [['superficie', 'Superficie'], ['longueur', 'Longueur'], ['largeur', 'Largeur']])
      if (![undefined, null, '', 0].includes(x[k])) out[k] = montantPositif(x[k], quoi + ' de ' + nom);
    for (const [k, n] of [['lieu', 100], ['vendeur', 60], ['reference', 60], ['note', 300]]) { const v = texte(x[k], n); if (v) out[k] = v; }   // description (04/12)
    const docs = [];
    for (const doc of x.documents || []) {
      const did = String((doc || {}).id || '');
      if (!RE_DOC_ID.test(did)) erreur('Document invalide pour ' + nom + '.');
      const t = Math.trunc(Number(doc.taille || 0)), dd = String(doc.date || '');
      docs.push({id: did, type: texte(doc.type, 60) || 'Autre', nom: texte(doc.nom, 120) || 'document', date: RE_DATE.test(dd) ? dd : '',
                 mime: texte(doc.mime, 80), taille: Number.isFinite(t) ? Math.max(0, t) : 0});
    }
    if (docs.length) out.documents = docs;
    return out;
  }
  // suivi d'un projet (04/12) : début, statut, avancement (%), responsable, contact (même règle que serveur.py)
  function nettoyerSuiviProjet(pj, nom) {
    const out = {}, deb = String(pj.debut || '');
    if (deb) { if (!RE_DATE.test(deb)) erreur('Date de début du projet invalide pour ' + nom + '.'); out.debut = deb; }
    if (STATUTS_PROJET.includes(pj.statut)) out.statut = pj.statut;
    if (pj.avancement !== undefined && pj.avancement !== null && String(pj.avancement).trim() !== '') {
      const a = Number(pj.avancement);
      if (!['number', 'string'].includes(typeof pj.avancement) || !Number.isFinite(a) || a < 0 || a > 100) erreur('Avancement du projet invalide pour ' + nom + ' (0 à 100 %).');
      out.avancement = Math.round(a);
    }
    for (const [k, n] of [['responsable', 60], ['contact', 40]]) { const v = texte(pj[k], n); if (v) out[k] = v; }
    return out;
  }
  // rapport final d'un projet (24/12, même règle que nettoyer_rapport de serveur.py) : restes ESTIMÉS des matériaux
  function nettoyerRapport(r, nom) {
    if ([undefined, null, ''].includes(r)) return {};
    if (typeof r !== 'object' || Array.isArray(r)) erreur('Rapport du projet invalide pour ' + nom + '.');
    const out = {}, dt = String(r.date || '');
    if (dt) { if (!RE_DATE.test(dt)) erreur('Date du rapport invalide pour ' + nom + '.'); out.date = dt; }
    if (![undefined, null, '', 0].includes(r.surface)) out.surface = montantPositif(r.surface, 'Surface du rapport de ' + nom);
    const note = texte(r.note, 1000);
    if (note) out.note = note;
    if (![undefined, null, ''].includes(r.restes)) {
      if (!Array.isArray(r.restes) || r.restes.length > 50) erreur('Restes du rapport invalides pour ' + nom + '.');
      const vus = new Set(), liste = [];
      for (const x of r.restes) {
        if (!x || typeof x !== 'object' || Array.isArray(x) || typeof x.materiau !== 'string' || !Object.prototype.hasOwnProperty.call(MATERIAUX, x.materiau))
          erreur('Matériau inconnu dans le rapport de ' + nom + '.');
        const u = UNITES_MATERIAU.includes(x.unite) ? x.unite : MATERIAUX[x.materiau].unite;
        if (vus.has(x.materiau + '|' + u)) erreur('Matériau en double dans le rapport de ' + nom + ' : ' + x.materiau);
        vus.add(x.materiau + '|' + u);
        const q = montantPositif([undefined, null, ''].includes(x.quantite) ? 0 : x.quantite, 'Reste de ' + x.materiau + ' dans le rapport de ' + nom, true);
        liste.push({materiau: x.materiau, unite: u, quantite: q});
      }
      if (liste.length) out.restes = liste;
    }
    return out;
  }
  // projets d'un bien (06/12, même règle que projets_de de serveur.py) : liste « projets » ; l'ancien « projet » = projet « p1 »
  function projetsDe(b) {
    if (Array.isArray(b.projets)) return b.projets;
    const pj = b.projet;
    if (pj && typeof pj === 'object' && !Array.isArray(pj) && (!b.maison || pj.budget || pj.echeance || pj.note
        || ['debut', 'statut', 'avancement', 'responsable', 'contact'].some(k => ![undefined, null, ''].includes(pj[k])))) return [{...pj, id: 'p1'}];
    return [];
  }
  // devis d'un projet (24/12, même règle que nettoyer_devis de serveur.py)
  function nettoyerDevis(liste, nom) {
    if ([undefined, null, ''].includes(liste)) return [];
    if (!Array.isArray(liste) || liste.length > 50) erreur('Liste des devis invalide pour ' + nom + '.');
    const out = [], vus = new Set();
    for (const v of liste) {
      if (!v || typeof v !== 'object' || Array.isArray(v)) erreur('Devis invalide pour ' + nom + '.');
      const vid = String(v.id || '').trim();
      if (!RE_ID.test(vid) || vus.has(vid)) erreur('Identifiant de devis invalide pour ' + nom + ' : ' + vid);
      vus.add(vid);
      const n = texte(v.nom, 60);
      if (!n) erreur("Un devis de " + nom + " n'a pas de nom.");
      const y = {id: vid, nom: n}, f = texte(v.fournisseur, 60);
      if (f) y.fournisseur = f;
      for (const k of ['date', 'regle']) { const x = String(v[k] || ''); if (x) { if (!RE_DATE.test(x)) erreur('Date invalide dans le devis « ' + n + ' ».'); y[k] = x; } }
      const lignes = [undefined, null, ''].includes(v.lignes) ? [] : v.lignes;
      if (!Array.isArray(lignes) || lignes.length > 100) erreur('Lignes du devis « ' + n + ' » invalides.');
      y.lignes = [];
      for (const l of lignes) {
        if (!l || typeof l !== 'object' || Array.isArray(l)) erreur('Ligne invalide dans le devis « ' + n + ' ».');
        const lib = texte(l.libelle, 80);
        if (!lib) erreur('Une ligne du devis « ' + n + " » n'a pas de libellé.");
        const z = {libelle: lib};
        if (![undefined, null, ''].includes(l.materiau)) {
          if (typeof l.materiau !== 'string' || !Object.prototype.hasOwnProperty.call(MATERIAUX, l.materiau)) erreur('Type de matériau inconnu dans le devis « ' + n + ' » : ' + l.materiau);
          z.materiau = l.materiau;
        }
        z.quantite = montantPositif(l.quantite, 'Quantité de « ' + lib + ' » (devis « ' + n + ' »)');
        z.unite = UNITES_MATERIAU.includes(l.unite) ? l.unite : (z.materiau ? MATERIAUX[z.materiau].unite : 'u');
        z.pu = montantPositif(l.pu, 'Prix unitaire de « ' + lib + ' » (devis « ' + n + ' »)');
        y.lignes.push(z);
      }
      out.push(y);
    }
    return out;
  }
  // contrats d'un projet (07/12, même règle que serveur.py) : [{id, nom, montant, contact}]
  function nettoyerContrats(liste, nom) {
    if ([undefined, null, ''].includes(liste)) return [];
    if (!Array.isArray(liste) || liste.length > 50) erreur('Liste des contrats invalide pour ' + nom + '.');
    const out = [], vus = new Set();
    for (const c of liste) {
      if (!c || typeof c !== 'object' || Array.isArray(c)) erreur('Contrat invalide pour ' + nom + '.');
      const cid = String(c.id || '').trim();
      if (!RE_ID.test(cid) || vus.has(cid)) erreur('Identifiant de contrat invalide pour ' + nom + ' : ' + cid);
      vus.add(cid);
      const n = texte(c.nom, 60);
      if (!n) erreur("Un contrat de " + nom + " n'a pas de nom.");
      const y = {id: cid, nom: n, montant: montantPositif(c.montant, 'Montant du contrat « ' + n + ' »')};
      const ct = texte(c.contact, 40);
      if (ct) y.contact = ct;
      out.push(y);
    }
    return out;
  }
  // ce qui reste à faire dans un projet (06/12, même règle que serveur.py)
  function nettoyerTaches(liste, nom) {
    if ([undefined, null, ''].includes(liste)) return [];
    if (!Array.isArray(liste) || liste.length > 300) erreur('Liste des tâches invalide pour ' + nom + '.');
    const out = [], vus = new Set();
    for (const t of liste) {
      if (!t || typeof t !== 'object' || Array.isArray(t)) erreur('Tâche invalide pour ' + nom + '.');
      const tid = String(t.id || '').trim();
      if (!RE_ID.test(tid) || vus.has(tid)) erreur('Identifiant de tâche invalide pour ' + nom + ' : ' + tid);
      vus.add(tid);
      const tx = texte(t.texte, 120);
      if (!tx) erreur("Une tâche de " + nom + " n'a pas de texte.");
      const y = {id: tid, texte: tx, fait: t.fait === true};
      const fd = String(t.date_fait || '');
      if (y.fait && RE_DATE.test(fd)) y.date_fait = fd;
      if (![undefined, null, '', 0, false].includes(t.cout)) y.cout = montantPositif(t.cout, 'Coût de la tâche « ' + tx + ' »');
      out.push(y);
    }
    return out;
  }
  function nettoyerBiens(liste, d) {
    const out = [], vus = new Set(), postes = idsPostes(d);
    for (const x of liste || []) {
      const bid = String(x.id || '').trim(), nom = texte(x.nom, 60);
      if (!RE_ID.test(bid)) erreur('Identifiant de bien invalide : ' + bid);
      if (!nom || vus.has(bid)) erreur('Chaque bien doit avoir un nom unique.');
      vus.add(bid);
      const da = String(x.date_achat || '');
      if (da && !RE_DATE.test(da)) erreur("Date d'achat invalide pour " + nom + '.');
      const est = {};
      for (const e of x.estimations || []) {
        if (!RE_DATE.test(String(e.date || ''))) erreur("Date d'estimation invalide pour " + nom + '.');
        est[e.date] = montantPositif(e.valeur, 'Valeur estimée de ' + nom, true);
      }
      const b = {id: bid, nom, type: TYPES_BIEN.includes(x.type) ? x.type : 'actif', date_achat: da,
                 prix_achat: montantPositif(x.prix_achat || 0, "Prix d'achat de " + nom, true),
                 poste: postes.has(x.poste) ? x.poste : '', mots: nettoyerMots(x.mots),
                 estimations: Object.keys(est).sort().map(k => ({date: k, valeur: est[k]}))};
      const sorte = texte(x.sorte, 40);
      if (sorte && !x.vehicule && !x.maison) b.sorte = sorte;   // type choisi pour un bien simple (même règle que serveur.py)
      Object.assign(b, nettoyerFicheBien(x, nom));
      if (x.vehicule) {
        const vg = x.vidange || {};
        const km = (k, defaut = 0) => { const v = Number(vg[k] || defaut); if (!Number.isFinite(v)) erreur('Repère de vidange invalide pour ' + nom + '.'); return Math.max(0, Math.trunc(v)); };
        b.vehicule = true;
        b.engin = ['voiture', 'moto', 'bus', 'camion', 'groupe', 'autre'].includes(x.engin) ? x.engin : 'voiture';
        b.vidange = {intervalle: km('intervalle', 3000) || 3000, dernier: km('dernier'), prochain: km('prochain')};
        if (['essence', 'gasoil', 'autre'].includes(x.carburant)) b.carburant = x.carburant;   // carburant (05/12, même règle que serveur.py)
        if (![undefined, null, '', 0].includes(x.prix_litre)) b.prix_litre = montantPositif(x.prix_litre, 'Prix du litre de ' + nom);
      }
      if (x.maison) b.maison = true;
      const projets = [], pids = new Set();
      for (const pj of projetsDe(x)) {
        if (!pj || typeof pj !== 'object' || Array.isArray(pj)) erreur('Projet invalide pour ' + nom + '.');
        const pid = String(pj.id || '').trim();
        if (!RE_ID.test(pid) || pids.has(pid)) erreur('Identifiant de projet invalide pour ' + nom + ' : ' + pid);
        pids.add(pid);
        const ech = String(pj.echeance || '');
        if (ech && !RE_DATE.test(ech)) erreur('Échéance du projet invalide pour ' + nom + '.');
        const p = {id: pid, nom: texte(pj.nom, 60), budget: montantPositif(pj.budget || 0, 'Budget du projet', true), echeance: ech, note: texte(pj.note, 300), ...nettoyerSuiviProjet(pj, nom)};
        const taches = nettoyerTaches(pj.taches, nom);
        if (taches.length) p.taches = taches;
        const contrats = nettoyerContrats(pj.contrats, nom);
        if (contrats.length) p.contrats = contrats;
        const rapport = nettoyerRapport(pj.rapport, nom);
        if (Object.keys(rapport).length) p.rapport = rapport;
        const devis = nettoyerDevis(pj.devis, nom);
        if (devis.length) p.devis = devis;
        const vids = new Set(devis.map(v => v.id));
        const regles = [...new Set(d.operations.filter(o => o.nature === 'investissement' && o.bien === bid && o.projet === pid && o.devis).map(o => o.devis))].filter(v => !vids.has(v)).sort();
        if (regles.length) erreur('Impossible de retirer un devis de ' + nom + ' qui a des achats notés : ' + regles.join(', '));
        const cids = new Set(contrats.map(c => c.id));
        const payes = [...new Set(d.operations.filter(o => o.nature === 'investissement' && o.bien === bid && o.projet === pid && o.contrat).map(o => o.contrat))].filter(c => !cids.has(c)).sort();
        if (payes.length) erreur('Impossible de retirer un contrat de ' + nom + ' qui a des paiements : ' + payes.join(', '));
        projets.push(p);
      }
      if (projets.length > 50) erreur('Trop de projets pour ' + nom + ' (50 au plus).');
      if (projets.length) b.projets = projets;
      const orphelins = [...new Set(d.operations.filter(o => o.nature === 'investissement' && o.bien === bid && o.projet).map(o => o.projet))].filter(p => !pids.has(p)).sort();
      if (orphelins.length) erreur('Impossible de retirer un projet de ' + nom + ' qui a des investissements : ' + orphelins.join(', '));
      out.push(b);
    }
    const manquants = [...new Set(d.operations.filter(o => o.nature === 'investissement' || o.nature === 'cession').map(o => o.bien)
      .concat(d.operations.filter(o => o.vehicule).map(o => o.vehicule)))].filter(b => b && !vus.has(b));
    if (manquants.length) erreur('Impossible de supprimer un bien qui a des investissements : ' + manquants.sort().join(', '));
    return out;
  }

  // réglages et retour en arrière : mêmes règles que regler() dans serveur.py (historique des 20 derniers changements)
  const ROLES_MEMBRE = R.roles_membre;
  function nettoyerFoyers(liste, d) {
    const out = [], vus = new Set(), noms = new Set();
    for (const f of liste || []) {
      const fid = String(f.id || '').trim(), nom = texte(f.nom, 60);
      if (!RE_ID.test(fid) || vus.has(fid)) erreur('Identifiant de foyer invalide : ' + fid);
      if (!nom || noms.has(nom.toLowerCase())) erreur('Chaque foyer doit avoir un nom unique.');
      vus.add(fid); noms.add(nom.toLowerCase());
      const membres = [];
      for (const m of f.membres || []) {
        const mid = String(m.id || '').trim(), mnom = texte(m.nom, 60);
        if (!RE_ID.test(mid) || vus.has(mid)) erreur('Identifiant de membre invalide : ' + mid);
        if (!mnom) erreur('Chaque membre du foyer doit avoir un prénom.');
        vus.add(mid);
        const nais = String(m.naissance || '');
        if (nais && !RE_DATE.test(nais)) erreur('Date de naissance invalide pour ' + mnom + '.');
        membres.push({id: mid, nom: mnom, role: ROLES_MEMBRE.includes(m.role) ? m.role : 'autre', naissance: nais, mots: nettoyerMots(m.mots)});
      }
      out.push({id: fid, nom, membres});
    }
    const manquants = [...new Set(d.operations.flatMap(o => o.pour || []))].filter(p => !vus.has(p) && p !== 'moi' && p !== 'aucun');
    if (manquants.length) erreur('Impossible de supprimer un foyer ou un membre qui a des dépenses : ' + manquants.sort().join(', '));
    return out;
  }
  const SECTIONS_REGLAGES = ['postes', 'budgets', 'revenus', 'evenements', 'programmees', 'comptes', 'biens', 'devises', 'foyers'];
  const NOMS_SECTIONS = {foyers: 'foyers', postes: 'postes', budgets: 'budgets', revenus: 'types de revenus', evenements: 'événements',
                         programmees: 'opérations programmées', comptes: 'comptes', biens: 'biens', devises: 'parités'};
  const GARDER_HISTORIQUE = R.garder_historique;
  const defautsSections = d => ({postes: POSTES_DEFAUT, budgets: {}, revenus: REVENUS_DEFAUT, evenements: [], programmees: [],
                                  comptes: COMPTES_DEFAUT, biens: [], devises: null,
                                  foyers: (d.parametres || {}).foyers || []});   // point d'avant les foyers : on les garde
  function regler(d, corps, resume) {
    if (corps.origine)
      return regler(d, {postes: copie(POSTES_DEFAUT), budgets: {}, revenus: copie(REVENUS_DEFAUT), devises: null}, "retour aux réglages d'origine");
    if (corps.restaurer !== undefined && corps.restaurer !== null) {
      const e = (d.historique || [])[parseInt(corps.restaurer, 10)];
      if (!e) erreur('Point de restauration introuvable.');
      const snap = e.parametres || {}, defauts = defautsSections(d);
      const c2 = {}; for (const k of SECTIONS_REGLAGES) c2[k] = copie(k in snap ? snap[k] : defauts[k]);
      c2.retablir = e.ops || {};
      return regler(d, c2, 'retour en arrière');
    }
    if (corps.retablir_sections !== undefined && corps.retablir_sections !== null) {   // par type de réglage (même règle que serveur.py)
      const rs = corps.retablir_sections;
      if (typeof rs !== 'object' || Array.isArray(rs) || !Object.keys(rs).length) erreur('Aucun réglage choisi.');
      const h = d.historique || [], defauts = defautsSections(d), c2 = {}, ops = {};
      for (const k of SECTIONS_REGLAGES) {
        if (!(k in rs)) continue;
        const i = rs[k];
        if (typeof i !== 'number' || !Number.isInteger(i) || i < 0 || i >= h.length) erreur('Point de restauration introuvable.');
        const snap = h[i].parametres || {};
        c2[k] = copie(k in snap ? snap[k] : defauts[k]);
        const champ = {postes: 'categorie', revenus: 'cat_revenu'}[k];
        if (champ) for (const [oid, vals] of Object.entries(h[i].ops || {})) if (champ in vals) (ops[oid] = ops[oid] || {})[champ] = vals[champ];
      }
      const inconnus = Object.keys(rs).filter(k => !SECTIONS_REGLAGES.includes(k));
      if (inconnus.length) erreur('Réglage inconnu : ' + inconnus.sort().join(', '));
      c2.retablir = ops;
      return regler(d, c2, 'retour en arrière (' + SECTIONS_REGLAGES.filter(k => k in c2).map(k => NOMS_SECTIONS[k]).join(', ') + ')');
    }
    const prm = d.parametres = d.parametres || {};
    const avant = copie(Object.fromEntries(Object.entries(prm).filter(([k]) => k !== 'rev')));
    const modifs = {}, noter = (x, champ) => { const m = modifs[x.id] = modifs[x.id] || {}; if (!(champ in m)) m[champ] = x[champ]; };
    if ('postes' in corps) {
      let postes = []; const vus = new Set(), noms = new Set();
      for (const x of corps.postes || []) {
        const pid = String(x.id || '').trim(), label = String(x.label || '').trim().slice(0, 60);
        if (!RE_ID.test(pid)) erreur('Identifiant de poste invalide : ' + pid);
        if (!label) erreur('Chaque poste doit avoir un nom.');
        if (vus.has(pid) || noms.has(label.toLowerCase())) erreur('Deux postes portent le même nom : ' + label);
        vus.add(pid); noms.add(label.toLowerCase());
        const coul = String(x.couleur || '#9a968c');
        postes.push({id: pid, label, couleur: RE_COULEUR.test(coul) ? coul : '#9a968c', mots: pid !== 'autre' ? nettoyerMots(x.mots) : []});
        if (['moi', 'foyer', 'general'].includes(x.pour)) postes[postes.length - 1].pour = x.pour;   // pour qui, par défaut (même règle que serveur.py)
      }
      if (!vus.has('autre')) postes.push(copie(POSTES_DEFAUT[POSTES_DEFAUT.length - 1]));
      else postes = postes.filter(x => x.id !== 'autre').concat(postes.filter(x => x.id === 'autre'));
      prm.postes = postes;
    }
    const lesIds = idsPostes(d), deplacer = corps.deplacer || {};
    let n = 0;
    for (const x of d.operations) {
      if (x.nature !== 'depense') continue;
      const c = x.categorie; let cible = c in deplacer ? String(deplacer[c]) : c;
      if (!lesIds.has(cible)) cible = 'autre';
      if (cible !== c) { noter(x, 'categorie'); x.categorie = cible; marquer(d, x); n++; }
    }
    if ('budgets' in corps) {
      const budgets = {};
      for (const [k, v0] of Object.entries(corps.budgets || {})) {
        if (!lesIds.has(k)) continue;
        const v = Math.round(Number(v0));
        if (!Number.isFinite(v)) erreur('Budget invalide pour ' + k + '.');
        if (v > 0) budgets[k] = v;
      }
      prm.budgets = budgets;
    } else prm.budgets = Object.fromEntries(Object.entries(prm.budgets || {}).filter(([k]) => lesIds.has(k)));
    if ('revenus' in corps) {
      prm.revenus = nettoyerRevenus(corps.revenus);
      const rids = idsRevenus(d);
      for (const x of d.operations)
        if (x.nature === 'revenu' && x.cat_revenu && !rids.has(x.cat_revenu)) { noter(x, 'cat_revenu'); x.cat_revenu = 'autre'; marquer(d, x); n++; }
      for (const x of d.operations)
        if (x.nature === 'revenu' && x.cat_ponctuel && !rids.has(x.cat_ponctuel)) { noter(x, 'cat_ponctuel'); x.cat_ponctuel = 'autre'; marquer(d, x); n++; }
    }
    if ('evenements' in corps) prm.evenements = nettoyerEvenements(corps.evenements, d);
    if ('programmees' in corps) prm.programmees = nettoyerProgrammees(corps.programmees, d);
    if ('foyers' in corps) prm.foyers = nettoyerFoyers(corps.foyers, d);
    if ('comptes' in corps) prm.comptes = nettoyerComptes(corps.comptes, d);
    if ('biens' in corps) prm.biens = nettoyerBiens(corps.biens, d);
    if ('devises' in corps) { if (corps.devises === null) delete prm.devises; else prm.devises = nettoyerDevises(corps.devises); }
    for (const b of prm.biens || []) if (b.poste && !lesIds.has(b.poste)) b.poste = '';
    for (const [oid, vals] of Object.entries(corps.retablir || {})) {
      const x = d.operations.find(o => o.id === oid); if (!x) continue;
      if (x.nature === 'depense' && idsPostes(d).has(vals.categorie) && x.categorie !== vals.categorie) { x.categorie = vals.categorie; marquer(d, x); }
      if (x.nature === 'revenu' && 'cat_revenu' in vals && (!vals.cat_revenu || idsRevenus(d).has(vals.cat_revenu))) { x.cat_revenu = vals.cat_revenu || 'autre'; marquer(d, x); }
    }
    marquerParametres(d);
    const h = d.historique = d.historique || [];
    h.push({date: horodatage(), resume: resume || SECTIONS_REGLAGES.filter(k => k in corps).map(k => NOMS_SECTIONS[k]).join(', ') || 'réglages', parametres: avant, ops: modifs});
    h.splice(0, Math.max(0, h.length - GARDER_HISTORIQUE));
    return {parametres: prm, deplacees: n};
  }

  function reclasser(d, corps) {
    const lesIds = idsPostes(d), voulu = {};
    for (const c of (corps.changements || [])) {
      if (!lesIds.has(c.categorie)) erreur('Poste inconnu : ' + c.categorie);
      voulu[String(c.id)] = c.categorie;
    }
    let n = 0;
    for (const x of d.operations)
      if (x.id in voulu && x.nature === 'depense' && x.categorie !== voulu[x.id]) { x.categorie = voulu[x.id]; marquer(d, x); n++; }
    return {modifiees: n};
  }

  /* Synchronisation : réglage fait sur le téléphone (moi, à partir de base) fusionné avec l'état reçu de l'ordinateur
     (eux), élément par élément (« id », ou « code » des devises) et champ par champ. Mêmes règles que fusion3 /
     fusionner_reglages dans serveur.py. ABSENT = clé ou élément inexistant. */
  const ABSENT = Symbol('absent');
  function egal(a, b) {
    if (a === b) return true;
    if (a === ABSENT || b === ABSENT || a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false;
    if (Array.isArray(a) !== Array.isArray(b)) return false;
    if (Array.isArray(a)) return a.length === b.length && a.every((x, i) => egal(x, b[i]));
    const ka = Object.keys(a), kb = Object.keys(b);
    return ka.length === kb.length && ka.every(k => Object.prototype.hasOwnProperty.call(b, k) && egal(a[k], b[k]));
  }
  const estObjet = x => x !== null && x !== ABSENT && typeof x === 'object' && !Array.isArray(x);
  function cleListe(...listes) {
    const elems = listes.filter(Array.isArray).flat();
    for (const k of ['id', 'code'])
      if (elems.length && elems.every(x => estObjet(x) && typeof x[k] === 'string')) return k;
    return null;
  }
  function fusion3(base, moi, eux, conflits, chemin) {
    chemin = chemin || '';
    if (egal(moi, base)) return eux;
    if (egal(eux, base) || egal(eux, moi)) return moi;
    if (estObjet(moi) && estObjet(eux)) {
      const b = estObjet(base) ? base : {}, out = {};
      for (const k of Object.keys(eux).concat(Object.keys(moi).filter(k => !(k in eux)))) {
        const v = fusion3(k in b ? b[k] : ABSENT, k in moi ? moi[k] : ABSENT, k in eux ? eux[k] : ABSENT, conflits, chemin + '/' + k);
        if (v !== ABSENT) out[k] = v;
      }
      return out;
    }
    const cle = Array.isArray(moi) && Array.isArray(eux) ? cleListe(Array.isArray(base) ? base : [], moi, eux) : null;
    if (cle) {
      const carte = l => new Map(l.map(x => [x[cle], x]));
      const b = Array.isArray(base) ? carte(base) : new Map(), m = carte(moi), e = carte(eux);
      const communsB = [...b.keys()].filter(k => m.has(k));
      let ordre, autre;
      if (!egal(moi.map(x => x[cle]).filter(k => b.has(k)), communsB)) { ordre = moi.map(x => x[cle]); autre = eux.map(x => x[cle]); }
      else { ordre = eux.map(x => x[cle]); autre = moi.map(x => x[cle]); }
      autre.forEach((k, i) => {
        if (ordre.includes(k)) return;
        let prec = null;
        for (let j = i - 1; j >= 0; j--) if (ordre.includes(autre[j])) { prec = autre[j]; break; }
        ordre.splice(prec !== null ? ordre.indexOf(prec) + 1 : 0, 0, k);
      });
      const out = [];
      for (const k of ordre) {
        const v = fusion3(b.has(k) ? b.get(k) : ABSENT, m.has(k) ? m.get(k) : ABSENT, e.has(k) ? e.get(k) : ABSENT, conflits, chemin + '/' + k);
        if (v !== ABSENT) out.push(v);
      }
      return out;
    }
    conflits.push(chemin || '/');
    return moi;
  }
  /* rend {corps, conflits} : chaque section présente dans corps ET dans base est fusionnée avec prm */
  function fusionnerReglages(prm, base, corps) {
    const out = Object.assign({}, corps), conflits = [];
    for (const k of SECTIONS_REGLAGES)
      if (k in corps && base && k in base) {
        const v = fusion3(base[k], corps[k], k in prm ? prm[k] : ABSENT, conflits, k);
        if (v === ABSENT) delete out[k]; else out[k] = v;
      }
    return {corps: copie(out), conflits};
  }

  /* contrôle d'un fichier importé (« Importer mes données ») : même format que donnees/carnet.json */
  function verifierImport(d) {
    if (!d || typeof d !== 'object' || d.version !== 5 || !Array.isArray(d.operations) || !d.parametres)
      erreur("Ce fichier n'est pas une sauvegarde Daftar (format 5).");
    const prm = d.parametres;
    if (!Array.isArray(prm.postes) || !Array.isArray(prm.comptes)) erreur('Sauvegarde incomplète : postes ou comptes absents.');
    prm.biens = prm.biens || []; prm.budgets = prm.budgets || {}; d.supprimees = d.supprimees || []; d.corbeille = Array.isArray(d.corbeille) ? d.corbeille : [];
    for (const o of d.operations) if (!o.id) erreur('Sauvegarde abîmée : une ligne sans identifiant.');
    return d;
  }

  window.AppYaMoteur = {fusionnerReglages, vide, purgerCorbeille, convertirVersementsTiers, DELAI_CORBEILLE, delaiCorbeille, mettreALaCorbeille, horsCorbeille, corbeille, etatCorbeille, resumeHistorique, nettoyer, vidangeAuto, regler, reclasser, marquer, verifierImport, POSTES_DEFAUT, STATUTS_PROJET, NATURES, COMPTES_DEFAUT, REVENUS_DEFAUT, TYPES_EVENEMENT, SECTIONS_REGLAGES};
})();
