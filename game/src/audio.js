// audio.js — one clear job: tiny synthesized sounds, no audio files.
// Everything is an oscillator or filtered noise, started after a gesture.
export function makeAudio() {
  let ctx = null;
  let muted = false;
  let lastThud = 0;

  function ensure() {
    if (!ctx) {
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        ctx = new AC();
      } catch {
        ctx = null;
      }
    }
    if (ctx && ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function tone(freq, dur, type, gain, slideTo) {
    const ac = ensure();
    if (!ac || muted) return;
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, ac.currentTime);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, ac.currentTime + dur);
    g.gain.setValueAtTime(gain, ac.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + dur);
    osc.connect(g).connect(ac.destination);
    osc.start();
    osc.stop(ac.currentTime + dur);
  }

  function noise(dur, gain, lowpass) {
    const ac = ensure();
    if (!ac || muted) return;
    const len = Math.floor(ac.sampleRate * dur);
    const buffer = ac.createBuffer(1, len, ac.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ac.createBufferSource();
    src.buffer = buffer;
    const filter = ac.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = lowpass || 800;
    const g = ac.createGain();
    g.gain.value = gain;
    src.connect(filter).connect(g).connect(ac.destination);
    src.start();
  }

  return {
    unlock() { ensure(); },
    toggleMute() { muted = !muted; return muted; },
    get muted() { return muted; },
    click() { tone(660, 0.06, 'triangle', 0.12); },
    place() { tone(220, 0.09, 'triangle', 0.15, 160); },
    thud(strength) {
      const now = performance.now();
      if (now - lastThud < 70) return; // one thud per burst of impacts
      lastThud = now;
      const s = Math.min(1, strength / 900);
      tone(90 + 40 * (1 - s), 0.14, 'sine', 0.25 * s + 0.05, 50);
      noise(0.1, 0.12 * s, 500);
    },
    creak() { tone(140, 0.18, 'sawtooth', 0.05, 90); },
    pop() { tone(520, 0.1, 'sine', 0.2, 900); noise(0.06, 0.1, 2000); },
    boom() {
      noise(0.7, 0.5, 300);
      tone(60, 0.5, 'sine', 0.4, 30);
    },
    win() {
      const notes = [523, 659, 784, 1047];
      notes.forEach((f, i) => setTimeout(() => tone(f, 0.22, 'triangle', 0.18), i * 110));
    },
    lose() { tone(320, 0.3, 'triangle', 0.15, 180); },
  };
}
