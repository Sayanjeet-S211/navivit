import { loadCampus } from './graph.js';
import { DROP, ITEMS } from '../../app/js/drop-catalog.js';

const $ = id => document.getElementById(id);
const phases = [
  { title: 'Your parcel', seconds: 3 },
  { title: 'Operator approval', seconds: 3, copy: 'The operator reviews the pickup point and the loaded weight before approving this simulated trip.' },
  { title: 'Loading at Central Pad', seconds: 5, copy: 'The crew places the parcel inside the fixed bay and secures the front door for transit.' },
  { title: 'On the way', seconds: 8, copy: 'The F450 follows the mapped campus path. The highlighted line shows the distance covered.' },
  { title: 'Ground pickup', seconds: 7, copy: 'After landing and disarming, the app shows a pickup code. The door opens for collection in this simulation.' },
  { title: 'Return to Central Pad', seconds: 6, copy: 'After collection, the simulated aircraft retraces the route to Central Pad, ready for another order.' },
];
const starts = phases.map((_, i) => phases.slice(0, i).reduce((sum, phase) => sum + phase.seconds, 0));
const duration = starts.at(-1) + phases.at(-1).seconds;
const clamp = n => Math.max(0, Math.min(1, n));
const ease = n => { const t = clamp(n); return t * t * (3 - 2 * t); };
const ramp = (value, a, b) => ease((value - a) / (b - a));

// Several buildings have more than one entrance. Use the closest one by path length.
function deliveryRoutes(graph) {
  return graph.dests.map(dest => {
    const paths = dest.ents.map(id => graph.routeBetween(DROP.baseNode, id)).filter(Boolean);
    const route = paths.sort((a, b) => a.m - b.m)[0];
    const name = dest.name.replace('A Block hostel', 'A Block Hostel').replace('volleyball Court', 'Volleyball Court');
    return { name, route };
  }).filter(dest => dest.route);
}

function drawMap(graph, route, name) {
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
    label.setAttribute('x', x > 300 ? 12 : -12);
    label.setAttribute('text-anchor', x > 300 ? 'end' : 'start');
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
  const itemSelect = $('drop-item'), plus = $('drop-plus'), minus = $('drop-minus');
  const appLink = $('drop-app'), appBase = new URL(appLink.href);
  const routes = deliveryRoutes(graph);
  const used = new Set();
  dest.replaceChildren();
  for (const { name, route } of routes) {
    const node = route.nodes.at(-1);
    // Shared building entrances still need distinct options in the selector.
    const value = used.has(node) ? node + '-' + dest.length : String(node);
    used.add(node);
    const suffix = route.m > DROP.rangeM ? ' · out of range' : '';
    dest.add(new Option(name + ' · ' + Math.round(route.m) + ' m' + suffix, value));
  }
  dest.value = '236';
  itemSelect.replaceChildren(...ITEMS.map(item => new Option(item.name + ' · ' + item.g + ' g', item.id)));
  itemSelect.value = 'ors';
  dest.disabled = itemSelect.disabled = false;
  $('drop-meter').max = DROP.maxG;
  let quantity = 1, selectedItem, choice, inRange;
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
    const name = choice.name;
    const closeup = step === 2 || step === 4;
    if (step !== previousPhase || done !== previousEnd) {
      previousPhase = step;
      previousEnd = done;
      board.dataset.scene = closeup ? 'bay' : 'map';
      map.setAttribute('aria-hidden', String(closeup));
      bay.setAttribute('aria-hidden', String(!closeup));
      $('drop-phase-no').textContent = '0' + (step + 1) + ' / 06';
      const title = $('drop-phase-title'), copy = $('drop-phase-copy');
      title.textContent = phase.title;
      copy.textContent = phase.copy || '';
      if (!inRange) {
        title.textContent = 'Outside demo range';
        copy.textContent = name + ' is beyond the ' + DROP.rangeM + ' m route limit. Choose a closer pickup point to play the delivery.';
      } else if (done) {
        title.textContent = 'Back at Central Pad';
        copy.textContent = 'Delivery complete. Choose another pickup point or replay this trip.';
      } else if (step === 0) {
        copy.textContent = quantity + ' × ' + selectedItem.name + ' for ' + name + '. The ' + DROP.boxG + ' g box counts toward the ' + DROP.maxG + ' g limit.';
      }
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
      if (step === 0) { label = 'From Central Pad'; value = route.metres + ' m'; }
      else if (step === 1) { label = 'Approved route'; value = route.metres + ' m'; }
      else if (step === 3) { label = 'To ' + name; value = Math.round((1 - fraction) * route.metres) + ' m'; }
      else { label = 'To Central Pad'; value = Math.round(fraction * route.metres) + ' m'; }
    }
    setText($('drop-readout-label'), label);
    setText($('drop-readout'), value);
    slider.value = Math.round(time / duration * 1000);
    slider.style.setProperty('--played', (time / duration * 100).toFixed(1) + '%');
    slider.setAttribute('aria-valuetext', $('drop-phase-title').textContent + ', ' + Math.round(u * 100) + '%');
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
  function updateOrder(autoplay = false) {
    selectedItem = ITEMS[itemSelect.selectedIndex];
    const mass = DROP.boxG + selectedItem.g * quantity;
    const atLimit = mass + selectedItem.g > DROP.maxG;
    plus.disabled = atLimit;
    minus.disabled = quantity <= 1;
    $('drop-qty').value = quantity;
    $('drop-mass').textContent = mass + ' / ' + DROP.maxG + ' g';
    $('drop-meter').value = mass;
    $('drop-check').textContent = atLimit
      ? 'Another item would exceed ' + DROP.maxG + ' g. You have ' + (DROP.maxG - mass) + ' g left.' : '';
    const selectedRoute = routes[dest.selectedIndex];
    if (choice !== selectedRoute) {
      choice = selectedRoute;
      route = drawMap(graph, choice.route, choice.name);
      map.setAttribute('aria-label', 'Campus path from Central Pad to ' + choice.name + ', ' + route.metres + ' metres');
    }
    inRange = choice.route.m <= DROP.rangeM && choice.route.m >= 10;
    play.disabled = slider.disabled = !inRange;
    for (const button of steps) button.disabled = !inRange;
    const url = new URL(appBase);
    if (inRange) {
      url.searchParams.set('pickup', 'n' + choice.route.nodes.at(-1));
      url.searchParams.set('item', selectedItem.id);
      url.searchParams.set('qty', quantity);
    }
    appLink.href = url.href;
    appLink.textContent = inRange ? 'Continue in the app' : 'Open the ordering app';
    playing = inRange && autoplay && !reduced.matches;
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
  dest.addEventListener('change', () => updateOrder());
  itemSelect.addEventListener('change', () => {
    quantity = 1;
    updateOrder();
  });
  minus.addEventListener('click', () => {
    quantity--;
    updateOrder();
  });
  plus.addEventListener('click', () => {
    quantity++;
    updateOrder();
  });
  reduced.addEventListener('change', () => { playing = inRange && !reduced.matches && time < duration; resume(); });
  document.addEventListener('visibilitychange', resume);
  bay.removeAttribute('hidden');
  updateOrder(true);
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; resume(); }, { threshold: .04 }).observe(board);
}
