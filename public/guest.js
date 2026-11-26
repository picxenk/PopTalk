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
  const update = () => { button.disabled = norm(input.value) === synced; };
  input.addEventListener('input', update);

  const socket = io();
  socket.on('connect', () => socket.emit('join', { role: 'guest', guestId }));

  // Server state for this guest (on join, after send, or when the host removes it).
  socket.on('mine', ({ text }) => {
    const editing = norm(input.value) !== synced;
    synced = text;
    if (!editing) input.value = text;
    update();
  });

  // Single message, no line breaks: Enter sends.
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault();
      form.requestSubmit();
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
