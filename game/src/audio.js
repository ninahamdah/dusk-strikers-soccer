// Small synthesised sounds (WebAudio, no audio files): a kick thump, the
// referee's whistle, a goal cheer and a UI click. Everything is guarded, so
// a browser without audio still plays the game silently.

export function createAudio() {
  let context = null;
  let muted = false;

  function ensure() {
    if (context) return context;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return null;
      context = new AudioContext();
    } catch {
      return null;
    }
    return context;
  }

  function tone(freqStart, freqEnd, seconds, type, gainValue, when = 0) {
    const ctx = ensure();
    if (!ctx || muted) return;
    try {
      const t0 = ctx.currentTime + when;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freqStart, t0);
      osc.frequency.exponentialRampToValueAtTime(Math.max(1, freqEnd), t0 + seconds);
      gain.gain.setValueAtTime(gainValue, t0);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + seconds);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + seconds + 0.02);
    } catch {
      // Sound is garnish; never let it break the game.
    }
  }

  function noise(seconds, gainValue, filterFreq) {
    const ctx = ensure();
    if (!ctx || muted) return;
    try {
      const t0 = ctx.currentTime;
      const length = Math.floor(ctx.sampleRate * seconds);
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = filterFreq;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(gainValue, t0);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + seconds);
      source.connect(filter).connect(gain).connect(ctx.destination);
      source.start(t0);
    } catch {
      // Sound is garnish; never let it break the game.
    }
  }

  return {
    unlock() {
      const ctx = ensure();
      if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
    },
    kick() {
      tone(140, 55, 0.12, 'sine', 0.5);
    },
    whistle(long) {
      tone(2100, 2300, 0.18, 'square', 0.12);
      tone(2100, 2300, 0.18, 'square', 0.12, 0.22);
      if (long) tone(2100, 2300, 0.5, 'square', 0.12, 0.46);
    },
    goal() {
      noise(1.4, 0.35, 900);
      tone(523, 784, 0.5, 'triangle', 0.2, 0.05);
    },
    click() {
      tone(660, 660, 0.06, 'sine', 0.18);
    },
    toggleMute() {
      muted = !muted;
      return muted;
    },
    isMuted() {
      return muted;
    },
  };
}
