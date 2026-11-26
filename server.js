const express = require('express');
const http = require('http');
const os = require('os');
const path = require('path');
const { Server } = require('socket.io');

const PORT = process.env.PORT || 3000;
const HOST_KEY = process.env.HOST_KEY || '';
const MAX_LEN = 100;
const RATE_MS = 1000;

const app = express();
const server = http.createServer(app);
const io = new Server(server);

// guestId -> { text, ts }
const bubbles = new Map();
let poemMode = false;

function lanAddress() {
  for (const list of Object.values(os.networkInterfaces())) {
    for (const i of list || []) {
      if (i.family === 'IPv4' && !i.internal) return i.address;
    }
  }
  return 'localhost';
}

function hostAllowed(key) {
  return !HOST_KEY || key === HOST_KEY;
}

app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

app.get('/host', (req, res) => {
  if (!hostAllowed(req.query.key)) return res.status(403).end();
  res.sendFile(path.join(__dirname, 'public', 'host.html'));
});

app.get('/sim', (req, res) => {
  if (!hostAllowed(req.query.key)) return res.status(403).end();
  res.sendFile(path.join(__dirname, 'public', 'sim.html'));
});

// Host-only pages go through their routes above (HOST_KEY check).
app.use(['/host.html', '/sim.html'], (req, res) => res.status(404).end());
app.use(express.static(path.join(__dirname, 'public'), { index: false }));

function guestCount() {
  // Unique guests: several tabs or a reconnect by the same guest count once.
  const ids = new Set();
  for (const s of io.sockets.sockets.values()) if (s.data.role === 'guest') ids.add(s.data.guestId);
  return ids.size;
}

const guestRoom = (id) => `guest:${id}`;

function removeBubble(id) {
  if (!bubbles.delete(id)) return;
  io.to('hosts').emit('removed', { guestId: id });
  io.to(guestRoom(id)).emit('mine', { text: '' });
}

function broadcastCount() {
  io.to('hosts').emit('count', { guests: guestCount() });
}

io.on('connection', (socket) => {
  socket.on('join', ({ role, guestId, key } = {}) => {
    if (role === 'host') {
      if (!hostAllowed(key)) return socket.disconnect(true);
      socket.data.role = 'host';
      socket.join('hosts');
      socket.emit(
        'state',
        [...bubbles].map(([id, b]) => ({ guestId: id, text: b.text, ts: b.ts }))
      );
      socket.emit('count', { guests: guestCount() });
      socket.emit('poem', { on: poemMode });
    } else if (typeof guestId === 'string' && guestId.length > 0 && guestId.length <= 64) {
      socket.data.role = 'guest';
      socket.data.guestId = guestId;
      socket.data.lastAt = 0;
      socket.join(guestRoom(guestId));
      socket.emit('mine', { text: bubbles.get(guestId)?.text || '' });
      socket.emit('poem', { on: poemMode });
      broadcastCount();
    }
  });

  // Empty text removes the guest's bubble.
  socket.on('message', ({ text } = {}, ack) => {
    const reply = typeof ack === 'function' ? ack : () => {};
    if (socket.data.role !== 'guest') return reply({ ok: false });

    const now = Date.now();
    if (now - socket.data.lastAt < RATE_MS) return reply({ ok: false });

    const clean = typeof text === 'string' ? text.replace(/\s+/g, ' ').trim() : '';
    if ([...clean].length > MAX_LEN) return reply({ ok: false });

    socket.data.lastAt = now;
    const id = socket.data.guestId;
    if (!clean) {
      removeBubble(id);
    } else {
      const isNew = !bubbles.has(id);
      bubbles.set(id, { text: clean, ts: now });
      io.to('hosts').emit('bubble', { guestId: id, text: clean, ts: now, isNew });
      io.to(guestRoom(id)).emit('mine', { text: clean });
    }
    reply({ ok: true, text: clean });
  });

  socket.on('remove', ({ guestId } = {}) => {
    if (socket.data.role !== 'host') return;
    removeBubble(guestId);
  });

  socket.on('clear', () => {
    if (socket.data.role !== 'host') return;
    bubbles.clear();
    io.to('hosts').emit('state', []);
  });

  socket.on('poem', (on) => {
    if (socket.data.role !== 'host') return;
    poemMode = !!on;
    io.emit('poem', { on: poemMode });
  });

  socket.on('disconnect', () => {
    if (socket.data.role === 'guest') broadcastCount();
  });
});

server.listen(PORT, () => {
  const ip = lanAddress();
  const k = HOST_KEY ? `?key=${HOST_KEY}` : '';
  console.log(`PopTalk running`);
  console.log(`  Host : http://${ip}:${PORT}/host${k}`);
  console.log(`  Guest: http://${ip}:${PORT}/`);
});
