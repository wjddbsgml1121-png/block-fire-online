/* BLOCK : FIRE — multiplayer client (WebSocket) */

export class NetClient {
  constructor(store, ui){
    this.store = store;
    this.ui = ui;
    this.ws = null;
    this.connected = false;
    this.url = '';
    this.selfId = null;
    this.token = null;
    this.room = null;
    this.match = null;
    this.latency = 0;
    this.handlers = {};
    this.reconnectTries = 0;
    this.lastPing = 0;
    this.autoReconnect = true;
    this.intentionalClose = false;
  }

  on(evt, fn){ this.handlers[evt] = fn; }
  emit(evt, arg){ if(this.handlers[evt]) this.handlers[evt](arg); }

  static normalizeUrl(raw){
    let u = (raw || '').trim();
    if(!u) return '';
    if(u.startsWith('ws://') || u.startsWith('wss://')) return u;
    if(u.startsWith('http://')) return 'ws://' + u.slice(7);
    if(u.startsWith('https://')) return 'wss://' + u.slice(8);
    if(/^[\w.-]+(:\d+)?(\/.*)?$/.test(u)) return (location.protocol === 'https:' ? 'wss://' : 'ws://') + u;
    return u;
  }

  connect(rawUrl){
    const url = NetClient.normalizeUrl(rawUrl);
    if(!url){ this.emit('error', '서버 주소를 입력해 주세요'); return; }
    if(this.ws && (this.ws.readyState === 0 || this.ws.readyState === 1)){
      try{ this.ws.close(); }catch(e){}
    }
    this.url = url;
    this.intentionalClose = false;
    let ws;
    try{ ws = new WebSocket(url); }
    catch(err){ this.emit('error', '연결 실패: ' + err.message); return; }
    this.ws = ws;
    this.emit('connecting');

    ws.onopen = () => {
      this.connected = true;
      this.reconnectTries = 0;
      this.emit('open');
      this.send({ t:'hello', name:this.store.profile.name, character:this.store.profile.character,
        token:this.token, cos:this.store.profile.cosmetics, accent:this.store.profile.accent });
      this.startPing();
    };
    ws.onclose = () => {
      this.connected = false;
      stopTimer(this.pingTimer);
      this.emit('close');
      if(!this.intentionalClose && this.autoReconnect && this.reconnectTries < 3){
        this.reconnectTries++;
        setTimeout(() => this.connect(this.url), 1200 * this.reconnectTries);
      }
    };
    ws.onerror = () => { this.emit('error', '서버 연결 오류'); };
    ws.onmessage = ev => {
      let msg;
      try{ msg = JSON.parse(ev.data); }catch(err){ return; }
      this.handle(msg);
    };
  }

  startPing(){
    stopTimer(this.pingTimer);
    this.pingTimer = setInterval(() => {
      if(!this.connected) return;
      this.lastPing = performance.now();
      this.send({ t:'ping', at:Date.now() });
    }, 4000);
  }

  disconnect(){
    this.intentionalClose = true;
    stopTimer(this.pingTimer);
    if(this.ws) try{ this.ws.close(); }catch(e){}
    this.ws = null; this.connected = false; this.room = null;
  }

  send(obj){
    if(!this.ws || this.ws.readyState !== 1) return false;
    try{ this.ws.send(JSON.stringify(obj)); return true; }catch(e){ return false; }
  }

  handle(msg){
    switch(msg.t){
      case 'welcome':
        this.selfId = msg.playerId || msg.id;
        if(msg.token) this.token = msg.token;
        this.emit('welcome', msg);
        break;
      case 'room':
        this.room = msg.room;
        this.emit('room', msg.room);
        break;
      case 'rooms':
        this.emit('rooms', msg.rooms || []);
        break;
      case 'start':
        this.emit('start', msg);
        break;
      case 'snap':
        if(this.match) this.match.applySnapshot(msg);
        this.emit('snap', msg);
        break;
      case 'hit':
        this.emit('hit', msg);
        break;
      case 'kill':
        this.emit('kill', msg);
        break;
      case 'respawn':
        this.emit('respawn', msg);
        break;
      case 'system':
        this.emit('system', msg);
        break;
      case 'correct':
        if(this.match){
          this.match.player.pos.set(msg.pos[0], msg.pos[1], msg.pos[2]);
        }
        break;
      case 'end':
        this.emit('end', msg);
        break;
      case 'pong':
        if(msg.at) this.latency = Math.max(0, Date.now() - msg.at);
        break;
      case 'error':
        this.emit('error', msg.msg || '서버 오류');
        break;
      case 'left':
        this.room = null;
        this.emit('left');
        break;
      case 'chat':
        this.emit('chat', msg);
        break;
      default:
        break;
    }
  }

  createRoom(cfg){
    this.send({ t:'create', cfg });
  }
  joinRoom(code, password){
    this.send({ t:'join', code:(code || '').toUpperCase(), password:password || '' });
  }
  listRooms(){ this.send({ t:'list' }); }
  ready(v){ this.send({ t:'ready', ready:v }); }
  start(){ this.send({ t:'start' }); }
  leave(){ this.send({ t:'leave' }); this.room = null; }

  bindMatch(match){ this.match = match; }
  unbindMatch(){ this.match = null; }

  sendInput(p, slot){
    this.send({ t:'input', pos:[+p.pos.x.toFixed(3), +p.pos.y.toFixed(3), +p.pos.z.toFixed(3)],
      yaw:+p.yaw.toFixed(3), pitch:+p.pitch.toFixed(3), crouch:p.crouch ? 1 : 0, slot });
  }
  sendFire(p, def, shots){
    const dirs = shots.slice(0, 12).map(s => [+s.dir.x.toFixed(3), +s.dir.y.toFixed(3), +s.dir.z.toFixed(3)]);
    this.send({ t:'fire', weapon:def.id, origin:[+p.eyePos().x.toFixed(2), +p.eyePos().y.toFixed(2), +p.eyePos().z.toFixed(2)], dirs });
  }
  sendKillEvent(killer, victim, weapon, hs){
    this.send({ t:'claim', killer:killer ? killer.id : null, victim:victim ? victim.id : null, weapon, hs:!!hs });
  }
  sendMatchEnd(res){
    this.send({ t:'result', kills:res.kills, deaths:res.deaths, score:res.score, win:!!res.win });
  }
}

function stopTimer(t){ if(t) clearInterval(t); }
