// NAVI Drop: small-item delivery inside the visitor guide, Swiggy-style: it delivers to where you
// are (phone GPS or a tapped spot), snapped to the nearest safe drop point. Simulated end to end (operator
// approval, drone, telemetry); routes come from the real campus graph, from the Central Pad.
const L = window.L;
import { DeviceLocation } from './sensors.js';

export const DROP = Object.freeze({
  baseNode: 50,          // the single pickup and launch spot: Central Pad
  baseName: 'Central Pad',
  rangeM: 500,           // what the current build can see and the RC radio reaches
  rangeExtM: 900,        // battery-limited; needs long-range telemetry and a spotter
  // Delivery flight profile (planning estimates). No visitor walks under a delivery, so the drone
  // flies at cruise speed instead of walking pace.
  climbMps: 2.5, descentMps: 1.5, spoolS: 5, settleS: 4, heightM: 15,
  // Delivery speeds. Standard = ArduPilot's default waypoint speed (WPNAV_SPEED 1000 cm/s).
  // Express = about the realistic top speed of this F450 (A2212 1000KV, 1045 props, 3S) carrying the
  // box; it needs WPNAV_SPEED raised to 1500 and test flights. Both are estimates until measured.
  speeds: {
    standard: { label: 'Standard', cruiseMps: 10, accelMps2: 2, drainPctS: 0.12, stopM: 20 },
    express: { label: 'Express', cruiseMps: 15, accelMps2: 3, drainPctS: 0.16, stopM: 40 }
  },
  hoverDrainPctS: 0.115, // about 14 A from 3300 mAh
  boxG: 80, maxG: 300,
  snapMaxM: 150          // a drop point must be within this of you; the drone never lands on a raw phone fix
});

export const ITEMS = [
  { id: 'para', name: 'Paracetamol strip', note: '10 tablets, OTC', g: 20, ic: 'pill' },
  { id: 'ors', name: 'ORS sachets ×2', note: 'Oral rehydration', g: 45, ic: 'drop' },
  { id: 'aid', name: 'Plasters & antiseptic', note: 'Small wound kit', g: 60, ic: 'band' },
  { id: 'kit', name: 'First-aid pouch', note: 'Gauze, tape, wipes', g: 150, ic: 'plus' },
  { id: 'noodle', name: 'Cup noodles (sealed, dry)', note: 'Add hot water yourself', g: 75, ic: 'cup' },
  { id: 'docs', name: 'Document envelope', note: 'A4, up to 10 sheets', g: 50, ic: 'doc' }
];
const ITEM_SVG = {
  pill: '<path d="M11.5 18.5l7-7a4.2 4.2 0 0 0-6-6l-7 7a4.2 4.2 0 0 0 6 6zM9 9l6 6"/>',
  plus: '<rect x="4" y="6" width="16" height="13" rx="2.5"/><path d="M12 9.5v6M9 12.5h6M9 6V4.5h6V6"/>',
  drop: '<path d="M12 3.5c3 4 5.5 6.8 5.5 9.8a5.5 5.5 0 0 1-11 0c0-3 2.5-5.8 5.5-9.8z"/>',
  band: '<rect x="3" y="9" width="18" height="6" rx="3" transform="rotate(-35 12 12)"/>',
  cup: '<path d="M5 8h14l-1.6 11.2a2 2 0 0 1-2 1.8H8.6a2 2 0 0 1-2-1.8zM4 8h16M9 4.5c0 1 1 1 1 2M13 4.5c0 1 1 1 1 2"/>',
  doc: '<path d="M7 3.5h7l4 4V20a.5.5 0 0 1-.5.5h-10A.5.5 0 0 1 7 20zM14 3.5V8h4M9.5 12h5M9.5 15h5"/>'
};
const STAGES = [
  ['placed', 'Order placed', 'Waiting for the operator'],
  ['approved', 'Approved by operator', 'Weather, battery and payload checked (simulated)'],
  ['loading', 'Loading at the Central Pad', 'Item sealed in the box, latch closed'],
  ['flight', 'On the way', `Flying the campus corridor at ${DROP.heightM} m`],
  ['arrived', 'Landed at drop point', 'Open the box from the app'],
  ['delivered', 'Delivered', 'Latch opened, item collected'],
  ['return', 'Drone back at the Central Pad', 'Ready for the next flight']
];

/**
 * Wire NAVI Drop into the app. ctx: { VIEWS, ACTIONS, go, render, map, campus, settings, esc, icon,
 * announce, haptic, chime, fmtDist, fmtDuration, getScreen }
 */
export function installDrop(ctx) {
  const { VIEWS, ACTIONS, go, render, map, campus, settings, esc, icon, announce, haptic, chime, fmtDist, fmtDuration } = ctx;
  const base = campus.node(DROP.baseNode);
  // Safe drop points: destination entrances and proposed pad sites (open, outdoor, on the path
  // graph). A phone fix only chooses which one; the drone never lands on the raw fix itself.
  const byNode = new Map();
  for (const d of campus.destinations) for (const e of d.entrances) { const x = byNode.get(e); if (x) { if (!x.names.includes(d.name)) x.names.push(d.name); } else byNode.set(e, { node: e, names: [d.name], sub: d.category }); }
  for (const p of campus.pads) if (!byNode.has(p.node)) byNode.set(p.node, { node: p.node, names: [p.kind === 'junction' ? `${p.name.replace(/ pad$/, '')}` : p.name], sub: p.kind === 'junction' ? 'Path drop point' : 'Pad' });
  const dests = [...byNode.values()].filter(x => x.node !== DROP.baseNode).map(x => {
    const path = campus.path(DROP.baseNode, x.node);
    return { id: 'n' + x.node, node: x.node, name: x.names.join(' / '), sub: x.sub, path, dist: path ? path.lengthM : Infinity, ll: campus.node(x.node).ll };
  }).filter(x => x.path);
  const hav = (a, b) => map.map.distance(a, b);
  /** Nearest drop point to a position, plus the nearest one within range if that is different. */
  function snap(ll) {
    const sorted = dests.map(d => ({ d, walk: hav(ll, d.ll) })).sort((a, b) => a.walk - b.walk);
    const near = sorted[0], inRange = sorted.find(x => x.d.dist <= DROP.rangeM);
    return { near, inRange: inRange && inRange !== near && inRange.walk <= DROP.snapMaxM ? inRange : null };
  }
  const D = { speedMode: settings.get('drop.speed', 'standard'), cart: Object.fromEntries(ITEMS.map(i => [i.id, 0])), destId: null, loc: null, locMode: null, gps: null, active: null, timers: [], raf: 0, history: settings.get('drop.history', []) };
  D.cart.para = 1; D.cart.ors = 1;
  const itemsG = () => ITEMS.reduce((s, i) => s + i.g * D.cart[i.id], 0);
  const speed = () => settings.get('demoSpeed', 1) >= 3 ? settings.get('demoSpeed', 1) : 1;
  const dest = () => dests.find(d => d.id === D.destId) || null;
  const mode = () => DROP.speeds[D.speedMode] ? D.speedMode : 'standard';
  const flightS = (d, m = D.active?.speed || mode()) => profile(d.dist, DROP.speeds[m]).total;
  const busy = () => D.active && !D.active.finished;

  /* ---------- map layer: base, 500 m ring, drop points, route ---------- */
  const layer = L.layerGroup(), routeLayer = L.layerGroup();
  L.circle(base.ll, { radius: DROP.rangeM, className: 'drop-ring', interactive: false }).addTo(layer);
  L.marker(base.ll, { icon: L.divIcon({ className: 'mk-base', html: '<span>+</span>', iconSize: [26, 26], iconAnchor: [13, 13] }), keyboard: false, title: `NAVI Drop pickup · ${DROP.baseName}` }).addTo(layer);
  for (const d of dests) {
    L.circleMarker(d.ll, { radius: 6, weight: 2.5, className: d.dist <= DROP.rangeM ? 'drop-pt' : 'drop-pt far', bubblingMouseEvents: false })
      .bindTooltip(`${d.name} · drop point · ${Math.round(d.dist)} m flight${d.dist > DROP.rangeM ? ' (out of range)' : ''}`, { direction: 'top' })
      .on('click', () => { if (ctx.getScreen() === 'drop') selectDest(d.id); })
      .addTo(layer);
  }
  const locLayer = L.layerGroup();
  layer.addLayer(routeLayer); layer.addLayer(locLayer);
  /** You: accuracy circle, dot, and a dashed walking line to the drop point. */
  function drawLoc() {
    locLayer.clearLayers();
    const l = D.loc; if (!l) return;
    if (l.accuracyM) L.circle(l.ll, { radius: l.accuracyM, className: 'acc', interactive: false }).addTo(locLayer);
    L.marker(l.ll, { icon: L.divIcon({ className: 'mk-visitor', html: '<span></span>', iconSize: [22, 22], iconAnchor: [11, 11] }), keyboard: false, title: l.source === 'gps' ? 'You (phone GPS)' : 'You (pinned spot)', zIndexOffset: 500 }).addTo(locLayer);
    const d = D.active ? dests.find(x => x.id === D.active.destId) : dest();
    if (d) L.polyline([l.ll, d.ll], { className: 'walk-line', interactive: false }).addTo(locLayer);
  }
  // In Drop mode the map shows the delivery base, range ring and drop points instead of guide pads.
  const showLayer = on => {
    if (on && !map.map.hasLayer(layer)) { layer.addTo(map.map); map.showPads = false; map.renderPads(); }
    if (!on && map.map.hasLayer(layer)) { map.map.removeLayer(layer); map.showPads = settings.get('layers', {}).pads !== false; map.renderPads(); }
  };
  function drawRoute() {
    routeLayer.clearLayers();
    const d = D.active ? dests.find(x => x.id === D.active.destId) : dest();
    if (!d?.path) return;
    const out = d.dist > DROP.rangeM;
    L.polyline(d.path.coords, { weight: 10, className: 'rt-glow', interactive: false }).addTo(routeLayer);
    L.polyline(d.path.coords, { weight: 4, className: out ? 'rt-unguided' : 'rt-drop', interactive: false }).addTo(routeLayer);
    L.marker(d.ll, { icon: L.divIcon({ className: 'mk-dest', html: '<span></span>', iconSize: [28, 28], iconAnchor: [14, 26] }), keyboard: false, title: d.name }).addTo(routeLayer);
  }
  function fit() { const d = dest(); map.fitTo(d?.path ? [...d.path.coords, base.ll, ...(D.loc && !D.loc.outsideM ? [D.loc.ll] : [])] : [base.ll, ...dests.filter(x => x.dist <= DROP.rangeM).map(x => x.ll)]); }

  function selectDest(id, { manual = true } = {}) {
    if (busy()) return;
    D.destId = id || null; if (manual) D.manualPick = !!id;
    drawRoute(); drawLoc(); fit(); render();
  }

  /** A new position for "you": GPS fix or tapped spot. Snaps to the nearest drop point. */
  function setLoc(loc) {
    const out = campus.outsideM(loc.ll);
    D.loc = { ...loc, outsideM: out > campus.config.fenceBufferM ? out : 0, at: Date.now() };
    if (busy()) { drawLoc(); patchLoc(); return; }                 // never re-route a delivery in flight
    if (D.loc.outsideM) { drawLoc(); render(); return; }
    const { near } = snap(loc.ll);
    D.snap = snap(loc.ll);
    const target = near.walk <= DROP.snapMaxM ? near.d.id : null;
    const changed = target !== D.destId;
    if (!D.manualPick || !D.destId) D.destId = target;
    drawRoute(); drawLoc();
    if (changed || !D.shown) { D.shown = true; fit(); render(); } else patchLoc();
  }
  function startGps() {
    D.gps?.stop();
    D.locMode = 'gps'; D.locErr = null; D.manualPick = false; render();
    D.gps = new DeviceLocation({
      onSample: s => setLoc({ source: 'gps', ll: [s.lat, s.lon], accuracyM: s.accuracyM }),
      onError: code => { if (!D.loc || D.loc.source !== 'gps') { D.locErr = code; D.gps?.stop(); D.gps = null; render(); } }
    });
    D.gps.start();
  }
  function stopGps() { D.gps?.stop(); D.gps = null; }
  const ago = t => { const s = Math.round((Date.now() - t) / 1000); return s < 2 ? 'just now' : s < 60 ? `${s} s ago` : `${Math.floor(s / 60)} min ago`; };
  function locMeta() {
    const l = D.loc, d = dest();
    if (!l) return '';
    const src = l.source === 'gps' ? `Phone GPS ±${Math.round(l.accuracyM)} m · ${ago(l.at)}` : 'Pinned on the map';
    return d ? `${src} · walk ${Math.round(hav(l.ll, d.ll))} m to the drop point` : src;
  }
  function patchLoc() { const el = document.getElementById('drop-loc-meta'); if (el) el.textContent = locMeta(); const w = document.getElementById('drop-walk'); if (w) w.textContent = walkText(); }
  function walkText() { const a = D.active, d = a && dests.find(x => x.id === a.destId); return d && D.loc ? `Head to ${d.name}: ${Math.round(hav(D.loc.ll, d.ll))} m from you.` : d ? `Meet the drone at ${d.name}.` : ''; }

  /* ---------- "Deliver to" bar ---------- */
  function deliverTo(d) {
    const l = D.loc;
    const errs = { denied: 'Location permission is off. Allow it for this site, or tap the map where you are.', unavailable: 'Your phone could not get a position. Try outdoors, or tap the map where you are.', timeout: 'Finding your position took too long. Try again, or tap the map.', insecure: 'Location needs a secure (https) page.', unsupported: 'This browser cannot share location. Tap the map where you are.' };
    let body;
    if (l?.outsideM) body = `<b>You're outside VIT Chennai</b><small>About ${fmtDist(l.outsideM)} from campus. NAVI Drop only delivers on campus: tap a spot on the map to try it.</small>`;
    else if (d) body = `<b>${esc(d.name)}</b><small id="drop-loc-meta">${esc(locMeta() || 'Chosen drop point')}</small>`;
    else if (l && D.snap) body = `<b>No drop point near you</b><small>The nearest is ${Math.round(D.snap.near.walk)} m away (limit ${DROP.snapMaxM} m). Move closer to a building entrance or pick one below.</small>`;
    else if (D.locMode === 'gps' && !D.locErr) body = `<b>Finding your location…</b><small>Your browser may ask for permission. Your position stays on this phone.</small>`;
    else if (D.locErr) body = `<b>Location not available</b><small>${esc(errs[D.locErr] || D.locErr)}</small>`;
    else if (D.locMode === 'pin') body = `<b>Tap the map where you are</b><small>We'll find the nearest safe drop point.</small>`;
    else body = `<b>Where should NAVI deliver?</b><small>Use your location and we'll pick the nearest safe drop point.</small>`;
    const alt = D.snap?.inRange && d && d.dist > DROP.rangeM ? `<button class="btn block" style="margin-top:8px" data-act="drop-pick" data-id="${D.snap.inRange.d.id}">Use ${esc(D.snap.inRange.d.name)} instead (in range, ${Math.round(D.snap.inRange.walk)} m walk)</button>` : '';
    return `<div class="deliver-to"><span class="ic">${icon('pin')}</span><div class="dt-body"><span class="eyebrow">Deliver to</span>${body}</div></div>
      <div class="btn-row dt-actions"><button class="btn ${l?.source === 'gps' ? '' : 'primary'}" data-act="drop-gps" ${busy() ? 'disabled' : ''}>${icon('locate')} ${l?.source === 'gps' ? 'Update' : 'Use my location'}</button><button class="btn" data-act="drop-pin" ${busy() ? 'disabled' : ''}>${icon('pin')} Pick on map</button></div>
      ${alt}
      <details class="dt-list"><summary class="small">Or choose a drop point from the list</summary>
        <select id="drop-dest" aria-label="Drop point" class="drop-select" ${busy() ? 'disabled' : ''}><option value="">Choose a drop point…</option>${[...dests].sort((a, b) => D.loc && !D.loc.outsideM ? hav(D.loc.ll, a.ll) - hav(D.loc.ll, b.ll) : a.name.localeCompare(b.name)).map(x => `<option value="${esc(x.id)}" ${x.id === D.destId ? 'selected' : ''}>${esc(x.name)}${D.loc && !D.loc.outsideM ? ` · ${Math.round(hav(D.loc.ll, x.ll))} m from you` : ''}${x.dist > DROP.rangeM ? ' (out of range)' : ''}</option>`).join('')}</select></details>
      <p class="small muted" style="margin:6px 0 0">The drone lands at a safe drop point, never on your exact GPS spot (phone GPS can be 10 m or more off). In this demo your position stays on this phone.</p>`;
  }

  function speedPicker(d) {
    const sp = m => d ? fmtDuration(flightS(d, m)) : '';
    return `<p class="section-label" style="margin:14px 0 6px">Delivery speed</p>
      <div class="seg speed-seg" role="group" aria-label="Delivery speed">${Object.entries(DROP.speeds).map(([k, v]) => `<button data-act="drop-speed" data-k="${k}" aria-pressed="${mode() === k}" ${busy() ? 'disabled' : ''}><b>${v.label} · ${v.cruiseMps} m/s</b>${d ? `<small>flight ${sp(k)}</small>` : ''}</button>`).join('')}</div>
      <p class="small muted" style="margin-top:6px">${mode() === 'express'
        ? `Express flies at about this drone's realistic top speed with the box (~${DROP.speeds.express.cruiseMps} m/s, ${Math.round(DROP.speeds.express.cruiseMps * 3.6)} km/h). It uses more battery per second and needs about ${DROP.speeds.express.stopM} m to stop. Needs ArduPilot's waypoint speed raised and test flights before real use.`
        : `Standard is ArduPilot's default waypoint speed (${DROP.speeds.standard.cruiseMps} m/s, ${Math.round(DROP.speeds.standard.cruiseMps * 3.6)} km/h), about ${DROP.speeds.standard.stopM} m to stop.`}</p>`;
  }

  /* ---------- order view ---------- */
  const tabs = cur => `<div class="seg drop-tabs" role="tablist" aria-label="NAVI Drop">${[['drop', 'Order'], ['drop-track', 'Track'], ['drop-hist', 'Orders']].map(([k, l]) => `<button role="tab" data-act="goto" data-to="${k}" aria-selected="${cur === k}" aria-pressed="${cur === k}">${l}${k === 'drop-track' && busy() ? ' <span class="dot-live" aria-label="in progress"></span>' : ''}</button>`).join('')}</div>`;
  const head = (title, cur) => `<div class="sheet-head"><button class="icon-btn" data-act="goto" data-to="welcome" aria-label="Back to the visitor guide">${icon('back')}</button><h2>${title}</h2><span class="chip caution">Demo · simulated</span></div>${tabs(cur)}`;

  VIEWS.drop = {
    keepScroll: true,
    enter: () => { showLayer(true); drawRoute(); fit(); },
    html: () => {
      const tot = DROP.boxG + itemsG(), d = dest();
      const items = ITEMS.map(i => {
        const canAdd = tot + i.g <= DROP.maxG;
        return `<li class="drop-item"><span class="ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ITEM_SVG[i.ic]}</svg></span>
          <span class="nm"><b>${esc(i.name)}</b><small>${i.g} g · ${esc(i.note)}</small></span>
          <span class="qty"><button class="icon-btn" data-act="drop-dec" data-id="${i.id}" aria-label="Remove ${esc(i.name)}" ${D.cart[i.id] ? '' : 'disabled'}>${icon('minus')}</button><b aria-live="polite">${D.cart[i.id]}</b><button class="icon-btn" data-act="drop-inc" data-id="${i.id}" aria-label="Add ${esc(i.name)}" ${canAdd && !busy() ? '' : 'disabled'}>${icon('plus')}</button></span></li>`;
      }).join('');
      const fly = d ? flightS(d) : 0;
      const range = !d ? '' : d.dist < 10 ? `<p class="note bad-note">${esc(d.name)} is the pickup spot itself. Collect your items there in person.</p>` : d.dist <= DROP.rangeM
        ? `<p class="note ok-note">In range. The drone lands at ${esc(d.name)}; you open the box from the app. Arrival estimate includes about 1 min of loading.</p>`
        : d.dist <= DROP.rangeExtM
          ? `<p class="note bad-note">${esc(d.name)} is ${Math.round(d.dist)} m away. Deliveries beyond ${DROP.rangeM} m need long-range telemetry and a spotter, which this build doesn't have yet.</p>`
          : `<p class="note bad-note">${esc(d.name)} is beyond the drone's battery range (${Math.round(d.dist)} m).</p>`;
      const can = itemsG() > 0 && d && d.dist >= 10 && d.dist <= DROP.rangeM && !busy();
      const label = busy() ? 'A delivery is already in progress' : !itemsG() ? 'Add an item to order' : !d ? 'Choose a drop point' : d.dist < 10 ? 'This is the pickup spot' : d.dist > DROP.rangeM ? 'Out of range' : 'Place order';
      return `<div class="grab"></div><div class="sheet-body">${head('NAVI Drop', 'drop')}
        ${deliverTo(d)}
        <div class="between"><p class="section-label" style="margin:12px 0 6px">What do you need?</p><span class="small muted">Max ${DROP.maxG} g per flight</span></div>
        <ul class="drop-items">${items}</ul>
        <div class="wbar" aria-hidden="true"><i class="box" style="width:${DROP.boxG / DROP.maxG * 100}%"></i><i class="load" style="width:${itemsG() / DROP.maxG * 100}%"></i></div>
        <div class="between small muted mono"><span>Box ${DROP.boxG} g + items ${itemsG()} g</span><span>${tot} / ${DROP.maxG} g</span></div>
        ${d ? `<div class="metrics"><div class="metric"><small>Flight path</small><b>${fmtDist(d.dist)}</b></div><div class="metric"><small>To arrival</small><b>~${Math.max(1, Math.round((fly + 60) / 60))} min</b></div><div class="metric"><small>Cruise</small><b>${DROP.heightM} m</b></div></div>` : ''}
        ${speedPicker(d)}
        ${range}
        <p class="note" style="margin-top:10px">Every delivery is loaded and launched at the ${DROP.baseName}. Each flight is approved by an operator before take-off and only flies in fair weather. Over-the-counter items only.</p>
      </div>
      <div class="sheet-foot"><button class="btn primary block lg" data-act="drop-place" ${can ? '' : 'disabled'}>${icon('drone')} ${label}</button></div>`;
    },
    after: () => { showLayer(true); document.getElementById('drop-dest')?.addEventListener('change', e => selectDest(e.target.value)); }
  };

  /* ---------- order lifecycle (simulated) ---------- */
  const later = (ms, fn) => D.timers.push(setTimeout(fn, ms));
  const stepMs = ms => ms / Math.min(speed(), 2);
  function place() {
    const d = dest(); if (!d || busy()) return;
    const items = ITEMS.filter(i => D.cart[i.id]).map(i => ({ name: i.name, n: D.cart[i.id], g: i.g }));
    D.active = { id: 'ND-' + String(Date.now()).slice(-5), destId: d.id, dest: d.name, dist: d.dist, items, grams: DROP.boxG + itemsG(),
      otp: String(1000 + Math.floor(Math.random() * 9000)), speed: mode(), stage: 0, times: { placed: Date.now() }, finished: false, cancelled: false, battery: 100, tele: null };
    for (const i of ITEMS) D.cart[i.id] = 0;
    haptic('tap'); announce('Order placed. Waiting for the operator.');
    go('drop-track');
    later(stepMs(4000), () => awaitApproval());
  }
  /** The operator approves (or declines) each order; with auto-approve on it goes straight through. */
  function awaitApproval() {
    const a = D.active; if (!a || a.cancelled || a.stage !== 0) return;
    if (ctx.autoApprove()) { a.awaiting = false; return advance(1); }
    if (!a.awaiting) { a.awaiting = true; announce('Waiting for the operator to approve your order.'); if (ctx.getScreen() === 'drop-track') render(); }
    later(1000, awaitApproval);
  }
  function advance(s) {
    const a = D.active; if (!a || a.cancelled) return;
    a.stage = s; a.times[STAGES[s][0]] = Date.now();
    announce(STAGES[s][1]);
    if (s === 1) later(stepMs(3000), () => advance(2));
    if (s === 2) later(stepMs(5000), () => { advance(3); fly(false); });
    if (s === 4) { haptic('arrive'); chime(); }
    if (ctx.getScreen() === 'drop-track') render();
  }
  /** back: return leg. startFrac: where along the route a return starts (1 = drop point; less after an abort). */
  function fly(back, startFrac = 1, airborne = false) {
    const a = D.active, d = dests.find(x => x.id === a.destId), L = back ? startFrac * d.dist : d.dist;
    const motion = profile(L, DROP.speeds[a.speed], airborne);
    const segments = d.path.coords.slice(1).map((p, i) => dist(d.path.coords[i], p));
    a.flight = { back, startFrac, L, path: d.path, segments, motion, t0: performance.now(), dur: motion.total * 1000 / speed(), sp: speed() };
    cancelAnimationFrame(D.raf); D.raf = requestAnimationFrame(tick);
  }
  function tick(now) {
    const a = D.active; if (!a?.flight) return;
    const f = a.flight;
    const sp = DROP.speeds[a.speed], pr = f.motion;
    if (f.sp !== speed()) { const done = (now - f.t0) / f.dur; f.dur = pr.total * 1000 / speed(); f.t0 = now - done * f.dur; f.sp = speed(); }
    const u = Math.min(1, (now - f.t0) / f.dur), st = pr.at(u * pr.total);
    const along = f.L ? st.s / f.L : 1, alt = st.alt;
    const frac = f.back ? f.startFrac * (1 - along) : along;
    a.frac = frac;
    const ll = pointOn(f.path, f.segments, frac), ahead = pointOn(f.path, f.segments, frac + (f.back ? -0.02 : 0.02));
    a.ll = ll;
    if (ll[0] !== ahead[0] || ll[1] !== ahead[1]) a.heading = bearingDeg(ll, ahead);
    // Battery: hover draw while climbing and landing, more at cruise (and more again at Express).
    const dtS = Math.max(0, (now - (f.last ?? now)) / 1000) * speed(); f.last = now;
    a.battery = Math.max(0, a.battery - dtS * (st.v > 0.5 ? sp.drainPctS : st.alt > 0.05 ? DROP.hoverDrainPctS : 0.01));
    a.tele = { alt, spd: st.v, left: (1 - u) * pr.total, back: f.back };
    map.setAircraft({ ll, heading: a.heading });
    if (f.lastReadout === undefined || now - f.lastReadout >= 150 || u === 1) {
      patchTele();
      f.lastReadout = now;
    }
    if (u < 1) D.raf = requestAnimationFrame(tick);
    else { a.flight = null; if (!f.back) advance(4); else { map.setAircraft(null); advance(6); finish(a.aborted ? 'Returned, not delivered' : 'Delivered'); } }
  }
  function finish(status) {
    const a = D.active; a.finished = true;
    D.history.unshift({ id: a.id, dest: a.dest, speed: DROP.speeds[a.speed]?.label, items: a.items, grams: a.grams, dist: Math.round(a.dist), at: Date.now(), status });
    D.history = D.history.slice(0, 20); settings.set('drop.history', D.history);
    if (['drop-track', 'drop-hist', 'drop'].includes(ctx.getScreen())) render();
  }
  function cancel() {
    if (!busy() || D.active.stage >= 3) return;
    D.timers.forEach(clearTimeout); D.timers = [];
    D.active.cancelled = true; finish('Cancelled');
    announce('Order cancelled.');
  }
  function openBox() {
    if (D.active?.stage !== 4) return;
    haptic('hold'); advance(5);
    later(stepMs(2500), () => fly(true));
  }

  /* ---------- track view ---------- */
  const teleHtml = a => { const t = a.tele || { alt: 0, spd: 0, left: 0 }; return `<div class="metric"><small>Height</small><b>${t.alt.toFixed(1)} m</b></div><div class="metric"><small>Speed</small><b>${t.spd.toFixed(1)} m/s</b></div><div class="metric"><small>Battery</small><b>${Math.round(a.battery)}%</b></div><div class="metric"><small>${t.back ? 'To base' : 'To you'}</small><b>${t.left > 0 ? fmtDuration(t.left) : '—'}</b></div>`; };
  function patchTele() {
    const el = document.getElementById('drop-tele'); if (el && D.active) el.innerHTML = teleHtml(D.active);
    const e = document.getElementById('drop-eta'); if (e && D.active?.stage === 3 && D.active.tele && !D.active.tele.back) e.textContent = fmtDuration(D.active.tele.left);
  }
  VIEWS['drop-track'] = {
    keepScroll: true,
    enter: () => { showLayer(true); drawRoute(); fit(); },
    html: () => {
      const a = D.active;
      if (!a) return `<div class="grab"></div><div class="sheet-body">${head('Track', 'drop-track')}<div class="empty"><p>No delivery in progress.</p><p class="small">Place an order to watch the drone fly it.</p><button class="btn" style="margin-top:10px" data-act="goto" data-to="drop">Order something</button></div></div>`;
      const s = a.stage, clock = t => t ? new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '';
      return `<div class="grab"></div><div class="sheet-body">${head('Track', 'drop-track')}
        ${!a.finished && !a.cancelled ? `<div class="eta-hero"><small>${a.aborted ? 'Recalled by the operator' : a.awaiting ? 'Waiting for the operator' : s < 3 ? 'Preparing your order' : s === 3 ? 'Arriving in' : s === 4 ? 'Landed' : 'Delivered'}</small><b id="drop-eta">${a.aborted ? 'Returning to base' : s < 3 ? `~${Math.max(1, Math.round((flightS(dests.find(x => x.id === a.destId)) + 60) / 60))} min` : s === 3 ? fmtDuration(a.tele?.left || 0) : s === 4 ? 'Collect now' : 'Enjoy'}</b><p class="small" id="drop-walk">${a.aborted ? '' : esc(walkText())}</p></div>` : ''}
        <div class="card"><div class="between"><div><p class="eyebrow">Order ${esc(a.id)}</p><h3 style="margin-top:2px">To ${esc(a.dest)}</h3></div><span class="chip ${a.cancelled || a.aborted ? 'danger' : a.finished ? 'ok' : 'caution'}">${a.declined ? 'Declined' : a.cancelled ? 'Cancelled' : a.aborted ? (a.finished ? 'Returned' : 'Recalled') : a.finished ? 'Complete' : a.awaiting ? 'Awaiting operator' : esc(STAGES[s][1])}</span></div>
          <p class="small muted" style="margin-top:6px">${a.items.map(i => `${i.n}× ${esc(i.name)}`).join(', ')} · ${a.grams} g · ${Math.round(a.dist)} m · ${esc(DROP.speeds[a.speed].label)} ${DROP.speeds[a.speed].cruiseMps} m/s</p></div>
        ${a.declined ? `<div class="card" style="border-color:var(--danger);margin-top:12px"><b>Declined by the operator</b><p class="small muted" style="margin-top:4px">${typeof a.declined === 'string' ? `Reason: ${esc(a.declined)}. ` : ''}Nothing was flown. You can place the order again later.</p></div>` : ''}
        ${a.aborted ? `<div class="card" style="border-color:var(--danger);margin-top:12px"><b>The operator recalled the drone</b><p class="small muted" style="margin-top:4px">${typeof a.aborted === 'string' ? `Reason: ${esc(a.aborted)}. ` : ''}It ${a.finished ? 'has returned' : 'is returning'} to the ${esc(DROP.baseName)} with your items; nothing was delivered.</p></div>` : ''}
        ${s === 4 && !a.cancelled ? `<div class="card chamfer drop-landed"><h3>The drone has landed</h3><p class="small muted" style="margin:4px 0 8px">Stand clear of the propellers until they stop. Your pickup code:</p>
          <p class="otp mono" aria-label="Pickup code ${a.otp.split('').join(' ')}">${a.otp}</p>
          <button class="btn caution block hold" id="drop-hold"><i></i><span>Hold to open the box</span></button>
          <p class="small muted" style="margin-top:6px">Keyboard: press Enter on the button.</p></div>` : ''}
        ${s >= 3 && !a.cancelled ? `<p class="section-label">Simulated telemetry</p><div class="metrics drop-tele" id="drop-tele">${teleHtml(a)}</div>` : ''}
        <ol class="timeline" aria-label="Delivery progress" style="margin-top:12px">${STAGES.map((st, j) => { const skipped = a.aborted && (j === 4 || j === 5), done = !skipped && (a.cancelled ? j === 0 : j < s || (a.finished && j <= s)), now = !a.cancelled && !a.finished && j === s; return `<li class="${done ? 'done' : now ? 'now' : ''}"><span class="b" aria-hidden="true"></span><span>${esc(st[1])}${now ? `<small>${esc(st[2])}</small>` : ''}<small class="mono">${clock(a.times[st[0]])}</small></span></li>`; }).join('')}</ol>
        <p class="note" style="margin-top:10px">Demo: the operator approval and the drone are simulated on the real campus route graph.</p>
      </div>
      ${s < 3 && !a.cancelled ? '<div class="sheet-foot"><button class="btn block" data-act="drop-cancel">Cancel order</button></div>' : a.finished ? '<div class="sheet-foot"><button class="btn primary block" data-act="drop-again">Order something else</button></div>' : ''}`;
    },
    after: () => { showLayer(true); const h = document.getElementById('drop-hold'); if (h) bindHold(h); }
  };
  function bindHold(btn) {
    let raf = 0, t0 = 0; const fill = btn.querySelector('i'), need = 1200;
    const stop = () => { cancelAnimationFrame(raf); fill.style.width = '0'; };
    const step = now => { const p = Math.min(1, (now - t0) / need); fill.style.width = p * 100 + '%'; if (p >= 1) openBox(); else raf = requestAnimationFrame(step); };
    btn.addEventListener('pointerdown', e => { e.preventDefault(); t0 = performance.now(); raf = requestAnimationFrame(step); });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => btn.addEventListener(ev, stop));
    btn.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openBox(); } });
  }

  /* ---------- history ---------- */
  VIEWS['drop-hist'] = {
    keepScroll: true,
    enter: () => showLayer(true),
    html: () => `<div class="grab"></div><div class="sheet-body">${head('Orders', 'drop-hist')}
      ${D.history.length ? `<ul class="list">${D.history.map(h => `<li><div class="pick" style="cursor:default"><b>${esc(h.dest)}</b><small>${esc(h.id)} · ${new Date(h.at).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</small><small>${h.items.map(i => `${i.n}× ${esc(i.name)}`).join(', ')} · ${h.grams} g · ${h.dist} m${h.speed ? ` · ${esc(h.speed)}` : ''}</small></div><span class="chip ${h.status === 'Cancelled' ? 'danger' : 'ok'}">${esc(h.status)}</span></li>`).join('')}</ul>
        <button class="btn ghost block" style="margin-top:10px" data-act="drop-clear">Clear history</button>
        <p class="small muted" style="margin-top:8px">Saved only in this browser.</p>`
        : '<div class="empty"><p>No orders yet. Your deliveries will be listed here.</p></div>'}
    </div>`
  };

  Object.assign(ACTIONS, {
    'drop-open': () => go(busy() ? 'drop-track' : 'drop'),
    'drop-inc': b => { const i = ITEMS.find(x => x.id === b.dataset.id); if (i && !busy() && DROP.boxG + itemsG() + i.g <= DROP.maxG) { D.cart[i.id]++; render(); } },
    'drop-dec': b => { if (D.cart[b.dataset.id] > 0) { D.cart[b.dataset.id]--; render(); } },
    'drop-place': () => place(),
    'drop-gps': () => startGps(),
    'drop-speed': b => { if (busy()) return; D.speedMode = b.dataset.k; settings.set('drop.speed', D.speedMode); render(); },
    'drop-pin': () => { stopGps(); D.locMode = 'pin'; D.locErr = null; D.manualPick = false; render(); },
    'drop-pick': b => selectDest(b.dataset.id),
    'drop-cancel': () => { cancel(); render(); },
    'drop-again': () => { D.active = null; D.manualPick = false; if (D.loc && !D.loc.outsideM) setLoc(D.loc); else { D.destId = null; routeLayer.clearLayers(); } map.setAircraft(null); go('drop'); },
    'drop-clear': () => { D.history = []; settings.set('drop.history', []); render(); }
  });

  /* ---------- operator (demo console in another tab) ---------- */
  const opOrder = a => {
    const d = dests.find(x => x.id === a.destId);
    return { id: a.id, dest: a.dest, dropPoint: d?.name, flightM: Math.round(a.dist), items: a.items, grams: a.grams, speed: DROP.speeds[a.speed]?.label, speedMps: DROP.speeds[a.speed]?.cruiseMps,
      stage: STAGES[a.stage][0], stageText: a.cancelled ? (a.declined ? 'Declined' : 'Cancelled') : a.finished ? (a.aborted ? 'Returned, not delivered' : 'Complete') : a.awaiting ? 'Awaiting operator' : STAGES[a.stage][1],
      awaiting: !!a.awaiting && !a.cancelled, finished: a.finished, cancelled: a.cancelled, aborted: a.aborted ? (typeof a.aborted === 'string' ? a.aborted : 'yes') : null, declined: a.declined ? (typeof a.declined === 'string' ? a.declined : 'yes') : null,
      canAbort: !!a.flight && !a.flight.back, battery: Math.round(a.battery), tele: a.tele ? { alt: a.tele.alt, spd: a.tele.spd, left: a.tele.left, back: a.tele.back } : null,
      customerWalkM: D.loc && d && !D.loc.outsideM ? Math.round(hav(D.loc.ll, d.ll)) : null, placedAt: a.times.placed };
  };
  function operatorView() { return { base: DROP.baseName, rangeM: DROP.rangeM, active: D.active ? opOrder(D.active) : null, recent: D.history.slice(0, 5) }; }
  function operatorCall(path, body = {}) {
    const a = D.active;
    if (!a || body.id !== a.id) return { error: 'unknown_order' };
    if (path === 'drop/decide') {
      if (!a.awaiting || a.cancelled) return { error: 'not_awaiting_operator' };
      a.awaiting = false;
      if (body.approve) { advance(1); return { ok: true, state: 'approved' }; }
      D.timers.forEach(clearTimeout); D.timers = [];
      a.cancelled = true; a.declined = (typeof body.reason === 'string' && body.reason.trim().slice(0, 160)) || true;
      finish('Declined'); announce('Your order was declined by the operator.', 'assertive');
      return { ok: true, state: 'declined' };
    }
    if (path === 'drop/abort') {
      if (!a.flight || a.flight.back) return { error: 'not_in_outbound_flight' };
      a.aborted = (typeof body.reason === 'string' && body.reason.trim().slice(0, 160)) || true;
      const at = a.frac ?? 0; cancelAnimationFrame(D.raf);
      announce('The operator recalled the drone. It is returning to base; your order was not delivered.', 'assertive');
      fly(true, at, true);
      if (ctx.getScreen() === 'drop-track') render();
      return { ok: true, state: 'returning' };
    }
    return { error: 'not_found' };
  }

  return {
    operatorView, operatorCall,
    isScreen: s => s === 'drop' || s === 'drop-track' || s === 'drop-hist',
    leave: () => { showLayer(false); stopGps(); if (!D.active?.flight) map.setAircraft(null); },
    busy,
    /** Map tap on the order screen picks the nearest drop point within 60 m. */
    /** Map tap on the order screen: "I'm here". */
    tap: ll => { if (busy()) return; stopGps(); D.locMode = 'pin'; D.manualPick = false; setLoc({ source: 'pin', ll }); },
    dests, itemsG, state: D
  };
}

/** Spool up, climb, accelerate to cruise, decelerate, descend, settle. Returns total time and the
 *  state (distance along, height, ground speed) at time t. */
function profile(dist, sp = DROP.speeds.standard, airborne = false) {
  const P = { ...DROP, cruiseMps: sp.cruiseMps, accelMps2: sp.accelMps2 }, climbS = P.heightM / P.climbMps, descS = P.heightM / P.descentMps;
  const accS = P.cruiseMps / P.accelMps2, accM = 0.5 * P.accelMps2 * accS * accS;
  let vmax = P.cruiseMps, ta = accS, tc;
  if (2 * accM > dist) { vmax = Math.sqrt(P.accelMps2 * dist); ta = vmax / P.accelMps2; tc = 0; } // short hop: never reaches cruise
  else tc = (dist - 2 * accM) / P.cruiseMps;
  // Already airborne (a return after an abort): no spool-up or climb.
  const t1 = airborne ? 0 : P.spoolS, t2 = t1 + (airborne ? 0 : climbS), t3 = t2 + ta, t4 = t3 + tc, t5 = t4 + ta, t6 = t5 + descS, total = t6 + P.settleS;
  const at = t => {
    if (t < t1) return { s: 0, alt: 0, v: 0 };
    if (t < t2) return { s: 0, alt: P.heightM * (t - t1) / climbS, v: 0 };
    const sa = 0.5 * P.accelMps2 * ta * ta;
    if (t < t3) { const x = t - t2; return { s: 0.5 * P.accelMps2 * x * x, alt: P.heightM, v: P.accelMps2 * x }; }
    if (t < t4) return { s: sa + vmax * (t - t3), alt: P.heightM, v: vmax };
    if (t < t5) { const x = t - t4; return { s: sa + vmax * tc + vmax * x - 0.5 * P.accelMps2 * x * x, alt: P.heightM, v: vmax - P.accelMps2 * x }; }
    if (t < t6) return { s: dist, alt: P.heightM * (1 - (t - t5) / descS), v: 0 };
    return { s: dist, alt: 0, v: 0 };
  };
  return { total, at };
}

function pointOn(path, segs, frac) {
  const coords = path.coords;
  let t = Math.max(0, Math.min(1, frac)) * path.lengthM;
  for (let i = 0; i < segs.length; i++) { if (t <= segs[i] || i === segs.length - 1) { const f = segs[i] ? Math.min(1, t / segs[i]) : 0, a = coords[i], b = coords[i + 1]; return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]; } t -= segs[i]; }
  return coords[0];
}
function dist(a, b) { const r = Math.PI / 180, dLa = (b[0] - a[0]) * r, dLo = (b[1] - a[1]) * r, x = Math.sin(dLa / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLo / 2) ** 2; return 2 * 6371000 * Math.asin(Math.sqrt(x)); }
function bearingDeg(a, b) { const r = Math.PI / 180, y = Math.sin((b[1] - a[1]) * r) * Math.cos(b[0] * r), x = Math.cos(a[0] * r) * Math.sin(b[0] * r) - Math.sin(a[0] * r) * Math.cos(b[0] * r) * Math.cos((b[1] - a[1]) * r); return (Math.atan2(y, x) / r + 360) % 360; }
