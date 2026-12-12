import { cameraAt, createRenderer, project } from './delivery-renderer.js';

const $ = id => document.getElementById(id);
const clamp = value => Math.max(0, Math.min(1, value));
const ease = value => { const t = clamp(value); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
const turn = Math.PI * 2;
const shots = { orbit: 25, explode: 11, handoff: 12 };
const base = { azimuth: .57, elevation: .38, zoom: 1, separation: 0, center: [0, 0, 30], door: 0, pin: true, rotor: 0 };
const chapters = [
  { title: 'Assembly' },
  { title: 'Structure', azimuth: .98, elevation: .15, separation: .28, selected: '01A' },
  { title: 'Propulsion', azimuth: .05, elevation: 1.42, separation: .08, selected: '04' },
  { title: 'Avionics', azimuth: -.8, elevation: .35, zoom: 1.16, separation: .86, selected: '05' },
  { title: 'Navigation', azimuth: -1.19, elevation: .37, zoom: 1.32, center: [-18, 14, 98], separation: .28, selected: '06' },
  { title: 'Parcel bay', azimuth: -.47, elevation: .04, zoom: 1.64, center: [0, 42, -1], door: 1.75, pin: false, selected: '15' },
  { title: 'Exploded assembly', azimuth: .64, elevation: .33, separation: 1, center: [0, 0, 60] },
].map(chapter => ({ ...base, ...chapter }));

function heroPose(shot, phase) {
  const state = { ...base };
  if (shot === 'orbit') {
    state.zoom = .955;
    state.azimuth += phase * turn;
    state.elevation += .13 * Math.sin(phase * turn);
    state.center = [0, 0, 30 + 5 * Math.sin(phase * turn * 2)];
    state.rotor = phase * turn * 12;
    return [state, 'F450 · Assembled', '15', 'Parcel bay'];
  }
  if (shot === 'explode') {
    state.separation = (1 - Math.cos(phase * turn)) / 2;
    state.azimuth += .46 * Math.sin(phase * turn);
    state.center = [0, 0, 30 + 32 * state.separation];
    return [state, Math.round(state.separation * 100) + '% separation', '08', 'Top-deck battery'];
  }
  const opens = ease((phase - .24) / .22), closes = ease((phase - .65) / .21);
  state.azimuth = -.45;
  state.elevation = .07;
  state.zoom = 2.65;
  state.handoff = true;
  state.center = [0, 40, 0];
  state.pin = phase < .18 || phase >= .90;
  state.door = 1.75 * (opens - closes);
  const caption = phase < .18 ? 'Landed and disarmed · pin fitted' : phase < .24 ? 'Transit pin removed'
    : phase < .46 ? 'Front door opening' : phase < .65 ? 'Door open · parcel pickup'
    : phase < .86 ? 'Front door closing' : phase < .90 ? 'Door closed' : 'Transit pin refitted';
  return [state, caption, state.pin ? '17' : '15', state.pin ? 'Transit pin' : 'Door hinge'];
}

function storyPose(position, rotor) {
  const left = Math.floor(position), right = Math.min(left + 1, chapters.length - 1);
  const t = ease((position - left - .19) / .62);
  const a = chapters[left], b = chapters[right], active = t < .5 ? a : b;
  const state = { ...active, rotor: active.title === 'Propulsion' ? rotor : 0 };
  for (const key of ['azimuth', 'elevation', 'zoom', 'separation', 'door']) state[key] = mix(a[key], b[key], t);
  state.center = a.center.map((v, i) => mix(v, b.center[i], t));
  return state;
}

export function initMotionTour(model) {
  const hero = $('hero-screen'), story = $('story-screen'), tag = $('model-tag');
  const play = $('motion-play'), scrub = $('shot-time'), caption = $('shot-caption');
  const shotButtons = [...document.querySelectorAll('[data-shot]')];
  const cards = [...document.querySelectorAll('.chapter[data-chapter]')];
  const stops = [...document.querySelectorAll('.tour-stops a')];
  const media = matchMedia('(prefers-reduced-motion: reduce)');
  const renderer = createRenderer($('tour-canvas'), model), canvas = renderer.canvas;
  let active, shot = 'orbit', playing = !media.matches, phase = 0, position = 0, storyRotor = 0;
  let frame = 0, previous = 0, dirty = true;
  let lastHeroPose, transition, pointer;
  let rotation = 0;
  const transitionSeconds = .6;

  function blendShot(to, dt) {
    if (!transition) return to;
    if (playing) transition.elapsed += dt;
    const t = ease(transition.elapsed / transitionSeconds);
    const from = transition.from;
    if (t >= 1) { transition = undefined; return to; }
    const pose = { ...to };
    for (const key of ['elevation', 'zoom', 'separation', 'door']) pose[key] = mix(from[key], to[key], t);
    pose.azimuth = mix(from.azimuth, to.azimuth + transition.azimuthOffset, t);
    pose.rotor = mix(from.rotor, to.rotor + transition.rotorOffset, t);
    pose.center = from.center.map((value, i) => mix(value, to.center[i], t));
    pose.pin = pose.door < .01 && (t < .5 ? from.pin : to.pin);
    pose.handoff = t < .5 ? from.handoff : to.handoff;
    return pose;
  }

  function playback() {
    play.disabled = scrub.disabled = false;
    play.dataset.playing = String(playing);
    play.title = playing ? 'Pause animation' : 'Play animation';
    play.setAttribute('aria-label', playing ? 'Pause animation' : 'Play animation');
  }
  function redraw() {
    dirty = true;
    if (!frame && active && !document.hidden) frame = requestAnimationFrame(draw);
  }
  function draw(now) {
    frame = 0;
    if (!active || document.hidden) { previous = 0; return; }
    const dt = previous ? Math.min((now - previous) / 1000, .4) : 0;
    previous = now;
    const moving = active === hero ? playing : Math.round(position) === 2 && !media.matches;
    if (active === hero && playing) phase = (phase + dt / shots[shot]) % 1;
    if (active === story && moving) storyRotor += dt * 4.4;
    if (dirty || moving) {
      dirty = false;
      const state = active === hero ? heroPose(shot, phase) : [storyPose(position, storyRotor)];
      const [destination, description, code, name] = state;
      if (active === hero) destination.azimuth += rotation;
      const pose = active === hero ? blendShot(destination, dt) : destination;
      const width = active.clientWidth, height = active.clientHeight;
      if (width && height) {
        const ratio = renderer.mode === 'WebGL' ? Math.min(2, devicePixelRatio)
          : Math.min(1.4, Math.max(1, 780 / width));
        const w = Math.round(width * ratio), h = Math.round(height * ratio);
        if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
        const camera = cameraAt(width, height, pose);
        renderer.draw(camera, pose, ratio);
        if (active === hero) {
          lastHeroPose = pose;
          tag.style.opacity = transition ? String(ease((transition.elapsed / transitionSeconds - .35) / .65)) : '';
          const part = model.parts.find(p => p.code === code);
          const anchor = shot === 'handoff' && !pose.pin ? model.doorPivot : part.center;
          const point = anchor.map((n, i) => n + part.offset[i] * pose.separation);
          const [x, y] = project(camera, ...point);
          if (tag.textContent !== name) tag.textContent = name;
          tag.classList.toggle('tag-above', shot === 'handoff');
          tag.classList.toggle('orbit-tag', shot === 'orbit');
          tag.style.translate = x.toFixed(1) + 'px ' + y.toFixed(1) + 'px';
          if (caption.textContent !== description) caption.textContent = description;
          scrub.value = Math.round(phase * 1000);
          scrub.style.setProperty('--played', (phase * 100).toFixed(1) + '%');
          scrub.setAttribute('aria-valuetext', description);
        }
        active.dataset.ready = 'true';
      }
    }
    if (moving) frame = requestAnimationFrame(draw);
    else previous = 0;
  }

  function measure() {
    const vh = window.innerHeight;
    const screen = [hero, story].find(element => {
      const r = element.getBoundingClientRect();
      return r.bottom > 0 && r.top < vh;
    });
    if (screen !== active) {
      if (active) delete active.dataset.ready;
      active = screen;
      previous = 0;
      tag.hidden = active !== hero;
      if (active) active.append(canvas);
    }
    if (active === story) {
      const centers = cards.map(card => {
        const r = card.querySelector('.chapter-card').getBoundingClientRect();
        return r.top + r.height / 2;
      });
      const line = vh * (matchMedia('(max-width: 960px)').matches ? .73 : .53);
      const lower = centers.filter(center => center <= line).length - 1;
      if (lower < 0) position = 0;
      else if (lower === cards.length - 1) position = lower;
      else position = lower + clamp((line - centers[lower]) / (centers[lower + 1] - centers[lower]));
      const index = Math.round(position);
      if (media.matches) position = index;
      $('inspection-count').textContent = String(index + 1).padStart(2, '0') + ' / 07 · ' + chapters[index].title;
      cards.forEach((card, i) => card.classList.toggle('is-active', i === index));
      stops.forEach((stop, i) => {
        if (i === index) stop.setAttribute('aria-current', 'step');
        else stop.removeAttribute('aria-current');
      });
    }
    redraw();
  }
  let scrollFrame = 0;
  window.addEventListener('scroll', () => {
    if (!scrollFrame) scrollFrame = requestAnimationFrame(() => { scrollFrame = 0; measure(); });
  }, { passive: true });
  new ResizeObserver(measure).observe(hero);
  new ResizeObserver(measure).observe(story);
  document.addEventListener('visibilitychange', () => { previous = 0; if (!document.hidden) measure(); });
  media.addEventListener('change', () => { transition = undefined; playing = !media.matches; playback(); measure(); });
  // A horizontal drag takes control of the camera. Vertical touch scrolling remains native.
  hero.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || active !== hero) return;
    pointer = { id: event.pointerId, x: event.clientX, start: rotation, dragging: false };
    hero.setPointerCapture(event.pointerId);
  });
  hero.addEventListener('pointermove', event => {
    if (event.pointerId !== pointer?.id) return;
    const dx = event.clientX - pointer.x;
    if (!pointer.dragging) {
      if (Math.abs(dx) < 5) return;
      pointer.dragging = true;
      hero.classList.add('is-dragging');
      playing = false;
      transition = undefined;
      playback();
    }
    rotation = pointer.start + dx * turn / hero.clientWidth;
    redraw();
  });
  hero.addEventListener('lostpointercapture', event => {
    if (pointer?.id === event.pointerId) {
      pointer = undefined;
      hero.classList.remove('is-dragging');
    }
  });
  play.addEventListener('click', () => { playing = !playing; previous = 0; playback(); redraw(); });
  scrub.addEventListener('pointerdown', () => {
    playing = false;
    previous = 0;
    playback();
  });
  scrub.addEventListener('input', () => {
    transition = undefined;
    playing = false;
    phase = Number(scrub.value) / 1000;
    playback();
    redraw();
  });
  shotButtons.forEach(button => button.addEventListener('click', () => {
    rotation = 0;
    shot = button.dataset.shot;
    playing = !media.matches;
    phase = shot === 'explode' ? .20 : 0;
    previous = 0;
    if (media.matches && shot === 'handoff') phase = .54;
    transition = undefined;
    if (playing && active === hero && lastHeroPose) {
      const [first] = heroPose(shot, phase);
      // Choose the nearest equivalent heading once, so the turn stays continuous.
      transition = { from: lastHeroPose, elapsed: 0,
        azimuthOffset: Math.round((lastHeroPose.azimuth - first.azimuth) / turn) * turn,
        rotorOffset: Math.round((lastHeroPose.rotor - first.rotor) / turn) * turn,
      };
    }
    shotButtons.forEach(b => b.setAttribute('aria-pressed', String(b === button)));
    playback();
    redraw();
  }));
  stops.forEach((stop, i) => stop.addEventListener('click', event => {
    event.preventDefault();
    const rect = cards[i].querySelector('.chapter-card').getBoundingClientRect();
    const line = innerHeight * (matchMedia('(max-width: 960px)').matches ? .73 : .53);
    window.scrollBy({ top: rect.top + rect.height / 2 - line, behavior: media.matches ? 'instant' : 'smooth' });
  }));
  $('drop-cad').addEventListener('click', () => {
    playing = !media.matches;
    shotButtons.find(button => button.dataset.shot === 'handoff').click();
  });
  const requested = new URLSearchParams(location.search).get('view');
  const requestedButton = shotButtons.find(button => button.dataset.shot === requested);
  if (requestedButton) requestedButton.click();
  playback();
  measure();
}
