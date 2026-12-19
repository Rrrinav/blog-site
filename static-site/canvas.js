'use strict';
Blog.createCanvas = function createCanvas(target, options) {
  const canvas = typeof target === 'string' ? document.querySelector(target) : target;
  if (!(canvas instanceof HTMLCanvasElement)) throw new TypeError('Expected a canvas');
  const {labels = [], steps = labels.length || 1, duration = parseFloat(Blog.tokens()('diagram-duration')) || 220, ratio = 3,
    mode = steps > 1 ? 'stepped' : 'static', draw} = options;
  if (!['static','stepped','continuous'].includes(mode) || !Number.isInteger(steps) ||
      steps < 1 || (mode !== 'stepped' && steps !== 1) || typeof draw !== 'function' ||
      !Number.isFinite(duration) || duration < 0 || !Number.isFinite(ratio) || ratio <= 0)
    throw new TypeError('Invalid canvas mode, steps, draw, duration or ratio');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D context unavailable');
  const box = canvas.closest('.canvas');
  const buttons = box?.querySelectorAll('[data-step]') || [];
  const output = box?.querySelector('output');
  const explanation = box?.querySelector('.step-text');
  const media = matchMedia('(prefers-reduced-motion: reduce)');
  const events = new AbortController();
  const listen = (el, name, fn) => el.addEventListener(name, fn, {signal:events.signal});
  const state = {step:0, previousStep:0, totalSteps:steps, transitionProgress:1,
    direction:0, elapsed:0, deltaTime:0, width:0, height:0, dpr:1,
    reducedMotion:media.matches, tokens:Blog.tokens()};
  let visible = false, destroyed = false, frame = null, last = null;
  let playing = mode === 'continuous' && !media.matches && options.autoplay === true;
  canvas.style.aspectRatio = String(ratio);
  function stop() {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = last = null;
  }
  function redraw() {
    if (!destroyed && visible && !document.hidden && frame === null)
      frame = requestAnimationFrame(paint);
  }
  function paint(now) {
    frame = null;
    if (destroyed || !visible || document.hidden) return;
    const width = canvas.clientWidth, height = canvas.clientHeight;
    // Supersample diagram text and thin lines without taxing continuous animations.
    const dpr = Math.max(window.devicePixelRatio || 1, mode === 'continuous' ? 1 : 2);
    if (!width || !height) { last = null; return; }
    const dt = last === null ? 0 : now-last;
    last = now;
    state.deltaTime = dt;
    state.elapsed += dt;
    if (state.transitionProgress < 1)
      state.transitionProgress = Math.min(1, state.transitionProgress + dt/duration);
    Object.assign(state,{width,height,dpr});
    if (canvas.width !== Math.round(width*dpr)) canvas.width = Math.round(width*dpr);
    if (canvas.height !== Math.round(height*dpr)) canvas.height = Math.round(height*dpr);
    ctx.setTransform(canvas.width/width,0,0,canvas.height/height,0,0);
    ctx.clearRect(0,0,width,height);
    ctx.save();
    try { draw(ctx, {...state}); } finally { ctx.restore(); }
    if (playing || state.transitionProgress < 1) redraw();
    else last = null;
  }
  function controls() {
    for (const b of buttons) b.disabled = +b.dataset.step > 0 ? state.step === steps-1 : !state.step;
    if (explanation && options.descriptions) explanation.textContent = options.descriptions[state.step] || '';
    if (output) output.textContent = ['Step '+String(state.step+1)+' / '+steps,labels[state.step]].filter(Boolean).join(' · ');
  }
  function goTo(step) {
    if (destroyed) return;
    if (!Number.isInteger(step) || step < 0 || step >= steps) throw new RangeError('Invalid step');
    if (step === state.step) return;
    state.previousStep = state.step;
    state.direction = Math.sign(step-state.step);
    state.step = step;
    state.transitionProgress = media.matches || !duration ? 1 : 0;
    last = null;
    controls();
    redraw();
  }
  const size = new ResizeObserver(redraw);
  const viewport = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) redraw(); else stop();
  });
  const theme = new MutationObserver(() => {state.tokens = Blog.tokens(); redraw()});
  const controller = {
    next: () => goTo(Math.min(steps-1,state.step+1)),
    previous: () => goTo(Math.max(0,state.step-1)),
    goTo, redraw,
    restart() {
      if (destroyed) return;
      last = null;
      Object.assign(state,{step:0, previousStep:0, direction:0, transitionProgress:1, elapsed:0, deltaTime:0});
      controls(); redraw();
    },
    play() { if (!destroyed && mode === 'continuous') { playing = true; redraw(); } },
    pause() { if (mode === 'continuous') { playing = false; stop(); } },
    destroy() {
      destroyed = true; stop(); events.abort();
      size.disconnect(); viewport.disconnect(); theme.disconnect();
    }
  };
  for (const b of buttons) {
    const step = Number(b.dataset.step);
    const label = b.getAttribute('aria-label') || b.textContent.trim() ||
      (step === 0 ? 'Restart' : step < 0 ? 'Previous' : 'Next');
    b.setAttribute('aria-label', label);
    if (!b.title) b.title = label;
    const path = step === 0 ? 'M3 4v6h6 M3 10a9 9 0 1 1 2 8' :
      step < 0 ? 'M21 12H3m7-7-7 7 7 7' : 'M3 12h18m-7-7 7 7-7 7';
    b.innerHTML = `<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24"
      fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"
      stroke-linejoin="round"><path d="${path}"/></svg>`;
    listen(b,'click', step === 0 ? controller.restart : step > 0 ? controller.next : controller.previous);
  }
  listen(media,'change',()=>{
    state.reducedMotion = media.matches;
    if (media.matches) {playing = false; state.transitionProgress = 1;}
    redraw();
  });
  listen(window,'resize',redraw);
  listen(document,'visibilitychange',()=>document.hidden ? stop() : redraw());
  size.observe(canvas);
  viewport.observe(canvas);
  theme.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme','class']});
  document.fonts.ready.then(redraw);
  controls();
  return controller;
};
