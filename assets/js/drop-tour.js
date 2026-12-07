import { loadCampus } from './graph.js';

const $ = id => document.getElementById(id);
const phases = [
  { title: 'Order placed', seconds: 3, copy: 'The visitor selects two sealed ORS sachets and a campus pickup point.' },
  { title: 'Operator approval', seconds: 3, copy: 'The app waits for approval before dispatch. In the operator console, an order can also be declined.' },
  { title: 'Loading at Central Pad', seconds: 5, copy: 'The crew places the parcel inside the fixed bay and secures the front door for transit.' },
  { title: 'On the way', seconds: 8, copy: 'The tracking screen follows the simulated aircraft along the campus paths to the selected pickup point.' },
  { title: 'Ground pickup', seconds: 7, copy: 'After landing, the app shows a four-digit pickup code and a hold-to-open button. In the CAD design, the transit pin comes out before the door opens.' },
  { title: 'Return to Central Pad', seconds: 6, copy: 'After collection, the simulated aircraft retraces the route to Central Pad, ready for another order.' },
];
const starts = phases.map((_, i) => phases.slice(0, i).reduce((sum, phase) => sum + phase.seconds, 0));
const duration = starts.at(-1) + phases.at(-1).seconds;
const clamp = n => Math.max(0, Math.min(1, n));
const ease = n => { const t = clamp(n); return t * t * (3 - 2 * t); };
const ramp = (value, a, b) => ease((value - a) / (b - a));

function drawMap(graph, endId, name) {
  const start = graph.pads.find(pad => pad.name === 'Central Pad');
  const route = graph.routeBetween(start.id, endId);
  const coords = route.coords.map(graph.xy);
  const xs = coords.map(p => p[0]), ys = coords.map(p => p[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const scale = Math.min(415 / Math.max(1, maxX - minX), 194 / Math.max(1, maxY - minY));
  const project = ([x, y]) => [300 + scale * (x - (minX + maxX) / 2), 159 - scale * (y - (minY + maxY) / 2)];
  const points = coords.map(project);
  const pixel = point => point.map(n => n.toFixed(1)).join(',');
  const line = 'M' + points.map(pixel).join('L');
  const edges = graph.edges.map(([a, b]) => [a, b].map(id => pixel(project(graph.xy(graph.N[id])))));
  $('drop-streets').setAttribute('d', edges.map(([a, b]) => 'M' + a + 'L' + b).join(''));
  $('drop-planned').setAttribute('d', line);
  $('drop-trail').setAttribute('d', line);
  const ends = [points[0], points.at(-1)];
  [$('drop-base'), $('drop-target')].forEach((marker, i) => {
    const [x, y] = ends[i], label = marker.querySelector('text');
    marker.setAttribute('transform', 'translate(' + pixel(ends[i]) + ')');
    label.setAttribute('x', x > 360 ? 12 : -12);
    label.setAttribute('text-anchor', x > 360 ? 'end' : 'start');
    label.setAttribute('y', y < ends[1 - i][1] ? -27 : 35);
    label.textContent = i ? name : 'Central Pad';
  });
  return { metres: Math.round(route.m), length: $('drop-planned').getTotalLength() };
}

function drawBay(loading, u) {
  // Orthographic diagram of the door rotating on its vertical hinge.
  const open = loading ? 1 - ramp(u, .58, .86)
    : ramp(u, .17, .40) * (1 - ramp(u, .78, .96));
  const parcel = loading ? 1 - ramp(u, .10, .54) : ramp(u, .42, .74);
  const pin = loading ? ramp(u, .86, 1) : 1 - ramp(u, .02, .16) + ramp(u, .96, 1);
  $('drop-panel').setAttribute('transform', 'translate(182 165) scale(' + Math.cos(open * 1.55).toFixed(3) + ' 1)');
  $('drop-package').setAttribute('transform', 'translate(' + (parcel * 218).toFixed(1) + ' 0)');
  $('drop-pin').setAttribute('opacity', pin.toFixed(2));
  $('drop-pin').setAttribute('transform', 'translate(' + ((1 - pin) * 18).toFixed(1) + ' 0)');
}

export async function initDropTour() {
  const graph = await loadCampus();
  const dest = $('drop-dest'), play = $('drop-play'), slider = $('drop-time'), board = $('drop-demo');
  const map = $('drop-map'), bay = $('drop-bay');
  const steps = [...board.querySelectorAll('[data-drop-step]')];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let route, time = 0, previousPhase = -1, previousEnd = false;
  let playing = !reduced.matches, visible = false, last = null, frame = 0;
  function setText(element, text) {
    if (element.textContent !== text) element.textContent = text;
  }
  function render() {
    const done = time >= duration;
    const step = starts.filter(start => start <= time).length - 1;
    const phase = phases[step], u = clamp((time - starts[step]) / phase.seconds);
    const name = dest.selectedOptions[0].text;
    const closeup = step === 2 || step === 4;
    if (step !== previousPhase || done !== previousEnd) {
      previousPhase = step;
      previousEnd = done;
      board.dataset.scene = closeup ? 'bay' : 'map';
      map.setAttribute('aria-hidden', String(closeup));
      bay.setAttribute('aria-hidden', String(!closeup));
      $('drop-phase-no').textContent = '0' + (step + 1) + ' / 06';
      $('drop-phase-title').textContent = done ? 'Back at Central Pad' : phase.title;
      $('drop-phase-copy').textContent = done ? 'The sample order is complete. Choose another pickup point or replay this delivery.' : phase.copy;
      steps.forEach((button, i) => button.setAttribute('aria-pressed', String(i === step)));
      board.dataset.phase = String(step);
    }
    let label, value;
    if (closeup) {
      drawBay(step === 2, u);
      label = step === 2 ? 'Parcel bay' : 'Pickup code · example';
      value = step === 4 ? '4 8 2 6' : u < .56 ? 'Loading' : u < .87 ? 'Closing' : 'Secured';
    } else {
      const locator = $('drop-locator'), approved = $('drop-approved');
      const pulse = u * 2 % 1;
      locator.setAttribute('r', String(12 + 12 * pulse));
      locator.setAttribute('opacity', step === 0 ? String(.9 * (1 - pulse)) : '0');
      approved.setAttribute('stroke-dasharray', (step === 1 ? ramp(u, .02, .70) : 0) + ' 1');
      const fraction = step === 3 ? ease(u) : step === 5 ? 1 - ease(u) : 0;
      const path = $('drop-planned'), point = path.getPointAtLength(fraction * route.length);
      $('drop-craft').setAttribute('transform', 'translate(' + point.x.toFixed(1) + ' ' + point.y.toFixed(1) + ')');
      $('drop-trail').setAttribute('stroke-dasharray', fraction.toFixed(4) + ' 1');
      if (step === 0) { label = 'Demo box + items'; value = '80 g + 45 g'; }
      else if (step === 1) { label = 'Approved route'; value = route.metres + ' m'; }
      else if (step === 3) { label = 'To ' + name; value = Math.round((1 - fraction) * route.metres) + ' m'; }
      else { label = 'To Central Pad'; value = Math.round(fraction * route.metres) + ' m'; }
    }
    setText($('drop-readout-label'), label);
    setText($('drop-readout'), value);
    slider.value = Math.round(time / duration * 1000);
    slider.setAttribute('aria-valuetext', phase.title + ', ' + Math.round(u * 100) + '%');
    setText(play, done ? 'Replay delivery' : playing ? 'Pause delivery' : 'Play delivery');
  }
  function tick(now) {
    frame = 0;
    if (!visible || document.hidden || !playing) { last = null; return; }
    time = Math.min(duration, time + (last === null ? 0 : Math.min(.2, (now - last) / 1000)));
    last = now;
    if (time === duration) playing = false;
    render();
    if (playing) frame = requestAnimationFrame(tick);
  }
  function resume() {
    last = null;
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    render();
    if (playing && visible && !document.hidden) frame = requestAnimationFrame(tick);
  }
  function seek(seconds) {
    playing = false;
    time = seconds;
    resume();
  }
  function selectRoute() {
    route = drawMap(graph, Number(dest.value), dest.selectedOptions[0].text);
    time = 0;
    previousPhase = -1;
    resume();
  }
  steps.forEach((button, i) => button.addEventListener('click', () => {
    playing = !reduced.matches;
    time = starts[i] + (playing ? 0 : phases[i].seconds * .5);
    resume();
  }));
  slider.addEventListener('pointerdown', () => { playing = false; resume(); });
  slider.addEventListener('input', () => seek(Number(slider.value) * duration / 1000));
  play.addEventListener('click', () => {
    if (time === duration) time = 0;
    playing = !playing;
    resume();
  });
  dest.addEventListener('change', selectRoute);
  reduced.addEventListener('change', () => { playing = !reduced.matches && time < duration; resume(); });
  document.addEventListener('visibilitychange', resume);
  bay.removeAttribute('hidden');
  play.disabled = slider.disabled = false;
  selectRoute();
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; resume(); }, { threshold: .04 }).observe(board);
}
