// Ljud, allt framställt direkt i webbläsaren (inga ljudfiler).
// Webbläsaren släpper inte fram ljud förrän någon har tryckt på en tangent eller klickat.
let ctx = null;
let master = null;
let engine = null;
let horn = 0; // tidpunkt då pågående tuta är slut

export function unlockAudio() {
  try {
    if (!ctx) {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      master = ctx.createGain();
      master.gain.value = 0.7;
      master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume();
  } catch { /* ljud saknas i den här webbläsaren */ }
}
export const audioReady = () => ctx?.state === 'running';
for (const type of ['keydown', 'pointerdown', 'touchstart']) addEventListener(type, unlockAudio, { passive: true });

function tone(freq, dur, { type = 'sine', vol = 0.2, to = freq, delay = 0, cutoff = 0, hold = false } = {}) {
  if (!audioReady()) return;
  const t = ctx.currentTime + delay;
  const osc = ctx.createOscillator(), gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(vol, t + 0.012);
  if (hold) gain.gain.setValueAtTime(vol, t + dur - 0.06); // ihållande ton som klipps av på slutet
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  let out = gain;
  if (cutoff) {
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = cutoff;
    gain.connect(f);
    out = f;
  }
  osc.connect(gain);
  out.connect(master);
  osc.start(t);
  osc.stop(t + dur + 0.05);
}

function noise(dur, { vol = 0.2, type = 'highpass', freq = 2000, delay = 0 } = {}) {
  if (!audioReady()) return;
  const t = ctx.currentTime + delay;
  const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * dur), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const src = ctx.createBufferSource(), gain = ctx.createGain(), f = ctx.createBiquadFilter();
  src.buffer = buffer;
  f.type = type;
  f.frequency.value = freq;
  gain.gain.setValueAtTime(vol, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f); f.connect(gain); gain.connect(master);
  src.start(t);
}

/**
 * Motorljud: en mullrande diesel. Tre mjuka toner (grundton och två övertoner) ger brummet,
 * ett långsamt dunkande ger tomgångskänslan, dovt brus ger däck och vind,
 * och ett svagt vinande turbo hörs när man gasar.
 */
export function setEngine(speedFraction, throttle, running) {
  if (!audioReady()) return;
  if (!engine) {
    const out = ctx.createGain();
    out.gain.value = 0;
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.Q.value = 0.7;
    const partials = [['triangle', 1, 0.5], ['sine', 2, 0.28], ['triangle', 3, 0.12], ['sine', 0.5, 0.35]].map(([type, mult, vol]) => {
      const osc = ctx.createOscillator(), g = ctx.createGain();
      osc.type = type;
      g.gain.value = vol;
      osc.connect(g); g.connect(tone);
      osc.start();
      return { osc, mult };
    });
    // Dunket: styrkan pulserar i takt med motorn.
    const chug = ctx.createGain();
    chug.gain.value = 1;
    const lfo = ctx.createOscillator(), depth = ctx.createGain();
    lfo.type = 'sine';
    lfo.connect(depth); depth.connect(chug.gain);
    lfo.start();
    tone.connect(chug); chug.connect(out);
    // Dovt brus som blir starkare med farten.
    const len = ctx.sampleRate * 2, buffer = ctx.createBuffer(1, len, ctx.sampleRate), data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; data[i] = last * 3.5; }
    const rumble = ctx.createBufferSource(), rumbleFilter = ctx.createBiquadFilter(), rumbleGain = ctx.createGain();
    rumble.buffer = buffer;
    rumble.loop = true;
    rumbleFilter.type = 'lowpass';
    rumbleGain.gain.value = 0;
    rumble.connect(rumbleFilter); rumbleFilter.connect(rumbleGain); rumbleGain.connect(out);
    rumble.start();
    // Turbovin
    const whine = ctx.createOscillator(), whineGain = ctx.createGain();
    whine.type = 'sine';
    whineGain.gain.value = 0;
    whine.connect(whineGain); whineGain.connect(out);
    whine.start();
    out.connect(master);
    engine = { out, tone, partials, lfo, depth, rumbleFilter, rumbleGain, whine, whineGain };
  }
  const t = ctx.currentTime, k = 0.2;
  const base = 38 + speedFraction * 46 + throttle * 6; // låg och jämn, inga hopp
  for (const p of engine.partials) p.osc.frequency.setTargetAtTime(base * p.mult, t, k);
  engine.tone.frequency.setTargetAtTime(170 + speedFraction * 260 + throttle * 140, t, k);
  engine.lfo.frequency.setTargetAtTime(base / 3, t, k);
  engine.depth.gain.setTargetAtTime(0.38 - speedFraction * 0.25, t, k);
  engine.rumbleFilter.frequency.setTargetAtTime(180 + speedFraction * 700, t, k);
  engine.rumbleGain.gain.setTargetAtTime(0.25 + speedFraction * 0.9, t, k);
  engine.whine.frequency.setTargetAtTime(700 + speedFraction * 900 + throttle * 300, t, 0.4);
  engine.whineGain.gain.setTargetAtTime(throttle * 0.012 + speedFraction * 0.006, t, 0.3);
  engine.out.gain.setTargetAtTime(running ? 0.16 + throttle * 0.1 : 0, t, 0.25);
}

const voices = () => (window.speechSynthesis ? speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith('sv')) : []);
const THANKS = ['Tack!', 'Tack så mycket!', 'Tack för skjutsen!', 'Hej då!', 'Tack, tack!'];

export const sounds = {
  blink(on) { tone(on ? 1900 : 1400, 0.035, { type: 'square', vol: 0.12 }); },
  doors() { noise(0.55, { vol: 0.16, freq: 3000 }); },
  bell() { tone(1568, 0.5, { vol: 0.22 }); tone(2093, 0.7, { vol: 0.18, delay: 0.12 }); },
  /**
   * Bussens tuta: en bajskorv. Ett långt, fladdrande pruttljud som sjunker i ton
   * och saktar in, och så ett plopp på slutet. Hålls knappen in kommer en till.
   */
  horn(on) {
    if (!audioReady() || !on || ctx.currentTime < horn) return;
    const t = ctx.currentTime, dur = 0.75 + Math.random() * 0.5;
    horn = t + dur + 0.45;
    const out = ctx.createGain(), low = ctx.createBiquadFilter(), flutter = ctx.createGain();
    low.type = 'lowpass';
    low.frequency.setValueAtTime(700, t);
    low.frequency.exponentialRampToValueAtTime(260, t + dur);
    low.Q.value = 3;
    out.gain.setValueAtTime(0.0001, t);
    out.gain.exponentialRampToValueAtTime(0.5, t + 0.03);
    out.gain.setValueAtTime(0.45, t + dur - 0.12);
    out.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    // Fladdret: läpparna smattrar fort i början och allt långsammare mot slutet.
    const lfo = ctx.createOscillator(), depth = ctx.createGain();
    lfo.type = 'square';
    lfo.frequency.setValueAtTime(38 + Math.random() * 10, t);
    lfo.frequency.exponentialRampToValueAtTime(9, t + dur);
    depth.gain.value = 0.5;
    flutter.gain.value = 0.5;
    lfo.connect(depth); depth.connect(flutter.gain);
    const base = 85 + Math.random() * 30;
    for (const [mult, vol] of [[1, 0.8], [1.5, 0.35], [2.02, 0.25]]) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sawtooth';
      g.gain.value = vol;
      o.frequency.setValueAtTime(base * mult * 1.25, t);
      o.frequency.exponentialRampToValueAtTime(base * mult * 0.55, t + dur);
      o.connect(g); g.connect(flutter);
      o.start(t); o.stop(t + dur + 0.05);
    }
    flutter.connect(low); low.connect(out); out.connect(master);
    lfo.start(t); lfo.stop(t + dur + 0.05);
    // Ploppet
    tone(420, 0.16, { type: 'sine', vol: 0.45, to: 70, delay: dur + 0.1 });
    noise(0.07, { vol: 0.12, type: 'lowpass', freq: 900, delay: dur + 0.1 });
  },
  honk() { tone(440, 0.4, { type: 'sawtooth', vol: 0.08, cutoff: 2200, hold: true }); tone(554, 0.4, { type: 'sawtooth', vol: 0.08, cutoff: 2200, hold: true }); },
  crash() { noise(0.35, { vol: 0.4, type: 'lowpass', freq: 500 }); tone(90, 0.3, { type: 'sine', vol: 0.4, to: 40 }); },
  ok() { tone(880, 0.09, { vol: 0.12 }); tone(1320, 0.12, { vol: 0.12, delay: 0.08 }); },
  win() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.3, { type: 'triangle', vol: 0.22, delay: i * 0.13 })); },
  meow() { tone(650, 0.18, { type: 'triangle', vol: 0.2, to: 1100 }); tone(1100, 0.3, { type: 'triangle', vol: 0.2, to: 520, delay: 0.17 }); },
  /** Nöjd passagerare: säger tack (med svensk röst om datorn har en), annars en glad trudelutt. */
  thanks() {
    const v = voices();
    if (v.length && !speechSynthesis.pending) {
      const u = new SpeechSynthesisUtterance(THANKS[Math.floor(Math.random() * THANKS.length)]);
      u.voice = v[Math.floor(Math.random() * v.length)];
      u.lang = 'sv-SE';
      u.pitch = 0.7 + Math.random() * 1.1;
      u.rate = 1.15;
      u.volume = 0.9;
      speechSynthesis.speak(u);
    } else {
      tone(660, 0.12, { type: 'triangle', vol: 0.2 });
      tone(990, 0.2, { type: 'triangle', vol: 0.2, delay: 0.11 });
    }
  },
  /** Missnöjd passagerare: muttrar något obegripligt. */
  mutter() {
    const base = 95 + Math.random() * 50;
    let at = 0;
    for (let i = 0; i < 6; i++) {
      const dur = 0.07 + Math.random() * 0.1;
      tone(base * (0.8 + Math.random() * 0.5), dur, { type: 'sawtooth', vol: 0.22, to: base * (0.7 + Math.random() * 0.4), delay: at, cutoff: 520 });
      at += dur + 0.02;
    }
  },
};
