/* BLOCK : FIRE — Web Audio synthesized SFX + BGM (no external audio files) */

const NOTE = { C:0, Cs:1, D:2, Ds:3, E:4, F:5, Fs:6, G:7, Gs:8, A:9, As:10, B:11 };
function hz(note, octave){
  const semi = NOTE[note] + (octave - 4) * 12;
  return 440 * Math.pow(2, (semi - 9) / 12);
}

export class AudioEngine {
  constructor(){
    this.ctx = null;
    this.ready = false;
    this.master = null; this.bgmGain = null; this.sfxGain = null;
    this.vol = { master:0.8, bgm:0.45, sfx:0.8 };
    this.bgm = null;
    this.bgmKind = null;
    this.noiseBuf = null;
    this.voices = 0;
    this.muted = false;
  }

  init(){
    if(this.ctx) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if(!AC) return false;
    try{ this.ctx = new AC(); }catch(e){ return false; }
    this.master = this.ctx.createGain();
    this.bgmGain = this.ctx.createGain();
    this.sfxGain = this.ctx.createGain();
    this.bgmGain.connect(this.master);
    this.sfxGain.connect(this.master);
    this.master.connect(this.ctx.destination);
    this.applyVolumes();
    const len = Math.floor(this.ctx.sampleRate * 1.2);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for(let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noiseBuf = buf;
    this.ready = true;
    return true;
  }

  resume(){
    if(!this.ctx) this.init();
    if(this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  }

  setVolumes(v){
    Object.assign(this.vol, v);
    this.applyVolumes();
  }
  applyVolumes(){
    if(!this.master) return;
    const m = this.muted ? 0 : this.vol.master;
    this.master.gain.value = m;
    this.bgmGain.gain.value = this.vol.bgm * 0.5;
    this.sfxGain.gain.value = this.vol.sfx;
  }

  /* ---------- primitives ---------- */
  now(){ return this.ctx ? this.ctx.currentTime : 0; }

  _env(gain, t, a, d, peak){
    gain.gain.cancelScheduledValues(t);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  }

  _noise(t, dur, freq, q, peak, type){
    if(!this.ready) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.playbackRate.value = 1;
    const f = this.ctx.createBiquadFilter();
    f.type = type || 'bandpass';
    f.frequency.value = freq;
    f.Q.value = q || 1;
    const g = this.ctx.createGain();
    this._env(g, t, 0.004, dur, peak);
    src.connect(f); f.connect(g); g.connect(this.sfxGain);
    src.start(t); src.stop(t + dur + 0.05);
  }

  _tone(freq, t, dur, peak, type, slideTo){
    if(!this.ready) return;
    const o = this.ctx.createOscillator();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t);
    if(slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
    const g = this.ctx.createGain();
    this._env(g, t, 0.006, dur, peak);
    o.connect(g); g.connect(this.sfxGain);
    o.start(t); o.stop(t + dur + 0.06);
  }

  /* ---------- named SFX ---------- */
  sfx(name, opts){
    if(!this.ready) return;
    opts = opts || {};
    const t = this.now() + (opts.delay || 0);
    const pan = 0;
    switch(name){
      case 'click':
        this._tone(760, t, 0.05, 0.12, 'square');
        break;
      case 'back':
        this._tone(420, t, 0.06, 0.1, 'square');
        break;
      case 'shoot_pistol':
        this._noise(t, 0.1, 1500, 0.9, 0.4);
        this._tone(150, t, 0.1, 0.28, 'triangle', 70);
        break;
      case 'shoot_rifle':
        this._noise(t, 0.13, 2100, 0.8, 0.45);
        this._tone(120, t, 0.12, 0.3, 'square', 55);
        break;
      case 'shoot_smg':
        this._noise(t, 0.07, 2600, 1.1, 0.3);
        this._tone(180, t, 0.06, 0.18, 'square', 90);
        break;
      case 'shoot_shotgun':
        this._noise(t, 0.24, 900, 0.7, 0.55);
        this._tone(80, t, 0.2, 0.4, 'sawtooth', 40);
        break;
      case 'shoot_sniper':
        this._noise(t, 0.3, 1700, 0.6, 0.5);
        this._tone(95, t, 0.4, 0.35, 'sawtooth', 32);
        break;
      case 'shoot_melee':
        this._noise(t, 0.13, 420, 0.5, 0.3, 'lowpass');
        break;
      case 'dry':
        this._tone(300, t, 0.04, 0.14, 'square', 220);
        this._tone(200, t + 0.06, 0.04, 0.1, 'square');
        break;
      case 'reload_out':
        this._noise(t, 0.06, 900, 2, 0.2);
        this._tone(520, t + 0.02, 0.05, 0.1, 'square');
        break;
      case 'reload_in':
        this._noise(t, 0.07, 600, 2, 0.24);
        this._tone(340, t + 0.05, 0.05, 0.14, 'square');
        break;
      case 'hit':
        this._tone(1250, t, 0.05, 0.16, 'square');
        break;
      case 'hit_kill':
        this._tone(1500, t, 0.06, 0.2, 'square');
        this._tone(1900, t + 0.06, 0.08, 0.14, 'square');
        break;
      case 'hurt':
        this._noise(t, 0.16, 260, 0.8, 0.3, 'lowpass');
        this._tone(110, t, 0.14, 0.2, 'triangle', 60);
        break;
      case 'jump':
        this._tone(300, t, 0.1, 0.1, 'sine', 480);
        break;
      case 'land':
        this._noise(t, 0.1, 220, 0.7, 0.18, 'lowpass');
        break;
      case 'step':
        this._noise(t, 0.05, 320, 0.9, 0.07, 'lowpass');
        break;
      case 'grenade':
        this._noise(t, 0.4, 380, 0.5, 0.5, 'lowpass');
        this._tone(70, t, 0.4, 0.35, 'sawtooth', 30);
        break;
      case 'zombie':
        this._tone(72, t, 0.5, 0.22, 'sawtooth', 46);
        this._noise(t, 0.4, 320, 0.7, 0.14, 'lowpass');
        break;
      case 'win':
        [0, 4, 7, 12].forEach((s, i) => this._tone(330 * Math.pow(2, s/12), t + i*0.13, 0.34, 0.2, 'triangle'));
        break;
      case 'lose':
        [0, -3, -7].forEach((s, i) => this._tone(300 * Math.pow(2, s/12), t + i*0.16, 0.42, 0.18, 'triangle'));
        break;
      case 'levelup':
        [0, 7, 12, 19].forEach((s, i) => this._tone(392 * Math.pow(2, s/12), t + i*0.09, 0.3, 0.18, 'square'));
        break;
      case 'coin':
        this._tone(1180, t, 0.06, 0.12, 'square');
        this._tone(1560, t + 0.06, 0.1, 0.1, 'square');
        break;
      case 'spawn':
        this._tone(520, t, 0.18, 0.12, 'sine', 880);
        break;
      case 'banner':
        this._tone(196, t, 0.24, 0.18, 'triangle');
        this._tone(294, t + 0.12, 0.3, 0.16, 'triangle');
        break;
      default:
        this._tone(600, t, 0.05, 0.08, 'square');
    }
  }

  /* ---------- BGM ---------- */
  startBgm(kind){
    if(!this.ready) return;
    if(this.bgmKind === kind) return;
    this.stopBgm();
    this.bgmKind = kind;
    const ctx = this.ctx;
    const bus = ctx.createGain();
    bus.gain.value = 0.0001;
    bus.gain.exponentialRampToValueAtTime(1, ctx.currentTime + 1.2);
    bus.connect(this.bgmGain);
    this.bgm = { bus, timers:[], stopped:false };
    const self = this;
    if(kind === 'lobby') this._lobbyLoop();
    else if(kind === 'combat') this._combatLoop();
    else if(kind === 'menu') this._menuLoop();
  }

  stopBgm(){
    if(!this.bgm) return;
    const b = this.bgm;
    b.stopped = true;
    try{
      b.bus.gain.cancelScheduledValues(this.ctx.currentTime);
      b.bus.gain.exponentialRampToValueAtTime(0.0001, this.ctx.currentTime + 0.4);
    }catch(e){}
    const bus = b.bus;
    setTimeout(() => { try{ bus.disconnect(); }catch(e){} }, 600);
    for(const tm of b.timers){ clearTimeout(tm); clearInterval(tm); }
    this.bgm = null; this.bgmKind = null;
  }

  _noteAt(bus, freq, t, dur, peak, type){
    if(!this.ctx || !bus) return;
    const o = this.ctx.createOscillator();
    o.type = type || 'triangle';
    o.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(bus);
    o.start(t); o.stop(t + dur + 0.05);
  }

  _lobbyLoop(){
    const self = this;
    const chords = [
      ['A', 2, ['A','C','E']], ['F', 2, ['F','A','C']],
      ['C', 3, ['C','E','G']], ['G', 2, ['G','B','D']]
    ];
    let step = 0;
    const playBar = () => {
      if(!self.bgm || self.bgm.stopped) return;
      const t = self.ctx.currentTime + 0.05;
      const bar = chords[step % chords.length];
      const rootHz = hz(bar[0], bar[1]);
      // pad
      for(const n of bar[2]){
        self._noteAt(self.bgm.bus, hz(n, 3), t, 2.6, 0.05, 'sine');
      }
      // bass
      self._noteAt(self.bgm.bus, rootHz / 2, t, 1.4, 0.09, 'triangle');
      // arpeggio
      const arp = [0, 1, 2, 1, 2, 0, 1, 2];
      for(let i = 0; i < 8; i++){
        const f = hz(bar[2][arp[i]], 4) * 2;
        self._noteAt(self.bgm.bus, f, t + i * 0.3, 0.28, 0.028, 'square');
      }
      step++;
      self.bgm.timers.push(setTimeout(playBar, 2400));
    };
    playBar();
  }

  _menuLoop(){
    const self = this;
    const seq = ['A','E','G','C','A','E','D','E'];
    let i = 0;
    const tick = () => {
      if(!self.bgm || self.bgm.stopped) return;
      const t = self.ctx.currentTime + 0.02;
      self._noteAt(self.bgm.bus, hz(seq[i % seq.length], 3), t, 0.9, 0.045, 'sine');
      if(i % 4 === 0) self._noteAt(self.bgm.bus, hz(seq[i % seq.length], 2), t, 1.6, 0.05, 'triangle');
      i++;
      self.bgm.timers.push(setTimeout(tick, 420));
    };
    tick();
  }

  _combatLoop(){
    const self = this;
    let step = 0;
    const roots = [55, 55, 61.7, 49];
    const tick = () => {
      if(!self.bgm || self.bgm.stopped) return;
      const t = self.ctx.currentTime + 0.02;
      const r = roots[Math.floor(step / 4) % roots.length];
      self._noteAt(self.bgm.bus, r, t, 0.34, 0.12, 'sawtooth');
      if(step % 4 === 0) self._noteAt(self.bgm.bus, r * 2, t, 0.5, 0.05, 'triangle');
      if(step % 8 === 4) self._noteAt(self.bgm.bus, hz('A', 4), t, 0.3, 0.03, 'sine');
      step++;
      self.bgm.timers.push(setTimeout(tick, 300));
    };
    tick();
  }

  ambience(kind){
    // subtle map ambience layer: wind / sea / neon hum
    if(!this.ready) return;
    this.stopAmbience();
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf; src.loop = true;
    const f = ctx.createBiquadFilter();
    const g = ctx.createGain();
    let freq = 500, q = 0.6, peak = 0.05;
    if(kind === 'tide'){ freq = 420; peak = 0.06; }
    else if(kind === 'factory'){ freq = 220; peak = 0.045; }
    else if(kind === 'neon'){ freq = 800; peak = 0.03; }
    else if(kind === 'frozen'){ freq = 1200; peak = 0.07; }
    else if(kind === 'temple'){ freq = 600; peak = 0.05; }
    else if(kind === 'desert'){ freq = 340; peak = 0.05; }
    f.type = 'lowpass'; f.frequency.value = freq; f.Q.value = q;
    g.gain.value = peak;
    src.connect(f); f.connect(g); g.connect(this.bgmGain);
    src.start();
    this.amb = { src, g };
  }
  stopAmbience(){
    if(!this.amb) return;
    try{ this.amb.g.gain.value = 0; this.amb.src.stop(this.ctx.currentTime + 0.2); }catch(e){}
    this.amb = null;
  }
}
