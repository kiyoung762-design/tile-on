/* 타일ON (TILE ON) — Web Audio BGM (warm jazz-acoustic 8-bar loop) + ceramic tile SFX
   No external audio files · 🎵 BGM / 🔊 SFX individually toggled. */
(function (root) {
  'use strict';

  const BGM_KEY = 'tileon_bgm_v1';
  const SFX_KEY = 'tileon_sfx_v1';
  function readFlag(k, dflt) { try { const v = localStorage.getItem(k); return v === null ? dflt : v === '1'; } catch (e) { return dflt; } }
  function writeFlag(k, v) { try { localStorage.setItem(k, v ? '1' : '0'); } catch (e) { /* ignore */ } }

  let ctx = null, master = null, bgmBus = null, sfxBus = null, noiseBuf = null;
  let bgmOn = readFlag(BGM_KEY, true), sfxOn = readFlag(SFX_KEY, true);
  let playing = false, schedTimer = null, curStep = 0, curTime = 0;

  const BPM = 82, SWING = 0.63, BEAT = 60 / BPM, TOTAL_STEPS = 64;

  // 8-bar ii–V–I–vi lounge progression (rootless voicings, C major)
  const PROG = [
    { chord: [57, 60, 62, 65], bass: [38, 45] }, // Dm7   D2 → A2
    { chord: [53, 59, 62, 65], bass: [43, 47] }, // G7    G2 → B2
    { chord: [55, 59, 64, 67], bass: [36, 40] }, // Cmaj7 C2 → E2
    { chord: [57, 60, 64, 67], bass: [45, 40] }, // Am7   A2 → E2
    { chord: [60, 62, 65, 69], bass: [38, 45] }, // Dm7
    { chord: [59, 62, 65, 69], bass: [43, 47] }, // G7
    { chord: [55, 59, 62, 64], bass: [40, 43] }, // Em7   E2 → G2
    { chord: [57, 61, 64, 67], bass: [45, 49] }  // A7    A2 → C#3
  ];
  // sparse vibraphone motif: bar → [beatOffset, midi, beats]
  const MELODY = {
    2: [[0.5, 76, 0.5], [1.0, 79, 0.5], [1.5, 76, 0.9]],
    3: [[1.0, 72, 0.5], [2.0, 74, 0.5], [2.5, 76, 1.0]],
    6: [[0.5, 79, 0.5], [1.0, 76, 0.5], [2.0, 74, 0.9]],
    7: [[0.5, 73, 0.5], [1.5, 76, 0.5], [2.5, 69, 1.2]]
  };

  function mtof(m) { return 440 * Math.pow(2, (m - 69) / 12); }

  function ensureCtx() {
    if (ctx) return ctx;
    const AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) return null;
    try {
      ctx = new AC();
      master = ctx.createGain(); master.gain.value = 0.9; master.connect(ctx.destination);
      bgmBus = ctx.createGain(); bgmBus.gain.value = bgmOn ? 0.55 : 0; bgmBus.connect(master);
      sfxBus = ctx.createGain(); sfxBus.gain.value = sfxOn ? 0.9 : 0; sfxBus.connect(master);
      const len = Math.floor(ctx.sampleRate * 1.5);
      noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    } catch (e) { ctx = null; }
    return ctx;
  }

  /* ---------------- instruments ---------------- */
  function epiano(t, midi, dur, vol) {
    const f = mtof(midi);
    const o1 = ctx.createOscillator(); o1.type = 'sine'; o1.frequency.value = f;
    const o2 = ctx.createOscillator(); o2.type = 'triangle'; o2.frequency.value = f * 2.002;
    const g2 = ctx.createGain(); g2.gain.value = 0.10;
    const g = ctx.createGain();
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1650; lp.Q.value = 0.4;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.015);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0003, vol * 0.34), t + Math.min(0.45, dur * 0.55));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o1.connect(g); o2.connect(g2); g2.connect(g); g.connect(lp); lp.connect(bgmBus);
    o1.start(t); o2.start(t); o1.stop(t + dur + 0.06); o2.stop(t + dur + 0.06);
  }
  function strum(t, notes, dur, vol) {
    for (let i = 0; i < notes.length; i++) epiano(t + i * 0.02, notes[i], dur, vol);
  }
  function bassNote(t, midi, dur, vol) {
    const f = mtof(midi);
    const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = f;
    const o2 = ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = f;
    const g = ctx.createGain();
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.022);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0004, vol * 0.42), t + Math.min(0.42, dur * 0.5));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); o2.connect(g); g.connect(lp); lp.connect(bgmBus);
    o.start(t); o2.start(t); o.stop(t + dur + 0.06); o2.stop(t + dur + 0.06);
  }
  function noiseHit(t, dur, type, freq, q, vol, bus) {
    if (!noiseBuf) return;
    const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(bus || bgmBus);
    src.start(t, Math.random() * 1.1); src.stop(t + dur + 0.04);
  }
  function kick(t, vol) {
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(115, t); o.frequency.exponentialRampToValueAtTime(44, t + 0.11);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    o.connect(g); g.connect(bgmBus); o.start(t); o.stop(t + 0.22);
  }
  function brush(t, vol) { noiseHit(t, 0.17, 'bandpass', 1900, 0.7, vol, bgmBus); }
  function shaker(t, vol) { noiseHit(t, 0.05, 'highpass', 6400, 0.5, vol, bgmBus); }
  function vibes(t, midi, dur, vol) {
    const f = mtof(midi);
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f;
    const o2 = ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = f * 3.0;
    const g2 = ctx.createGain(); g2.gain.value = 0.08;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.38);
    const trem = ctx.createGain(); trem.gain.value = 0.84;
    const lfo = ctx.createOscillator(); lfo.type = 'sine'; lfo.frequency.value = 5.2;
    const lg = ctx.createGain(); lg.gain.value = 0.16;
    lfo.connect(lg); lg.connect(trem.gain);
    o.connect(g); o2.connect(g2); g2.connect(g); g.connect(trem); trem.connect(bgmBus);
    o.start(t); o2.start(t); lfo.start(t);
    const end = t + dur + 0.48;
    o.stop(end); o2.stop(end); lfo.stop(end);
  }

  function scheduleStep(step, time) {
    const bar = Math.floor(step / 8);
    const within = step % 8;
    const p = PROG[bar];
    if (within === 0) { bassNote(time, p.bass[0], BEAT * 1.9, 0.34); kick(time, 0.2); strum(time, p.chord, BEAT * 1.6, 0.082); }
    if (within === 4) { bassNote(time, p.bass[1], BEAT * 1.35, 0.25); kick(time, 0.13); strum(time, p.chord.slice(1), BEAT * 1.1, 0.058); }
    if (within === 2 || within === 6) brush(time, 0.095);
    if (within % 2 === 0) shaker(time, 0.042); else shaker(time, 0.026);
    const mel = MELODY[bar];
    if (mel) {
      for (let i = 0; i < mel.length; i++) {
        if (Math.round(mel[i][0] * 2) === within) vibes(time, mel[i][1], mel[i][2] * BEAT, 0.072);
      }
    }
  }

  function scheduleAhead() {
    if (!ctx || !playing) return;
    try {
      while (curTime < ctx.currentTime + 0.32) {
        scheduleStep(curStep, curTime);
        const isOff = curStep % 2 === 1;
        curTime += (isOff ? (1 - SWING) : SWING) * BEAT;
        curStep = (curStep + 1) % TOTAL_STEPS;
      }
    } catch (e) { /* ignore scheduling hiccup */ }
  }

  function startBgm() {
    if (!ctx || playing || !bgmOn) return;
    if (ctx.state === 'suspended') { try { ctx.resume(); } catch (e) { /* ignore */ } }
    playing = true;
    curStep = 0;
    curTime = ctx.currentTime + 0.18;
    if (schedTimer) clearInterval(schedTimer);
    schedTimer = setInterval(scheduleAhead, 70);
    scheduleAhead();
  }
  function stopBgm() {
    playing = false;
    if (schedTimer) { clearInterval(schedTimer); schedTimer = null; }
  }

  /* ---------------- SFX ---------------- */
  function tone(t, type, f0, f1, dur, vol, bus) {
    const o = ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(Math.max(20, f0), t);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(bus || sfxBus);
    o.start(t); o.stop(t + dur + 0.05);
  }
  function bell(t, midi, dur, vol) {
    const f = mtof(midi);
    tone(t, 'sine', f, f, dur, vol);
    tone(t, 'sine', f * 2.76, f * 2.76, dur * 0.5, vol * 0.16);
    tone(t, 'sine', f * 5.4, f * 5.4, dur * 0.25, vol * 0.05);
  }

  function playSfx(name, t) {
    switch (name) {
      case 'place': // 찰칵! ceramic tile lands
        noiseHit(t, 0.05, 'bandpass', 3400, 1.4, 0.48, sfxBus);
        tone(t, 'sine', 1500, 850, 0.05, 0.2);
        tone(t, 'sine', 190, 140, 0.08, 0.3);
        noiseHit(t + 0.026, 0.032, 'bandpass', 2500, 1.2, 0.26, sfxBus);
        break;
      case 'pick': // 탁 — lifting a tile
        noiseHit(t, 0.045, 'lowpass', 1500, 0.8, 0.28, sfxBus);
        tone(t, 'sine', 620, 480, 0.05, 0.15);
        break;
      case 'select':
        tone(t, 'sine', 1100, 900, 0.035, 0.09);
        break;
      case 'move':
        noiseHit(t, 0.1, 'bandpass', 1200, 0.9, 0.2, sfxBus);
        break;
      case 'sort':
        for (let i = 0; i < 3; i++) noiseHit(t + i * 0.045, 0.03, 'bandpass', 2300 + i * 350, 1.3, 0.24, sfxBus);
        break;
      case 'error':
        tone(t, 'sawtooth', 175, 125, 0.13, 0.1);
        tone(t + 0.13, 'sawtooth', 145, 100, 0.17, 0.09);
        break;
      case 'chime':
        bell(t, 76, 0.55, 0.14); bell(t + 0.08, 79, 0.55, 0.14); bell(t + 0.16, 83, 0.7, 0.16);
        break;
      case 'joker':
        bell(t, 84, 0.32, 0.1); bell(t + 0.05, 88, 0.32, 0.1); bell(t + 0.1, 91, 0.34, 0.1); bell(t + 0.15, 96, 0.5, 0.12);
        noiseHit(t, 0.24, 'highpass', 7000, 0.5, 0.08, sfxBus);
        break;
      case 'turn':
        bell(t, 81, 0.4, 0.12); bell(t + 0.12, 88, 0.55, 0.13);
        break;
      case 'win': {
        const seq = [72, 76, 79, 84, 88, 91, 96];
        for (let i = 0; i < seq.length; i++) bell(t + i * 0.085, seq[i], 0.6, 0.14);
        const ct = t + seq.length * 0.085 + 0.05;
        [72, 76, 79, 84].forEach(function (m, i) { bell(ct + i * 0.015, m, 1.2, 0.11); });
        break;
      }
      case 'lose':
        bell(t, 69, 0.45, 0.12); bell(t + 0.18, 64, 0.45, 0.11); bell(t + 0.36, 60, 0.8, 0.11);
        break;
      case 'tick':
        tone(t, 'sine', 920, 900, 0.035, 0.13);
        noiseHit(t, 0.02, 'bandpass', 2000, 1.5, 0.16, sfxBus);
        break;
      case 'draw':
        noiseHit(t, 0.1, 'bandpass', 700, 0.8, 0.2, sfxBus);
        tone(t + 0.07, 'sine', 520, 460, 0.05, 0.1);
        break;
      case 'open':
        bell(t, 79, 0.4, 0.11); bell(t + 0.09, 84, 0.55, 0.12);
        break;
      default:
        break;
    }
  }

  function sfx(name) {
    if (!sfxOn || !ctx) return;
    try {
      if (ctx.state === 'suspended') ctx.resume();
      playSfx(name, ctx.currentTime + 0.008);
    } catch (e) { /* ignore */ }
  }

  function unlock() {
    if (!ensureCtx()) return false;
    try { if (ctx.state === 'suspended') ctx.resume(); } catch (e) { /* ignore */ }
    if (bgmOn && !playing) startBgm();
    return true;
  }

  function setBgm(on) {
    bgmOn = !!on;
    writeFlag(BGM_KEY, bgmOn);
    if (bgmBus) bgmBus.gain.value = bgmOn ? 0.55 : 0;
    if (bgmOn) { if (ctx) startBgm(); } else stopBgm();
    return bgmOn;
  }
  function setSfx(on) {
    sfxOn = !!on;
    writeFlag(SFX_KEY, sfxOn);
    if (sfxBus) sfxBus.gain.value = sfxOn ? 0.9 : 0;
    return sfxOn;
  }

  // pause audio while the tab is hidden
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', function () {
      if (!ctx) return;
      try {
        if (document.hidden) { if (ctx.state === 'running') ctx.suspend(); }
        else if (bgmOn) { ctx.resume().then(function () { if (!playing) startBgm(); }); }
      } catch (e) { /* ignore */ }
    });
  }

  root.TileOnAudio = {
    unlock: unlock, sfx: sfx, setBgm: setBgm, setSfx: setSfx,
    bgmOn: function () { return bgmOn; }, sfxOn: function () { return sfxOn; },
    isPlaying: function () { return playing; },
    ctxState: function () { return ctx ? ctx.state : 'none'; }
  };
})(typeof window !== 'undefined' ? window : globalThis);
