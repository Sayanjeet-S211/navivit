// Campus geometry is available even before the other tab connects. Pad readiness,
// route and aircraft position only come from a current operator snapshot.
import { Campus } from './campus.js';
import { MapView } from './map.js';
import { installAtlas } from './atlas.js';
import { DROP } from './drop-catalog.js';
import { $, esc, icon } from './ui.js';

export async function operationsMap(onPad) {
  const [raw, sites] = await Promise.all(['campus','pads'].map(key=>fetch('data/'+key+'.v1.json').then(r=>r.json())));
  const campus = new Campus(raw, undefined, sites);
  const view = new MapView($('#campus-map'),campus,{onPad: pad => select(pad)});
  const L = window.L;
  view.setBase('path');
  view.setLayers({network:true,pads:true});
  const atlas = installAtlas(view);
  $('#site-count').textContent = campus.destinations.length;
  $('#site-pads').textContent = campus.pads.length;
  $('#site-range').textContent = DROP.rangeM+' m';
  $('#site-weight').textContent = DROP.maxG+' g';
  $('#campus-facts').hidden = false;
  const route = L.layerGroup().addTo(view.map);
  let selected, pathNode, padKey, routeCoords;
  const selection = $('#op-map-selection');
  function fit(showRoute = false) {
    view.invalidate();
    if (showRoute && routeCoords) {
      view.map.fitBounds(routeCoords, {paddingTopLeft:[42,46],paddingBottomRight:[78,50],maxZoom:18.5,animate:false});
      return;
    }
    view.map.fitBounds(campus.boundary, {paddingTopLeft:[15,15],paddingBottomRight:[56,24],animate:false});
  }
  function select(pad) {
    selected = pad || null;
    selection.hidden = !pad;
    if (pad) {
      selection.innerHTML = '<button data-find="'+esc(pad.id)+'">'+icon('pin')+esc(pad.name)+icon('next')+'</button><button aria-label="Clear map selection">'+icon('close')+'</button>';
      view.map.setView(pad.ll,18.5,{animate:false});
    } else fit();
    atlas('operator');
  }
  selection.addEventListener('click',e=>{
    if (e.target.closest('[data-find]')) onPad(selected);
    else if (e.target.closest('button')) select(null);
  });
  $('#map-in').onclick = () => view.map.zoomIn();
  $('#map-out').onclick = () => view.map.zoomOut();
  $('#map-reset').onclick = () => select(null);
  new ResizeObserver(()=>{ if (!selected) fit(true); else view.invalidate(); }).observe(view.el);
  fit();
  atlas('operator');
  const update = data => {
    const pads = data?.pads || campus.pads.map(p=>({id:p.id,status:'unknown'}));
    const key = JSON.stringify(pads.map(p=>[p.id,p.status,p.handoff]));
    if (key !== padKey) { view.setPadStates(pads); padKey = key; }
    const a = data?.drop?.active;
    const node = a && !a.finished && !a.cancelled ? a.node : null;
    if (node !== pathNode) {
      pathNode = node;
      route.clearLayers();
      const path = campus.node(node) && campus.path(DROP.baseNode,node);
      // Frame a new delivery once. Leave manual zoom and selected pads alone during updates.
      routeCoords = path?.coords;
      if (!selected) fit(true);
      if (path) {
        L.polyline(path.coords,{pane:'route',weight:9,className:'rt-glow',interactive:false}).addTo(route);
        L.polyline(path.coords,{pane:'route',weight:4,className:'rt-guided',interactive:false}).addTo(route);
        L.polyline(path.coords,{pane:'route',weight:4,className:'rt-pulse',interactive:false}).addTo(route);
        L.circleMarker(campus.node(node).ll,{pane:'route',className:'pad-ring',radius:13,interactive:false}).addTo(route);
      }
      $('#map-label').textContent = path ? 'NAVI Drop · '+a.id : campus.pads.length+' proposed sites';
    }
    view.setAircraft(node && a.aircraftLL ? {ll:a.aircraftLL,heading:a.heading} : null);
  };
  return { update, sites:campus.pads, locate: id=>select(campus.pad(id)) };
}
