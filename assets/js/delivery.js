import { catalog } from './delivery-parts.js';
import { cameraAt, createRenderer, pickPart, project, subsystem } from './delivery-renderer.js';

import { initMotionTour } from './motion-tour.js';

const $ = id => document.getElementById(id);
const views = {
  iso: [0.57, 0.41],
  top: [Math.PI, Math.PI / 2],
  front: [0, 0],
  side: [Math.PI / 2, 0],
};
const motors = { M1: [159.1, 159.1, 109], M2: [-159.1, -159.1, 109], M3: [-159.1, 159.1, 109], M4: [159.1, -159.1, 109] };
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const meshUrl = 'assets/data/f450-delivery.mesh.gz';

async function loadMesh() {
  const embedded = $('delivery-mesh');
  const raw = embedded
    ? new Blob([Uint8Array.from(atob(embedded.textContent.trim()), ch => ch.charCodeAt(0))]).stream()
    : (await fetch(meshUrl).then(response => {
      if (!response.ok) throw new Error(`CAD download failed (${response.status})`);
      return response;
    })).body;
  const unpacked = await new Response(raw.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const length = new DataView(unpacked).getUint32(0, true);
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(unpacked, 4, length)));
  let offset = 4 + length;
  const view = new DataView(unpacked);
  const parts = header.parts.map(([name, delta, center, descriptors]) => ({
    code: name.split(' ')[0],
    layer: subsystem(name.split(' ')[0]),
    center,
    spinDirection: name.includes(' CCW ') ? 1 : -1,
    offset: delta,
    meshes: descriptors.map(([color, motion, vertices, triangles]) => {
      const positions = new Int16Array(vertices * 3);
      const indices = new Uint16Array(triangles);
      for (let i = 0; i < positions.length; i++, offset += 2) positions[i] = view.getInt16(offset, true);
      for (let i = 0; i < indices.length; i++, offset += 2) indices[i] = view.getUint16(offset, true);
      return { color, motion, positions, indices };
    }),
  }));
  return { parts, units: header.units, doorPivot: header.doorPivot };
}

function initParcelFit() {
  const form = $('parcel-fit'), output = $('parcel-result');
  const update = () => {
    const values = [...form.querySelectorAll('input')].map(input => input.valueAsNumber);
    if (!form.checkValidity() || values.some(value => !Number.isFinite(value))) {
      output.textContent = 'Enter three positive dimensions.';
      output.dataset.fit = '';
      return;
    }
    // Try all axis-aligned orientations. This checks only the external bounding box.
    const sorted = values.sort((a, b) => a - b);
    const clears = sorted.every((value, i) => value < [80, 100, 150][i]);
    output.dataset.fit = clears ? 'maybe' : 'no';
    output.textContent = clears
      ? 'Within the outer dimensions. Measure the interior and door opening to confirm fit.'
      : 'Exceeds or matches an outer dimension in every axis-aligned orientation.';
  };
  form.addEventListener('input', update);
  form.addEventListener('submit', event => event.preventDefault());
  update();
}

export async function initDelivery() {
  initParcelFit();
  const stage = $('delivery-stage'), status = $('delivery-status'), select = $('delivery-part');
  const detail = $('delivery-part-detail'), isolate = $('delivery-isolate');
  const pin = $('delivery-pin'), door = $('delivery-door'), handoff = $('delivery-handoff-status');
  const motorOverlay = $('delivery-motor-overlay'), slider = $('explode'), percent = $('explode-value');
  const initial = { azimuth: views.iso[0], elevation: views.iso[1], zoom: 1, separation: 0, door: 0, center: [0, 0, 30] };
  const target = { ...initial }, current = { ...initial };
  const state = { selected: '', isolate: false, pin: true };
  let preset = 'assembly', viewpoint = 'iso', frame, model, renderer, camera;
  const spots = $('part-hotspots'), dims = $('cad-dimensions'), layer = $('delivery-layer');
  let startPointer, inView = false, lastTime = 0;
  state.rotor = 0;
  const spin = $('tg-spin'), auto = $('tg-orbit');
  const pressed = button => button.getAttribute('aria-pressed') === 'true';
  const markers = [];
  Object.entries(catalog).forEach(([code, [title]]) => select.add(new Option(`${code} · ${title}`, code)));
  const activeButtons = (attribute, value) => document.querySelectorAll(`[data-${attribute}]`).forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset[attribute] === value));
  });

  function draw(time) {
    frame = undefined;
    const { width, height } = stage.getBoundingClientRect();
    if (!renderer || !width || !height || !inView || document.hidden) { lastTime = 0; return; }
    const dt = lastTime ? Math.min((time - lastTime) / 1000, 0.25) : 0;
    lastTime = time;
    if (pressed(auto) && !startPointer) target.azimuth += dt * 0.42;
    if (pressed(spin)) state.rotor += dt * 4.4;
    const animate = !reduced && !startPointer;
    const smoothing = renderer.mode === 'WebGL' ? 0.19 : 0.30;
    let pending = false;
    for (const key of ['azimuth', 'elevation', 'zoom', 'separation', 'door']) {
      const delta = target[key] - current[key];
      const inMotion = animate && Math.abs(delta) > 0.002;
      current[key] = inMotion ? current[key] + delta * smoothing : target[key];
      pending ||= inMotion;
    }
    current.center = target.center.map((value, i) => {
      const delta = value - current.center[i];
      const inMotion = animate && Math.abs(delta) > 0.6;
      pending ||= inMotion;
      return inMotion ? current.center[i] + delta * smoothing : value;
    });
    const ratio = Math.min(devicePixelRatio, renderer.mode === 'WebGL' ? 2 : 1.25);
    const canvas = renderer.canvas;
    const w = Math.round(width * ratio), h = Math.round(height * ratio);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    camera = cameraAt(width, height, current);
    renderer.draw(camera, { ...current, ...state }, ratio);
    if (!motorOverlay.hidden) {
      for (const [key, point] of Object.entries(motors)) {
        const [x, y] = project(camera, ...point);
        motorOverlay.querySelector(`[data-marker="${key}"]`).style.transform = `translate(${x}px, ${y}px)`;
      }
    }
    if (!spots.hidden) {
      for (const [part, button] of markers) {
        const [x, y] = project(camera, ...part.center.map((n, i) => n + part.offset[i] * current.separation));
        button.hidden = !!(state.layer && part.layer !== state.layer || state.isolate && part.code !== state.selected);
        button.style.left = x + 'px';
        button.style.top = y + 'px';
      }
    }
    if (!dims.hidden) {
      // Show the nominal measurement on the assembled geometry only.
      const ends = ['M1', 'M2'].map(key => project(camera, ...motors[key]));
      const line = dims.querySelector('line'), label = dims.querySelector('text');
      ends.forEach(([x, y], i) => {
        line.setAttribute('x' + (i+1), x);
        line.setAttribute('y' + (i+1), y);
      });
      label.setAttribute('x', (ends[0][0] + ends[1][0]) / 2);
      label.setAttribute('y', (ends[0][1] + ends[1][1]) / 2 - 8);
    }
    if (pending || pressed(spin) || pressed(auto)) frame = requestAnimationFrame(draw);
    else lastTime = 0;
  }
  function redraw() {
    if (renderer && frame === undefined) frame = requestAnimationFrame(draw);
  }
  function changeView(name) {
    viewpoint = name;
    const [azimuth, elevation] = views[name];
    target.azimuth += Math.atan2(Math.sin(azimuth - target.azimuth), Math.cos(azimuth - target.azimuth));
    target.elevation = elevation;
    activeButtons('view', name);
  }
  function setPart(code) {
    state.selected = Object.hasOwn(catalog, code) ? code : '';
    select.value = state.selected;
    isolate.disabled = !state.selected;
    if (!state.selected) { isolate.checked = false; state.isolate = false; }
    const [title, description, source] = catalog[state.selected] ?? [
      'F450 delivery assembly', 'Choose a part by catalog ID or click it on the model.'
    ];
    const heading = document.createElement('h4');
    heading.textContent = title;
    const paragraph = document.createElement('p');
    paragraph.textContent = description;
    detail.replaceChildren(heading, paragraph);
    if (source) {
      const link = document.createElement('a');
      link.href = source;
      link.textContent = 'Manufacturer or firmware reference ↗';
      link.className = 'fine';
      detail.append(link);
    }
    redraw();
  }
  function setSeparation(value) {
    if (value > 0) { dims.hidden = true; $('tg-dims').setAttribute('aria-pressed', 'false'); }
    slider.value = value;
    target.separation = value / 100;
    percent.value = `${value}%`;
    redraw();
  }
  function syncHandoff() {
    pin.disabled = !renderer || preset !== 'cargo' || !!target.door;
    pin.textContent = state.pin ? 'Remove transit pin' : 'Refit transit pin';
    door.disabled = !renderer || preset !== 'cargo' || state.pin;
    door.textContent = target.door ? 'Close door' : 'Open door';
    door.setAttribute('aria-pressed', String(!!target.door));
    handoff.textContent = preset !== 'cargo' ? 'Choose Parcel bay to preview handoff.'
      : target.door ? 'Door open. Close the door before refitting the pin.'
      : state.pin ? 'Transit pin fitted. Remove it first.'
      : 'Pin removed. The door can now open in this preview.';
  }
  function setPreset(name) {
    preset = name;
    dims.hidden = true;
    $('tg-dims').setAttribute('aria-pressed', 'false');
    state.layer = layer.value = '';
    auto.setAttribute('aria-pressed', 'false');
    if (name === 'cargo') spin.setAttribute('aria-pressed', 'false');
    setSeparation(name === 'exploded' ? 100 : 0);
    target.zoom = name === 'cargo' ? 1.65 : 1;
    target.center = name === 'cargo' ? [0, 45, -5] : initial.center;
    target.door = 0;
    state.pin = true;
    isolate.checked = false;
    state.isolate = false;
    setPart(name === 'cargo' ? '15' : '');
    motorOverlay.hidden = name !== 'motors';
    changeView(name === 'motors' ? 'top' : 'iso');
    activeButtons('preset', name);
    syncHandoff();
    redraw();
  }
  function zoom(factor) {
    target.zoom = clamp(target.zoom * factor, 0.60, 3.3);
    redraw();
  }
  function orbit(dx, dy) {
    auto.setAttribute('aria-pressed', 'false');
    target.azimuth -= dx;
    target.elevation = clamp(target.elevation + dy, -1.38, Math.PI / 2);
    if (viewpoint) { viewpoint = ''; activeButtons('view', ''); }
    motorOverlay.hidden = true;
    redraw();
  }

  document.querySelectorAll('[data-preset]').forEach(button => button.addEventListener('click', () => setPreset(button.dataset.preset)));
  document.querySelectorAll('[data-view]').forEach(button => button.addEventListener('click', () => {
    auto.setAttribute('aria-pressed', 'false');
    changeView(button.dataset.view);
    motorOverlay.hidden = preset !== 'motors' || viewpoint !== 'top';
    redraw();
  }));
  document.querySelectorAll('[data-zoom]').forEach(button => button.addEventListener('click', () => zoom(button.dataset.zoom === 'in' ? 1.22 : 1 / 1.22)));
  slider.addEventListener('input', () => {
    const value = Number(slider.value);
    if (preset === 'cargo' || preset === 'motors') {
      setPreset('assembly');
    }
    activeButtons('preset', value === 0 ? 'assembly' : value === 100 ? 'exploded' : '');
    setSeparation(value);
  });
  function inspect(code) {
    if (code && state.layer && subsystem(code) !== state.layer) layer.value = state.layer = '';
    setPart(code);
  }
  select.addEventListener('change', () => inspect(select.value));
  layer.addEventListener('change', () => {
    state.layer = layer.value;
    if (state.layer) { dims.hidden = true; $('tg-dims').setAttribute('aria-pressed', 'false'); }
    if (state.selected && state.layer && subsystem(state.selected) !== state.layer) setPart('');
    redraw();
  });
  for (const id of ['tg-spin', 'tg-orbit', 'tg-hotspots', 'tg-dims', 'tg-colors']) {
    const button = $(id);
    button.addEventListener('click', () => {
      const on = !pressed(button);
      if (id === 'tg-dims' && on) { setPreset('assembly'); changeView('top'); }
      button.setAttribute('aria-pressed', String(on));
      if (id === 'tg-dims') dims.hidden = !on;
      if (id === 'tg-hotspots') spots.hidden = !on;
      if (id === 'tg-colors') state.colors = on;
      if (id === 'tg-orbit' && on) { viewpoint = ''; activeButtons('view', ''); motorOverlay.hidden = true; }
      redraw();
    });
  }
  isolate.addEventListener('change', () => { state.isolate = isolate.checked; redraw(); });
  pin.addEventListener('click', () => { state.pin = !state.pin; syncHandoff(); redraw(); });
  door.addEventListener('click', () => { target.door = target.door ? 0 : 1.75; syncHandoff(); redraw(); });
  window.addEventListener('navi:select-part', event => inspect(event.detail.id));

  setPart(window.naviPendingPart ?? select.value);
  try {
    model = await loadMesh();
    initMotionTour(model);
    for (const code of ['04','06','08','14','15','16']) {
      const part = model.parts.find(p => p.code === code);
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = code;
      button.title = catalog[code][0];
      button.setAttribute('aria-label', 'Inspect ' + button.title);
      button.addEventListener('click', () => inspect(code));
      spots.append(button);
      markers.push([part, button]);
    }
    renderer = createRenderer($('delivery-canvas'), model);
    stage.dataset.renderer = renderer.mode;
    status.hidden = true;
    syncHandoff();
  } catch (error) {
    console.error('Delivery model could not be loaded', error);
    status.textContent = $('shot-caption').textContent = 'Interactive CAD unavailable. Showing the assembly render.';
    return;
  }
  const canvas = renderer.canvas;
  canvas.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    startPointer = { id: event.pointerId, x: event.clientX, y: event.clientY, distance: 0 };
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', event => {
    if (startPointer?.id !== event.pointerId) return;
    const dx = event.clientX - startPointer.x, dy = event.clientY - startPointer.y;
    startPointer.distance += Math.hypot(dx, dy);
    startPointer.x = event.clientX;
    startPointer.y = event.clientY;
    if (startPointer.distance > 4) orbit(dx * 0.009, dy * 0.009);
  });
  canvas.addEventListener('pointerup', event => {
    if (startPointer?.id !== event.pointerId) return;
    const shouldPick = startPointer.distance <= 4;
    startPointer = undefined;
    if (!shouldPick || !camera) return;
    const bounds = canvas.getBoundingClientRect();
    const code = pickPart(model, camera, { ...current, ...state }, event.clientX - bounds.left, event.clientY - bounds.top);
    if (code || !state.isolate) setPart(code);
  });
  canvas.addEventListener('lostpointercapture', () => { startPointer = undefined; });
  canvas.addEventListener('keydown', event => {
    const deltas = { ArrowLeft: [-0.12, 0], ArrowRight: [0.12, 0], ArrowUp: [0, 0.12], ArrowDown: [0, -0.12] };
    if (deltas[event.key]) orbit(...deltas[event.key]);
    else if (event.key === '+' || event.key === '=') zoom(1.22);
    else if (event.key === '-') zoom(1 / 1.22);
    else return;
    event.preventDefault();
  });
  canvas.addEventListener('wheel', event => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    zoom(Math.exp(clamp(-event.deltaY / 400, -0.2, 0.2)));
  }, { passive: false });
  new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting;
    lastTime = 0;
    if (inView) redraw();
  }).observe(stage);
  document.addEventListener('visibilitychange', () => { lastTime = 0; redraw(); });
  new ResizeObserver(redraw).observe(stage);
  redraw();
}
