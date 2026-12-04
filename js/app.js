/* =========================================================================
   NanoSentinel 2046 — Version personnelle — app.js
   Navigation entre les 6 pages, affichage en direct (1 mise à jour / s) :
   jauges, silhouette, marqueurs, signes vitaux, historique, bannière unique,
   badges de navigation. Messages : messages.js · Carte : map.js.
   ========================================================================= */
(function () {
  'use strict';

  const P = window.NSP;
  const S = P.state;
  const U = window.NSU;
  const $ = U.$, icon = U.icon, fmt = U.fmt, tween = U.tween, spark = U.spark;

  const COLOR = { ok: '#2DD4E0', warn: '#FF9A3D', crit: '#F2495A' };
  const LVL_TXT = { ok: 'Normal', warn: 'Surveillance', crit: 'Alerte' };
  const LINE = {
    tumeur: { color: '#2DD4E0', dash: [] },
    mutation: { color: '#8AB4FF', dash: [7, 4] },
    age: { color: '#C9B3FF', dash: [2, 4] },
    infection: { color: '#E8EEF6', dash: [12, 4, 2, 4] }
  };
  const HOLD_END = P.HOLD_END;
  const PAGES = ['suivi', 'marqueurs', 'historique', 'messages', 'carte', 'apropos'];
  let page = 'suivi';

  /* ---------------------------- Navigation ---------------------------- */
  function route(focus) {
    const h = location.hash.replace('#', '');
    const next = PAGES.indexOf(h) >= 0 ? h : (h === '' ? 'suivi' : null);
    if (!next) return; // ancre interne (ex. #page-content) : on ne change pas de page
    page = next;
    PAGES.forEach((p) => ($('p-' + p).hidden = p !== page));
    document.querySelectorAll('.nav-a').forEach((a) => {
      if (a.dataset.p === page) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
    const title = { suivi: 'Suivi en direct', marqueurs: 'Marqueurs', historique: 'Historique', messages: 'Messages', carte: 'Carte mondiale', apropos: 'À propos' }[page];
    document.title = title + ' · NanoSentinel (2038) · Musée 2046';
    if (page === 'carte') NSMap.onShow();
    if (page === 'messages') NSMsg.onShow();
    render();
    if (focus) { $('page-content').focus({ preventScroll: true }); window.scrollTo(0, 0); }
  }

  /* ---------------------------- Jauges de risque ---------------------------- */
  const C = 2 * Math.PI * 42;
  function tickMark(frac) {
    const a = 2 * Math.PI * frac - Math.PI / 2;
    const x1 = 50 + Math.cos(a) * 35, y1 = 50 + Math.sin(a) * 35, x2 = 50 + Math.cos(a) * 49, y2 = 50 + Math.sin(a) * 49;
    return '<line x1="' + x1.toFixed(1) + '" y1="' + y1.toFixed(1) + '" x2="' + x2.toFixed(1) + '" y2="' + y2.toFixed(1) + '"/>';
  }
  function buildGauges() {
    $('gauges').innerHTML = P.RK.map((r) => {
      const R = P.RISKS[r];
      return (
        '<figure class="gauge lvl-ok" data-r="' + r + '">' +
        '<figcaption class="g-name">' + icon(R.icon) + R.label + '</figcaption>' +
        '<div class="g-ring"><svg viewBox="0 0 100 100" aria-hidden="true">' +
        '<circle class="g-track" cx="50" cy="50" r="42"/>' +
        '<circle class="g-arc" cx="50" cy="50" r="42" stroke-dasharray="' + C.toFixed(2) + '" stroke-dashoffset="' + C.toFixed(2) + '"/>' +
        '<g class="g-ticks">' + tickMark(0.3) + tickMark(0.6) + '</g></svg>' +
        '<p class="g-center"><span class="g-val">0</span><span class="g-max">/100</span></p></div>' +
        '<p class="g-status"></p><p class="sr-only g-sr"></p>' +
        '</figure>'
      );
    }).join('');
  }
  function statusLine(r, lvl) {
    const m = S.m;
    if (r === 'age') return 'Âge biologique ' + fmt(Math.round(m.bioage), 0) + ' ans · âge réel ' + P.REAL_AGE + ' ans';
    if (lvl === 'warn') return 'Surveillance : contrôle dans 1 mois';
    if (r === 'tumeur') return lvl === 'crit' ? 'Tumeur probable : poumon' : 'Aucun signe de tumeur';
    if (r === 'mutation') return lvl === 'crit' ? 'Mutation à risque : réparation lancée' : 'Mutations réparées : ' + fmt(m.repair, 1) + ' %';
    return lvl === 'crit' ? 'Virus inconnu détecté' : 'Aucun virus détecté';
  }
  function renderGauges() {
    P.RK.forEach((r) => {
      const g = document.querySelector('.gauge[data-r="' + r + '"]');
      const v = S.risk[r];
      const lvl = S.rlevel[r];
      const cls = 'gauge lvl-' + lvl;
      if (g.className !== cls) g.className = cls;
      g.querySelector('.g-arc').setAttribute('stroke-dashoffset', (C * (1 - v / 100)).toFixed(2));
      tween(g.querySelector('.g-val'), Math.round(v), 0);
      const st = statusLine(r, lvl);
      const s = g.querySelector('.g-status');
      if (s.textContent !== st) s.textContent = st;
      const sr = P.RISKS[r].label + ' : ' + LVL_TXT[lvl];
      const srEl = g.querySelector('.g-sr');
      if (srEl.textContent !== sr) srEl.textContent = sr;
    });
    const n = { warn: 0, crit: 0 };
    P.RK.forEach((r) => S.rlevel[r] !== 'ok' && (n[S.rlevel[r]] += 1));
    let txt = 'État prédictif : tout est normal', st = 'ok';
    if (n.crit) { txt = 'État prédictif — Alerte : médecin contacté'; st = 'crit'; }
    else if (n.warn) { txt = 'État prédictif : ' + n.warn + ' risque' + (n.warn > 1 ? 's' : '') + ' en surveillance'; st = 'warn'; }
    if ($('global-txt').textContent !== txt) $('global-txt').textContent = txt;
    $('global-state').className = 'global-state st-' + st;
  }

  /* ---------------------------- Marqueurs précoces ---------------------------- */
  function thText(k) {
    const m = P.M[k];
    const op = m.hi > m.lo ? '≥' : '≤';
    return 'Surveillance ' + op + ' ' + fmt(P.valueAt(k, 30), m.dec) + ' · Alerte ' + op + ' ' + fmt(P.valueAt(k, 60), m.dec);
  }
  function markerCard(k) {
    const m = P.M[k];
    return (
      '<article class="mk-card lvl-ok" data-k="' + k + '">' +
      '<div class="mk-top"><h3>' + m.label + '</h3>' +
      '<button class="tip" type="button" aria-label="' + m.label + ' : ' + m.tip + '" data-tip="' + m.tip + '">' + icon('info') + '</button></div>' +
      '<p class="mk-val"><span class="v">—</span> <span class="u">' + m.unit + '</span>' +
      (k === 'bioage' ? '<span class="u2">âge réel ' + P.REAL_AGE + ' ans</span>' : '') +
      '<span class="trend" role="img" aria-label="stable">→</span></p>' +
      '<canvas class="spark" aria-hidden="true"></canvas>' +
      '<p class="mk-th">' + thText(k) + '</p>' +
      '</article>'
    );
  }
  function buildMarkers() {
    $('markers').innerHTML = P.RK.map((r) => {
      const R = P.RISKS[r];
      return '<div class="mk-col" data-r="' + r + '"><h2 class="mk-h">' + icon(R.icon) + R.label + '<span class="mk-risk">0</span></h2>' + R.markers.map(markerCard).join('') + '</div>';
    }).join('');
    $('shared').innerHTML =
      '<div class="shared-head"><h2 class="mk-h">' + icon('flame') + 'Marqueur commun</h2><p class="muted small">Il augmente plusieurs risques : tumeur, vieillissement, infection.</p></div>' +
      markerCard('infl');
  }
  function renderMarkers() {
    P.MK.forEach((k) => {
      const card = document.querySelector('.mk-card[data-k="' + k + '"]');
      const m = P.M[k];
      const lvl = S.mlevel[k];
      const cls = 'mk-card lvl-' + lvl;
      if (card.className !== cls) card.className = cls;
      tween(card.querySelector('.v'), S.m[k], m.dec);
      const h = S.mh[k];
      const past = h[Math.max(0, h.length - 8)];
      const d = (S.m[k] - past) / Math.abs(m.hi - m.lo);
      const up = d > 0.012, down = d < -0.012;
      const tr = card.querySelector('.trend');
      const sym = up ? '↑' : down ? '↓' : '→';
      if (tr.textContent !== sym) {
        tr.textContent = sym;
        tr.setAttribute('aria-label', up ? 'en hausse' : down ? 'en baisse' : 'stable');
      }
      spark(card.querySelector('canvas'), h.slice(-30), COLOR[lvl], Math.abs(m.hi - m.lo) * 0.08, P.valueAt(k, 60));
    });
    document.querySelectorAll('.mk-col').forEach((col) => {
      const r = col.dataset.r;
      const pill = col.querySelector('.mk-risk');
      pill.className = 'mk-risk lvl-' + S.rlevel[r];
      pill.textContent = Math.round(S.risk[r]) + '/100';
    });
  }

  /* ---------------------------- Signes vitaux ---------------------------- */
  function buildVitals() {
    $('vitals').innerHTML = P.VK.map((k) => {
      const m = P.V[k];
      const op = m.dir === 'above' ? '≥' : '≤';
      return (
        '<article class="vt-card lvl-ok" data-k="' + k + '">' +
        '<div class="vt-top"><span class="vt-ic">' + icon(m.icon) + '</span><h3>' + m.label + '</h3><span class="badge">Normal</span></div>' +
        '<p class="mk-val"><span class="v">—</span> <span class="u">' + m.unit + '</span></p>' +
        '<canvas class="spark" aria-hidden="true"></canvas>' +
        '<p class="mk-th">Surveillance ' + op + ' ' + fmt(m.warn, m.dec) + ' · Alerte ' + op + ' ' + fmt(m.crit, m.dec) + '</p>' +
        '</article>'
      );
    }).join('');
  }
  function renderVitals() {
    P.VK.forEach((k) => {
      const card = document.querySelector('.vt-card[data-k="' + k + '"]');
      const m = P.V[k];
      const lvl = S.vlevel[k];
      const cls = 'vt-card lvl-' + lvl;
      if (card.className !== cls) card.className = cls;
      card.querySelector('.badge').textContent = LVL_TXT[lvl];
      tween(card.querySelector('.v'), S.v[k], m.dec);
      spark(card.querySelector('canvas'), S.vh[k].slice(-40), COLOR[lvl], m.span, null);
    });
  }

  /* ---------------------------- Historique 12 mois ---------------------------- */
  function buildLegend() {
    $('hist-legend').innerHTML = P.RK.map((r) => {
      const L = LINE[r];
      const dash = L.dash.length ? L.dash.join(' ') : 'none';
      return '<span class="hl" data-r="' + r + '"><svg width="26" height="8" aria-hidden="true"><line x1="0" y1="4" x2="26" y2="4" stroke="' + L.color + '" stroke-width="2.5" stroke-dasharray="' + dash + '"/></svg>' + P.RISKS[r].label + ' <b>0</b></span>';
    }).join('') + '<span class="hl"><svg width="26" height="8" aria-hidden="true"><line x1="0" y1="4" x2="26" y2="4" stroke="#F2495A" stroke-width="2" stroke-dasharray="5 4"/></svg>Seuil d’alerte 60</span>';
  }
  function renderHistory() {
    P.RK.forEach((r) => (document.querySelector('.hl[data-r="' + r + '"] b').textContent = Math.round(S.risk[r])));
    const cv = $('hist');
    if (!U.visible(cv)) return;
    const dpr = window.devicePixelRatio || 1;
    const w = cv.clientWidth, h = cv.clientHeight;
    if (!w || !h) return;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
    }
    const ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const L = 34, R = 10, T = 10, B = 24;
    const n = S.rh.tumeur.length;
    const X = (i) => L + (i / (n - 1)) * (w - L - R);
    const Y = (v) => T + (1 - v / 100) * (h - T - B);
    ctx.font = '11px Inter, system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    [0, 30, 60, 100].forEach((v) => {
      ctx.strokeStyle = 'rgba(148,190,230,.1)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(L, Y(v)); ctx.lineTo(w - R, Y(v)); ctx.stroke();
      ctx.fillStyle = '#8FA3BA';
      ctx.textAlign = 'right';
      ctx.fillText(String(v), L - 6, Y(v));
    });
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    for (let i = 0; i < n; i++) {
      const d = P.dateOf(S.tick - (n - 1 - i));
      if (d.getDate() === 1) {
        ctx.fillStyle = '#8FA3BA';
        ctx.fillText(d.toLocaleDateString('fr-FR', { month: 'short' }), X(i), h - 6);
        ctx.strokeStyle = 'rgba(148,190,230,.06)';
        ctx.beginPath(); ctx.moveTo(X(i), T); ctx.lineTo(X(i), h - B); ctx.stroke();
      }
    }
    ctx.setLineDash([2, 4]);
    ctx.strokeStyle = 'rgba(255,154,61,.45)';
    ctx.beginPath(); ctx.moveTo(L, Y(30)); ctx.lineTo(w - R, Y(30)); ctx.stroke();
    ctx.setLineDash([6, 4]);
    ctx.strokeStyle = '#F2495A';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(L, Y(60)); ctx.lineTo(w - R, Y(60)); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#FF8F99';
    ctx.textAlign = 'right';
    ctx.fillText('Seuil 60', w - R - 2, Y(60) - 6);
    P.RK.forEach((r) => {
      const st = LINE[r];
      ctx.strokeStyle = st.color;
      ctx.lineWidth = 1.8;
      ctx.setLineDash(st.dash);
      ctx.lineJoin = 'round';
      ctx.beginPath();
      S.rh[r].forEach((v, i) => (i ? ctx.lineTo(X(i), Y(v)) : ctx.moveTo(X(i), Y(v))));
      ctx.stroke();
    });
    ctx.setLineDash([]);
  }

  /* ---------------------------- Événements passés ---------------------------- */
  const longDate = (tick) => P.dateOf(tick).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
  let pastEvents = [], liveEvents = [], evRun = null;
  function buildPastEvents() {
    // le pic grippal de la préhistoire (≈ 7 mois)
    let mx = 0, at = 0;
    S.rh.infection.forEach((v, i) => { if (v > mx) { mx = v; at = i; } });
    const fluTick = S.tick - (S.rh.infection.length - 1 - at);
    pastEvents = [
      { tick: S.today - 30, lvl: 'ok', t: 'Bilan mensuel : tout est normal.' },
      { tick: S.today - 92, lvl: 'ok', t: 'Bilan trimestriel envoyé au médecin traitant : rien à signaler.' },
      { tick: fluTick, lvl: mx >= 30 ? 'warn' : 'ok', t: 'Épisode grippal : risque infectieux ' + Math.round(mx) + '/100 (surveillance). Guéri en 2 semaines, sans alerte.' },
      { tick: S.today - 330, lvl: 'ok', t: 'Mise à jour du capteur NS-4471 (NSOS 8.2).' }
    ];
  }
  function updateLiveEvents() {
    const sc = S.sc;
    if (sc && evRun !== sc.start) {
      evRun = sc.start;
      liveEvents = liveEvents.filter((e) => e.run !== -1);
    }
    if (sc) {
      const r = sc.risk;
      if (S.rlevel[r] === 'crit' && !liveEvents.some((e) => e.run === sc.start && e.k === 'crit')) {
        liveEvents.unshift({ run: sc.start, k: 'crit', tick: S.tick, lvl: 'crit', t: P.RISKS[r].name + ' : alerte (seuil 60 dépassé). ' + sc.doctor.name + ' contacté.' });
      }
      if (sc.t >= HOLD_END && !liveEvents.some((e) => e.run === sc.start && e.k === 'ok')) {
        liveEvents.unshift({ run: sc.start, k: 'ok', tick: S.tick, lvl: 'ok', t: 'Menace neutralisée : ' + P.RISKS[r].name.toLowerCase() + ' revenu à la normale.' });
      }
    }
  }
  function renderEvents() {
    const all = liveEvents.concat(pastEvents);
    const html = all.map((e) =>
      '<li class="ev ev-' + e.lvl + '"><span class="ev-dot" aria-hidden="true"></span><time>' + longDate(e.tick) + '</time><p>' + U.esc(e.t) + '</p></li>'
    ).join('');
    if ($('events')._h !== html) { $('events').innerHTML = html; $('events')._h = html; }
  }

  /* ---------------------------- Bannière unique ---------------------------- */
  let bannerKey = '', resetAt = -1;
  function bannerState() {
    const sc = S.sc;
    if (sc) {
      const r = sc.risk;
      const name = P.RISKS[r].name;
      const lvl = S.rlevel[r];
      const v = Math.round(S.risk[r]);
      if (sc.t >= HOLD_END) return { level: 'ok', key: 'neutral', title: 'Menace neutralisée —', text: name + ' en baisse : retour progressif à la normale.' };
      if (lvl === 'crit') return { level: 'danger', key: 'crit', title: name + ' : ' + v + '/100 — seuil 60 dépassé', text: '· ' + sc.detail };
      if (lvl === 'warn') return { level: 'warn', key: 'warn', title: name + ' : ' + v + '/100 — surveillance (seuil 30)', text: '· Message au porteur : « Contrôle conseillé dans 1 mois ».' };
      return { level: 'warn', key: 'start', title: 'Analyse en cours —', text: name + ' en hausse (' + v + '/100).' };
    }
    if (S.neutralizedAt >= 0 && S.tick - S.neutralizedAt < 5) return { level: 'ok', key: 'done', title: 'Menace neutralisée —', text: 'tout est revenu à la normale.' };
    if (resetAt >= 0 && S.tick - resetAt < 3) return { level: 'ok', key: 'reset', title: 'Retour à la normale —', text: 'toutes les valeurs ont été remises à zéro.' };
    return null;
  }
  function renderBanner() {
    const b = bannerState();
    const el = $('banner');
    if (!b) {
      if (!el.hidden) { el.hidden = true; bannerKey = ''; }
      return;
    }
    el.hidden = false;
    if (b.key !== bannerKey) {
      bannerKey = b.key;
      el.className = 'banner b-' + b.level;
      el.setAttribute('role', b.level === 'danger' ? 'alert' : 'status');
      el.querySelector('.b-ic').innerHTML = icon(b.level === 'ok' ? 'shield' : 'alert');
    }
    if ($('b-title').textContent !== b.title) $('b-title').textContent = b.title;
    if ($('b-text').textContent !== b.text) $('b-text').textContent = b.text;
  }

  /* ---------------------------- Badges de navigation ---------------------------- */
  function alertActive() {
    const sc = S.sc;
    return !!(sc && sc.t < HOLD_END && P.RK.some((r) => S.rlevel[r] === 'crit'));
  }
  function renderBadges() {
    const crit = alertActive();
    const bs = $('bd-suivi');
    bs.hidden = !crit;
    bs.setAttribute('aria-label', 'alerte en cours');
    const n = NSMsg.unread();
    const bm = $('bd-messages');
    bm.hidden = n === 0 && !crit;
    bm.textContent = n > 0 ? String(n) : '!';
    bm.className = 'nbadge' + (crit ? '' : ' nb-calm');
    bm.setAttribute('aria-label', n + ' message' + (n > 1 ? 's' : '') + ' non lu' + (n > 1 ? 's' : ''));
  }

  /* ---------------------------- Silhouette, détails ---------------------------- */
  function renderBody() {
    const sc = S.sc;
    const lvl = sc ? S.rlevel[sc.risk] : 'ok';
    const zone = sc ? sc.zone : null;
    NSBody.setZone(zone, lvl);
    const cap = zone && lvl !== 'ok'
      ? 'Zone ' + (lvl === 'crit' ? 'en alerte' : 'surveillée') + ' : ' + NSBody.ZONES[zone].name + '. Les nanocapteurs convergent.'
      : 'Patrouille normale : les nanocapteurs circulent dans le sang.';
    if ($('body-cap').textContent !== cap) $('body-cap').textContent = cap;
  }
  function renderTech() {
    if (!$('tech').open || page !== 'apropos') return;
    $('tech-kv').innerHTML =
      '<div><dt>Capteur</dt><dd>NS-4471 · génération NS-4</dd></div>' +
      '<div><dt>Logiciel</dt><dd>NSOS 8.2.0</dd></div>' +
      '<div><dt>Énergie (bio-récupération)</dt><dd>' + Math.round(S.battery * 100) + ' %</dd></div>' +
      '<div><dt>Signal radio du bracelet</dt><dd>' + S.rssi + ' dBm</dd></div>' +
      '<div><dt>Paquets transmis</dt><dd>' + S.packets.toLocaleString('fr-FR') + '</dd></div>' +
      '<div><dt>Nanocapteurs actifs</dt><dd>2,1 millions</dd></div>';
    $('tech-json').textContent = JSON.stringify(S.last, null, 2);
  }

  function render() {
    $('clock').textContent = P.dateText(S.tick);
    NSMsg.update();
    updateLiveEvents();
    renderBanner();
    renderBadges();
    NSMap.update(NSMsg.authSent(), NSMsg.authSent());
    if (page === 'suivi') { renderGauges(); renderBody(); }
    if (page === 'marqueurs') { renderMarkers(); renderVitals(); }
    if (page === 'historique') { renderHistory(); renderEvents(); }
    if (page === 'apropos') renderTech();
  }

  /* ---------------------------- Démarrage ---------------------------- */
  function init() {
    buildGauges();
    buildMarkers();
    buildVitals();
    buildLegend();
    buildPastEvents();
    NSBody.create($('body'));
    NSMsg.init(renderBadges);
    $('btn-over').addEventListener('click', () => {
      resetAt = -1;
      P.start($('scenario').value);
      render();
    });
    $('btn-normal').addEventListener('click', () => {
      P.reset();
      NSMsg.reset();
      liveEvents = [];
      evRun = null;
      resetAt = S.tick;
      render();
    });
    $('tech').addEventListener('toggle', renderTech);
    window.addEventListener('hashchange', () => route(true));
    let rt = 0;
    window.addEventListener('resize', () => {
      clearTimeout(rt);
      rt = setTimeout(render, 150);
    });
    route(false);
    setInterval(() => {
      P.step();
      render();
    }, 1000);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
