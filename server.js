const express = require('express');
const http = require('http');
const os = require('os');
const path = require('path');
const { Server } = require('socket.io');

const PORT = process.env.PORT || 3000;
const HOST_KEY = process.env.HOST_KEY || '6855';
const COOKIE = 'poptalk-host';
const MAX_LEN = 140;
const RATE_MS = 1000;
// A guest's bubble is removed when they stay disconnected this long (covers brief drops).
const GONE_MS = 5000;

const app = express();
const server = http.createServer(app);
const io = new Server(server);

// guestId -> { text, ts }
const bubbles = new Map();
let poemMode = false;
// guestId -> removal timer while the guest has no connection
const leaving = new Map();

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

function cookieKey(header = '') {
  for (const part of header.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === COOKIE) return decodeURIComponent(v.join('='));
  }
  return undefined;
}

const loginPage = (wrong) => `<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>PopTalk Host</title>
<style>
  html, body { height: 100%; margin: 0; background: #111; color: #fff; font-family: -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", sans-serif; }
  body { display: grid; place-items: center; }
  form { display: flex; gap: 8px; }
  input, button { font: inherit; font-size: 20px; padding: 10px 14px; border-radius: 10px; border: 0; }
  input { width: 160px; background: #222; color: #fff; outline: none; text-align: center; letter-spacing: .2em; }
  ${wrong ? 'input { box-shadow: 0 0 0 2px #e53935; }' : ''}
  button { background: #fff; color: #111; cursor: pointer; }
</style></head>
<body><form method="post"><input type="password" name="key" inputmode="numeric" placeholder="암호" autofocus aria-label="password"><button>입장</button></form></body></html>`;

// Host-only pages ask for the password once, then remember it in a cookie.
function hostPage(file) {
  return [
    (req, res) => {
      const key = req.query.key ?? cookieKey(req.headers.cookie);
      if (!hostAllowed(key)) return res.send(loginPage(false));
      res.sendFile(path.join(__dirname, 'public', file));
    },
    (req, res) => {
      if (!hostAllowed(req.body?.key)) return res.status(401).send(loginPage(true));
      res.cookie(COOKIE, req.body.key, { httpOnly: true, sameSite: 'lax', maxAge: 30 * 24 * 3600 * 1000 });
      res.redirect(303, req.path);
    },
  ];
}

app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

for (const [route, file] of [['/host', 'host.html'], ['/sim', 'sim.html']]) {
  const [get, post] = hostPage(file);
  app.get(route, get);
  app.post(route, express.urlencoded({ extended: false }), post);
}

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
      if (!hostAllowed(key ?? cookieKey(socket.handshake.headers.cookie))) return socket.disconnect(true);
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
      clearTimeout(leaving.get(guestId));
      leaving.delete(guestId);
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

  socket.on('poem', (on) => {
    if (socket.data.role !== 'host') return;
    poemMode = !!on;
    io.emit('poem', { on: poemMode });
  });

  socket.on('disconnect', () => {
    if (socket.data.role !== 'guest') return;
    broadcastCount();
    const id = socket.data.guestId;
    if (io.sockets.adapter.rooms.get(guestRoom(id))?.size) return;
    clearTimeout(leaving.get(id));
    leaving.set(id, setTimeout(() => {
      leaving.delete(id);
      if (!io.sockets.adapter.rooms.get(guestRoom(id))?.size) removeBubble(id);
    }, GONE_MS));
  });
});

server.listen(PORT, () => {
  const ip = lanAddress();
    console.log(`PopTalk running`);
  console.log(`  Host : http://${ip}:${PORT}/host`);
  console.log(`  Guest: http://${ip}:${PORT}/`);
});
