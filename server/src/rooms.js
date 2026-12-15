/* BLOCK : FIRE — rooms, players, host transfer, reconnect tokens */

const { cleanName, cleanCharacter, RateWindow } = require('./anticheat');

const MAPS = ['tide', 'factory', 'neon', 'frozen', 'temple', 'desert'];
const MODES = {
  dm:       { team:false, respawn:true,  label:'개인 데스매치' },
  tdm:      { team:true,  respawn:true,  label:'팀 데스매치' },
  survival: { team:false, respawn:false, label:'서바이벌' },
  free:     { team:false, respawn:true,  label:'자유 모드' },
  zombie:   { team:true,  respawn:true,  label:'좀비 협동', offlineOnly:true },
  practice: { team:false, respawn:true,  label:'연습 모드', offlineOnly:true }
};

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/* TIDE 07 은 원본 충돌 JSON을 읽어 서버에서도 벽 차폐를 판정합니다.
   (다른 맵은 절차 생성이라 클라이언트에만 있습니다 — README 참고) */
function loadColliders(mapId){
  if(mapId !== 'tide') return [];
  try{
    const fs = require('fs');
    const path = require('path');
    const file = path.resolve(__dirname, '..', '..', 'client', 'assets', 'tide', 'Tide.json');
    if(!fs.existsSync(file)) return [];
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    return (data.obstacles || []).map(o => ({ x:o.x, z:o.z, w:o.w, d:o.d, y0:0, h:o.h }));
  }catch(err){
    return [];
  }
}
const SPAWNS = {
  tide: {
    coral: [[-16,18],[-8,18],[0,18],[8,18],[16,18]],
    blue:  [[-16,-18],[-8,-18],[0,-18],[8,-18],[16,-18]],
    ffa:   [[-16,18],[0,18],[16,18],[-16,-18],[0,-18],[16,-18],[-18,3],[18,-3],[-5,10],[5,-10]]
  },
  default: {
    coral: [[-18,18],[-11,20],[-4,20],[4,20],[11,20]],
    blue:  [[18,-18],[11,-20],[4,-20],[-4,-20],[-11,-20]],
    ffa:   [[-18,18],[18,18],[-18,-18],[18,-18],[0,20],[0,-20],[-20,0],[20,0],[-10,10],[10,-10]]
  }
};

let seq = 0;
function randomId(){ seq += 1; return 'p' + Date.now().toString(36) + seq.toString(36); }
function randomToken(){ return Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 10); }
function randomCode(existing){
  for(let attempt = 0; attempt < 40; attempt++){
    let code = '';
    for(let i = 0; i < 6; i++) code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    if(!existing.has(code)) return code;
  }
  return 'X' + Date.now().toString(36).slice(-5).toUpperCase();
}

class RoomPlayer {
  constructor(opts){
    this.id = opts.id || randomId();
    this.token = opts.token || randomToken();
    this.clientId = opts.clientId || null;
    this.name = cleanName(opts.name);
    this.character = cleanCharacter(opts.character);
    this.team = opts.team || 'ffa';
    this.ready = !!opts.ready;
    this.isBot = false;
    this.hp = 100;
    this.alive = true;
    this.crouch = false;
    this.pos = { x:opts.x || 0, y:0, z:opts.z || 0 };
    this.yaw = opts.yaw || 0;
    this.pitch = 0;
    this.kills = 0; this.deaths = 0; this.headshots = 0; this.score = 0;
    this.respawnAt = 0;
    this.lastFireAt = 0;
    this.lastInputAt = Date.now();
    this.lastSeen = Date.now();
    this.fireWindow = new RateWindow(30, 1000);
    this.msgWindow = new RateWindow(90, 1000);
    this.cheatFlags = {};
    this.connected = true;
  }
  toLobby(){
    return {
      id:this.id, name:this.name, character:this.character, team:this.team,
      ready:this.ready, kills:this.kills, deaths:this.deaths, score:this.score,
      hp:this.hp, alive:this.alive
    };
  }
  toSnap(){
    return {
      id:this.id, name:this.name, character:this.character, team:this.team,
      pos:[+this.pos.x.toFixed(2), +this.pos.y.toFixed(2), +this.pos.z.toFixed(2)],
      yaw:+this.yaw.toFixed(3), pitch:+this.pitch.toFixed(3),
      hp:this.hp, alive:this.alive, crouch:this.crouch,
      kills:this.kills, deaths:this.deaths, score:this.score
    };
  }
}

class Room {
  constructor(manager, cfg){
    this.manager = manager;
    this.code = randomCode(manager.rooms);
    this.name = String(cfg.name || 'BLOCK : FIRE ROOM').slice(0, 28);
    this.map = MAPS.includes(cfg.map) ? cfg.map : 'tide';
    this.mode = MODES[cfg.mode] && !MODES[cfg.mode].offlineOnly ? cfg.mode : 'tdm';
    this.maxPlayers = Math.max(2, Math.min(10, parseInt(cfg.maxPlayers, 10) || 10));
    this.scoreLimit = Math.max(5, Math.min(200, parseInt(cfg.scoreLimit, 10) || 30));
    this.timeLimit = Math.max(60, Math.min(1800, parseInt(cfg.timeLimit, 10) || 300));
    this.public = cfg.public !== false;
    this.password = String(cfg.password || '').slice(0, 16);
    this.hostId = null;
    this.players = new Map();
    this.state = 'lobby';
    this.createdAt = Date.now();
    this.sim = null;
    this.colliders = loadColliders(this.map);
  }

  get modeDef(){ return MODES[this.mode] || MODES.tdm; }

  addPlayer(opts){
    if(this.players.size >= this.maxPlayers) return { error:'방이 가득 찼습니다' };
    const team = this.modeDef.team
      ? (opts.team || (this.countTeam('coral') <= this.countTeam('blue') ? 'coral' : 'blue'))
      : 'ffa';
    const sp = this.spawnFor(team);
    const p = new RoomPlayer(Object.assign({ team, x:sp.x, z:sp.z, yaw:sp.yaw }, opts));
    this.players.set(p.id, p);
    if(!this.hostId) this.hostId = p.id;
    return p;
  }

  countTeam(team){
    let n = 0;
    for(const p of this.players.values()) if(p.team === team) n++;
    return n;
  }

  spawnFor(team){
    const set = SPAWNS[this.map] || SPAWNS.default;
    const list = (team === 'coral' && set.coral) ? set.coral : (team === 'blue' && set.blue) ? set.blue : set.ffa;
    const idx = Math.floor(Math.random() * list.length);
    const [x, z] = list[idx];
    return { x, z, yaw: Math.atan2(x, z) };
  }

  respawn(p){
    const sp = this.spawnFor(p.team);
    p.pos = { x:sp.x, y:0, z:sp.z };
    p.yaw = sp.yaw; p.pitch = 0;
    p.hp = 100; p.alive = true; p.respawnAt = 0;
  }

  removePlayer(id, opts){
    const p = this.players.get(id);
    if(!p) return null;
    this.players.delete(id);
    if(!(opts && opts.keepToken)){
      this.manager.rememberReconnect(p);
    }
    if(this.hostId === id){
      const next = this.players.values().next().value;
      this.hostId = next ? next.id : null;
    }
    if(this.players.size === 0){
      this.manager.destroyRoom(this.code, '방에 아무도 없습니다');
    }
    return p;
  }

  broadcast(msg, exceptId){
    const raw = JSON.stringify(msg);
    for(const p of this.players.values()){
      if(p.id === exceptId) continue;
      const client = this.manager.clients.get(p.clientId);
      if(client && client.ws.readyState === 1){
        try{ client.ws.send(raw); }catch(e){}
      }
    }
  }

  roomPayload(){
    return {
      code:this.code, name:this.name, map:this.map, mode:this.mode,
      maxPlayers:this.maxPlayers, scoreLimit:this.scoreLimit, timeLimit:this.timeLimit,
      public:this.public, hostId:this.hostId, state:this.state,
      players: Array.from(this.players.values()).map(p => Object.assign(p.toLobby(), { host:p.id === this.hostId }))
    };
  }

  broadcastRoom(){
    this.broadcast({ t:'room', room:this.roomPayload() });
  }

  start(byPlayerId){
    if(this.state === 'playing') return { error:'이미 시작되었습니다' };
    if(byPlayerId && byPlayerId !== this.hostId) return { error:'방장만 시작할 수 있습니다' };
    if(this.players.size < 1) return { error:'참가자가 없습니다' };
    const { GameSim } = require('./gameLoop');
    this.state = 'playing';
    this.broadcast({ t:'start', code:this.code, map:this.map, mode:this.mode, startAt:Date.now() + 500 });
    this.broadcastRoom();
    this.sim = new GameSim(this);
    this.sim.start();
    return { ok:true };
  }

  end(reason){
    if(this.state !== 'playing') return;
    this.state = 'ended';
    if(this.sim){ this.sim.stop(); this.sim = null; }
    const rows = Array.from(this.players.values()).map(p => ({
      id:p.id, name:p.name, team:p.team, kills:p.kills, deaths:p.deaths, score:p.score, headshots:p.headshots
    }));
    const coral = rows.filter(r => r.team === 'coral').reduce((a, b) => a + b.kills, 0);
    const blue = rows.filter(r => r.team === 'blue').reduce((a, b) => a + b.kills, 0);
    const winner = this.modeDef.team ? (coral > blue ? 'coral' : blue > coral ? 'blue' : 'draw') : null;
    this.broadcast({ t:'end', reason, winner, scores:rows, coral, blue });
    this.manager.recordResult(this, rows, winner, reason);
    // 다음 경기를 위해 대기실로 복귀
    for(const p of this.players.values()){
      p.kills = 0; p.deaths = 0; p.score = 0; p.headshots = 0; p.hp = 100; p.alive = true;
    }
    this.state = 'lobby';
    this.broadcastRoom();
  }
}

class RoomManager {
  constructor(db, log){
    this.db = db;
    this.log = log || console.log;
    this.rooms = new Map();
    this.clients = new Map();
    this.reconnects = new Map();   // token -> { player, roomCode, at }
    this.maxRooms = parseInt(process.env.MAX_ROOMS, 10) || 200;
  }

  createRoom(cfg){
    if(this.rooms.size >= this.maxRooms) throw new Error('서버 방 개수 한도에 도달했습니다');
    const room = new Room(this, cfg || {});
    this.rooms.set(room.code, room);
    this.log('[room] created', room.code, room.map, room.mode);
    return room;
  }

  findRoom(code){
    if(!code) return null;
    return this.rooms.get(String(code).toUpperCase()) || null;
  }

  destroyRoom(code, reason){
    const room = this.rooms.get(code);
    if(!room) return;
    if(room.sim) room.sim.stop();
    this.rooms.delete(code);
    this.log('[room] destroyed', code, reason || '');
  }

  listPublic(){
    const out = [];
    for(const room of this.rooms.values()){
      if(!room.public) continue;
      out.push({
        code:room.code, name:room.name, map:room.map, mode:room.mode,
        players:room.players.size, maxPlayers:room.maxPlayers,
        locked: !!room.password, state:room.state
      });
    }
    return out.slice(0, 60);
  }

  rememberReconnect(player){
    this.reconnects.set(player.token, { player, roomCode:null, at:Date.now() });
    if(this.reconnects.size > 500){
      const now = Date.now();
      for(const [k, v] of this.reconnects) if(now - v.at > 120000) this.reconnects.delete(k);
    }
  }

  takeReconnect(token, name){
    const rec = this.reconnects.get(token);
    if(!rec) return null;
    if(Date.now() - rec.at > 120000) { this.reconnects.delete(token); return null; }
    this.reconnects.delete(token);
    return rec;
  }

  async recordResult(room, rows, winner, reason){
    try{
      const entries = rows.map(r => ({
        name:r.name, kills:r.kills, deaths:r.deaths, headshots:r.headshots,
        win: winner ? r.team === winner : false
      }));
      await this.db.applyMatchResult(entries, {
        roomCode:room.code, map:room.map, mode:room.mode,
        winner, reason, duration: room.sim ? room.sim.elapsed() : 0, rows
      });
    }catch(err){
      this.log('[db] result save failed:', err.message);
    }
  }

  stats(){
    return {
      rooms:this.rooms.size,
      players:Array.from(this.rooms.values()).reduce((a, r) => a + r.players.size, 0),
      clients:this.clients.size
    };
  }
}

module.exports = { RoomManager, Room, RoomPlayer, MAPS, MODES, SPAWNS };
