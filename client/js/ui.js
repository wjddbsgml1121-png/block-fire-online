/* BLOCK : FIRE — UI helpers: screens, toast, modal, orientation, input hygiene */

export const $ = (sel, root) => (root || document).querySelector(sel);
export const $$ = (sel, root) => Array.prototype.slice.call((root || document).querySelectorAll(sel));

export function el(tag, cls, html){
  const n = document.createElement(tag);
  if(cls) n.className = cls;
  if(html !== undefined) n.innerHTML = html;
  return n;
}
export function esc(s){
  return String(s === undefined || s === null ? '' : s)
    .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

export class UI {
  constructor(audio){
    this.audio = audio;
    this.current = 'loading';
    this.stack = [];
    this.toastTimer = new Map();
    this.bindGlobal();
    this.detectDevice();
  }

  /* ---------- screens ---------- */
  show(id, opts){
    opts = opts || {};
    if(this.current === id) return;
    const prev = this.current;
    const next = document.getElementById('screen-' + id);
    if(!next){ console.warn('no screen', id); return; }
    $$('.screen').forEach(s => s.classList.remove('is-active'));
    next.classList.add('is-active');
    this.current = id;
    if(opts.push && id !== 'lobby') this.stack.push(prev);
    if(id === 'lobby') this.stack.length = 0;
    document.body.dataset.screen = id;
    if(this.audio) this.audio.sfx('click');
  }
  back(){
    const prev = this.stack.pop() || 'lobby';
    this.show(prev);
  }

  /* ---------- toast ---------- */
  toast(text, kind, ms){
    const wrap = $('#toast-wrap');
    if(!wrap) return;
    const t = el('div', 'toast ' + (kind || ''), esc(text));
    wrap.appendChild(t);
    const life = ms || 2200;
    setTimeout(() => {
      t.style.transition = 'opacity .25s, transform .25s';
      t.style.opacity = '0'; t.style.transform = 'translateY(-6px)';
      setTimeout(() => t.remove(), 260);
    }, life);
  }

  /* ---------- modal ---------- */
  modal(title, text, buttons){
    const m = $('#modal');
    $('#modal-title').textContent = title;
    $('#modal-text').innerHTML = text;
    const wrap = $('#modal-buttons');
    wrap.innerHTML = '';
    const list = buttons && buttons.length ? buttons : [{ label:'확인', primary:true }];
    for(const b of list){
      const btn = el('button', 'btn ' + (b.primary ? 'btn-primary' : 'btn-ghost'), esc(b.label));
      btn.addEventListener('click', () => {
        this.closeModal();
        if(b.onClick) b.onClick();
      });
      wrap.appendChild(btn);
    }
    m.classList.add('is-open');
    return m;
  }
  closeModal(){ $('#modal').classList.remove('is-open'); }
  confirm(text, onYes){
    this.modal('확인', text, [
      { label:'취소' },
      { label:'확인', primary:true, onClick:onYes }
    ]);
  }

  /* ---------- device ---------- */
  detectDevice(){
    const touch = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
    const coarse = window.matchMedia && window.matchMedia('(pointer:coarse)').matches;
    this.isTouch = !!(touch || coarse);
    document.body.classList.toggle('is-touch', this.isTouch);
    this.checkOrientation();
    window.addEventListener('resize', () => { this.checkOrientation(); this.applyUiScale(); });
    window.addEventListener('orientationchange', () => setTimeout(() => this.checkOrientation(), 120));
    this.applyUiScale();
  }
  get portrait(){ return window.innerHeight > window.innerWidth * 1.02; }
  checkOrientation(){
    const p = this.portrait && Math.min(window.innerWidth, window.innerHeight) < 820;
    document.body.classList.toggle('is-portrait', p);
    if(p) this.tryLockLandscapeHint();
  }
  tryLockLandscapeHint(){ /* called on user gesture too */ }

  async goLandscape(){
    try{ this.audio.resume(); }catch(e){}
    try{
      if(document.documentElement.requestFullscreen && !document.fullscreenElement){
        await document.documentElement.requestFullscreen({ navigationUI:'hide' });
      }
    }catch(e){}
    try{
      if(screen.orientation && screen.orientation.lock){
        await screen.orientation.lock('landscape');
      }
    }catch(e){ /* unsupported: CSS rotate gate already informs the user */ }
    this.checkOrientation();
  }

  applyUiScale(){
    const h = window.innerHeight, w = window.innerWidth;
    let s = 1;
    if(h < 420) s = 0.88;
    if(w < 760) s = Math.min(s, 0.92);
    document.documentElement.style.setProperty('--ui', s.toFixed(2));
  }

  /* ---------- global bindings ---------- */
  bindGlobal(){
    // block zoom / scroll / long-press menus / double-tap zoom
    document.addEventListener('gesturestart', e => e.preventDefault());
    document.addEventListener('dblclick', e => { if(e.target.closest('canvas,button')) e.preventDefault(); });
    document.addEventListener('contextmenu', e => e.preventDefault());
    document.addEventListener('touchmove', e => {
      const t = e.target;
      if(t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA')) return;
      if(t && t.closest && t.closest('.panel-body,.room-players,.ar-grid,.cz-items,.sb-body,.rank-list,.ach-list')) return;
      e.preventDefault();
    }, { passive:false });
    document.addEventListener('keydown', e => {
      if((e.key === 'F5') || (e.ctrlKey && e.key.toLowerCase() === 'r')){ /* allow browser default only outside game */ }
      if(e.key === 'Escape'){ /* handled per screen */ }
    });
    // global click sound
    document.addEventListener('pointerdown', e => {
      const b = e.target.closest && e.target.closest('button');
      if(b && !b.disabled && this.audio){
        this.audio.resume();
        this.audio.sfx('click');
      }
      // first gesture unlocks WebAudio: give the loading screen a quiet bed
      if(this.audio && !this.audio.bgmKind && this.current === 'loading'){
        this.audio.resume();
        this.audio.startBgm('menu');
      }
    }, true);
    // back buttons
    document.addEventListener('click', e => {
      const b = e.target.closest && e.target.closest('[data-back]');
      if(b){ this.back(); }
    });
    const rg = document.getElementById('rg-full');
    if(rg) rg.addEventListener('click', () => this.goLandscape());
  }
}
