// Operator console. With a NAVI ground station serving this page it uses the /api/operator routes
// (token only if the server requires one). Without one (e.g. GitHub Pages) it runs in DEMO mode:
// it drives the simulated ground station of the visitor app open in another tab of this browser.
import { DeviceLocation } from './sensors.js';
import { placeMatches } from './campus.js';
import { operationsMap } from './operations-map.js';
import { $, esc, announce, icon } from './ui.js';
import { fmtDist } from './config.js';

let token = null, timer = null, data = null, assisting = null, mode = 'server'; // assisting: { sessionId, loc }
const channel = 'BroadcastChannel' in window ? new BroadcastChannel('navi-demo-operator') : null;
const waiting = new Map();
let pairedTab = new URLSearchParams(location.hash.slice(1)).get('visitor') || null;
channel?.addEventListener('message', e => { const w = waiting.get(e.data?.id); if (w && 'result' in e.data) { waiting.delete(e.data.id); if (e.data.tabId) pairedTab = e.data.tabId; w(e.data.result); } });
function demoCall(path, body) {
  return new Promise((resolve, reject) => {
    if (!channel) return reject(Object.assign(new Error('This browser cannot link tabs'), { status: 0 }));
    const id = Math.random().toString(36).slice(2);
    const t = setTimeout(() => { waiting.delete(id); reject(Object.assign(new Error('no_visitor_tab'), { status: 0 })); }, 1500);
    waiting.set(id, r => { clearTimeout(t); r?.error ? reject(new Error(r.error)) : resolve(r); });
    channel.postMessage({ id, path, body, target: pairedTab });
  });
}
try { token = sessionStorage.getItem('navi.operator'); } catch {}

async function call(path, { method = 'GET', body } = {}) {
  if (mode === 'demo') return demoCall(path, body);
  const r = await fetch('/api/' + path, { method, headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined, cache: 'no-store', credentials: 'same-origin' });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || 'http_' + r.status), { status: r.status });
  return j;
}

$('#signin-form').addEventListener('submit', async e => {
  e.preventDefault();
  token = $('#tok').value.trim();
  try { await call('operator/sessions'); try { sessionStorage.setItem('navi.operator', token); } catch {} start(); }
  catch (err) { $('#signin-err').textContent = err.status === 401 ? 'That token was not accepted.' : err.status === 404 ? 'No NAVI ground station is serving this page.' : 'Could not reach the ground station.'; }
});

let opMap, lastPads, page = 0, syncing = false, refreshAgain = false;
const perPage = 6;
let messageTimer;
function report(message) {
  const box = $('#feedback');
  box.textContent = message;
  box.hidden = false;
  clearTimeout(messageTimer);
  messageTimer=setTimeout(()=>box.hidden=true,6000);
}
function start() {
  if ('serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {});
  $('#signin').hidden = true;
  $('#tok').value = '';
  $('#console').hidden = false;
  const p = $('#op-pill');
  if (mode === 'demo') {
    p.className = 'mode-pill demo';
    p.textContent = 'Simulation';
    $('#mode-help').textContent = 'Keep the visitor tab open while you use the simulator.';
    $('#demo-note').hidden = !channel;
    $('#connection').textContent = 'Waiting for visitor app';
  } else {
    p.className = 'mode-pill live';
    p.textContent = stationSim ? 'Station · simulated' : 'Ground station';
    $('#mode-help').textContent = stationSim ? 'The connected station uses simulated aircraft.' : 'Connected to the NAVI ground station.';
  }
  operationsMap(findPad).then(m=>{ opMap=m; m.update(data); renderPads(true); })
    .catch(()=>{ $('#campus-map').textContent = 'Campus map unavailable. You can still use the directory.'; });
  poll();
  timer = setInterval(poll, 1000);
}

function connection(message) {
  const label = $('#connection');
  if (label.textContent !== message) label.textContent = message;
}

async function poll() {
  // Serialize requests and refresh once more if an operator action finished mid-poll.
  if (syncing) { refreshAgain = true; return; }
  syncing = true;
  try {
    const next = await call('operator/sessions');
    data = next;
    connection(mode === 'demo' ? 'Visitor app linked' : 'Station linked');
    $('#op-status').textContent = 'Updated ' + new Date().toLocaleTimeString([], {hour12:false});
  } catch (e) {
    data = null; pairedTab = null;
    $('#op-status').textContent = '';
    connection(mode !== 'demo' ? 'Station disconnected' : channel ? 'Waiting for visitor app' : 'This browser cannot link tabs');
    if (e.status === 401) { clearInterval(timer); try { sessionStorage.removeItem('navi.operator'); } catch {} location.reload(); }
  } finally {
    syncing=false;
    render();
    if (refreshAgain) { refreshAgain = false; poll(); }
  }
}

// Preserve native focus and open disclosures when the telemetry changes.
// Reuse each article by session ID, including when another request arrives.
function updateArticle(container, html) {
  const template = document.createElement('template');
  template.innerHTML = html;
  for (const old of [...container.children]) {
    if (![...template.content.children].some(x=>x.dataset.key === old.dataset.key)) old.remove();
  }
  for (const [i, fresh] of [...template.content.children].entries()) {
    const prev = [...container.children].find(x=>x.dataset.key === fresh.dataset.key);
    if (!prev) container.insertBefore(fresh,container.children[i] || null);
    else {
      if (prev !== container.children[i]) container.insertBefore(prev,container.children[i] || null);
      for (const d of prev.querySelectorAll('details[open]')) {
        const copy = [...fresh.querySelectorAll('details')].find(x=>x.className === d.className);
        if (copy) copy.open = true;
      }
      // Only the non-interactive fields normally change between snapshots.
      for (const part of ['.kv','.op-state','.progress-readout']) {
        const x=prev.querySelector(part), y=fresh.querySelector(part);
        if (x && y && !x.isEqualNode(y)) x.replaceWith(y.cloneNode(true));
      }
      if (prev.isEqualNode(fresh)) continue;
      const focus = prev.contains(document.activeElement) ? document.activeElement : null;
      prev.replaceWith(fresh);
      if (focus) {
        const controls = [...fresh.querySelectorAll('button,summary')];
        const restore = controls.find(x=>x.tagName === focus.tagName && Object.keys(focus.dataset).every(k=>x.dataset[k] === focus.dataset[k]));
        restore?.focus({preventScroll:true});
      }
    }
  }
}

/** NAVI Drop deliveries (demo: from the visitor app open in another tab). */
function renderDrop(dp) {
  const el = $('#drop-ops');
  const a = dp?.active, t = a?.tele;
  el.hidden = !a;
  const history = $('#recent-ops');
  history.hidden = !dp?.recent?.length;
  if (!history.hidden) {
    const key=JSON.stringify(dp.recent);
    if (key !== history.dataset.key) {
      history.dataset.key=key;
      history.innerHTML = `<details><summary>Recent deliveries (${dp.recent.length})</summary>${dp.recent.map(h=>`<p class="small">${esc(h.id)} · ${esc(h.dest)} · ${esc(h.grams)} g · ${esc(h.status)}</p>`).join('')}</details>`;
    }
  }
  if (!a) { $('#drop-body').replaceChildren(); return; }
  const fmtS = s => s == null ? '—' : s < 60 ? `${Math.round(s)} s` : `${Math.floor(s / 60)} min ${String(Math.round(s % 60)).padStart(2, '0')} s`;
  updateArticle($('#drop-body'), `<article class="op-session" data-key="${esc(a.id)}">
      <div class="between"><h3>${esc(a.dropPoint || a.dest)}<small>${esc(a.id)} · ${esc(dp.base)}</small></h3><span class="op-state ${a.awaiting ? 'await' : ''}">${esc(a.stageText)}</span></div>
      <dl class="kv">
        <dt>Items</dt><dd>${a.items.map(i => `${esc(i.n)}× ${esc(i.name)}`).join(', ')}</dd><dt>Payload</dt><dd>${a.grams} g of 300 g (incl. 80 g box)</dd>
        <dt>Flight</dt><dd>${a.flightM} m from ${esc(dp.base)} · ${esc(a.speed)} ${a.speedMps} m/s</dd><dt>Customer</dt><dd>${a.customerWalkM != null ? `${a.customerWalkM} m from the drop point` : 'location not shared'}</dd>
        <dt>Battery</dt><dd>${a.battery}%</dd><dt>Telemetry</dt><dd>${t ? `${t.alt.toFixed(1)} m · ${t.spd.toFixed(1)} m/s · ${t.back ? 'to base' : 'to drop'} ${fmtS(t.left)}` : '—'}</dd>
      </dl>
      ${a.declined ? '<p class="small" style="color:var(--danger);margin-top:6px">Declined by you: nothing was flown.</p>' : ''}${a.aborted ? `<p class="small" style="color:var(--danger);margin-top:6px">Recalled by you: ${a.finished ? 'back at base' : 'returning to base'}, not delivered.</p>` : ''}
      <div class="btns">
        ${a.awaiting ? `<button class="btn primary" data-drop-decide="1" data-oid="${esc(a.id)}">Approve flight</button><button class="btn" data-drop-decide="0" data-oid="${esc(a.id)}">Decline</button>` : ''}
        ${a.canAbort ? `<button class="btn on" data-drop-abort="${esc(a.id)}">Recall to base</button>` : ''}
      </div></article>`);
}

function findPad(pad) {
  $('#pad-search').value = pad.name;
  $('#pad-filter').value = 'all';
  page=0;
  renderPads(true);
  $('#pad-directory').scrollIntoView({block:'start'});
  const row = [...document.querySelectorAll('[data-locate]')].find(x=>x.dataset.locate === pad.id);
  row?.focus({preventScroll:true});
}

function renderPads(force = false) {
  const all = data?.pads || opMap?.sites.map(p=>({...p,status:'unknown',handoff:null})) || [];
  const key = JSON.stringify([!!data,all.map(p=>[p.id,p.name,p.status,p.handoff,p.approval])]);
  if (!force && key === lastPads) return;
  lastPads=key;
  const filter = data ? $('#pad-filter').value : 'all';
  const q = $('#pad-search').value.trim().toLowerCase();
  const priority = p => p.status === 'busy' ? 0 : p.status !== 'ready' || !p.handoff ? 1 : 2;
  const pads = all.filter(p=>(filter === 'all' || (filter === 'crew' ? p.handoff === false : p.status === filter))
    && (placeMatches(p.name, p.kind, q) || p.id.toLowerCase().includes(q)))
    .sort((a,b)=>priority(a)-priority(b) || a.name.localeCompare(b.name));
  page=Math.min(page,Math.max(0,Math.ceil(pads.length/perPage)-1));
  const start = page*perPage, visible=pads.slice(start,start+perPage);
  $('#pad-prev').disabled=page===0;
  $('#pad-next').disabled=start+perPage>=pads.length;
  $('#pad-total').textContent = pads.length ? `${start+1}–${start+visible.length} of ${pads.length} pads` : '0 pads';
  const markup = visible.map(p=>{
    const id=esc(p.id), st=esc(p.status);
    const sharedName = all.some(other=>other.id !== p.id && other.name === p.name);
    const kind = sharedName ? (/-e2$/.test(p.id) ? 'Entrance 2' : 'Entrance 1')
      : ({source:'Launch site',junction:'Path junction',destination:'Entrance',gate:'Gate'})[p.kind] || p.kind;
    const site = kind + (p.approval==='approved' ? ' · Approved' : ' · Proposed');
    return `<article class="pad-row" data-key="${id}">
      <button class="locate-pad" data-locate="${id}" aria-label="Show ${esc(p.name)} on map, ${esc(site)}" title="${id}" ${opMap ? '' : 'disabled'}>${icon('pin')}<span><b>${esc(p.name)}</b><small>${esc(site)}</small></span></button>
      <div class="pad-actions">
        <label class="pad-select ${st}"><select data-pad="${id}" aria-label="${esc(p.name)} readiness" ${!data || st==='busy' ? 'disabled' : ''}>${['ready','unavailable','unknown',...(st==='busy'?['busy']:[])].map(k=>`<option value="${k}" ${k===st?'selected':''}>${k[0].toUpperCase()+k.slice(1)}</option>`).join('')}</select></label>
        <button class="crew" aria-pressed="${!!p.handoff}" data-handoff="${p.handoff?0:1}" data-pid="${id}" aria-label="Handoff crew at ${esc(p.name)}" ${data?'':'disabled'}>${icon('user')}${!data?'Unknown':p.handoff?'Crew':'No crew'}</button>
      </div>
    </article>`;
  }).join('');
  updateArticle($('#pads'),markup || '<p class="op-empty" data-key="empty">No matching pads. Change the filter or search.</p>');
}
for (const name of ['pad-search','pad-filter']) $('#'+name).addEventListener('input',()=>{ page=0; renderPads(true); });
$('#pad-next').onclick=()=>{ page++; renderPads(true); };
$('#pad-prev').onclick=()=>{ page=Math.max(0,page-1); renderPads(true); };
$('#pads').addEventListener('click',e=>{
  const b=e.target.closest('[data-locate]'); if (!b || !opMap) return;
  opMap.locate(b.dataset.locate);
  $('#campus-view').scrollIntoView({block:'center'});
  $('#op-map-selection button')?.focus({preventScroll:true});
});

const fmtAge = s => s == null ? '—' : s < 1 ? 'now' : `${Math.round(s)} s`;
function render() {
  const connected=!!data;
  const sessions = data?.sessions || [];
  const list = sessions.filter(s=>s.request || !s.closed).sort((a,b)=>Number(b.request?.state==='AWAITING_OPERATOR')-Number(a.request?.state==='AWAITING_OPERATOR'));
  const order = data?.drop?.active;
  const pending = list.filter(s=>s.request?.state==='AWAITING_OPERATOR').length + Number(!!order?.awaiting);
  const total=data?.pads.length || 0, ready=data?.pads.filter(p=>p.status==='ready').length || 0;
  const delivery = !!order && !order.finished && !order.cancelled;
  $('#console').classList.toggle('connected',connected);
  $('#console').classList.toggle('attention',pending>0);
  $('#pending-count').textContent = connected ? pending : '–';
  $('#visitor-count').textContent = connected ? sessions.filter(s=>!s.closed).length : '–';
  $('#delivery-count').textContent = connected && data.drop ? Number(delivery) : '–';
  $('#ready-count').textContent = connected ? ready+' / '+total : '–';
  $('#auto').disabled = !data;
  $('#auto').setAttribute('aria-checked',String(!!data?.autoApprove));
  $('#auto-detail').textContent = !connected ? 'Connect to manage requests.' : data.autoApprove ? 'Requests are approved as they arrive.' : 'You’ll review each request.';
  $('#aircraft').textContent = data?.aircraftAvailable ?? '–';
  $('[data-aircraft="-1"]').disabled=!connected || data.aircraftAvailable<=0;
  $('[data-aircraft="1"]').disabled=!connected || data.aircraftAvailable>=4;
  $('#activity-count').hidden = !pending;
  $('#activity-count').textContent = pending ? pending+' to review' : '';
  $('#demo-note').hidden=mode!=='demo'||connected||!channel;
  $('#no-requests').hidden=!!list.length || !!order || !$('#demo-note').hidden;
  $('#no-requests').textContent = !connected
    ? (mode==='demo' ? 'Open both pages in a browser that supports communication between tabs.' : 'Waiting for the ground station.')
    : mode==='demo' ? 'No requests yet. Ask for a guide or place an order in the visitor tab.' : 'No visitor requests yet.';
  $('#queue').hidden=!list.length && !order;
  $('#guide-ops').hidden=!list.length;
  $('#guide-ops').style.order=list.some(s=>s.request?.state==='AWAITING_OPERATOR') || (!delivery && list.length) ? '-1' : '0';
  renderDrop(data?.drop);
  renderPads();
  opMap?.update(data);
  updateArticle($('#sessions'),list.map(s => {
    const r = s.request, m = s.mission, a = s.aircraft, f = new Set(s.faults);
    const fault = (k, l) => `<button class="btn ${f.has(k) ? 'on' : ''}" data-fault="${k}" data-sid="${esc(s.sessionId)}" aria-pressed="${f.has(k)}">${l}</button>`;
    return `<article class="op-session" data-key="${esc(s.sessionId)}">
      <div class="between"><h3>${esc(r?.destination || 'Planning a trip')}${r?.pad ? ` <small class="muted">from ${esc(r.pad)}</small>` : ''}</h3>${r ? `<span class="op-state ${r.state === 'AWAITING_OPERATOR' ? 'await' : ''}">${esc(r.state.toLowerCase().replaceAll('_',' '))}</span>` : ''}</div>
      <p class="progress-readout">${m ? esc(m.status)+' · '+fmtDist(m.visitorProgressM)+' / '+fmtDist(m.guidedLengthM) : r?.reason ? esc(r.reason) : r ? 'Guide request' : 'Waiting for a guide request'}</p>
      <details class="details-tele"><summary>Flight and visitor details</summary>
      <dl class="kv">
        <dt>Mission</dt><dd>${esc(m ? m.status + (m.rc ? ' · RC' : '') + (m.legCount ? ` · leg ${m.legIndex + 1}/${m.legCount}` : '') : '—')}</dd><dt>Hold</dt><dd>${esc(m?.holdReason || '—')}</dd>
        <dt>Visitor progress</dt><dd>${m ? `${fmtDist(m.visitorProgressM)} / ${fmtDist(m.guidedLengthM)}` : '—'}</dd><dt>Lead</dt><dd>${m?.leadM != null && ['leading', 'waiting', 'paused'].includes(m.status) ? Math.round(m.leadM) + ' m' : '—'}</dd>
        <dt>Position source</dt><dd>${esc(s.source)}</dd><dt>Last fix</dt><dd>${s.lastFix ? `±${Math.round(s.lastFix.accuracyM)} m · ${fmtAge(s.lastFix.ageS)}` : '—'}</dd>
        <dt>Aircraft</dt><dd>${a ? `${esc(a.mode)} · ${a.altM.toFixed(1)} m · ${fmtAge(a.ageS)}` : '—'}</dd><dt>Battery / EKF</dt><dd>${a ? `${a.batteryV.toFixed(2)} V ${a.batteryPct}% · ${esc(a.ekf)}` : '—'}</dd>
        <dt>GPS / link</dt><dd>${a ? `${a.sats} sats HDOP ${a.hdop.toFixed(1)} · ${a.rssiDbm} dBm` : '—'}</dd><dt>Session</dt><dd>${s.closed ? 'closed' : 'open'} · seen ${fmtAge(s.lastSeenAgeS)}</dd>
      </dl></details>
      <div class="btns">
        ${r?.state === 'AWAITING_OPERATOR' ? `<button class="btn primary" data-decide="1" data-rid="${esc(r.requestId)}">Approve</button><button class="btn" data-decide="0" data-rid="${esc(r.requestId)}">Decline</button>` : ''}
        ${m ? `<button class="btn ${m.rc ? 'on' : ''}" data-rc="${m.rc ? 0 : 1}" data-sid="${esc(s.sessionId)}">${m.rc ? 'Hand back from RC' : 'RC takeover'}</button>` : ''}
        ${s.source === 'operator-device' ? `<button class="btn on" data-handover="visitor" data-sid="${esc(s.sessionId)}">Return position source to visitor</button>` : `<button class="btn" data-handover="operator-device" data-sid="${esc(s.sessionId)}">Use this device as position source</button>`}
      </div>
      <details style="margin-top:10px"><summary class="small">Fault injection (simulated aircraft only)</summary><div class="btns">${fault('aircraft_link', 'Telemetry lost')}${fault('gps_ekf', 'GPS/EKF degraded')}${fault('low_battery', 'Low battery')}${fault('geofence', 'Fence breach')}${fault('rc_link', 'RC link lost')}</div></details>
    </article>`;
  }).join(''));
}

document.addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b || !data || b.disabled) return;
  try {
    if (b.dataset.dropDecide) { const ok = b.dataset.dropDecide === '1'; await call('drop/decide', { method: 'POST', body: { id: b.dataset.oid, approve: ok } }); announce(ok ? 'Delivery approved' : 'Delivery declined'); }
    else if (b.dataset.dropAbort) { if (!confirm('Recall the drone to base? The order will not be delivered.')) return; await call('drop/abort', { method: 'POST', body: { id: b.dataset.dropAbort } }); announce('Drone recalled'); }
    else if (b.dataset.aircraft) await call('operator/aircraft', { method: 'POST', body: { available: data.aircraftAvailable + +b.dataset.aircraft } });
    else if (b.dataset.handoff) await call(`operator/pads/${encodeURIComponent(b.dataset.pid)}`, { method: 'POST', body: { handoff: b.dataset.handoff === '1' } });
    else if (b.id === 'auto') await call('operator/auto-approve', { method: 'POST', body: { on: !data.autoApprove } });
    else if (b.dataset.decide) { await call(`operator/requests/${encodeURIComponent(b.dataset.rid)}/decision`, { method: 'POST', body: { approve: b.dataset.decide === '1' } }); announce(b.dataset.decide === '1' ? 'Approved' : 'Declined'); }
    else if (b.dataset.rc) await call(`operator/sessions/${encodeURIComponent(b.dataset.sid)}/rc`, { method: 'POST', body: { on: b.dataset.rc === '1' } });
    else if (b.dataset.fault) await call(`operator/sessions/${encodeURIComponent(b.dataset.sid)}/faults`, { method: 'POST', body: { name: b.dataset.fault, on: b.getAttribute('aria-pressed') !== 'true' } });
    else if (b.dataset.handover) await handover(b.dataset.sid, b.dataset.handover);
    else return;
    poll();
  } catch (err) { report('Action failed. '+err.message); }
});
document.addEventListener('change', async e => {
  const s = e.target.closest('select[data-pad]'); if (!s) return;
  try { await call(`operator/pads/${encodeURIComponent(s.dataset.pad)}`, { method: 'POST', body: { status: s.value } }); poll(); }
  catch (err) { report('Pad update failed. '+err.message); lastPads=null; s.value=data?.pads.find(p=>p.id===s.dataset.pad)?.status || 'unknown'; poll(); }
});

/** Handover: this device's own location becomes the visitor position for that session. Fixes are
 *  sent as they arrive and dropped if the request fails; nothing is queued for later. */
async function handover(sessionId, source) {
  if (mode === 'demo') return call(`operator/sessions/${encodeURIComponent(sessionId)}/handover`, { method: 'POST', body: { source } }); // the simulation supplies the operator device's positions
  if (source === 'operator-device') {
    assisting?.loc.stop();
    const loc = new DeviceLocation({
      onSample: smp => call(`operator/sessions/${encodeURIComponent(sessionId)}/samples`, { method: 'POST', body: { sample: { ...smp, source: 'operator-device' } } }).catch(() => {}),
      onError: code => { report('This device cannot share location. '+code); }
    });
    if (!loc.start()) return;
    assisting = { sessionId, loc };
  } else if (assisting?.sessionId === sessionId) { assisting.loc.stop(); assisting = null; }
  await call(`operator/sessions/${encodeURIComponent(sessionId)}/handover`, { method: 'POST', body: { source } });
}

// A NAVI ground station serving this page? Use it (sign-in only if it asks for a token).
// Otherwise run the demo console against the visitor app in another tab.
let stationSim = false;
(async () => {
  let server = false;
  try { const r = await fetch('/api/health', { cache: 'no-store' }); const info = r.ok && await r.json(); server = info.service === 'navi-gcs'; stationSim = info.aircraftSource === 'simulated'; } catch {}
  if (!server) { mode = 'demo'; return start(); }
  call('operator/sessions').then(start).catch(() => { $('#signin').hidden=false; $('#op-pill').textContent = 'Sign in'; token = null; try { sessionStorage.removeItem('navi.operator'); } catch {} });
})();
