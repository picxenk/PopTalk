(() => {
  const FILL_RATIO = 0.6;
  const MIN_FONT = 10;
  const LONG_WORD = 12; // words longer than this may break mid-word
  const PAD_X = 0.15; // inscribed box of an ellipse is ~70% of each axis
  const PAD_Y = 0.17;
  const { colorFor } = window.PopColors;

  const stage = document.getElementById('stage');
  const countEl = document.getElementById('count');
  const bubbles = new Map();
  let scale = 1;
  let W = innerWidth;
  let H = innerHeight;

  addEventListener('resize', () => { W = innerWidth; H = innerHeight; sizeTrail(); });

  // Poem mode: bubbles leave colored trails on the background.
  const trail = document.getElementById('trail');
  const tg = trail.getContext('2d');
  trail.classList.add('off');

  function sizeTrail() {
    const dpr = devicePixelRatio || 1;
    // Resizing clears the canvas, so keep the trails drawn so far.
    const old = trail.width ? Object.assign(document.createElement('canvas'), { width: trail.width, height: trail.height }) : null;
    if (old) old.getContext('2d').drawImage(trail, 0, 0);
    trail.width = W * dpr;
    trail.height = H * dpr;
    if (old) tg.drawImage(old, 0, 0);
    tg.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  sizeTrail();

  // Solid bubble colors; trails stay until poem mode is turned off.
  function drawTrail(list) {
    for (const b of list) {
      tg.fillStyle = b.inner.style.background;
      tg.beginPath();
      tg.ellipse(b.x, b.y, b.rx * b.s * 0.6, b.ry * b.s * 0.6, 0, 0, Math.PI * 2);
      tg.fill();
    }
  }

  // Base (scale = 1) ellipse radii. Longer text -> bigger and wider.
  function shape(text) {
    const n = [...text].length;
    const r = 45 + Math.sqrt(n) * 16;
    const t = Math.min(1, Math.max(0, (n - 6) / 50));
    const longest = Math.max(...text.split(/\s+/).map((w) => [...w].length));
    const aspect = Math.max(1 + 0.9 * t, 1 + Math.min(0.8, Math.max(0, longest - 3) * 0.12));
    return { rx: r * Math.sqrt(aspect), ry: r / Math.sqrt(aspect) };
  }

  // Lay out a bubble at base size and pick the largest font that fits.
  function layout(b) {
    const { rx, ry } = shape(b.text);
    b.rx = rx;
    b.ry = ry;
    b.el.style.width = rx * 2 + 'px';
    b.el.style.height = ry * 2 + 'px';
    const padX = rx * 2 * PAD_X;
    const padY = ry * 2 * PAD_Y;
    b.inner.style.padding = `${padY}px ${padX}px`;
    b.label.textContent = b.text;

    const maxW = rx * 2 - padX * 2;
    const maxH = ry * 2 - padY * 2;
    const fits = (size) => {
      b.label.style.fontSize = size + 'px';
      return b.label.scrollWidth <= maxW + 0.5 && b.label.offsetHeight <= maxH + 0.5;
    };
    const search = () => {
      let lo = MIN_FONT;
      let hi = Math.max(MIN_FONT, ry * 0.55);
      for (let i = 0; i < 10; i++) {
        const mid = (lo + hi) / 2;
        if (fits(mid)) lo = mid; else hi = mid;
      }
      return lo;
    };

    // Keep words whole; only very long words may break mid-word.
    const longest = Math.max(...b.text.split(/\s+/).map((w) => [...w].length));
    b.label.classList.toggle('whole-words', longest <= LONG_WORD);
    let size = search();
    if (!fits(size)) {
      b.label.classList.remove('whole-words');
      size = search();
    }
    b.label.style.fontSize = size + 'px';
  }

  // Radius of an axis-aligned ellipse in direction (dx, dy).
  function radiusToward(b, dx, dy, d) {
    const c = dx / d;
    const s = dy / d;
    const ex = b.rx * b.s;
    const ey = b.ry * b.s;
    return (ex * ey) / Math.sqrt((ey * c) ** 2 + (ex * s) ** 2);
  }

  function spawnPoint(ex, ey) {
    // Pick the candidate farthest from existing bubbles.
    let best = null;
    let bestD = -Infinity;
    for (let i = 0; i < 20; i++) {
      const x = ex + Math.random() * Math.max(1, W - 2 * ex);
      const y = ey + Math.random() * Math.max(1, H - 2 * ey);
      let d = Infinity;
      for (const b of bubbles.values()) {
        d = Math.min(d, Math.hypot(b.x - x, b.y - y) - Math.max(b.rx, b.ry) * b.s);
      }
      if (d > bestD) { bestD = d; best = { x, y }; }
    }
    return best;
  }

  function play(b, cls) {
    b.el.classList.remove('pop', 'bounce', 'shown');
    void b.el.offsetWidth;
    b.el.classList.add(cls);
  }

  function upsert({ guestId, text }, animate = true) {
    let b = bubbles.get(guestId);
    if (b) {
      b.text = text;
      layout(b);
      if (animate) play(b, 'bounce');
      if (zoom && zoom.b === b) renderZoom(b);
      return;
    }
    const el = document.createElement('div');
    el.className = 'bubble';
    const inner = document.createElement('div');
    inner.className = 'inner';
    inner.style.background = colorFor(guestId);
    const label = document.createElement('span');
    label.className = 'label';
    inner.appendChild(label);
    el.appendChild(inner);
    stage.appendChild(el);

    b = {
      id: guestId, text, el, inner, label, rx: 0, ry: 0, s: scale,
      x: 0, y: 0, vx: 0, vy: 0,
      phase: Math.random() * Math.PI * 2,
      speed: 0.6 + Math.random() * 0.8,
    };
    layout(b);
    const p = spawnPoint(b.rx * scale, b.ry * scale);
    b.x = p.x;
    b.y = p.y;
    bubbles.set(guestId, b);
    el.addEventListener('pointerdown', (e) => {
      if (qHeld) startZoom(e, b);
      else if (xHeld) { e.preventDefault(); b.label.classList.toggle('blurred'); }
      else startDrag(e, b);
    });
    play(b, animate ? 'pop' : 'shown');
  }

  function remove(guestId) {
    const b = bubbles.get(guestId);
    if (!b) return;
    bubbles.delete(guestId);
    if (drag && drag.b === b) drag = null;
    voices.get(b)?.stop();
    if (zoom && zoom.b === b) hideZoom();
    b.el.classList.remove('pop', 'bounce', 'shown');
    b.el.classList.add('gone');
    setTimeout(() => b.el.remove(), 260);
  }

  // Dragging
  let drag = null;

  function startDrag(e, b) {
    e.preventDefault();
    b.el.setPointerCapture(e.pointerId);
    b.el.classList.add('dragging');
    drag = { b, id: e.pointerId, sx: e.clientX, sy: e.clientY, dx: b.x - e.clientX, dy: b.y - e.clientY, lx: e.clientX, ly: e.clientY };
    b.vx = 0;
    b.vy = 0;
  }

  addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const { b } = drag;
    b.x = e.clientX + drag.dx;
    b.y = e.clientY + drag.dy;
    // Remember recent motion for a gentle fling on release.
    b.vx = (e.clientX - drag.lx) * 0.5;
    b.vy = (e.clientY - drag.ly) * 0.5;
    drag.lx = e.clientX;
    drag.ly = e.clientY;
  });

  function endDrag(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const { b, sx, sy } = drag;
    b.el.classList.remove('dragging');
    drag = null;
    if (e.type === 'pointerup' && poemOn && Math.hypot(e.clientX - sx, e.clientY - sy) < 5) togglePoem(b);
  }
  addEventListener('pointerup', endDrag);
  addEventListener('pointercancel', endDrag);

  // Poem mode (P on, O off): click a bubble to play its text. Voices overlap.
  let poemOn = false;
  const voices = new Map(); // bubble -> voice

  function togglePoem(b) {
    const v = voices.get(b);
    if (v) return v.stop();
    voices.set(b, window.PoemSynth.play(b.text, {
      onNote: () => play(b, 'bounce'),
      onEnd: () => voices.delete(b),
    }));
  }

  // Zoom: hold Q and press a bubble to show a large copy (~1/4 of the screen area).
  const zoomEl = document.getElementById('zoom');
  const zoomBubble = zoomEl.querySelector('.zoom-bubble');
  const zoomInner = zoomEl.querySelector('.inner');
  const zoomLabel = zoomEl.querySelector('.label');
  let qHeld = false;
  let xHeld = false; // hold X + press a bubble: toggle blur on its text
  let zoom = null;

  // Same shape and line breaks as the bubble, with every size multiplied by k.
  function renderZoom(b) {
    const area = (W * H) / 4;
    let k = Math.sqrt(area / (Math.PI * b.rx * b.ry));
    k = Math.min(k, (W * 0.95) / (b.rx * 2), (H * 0.95) / (b.ry * 2));
    zoomBubble.style.width = b.rx * 2 * k + 'px';
    zoomBubble.style.height = b.ry * 2 * k + 'px';
    zoomInner.style.background = b.inner.style.background;
    zoomInner.style.padding = b.inner.style.padding
      .split(' ')
      .map((v) => parseFloat(v) * k + 'px')
      .join(' ');
    zoomLabel.className = b.label.className;
    zoomLabel.style.fontSize = parseFloat(b.label.style.fontSize) * k + 'px';
    zoomLabel.textContent = b.text;
  }

  function startZoom(e, b) {
    e.preventDefault();
    b.el.setPointerCapture(e.pointerId);
    zoom = { b, id: e.pointerId };
    renderZoom(b);
    zoomEl.classList.remove('on');
    void zoomEl.offsetWidth;
    zoomEl.classList.add('on');
  }

  function hideZoom() {
    zoom = null;
    zoomEl.classList.remove('on');
  }

  function endZoom(e) {
    if (zoom && e.pointerId === zoom.id) hideZoom();
  }
  addEventListener('pointerup', endZoom);
  addEventListener('pointercancel', endZoom);

  function tick(t) {
    const list = [...bubbles.values()];

    let area = 0;
    for (const b of list) area += Math.PI * b.rx * b.ry;
    const target = area > 0 ? Math.min(1, Math.sqrt((W * H * FILL_RATIO) / area)) : 1;
    scale += (target - scale) * 0.05;

    const cx = W / 2;
    const cy = H / 2;

    for (const b of list) {
      b.s += (scale - b.s) * 0.1;
      if (drag && drag.b === b) continue;

      // Gentle drift: x3 in poem mode, x10 while the bubble is playing.
      const drift = voices.has(b) ? 0.2 : poemOn ? 0.06 : 0.02;
      b.vx += Math.sin(t * 0.0005 * b.speed + b.phase) * drift;
      b.vy += Math.cos(t * 0.0004 * b.speed + b.phase * 1.3) * drift;

      // Weak pull to center
      b.vx += (cx - b.x) * 0.00002;
      b.vy += (cy - b.y) * 0.00002;
    }

    // Separation
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      for (let j = i + 1; j < list.length; j++) {
        const c = list[j];
        let dx = c.x - a.x;
        let dy = c.y - a.y;
        let d = Math.hypot(dx, dy);
        if (d < 0.01) { dx = Math.random() - 0.5; dy = Math.random() - 0.5; d = Math.hypot(dx, dy); }
        const min = radiusToward(a, dx, dy, d) + radiusToward(c, dx, dy, d) + 6;
        if (d < min) {
          const push = (min - d) / d * 0.5 * 0.15;
          const held = drag && drag.b;
          const ka = held === a ? 0 : held === c ? 2 : 1;
          const kc = held === c ? 0 : held === a ? 2 : 1;
          a.vx -= dx * push * ka; a.vy -= dy * push * ka;
          c.vx += dx * push * kc; c.vy += dy * push * kc;
        }
      }
    }

    for (const b of list) {
      if (!drag || drag.b !== b) {
        b.vx *= 0.92;
        b.vy *= 0.92;
        b.x += b.vx;
        b.y += b.vy;
      }

      const ex = b.rx * b.s;
      const ey = b.ry * b.s;
      if (b.x < ex) { b.x = ex; b.vx = Math.abs(b.vx) * 0.5; }
      if (b.x > W - ex) { b.x = W - ex; b.vx = -Math.abs(b.vx) * 0.5; }
      if (b.y < ey) { b.y = ey; b.vy = Math.abs(b.vy) * 0.5; }
      if (b.y > H - ey) { b.y = H - ey; b.vy = -Math.abs(b.vy) * 0.5; }

      b.el.style.transform = `translate(${b.x - ex}px, ${b.y - ey}px) scale(${b.s})`;
    }

    if (poemOn) drawTrail(list);
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);

  // Socket
  const key = new URLSearchParams(location.search).get('key') || undefined;
  const socket = io();
  socket.on('connect', () => socket.emit('join', { role: 'host', key }));

  socket.on('state', (list) => {
    const ids = new Set(list.map((m) => m.guestId));
    for (const id of [...bubbles.keys()]) if (!ids.has(id)) remove(id);
    for (const m of list) upsert(m, !bubbles.has(m.guestId));
  });
  socket.on('bubble', (m) => upsert(m));
  socket.on('removed', ({ guestId }) => remove(guestId));
  socket.on('poem', ({ on }) => {
    if (on && !poemOn) tg.clearRect(0, 0, W, H);
    poemOn = on;
    trail.classList.toggle('off', !on);
    if (!on) window.PoemSynth.stop();
  });
  socket.on('count', ({ guests }) => { countEl.textContent = guests; });

  // Click the guest count: save the current screen as PNG.
  countEl.addEventListener('click', saveImage);

  async function saveImage() {
    const css = await (await fetch('/host.css')).text();
    const clone = stage.cloneNode(true);
    const xhtml = new XMLSerializer().serializeToString(clone);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
      <foreignObject width="100%" height="100%">
        <div xmlns="http://www.w3.org/1999/xhtml" class="shot" style="position:relative;width:${W}px;height:${H}px">
          <style>${css}
            .shot { background: radial-gradient(ellipse at center, #1d2233 0%, #0d0f17 100%); font-family: -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Pretendard", "Noto Sans KR", sans-serif; }
            .shot .bubble .inner { animation: none !important; transform: none !important; }
          </style>
          ${poemOn ? `<img src="${trail.toDataURL()}" style="position:absolute;inset:0;width:100%;height:100%"/>` : ''}
          ${xhtml}
        </div>
      </foreignObject>
    </svg>`;
    const img = new Image();
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    await img.decode();
    const dpr = devicePixelRatio || 1;
    const canvas = document.createElement('canvas');
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    const g = canvas.getContext('2d');
    g.scale(dpr, dpr);
    g.drawImage(img, 0, 0, W, H);
    const a = document.createElement('a');
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    a.download = `poptalk-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}.png`;
    a.href = canvas.toDataURL('image/png');
    a.click();
  }

  // Keys. Use e.code so shortcuts work with a Korean keyboard layout too.
  addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.code === 'KeyF') {
      if (document.fullscreenElement) document.exitFullscreen();
      else document.documentElement.requestFullscreen();
    } else if (e.code === 'KeyC') {
      // Hide / show all bubbles on this screen only. Messages are kept.
      stage.classList.toggle('hidden');
      if (stage.classList.contains('hidden')) hideZoom();
    } else if (e.code === 'KeyP') {
      socket.emit('poem', true);
    } else if (e.code === 'KeyO') {
      socket.emit('poem', false);
    } else if (e.code === 'KeyQ') {
      // Hold Q + press a bubble: zoom.
      qHeld = true;
    } else if (e.code === 'KeyX') {
      xHeld = true;
    }
  });

  addEventListener('keyup', (e) => {
    if (e.code === 'KeyQ') qHeld = false;
    if (e.code === 'KeyX') xHeld = false;
  });

  addEventListener('blur', () => { qHeld = false; xHeld = false; });
})();
