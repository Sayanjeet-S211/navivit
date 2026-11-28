// NAVI Drop: small-item delivery inside the visitor guide. Simulated end to end (operator
// approval, drone, telemetry); routes come from the real campus graph, from the V Mart at Sigma Block.
const L = window.L;

export const DROP = Object.freeze({
  baseNode: 255,         // pickup: V Mart at the Sigma Block entrance (proposed pad p-sigma-block)
  baseName: 'Sigma Block V Mart',
  rangeM: 500,           // what the current build can see and the RC radio reaches
  rangeExtM: 900,        // battery-limited; needs long-range telemetry and a spotter
  // Delivery flight profile (planning estimates). No visitor walks under a delivery, so the drone
  // flies at cruise speed instead of walking pace.
  cruiseMps: 10, accelMps2: 2, climbMps: 2.5, descentMps: 1.5, spoolS: 5, settleS: 4, heightM: 15,
  boxG: 80, maxG: 300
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
  ['loading', 'Loading at Sigma Block V Mart', 'Item sealed in the box, latch closed'],
  ['flight', 'On the way', `Flying the campus corridor at ${DROP.heightM} m`],
  ['arrived', 'Landed at drop point', 'Open the box from the app'],
  ['delivered', 'Delivered', 'Latch opened, item collected'],
  ['return', 'Drone back at Sigma Block V Mart', 'Ready for the next flight']
];

/**
 * Wire NAVI Drop into the app. ctx: { VIEWS, ACTIONS, go, render, map, campus, settings, esc, icon,
 * announce, haptic, chime, fmtDist, fmtDuration, getScreen }
 */
export function installDrop(ctx) {
  const { VIEWS, ACTIONS, go, render, map, campus, settings, esc, icon, announce, haptic, chime, fmtDist, fmtDuration } = ctx;
  const base = campus.node(DROP.baseNode);
  const dests = campus.destinations.map(d => {
    let best = null;
    for (const e of d.entrances) { const p = campus.path(DROP.baseNode, e); if (p && (!best || p.lengthM < best.lengthM)) best = { ...p, entrance: e }; }
    return { id: d.id, name: d.name, category: d.category, path: best, dist: best ? best.lengthM : Infinity, ll: best ? campus.node(best.entrance).ll : d.entranceLL[0] };
  });
  const D = { cart: Object.fromEntries(ITEMS.map(i => [i.id, 0])), destId: null, active: null, timers: [], raf: 0, history: settings.get('drop.history', []) };
  D.cart.para = 1; D.cart.ors = 1;
  const itemsG = () => ITEMS.reduce((s, i) => s + i.g * D.cart[i.id], 0);
  const speed = () => settings.get('demoSpeed', 1) >= 3 ? settings.get('demoSpeed', 1) : 1;
  const dest = () => dests.find(d => d.id === D.destId) || null;
  const flightS = d => profile(d.dist).total;
  const busy = () => D.active && !D.active.finished;

  /* ---------- map layer: base, 500 m ring, drop points, route ---------- */
  const layer = L.layerGroup(), routeLayer = L.layerGroup();
  L.circle(base.ll, { radius: DROP.rangeM, className: 'drop-ring', interactive: false }).addTo(layer);
  L.marker(base.ll, { icon: L.divIcon({ className: 'mk-base', html: '<span>+</span>', iconSize: [26, 26], iconAnchor: [13, 13] }), keyboard: false, title: `NAVI Drop pickup · ${DROP.baseName}` }).addTo(layer);
  for (const d of dests) {
    L.circleMarker(d.ll, { radius: 7, weight: 2.5, className: d.dist <= DROP.rangeM ? 'drop-pt' : 'drop-pt far', bubblingMouseEvents: false })
      .bindTooltip(`${d.name} · ${Math.round(d.dist)} m${d.dist > DROP.rangeM ? ' (out of range)' : ''}`, { direction: 'top' })
      .on('click', () => { if (ctx.getScreen() === 'drop') selectDest(d.id); })
      .addTo(layer);
  }
  layer.addLayer(routeLayer);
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
  function fit() { const d = dest(); map.fitTo(d?.path ? [...d.path.coords, base.ll] : [base.ll, ...dests.filter(x => x.dist <= DROP.rangeM).map(x => x.ll)]); }

  function selectDest(id) {
    if (busy()) return;
    D.destId = id || null; drawRoute(); fit(); render();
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
      const range = !d ? '' : d.dist < 10 ? `<p class="note bad-note">${esc(d.name)} is the pickup spot itself. Collect your items at the ${DROP.baseName} counter.</p>` : d.dist <= DROP.rangeM
        ? `<p class="note ok-note">In range. The drone lands at ${esc(d.name)}; you open the box from the app. Arrival estimate includes about 1 min of loading.</p>`
        : d.dist <= DROP.rangeExtM
          ? `<p class="note bad-note">${esc(d.name)} is ${Math.round(d.dist)} m away. Deliveries beyond ${DROP.rangeM} m need long-range telemetry and a spotter, which this build doesn't have yet.</p>`
          : `<p class="note bad-note">${esc(d.name)} is beyond the drone's battery range (${Math.round(d.dist)} m).</p>`;
      const can = itemsG() > 0 && d && d.dist >= 10 && d.dist <= DROP.rangeM && !busy();
      const label = busy() ? 'A delivery is already in progress' : !itemsG() ? 'Add an item to order' : !d ? 'Choose a drop point' : d.dist < 10 ? 'This is the pickup spot' : d.dist > DROP.rangeM ? 'Out of range' : 'Place order';
      return `<div class="grab"></div><div class="sheet-body">${head('NAVI Drop', 'drop')}
        <div class="between"><p class="section-label" style="margin:12px 0 6px">What do you need?</p><span class="small muted">Max ${DROP.maxG} g per flight</span></div>
        <ul class="drop-items">${items}</ul>
        <div class="wbar" aria-hidden="true"><i class="box" style="width:${DROP.boxG / DROP.maxG * 100}%"></i><i class="load" style="width:${itemsG() / DROP.maxG * 100}%"></i></div>
        <div class="between small muted mono"><span>Box ${DROP.boxG} g + items ${itemsG()} g</span><span>${tot} / ${DROP.maxG} g</span></div>
        <div class="between"><p class="section-label" style="margin:16px 0 6px">Where to?</p><span class="small muted">Tap a point on the map or pick</span></div>
        <div class="search"><select id="drop-dest" aria-label="Drop point" class="drop-select" ${busy() ? 'disabled' : ''}><option value="">Choose a drop point…</option>${[...dests].sort((a, b) => a.name.localeCompare(b.name)).map(x => `<option value="${esc(x.id)}" ${x.id === D.destId ? 'selected' : ''}>${esc(x.name)}${x.dist < 10 ? ' (pickup spot)' : ` · ${Math.round(x.dist)} m${x.dist > DROP.rangeM ? ' (out of range)' : ''}`}</option>`).join('')}</select></div>
        ${d ? `<div class="metrics"><div class="metric"><small>Flight path</small><b>${fmtDist(d.dist)}</b></div><div class="metric"><small>To arrival</small><b>~${Math.max(1, Math.round((fly + 60) / 60))} min</b></div><div class="metric"><small>Cruise</small><b>${DROP.heightM} m</b></div></div>` : ''}
        ${range}
        <p class="note" style="margin-top:10px">Items are picked up at the ${DROP.baseName} and flown from there. Each flight is approved by an operator before take-off and only flies in fair weather. Over-the-counter items only.</p>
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
      otp: String(1000 + Math.floor(Math.random() * 9000)), stage: 0, times: { placed: Date.now() }, finished: false, cancelled: false, battery: 100, tele: null };
    for (const i of ITEMS) D.cart[i.id] = 0;
    haptic('tap'); announce('Order placed. Waiting for the operator.');
    go('drop-track');
    later(stepMs(4000), () => advance(1));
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
  function fly(back) {
    const a = D.active, d = dests.find(x => x.id === a.destId);
    a.flight = { back, path: d.path, t0: performance.now(), dur: flightS(d) * 1000 / speed(), sp: speed() };
    cancelAnimationFrame(D.raf); D.raf = requestAnimationFrame(tick);
  }
  function tick(now) {
    const a = D.active; if (!a?.flight) return;
    const f = a.flight, d = dests.find(x => x.id === a.destId);
    if (f.sp !== speed()) { const done = (now - f.t0) / f.dur; f.dur = flightS(d) * 1000 / speed(); f.t0 = now - done * f.dur; f.sp = speed(); }
    const u = Math.min(1, (now - f.t0) / f.dur), pr = profile(d.dist), st = pr.at(u * pr.total);
    const along = d.dist ? st.s / d.dist : 1, alt = st.alt;
    const frac = f.back ? 1 - along : along;
    const ll = pointOn(f.path.coords, frac), ahead = pointOn(f.path.coords, Math.min(1, frac + (f.back ? -0.02 : 0.02)));
    a.ll = ll; a.heading = bearingDeg(ll, ahead);
    a.battery = Math.max(20, 100 - (f.back ? 32 + u * 24 : u * 32));
    a.tele = { alt, spd: st.v, left: (1 - u) * flightS(d), back: f.back };
    map.setAircraft({ ll, heading: a.heading });
    patchTele();
    if (u < 1) D.raf = requestAnimationFrame(tick);
    else { a.flight = null; if (!f.back) advance(4); else { map.setAircraft(null); advance(6); finish('Delivered'); } }
  }
  function finish(status) {
    const a = D.active; a.finished = true;
    D.history.unshift({ id: a.id, dest: a.dest, items: a.items, grams: a.grams, dist: Math.round(a.dist), at: Date.now(), status });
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
  function patchTele() { const el = document.getElementById('drop-tele'); if (el && D.active) el.innerHTML = teleHtml(D.active); }
  VIEWS['drop-track'] = {
    keepScroll: true,
    enter: () => { showLayer(true); drawRoute(); fit(); },
    html: () => {
      const a = D.active;
      if (!a) return `<div class="grab"></div><div class="sheet-body">${head('Track', 'drop-track')}<div class="empty"><p>No delivery in progress.</p><p class="small">Place an order to watch the drone fly it.</p><button class="btn" style="margin-top:10px" data-act="goto" data-to="drop">Order something</button></div></div>`;
      const s = a.stage, clock = t => t ? new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '';
      return `<div class="grab"></div><div class="sheet-body">${head('Track', 'drop-track')}
        <div class="card"><div class="between"><div><p class="eyebrow">Order ${esc(a.id)}</p><h3 style="margin-top:2px">To ${esc(a.dest)}</h3></div><span class="chip ${a.cancelled ? 'danger' : a.finished ? 'ok' : 'caution'}">${a.cancelled ? 'Cancelled' : a.finished ? 'Complete' : esc(STAGES[s][1])}</span></div>
          <p class="small muted" style="margin-top:6px">${a.items.map(i => `${i.n}× ${esc(i.name)}`).join(', ')} · ${a.grams} g · ${Math.round(a.dist)} m</p></div>
        ${s === 4 && !a.cancelled ? `<div class="card chamfer drop-landed"><h3>The drone has landed</h3><p class="small muted" style="margin:4px 0 8px">Stand clear of the propellers until they stop. Your pickup code:</p>
          <p class="otp mono" aria-label="Pickup code ${a.otp.split('').join(' ')}">${a.otp}</p>
          <button class="btn caution block hold" id="drop-hold"><i></i><span>Hold to open the box</span></button>
          <p class="small muted" style="margin-top:6px">Keyboard: press Enter on the button.</p></div>` : ''}
        ${s >= 3 && !a.cancelled ? `<p class="section-label">Simulated telemetry</p><div class="metrics drop-tele" id="drop-tele">${teleHtml(a)}</div>` : ''}
        <ol class="timeline" aria-label="Delivery progress" style="margin-top:12px">${STAGES.map((st, j) => { const done = a.cancelled ? j === 0 : j < s || (a.finished && j <= s), now = !a.cancelled && !a.finished && j === s; return `<li class="${done ? 'done' : now ? 'now' : ''}"><span class="b" aria-hidden="true"></span><span>${esc(st[1])}${now ? `<small>${esc(st[2])}</small>` : ''}<small class="mono">${clock(a.times[st[0]])}</small></span></li>`; }).join('')}</ol>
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
      ${D.history.length ? `<ul class="list">${D.history.map(h => `<li><div class="pick" style="cursor:default"><b>${esc(h.dest)}</b><small>${esc(h.id)} · ${new Date(h.at).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</small><small>${h.items.map(i => `${i.n}× ${esc(i.name)}`).join(', ')} · ${h.grams} g · ${h.dist} m</small></div><span class="chip ${h.status === 'Cancelled' ? 'danger' : 'ok'}">${esc(h.status)}</span></li>`).join('')}</ul>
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
    'drop-cancel': () => { cancel(); render(); },
    'drop-again': () => { D.active = null; D.destId = null; routeLayer.clearLayers(); map.setAircraft(null); go('drop'); },
    'drop-clear': () => { D.history = []; settings.set('drop.history', []); render(); }
  });

  return {
    isScreen: s => s === 'drop' || s === 'drop-track' || s === 'drop-hist',
    leave: () => { showLayer(false); if (!D.active?.flight) map.setAircraft(null); },
    busy,
    /** Map tap on the order screen picks the nearest drop point within 60 m. */
    tap: ll => { let best = null; for (const d of dests) { const m = map.map.distance(ll, d.ll); if (m < 60 && (!best || m < best.m)) best = { d, m }; } if (best) selectDest(best.d.id); },
    dests, itemsG, state: D
  };
}

/** Spool up, climb, accelerate to cruise, decelerate, descend, settle. Returns total time and the
 *  state (distance along, height, ground speed) at time t. */
function profile(dist) {
  const P = DROP, climbS = P.heightM / P.climbMps, descS = P.heightM / P.descentMps;
  const accS = P.cruiseMps / P.accelMps2, accM = 0.5 * P.accelMps2 * accS * accS;
  let vmax = P.cruiseMps, ta = accS, tc;
  if (2 * accM > dist) { vmax = Math.sqrt(P.accelMps2 * dist); ta = vmax / P.accelMps2; tc = 0; } // short hop: never reaches cruise
  else tc = (dist - 2 * accM) / P.cruiseMps;
  const t1 = P.spoolS, t2 = t1 + climbS, t3 = t2 + ta, t4 = t3 + tc, t5 = t4 + ta, t6 = t5 + descS, total = t6 + P.settleS;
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

function pointOn(coords, frac) {
  const segs = []; let L = 0;
  for (let i = 1; i < coords.length; i++) { const d = dist(coords[i - 1], coords[i]); segs.push(d); L += d; }
  let t = Math.max(0, Math.min(1, frac)) * L;
  for (let i = 0; i < segs.length; i++) { if (t <= segs[i] || i === segs.length - 1) { const f = segs[i] ? Math.min(1, t / segs[i]) : 0, a = coords[i], b = coords[i + 1]; return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]; } t -= segs[i]; }
  return coords[0];
}
function dist(a, b) { const r = Math.PI / 180, dLa = (b[0] - a[0]) * r, dLo = (b[1] - a[1]) * r, x = Math.sin(dLa / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLo / 2) ** 2; return 2 * 6371000 * Math.asin(Math.sqrt(x)); }
function bearingDeg(a, b) { const r = Math.PI / 180, y = Math.sin((b[1] - a[1]) * r) * Math.cos(b[0] * r), x = Math.cos(a[0] * r) * Math.sin(b[0] * r) - Math.sin(a[0] * r) * Math.cos(b[0] * r) * Math.cos((b[1] - a[1]) * r); return (Math.atan2(y, x) / r + 360) % 360; }
