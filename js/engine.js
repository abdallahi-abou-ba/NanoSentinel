/* =========================================================================
   NanoSentinel 2046 — Version personnelle — engine.js
   Jumeau numérique d'UN porteur (#A-4471, capteur NS-4471).

   - 1 seconde réelle = 1 jour simulé pour les marqueurs précoces.
   - Chaque marqueur suit un processus d'Ornstein-Uhlenbeck : il se rapproche
     progressivement d'une cible (valeur de base + lente dérive + effets liés),
     avec un petit bruit. Jamais de saut aléatoire.
   - Effets liés : cellules anormales ↑ → ADN tumoral ↑ → inflammation ↑ ;
     cellules sénescentes ↑ → télomères ↓, âge biologique ↑ ;
     nouvelles mutations ↑ → mutations réparées ↓ ; signal viral ↑ → charge
     virale ↑, inflammation ↑, température ↑, cœur ↑.
   - Chaque risque (0–100) = combinaison pondérée de ses marqueurs.
   - Aucune alerte spontanée : seul un scénario lancé par le bouton en crée.
   ========================================================================= */
(function () {
  'use strict';

  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const smooth = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
  function gauss() {
    let u = 0, v = 0;
    while (!u) u = Math.random();
    while (!v) v = Math.random();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  /* ---------- Marqueurs précoces ----------
     lo → indice 0, hi → indice 100 (si hi < lo, une baisse est mauvaise).
     Seuils de chaque marqueur : indice 30 (surveillance) et 60 (alerte). */
  const M = {
    cell: { label: 'Cellules anormales', unit: '/mL', dec: 0, base: 9, lo: 0, hi: 80, min: 0, max: 200, sigma: 0.45, drift: 1.2, period: 70, tip: 'Cellules au comportement anormal repérées par les nanocapteurs.' },
    ctdna: { label: 'ADN tumoral circulant', unit: 'copies/mL', dec: 0, base: 12, lo: 0, hi: 100, min: 0, max: 300, sigma: 0.6, drift: 1.5, period: 90, tip: 'Fragments d’ADN qu’une tumeur, même minuscule, libère dans le sang.' },
    newmut: { label: 'Nouvelles mutations', unit: '/mois', dec: 1, base: 2.5, lo: 0, hi: 20, min: 0, max: 40, sigma: 0.1, drift: 0.3, period: 60, tip: 'Nouvelles erreurs dans l’ADN détectées ce mois-ci.' },
    repair: { label: 'Mutations réparées', unit: '%', dec: 1, base: 98.6, lo: 100, hi: 90, min: 80, max: 100, sigma: 0.04, drift: 0.15, period: 75, tip: 'Part des erreurs de l’ADN déjà réparées par les nanocapteurs.' },
    senes: { label: 'Cellules sénescentes', unit: '%', dec: 1, base: 4, lo: 0, hi: 25, min: 0, max: 40, sigma: 0.05, drift: 0.2, period: 120, tip: 'Cellules usées qui ne se divisent plus et font vieillir le corps.' },
    telo: { label: 'Longueur des télomères', unit: 'kb', dec: 2, base: 7.4, lo: 8, hi: 5, min: 4, max: 9, sigma: 0.006, drift: 0.02, period: 200, tip: 'Les télomères protègent l’ADN ; ils raccourcissent avec l’âge.' },
    bioage: { label: 'Âge biologique', unit: 'ans', dec: 1, base: 36, lo: 33, hi: 50, min: 25, max: 70, sigma: 0.012, drift: 0.12, period: 365, tip: 'L’âge réel du corps, calculé à partir de l’état des cellules.' },
    viral: { label: 'Signal viral', unit: '/100', dec: 0, base: 12, lo: 0, hi: 100, min: 0, max: 100, sigma: 0.5, drift: 1.2, period: 50, tip: 'Signature d’un virus, même inconnu, repérée dans le sang.' },
    load: { label: 'Charge virale estimée', unit: 'copies/µL', dec: 0, base: 60, lo: 0, hi: 1000, min: 0, max: 2000, sigma: 3, drift: 6, period: 55, tip: 'Quantité de virus estimée dans le sang.' },
    infl: { label: 'Inflammation chronique', unit: 'mg/L', dec: 1, base: 2.4, lo: 0, hi: 20, min: 0, max: 40, sigma: 0.05, drift: 0.2, period: 80, tip: 'Inflammation de fond (CRP) : elle augmente plusieurs risques à la fois.' }
  };
  const MK = Object.keys(M); // ordre de calcul : les causes avant leurs effets
  MK.forEach((k, i) => (M[k].phase = i * 1.7));

  /** Effets liés : cible(k) += coef × (valeur(source) − base(source)). */
  const LINKS = {
    ctdna: [['cell', 1.317]],
    repair: [['newmut', -0.424]],
    telo: [['senes', -0.11]],
    bioage: [['senes', 0.729]],
    load: [['viral', 8.68]],
    infl: [['ctdna', 0.156], ['viral', 0.082]]
  };

  /* ---------- Signes vitaux (cycle jour/nuit accéléré : 24 s) ---------- */
  const V = {
    hr: { label: 'Fréquence cardiaque', unit: 'bpm', dec: 0, base: 72, sigma: 0.8, theta: 0.3, min: 40, max: 180, dir: 'above', warn: 105, crit: 125, span: 10, icon: 'heart' },
    temp: { label: 'Température', unit: '°C', dec: 1, base: 36.8, sigma: 0.02, theta: 0.3, min: 35, max: 42, dir: 'above', warn: 37.8, crit: 38.8, span: 0.6, icon: 'thermo' },
    spo2: { label: 'Oxygène sanguin', unit: '%', dec: 0, base: 98, sigma: 0.12, theta: 0.3, min: 80, max: 100, dir: 'below', warn: 95, crit: 92, span: 3, icon: 'droplet' }
  };
  const VK = Object.keys(V);
  const VLINKS = { hr: [['viral', 0.25]], temp: [['viral', 0.025]], spo2: [['viral', -0.03]] };
  const DAY = 24; // secondes par cycle jour/nuit des signes vitaux
  const MEALS = [7.5, 12.5, 19.5];

  /* ---------- Les 4 risques ---------- */
  const RISKS = {
    tumeur: { label: 'Tumeurs / cancer', name: 'Risque tumoral', icon: 'cell', w: { ctdna: 0.45, cell: 0.35, infl: 0.2 }, markers: ['ctdna', 'cell'] },
    mutation: { label: 'Mutations génétiques', name: 'Risque génétique', icon: 'dna', w: { newmut: 0.6, repair: 0.4 }, markers: ['newmut', 'repair'] },
    age: { label: 'Vieillissement', name: 'Vieillissement accéléré', icon: 'hourglass', w: { bioage: 0.4, telo: 0.25, senes: 0.25, infl: 0.1 }, markers: ['bioage', 'telo', 'senes'] },
    infection: { label: 'Infections virales', name: 'Risque infectieux', icon: 'virus', w: { viral: 0.6, load: 0.3, infl: 0.1 }, markers: ['viral', 'load'] }
  };
  const RK = Object.keys(RISKS);
  const REAL_AGE = 38;

  /* ---------- Scénarios (bouton « Simuler un dépassement ») ----------
     Seul le marqueur « déclencheur » est piloté ; les autres suivent par
     les effets liés. Pic ≈ 72/100 sur le risque visé. */
  const SC = {
    tumeur: { label: 'Tumeur', risk: 'tumeur', drive: 'cell', peak: 59, zone: 'lung',
      detail: 'Tumeur probable : poumon · détectée 8 mois avant les symptômes',
      doctor: { name: 'Dr Ould Ahmed', spec: 'oncologue', initials: 'OA' }, extra: '' },
    mutation: { label: 'Mutation génétique', risk: 'mutation', drive: 'newmut', peak: 15, zone: 'liver',
      detail: 'Mutation à risque détectée — réparation ciblée lancée',
      doctor: { name: 'Dr Diallo', spec: 'généticienne', initials: 'DI' }, extra: 'Réparation ciblée lancée. ' },
    age: { label: 'Vieillissement accéléré', risk: 'age', drive: 'senes', peak: 19, zone: 'heart',
      detail: 'Âge biologique 47 ans pour un âge réel de 38 ans',
      doctor: { name: 'Dr Sy', spec: 'médecin traitant', initials: 'SY' }, extra: 'Plan de prévention proposé. ' },
    infection: { label: 'Infection virale', risk: 'infection', drive: 'viral', peak: 80, zone: 'airways',
      detail: 'Virus inconnu détecté dès le premier jour',
      doctor: { name: 'Dr Ba', spec: 'infectiologue', initials: 'BA' }, extra: 'Isolement conseillé. ' }
  };
  // RISE = 1 : le bouton « Simuler un dépassement » déclenche l'alerte immédiatement.
  const RISE = 1, HOLD_END = 13, FALL = 6; // secondes

  /* ---------- État ---------- */
  const HIST = 365; // 12 mois simulés
  const S = {
    tick: 0, today: 0,
    m: {}, v: {}, mh: {}, vh: {}, risk: {}, rlevel: {}, rh: {}, mlevel: {}, vlevel: {},
    sc: null, neutralizedAt: -1,
    packets: 0, battery: 0.94, rssi: -60, last: null
  };
  MK.forEach((k) => { S.m[k] = M[k].base; S.mh[k] = []; S.mlevel[k] = 'ok'; });
  VK.forEach((k) => { S.v[k] = V[k].base; S.vh[k] = []; S.vlevel[k] = 'ok'; });
  RK.forEach((r) => { S.rh[r] = []; S.rlevel[r] = 'ok'; });

  /* ---------- Outils ---------- */
  const indexOf = (k, x) => clamp(((x - M[k].lo) / (M[k].hi - M[k].lo)) * 100, 0, 100);
  const valueAt = (k, n) => M[k].lo + (n / 100) * (M[k].hi - M[k].lo);
  const levelOfIndex = (n) => (n >= 60 ? 'crit' : n >= 30 ? 'warn' : 'ok');
  const RANK = { ok: 0, warn: 1, crit: 2 };
  function withHyst(n, prev, margin) {
    const raw = levelOfIndex(n);
    if (RANK[raw] >= RANK[prev]) return raw;
    const lower = levelOfIndex(n + margin);
    return RANK[lower] < RANK[prev] ? lower : prev;
  }
  function vitalLevel(k, x, prev) {
    const m = V[k];
    const raw = (y) => (m.dir === 'above' ? (y >= m.crit ? 'crit' : y >= m.warn ? 'warn' : 'ok') : y <= m.crit ? 'crit' : y <= m.warn ? 'warn' : 'ok');
    const r = raw(x);
    if (RANK[r] >= RANK[prev]) return r;
    const h = m.dir === 'above' ? x + m.span * 0.15 : x - m.span * 0.15;
    const l = raw(h);
    return RANK[l] < RANK[prev] ? l : prev;
  }

  function mealBump(h) {
    let b = 0;
    MEALS.forEach((t) => {
      const dt = (h - t + 24) % 24;
      if (dt < 5) b += dt < 1 ? dt : Math.exp(-(dt - 1) / 1.2);
    });
    return b;
  }

  /** Progression du scénario (0 → 1 → 0). */
  function scenarioP(t) {
    if (t <= RISE) return smooth(t / RISE);
    if (t < HOLD_END) return 1;
    return 1 - smooth((t - HOLD_END) / FALL);
  }

  /* ---------- Un pas = 1 jour simulé = 1 seconde ---------- */
  function step(opts) {
    S.tick += 1;
    const sc = S.sc;
    let p = 0;
    if (sc) {
      sc.t = S.tick - sc.start;
      p = scenarioP(sc.t);
      sc.p = p;
    }
    // Marqueurs précoces
    MK.forEach((k) => {
      const m = M[k];
      if (sc && sc.drive === k) {
        S.m[k] = clamp(m.base + (sc.peak - m.base) * p + m.sigma * 0.5 * gauss(), m.min, m.max);
        return;
      }
      let tgt = m.base + m.drift * Math.sin((2 * Math.PI * S.tick) / m.period + m.phase);
      (LINKS[k] || []).forEach(([src, c]) => (tgt += c * (S.m[src] - M[src].base)));
      if (opts && opts.pastFlu && k === 'viral') tgt += opts.pastFlu;
      // Pendant la montée, les marqueurs liés suivent tout de suite (seuil dépassé dès le clic).
      const theta = sc ? (sc.t <= RISE ? 1 : 0.5) : 0.2;
      S.m[k] = clamp(S.m[k] + theta * (tgt - S.m[k]) + m.sigma * gauss(), m.min, m.max);
    });
    // Signes vitaux
    const h = ((S.tick % DAY) / DAY) * 24;
    const circ = Math.sin((2 * Math.PI * (h - 8)) / 24);
    const meal = mealBump(h);
    VK.forEach((k) => {
      const m = V[k];
      let tgt = m.base;
      if (k === 'hr') tgt += 6 * circ + 8 * meal;
      if (k === 'temp') tgt += 0.25 * Math.sin((2 * Math.PI * (h - 10)) / 24) + 0.1 * meal;
      (VLINKS[k] || []).forEach(([src, c]) => (tgt += c * (S.m[src] - M[src].base)));
      S.v[k] = clamp(S.v[k] + m.theta * (tgt - S.v[k]) + m.sigma * gauss(), m.min, m.max);
      S.vlevel[k] = vitalLevel(k, S.v[k], S.vlevel[k]);
    });
    // Niveaux des marqueurs et risques
    MK.forEach((k) => (S.mlevel[k] = withHyst(indexOf(k, S.m[k]), S.mlevel[k], 3)));
    RK.forEach((r) => {
      const w = RISKS[r].w;
      let x = 0;
      Object.keys(w).forEach((k) => (x += w[k] * indexOf(k, S.m[k])));
      S.risk[r] = clamp(x, 0, 100);
      S.rlevel[r] = withHyst(S.risk[r], S.rlevel[r], 2);
    });
    // Historique
    MK.forEach((k) => { S.mh[k].push(S.m[k]); if (S.mh[k].length > HIST) S.mh[k].shift(); });
    VK.forEach((k) => { S.vh[k].push(S.v[k]); if (S.vh[k].length > 60) S.vh[k].shift(); });
    RK.forEach((r) => { S.rh[r].push(S.risk[r]); if (S.rh[r].length > HIST) S.rh[r].shift(); });
    // Fin du scénario : tout est revenu sous 30
    if (sc && sc.t >= HOLD_END + FALL && RK.every((r) => S.rlevel[r] === 'ok')) {
      S.sc = null;
      S.neutralizedAt = S.tick;
    }
    transmit();
  }

  function transmit() {
    S.packets += 1;
    S.battery = clamp(S.battery + (Math.random() - 0.52) * 0.0005, 0.7, 1);
    S.rssi = Math.round(clamp(S.rssi + gauss() * 0.7, -78, -50));
    const r = (k) => Number(S.m[k].toFixed(M[k].dec));
    S.last = {
      capteur: 'NS-4471',
      paquet: S.packets,
      jour: dateText(S.tick),
      risques: { tumeur: Math.round(S.risk.tumeur), mutation: Math.round(S.risk.mutation), vieillissement: Math.round(S.risk.age), infection: Math.round(S.risk.infection) },
      marqueurs: { adn_tumoral: r('ctdna'), cellules_anormales: r('cell'), nouvelles_mutations: r('newmut'), mutations_reparees: r('repair'), age_biologique: r('bioage'), telomeres_kb: r('telo'), cellules_senescentes: r('senes'), signal_viral: r('viral'), charge_virale: r('load'), crp: r('infl') },
      vitaux: { fc: Math.round(S.v.hr), temp: Number(S.v.temp.toFixed(1)), spo2: Math.round(S.v.spo2) },
      batterie: Math.round(S.battery * 100),
      signal_dbm: S.rssi
    };
  }

  /* ---------- Calendrier simulé (1 s = 1 jour) ---------- */
  const TODAY = new Date(2046, 11, 4); // le jour de la visite au musée
  function dateOf(tick) {
    const d = new Date(TODAY);
    d.setDate(d.getDate() + (tick - S.today));
    return d;
  }
  function dateText(tick) {
    return dateOf(tick).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  /* ---------- Actions ---------- */
  function start(key) {
    const def = SC[key];
    if (!def) return;
    reset();
    S.sc = Object.assign({ key, start: S.tick, t: 0, p: 0 }, def);
    S.neutralizedAt = -1;
    step();
  }

  /** Remet immédiatement tout à la normale. */
  function reset() {
    S.sc = null;
    S.neutralizedAt = -1;
    MK.forEach((k) => { S.m[k] = M[k].base; S.mlevel[k] = 'ok'; });
    VK.forEach((k) => { S.v[k] = V[k].base; S.vlevel[k] = 'ok'; });
    RK.forEach((r) => {
      const w = RISKS[r].w;
      let x = 0;
      Object.keys(w).forEach((k) => (x += w[k] * indexOf(k, S.m[k])));
      S.risk[r] = x;
      S.rlevel[r] = 'ok';
    });
  }

  // 12 mois d'historique (avec une petite grippe il y a environ 7 mois, restée en surveillance).
  for (let i = 0; i < HIST; i++) step({ pastFlu: 30 * Math.exp(-Math.pow((i - 150) / 7, 2)) });
  S.today = S.tick;

  window.NSP = { HOLD_END, M, MK, V, VK, RISKS, RK, SC, REAL_AGE, RANK, state: S, step, start, reset, indexOf, valueAt, levelOfIndex, dateOf, dateText };
})();
