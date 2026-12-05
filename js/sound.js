// Block Pop — sound effects. Every sound is made in code with the Web Audio
// API (no sound files), so it works offline and adds nothing to download.
//
// iPhone rules this file works around:
// - Audio can only start inside a tap. Only a real click counts for sure (a
//   drag doesn't), so the game shows "Tap anywhere to play" until it starts.
// - iOS can suspend or "interrupt" audio (calls, switching apps); the next
//   tap resumes it.
// - The Ring/Silent switch mutes the game, like other games on the phone.

const MUTE_KEY = 'blockpop.muted';

// Notes as frequencies (Hz). A bright major pentatonic scale for happy
// arpeggios: C D E G A over three octaves.
const SCALE = [];
for (const octave of [0, 1, 2]) for (const semis of [0, 2, 4, 7, 9]) SCALE.push(523.25 * 2 ** ((semis + 12 * octave) / 12));
const semitone = (f, n) => f * 2 ** (n / 12);

// ---------- building blocks ----------
// `a` is { ctx, out, noise }: an audio context, the node to play into and a
// buffer of white noise. Each sound schedules its notes from time `t`.

// One note with a pitch glide and a fast-attack, decaying volume envelope.
function tone(a, { t, type = 'sine', f0, f1 = f0, dur, vol, attack = 0.004, detune = 0 }) {
  const osc = a.ctx.createOscillator();
  const g = a.ctx.createGain();
  osc.type = type;
  osc.detune.value = detune;
  osc.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g).connect(a.out);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

// A burst of filtered noise, with the filter swept from f0 to f1.
function noise(a, { t, dur, vol, filter = 'bandpass', f0, f1 = f0, q = 1, attack = 0.003 }) {
  const src = a.ctx.createBufferSource();
  src.buffer = a.noise;
  const bq = a.ctx.createBiquadFilter();
  bq.type = filter;
  bq.Q.value = q;
  bq.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) bq.frequency.exponentialRampToValueAtTime(f1, t + dur);
  const g = a.ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(bq).connect(g).connect(a.out);
  src.start(t, Math.random() * 0.5);
  src.stop(t + dur + 0.02);
}

// A bubbly "pop": a quick upward pitch flick, like a cork.
function pop(a, t, f, vol = 0.5) {
  tone(a, { t, type: 'sine', f0: f * 0.6, f1: f * 1.6, dur: 0.07, vol });
  tone(a, { t: t + 0.01, type: 'triangle', f0: f * 1.2, f1: f * 2.2, dur: 0.05, vol: vol * 0.4 });
}

// A deep body-thump for big moments.
function boom(a, t, vol = 0.8, len = 0.45) {
  tone(a, { t, type: 'sine', f0: 140, f1: 38, dur: len, vol });
  noise(a, { t, dur: len * 0.6, vol: vol * 0.5, filter: 'lowpass', f0: 1200, f1: 120, q: 0.7 });
}

// ---------- the sounds ----------
// Exported so the tests can render each one offline and check it is audible.
export const SOUNDS = {
  // Picking up a piece: a short, light upward blip.
  pickup(a, t) {
    tone(a, { t, type: 'triangle', f0: 520, f1: 980, dur: 0.08, vol: 0.45 });
  },

  // Letting go off the board: the piece boings back to the tray.
  putBack(a, t) {
    tone(a, { t, type: 'triangle', f0: 480, f1: 240, dur: 0.15, vol: 0.4 });
  },

  // A piece that won't go: one that doesn't fit picked up, or a square
  // tapped in Spin. A soft, low "uh-uh", friendly rather than a buzzer.
  nope(a, t) {
    for (const [dt, f] of [[0, 247], [0.12, 196]]) {
      tone(a, { t: t + dt, type: 'triangle', f0: f, f1: f * 0.94, dur: 0.1, vol: 0.4, attack: 0.008 });
      tone(a, { t: t + dt, type: 'sine', f0: f / 2, dur: 0.1, vol: 0.3, attack: 0.008 });
    }
  },

  // Spin mode, turning a piece: a quick swish and a click as it snaps round.
  turn(a, t) {
    noise(a, { t, dur: 0.1, vol: 0.14, filter: 'bandpass', f0: 1400, f1: 5000, q: 2.2, attack: 0.02 });
    tone(a, { t, type: 'sine', f0: 330, f1: 660, dur: 0.09, vol: 0.3 });
    tone(a, { t: t + 0.085, type: 'triangle', f0: 1500, f1: 1100, dur: 0.035, vol: 0.2 });
  },

  // Placing a piece: a solid wooden thunk. Bigger pieces sound a bit deeper.
  place(a, t, { blocks = 4 } = {}) {
    const low = 210 - Math.min(9, blocks) * 9;
    tone(a, { t, type: 'sine', f0: low * 1.9, f1: low * 0.55, dur: 0.13, vol: 0.8 });
    tone(a, { t, type: 'square', f0: low * 2.6, f1: low, dur: 0.03, vol: 0.06 });
    noise(a, { t, dur: 0.05, vol: 0.28, filter: 'lowpass', f0: 2600, f1: 500, q: 0.8 });
  },

  // Clearing lines: a laser zap, a run of pops rippling out (one more for
  // every line) and a happy arpeggio. More lines go higher and add a boom;
  // a streak raises the pitch of the whole thing.
  clear(a, t, { lines = 1, streak = 1 } = {}) {
    const lift = Math.min(Math.max(0, streak - 1), 6) * 2; // semitones
    // Laser zap along the line.
    tone(a, { t, type: 'sawtooth', f0: semitone(1800, lift), f1: semitone(220, lift), dur: 0.22, vol: 0.12 });
    noise(a, { t, dur: 0.3, vol: 0.22, filter: 'bandpass', f0: 6000, f1: 700, q: 2.5 });
    // Pops rippling out, like the blocks bursting.
    const pops = 3 + Math.min(lines, 4) * 2;
    for (let i = 0; i < pops; i++) pop(a, t + 0.03 + i * 0.035, semitone(500 + ((i * 137) % 400), lift), 0.32);
    // Rising arpeggio: longer and higher for more lines.
    const notes = 2 + Math.min(lines, 5);
    const startAt = Math.min(lines - 1, 4);
    for (let i = 0; i < notes; i++) {
      const f = semitone(SCALE[Math.min(SCALE.length - 1, startAt + i)], lift);
      const nt = t + 0.06 + i * 0.065;
      tone(a, { t: nt, type: 'square', f0: f, dur: 0.16, vol: 0.09 });
      tone(a, { t: nt, type: 'triangle', f0: f * 2, dur: 0.2, vol: 0.12 });
    }
    if (lines >= 2) boom(a, t, Math.min(0.9, 0.5 + lines * 0.1));
  },

  // A streak: a quick "whoop" that climbs higher the longer the streak.
  combo(a, t, { streak = 2 } = {}) {
    const top = semitone(700, Math.min(streak, 10) * 2);
    tone(a, { t, type: 'square', f0: 350, f1: top, dur: 0.18, vol: 0.1 });
    tone(a, { t: t + 0.18, type: 'triangle', f0: top, dur: 0.22, vol: 0.18, detune: 8 });
    tone(a, { t: t + 0.18, type: 'triangle', f0: top * 1.5, dur: 0.22, vol: 0.1 });
  },

  // Clearing the whole board: a big boom and a trumpet fanfare.
  allClear(a, t) {
    boom(a, t, 0.95, 0.7);
    const fan = [523.25, 659.25, 783.99, 1046.5];
    fan.forEach((f, i) => {
      tone(a, { t: t + 0.1 + i * 0.1, type: 'sawtooth', f0: f, dur: 0.14, vol: 0.08 });
      tone(a, { t: t + 0.1 + i * 0.1, type: 'square', f0: f, dur: 0.14, vol: 0.06, detune: 7 });
    });
    // Held final chord with a shimmer on top.
    for (const f of [1046.5, 1318.5, 1568]) {
      tone(a, { t: t + 0.52, type: 'sawtooth', f0: f, dur: 0.7, vol: 0.05, attack: 0.02 });
      tone(a, { t: t + 0.52, type: 'square', f0: f, dur: 0.7, vol: 0.035, attack: 0.02, detune: -9 });
    }
    for (let i = 0; i < 10; i++) tone(a, { t: t + 0.55 + i * 0.05, type: 'sine', f0: SCALE[5 + (i % 10)] * 2, dur: 0.12, vol: 0.07 });
  },

  // A fresh set of pieces: a soft whoosh and three little ticks as they spin in.
  deal(a, t) {
    noise(a, { t, dur: 0.25, vol: 0.08, filter: 'bandpass', f0: 500, f1: 3000, q: 1.5, attack: 0.08 });
    for (let i = 0; i < 3; i++) tone(a, { t: t + 0.05 + i * 0.05, type: 'triangle', f0: 880 * (1 + i * 0.25), dur: 0.05, vol: 0.18 });
  },

  // No more room: a gentle, silly "wah wah wahhh" going down.
  gameOver(a, t) {
    const notes = [392, 370, 349.2, 311.1];
    notes.forEach((f, i) => {
      const last = i === notes.length - 1;
      const nt = t + i * 0.3;
      const dur = last ? 0.8 : 0.26;
      tone(a, { t: nt, type: 'triangle', f0: f, f1: last ? f * 0.94 : f, dur, vol: 0.28, attack: 0.03 });
      tone(a, { t: nt, type: 'sawtooth', f0: f / 2, f1: last ? f * 0.47 : f / 2, dur, vol: 0.05, attack: 0.03 });
    });
  },

  // A new best score: a sparkly run up the scale.
  newBest(a, t) {
    for (let i = 0; i < 8; i++) {
      const f = SCALE[3 + i];
      tone(a, { t: t + i * 0.07, type: 'triangle', f0: f, dur: 0.22, vol: 0.16 });
      tone(a, { t: t + i * 0.07, type: 'sine', f0: f * 2, dur: 0.18, vol: 0.06 });
    }
    for (const f of [1046.5, 1318.5, 1568]) tone(a, { t: t + 0.6, type: 'triangle', f0: f, dur: 0.6, vol: 0.1, attack: 0.01 });
  },

  // Turning sound back on: a friendly two-note "ding-ding".
  soundOn(a, t) {
    tone(a, { t, type: 'triangle', f0: 784, dur: 0.12, vol: 0.2 });
    tone(a, { t: t + 0.1, type: 'triangle', f0: 1175, dur: 0.18, vol: 0.2 });
  },

  // A button tap.
  tap(a, t) {
    tone(a, { t, type: 'triangle', f0: 700, f1: 500, dur: 0.05, vol: 0.15 });
  },
};

// Sets up the chain every sound plays through: master volume, then a
// compressor so stacked sounds (a big clear plus a combo) don't distort.
export function makeOutput(ctx) {
  const master = ctx.createGain();
  master.gain.value = 0.7;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14;
  comp.knee.value = 10;
  comp.ratio.value = 6;
  comp.attack.value = 0.003;
  comp.release.value = 0.15;
  master.connect(comp).connect(ctx.destination);
  const noiseBuf = ctx.createBuffer(1, Math.floor(ctx.sampleRate), ctx.sampleRate);
  const data = noiseBuf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return { ctx, out: master, noise: noiseBuf };
}

// ---------- the player the game uses ----------
let audio = null;
let muted = false;
try { muted = localStorage.getItem(MUTE_KEY) === '1'; } catch { /* no storage: sound on */ }

// Names of the last sounds played, for the automated tests.
export const played = [];

function makeAudio() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  try {
    // 'ambient' mixes with any music already playing and respects the
    // Ring/Silent switch (Safari 17+; ignored elsewhere).
    if (navigator.audioSession) navigator.audioSession.type = 'ambient';
    return makeOutput(new AC({ latencyHint: 'interactive' }));
  } catch {
    return null;
  }
}

// Plays a moment of silence. Old iOS only unlocks audio after something
// actually plays inside the tap.
function playSilence(ctx) {
  try {
    const src = ctx.createBufferSource();
    src.buffer = ctx.createBuffer(1, 1, 22050);
    src.connect(ctx.destination);
    src.start(0);
  } catch { /* ignore */ }
}

// Call from inside every touch. `allowed` is true for the events that may be
// allowed to start audio (click, key press, finger lifted); finger-down
// events also call this but can only nudge an already-started context.
//
// On iPhone only a real click reliably counts: a finger lifting off the game
// board after a drag does not, and dragging is all the game itself asks for.
// So main.js shows "Tap anywhere to play" whenever needsTap() is true.
export function unlock(allowed = true) {
  if (muted) return;
  if (!audio) {
    if (!allowed) return;
    audio = makeAudio();
    if (!audio) return;
  }
  const ctx = audio.ctx;
  if (ctx.state === 'running') return;
  ctx.resume().catch(() => {});
  if (allowed) playSilence(ctx);
}

// True when sound is on but not playing yet, so a tap is needed to start it.
export function needsTap() {
  if (muted || !(window.AudioContext || window.webkitAudioContext)) return false;
  return !audio || audio.ctx.state !== 'running';
}

export function play(name, opts, delay = 0) {
  if (muted || !SOUNDS[name]) return;
  const a = audio;
  if (!a || a.ctx.state === 'closed') return;
  if (a.ctx.state !== 'running') a.ctx.resume().catch(() => {});
  played.push(name);
  if (played.length > 30) played.shift();
  try {
    SOUNDS[name](a, a.ctx.currentTime + 0.005 + delay, opts);
  } catch { /* a sound failing must never stop the game */ }
}

export function isMuted() { return muted; }

export function setMuted(value) {
  muted = Boolean(value);
  try { localStorage.setItem(MUTE_KEY, muted ? '1' : '0'); } catch { /* ignore */ }
  if (!muted) {
    unlock();
    play('soundOn');
  }
}
