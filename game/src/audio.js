// Synthesised sound: every effect is built from oscillators and filtered noise,
// so the game needs no audio files. The context is created on the first user
// gesture; until then every call is a silent no-op.
export function createAudio() {
  let context = null;
  let master = null;
  let muted = false;

  function ensure() {
    if (context) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      context = new AC();
      master = context.createGain();
      master.gain.value = 0.5;
      master.connect(context.destination);
    } catch {
      return false;
    }
    return true;
  }

  function tone(freq, dur, type, vol, slideTo) {
    if (!ensure() || muted || context.state === 'suspended') return;
    const t = context.currentTime;
    const osc = context.createOscillator();
    const gain = context.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(gain).connect(master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  function noise(dur, vol, filterFreq, sweepTo) {
    if (!ensure() || muted || context.state === 'suspended') return;
    const t = context.currentTime;
    const len = Math.max(1, Math.floor(context.sampleRate * dur));
    const buffer = context.createBuffer(1, len, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
    const src = context.createBufferSource();
    src.buffer = buffer;
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(filterFreq, t);
    if (sweepTo) filter.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    filter.Q.value = 0.8;
    const gain = context.createGain();
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(filter).connect(gain).connect(master);
    src.start(t);
  }

  return {
    unlock() {
      if (ensure() && context.state === 'suspended') context.resume().catch(() => {});
    },
    toggleMute() {
      muted = !muted;
      return muted;
    },
    get muted() {
      return muted;
    },
    kick(power) {
      tone(150, 0.09, 'sine', 0.25 + 0.35 * power, 55);
      noise(0.06, 0.12 * power, 900, 300);
    },
    pass() {
      tone(210, 0.07, 'triangle', 0.18, 120);
    },
    bounce() {
      tone(90, 0.06, 'sine', 0.16, 60);
    },
    whistle(blasts) {
      for (let i = 0; i < blasts; i += 1) {
        const at = i * 0.28;
        setTimeout(() => tone(2350, 0.22, 'square', 0.1), at * 1000);
      }
    },
    goalCheer() {
      noise(2.2, 0.5, 700, 1400);
      noise(1.4, 0.35, 1200, 2400);
      tone(392, 0.5, 'sawtooth', 0.1, 523);
      tone(523, 0.6, 'sawtooth', 0.1, 659);
    },
    crowdOoh() {
      noise(0.9, 0.28, 500, 900);
    },
  };
}
