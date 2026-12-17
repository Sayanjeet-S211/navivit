// Labels use the same surveyed entrance coordinates as the route planner. Keep the
// text inside the visible portion of the map, including when a sheet covers part of it.
import { esc } from './ui.js';
const L = window.L;
const priority = ['main-gate', 'academic-block-1', 'admin-block', 'north-square', '2nd-gate', 'a-block-hostel', 'football-ground', 'gazebo', 'cricket-ground', 'academic-block-4', 'f-block-hostel', 'guest-house', 'swimming-pool'];
const rank = id => priority.includes(id) ? priority.indexOf(id) : priority.length;
const compact = name => name.replace('Academic Block ', 'AB').replace('Mahatma Gandhi Auditorium', 'MG Auditorium');
const overlap = (a,b) => a.x < b.x+b.w && b.x < a.x+a.w && a.y < b.y+b.h && b.y < a.y+a.h;

export function installAtlas(view, choose) {
  const map = view.map, el = view.el;
  const layer = L.layerGroup().addTo(map);
  const pane = map.createPane('placeNames');
  pane.style.zIndex = 530;
  const ordered = [...view.campus.destinations].sort((a,b) => rank(a.id)-rank(b.id));
  const measure = document.createElement('canvas').getContext('2d');
  let screen = 'boot', frame = 0;
  function paint() {
    frame = 0;
    layer.clearLayers();
    if (screen === 'boot') return;
    const rect = el.getBoundingClientRect();
    const sheet = document.querySelector('#sheet');
    const box = sheet?.getBoundingClientRect();
    const clip = { l: 8, r: rect.width-8, t: 8, b: rect.height-17 };
    if (box) {
      if (box.width >= rect.width-2) clip.b = Math.min(clip.b, box.top-rect.top-4);
      else if (box.left <= rect.left+2) clip.l = box.right-rect.left+8;
      else clip.r = box.left-rect.left-8;
    }
    if (box) {
      const cover = box.width >= rect.width-2 ? Math.max(0,rect.bottom-box.top) : 0;
      el.style.setProperty('--sheet-cover',cover+'px');
    }
    if (screen === 'guidance') return;
    const small = clip.r-clip.l < 520 || clip.b-clip.t < 370;
    const canChoose = choose && ['welcome','place','directory'].includes(screen);
    const op = screen === 'operator';
    const limit = Math.round((clip.r-clip.l)*(clip.b-clip.t)/(small?14500:29000));
    const cap = Math.max(3,Math.min(canChoose?16:10,limit));
    const blockers = [...el.parentElement.querySelectorAll('.map-ctrls,.atlas-key,.atlas-caption,.op-zoom,.op-map-tag,.map-toggle,.banners .banner')].map(x=>x.getBoundingClientRect())
      .filter(r=>r.width && r.height).map(r=>({x:r.left-rect.left-4,y:r.top-rect.top-4,w:r.width+8,h:r.height+8}));
    const points = view.campus.pads.map(p=>map.latLngToContainerPoint(p.ll));
    // Leave room for the position and endpoint markers during route previews.
    const pins = [...el.querySelectorAll('.mk-origin,.mk-dest,.mk-base,.mk-handoff')];
    for (const pin of pins) {
      const r = pin.getBoundingClientRect();
      blockers.push({x:r.x-rect.x-4,y:r.y-rect.y-3,w:r.width+8,h:r.height+6});
    }
    const fontSize = small ? 11 : op ? 12 : 14;
    measure.font = '600 '+fontSize+'px Inter, sans-serif';
    let count = 0;
    for (const place of ordered) {
      if (count >= cap) break;
      const ll = place.entranceLL[0], pt = map.latLngToContainerPoint(ll);
      const text = compact(place.name);
      const w = Math.ceil(measure.measureText(text).width)+18, h = small ? 26 : 30;
      const gap = canChoose && !view.showPads ? 5 : 12;
      const options = [[gap,-h/2],[-w-gap,-h/2],[-w/2,-gap-h],[-w/2,gap]];
      if (pt.x<clip.l||pt.x>clip.r||pt.y<clip.t||pt.y>clip.b) continue;
      const position = options.find(([dx,dy])=>{
        const x=pt.x+dx,y=pt.y+dy;
        if (x<clip.l || y<clip.t || x+w>clip.r || y+h>clip.b) return false;
        const bounds = {x:x-3,y:y-3,w:w+6,h:h+6};
        if (blockers.some(b=>overlap(b,bounds))) return false;
        return (!op && !view.showPads && canChoose) || !points.some(p=>overlap({x:p.x-5,y:p.y-5,w:10,h:10},bounds));
      });
      if (!position) continue;
      const [dx,dy] = position;
      blockers.push({x:pt.x+dx-4,y:pt.y+dy-4,w:w+8,h:h+8},{x:pt.x-7,y:pt.y-7,w:14,h:14});
      const action = screen === 'directory' ? 'Route to ' : 'Start at ';
      const label = canChoose ? '<button type="button" aria-label="'+esc(action+place.name)+'">'+esc(text)+'</button>' : '<span>'+esc(text)+'</span>';
      const icon = L.divIcon({className:'atlas-label'+(canChoose?' selectable':'')+(small?' compact':'')+(place.id==='main-gate'?' gate':''),
        html:label+(canChoose && !view.showPads ? '<i style="left:'+(-dx)+'px;top:'+(-dy)+'px"></i>':''),
        iconSize:[w,h],iconAnchor:[-dx,-dy]});
      const mark = L.marker(ll,{ icon, pane:'placeNames', interactive:false,keyboard:false }).addTo(layer);
      if (canChoose) {
        const btn=mark.getElement().querySelector('button');
        L.DomEvent.disableClickPropagation(btn);
        btn.addEventListener('click',()=>choose(place));
      }
      count++;
    }
  }
  function schedule() { if (!frame) frame=requestAnimationFrame(paint); }
  map.on('moveend resize',schedule);
  const resize = new ResizeObserver(schedule);
  resize.observe(el);
  if (document.getElementById('sheet')) resize.observe(document.getElementById('sheet'));
  document.fonts.ready.then(schedule);
  return name => { screen=name; schedule(); };
}
