// Page behaviour. The 3D world (world.js) is optional: everything here works without it.
const root = document.documentElement;
window.__vgBooted = true;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const finePointer = matchMedia('(pointer: fine)').matches;
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

const beats = $$('.beat');
const ORDER = ['home', 'about', 'expertise', 'experience', 'practice', 'work', 'contact'];
const NAV_FOR = { practice: 'experience' };
const workBeat = $('#work');
const nav = $('.nav');
const cases = $$('.case');
const indexLinks = $$('[data-goto-case]');
let layout = [], world = null, currentCase = -1, activeId = '', area = 'security';

/* Layout */
// A section whose card is taller than the screen unpins and scrolls normally, so nothing is cut off.
function fitPins() {
  for (const el of beats) {
    const pin = el.querySelector('.beat__pin');
    if (!pin) continue;
    el.classList.remove('is-free');
    if (el === workBeat) cases.forEach(c => c.classList.add('is-measuring'));
    // Too tall if it overflows the bottom, or (bottom-aligned on phones) spills above the top under the menu bar.
    const r = pin.getBoundingClientRect(), navH = nav ? nav.getBoundingClientRect().height : 0;
    let lo = Infinity;
    for (const c of pin.children) { const b = c.getBoundingClientRect(); if (b.height) lo = Math.min(lo, b.top); }
    const tall = pin.scrollHeight > innerHeight + 2 || lo < r.top + navH - 4;
    if (el === workBeat) cases.forEach(c => c.classList.remove('is-measuring'));
    el.classList.toggle('is-free', tall);
  }
}
function measure() {
  fitPins();
  layout = beats.map(el => ({ el, id: el.id, top: el.offsetTop, height: el.offsetHeight }));
}
const maxScroll = () => root.scrollHeight - innerHeight;
function trackAt(y) {
  for (let i = layout.length - 1; i >= 0; i--) {
    const b = layout[i];
    if (y >= b.top || i === 0) {
      const span = i === layout.length - 1 ? Math.max(1, maxScroll() - b.top) : b.height;
      return Math.min(layout.length - .001, ORDER.indexOf(b.id) + Math.max(0, (y - b.top) / span));
    }
  }
  return 0;
}

/* Smooth scrolling for wheels; touch, keys and scrollbars stay native. */
const scroller = { target: scrollY, current: scrollY, running: false, tween: null, last: 0 };
function step(now) {
  if (!scroller.running) return;
  const dt = Math.min(.05, (now - scroller.last) / 1000 || .016); scroller.last = now;
  if (scroller.tween) {
    const t = Math.min(1, (now - scroller.tween.start) / scroller.tween.duration);
    const e = t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    scroller.current = scroller.tween.from + (scroller.tween.to - scroller.tween.from) * e;
    scroller.target = scroller.current;
    if (t >= 1) scroller.tween = null;
  } else {
    scroller.current += (scroller.target - scroller.current) * (1 - Math.exp(-dt * 10));
  }
  if (Math.abs(scroller.target - scroller.current) < .4 && !scroller.tween) scroller.current = scroller.target;
  window.scrollTo(0, scroller.current);
  if (!(scroller.tween || scroller.current !== scroller.target)) scroller.running = false;
}
// Without the 3D scene the scroller keeps its own loop; with it, the scene's frame drives it.
function frame(now) { step(now); if (scroller.running && !world) requestAnimationFrame(frame); }
function run() { if (!scroller.running) { scroller.running = true; scroller.last = performance.now(); if (!world) requestAnimationFrame(frame); } }
if (!reduced) {
  addEventListener('wheel', e => {
    if (e.ctrlKey || e.defaultPrevented || root.classList.contains('menu-open')) return;
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    e.preventDefault();
    if (!scroller.running) scroller.target = scroller.current = scrollY;
    scroller.tween = null;
    const unit = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? innerHeight : 1;
    scroller.target = Math.max(0, Math.min(maxScroll(), scroller.target + e.deltaY * unit));
    run();
  }, { passive: false });
}
addEventListener('scroll', () => { if (!scroller.running) scroller.target = scroller.current = scrollY; }, { passive: true });
function scrollToY(y) {
  y = Math.max(0, Math.min(maxScroll(), y));
  if (reduced) { window.scrollTo(0, y); world?.jump(); return; }
  const from = scrollY, dist = Math.abs(y - from);
  scroller.tween = { from, to: y, start: performance.now(), duration: Math.min(2200, 700 + dist * .12) };
  scroller.current = from; run();
}
const targetY = id => {
  const b = layout.find(l => l.id === id);
  if (!b) return document.getElementById(id)?.offsetTop ?? 0;
  if (id === 'home') return 0;
  if (id === 'contact') return b.top + b.height - innerHeight;
  return b.top + Math.min(b.height * .3, innerHeight * .55);
};
document.addEventListener('click', e => {
  const caseLink = e.target.closest('[data-goto-case]');
  if (caseLink) { e.preventDefault(); goToCase(+caseLink.dataset.gotoCase); return; }
  const a = e.target.closest('[data-goto]');
  if (!a) return;
  e.preventDefault(); closeMenu();
  if (a.dataset.areaLink) setArea(a.dataset.areaLink);
  scrollToY(targetY(a.dataset.goto));
  history.replaceState(null, '', '#' + a.dataset.goto);
});

/* Section state: reveals, nav, tone, progress, work cases. */
const navLinks = $$('.nav__list a, .menu__list a');
const metres = $('.wayfinder__metres'), place = $('.wayfinder__place'), total = $('.wayfinder__total');
const PLACES = { home: 'Entrance', about: 'Hall', expertise: 'Workshop', experience: 'Timeline', practice: 'Training ground', work: 'Gallery', contact: 'Exit' };
const themeMeta = $('meta[name="theme-color"]');
function update() {
  const y = scrollY, vh = innerHeight, mid = y + vh * .5;
  let active = layout[0];
  // Read live positions: on phones sections change height after fonts load and when they unpin,
  // so stored positions can go stale and leave the wrong colour mode on screen.
  for (const b of layout) {
    const r = b.el.getBoundingClientRect(), top = r.top + y;
    const inView = top < y + vh * .65 && top + r.height > y + vh * .35;
    b.el.classList.toggle('is-in', inView);
    if (top <= mid) active = b;
  }
  if (active && active.id !== activeId) {
    activeId = active.id;
    const navId = NAV_FOR[activeId] || activeId;
    navLinks.forEach(a => a.setAttribute('aria-current', String(a.dataset.goto === navId)));
    const tone = active.el.dataset.tone || 'light';
    root.dataset.tone = tone;
    themeMeta.content = tone === 'dark' ? '#08090b' : tone === 'sky' ? '#2c3a4f' : tone === 'warm' ? '#efe7dc' : '#eae9e4';
    place.textContent = PLACES[active.id] || '';
  }
  const p = Math.min(1, y / Math.max(1, maxScroll()));
  root.style.setProperty('--progress', p.toFixed(4));
  if (world) { metres.textContent = String(world.metresAt()).padStart(3, '0'); total.textContent = String(world.totalMetres()); }

  if (workBeat && cases.length) {
    let i;
    if (workBeat.classList.contains('is-free')) {
      i = 0; cases.forEach((c, k) => { if (c.getBoundingClientRect().top < vh * .5) i = k; });
    } else {
      const b = layout.find(l => l.id === 'work');
      const local = (y - b.top) / Math.max(1, b.height - vh);
      i = Math.max(0, Math.min(cases.length - 1, Math.floor(local * cases.length)));
    }
    if (i !== currentCase) showCase(i);
  }
}
function showCase(i) {
  currentCase = i;
  cases.forEach((c, k) => c.classList.toggle('is-active', k === i));
  indexLinks.forEach((a, k) => a.setAttribute('aria-current', String(k === i)));
  const link = indexLinks[i], row = link?.closest('ol');
  if (row && row.scrollWidth > row.clientWidth + 1) row.scrollTo({ left: link.parentElement.offsetLeft - (row.clientWidth - link.offsetWidth) / 2, behavior: reduced ? 'auto' : 'smooth' });
  const [title, sub] = (cases[i].dataset.screen || '').split('|');
  world?.setCase(i, $('.case__title', cases[i]).textContent, title + (sub ? ' ' + sub : ''));
}
function goToCase(i) {
  if (workBeat.classList.contains('is-free')) { scrollToY(cases[i].getBoundingClientRect().top + scrollY - 96); return; }
  const b = layout.find(l => l.id === 'work');
  scrollToY(b.top + (i + .5) / cases.length * (b.height - innerHeight));
}

/* Expertise filters */
const filters = $$('.expertise__filter');
function setArea(a) {
  area = a;
  filters.forEach(f => f.setAttribute('aria-pressed', String(f.dataset.area === a)));
  $$('.expertise__panel').forEach(p => { p.hidden = p.dataset.panel !== a; });
  world?.setArea(a);
}
filters.forEach(f => f.addEventListener('click', () => setArea(f.dataset.area)));

/* Count-up for the About facts, once. */
const counters = $$('[data-count]');
let counted = false;
function countUp() {
  if (counted || reduced) return; counted = true;
  const start = performance.now();
  (function tick(now) {
    const t = Math.min(1, (now - start) / 1400), e = 1 - Math.pow(1 - t, 3);
    counters.forEach(c => { c.textContent = Math.round(+c.dataset.count * e); });
    if (t < 1) requestAnimationFrame(tick);
  })(start);
}
new IntersectionObserver(es => es.forEach(e => e.isIntersecting && countUp()), { threshold: .4 }).observe($('.facts'));

/* Local time in Bengaluru */
const clock = $('.hero__clock');
const fmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false });
const tickClock = () => { clock.textContent = fmt.format(new Date()) + ' IST'; };
tickClock(); setInterval(tickClock, 15000);

/* Copy email */
$('.contact__copy').addEventListener('click', async e => {
  const btn = e.currentTarget, text = btn.dataset.copy;
  try { await navigator.clipboard.writeText(text); btn.textContent = 'Copied'; btn.classList.add('is-copied'); }
  catch { btn.textContent = text; }
  setTimeout(() => { btn.textContent = 'Copy email'; btn.classList.remove('is-copied'); }, 2200);
});

/* Mobile menu */
const toggle = $('.nav__toggle'), menu = $('#menu');
function openMenu() { menu.hidden = false; toggle.setAttribute('aria-expanded', 'true'); toggle.textContent = 'Close'; root.classList.add('menu-open'); $('a', menu).focus(); }
function closeMenu() { if (menu.hidden) return; menu.hidden = true; toggle.setAttribute('aria-expanded', 'false'); toggle.textContent = 'Menu'; root.classList.remove('menu-open'); }
toggle.addEventListener('click', () => (menu.hidden ? openMenu() : closeMenu()));
addEventListener('keydown', e => { if (e.key === 'Escape' && !menu.hidden) { closeMenu(); toggle.focus(); } });

/* Pointer parallax for cards and the cursor */
if (finePointer && !reduced) {
  root.classList.add('has-cursor');
  const cursor = $('.cursor'), label = $('.cursor__label');
  let x = innerWidth / 2, y = innerHeight / 2, cx = x, cy = y, moving = false;
  addEventListener('pointermove', e => {
    x = e.clientX; y = e.clientY; cursor.classList.add('is-visible');
    root.style.setProperty('--px', (x / innerWidth * 2 - 1).toFixed(3));
    root.style.setProperty('--py', (y / innerHeight * 2 - 1).toFixed(3));
    const t = e.target.closest('a, button');
    cursor.classList.toggle('is-hover', !!t);
    label.textContent = t ? (t.target === '_blank' ? 'Open' : t.matches('[download]') ? 'Save' : t.tagName === 'BUTTON' ? 'Select' : 'Go') : '';
    if (!moving) { moving = true; requestAnimationFrame(follow); }
  }, { passive: true });
  document.addEventListener('pointerleave', () => cursor.classList.remove('is-visible'));
  addEventListener('pointerdown', () => cursor.classList.add('is-down'));
  addEventListener('pointerup', () => cursor.classList.remove('is-down'));
  function follow() {
    cx += (x - cx) * .6; cy += (y - cy) * .6;
    cursor.style.transform = `translate3d(${cx.toFixed(1)}px,${cy.toFixed(1)}px,0)`;
    if (Math.abs(x - cx) + Math.abs(y - cy) > .2) requestAnimationFrame(follow); else moving = false;
  }
}

/* Signature and year */
const signature = $('.signature');
new IntersectionObserver(es => es.forEach(e => signature.classList.toggle('drawn', e.isIntersecting)), { threshold: .6 }).observe(signature);
$('#year').textContent = new Date().getFullYear();

/* Wiring */
let ticking = false;
const onScroll = () => { if (!ticking) { ticking = true; requestAnimationFrame(() => { ticking = false; update(); }); } };
addEventListener('scroll', onScroll, { passive: true });
addEventListener('resize', () => { measure(); update(); });
measure(); showCase(0); update();

/* Preloader + world */
const pre = $('.preloader'), count = $('.preloader__count'), bar = $('.preloader__bar'), status = $('.preloader__status');
let shown = 0, goal = .08, lastTick = performance.now();
const started = performance.now();
function setGoal(p, text) { goal = Math.max(goal, p); if (text) status.textContent = text; }
function preloaderTick(now = performance.now()) {
  const dt = Math.min(.5, (now - lastTick) / 1000); lastTick = now;
  shown += (goal - shown) * (reduced ? 1 : 1 - Math.exp(-dt * 6));
  if (goal >= 1 && 1 - shown < .004) shown = 1;
  count.textContent = String(Math.round(shown * 100)).padStart(3, '0');
  bar.style.setProperty('--p', shown.toFixed(3));
  if (shown < 1) requestAnimationFrame(preloaderTick);
  else setTimeout(finishLoading, reduced ? 0 : Math.max(0, 900 - (performance.now() - started)));
}
function finishLoading() {
  root.classList.add('is-ready');
  if (!reduced) { root.classList.add('is-wiping'); setTimeout(() => root.classList.remove('is-wiping'), 1200); }
  if (location.hash) { const id = location.hash.slice(1); if (ORDER.includes(id)) window.scrollTo(0, targetY(id)); }
  update();
  setTimeout(() => pre.remove(), 900);
}
requestAnimationFrame(preloaderTick);
setTimeout(() => setGoal(1, 'Ready'), 9000); // never trap anyone behind the loader

const canvas = $('.stage__canvas');
document.fonts?.ready.then(() => { setGoal(.12); measure(); update(); });
import('./world.js')
  .then(m => m.createWorld({
    canvas, chipsEl: $('.chips'), reducedMotion: reduced,
    getState: now => { step(now); return { track: trackAt(scroller.running ? scroller.current : scrollY) }; },
    onProgress: (p, text) => setGoal(.1 + p * .9, text),
  }))
  .then(w => { world = w; w.prepareCases(cases.map((c, i) => { const [a, b] = (c.dataset.screen || '').split('|'); return [$('.case__title', c).textContent, a + (b ? ' ' + b : ''), i]; })); if (new URLSearchParams(location.search).has('debug')) window.__world = w; root.classList.add('has-webgl'); w.setArea(area); showCase(Math.max(0, currentCase)); update(); })
  .catch(err => { console.warn('3D scene unavailable:', err.message); root.classList.add('no-webgl'); setGoal(1, 'Ready'); });
