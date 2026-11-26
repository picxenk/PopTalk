(() => {
  const form = document.getElementById('form');
  const input = document.getElementById('text');
  const button = document.getElementById('send');

  // Testing: /?as=name acts as a separate guest.
  const as = new URLSearchParams(location.search).get('as');
  let guestId = as ? `test-${as.slice(0, 32)}` : localStorage.getItem('poptalk-guest-id');
  if (!guestId) {
    guestId = crypto.randomUUID
      ? crypto.randomUUID()
      : Math.random().toString(36).slice(2) + Date.now().toString(36);
    localStorage.setItem('poptalk-guest-id', guestId);
  }

  // Same color as this guest's bubble on the host screen.
  document.documentElement.style.setProperty('--bubble', window.PopColors.colorFor(guestId));

  const norm = (s) => s.replace(/\s+/g, ' ').trim();

  // The text currently shown on the host screen for this guest.
  let synced = '';

  // Button is active only when the input differs from what the host shows.
  // In poem mode it plays whatever is written instead.
  let poemOn = false;
  const update = () => {
    button.disabled = poemOn ? !norm(input.value) && !window.PoemSynth.playing : norm(input.value) === synced;
  };
  input.addEventListener('input', update);

  const socket = io();
  socket.on('connect', () => socket.emit('join', { role: 'guest', guestId }));

  // Server state for this guest (on join, after send, or when the host removes it).
  // After a long disconnect the server drops our bubble; put it back on reconnect.
  let rejoined = false;
  socket.on('disconnect', () => { rejoined = true; });

  socket.on('mine', ({ text }) => {
    const restore = rejoined && !text && synced && norm(input.value) === synced;
    rejoined = false;
    if (restore) return resend(synced);
    const editing = norm(input.value) !== synced;
    synced = text;
    if (!editing) input.value = text;
    update();
  });

  function resend(text) {
    socket.timeout(5000).emit('message', { text }, (err, res) => {
      if (err || !res || !res.ok) { synced = ''; update(); }
    });
  }

  const setPlaying = (on) => { form.classList.toggle('playing', on); update(); };

  socket.on('poem', ({ on }) => {
    poemOn = on;
    form.classList.toggle('poem', on);
    if (!on) window.PoemSynth.stop();
    update();
  });

  // Single message, no line breaks: Enter sends.
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault();
      if (!poemOn) form.requestSubmit();
    }
  });
  input.addEventListener('paste', () => {
    setTimeout(() => { input.value = input.value.replace(/\s*\n\s*/g, ' '); update(); });
  });

  function play(el, cls) {
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (poemOn) {
      if (window.PoemSynth.playing) return window.PoemSynth.stop();
      const poem = norm(input.value);
      if (!poem) return;
      if (poem !== synced && socket.connected) {
        socket.timeout(5000).emit('message', { text: poem }, (err, res) => {
          if (err || !res || !res.ok) return;
          synced = res.text;
          update();
        });
      }
      window.PoemSynth.play(poem, { onEnd: () => setPlaying(false) });
      return setPlaying(true);
    }
    const text = norm(input.value);
    if (text === synced) return;
    if (!socket.connected) return play(input, 'shake');

    socket.timeout(5000).emit('message', { text }, (err, res) => {
      if (err || !res || !res.ok) return play(input, 'shake');
      synced = res.text;
      if (norm(input.value) === text) input.value = res.text;
      update();
      play(button, 'hop');
    });
  });
})();
