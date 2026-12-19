(()=>{
const root=document.documentElement, motion=matchMedia('(prefers-reduced-motion: reduce)'), scheme=matchMedia('(prefers-color-scheme: light)'), tokens=Blog.tokens;
function surface(canvas, ratio, draw, setup, continuous = false) {
  const ctx = canvas.getContext('2d');
  const state = {step:0, time:0, progress:0};
  let visible = false, frame, start, previous = 0, ready = false;
  canvas.style.aspectRatio = ratio;
  function paint(now) {
    cancelAnimationFrame(frame);
    if (document.hidden || !visible || !state.width) return;
    start ??= now;
    state.time = now - start;
    state.progress = state.reducedMotion ? 1 : Math.min(1,state.time / 400);
    if (!continuous || now - previous >= 32 || !previous) {
      ctx.setTransform(state.dpr,0,0,state.dpr,0,0);
      ctx.clearRect(0,0,state.width,state.height);
      ctx.save();
      draw(ctx,state);
      ctx.restore();
      previous = now;
    }
    if (!state.reducedMotion && (continuous || state.progress < 1))
      frame = requestAnimationFrame(paint);
  }
  function refresh(reset = false) {
    if (reset === true) start = null;
    previous = 0;
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (!width) return;
    Object.assign(state,{width,height,dpr:devicePixelRatio,reducedMotion:motion.matches,tokens:tokens()});
    if (canvas.width !== Math.round(width*state.dpr) || canvas.height !== Math.round(height*state.dpr)) {
      canvas.width = Math.round(width*state.dpr);
      canvas.height = Math.round(height*state.dpr);
    }
    if (!ready) {
      ctx.setTransform(state.dpr,0,0,state.dpr,0,0);
      setup?.(ctx,state);
      ready = true;
    }
    paint(performance.now());
  }
  new ResizeObserver(refresh).observe(canvas);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    refresh();
  }).observe(canvas);
  new MutationObserver(refresh).observe(root,{attributes:true,attributeFilter:['data-theme']});
  for (const target of [motion,scheme]) target.addEventListener('change',refresh);
  document.addEventListener('visibilitychange',refresh);
  window.addEventListener('resize',refresh);
  document.fonts.ready.then(refresh);
  return {state,refresh};
}


// Both scenes use a 660 × 300 drawing area.
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
function hash(i) {
  const n = Math.sin(i * 78.233) * 43758.5453;
  return n - Math.floor(n);
}

// A compressed view of Jammu's riverfront, with Bahu Fort above Bagh-e-Bahu.
function jammu(ctx, time, ink, gold, mist) {
  ctx.save();
  ctx.globalAlpha = 1;
  function polygon(points, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    for (const [x,y] of points) ctx.lineTo(x,y);
    ctx.closePath();
    ctx.fill();
  }
  // Suspended cabins follow the same sagging curve as the cable.
  const cable = u => 49+24*u+135*u*(1-u);
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.7;
  ctx.beginPath();
  for (let x=0; x<=660; x+=3) ctx.lineTo(x,cable(x/660));
  ctx.stroke();
  for (let i=0; i<3; i++) {
    const u = (.13+i/3+time*.014)%1;
    const x = u*660, y = cable(u);
    ctx.fillStyle = ink;
    ctx.fillRect(x-1,y,2,10);
    ctx.fillRect(x-10,y+9,20,15);
    ctx.clearRect(x-7,y+12,6,6);
    ctx.clearRect(x+1,y+12,6,6);
    ctx.fillStyle = gold;
    ctx.fillRect(x-9,y+20,18,4);
  }

  // Terraces following the rock face down to the Tawi.
  polygon([[0,114],[103,102],[215,108],[248,133],[251,151],[285,162],
    [316,192],[0,192]],ink);
  for (let i=0; i<4; i++) {
    const x = 46+i*24, y = 129+i*15;
    ctx.clearRect(x,y,173,3);
    ctx.fillStyle = mist;
    ctx.fillRect(x,y+3,173,4);
    for (let j=0; j<12; j++) {
      const h = 4+hash(i*12+j)*7;
      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.arc(x+14*j,y-h,h,0,Math.PI*2);
      ctx.fill();
    }
  }

  // Crenellated walls, projecting bastions and the temple flag.
  ctx.fillStyle = ink;
  ctx.fillRect(64,84,148,35);
  for (let x=64; x<212; x+=9) ctx.fillRect(x,78,5,7);
  for (const x of [65,123,191]) {
    ctx.clearRect(x-3,71,31,46);
    polygon([[x,70],[x+25,70],[x+28,115],[x-3,115]],ink);
    for (let j=0; j<3; j++) {
      ctx.fillRect(x+j*10,63,5,8);
      ctx.clearRect(x+3+j*8,82,3,8);
    }
    ctx.clearRect(x,74,25,2);
  }
  ctx.fillStyle = ink;
  ctx.fillRect(135,38,2,32);
  polygon([[137,38],[159,44],[137,49]],gold);
  ctx.beginPath();
  ctx.arc(170,103,8,Math.PI,2*Math.PI);
  ctx.lineTo(178,118);
  ctx.lineTo(162,118);
  ctx.clip();
  ctx.clearRect(162,94,16,25);
  ctx.restore();

  // A low skyline on the opposite bank.
  for (let i=0; i<24; i++) {
    const x=462+i*8, y=168-i*1.4-20*hash(i+6);
    ctx.fillStyle = ink;
    ctx.fillRect(x,y,12,192-y);
    if (i%3===0) {
      ctx.fillStyle = gold;
      ctx.fillRect(x+2,y+5,4,3);
    }
  }
  for (const [x,y] of [[526,111],[555,86],[583,115]]) {
    polygon([[x-13,148],[x-10,y+20],[x,y],[x+10,y+20],[x+13,148]],ink);
    ctx.fillRect(x-2,y-8,4,12);
    ctx.fillRect(x-12,y+19,24,4);
  }
}

const tawi = {
  aria: 'Bahu Fort and the ropeway above the Tawi River in Jammu, India',
  caption: 'Tawi, Jammu · Drag the sun or tap its reflection.',
  title: 'Drag the sky or tap the river',
  state: {},
  reset(state) {
    Object.assign(state, {x: 418, y: 55, wave: null, drag: false});
  },
  pointer(type, point, state) {
    if (type === 'down') {
      state.drag = point.y < .64;
      if (!state.drag)
        state.wave = {x: point.x * 660, y: point.y * 300, at: performance.now()};
    }
    if (type === 'up' || type === 'leave') state.drag = false;
    if (state.drag) {
      state.x = clamp(point.x * 660, 55, 605);
      state.y = clamp(point.y * 300, 34, 180);
    }
  },
  draw(ctx, time, t) {
    const {x: sun, y, wave} = this.state;
    const ink = t('near'), gold = t('sun'), mist = t('far');
    const horizon = 192;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0,0,660,horizon);
    ctx.clip();
    const ranges = [
      [[105,83,104,68,95,124,99,116,83,107,127,148,125,113,81,110,92],mist,.32,false],
      [[94,121,108,137,155,130,147,160,142,158,117,101,126],mist,.55,false],
      [[142,130,156,171,158,173,183,162,146,144,105],ink,.54,true],
      [[113,150,165,175,189,194,194,184,168,159,136],ink,.96,true]
    ];
    function elevation(peaks,x) {
      const u = x/660*(peaks.length-1), i = Math.floor(u);
      return peaks[i]+(peaks[i+1]-peaks[i])*(u-i)
        + 3*Math.sin(x*.09+i*.3)+1.6*Math.cos(x*.26)+hash(x)*2;
    }
    const skyline = Math.min(sun<216 ? 78 : horizon,
      ...ranges.map(([peaks])=>elevation(peaks,Math.round(sun))));
    const daylight = clamp((skyline-y+32)/64,0,1);
    ctx.globalAlpha = daylight;
    const glow = ctx.createRadialGradient(sun,y,30,sun,y,115);
    glow.addColorStop(0,gold+'33');
    glow.addColorStop(1,gold+'00');
    ctx.fillStyle = glow;
    ctx.fillRect(0,0,660,horizon);
    ctx.globalAlpha = 1;
    ctx.fillStyle = gold;
    ctx.beginPath();
    ctx.arc(sun,y,32,0,2*Math.PI);
    ctx.fill();
    for (let i=0; i<5; i++) {
      const x = 250 + i*17 + 8*Math.sin(time*.18);
      const h = 48 + Math.abs(i-2)*6 + hash(i)*10;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(x-6,h-3);
      ctx.quadraticCurveTo(x-2,h-3,x,h);
      ctx.quadraticCurveTo(x+2,h-4,x+7,h-5);
      ctx.stroke();
    }

    // Stagger the valleys so the ridges overlap at the waterline.
    function ridge(peaks, color, opacity, trees) {
      ctx.beginPath();
      ctx.moveTo(0,horizon);
      for (let x=0; x<660; x++) {
        const h = elevation(peaks,x);
        ctx.lineTo(x,h);
        if (trees && h<horizon-6 && hash(x+14)>.77) {
          const size = (horizon-h)*(.08+.42*hash(x+1));
          for (let tier=3; tier>0; tier--) {
            ctx.lineTo(x-size*tier*.066,h-size*(.84-tier*.28));
            ctx.lineTo(x-size*tier*.022,h-size*(.95-tier*.28));
          }
          ctx.lineTo(x,h-size);
          for (let tier=1; tier<=3; tier++) {
            ctx.lineTo(x+size*tier*.066,h-size*(.84-tier*.28));
            ctx.lineTo(x+size*tier*.022,h-size*(.95-tier*.28));
          }
          ctx.lineTo(x,h);
        }
      }
      ctx.lineTo(660,horizon);
      // Erase the sky first so distant slopes stay pale without showing the sun.
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'destination-out';
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = color;
      ctx.globalAlpha = opacity;
      ctx.fill();
    }
    for (const range of ranges) ridge(...range);
    ctx.restore();

    jammu(ctx,time,ink,gold,mist);
    // Broken horizontal strokes lengthen toward the viewer.
    ctx.fillStyle = ink;
    ctx.globalAlpha = .55;
    ctx.fillRect(0,horizon,660,1);
    for (let i=0; i<360; i++) {
      const d = hash(i+29);
      const x = 660*hash(i+8) + 5*Math.sin(i+time*.6);
      ctx.globalAlpha = (.1+.35*hash(i+90))*(1-d*d);
      ctx.fillRect(x,194+100*d,5+hash(i+78)*32,1+d);
    }
    // The ripple and the reflected light share one expanding wavefront.
    const age = !wave ? 1 : motion.matches ? .35 : (performance.now()-wave.at)/1500;
    if (age>=1) this.state.wave = null;
    const radius = age*150;
    ctx.fillStyle = gold;
    for (let i=0; i<36; i++) {
      const d = i/36;
      const w = (10+hash(i)*56)*(1-d*.6);
      const x = sun+(hash(i+47)-.5)*(28+d*56)+Math.sin(time*1.4+i)*6;
      const row = 194+i*2.75;
      const brightness = daylight*(1-d)*(.75+.24*Math.sin(time*2+i));
      if (age>=1) {
        ctx.globalAlpha = brightness;
        ctx.fillRect(x-w/2,row,w,1.8);
        continue;
      }
      // Split the glints so a crest bends only the part it crosses.
      for (let start=x-w/2; start<x+w/2; start+=2) {
        const dx = start-wave.x, dy = (row-wave.y)/.22;
        const distance = Math.hypot(dx,dy);
        const offset = distance-radius;
        const slope = Math.cos(offset*Math.PI/10)*Math.exp(-Math.abs(offset)/29)*(1-age);
        ctx.globalAlpha = clamp(brightness*(1+1.8*slope),0,1);
        ctx.fillRect(start+dx/(distance+1)*slope*19,row+dy/(distance+1)*slope*6,2,1.8);
      }
    }
    if (age<1) {
      ctx.beginPath();
      ctx.rect(0,horizon,660,300-horizon);
      ctx.clip();
      ctx.strokeStyle = t('accent');
      ctx.globalAlpha = 1-age;
      for (const r of [radius,radius-20]) {
        if (r<=0) continue;
        ctx.beginPath();
        ctx.ellipse(wave.x,wave.y,r,r*.22,0,0,2*Math.PI);
        ctx.stroke();
      }
    }
  }
};

const cellWidth = 2, cellHeight = 3;
// Each 2 × 3 cell is a Unicode character. Cache the glyphs at double
// resolution so animated frames only need to look up shape and ink.
const glyphs = ['·∙∴⁙⠿⣻✳⣿▒✹', '·˙ː÷≈≋≡⣶≣✹', '·˙•⁘✧✦✳✹⣿✺'];
function characterGrid() {
  const atlas = document.createElement('canvas');
  atlas.width = 80;
  atlas.height = 90;
  const pen = atlas.getContext('2d');
  const tileW = cellWidth*2, tileH = cellHeight*2;
  const output = document.createElement('canvas');
  output.width = 1320;
  output.height = 600;
  const target = output.getContext('2d');
  const frame = target.createImageData(1320,600);
  const pixels = new Uint32Array(frame.data.buffer);
  let palette, tiles;
  return (ctx, tokens, draw) => {
    const colors = ['far','near','sun'].map(tokens);
    if (palette !== colors.join()) {
      palette = colors.join();
      pen.clearRect(0,0,80,90);
      pen.font = 'bold 10px monospace';
      pen.textAlign = 'center';
      pen.textBaseline = 'middle';
      colors.forEach((color, i) => {
        pen.fillStyle = color;
        glyphs.forEach((row, j) => {
          [...row].forEach((char,k) => {
            pen.globalAlpha = Math.min(1,.57+k*.11);
            pen.fillText(char,k*8+4,i*30+j*10+5,8);
          });
        });
      });
      // Downsample once per palette, keeping the frame buffer the same size.
      target.clearRect(0,0,10*tileW,9*tileH);
      target.drawImage(atlas,0,0,10*tileW,9*tileH);
      tiles = new Uint32Array(target.getImageData(0,0,10*tileW,9*tileH).data.buffer);
    }
    pixels.fill(0);
    draw((x,y,ink,pattern,level) => {
      if (level < .035) return;
      const index = Math.min(9,Math.floor(level*10));
      let src = ((ink*3+pattern)*tileH*10+index)*tileW;
      let dst = y*2*output.width+x*2;
      for (let row=0; row<tileH; row++,src+=10*tileW,dst+=output.width)
        for (let col=0; col<tileW; col++) pixels[dst+col] = tiles[src+col];
    });
    target.putImageData(frame,0,0);
    ctx.drawImage(output,0,0,660,300);
  };
}

// Sample the landscape into character cells, preserving thin branches and
// reflections by averaging the coverage of the pixels in each cell.
function landscapeGrid() {
  const canvas = document.createElement('canvas');
  canvas.width = 660;
  canvas.height = 300;
  const buffer = canvas.getContext('2d',{willReadFrequently:true});
  return (cell,time,t) => {
    buffer.clearRect(0,0,660,300);
    buffer.save();
    tawi.draw(buffer,time,t);
    buffer.restore();
    const pixels = buffer.getImageData(0,0,660,300).data;
    for (let y=0; y<300; y+=cellHeight) {
      for (let x=0; x<660; x+=cellWidth) {
        let coverage=0, warmth=0;
        for (let j=0; j<cellHeight; j++) {
          let p = ((y+j)*660+x)*4;
          for (let i=0; i<cellWidth; i++,p+=4) {
            const alpha = pixels[p+3];
            coverage += alpha;
            warmth += (pixels[p]-pixels[p+2])*alpha;
          }
        }
        if (!coverage) continue;
        const light = warmth > coverage*12;
        const water = y>=190;
        const density = coverage/(255*cellWidth*cellHeight);
        const level = Math.sqrt(density)*(water ? 1.4 : .92)+.14*(hash(x+y*660)-.5);
        cell(x,y,light ? 2 : density>.5 || water ? 1 : 0,water ? 1 : light ? 2 : 0,level);
      }
    }
  };
}

const waves = {
  aria: 'Water seen from above. Tap or drag to create overlapping ripples.',
  caption: 'Waves · Tap for ripples or drag to leave a wake.',
  title: 'Tap or drag to stir the water',
  state: {drops: []},
  reset(state) {
    state.drops.length = 0;
  },
  pointer(type, point, {drops}) {
    if (type!=='move' && type!=='down') return;
    const x = point.x*660, y = point.y*300;
    const last = drops.at(-1);
    if (type==='move' && last && Math.hypot(x-last.x,y-last.y)<22) return;
    drops.push({x,y,at:performance.now()});
    if (drops.length>10) drops.shift();
  },
  draw(cell,time) {
    const now = performance.now();
    const rings = [];
    for (const {x,y,at} of this.state.drops) {
      const age = motion.matches ? .68 : (now-at)/1000;
      if (age<3.6) rings.push({x,y,radius:age*95,amplitude:1.45*(1-age/3.6)});
    }

    for (let y=0; y<300; y+=cellHeight) {
      const fade = Math.min(1,y/45,(300-y)/45);
      for (let x=0; x<660; x+=cellWidth) {
        // Project the surface slope onto a light coming from the upper left.
        let slope = .12*Math.sin(.048*x+.11*y+time*1.6)
          +.1*Math.sin(.024*x-.16*y-time*1.2)+.07*Math.sin(.077*x+.04*y-time);
        for (const ring of rings) {
          const dx=x-ring.x, dy=y-ring.y;
          const distance = Math.sqrt(dx*dx+dy*dy);
          const offset = distance-ring.radius;
          if (offset>24 || offset< -83) continue;
          const envelope = Math.exp(-Math.abs(offset)/52);
          slope += ring.amplitude*envelope*Math.cos(offset*.247)
            *(1+.24*(dx+dy)/(distance+1));
        }
        const level = (.38+slope*.76+Math.abs(slope)*.32)*fade;
        cell(x,y,slope>.77 ? 2 : slope>0 ? 1 : 0,1,level);
      }
    }
  }
};
const demos = {tawi, waves};
const river = document.querySelector('#tawi');
if (river) {
  const switcher = document.querySelector('.demo-switcher');
  const scenes = Object.keys(demos);
  let active = 'tawi';
  const grid = characterGrid();
  const landscape = landscapeGrid();
  const {refresh} = surface(river, 2.2, (ctx, {width,height,time,reducedMotion,tokens}) => {
    ctx.scale(width/660,height/300);
    const clock = reducedMotion ? 0 : time/1000;
    grid(ctx,tokens,cell => {
      if (active==='tawi') landscape(cell,clock,tokens);
      else waves.draw(cell,clock);
    });
    const edges = ctx.createLinearGradient(0,0,660,0);
    for (const stop of [0,.12,.88,1])
      edges.addColorStop(stop,stop===0 || stop===1 ? 'transparent' : 'black');
    ctx.globalCompositeOperation = 'destination-in';
    ctx.globalAlpha = 1;
    ctx.fillStyle = edges;
    ctx.fillRect(0,0,660,300);
  }, null, true);

  function select(name) {
    const demo = demos[name];
    if (!demo) return;
    active = name;
    if (switcher) switcher.querySelector('span').textContent = demo.caption;
    river.setAttribute('aria-label', demo.aria);
    river.title = demo.title || '';
    river.style.touchAction = name==='waves' ? 'none' : 'pan-y';
    demo.reset?.(demo.state);
    refresh(true);
  }

  if (switcher) {
    for (const button of switcher.querySelectorAll('button')) {
      button.addEventListener('click', () => {
        const next = scenes.indexOf(active)+Number(button.dataset.step);
        select(scenes[(next+scenes.length)%scenes.length]);
      });
    }
    switcher.hidden = false;
  }
  river.addEventListener('keydown',e=>{
    if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Enter',' '].includes(e.key))return;
    e.preventDefault();
    const {x,y}=tawi.state;
    const p={x:(x+22*((e.key==='ArrowRight')-(e.key==='ArrowLeft')))/660,y:(y+16*((e.key==='ArrowDown')-(e.key==='ArrowUp')))/300};
    if(active==='waves'||!e.key.startsWith('Arrow'))Object.assign(p,{x:.52,y:.78});
    const demo=demos[active]; demo.pointer('down',p,demo.state);demo.pointer('up',p,demo.state);refresh();
  });
  river.hidden = false;
  select(active);

  let dragging = false;
  const point = event => {
    const rect = river.getBoundingClientRect();
    return {
      x: clamp((event.clientX - rect.left) / rect.width, 0, 1),
      y: clamp((event.clientY - rect.top) / rect.height, 0, 1),
    };
  };
  river.addEventListener('pointerdown', event => {
    const demo = demos[active];
    dragging = true;
    river.setPointerCapture(event.pointerId);
    demo.pointer('down', point(event), demo.state);
    if (motion.matches) refresh();
  });
  river.addEventListener('pointermove', event => {
    const demo = demos[active];
    if (!dragging) return;
    demo.pointer('move', point(event), demo.state);
    if (motion.matches) refresh();
  });
  river.addEventListener('pointerup', event => {
    const demo = demos[active];
    dragging = false;
    demo.pointer('up', point(event), demo.state);
    if (motion.matches) refresh();
  });
  river.addEventListener('lostpointercapture', () => {
    const demo = demos[active];
    dragging = false;
    demo.pointer('leave', {x: .5, y: .5}, demo.state);
    if (motion.matches) refresh();
  });
}

})();
