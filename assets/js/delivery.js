import { catalog } from './delivery-parts.js';
import { cameraAt, createRenderer, pickPart, project } from './delivery-renderer.js';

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
  const parts = header.parts.map(([name, delta, , descriptors]) => ({
    code: name.split(' ')[0],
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
  let startPointer;
  Object.entries(catalog).forEach(([code, [title]]) => select.add(new Option(`${code} · ${title}`, code)));
  const activeButtons = (attribute, value) => document.querySelectorAll(`[data-${attribute}]`).forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset[attribute] === value));
  });

  function draw() {
    frame = undefined;
    const { width, height } = stage.getBoundingClientRect();
    if (!renderer || !width || !height) return;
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
    if (pending) frame = requestAnimationFrame(draw);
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
    target.azimuth -= dx;
    target.elevation = clamp(target.elevation + dy, -1.38, Math.PI / 2);
    if (viewpoint) { viewpoint = ''; activeButtons('view', ''); }
    motorOverlay.hidden = true;
    redraw();
  }

  document.querySelectorAll('[data-preset]').forEach(button => button.addEventListener('click', () => setPreset(button.dataset.preset)));
  document.querySelectorAll('[data-view]').forEach(button => button.addEventListener('click', () => {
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
  select.addEventListener('change', () => setPart(select.value));
  isolate.addEventListener('change', () => { state.isolate = isolate.checked; redraw(); });
  pin.addEventListener('click', () => { state.pin = !state.pin; syncHandoff(); redraw(); });
  door.addEventListener('click', () => { target.door = target.door ? 0 : 1.75; syncHandoff(); redraw(); });
  window.addEventListener('navi:select-part', event => setPart(event.detail.id));

  setPart(window.naviPendingPart ?? select.value);
  try {
    model = await loadMesh();
    renderer = createRenderer($('delivery-canvas'), model);
    stage.dataset.renderer = renderer.mode;
    status.hidden = true;
    syncHandoff();
  } catch (error) {
    console.error('Delivery model could not be loaded', error);
    status.textContent = 'Interactive CAD unavailable. The original assembly render is shown.';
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
  new ResizeObserver(redraw).observe(stage);
  redraw();
}
