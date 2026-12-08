/* Web Audio API Sound Engine — zero external files, instant playback */
window.VegasSound = (() => {
  let ctx = null;
  let muted = localStorage.getItem('vegas.muted') === 'true';

  function getCtx() {
    if (muted) return null;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!ctx) ctx = new AC();
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }

  function unlock() {
    const c = getCtx();
    if (!c) return;
    try {
      const b = c.createBuffer(1, 1, 22050);
      const s = c.createBufferSource();
      s.buffer = b;
      s.connect(c.destination);
      s.start(0);
    } catch { /* ignore */ }
  }

  ['pointerdown', 'touchstart', 'keydown'].forEach((ev) => {
    window.addEventListener(ev, unlock, { once: true, passive: true });
  });

  function isMuted() {
    return muted;
  }

  function toggleMute() {
    muted = !muted;
    localStorage.setItem('vegas.muted', String(muted));
    return muted;
  }

  function playCardSlap() {
    const c = getCtx();
    if (!c) return;
    try {
      const t = c.currentTime;
      // Crisp snap
      const snapLen = Math.floor(c.sampleRate * 0.03);
      const snapBuf = c.createBuffer(1, snapLen, c.sampleRate);
      const sd = snapBuf.getChannelData(0);
      for (let i = 0; i < snapLen; i++) {
        sd[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / snapLen, 2.2);
      }
      const snap = c.createBufferSource();
      snap.buffer = snapBuf;
      const hp = c.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(2400, t);
      const sg = c.createGain();
      sg.gain.setValueAtTime(0.45, t);
      sg.gain.exponentialRampToValueAtTime(0.001, t + 0.03);
      snap.connect(hp);
      hp.connect(sg);
      sg.connect(c.destination);
      snap.start(t);
      snap.stop(t + 0.03);

      // Warm thump
      const osc = c.createOscillator();
      const og = c.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(165, t);
      osc.frequency.exponentialRampToValueAtTime(52, t + 0.075);
      og.gain.setValueAtTime(0.24, t);
      og.gain.exponentialRampToValueAtTime(0.001, t + 0.085);
      osc.connect(og);
      og.connect(c.destination);
      osc.start(t);
      osc.stop(t + 0.09);
    } catch { /* ignore */ }
  }

  function playDraw() {
    const c = getCtx();
    if (!c) return;
    try {
      const t = c.currentTime;
      const len = Math.floor(c.sampleRate * 0.06);
      const buf = c.createBuffer(1, len, c.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        d[i] = (Math.random() * 2 - 1) * Math.sin((i / len) * Math.PI);
      }
      const src = c.createBufferSource();
      src.buffer = buf;
      const bp = c.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1500, t);
      bp.frequency.exponentialRampToValueAtTime(3200, t + 0.06);
      const g = c.createGain();
      g.gain.setValueAtTime(0.22, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
      src.connect(bp);
      bp.connect(g);
      g.connect(c.destination);
      src.start(t);
      src.stop(t + 0.065);
    } catch { /* ignore */ }
  }

  function playStackImpact(mega = false, ultra = false) {
    const c = getCtx();
    if (!c) return;
    try {
      const t = c.currentTime;
      // Punchy bass boom for mega/ultra combos (+6, +10, +20+)
      if (mega || ultra) {
        const sub = c.createOscillator();
        const sg = c.createGain();
        sub.type = 'sine';
        sub.frequency.setValueAtTime(ultra ? 150 : 120, t);
        sub.frequency.exponentialRampToValueAtTime(36, t + (ultra ? 0.35 : 0.24));
        sg.gain.setValueAtTime(ultra ? 0.42 : 0.32, t);
        sg.gain.exponentialRampToValueAtTime(0.001, t + (ultra ? 0.38 : 0.26));
        sub.connect(sg);
        sg.connect(c.destination);
        sub.start(t);
        sub.stop(t + 0.4);
      }

      const freqs = ultra
        ? [261.6, 329.6, 392, 523.25, 659.25, 784]
        : mega
          ? [220, 330, 440, 660]
          : [260, 390, 520];
      freqs.forEach((f, idx) => {
        const osc = c.createOscillator();
        const g = c.createGain();
        osc.type = ultra ? 'sawtooth' : mega ? 'triangle' : 'sine';
        const start = t + idx * 0.045;
        osc.frequency.setValueAtTime(f, start);
        osc.frequency.exponentialRampToValueAtTime(f * 1.18, start + 0.16);
        g.gain.setValueAtTime(ultra ? 0.14 : mega ? 0.18 : 0.16, start);
        g.gain.exponentialRampToValueAtTime(0.001, start + 0.22);
        osc.connect(g);
        g.connect(c.destination);
        osc.start(start);
        osc.stop(start + 0.24);
      });
    } catch { /* ignore */ }
  }

  function playUnoShout() {
    const c = getCtx();
    if (!c) return;
    try {
      const t = c.currentTime;
      [587.33, 880, 1174.66].forEach((freq, i) => {
        const osc = c.createOscillator();
        const g = c.createGain();
        osc.type = 'sine';
        const st = t + i * 0.07;
        osc.frequency.setValueAtTime(freq, st);
        g.gain.setValueAtTime(0.22, st);
        g.gain.exponentialRampToValueAtTime(0.001, st + 0.26);
        osc.connect(g);
        g.connect(c.destination);
        osc.start(st);
        osc.stop(st + 0.28);
      });
    } catch { /* ignore */ }
  }

  function playSpecial() {
    const c = getCtx();
    if (!c) return;
    try {
      const t = c.currentTime;
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(420, t);
      osc.frequency.exponentialRampToValueAtTime(760, t + 0.12);
      g.gain.setValueAtTime(0.18, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      osc.connect(g);
      g.connect(c.destination);
      osc.start(t);
      osc.stop(t + 0.18);
    } catch { /* ignore */ }
  }

  function playWin() {
    const c = getCtx();
    if (!c) return;
    try {
      const t = c.currentTime;
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((f, i) => {
        const osc = c.createOscillator();
        const g = c.createGain();
        osc.type = 'triangle';
        const st = t + i * 0.09;
        osc.frequency.setValueAtTime(f, st);
        g.gain.setValueAtTime(0.22, st);
        g.gain.exponentialRampToValueAtTime(0.001, st + 0.4);
        osc.connect(g);
        g.connect(c.destination);
        osc.start(st);
        osc.stop(st + 0.42);
      });
    } catch { /* ignore */ }
  }

  return {
    isMuted,
    toggleMute,
    playCardSlap,
    playDraw,
    playStackImpact,
    playUnoShout,
    playSpecial,
    playWin,
  };
})();
