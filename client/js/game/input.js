/* BLOCK : FIRE — PC keyboard/mouse + mobile multitouch input (per pointerId) */

export class Input {
  constructor(canvas, settings, isTouch){
    this.canvas = canvas;
    this.settings = settings;
    this.isTouch = isTouch;
    this.keys = {};
    this.lookX = 0; this.lookY = 0;
    this.joy = { x:0, y:0 };
    this.buttons = { fire:false, ads:false, run:false, crouch:false };
    this.firing = false;
    this.locked = false;
    this.callbacks = {};
    this.joyPointer = null;
    this.lookPointer = null;
    this.btnPointers = new Map();
    this.touchConsume = true;
    this.gyroEnabled = false;
    this.gyro = { x:0, y:0 };
    this.bindPC();
    this.bindTouch();
  }

  on(name, fn){ this.callbacks[name] = fn; }
  emit(name, arg){ if(this.callbacks[name]) this.callbacks[name](arg); }

  get move(){
    const k = this.keys;
    let fwd = 0, right = 0;
    if(k['KeyW'] || k['ArrowUp']) fwd += 1;
    if(k['KeyS'] || k['ArrowDown']) fwd -= 1;
    if(k['KeyD'] || k['ArrowRight']) right += 1;
    if(k['KeyA'] || k['ArrowLeft']) right -= 1;
    if(Math.abs(this.joy.x) > 0.04 || Math.abs(this.joy.y) > 0.04){
      fwd += -this.joy.y;
      right += this.joy.x;
    }
    return { fwd:Math.max(-1, Math.min(1, fwd)), right:Math.max(-1, Math.min(1, right)) };
  }
  get run(){ return !!(this.keys['ShiftLeft'] || this.keys['ShiftRight'] || this.buttons.run); }
  get crouch(){ return !!(this.keys['ControlLeft'] || this.keys['ControlRight'] || this.keys['KeyC'] || this.buttons.crouch); }
  get jumping(){ return !!this.keys['Space']; }
  get ads(){ return !!(this.firing === 'ads' || this.buttons.ads || this.adsHeld); }

  takeLook(){
    const x = this.lookX, y = this.lookY;
    this.lookX = 0; this.lookY = 0;
    return { x, y };
  }

  /* ---------------- PC ---------------- */
  bindPC(){
    this.onKeyDown = e => {
      if(e.code === 'Tab'){ e.preventDefault(); this.emit('scoreboard', true); return; }
      if(e.code === 'Escape'){ this.emit('pause'); return; }
      if(e.repeat) return;
      this.keys[e.code] = true;
      if(e.code === 'KeyR') this.emit('reload');
      if(e.code === 'Digit1') this.emit('slot', 0);
      if(e.code === 'Digit2') this.emit('slot', 1);
      if(e.code === 'Digit3') this.emit('slot', 2);
      if(e.code === 'Space') e.preventDefault();
      if(e.code === 'KeyQ') this.emit('slot', -1);
    };
    this.onKeyUp = e => {
      this.keys[e.code] = false;
      if(e.code === 'Tab') this.emit('scoreboard', false);
    };
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);

    this.onMouseMove = e => {
      if(!this.locked) return;
      const s = (this.settings.sens / 100) * 0.0022 * (this.ads ? (this.settings.adsSens / 100) : 1);
      this.lookX += (e.movementX || 0) * s;
      this.lookY += (e.movementY || 0) * s;
    };
    document.addEventListener('mousemove', this.onMouseMove);

    this.onMouseDown = e => {
      if(!this.locked && !this.isTouch){
        // clicking the canvas locks the pointer (and starts firing once locked)
        this.requestLock();
        return;
      }
      if(e.button === 0){ this.firing = true; this.emit('fireStart'); }
      if(e.button === 2){ this.adsHeld = true; this.emit('ads', true); }
    };
    this.onMouseUp = e => {
      if(e.button === 0){ this.firing = false; this.emit('fireEnd'); }
      if(e.button === 2){ this.adsHeld = false; this.emit('ads', false); }
    };
    this.canvas.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    this.onPointerLockChange = () => {
      this.locked = document.pointerLockElement === this.canvas;
      if(this.onLockChange) this.onLockChange(this.locked);
    };
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    this.onContext = e => e.preventDefault();
    this.canvas.addEventListener('contextmenu', this.onContext);
  }

  requestLock(){
    if(this.isTouch) return;
    try{
      const p = this.canvas.requestPointerLock();
      if(p && p.catch) p.catch(() => {});
    }catch(e){}
  }
  releaseLock(){
    try{ if(document.pointerLockElement) document.exitPointerLock(); }catch(e){}
  }

  /* ---------------- mobile ---------------- */
  bindTouch(){
    const layer = document.getElementById('touch-layer');
    if(!layer) return;
    const joy = document.getElementById('t-joy');
    const knob = document.getElementById('t-joy-knob');
    this.joyEl = joy; this.knobEl = knob;

    const btnMap = {
      't-fire':'fire', 't-ads':'ads', 't-run':'run', 't-crouch':'crouch',
      't-reload':'reload', 't-jump':'jump', 't-swap':'swap', 't-score':'score'
    };

    const setJoy = (x, y) => {
      this.joy.x = x; this.joy.y = y;
      if(knob) knob.style.transform = `translate(calc(-50% + ${x * 38}px), calc(-50% + ${y * 38}px))`;
    };

    const onDown = e => {
      const target = e.target.closest ? e.target.closest('.t-btn') : null;
      if(target && btnMap[target.id]){
        e.preventDefault();
        const role = btnMap[target.id];
        this.btnPointers.set(e.pointerId, { el:target, role });
        target.classList.add('pressed');
        switch(role){
          case 'fire': this.firing = true; this.emit('fireStart'); break;
          case 'ads': this.buttons.ads = true; break;
          case 'run': this.buttons.run = true; break;
          case 'crouch': this.buttons.crouch = true; break;
          case 'reload': this.emit('reload'); break;
          case 'jump': this.keys['Space'] = true; setTimeout(() => { this.keys['Space'] = false; }, 120); break;
          case 'swap': this.emit('slot', -1); break;
          case 'score': this.emit('scoreboard', true); break;
        }
        return;
      }
      const rect = joy.getBoundingClientRect();
      const inJoy = e.clientX >= rect.left - 12 && e.clientX <= rect.right + 12 &&
                    e.clientY >= rect.top - 12 && e.clientY <= rect.bottom + 12;
      if(inJoy && this.joyPointer === null){
        e.preventDefault();
        this.joyPointer = e.pointerId;
        this.joyRect = rect;
        const cx = rect.left + rect.width/2, cy = rect.top + rect.height/2;
        let nx = (e.clientX - cx) / (rect.width/2), ny = (e.clientY - cy) / (rect.height/2);
        const l = Math.hypot(nx, ny);
        if(l > 1){ nx /= l; ny /= l; }
        setJoy(nx, ny);
        return;
      }
      // otherwise: look drag
      if(this.lookPointer === null){
        e.preventDefault();
        this.lookPointer = e.pointerId;
        this.lookLast = { x:e.clientX, y:e.clientY };
      }
    };

    const onMove = e => {
      if(e.pointerId === this.joyPointer){
        e.preventDefault();
        const rect = this.joyRect || joy.getBoundingClientRect();
        const cx = rect.left + rect.width/2, cy = rect.top + rect.height/2;
        let nx = (e.clientX - cx) / (rect.width/2), ny = (e.clientY - cy) / (rect.height/2);
        const l = Math.hypot(nx, ny);
        if(l > 1){ nx /= l; ny /= l; }
        setJoy(nx, ny);
        return;
      }
      if(e.pointerId === this.lookPointer){
        e.preventDefault();
        const dx = e.clientX - this.lookLast.x;
        const dy = e.clientY - this.lookLast.y;
        this.lookLast = { x:e.clientX, y:e.clientY };
        const s = (this.settings.touchSens / 100) * 0.0045 * (this.ads ? (this.settings.adsSens / 100) : 1);
        this.lookX += dx * s;
        this.lookY += dy * s;
      }
    };

    const onUp = e => {
      if(e.pointerId === this.joyPointer){
        this.joyPointer = null;
        setJoy(0, 0);
        return;
      }
      if(e.pointerId === this.lookPointer){
        this.lookPointer = null;
        return;
      }
      const entry = this.btnPointers.get(e.pointerId);
      if(entry){
        entry.el.classList.remove('pressed');
        switch(entry.role){
          case 'fire': this.firing = false; this.emit('fireEnd'); break;
          case 'ads': this.buttons.ads = false; break;
          case 'run': this.buttons.run = false; break;
          case 'crouch': this.buttons.crouch = false; break;
        }
        this.btnPointers.delete(e.pointerId);
      }
    };

    layer.addEventListener('pointerdown', onDown, { passive:false });
    layer.addEventListener('pointermove', onMove, { passive:false });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    layer.addEventListener('touchstart', e => { if(e.touches.length > 1) e.preventDefault(); }, { passive:false });
  }

  reset(){
    this.keys = {};
    this.firing = false;
    this.joy.x = this.joy.y = 0;
    this.buttons.fire = this.buttons.ads = this.buttons.run = this.buttons.crouch = false;
    this.lookX = this.lookY = 0;
    if(this.knobEl) this.knobEl.style.transform = 'translate(-50%,-50%)';
    this.joyPointer = null; this.lookPointer = null;
    this.btnPointers.clear();
  }

  enableGyro(on){
    this.gyroEnabled = !!on;
    if(on){
      const handler = e => {
        if(!this.gyroEnabled) return;
        this.gyro.x = e.gamma || 0;
        this.gyro.y = e.beta || 0;
      };
      if(window.DeviceOrientationEvent && DeviceOrientationEvent.requestPermission){
        DeviceOrientationEvent.requestPermission().then(r => {
          if(r === 'granted') window.addEventListener('deviceorientation', handler);
        }).catch(() => {});
      } else {
        window.addEventListener('deviceorientation', handler);
      }
      this.gyroHandler = handler;
    }
  }

  dispose(){
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    document.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('mouseup', this.onMouseUp);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    this.canvas.removeEventListener('mousedown', this.onMouseDown);
    this.canvas.removeEventListener('contextmenu', this.onContext);
    this.releaseLock();
  }
}
