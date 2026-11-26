// Text -> melody, after PoemPoem (github.com/picxenk/PoemPoem).
// Initial consonant = pitch name, vowel = length and octave, final consonant = sharp/flat.
window.PoemSynth = (() => {
  const BPM = 240;
  const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
  const JUNG = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ';
  const JONG = ['', 'ㄱ', 'ㄲ', 'ㄳ', 'ㄴ', 'ㄵ', 'ㄶ', 'ㄷ', 'ㄹ', 'ㄺ', 'ㄻ', 'ㄼ', 'ㄽ', 'ㄾ', 'ㄿ', 'ㅀ',
    'ㅁ', 'ㅂ', 'ㅄ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];

  const NOTE = {
    'ㄱ': 'A', 'ㄲ': 'A', 'ㄴ': 'B', 'ㄷ': 'C', 'ㄸ': 'C', 'ㄹ': 'D', 'ㅁ': 'E', 'ㅂ': 'F', 'ㅃ': 'F',
    'ㅅ': 'G', 'ㅆ': 'G', 'ㅇ': 'A', 'ㅈ': 'B', 'ㅉ': 'B', 'ㅊ': 'C', 'ㅋ': 'D', 'ㅌ': 'E', 'ㅍ': 'F', 'ㅎ': 'G',
  };
  const SEMI = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const OCTAVE = { 'ㅠ': 3, 'ㅜ': 4, 'ㅝ': 4, 'ㅞ': 4, 'ㅟ': 4, 'ㅗ': 6, 'ㅘ': 6, 'ㅙ': 6, 'ㅚ': 6, 'ㅛ': 7 };
  // Note value: 2 = half, 4 = quarter, 8 = eighth.
  const VALUE = { 'ㅕ': 2, 'ㅠ': 2, 'ㅖ': 2, 'ㅑ': 8, 'ㅛ': 8, 'ㅒ': 8 };
  const SHARP = new Set(['ㄱ', 'ㄲ', 'ㄳ', 'ㅅ', 'ㅆ', 'ㅊ', 'ㅌ', 'ㅎ']);
  const FLAT = new Set(['ㄴ', 'ㄵ', 'ㄶ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅄ', 'ㅈ', 'ㅋ', 'ㅍ']);
  const REST = { ' ': 4, ',': 2, '.': 8, '!': 16, '?': 4, '~': 2 };
  const PENTA = [0, 2, 4, 7, 9];

  const freq = (midi) => 440 * 2 ** ((midi - 69) / 12);

  // Each char -> { freq (0 = rest), beats }.
  function toNotes(text) {
    return [...text].map((ch) => {
      const c = ch.codePointAt(0) - 0xac00;
      if (c >= 0 && c < 11172) {
        const cho = CHO[Math.floor(c / 588)];
        const jung = JUNG[Math.floor((c % 588) / 28)];
        const jong = JONG[c % 28];
        const octave = OCTAVE[jung] || 5;
        const shift = SHARP.has(jong) ? 1 : FLAT.has(jong) ? -1 : 0;
        const midi = 12 * (octave + 1) + SEMI[NOTE[cho]] + shift;
        return { freq: freq(midi), beats: 4 / (VALUE[jung] || 4) };
      }
      if (ch in REST) return { freq: 0, beats: 4 / REST[ch] };
      if (/[a-z0-9]/i.test(ch)) {
        const n = ch.toLowerCase().charCodeAt(0);
        return { freq: freq(72 + PENTA[n % 5] + 12 * (n % 2)), beats: 0.5, soft: true };
      }
      return { freq: 0, beats: 0.25 };
    });
  }

  let ctx = null;
  const voices = new Set();

  function stopVoice(v) {
    if (!voices.delete(v)) return;
    v.timers.forEach(clearTimeout);
    const t = ctx.currentTime;
    v.master.gain.cancelScheduledValues(t);
    v.master.gain.setValueAtTime(v.master.gain.value, t);
    v.master.gain.linearRampToValueAtTime(0, t + 0.05);
    setTimeout(() => v.master.disconnect(), 100);
    if (v.onEnd) v.onEnd();
  }

  function stop() {
    for (const v of [...voices]) stopVoice(v);
  }

  // Several voices can play at once. Returns { stop }.
  // Must be called from a user gesture the first time (autoplay policy).
  function play(text, { onNote, onEnd } = {}) {
    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state !== 'running') ctx.resume();

    const notes = toNotes(text);
    const beat = 60 / BPM;
    const master = ctx.createGain();
    master.gain.value = 0.25;
    master.connect(ctx.destination);
    const v = { master, timers: [], onEnd };
    voices.add(v);

    const start = ctx.currentTime + 0.05;
    let t = start;
    notes.forEach((n, i) => {
      const len = n.beats * beat;
      if (n.freq) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = n.soft ? 'sine' : 'triangle';
        osc.frequency.value = n.freq;
        const peak = n.soft ? 0.5 : 1;
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(peak, t + 0.01);
        g.gain.exponentialRampToValueAtTime(0.001, t + len * 0.95);
        osc.connect(g).connect(master);
        osc.start(t);
        osc.stop(t + len);
        if (onNote) v.timers.push(setTimeout(() => onNote(i, n), (t - ctx.currentTime) * 1000));
      }
      t += len;
    });
    v.timers.push(setTimeout(() => stopVoice(v), (t - ctx.currentTime) * 1000 + 50));
    return { stop: () => stopVoice(v) };
  }

  return { play, stop, toNotes, get playing() { return voices.size > 0; } };
})();
