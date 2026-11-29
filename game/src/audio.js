// GravityWorks — synthesized sound effects (WebAudio, no audio files).
// One job: turn game events into short synthesized sounds. Silent until the
// first user gesture (browser rule); the shot runner never creates audio.

export function createAudio() {
  const audio = {
    ctx: null,
    master: null,
    enabled: true,
    lastThud: 0,
  };

  function ensure() {
    if (audio.ctx) {
      if (audio.ctx.state === 'suspended') audio.ctx.resume();
      return true;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      audio.ctx = new AC();
      audio.master = audio.ctx.createGain();
      audio.master.gain.value = 0.35;
      audio.master.connect(audio.ctx.destination);
      return true;
    } catch {
      return false;
    }
  }

  function noiseBuffer(duration) {
    const ctx = audio.ctx;
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * duration), ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }

  function burst(filterFreq, duration, gain) {
    const ctx = audio.ctx;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(duration);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = filterFreq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    src.connect(filter);
    filter.connect(g);
    g.connect(audio.master);
    src.start();
    src.stop(ctx.currentTime + duration);
  }

  function tone(freq, endFreq, duration, type, gain) {
    const ctx = audio.ctx;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    if (endFreq !== freq) osc.frequency.exponentialRampToValueAtTime(endFreq, ctx.currentTime + duration);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    osc.connect(g);
    g.connect(audio.master);
    osc.start();
    osc.stop(ctx.currentTime + duration);
  }

  audio.unlock = function unlock() {
    ensure();
  };

  audio.play = function play(name, strength = 1) {
    if (!audio.enabled) return;
    if (!ensure()) return;
    const now = performance.now();
    if (name === 'thud') {
      if (now - audio.lastThud < 70) return; // don't machine-gun thuds
      audio.lastThud = now;
      burst(300 + strength * 2, 0.12, 0.25 + Math.min(0.5, strength / 400));
      tone(90, 45, 0.12, 'sine', 0.3);
    } else if (name === 'pop') {
      tone(520, 140, 0.12, 'square', 0.18);
      burst(1200, 0.08, 0.15);
    } else if (name === 'boom') {
      burst(220, 0.7, 0.9);
      tone(120, 28, 0.6, 'sine', 0.7);
    } else if (name === 'snap') {
      burst(2400, 0.06, 0.25);
      tone(900, 300, 0.07, 'triangle', 0.2);
    } else if (name === 'weld') {
      tone(1400, 900, 0.05, 'triangle', 0.12);
    } else if (name === 'click') {
      tone(800, 600, 0.04, 'triangle', 0.12);
    } else if (name === 'erase') {
      burst(900, 0.09, 0.15);
    } else if (name === 'win') {
      const notes = [523, 659, 784, 1047];
      notes.forEach((f, i) => {
        setTimeout(() => tone(f, f, 0.22, 'triangle', 0.25), i * 110);
      });
    } else if (name === 'lose') {
      tone(330, 165, 0.4, 'triangle', 0.22);
    }
  };

  return audio;
}
