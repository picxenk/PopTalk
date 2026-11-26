// Usage: node scripts/load-test.js [url] [guests] [seconds]
const { io } = require('socket.io-client');

const URL = process.argv[2] || 'http://localhost:3000';
const GUESTS = Number(process.argv[3] || 60);
const SECONDS = Number(process.argv[4] || 30);

const WORDS = ['좋아요', '질문 있어요', '와', '재밌다', '음…', '동의합니다', '한 번 더!',
  'interesting', '오늘 날씨 좋네요', '이 부분이 제일 인상 깊었어요', '👍', '🎉', 'pop!'];

let sent = 0;
let ok = 0;
const sockets = [];

for (let i = 0; i < GUESTS; i++) {
  const s = io(URL, { transports: ['websocket'] });
  s.on('connect', () => s.emit('join', { role: 'guest', guestId: `load-${i}` }));
  sockets.push(s);
  const loop = () => {
    const text = WORDS[Math.floor(Math.random() * WORDS.length)];
    sent++;
    s.emit('message', { text }, (res) => { if (res && res.ok) ok++; });
    s.timer = setTimeout(loop, 2000 + Math.random() * 6000);
  };
  s.timer = setTimeout(loop, Math.random() * 3000);
}

setTimeout(() => {
  console.log(`guests=${GUESTS} sent=${sent} ok=${ok}`);
  for (const s of sockets) { clearTimeout(s.timer); s.close(); }
  process.exit(0);
}, SECONDS * 1000);
