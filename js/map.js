/* =========================================================================
   NanoSentinel 2046 — Version personnelle — map.js
   Carte mondiale (contexte) : 6 zones, porteurs protégés, point personnel
   #A-4471 à Nouakchott. Hors connexion : seule la liste des zones s'affiche.
   ========================================================================= */
(function () {
  'use strict';

  const U = window.NSU;
  const $ = U.$;

  const ZONES = [
    { id: 'nkc', name: 'Nouakchott', ll: [18.08, -15.98], n: '1,4 M', r: 7, dir: 'right' },
    { id: 'dkr', name: 'Dakar', ll: [14.69, -17.44], n: '4,1 M', r: 8, dir: 'bottom' },
    { id: 'par', name: 'Paris', ll: [48.86, 2.35], n: '11 M', r: 10, dir: 'right' },
    { id: 'cai', name: 'Le Caire', ll: [30.04, 31.24], n: '22 M', r: 12, dir: 'right' },
    { id: 'nyc', name: 'New York', ll: [40.71, -74.0], n: '19 M', r: 11, dir: 'right' },
    { id: 'tyo', name: 'Tokyo', ll: [35.68, 139.69], n: '37 M', r: 14, dir: 'left' }
  ];
  const BASE_ALERTS = 1284;
  const COL = { ok: '#22D3A0', warn: '#FF9A3D' };

  let map = null, layers = {}, alertOn = null, kpiPlus = null, failed = false;

  function tipHtml(z, on) {
    return '<b>' + z.name + '</b> · ' + z.n + ' porteurs protégés' + (on && z.id === 'nkc' ? '<br><span class="tt-warn">1 signal anonymisé transmis</span>' : '');
  }

  function renderList() {
    $('zones').innerHTML = ZONES.map((z) => {
      const on = alertOn && z.id === 'nkc';
      return (
        '<li class="zone' + (on ? ' z-warn' : '') + '"><span class="z-dot" aria-hidden="true"></span>' +
        '<div><strong>' + z.name + '</strong><small>' + z.n + ' porteurs protégés' + (z.id === 'nkc' ? ' · dont vous (#A-4471)' : '') + '</small></div>' +
        '<span class="z-st">' + (on ? '1 signal anonymisé transmis' : 'Normal') + '</span></li>'
      );
    }).join('');
  }

  function build() {
    if (map || failed) return;
    if (typeof window.L === 'undefined') {
      failed = true;
      $('map').innerHTML = '<p class="map-off">' + U.icon('globe') + 'Carte indisponible hors connexion. La liste des zones reste à jour.</p>';
      $('map').classList.add('off');
      return;
    }
    const L = window.L;
    map = L.map('map', { scrollWheelZoom: false, worldCopyJump: true, minZoom: 1, maxZoom: 6, zoomSnap: 0.5 });
    let errs = 0, swapped = false;
    const osm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 6, className: 'osm-dark', attribution: '© OpenStreetMap'
    }).addTo(map);
    osm.on('tileerror', () => {
      if (swapped || ++errs < 4) return;
      swapped = true;
      map.removeLayer(osm);
      L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}', {
        maxZoom: 6, attribution: '© Esri'
      }).addTo(map);
    });
    ZONES.forEach((z) => {
      const c = L.circleMarker(z.ll, { radius: z.r, color: COL.ok, weight: 2, fillColor: COL.ok, fillOpacity: 0.28 }).addTo(map);
      c.bindTooltip(tipHtml(z, false), { permanent: true, direction: z.dir, className: 'zone-tt', offset: z.dir === 'left' ? [-6, 0] : z.dir === 'bottom' ? [0, 6] : [6, 0] });
      layers[z.id] = c;
    });
    const me = L.marker([20.6, -13.4], {
      icon: L.divIcon({ className: 'me-dot', html: '<span></span>', iconSize: [14, 14] }),
      keyboard: true, title: 'Vous · porteur #A-4471', alt: 'Vous · porteur #A-4471'
    }).addTo(map);
    me.bindTooltip('Vous · porteur #A-4471', { direction: 'top', offset: [0, -8] });
    fit();
    paint();
  }

  function fit() {
    if (!map) return;
    map.invalidateSize();
    map.fitBounds(ZONES.map((z) => z.ll), { padding: [30, 30], maxZoom: 3 });
  }

  function paint() {
    renderList();
    const k = $('kpi-alerts');
    const val = BASE_ALERTS + (kpiPlus ? 1 : 0);
    k.textContent = val.toLocaleString('fr-FR');
    k.classList.toggle('kpi-up', !!kpiPlus);
    if (!map) return;
    ZONES.forEach((z) => {
      const on = alertOn && z.id === 'nkc';
      const c = layers[z.id];
      c.setStyle({ color: on ? COL.warn : COL.ok, fillColor: on ? COL.warn : COL.ok });
      c.setTooltipContent(tipHtml(z, on));
    });
  }

  /** Appelée chaque seconde ; ne redessine que si l'état change. */
  function update(on, plus) {
    if (on === alertOn && plus === kpiPlus) return;
    alertOn = on;
    kpiPlus = plus;
    paint();
  }

  function onShow() {
    if (!map && !failed) build();
    else if (map) fit();
  }

  window.NSMap = { update, onShow };
})();
