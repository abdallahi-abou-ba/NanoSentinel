/* =========================================================================
   NanoSentinel 2046 — Version personnelle — messages.js
   Messagerie médicale sécurisée : conversations, bulles, statuts,
   canaux, priorités, séquence d'alerte, journal des actions, carte médecin.
   ========================================================================= */
(function () {
  'use strict';

  const P = window.NSP;
  const S = P.state;
  const U = window.NSU;
  const $ = U.$, icon = U.icon, esc = U.esc;

  /* ---------- Textes propres à chaque scénario ---------- */
  const TXT = {
    tumeur: {
      patient: 'Un marqueur précoce augmente. Ce n’est pas une urgence vitale. Un rendez-vous vous est proposé.',
      service: 'Service d’oncologie', before: '8 mois', exam: 'Scanner thoracique basse dose',
      reply: 'Bien reçu. Je vous reçois le {rdv} à 10h. Apportez votre bracelet.',
      accept: 'Patient accepté. Je garde le créneau du {rdv}.',
      exams: 'Examen demandé : scanner thoracique basse dose avant le rendez-vous.'
    },
    mutation: {
      patient: 'Une mutation à risque a été repérée. La réparation ciblée a commencé. Ce n’est pas une urgence vitale. Un rendez-vous vous est proposé.',
      service: 'Service de génétique', before: '≈ 3 ans', exam: 'Séquençage de contrôle',
      reply: 'Bien reçu. La réparation ciblée suit son cours. Je vous reçois le {rdv} à 10h. Apportez votre bracelet.',
      accept: 'Patient accepté. Je suivrai la réparation ciblée.',
      exams: 'Examen demandé : séquençage de contrôle dans 15 jours.'
    },
    age: {
      patient: 'Votre âge biologique augmente plus vite que prévu. Ce n’est pas une urgence vitale. Un rendez-vous de prévention vous est proposé.',
      service: 'Cabinet de médecine générale', before: '≈ 10 ans', exam: 'Bilan cardio-vasculaire',
      reply: 'Bien reçu. Nous ferons ensemble un plan de prévention. Je vous reçois le {rdv} à 10h. Apportez votre bracelet.',
      accept: 'Patient accepté. Je prépare le plan de prévention.',
      exams: 'Examen demandé : bilan cardio-vasculaire.'
    },
    infection: {
      patient: 'Un virus inconnu a été repéré très tôt. Ce n’est pas une urgence vitale. Restez chez vous par précaution. Un rendez-vous vous est proposé.',
      service: 'Service des maladies infectieuses', before: '2 à 3 jours', exam: 'Test viral rapide',
      reply: 'Bien reçu. Restez isolé en attendant. Je vous reçois le {rdv} à 10h. Apportez votre bracelet.',
      accept: 'Patient accepté. Isolement conseillé jusqu’au rendez-vous.',
      exams: 'Examen demandé : test viral rapide à domicile.'
    }
  };

  const PRIO = { info: 'Info', warn: 'Surveillance', crit: 'Urgent' };
  const STATUS = { sent: 'Envoyé', dlv: 'Distribué', read: 'Lu' };

  /* ---------- Journal des actions ---------- */
  const STEPS = [
    { id: 'patient', label: 'Message patient', icon: 'message' },
    { id: 'sms', label: 'SMS envoyé', icon: 'message' },
    { id: 'call', label: 'Médecin appelé', icon: 'phone' },
    { id: 'rdv', label: 'Rendez-vous créé', icon: 'calendar' },
    { id: 'auth', label: 'Autorités informées', icon: 'building' },
    { id: 'confirm', label: 'Confirmé par le patient', icon: 'check' }
  ];

  /* ---------- État ---------- */
  const R = {
    run: null, timers: [], done: {}, rdv: '', sel: 'me', proche: true,
    warnSent: false, critSent: false, neutralSent: false,
    auth: false, accepted: false, exams: false, typing: null, seq: 0
  };
  let convs = [];
  let onChange = function () {};

  const scKey = () => (R.run ? R.run.key : ($('scenario') ? $('scenario').value : 'tumeur'));
  const doctor = () => P.SC[scKey()].doctor;
  const T = () => TXT[scKey()];
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

  function baseConvs() {
    const d = doctor();
    return [
      { id: 'me', name: 'Moi (porteur #A-4471)', role: 'Application NanoSentinel', av: 'A4', avc: 'av-me', unread: 0,
        msgs: [
          { dir: 'out', text: 'Bilan mensuel : tout est normal. Aucun risque en surveillance.', time: 'Lun.', status: 'read', ch: ['Application'], prio: 'info' },
          { dir: 'out', text: 'Bracelet chargé à 94 %. Rien à faire.', time: 'Hier', status: 'read', ch: ['Application'], prio: 'info' }
        ] },
      { id: 'doc', name: d.name + ' — ' + d.spec, role: 'Médecin référent', av: d.initials, avc: 'av-doc', unread: 0,
        msgs: [
          { dir: 'out', text: 'Bilan trimestriel de #A-4471 : rien à signaler.', time: 'Sept.', status: 'read', ch: ['E-mail'], prio: 'info' },
          { dir: 'in', text: 'Merci, bien reçu.', time: 'Sept.' }
        ] },
      { id: 'proche', name: 'Proche de confiance', role: 'Autorisé par le porteur', av: icon('users'), avc: 'av-proche', unread: 0,
        msgs: [
          { dir: 'out', text: 'Vous êtes le proche de confiance de #A-4471. Vous recevez seulement ce qu’il autorise.', time: 'Mars', status: 'read', ch: ['SMS'], prio: 'info' }
        ] },
      { id: 'auth', name: 'Autorités sanitaires (anonymisé)', role: 'Zone Nouakchott', av: icon('building'), avc: 'av-auth', unread: 0,
        msgs: [
          { dir: 'out', text: 'Rapport quotidien · Zone Nouakchott · 0 signal précoce · aucune identité transmise.', time: 'Hier', status: 'read', ch: ['Application'], prio: 'info' }
        ] }
    ];
  }
  const conv = (id) => convs.find((c) => c.id === id);
  const visibleConvs = () => convs.filter((c) => c.id !== 'proche' || R.proche);
  const pageOpen = () => !$('p-messages').hidden;

  /* ---------- Rendu ---------- */
  function statusHtml(m) {
    if (m.dir !== 'out' || !m.status) return '';
    const two = m.status !== 'sent';
    return '<span class="st st-' + m.status + '" title="' + STATUS[m.status] + '">' + icon(two ? 'check2' : 'check') + '<span class="sr-only">' + STATUS[m.status] + '</span></span>';
  }
  function chips(m) {
    let h = '';
    if (m.prio) h += '<span class="prio prio-' + m.prio + '">' + PRIO[m.prio] + '</span>';
    (m.ch || []).forEach((c) => (h += '<span class="chan">' + c + '</span>'));
    return h ? '<p class="m-tags">' + h + '</p>' : '';
  }
  function buttonsHtml(m, i) {
    if (!m.btns) return '';
    return '<div class="m-btns">' + m.btns.map((b, j) =>
      '<button type="button" class="' + (j ? 'btn-ghost' : 'btn-primary') + '" data-m="' + i + '" data-a="' + b.a + '"' + (m.used ? ' disabled' : '') + '>' + b.l + '</button>'
    ).join('') + '</div>' + (m.used ? '<p class="m-used small">' + icon('check', 'ic-s') + esc(m.used) + '</p>' : '');
  }
  function msgHtml(m, i) {
    if (m.kind === 'call') {
      return '<div class="msg sys"><div class="callcard' + (m.live ? ' live' : '') + '">' + icon('phone') +
        '<div><strong>' + esc(m.text) + '</strong><small>' + esc(m.sub) + '</small></div>' + chips(m) + '</div></div>';
    }
    let inner = '';
    if (m.kind === 'cal') {
      // « proposé » tant que le patient n'a pas cliqué « Confirmer le rendez-vous »
      const ok = !!R.done.confirm;
      inner = '<div class="calcard' + (ok ? ' cal-ok' : '') + '">' + '<span class="cal-ic">' + icon(ok ? 'check' : 'calendar') + '</span><div><strong>' + calTitle(m) + '</strong><span>' + esc(m.service) + '</span></div></div>';
    } else {
      inner = '<p class="m-text">' + esc(m.text) + '</p>';
    }
    if (m.card) inner += m.card;
    return (
      '<div class="msg ' + m.dir + (m.prio === 'crit' ? ' m-crit' : '') + '" id="msg-' + m.uid + '">' +
      '<div class="bub">' + chips(m) + inner + buttonsHtml(m, i) +
      '<p class="m-meta"><time>' + esc(m.time) + '</time>' + statusHtml(m) + '</p></div></div>'
    );
  }

  function calTitle(m) {
    return (R.done.confirm ? 'Rendez-vous confirmé' : 'Rendez-vous proposé') + ' · ' + esc(m.text) + ' · 10h00';
  }

  function renderConvs() {
    const ul = $('convs');
    ul.innerHTML = visibleConvs().map((c) => {
      const last = c.msgs[c.msgs.length - 1];
      const prev = last ? (last.kind === 'cal' ? calTitle(last) : last.text) : '';
      const typing = R.typing === c.id;
      return (
        '<li><button type="button" class="conv' + (c.id === R.sel ? ' on' : '') + '" data-c="' + c.id + '" aria-pressed="' + (c.id === R.sel) + '"' +
        ' aria-label="' + esc(c.name) + (c.unread ? ', ' + c.unread + ' non lu' + (c.unread > 1 ? 's' : '') : '') + '">' +
        '<span class="av ' + c.avc + '" aria-hidden="true">' + c.av + '</span>' +
        '<span class="cv-main"><span class="cv-top"><strong>' + esc(c.name) + '</strong><time>' + esc(last ? last.time : '') + '</time></span>' +
        '<span class="cv-role">' + esc(c.role) + '</span>' +
        '<span class="cv-last">' + (typing ? '<em>… en train d’écrire</em>' : esc(prev)) + '</span></span>' +
        (c.unread ? '<b class="cv-badge" aria-hidden="true">' + c.unread + '</b>' : '') +
        '</button></li>'
      );
    }).join('') +
      '<li class="conv-opt"><label><input type="checkbox" id="opt-proche"' + (R.proche ? ' checked' : '') + '> Prévenir un proche de confiance</label></li>';
  }

  function renderHead() {
    const c = conv(R.sel);
    $('chat-head').innerHTML =
      '<span class="av ' + c.avc + '" aria-hidden="true">' + c.av + '</span>' +
      '<div><h2 id="chat-name">' + esc(c.name) + '</h2><p class="small muted">' + esc(c.role) + ' · ' + icon('lock', 'ic-s') + 'chiffré</p></div>';
  }

  function renderChat() {
    const c = conv(R.sel);
    const el = $('chat');
    el.innerHTML = c.msgs.map((m, i) => msgHtml(m, i)).join('') + typingHtml();
    el.scrollTop = el.scrollHeight;
  }
  function typingHtml() {
    if (R.typing !== R.sel) return '';
    const who = R.typing === 'doc' && R.typingWho === 'doc' ? doctor().name : 'NanoSentinel';
    return '<div class="msg ' + (R.typingWho === 'doc' ? 'in' : 'out') + ' typing-row" aria-hidden="true"><div class="bub typing"><span class="dots"><i></i><i></i><i></i></span><small>' + esc(who) + ' … en train d’écrire</small></div></div>';
  }

  function renderAll() {
    if (!conv(R.sel) || (R.sel === 'proche' && !R.proche)) R.sel = 'me';
    markRead();
    renderConvs();
    renderHead();
    renderChat();
    renderLog();
    renderDoctor();
    onChange();
  }

  function markRead() {
    if (pageOpen()) conv(R.sel).unread = 0;
  }

  /* ---------- Ajout de messages ---------- */
  function push(cid, m) {
    const c = conv(cid);
    if (!c) return null;
    m.uid = ++R.seq;
    m.time = m.time || U.nowTime();
    if (m.dir === 'out' && !m.status && m.kind !== 'call') {
      m.status = 'sent';
      later(800, () => setStatus(m, 'dlv'));
      later(2500, () => setStatus(m, 'read'));
    }
    c.msgs.push(m);
    if (cid !== R.sel || !pageOpen()) c.unread += 1;
    if (R.typing === cid) R.typing = null;
    renderAll();
    return m;
  }
  function setStatus(m, st) {
    m.status = st;
    const el = document.querySelector('#msg-' + m.uid + ' .st');
    if (el) el.outerHTML = statusHtml(m);
  }
  function typing(cid, who, ms, then) {
    R.typing = cid;
    R.typingWho = who;
    renderConvs();
    if (cid === R.sel) renderChat();
    later(ms, then);
  }
  function later(ms, fn) {
    R.timers.push(setTimeout(fn, ms));
  }

  /* ---------- Journal & carte médecin ---------- */
  function renderLog() {
    const d = doctor();
    const sub = {
      patient: R.critSent ? '« Ce n’est pas une urgence vitale »' : '« Contrôle conseillé dans 1 mois »',
      sms: 'Résumé NanoSentinel au médecin',
      call: d.name + ' (' + d.spec + ')',
      rdv: R.rdv ? R.rdv + ' · 10h00' : 'Proposé automatiquement',
      auth: 'Zone Nouakchott · aucune identité',
      confirm: R.done.confirm ? 'Le porteur a confirmé' : 'En attente du porteur'
    };
    $('log').innerHTML = STEPS.map((s, i) => {
      const t = R.done[s.id];
      return (
        '<li class="lg-item' + (t ? ' done' : '') + '">' +
        '<span class="lg-ic" aria-hidden="true">' + (t ? icon('check') : i + 1) + '</span>' +
        '<div class="lg-txt"><strong>' + s.label + '</strong><small>' + esc(sub[s.id]) + '</small></div>' +
        '<time>' + (t || '—') + '</time>' +
        '<span class="sr-only">' + (t ? 'fait à ' + t : 'en attente') + '</span>' +
        '</li>'
      );
    }).join('');
  }

  function renderDoctor() {
    const d = doctor();
    const el = $('doctor');
    if (!R.done.call) {
      el.className = 'card doctor empty';
      el.innerHTML = '<span class="doc-av">' + icon('steth') + '</span><div><p class="doc-name">Aucun médecin contacté</p><p class="small muted">Le bon médecin est appelé automatiquement dès qu’un risque atteint 60.</p></div>';
      return;
    }
    el.className = 'card doctor';
    el.innerHTML =
      '<span class="doc-av" aria-hidden="true">' + d.initials + '</span>' +
      '<div><p class="doc-name">' + esc(d.name) + '</p><p class="doc-spec">' + esc(cap(d.spec)) + '</p>' +
      '<p class="doc-st">' + (R.done.rdv ? icon('check') + 'Contacté · résumé reçu' : icon('phone') + 'Appel en cours…') + '</p>' +
      (R.done.rdv ? '<p class="doc-rdv">' + icon('calendar') + 'Rendez-vous : ' + esc(R.rdv) + ' · 10h00 · ' + esc(T().service) + '</p>' : '') +
      (R.accepted ? '<p class="doc-ok">' + icon('check') + 'Patient accepté par le médecin</p>' : '') +
      (R.done.confirm ? '<p class="doc-ok">' + icon('check') + 'Rendez-vous confirmé par le patient</p>' : '') +
      '</div>';
  }

  /* ---------- Carte « Résumé NanoSentinel » ---------- */
  function summaryCard(r) {
    const v = Math.round(Math.max(S.risk[r], 60));
    const h = S.rh[r].slice(-30);
    const d30 = Math.round(h[h.length - 1] - h[0]);
    const pts = h.map((x, i) => (i * (100 / (h.length - 1))).toFixed(1) + ',' + (28 - (x / 100) * 26).toFixed(1)).join(' ');
    const mk = P.RISKS[r].markers.concat('infl').filter((k) => S.mlevel[k] !== 'ok');
    const list = (mk.length ? mk : P.RISKS[r].markers).map((k) => {
      const m = P.M[k];
      return '<li>' + esc(m.label) + ' : <b>' + U.fmt(S.m[k], m.dec) + ' ' + esc(m.unit) + '</b>' + (S.mlevel[k] === 'crit' ? ' <span class="t-crit">alerte</span>' : S.mlevel[k] === 'warn' ? ' <span class="t-warn">surveillance</span>' : '') + '</li>';
    }).join('');
    return (
      '<div class="sumcard" aria-label="Résumé NanoSentinel">' +
      '<p class="sum-h">' + icon('file') + 'Résumé NanoSentinel · #A-4471</p>' +
      '<dl>' +
      '<div><dt>Risque</dt><dd>' + esc(P.RISKS[r].name) + '</dd></div>' +
      '<div><dt>Valeur / seuil</dt><dd><b class="t-crit">' + v + '/100</b> · seuil 60</dd></div>' +
      '<div><dt>Marqueurs dépassés</dt><dd><ul>' + list + '</ul></dd></div>' +
      '<div><dt>Tendance 30 jours</dt><dd><svg class="sum-spark" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true"><line x1="0" y1="12.4" x2="100" y2="12.4"/><polyline points="' + pts + '"/></svg>' + (d30 >= 0 ? '+' : '') + d30 + ' points</dd></div>' +
      '<div><dt>Détection</dt><dd>' + esc(T().before) + ' avant les symptômes</dd></div>' +
      '</dl></div>'
    );
  }

  /* ---------- Séquence d'alerte (≈ 8 s) ---------- */
  function runAlert(r) {
    const t = T(), d = doctor();
    R.rdv = U.ddmm(P.dateOf(S.tick + 1));
    // 1. Message au porteur
    typing('me', 'ns', 900, () => {
      push('me', { dir: 'out', text: t.patient, ch: ['Application', 'SMS'], prio: 'warn',
        btns: [{ l: 'Confirmer le rendez-vous', a: 'confirm' }, { l: 'Proposer un autre créneau', a: 'other' }] });
      if (!R.done.patient) R.done.patient = U.nowTime();
      renderLog();
    });
    // 2. Message structuré au médecin
    later(1500, () => typing('doc', 'ns', 800, () => {
      push('doc', { dir: 'out', text: 'Patient #A-4471, 38 ans. ' + P.RISKS[r].name + ' au-dessus du seuil d’alerte. Rendez-vous proposé : ' + R.rdv + ' à 10h.',
        ch: ['Application', 'SMS', 'E-mail'], prio: 'crit', card: summaryCard(r),
        btns: [{ l: 'Accepter le patient', a: 'accept' }, { l: 'Demander des examens', a: 'exams' }] });
      R.done.sms = U.nowTime();
      renderLog();
    }));
    // 3. Appel automatique
    later(3300, () => {
      const m = push('doc', { dir: 'out', kind: 'call', live: true, text: 'Appel automatique au ' + d.name, sub: 'Appel en cours…', ch: ['Appel'], prio: 'crit' });
      R.done.call = U.nowTime();
      renderLog(); renderDoctor();
      later(1100, () => { m.live = false; m.sub = '00:42 · décroché'; renderAll(); });
    });
    // 4. Réponse du médecin
    later(4600, () => typing('doc', 'doc', 2000, () => {
      push('doc', { dir: 'in', text: t.reply.replace('{rdv}', R.rdv) });
    }));
    // 5. Carte de rendez-vous
    later(7000, () => {
      push('me', { dir: 'out', kind: 'cal', text: R.rdv, service: t.service, ch: ['Application'], prio: 'info',
        btns: [{ l: 'Ajouter au calendrier', a: 'cal' }] });
      R.done.rdv = U.nowTime();
      renderLog(); renderDoctor();
    });
    // 6. Autorités (anonymisé)
    later(8000, () => {
      push('auth', { dir: 'out', text: 'Zone Nouakchott · 1 signal précoce · aucune identité transmise.', ch: ['Application'], prio: 'info' });
      R.auth = true;
      R.done.auth = U.nowTime();
      renderLog();
    });
    // Proche de confiance (si autorisé)
    later(8600, () => {
      if (!R.proche) return;
      push('proche', { dir: 'out', text: 'Avec l’accord de #A-4471 : un rendez-vous médical est prévu le ' + R.rdv + '. Rien d’urgent.', ch: ['SMS'], prio: 'info' });
    });
  }

  /* ---------- Boutons dans les messages ---------- */
  function onAction(btn) {
    const c = conv(R.sel);
    const m = c.msgs[Number(btn.dataset.m)];
    if (!m || m.used) return;
    const a = btn.dataset.a;
    const t = T();
    if (a === 'confirm') {
      m.used = 'Rendez-vous confirmé';
      R.done.confirm = U.nowTime();
      push('me', { dir: 'in', text: 'Je confirme le rendez-vous du ' + (R.rdv || '—') + ' à 10h.' });
      later(700, () => push('doc', { dir: 'out', text: 'Le patient #A-4471 a confirmé le rendez-vous du ' + R.rdv + ' à 10h.', ch: ['Application'], prio: 'info' }));
    } else if (a === 'other') {
      m.used = 'Autre créneau demandé';
      const d2 = U.ddmm(P.dateOf(S.tick + 2));
      push('me', { dir: 'in', text: 'Je préfère un autre créneau, s’il vous plaît.' });
      later(1200, () => push('me', { dir: 'out', text: 'Nouveau créneau proposé : ' + d2 + ' à 14h. Répondez « oui » dans l’application pour confirmer.', ch: ['Application', 'SMS'], prio: 'info' }));
    } else if (a === 'accept') {
      m.used = 'Patient accepté';
      R.accepted = true;
      push('doc', { dir: 'in', text: t.accept.replace('{rdv}', R.rdv) });
    } else if (a === 'exams') {
      m.used = 'Examens demandés';
      push('doc', { dir: 'in', text: t.exams });
    } else if (a === 'cal') {
      m.used = 'Ajouté au calendrier';
    }
    renderAll();
    const first = $('chat').querySelector('.msg:last-child button:not([disabled])');
    if (first) first.focus();
    else $('chat').focus();
  }

  /* ---------- Mise à jour à chaque seconde ---------- */
  function update() {
    const sc = S.sc;
    if (sc && (!R.run || R.run.start !== sc.start)) {
      reset(true);
      R.run = sc;
      convs = baseConvs();
      renderAll();
    }
    if (!sc || !R.run) return;
    const r = sc.risk;
    if (!R.warnSent && S.rlevel[r] === 'warn' && sc.t < P.HOLD_END) {
      R.warnSent = true;
      push('me', { dir: 'out', text: P.RISKS[r].name + ' en surveillance (' + Math.round(S.risk[r]) + '/100). Contrôle conseillé dans 1 mois.', ch: ['Application'], prio: 'warn' });
      R.done.patient = U.nowTime();
      renderLog();
    }
    if (!R.critSent && S.rlevel[r] === 'crit') {
      R.critSent = true;
      runAlert(r);
    }
    if (!R.neutralSent && sc.t >= P.HOLD_END && R.critSent) {
      R.neutralSent = true;
      later(R.done.auth ? 0 : 3000, () => push('me', { dir: 'out', text: 'Bonne nouvelle : la menace est neutralisée. Les valeurs reviennent à la normale. Gardez votre rendez-vous.', ch: ['Application'], prio: 'info' }));
    }
  }

  /** Retour à la normale : messages par défaut. */
  function reset(keepSel) {
    R.timers.forEach(clearTimeout);
    R.timers = [];
    R.run = null;
    R.done = {};
    R.rdv = '';
    R.warnSent = R.critSent = R.neutralSent = false;
    R.auth = R.accepted = false;
    R.typing = null;
    convs = baseConvs();
    if (!keepSel) R.sel = 'me';
    renderAll();
  }

  function init(cb) {
    onChange = cb || onChange;
    convs = baseConvs();
    $('convs').addEventListener('click', (e) => {
      const b = e.target.closest('.conv');
      if (!b) return;
      R.sel = b.dataset.c;
      renderAll();
      const again = $('convs').querySelector('.conv[data-c="' + R.sel + '"]');
      if (again) again.focus();
    });
    $('convs').addEventListener('change', (e) => {
      if (e.target.id !== 'opt-proche') return;
      R.proche = e.target.checked;
      renderAll();
      $('opt-proche').focus();
    });
    $('chat').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-a]');
      if (b && !b.disabled) onAction(b);
    });
    $('chat').setAttribute('tabindex', '0');
    $('scenario').addEventListener('change', () => { if (!R.run) { convs = baseConvs(); renderAll(); } });
    renderAll();
  }

  window.NSMsg = {
    init, update, reset,
    onShow: renderAll,
    unread: () => convs.reduce((n, c) => n + (c.id === 'proche' && !R.proche ? 0 : c.unread), 0),
    authSent: () => R.auth
  };
})();
