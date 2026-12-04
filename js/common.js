/* =========================================================================
   NanoSentinel 2046 — Version personnelle — common.js
   Petits outils d'affichage partagés par toutes les pages.
   ========================================================================= */
(function () {
  'use strict';

  const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fmt = (x, dec) => Number(x).toLocaleString('fr-FR', { minimumFractionDigits: dec, maximumFractionDigits: dec });
  const icon = (n, cls) => '<svg class="ic' + (cls ? ' ' + cls : '') + '" aria-hidden="true"><use href="#i-' + n + '"/></svg>';
  const nowTime = () => new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  const ddmm = (d) => String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0');
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const visible = (el) => !!(el && el.offsetParent !== null && el.clientWidth > 0);

  /** Transition douce d'un nombre affiché. */
  function tween(el, to, dec) {
    const from = el._v == null ? to : el._v;
    el._v = to;
    cancelAnimationFrame(el._raf);
    if (reduced() || !visible(el) || Math.abs(to - from) < Math.pow(10, -dec) / 2) {
      el.textContent = fmt(to, dec);
      return;
    }
    const t0 = performance.now();
    const f = (now) => {
      const k = Math.min(1, (now - t0) / 700);
      el.textContent = fmt(from + (to - from) * (1 - Math.pow(1 - k, 3)), dec);
      if (k < 1) el._raf = requestAnimationFrame(f);
    };
    el._raf = requestAnimationFrame(f);
  }

  /** Mini-courbe canvas (avec ligne de seuil facultative). */
  function spark(canvas, values, color, span, line) {
    if (!visible(canvas)) return;
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth, h = canvas.clientHeight || 34;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (values.length < 2) return;
    let min = Math.min.apply(null, values), max = Math.max.apply(null, values);
    if (max - min < span) { const c = (max + min) / 2; min = c - span / 2; max = c + span / 2; }
    const X = (i) => 2 + (i / (values.length - 1)) * (w - 6);
    const Y = (v) => h - 4 - ((v - min) / (max - min)) * (h - 8);
    if (line != null && line >= min && line <= max) {
      ctx.strokeStyle = 'rgba(242,73,90,.5)';
      ctx.setLineDash([3, 3]);
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(0, Y(line)); ctx.lineTo(w, Y(line)); ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.8;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    values.forEach((v, i) => (i ? ctx.lineTo(X(i), Y(v)) : ctx.moveTo(X(i), Y(v))));
    ctx.stroke();
    const li = values.length - 1;
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(X(li), Y(values[li]), 2.6, 0, Math.PI * 2); ctx.fill();
  }

  window.NSU = { reduced, fmt, icon, nowTime, ddmm, esc, visible, tween, spark, $: (id) => document.getElementById(id) };
})();
