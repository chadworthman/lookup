// Flap click: a short burst of filtered noise, made in WebAudio (no sound
// files to download). Each click gets a random pitch and volume so a board
// full of flaps sounds mechanical rather than like one sample on repeat.
//
// Off by default. Browsers only allow audio after a user gesture, so the
// AudioContext is made (or resumed) in setOn(true), which the caller runs
// from a click or key handler; click() never creates it.

const GAP_MS = 14;     // at most one click per 14 ms: many flaps landing together still read as a rattle
const LEN_S = 0.018;   // each click is 18 ms of decaying noise

let on = false, ac = null, last = -Infinity, bursts = [];

function wake() {
  const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!AC) return;
  if (!ac) {
    ac = new AC();
    // A few noise bursts made once and reused, so clicking makes no garbage.
    bursts = [0, 1, 2, 3].map(() => {
      const b = ac.createBuffer(1, Math.ceil(ac.sampleRate * LEN_S), ac.sampleRate);
      const d = b.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 6);
      return b;
    });
  }
  if (ac.state === 'suspended') ac.resume();
}

export const sound = {
  setOn(v) {
    on = !!v;
    if (on) wake();
  },
  isOn: () => on,
  click() {
    if (!on || !ac || ac.state !== 'running') return;
    const now = performance.now();
    if (now - last < GAP_MS) return;
    last = now;
    const src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    src.buffer = bursts[Math.random() * bursts.length | 0];
    f.type = 'bandpass';
    f.frequency.value = 1800 + Math.random() * 1600;
    f.Q.value = 1.2;
    g.gain.value = 0.18 + Math.random() * 0.12;
    src.connect(f).connect(g).connect(ac.destination);
    src.start();
  },
};
