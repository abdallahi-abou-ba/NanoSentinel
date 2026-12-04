/* =========================================================================
   NanoSentinel 2046 — Version personnelle — body.js
   Silhouette du porteur (SVG). Les points = nanocapteurs qui circulent
   dans les vaisseaux. En alerte, l'organe ou la zone concernée s'allume
   (orange en surveillance, rouge en alerte) et les nanocapteurs convergent.
   ========================================================================= */
(function () {
  'use strict';

  const SVGNS = 'http://www.w3.org/2000/svg';
  const N = 16;
  const ZONES = {
    lung: { x: 86, y: 116, rx: 12, ry: 18, name: 'poumon' },
    liver: { x: 114, y: 152, rx: 14, ry: 9, name: 'foie' },
    heart: { x: 106, y: 120, rx: 9, ry: 9, name: 'cœur et vaisseaux' },
    airways: { x: 100, y: 84, rx: 9, ry: 14, name: 'voies respiratoires' }
  };
  const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let svg, dots, zoneEl, zone = null, level = 'ok', raf = 0, t0 = 0;

  function create(container) {
    container.innerHTML =
      '<svg class="body-svg" viewBox="0 0 200 360" role="img" aria-labelledby="body-t body-d">' +
      '<title id="body-t">Silhouette du porteur #A-4471</title>' +
      '<desc id="body-d">Les points lumineux sont des nanocapteurs qui circulent dans le sang.</desc>' +
      '<defs>' +
      '<radialGradient id="b-glow" cx="50%" cy="40%" r="60%"><stop offset="0" stop-color="#2DD4E0" stop-opacity=".14"/><stop offset="1" stop-color="#2DD4E0" stop-opacity="0"/></radialGradient>' +
      '<filter id="b-blur" x="-80%" y="-80%" width="260%" height="260%"><feGaussianBlur stdDeviation="5"/></filter>' +
      '</defs>' +
      '<ellipse cx="100" cy="175" rx="95" ry="172" fill="url(#b-glow)"/>' +
      '<circle class="b-shape" cx="100" cy="40" r="26"/>' +
      '<path class="b-shape" d="M100 68c-12 0-16 6-16 12l-24 8c-12 4-16 12-18 24l-8 78c-1 8 10 10 12 2l12-70h4l2 78-4 130c-1 12 16 14 18 2l14-110h16l14 110c2 12 19 10 18-2l-4-130 2-78h4l12 70c2 8 13 6 12-2l-8-78c-2-12-6-20-18-24l-24-8c0-6-4-12-16-12z"/>' +
      '<ellipse class="b-organ" cx="86" cy="116" rx="11" ry="17"/><ellipse class="b-organ" cx="114" cy="116" rx="11" ry="17"/>' +
      '<ellipse class="b-organ" cx="114" cy="152" rx="13" ry="8"/>' +
      '<circle class="b-heart" cx="106" cy="122" r="5"/>' +
      '<path class="b-vessel" d="M100 62C114 100 118 150 112 200c-4 30-24 30-26 0C82 150 86 100 100 62z"/>' +
      '<path class="b-vessel" d="M72 92c-14 6-18 30-22 60-2 14-4 24-6 34"/>' +
      '<path class="b-vessel" d="M128 92c14 6 18 30 22 60 2 14 4 24 6 34"/>' +
      '<path class="b-vessel" d="M92 210c-4 40-6 80-8 120"/>' +
      '<path class="b-vessel" d="M108 210c4 40 6 80 8 120"/>' +
      '<g class="b-zone"><ellipse class="b-zone-glow" filter="url(#b-blur)"/><ellipse class="b-zone-core"/></g>' +
      '<g class="b-dots"></g>' +
      '</svg>';
    svg = container.querySelector('svg');
    zoneEl = svg.querySelector('.b-zone');
    const paths = Array.from(svg.querySelectorAll('.b-vessel'));
    const g = svg.querySelector('.b-dots');
    dots = [];
    for (let i = 0; i < N; i++) {
      const p = paths[i % paths.length];
      const el = document.createElementNS(SVGNS, 'circle');
      el.setAttribute('r', '2.4');
      g.appendChild(el);
      const d = { el, p, len: p.getTotalLength(), off: Math.random(), speed: 0.05 + Math.random() * 0.04, a: (i / N) * Math.PI * 2, rad: 0.8 + (i % 3) * 0.45 };
      const pt = p.getPointAtLength(d.off * d.len);
      d.x = pt.x;
      d.y = pt.y;
      dots.push(d);
    }
    draw(0, true);
    t0 = performance.now();
    loop();
    window.matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', loop);
  }

  function targetOf(d, t) {
    if (zone && level !== 'ok') {
      const z = ZONES[zone];
      const a = d.a + (reduced() ? 0 : t * 0.9);
      return { x: z.x + Math.cos(a) * (z.rx + 4) * d.rad, y: z.y + Math.sin(a) * (z.ry + 4) * d.rad };
    }
    const f = (((d.off + (reduced() ? 0 : t * d.speed)) % 1) + 1) % 1;
    const u = f < 0.5 ? f * 2 : 2 - f * 2; // aller-retour le long du vaisseau
    return d.p.getPointAtLength(u * d.len);
  }

  function draw(t, snap) {
    dots.forEach((d) => {
      const g = targetOf(d, t);
      const k = snap ? 1 : zone && level !== 'ok' ? 0.06 : 0.12;
      d.x += (g.x - d.x) * k;
      d.y += (g.y - d.y) * k;
      d.el.setAttribute('cx', d.x.toFixed(1));
      d.el.setAttribute('cy', d.y.toFixed(1));
    });
  }

  function loop() {
    cancelAnimationFrame(raf);
    if (reduced()) {
      draw(0, true);
      return;
    }
    const frame = (now) => {
      draw((now - t0) / 1000, false);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
  }

  /** zone : 'lung' | 'liver' | 'heart' | 'airways' | null ; lvl : 'ok' | 'warn' | 'crit'. */
  function setZone(z, lvl) {
    if (z === zone && lvl === level) return;
    zone = z;
    level = lvl;
    const on = !!z && lvl !== 'ok';
    zoneEl.setAttribute('class', 'b-zone' + (on ? ' on lvl-' + lvl : ''));
    if (z) {
      const Z = ZONES[z];
      zoneEl.querySelectorAll('ellipse').forEach((e, i) => {
        e.setAttribute('cx', Z.x);
        e.setAttribute('cy', Z.y);
        e.setAttribute('rx', Z.rx + (i ? 0 : 6));
        e.setAttribute('ry', Z.ry + (i ? 0 : 6));
      });
    }
    if (reduced()) draw(0, true);
  }

  window.NSBody = { create, setZone, ZONES };
})();
