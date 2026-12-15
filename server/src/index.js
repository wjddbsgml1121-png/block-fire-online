/* BLOCK : FIRE — server entry point
   Express (health, room list, static client) + ws (authoritative rooms) */

require('dotenv').config();
const path = require('path');
const fs = require('fs');
const http = require('http');
const express = require('express');
const { WebSocketServer } = require('ws');

const { RoomManager } = require('./rooms');
const { createStore } = require('./db');
const { cleanName, cleanCharacter, validateInput, validateFire, LIMITS } = require('./anticheat');

const ROOT = path.resolve(__dirname, '..');
const PORT = parseInt(process.env.PORT, 10) || 8080;
const LOG_LEVEL = process.env.LOG_LEVEL || 'info';
const log = (...args) => { if(LOG_LEVEL !== 'warn') console.log(...args); };

function parseOrigins(){
  const raw = process.env.ALLOWED_ORIGINS || '*';
  if(raw.trim() === '*') return '*';
  return raw.split(',').map(s => s.trim()).filter(Boolean);
}

async function main(){
  const db = await createStore(process.env, ROOT);
  const manager = new RoomManager(db, log);

  const app = express();
  const origins = parseOrigins();
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if(origins === '*' || (origin && origins.includes(origin))){
      res.setHeader('Access-Control-Allow-Origin', origin || '*');
      res.setHeader('Access-Control-Allow-Headers', 'content-type');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
    }
    if(req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  });
  app.use(express.json({ limit:'64kb' }));

  app.get('/health', (req, res) => {
    res.json({ ok:true, uptime:process.uptime(), db:db.kind(), stats:manager.stats(), version:'1.0.0' });
  });
  app.get('/api/rooms', (req, res) => res.json({ ok:true, rooms:manager.listPublic() }));
  app.get('/api/leaderboard', async (req, res) => {
    try{ res.json({ ok:true, rows:await db.leaderboard(20) }); }
    catch(err){ res.status(500).json({ ok:false, error:err.message }); }
  });
  app.get('/api/player/:name', async (req, res) => {
    try{
      const profile = await db.loadPlayer(cleanName(req.params.name));
      res.json({ ok:true, profile });
    }catch(err){ res.status(500).json({ ok:false, error:err.message }); }
  });

  const serveClient = (process.env.SERVE_CLIENT || 'true') !== 'false';
  const clientDir = path.resolve(ROOT, '..', 'client');
  if(serveClient && fs.existsSync(clientDir)){
    app.use(express.static(clientDir, { maxAge:'1h', extensions:['html'] }));
    app.get('*', (req, res, next) => {
      if(req.path.startsWith('/api') || req.path === '/health') return next();
      res.sendFile(path.join(clientDir, 'index.html'), err => { if(err) next(); });
    });
  } else {
    app.get('/', (req, res) => res.type('text').send('BLOCK : FIRE server is running. WebSocket endpoint: ws://this-host/'));
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, maxPayload: 32 * 1024, perMessageDeflate:false });

  wss.on('connection', (ws, req) => {
    const clientId = 'c' + Math.random().toString(36).slice(2, 10);
    const client = { id:clientId, ws, player:null, room:null, name:'PLAYER', lastSeen:Date.now(), pingAt:0 };
    manager.clients.set(clientId, client);
    ws.isAlive = true;
    ws.on('pong', () => { ws.isAlive = true; });

    const send = obj => { try{ if(ws.readyState === 1) ws.send(JSON.stringify(obj)); }catch(e){} };
    send({ t:'welcome', id:clientId, token:null, server:'BLOCK:FIRE 1.0.0', tick:1000 / 50 });

    ws.on('message', async data => {
      let msg;
      try{ msg = JSON.parse(String(data)); }catch(e){ return; }
      if(!msg || typeof msg.t !== 'string') return;
      client.lastSeen = Date.now();
      try{
        await handle(client, msg, send);
      }catch(err){
        console.error('[ws] handler error', err);
        send({ t:'error', msg:'서버 처리 오류' });
      }
    });

    ws.on('close', () => {
      if(client.room && client.player){
        const room = client.room;
        const p = client.player;
        room.removePlayer(p.id, { keepToken:false });
        manager.reconnects.set(p.token, { player:p, roomCode:room.code, at:Date.now() });
        room.broadcast({ t:'system', msg:p.name + ' 님이 나갔습니다' });
        if(room.players.size) room.broadcastRoom();
      }
      manager.clients.delete(clientId);
    });
  });

  const heartbeat = setInterval(() => {
    for(const ws of wss.clients){
      if(ws.isAlive === false){ try{ ws.terminate(); }catch(e){} continue; }
      ws.isAlive = false;
      try{ ws.ping(); }catch(e){}
    }
  }, 30000);
  if(heartbeat.unref) heartbeat.unref();

  async function handle(client, msg, send){
    const now = Date.now();
    switch(msg.t){
      case 'hello': {
        client.name = cleanName(msg.name);
        client.character = cleanCharacter(msg.character);
        client.cosmetics = msg.cos || {};
        client.accent = typeof msg.accent === 'string' ? msg.accent.slice(0, 9) : null;
        // 재접속 토큰 복원
        if(msg.token){
          const rec = manager.takeReconnect(msg.token, client.name);
          if(rec && rec.roomCode && manager.findRoom(rec.roomCode)){
            const room = manager.findRoom(rec.roomCode);
            const old = rec.player;
            const p = room.addPlayer({ name:client.name, character:client.character, ready:true, team:old.team });
            if(p && !p.error){
              p.token = msg.token;
              p.clientId = client.id;
              p.kills = old.kills; p.deaths = old.deaths; p.score = old.score;
              client.player = p; client.room = room;
              send({ t:'welcome', id:client.id, playerId:p.id, token:p.token, reconnected:true });
              send({ t:'room', room:room.roomPayload() });
              room.broadcast({ t:'system', msg:p.name + ' 님이 재접속했습니다' });
              room.broadcastRoom();
              return;
            }
          }
        }
        const profile = await db.loadPlayer(client.name);
        send({ t:'welcome', id:client.id, token:null, profile:profile ? {
          name:profile.name, level:profile.level, xp:profile.xp, coins:profile.coins, kills:profile.kills,
          deaths:profile.deaths, wins:profile.wins, matches:profile.matches, character:profile.character
        } : null });
        return;
      }
      case 'create': {
        if(client.room) return send({ t:'error', msg:'이미 방에 있습니다' });
        const cfg = msg.cfg || {};
        const room = manager.createRoom(cfg);
        const p = room.addPlayer({ name:client.name || client.name, character:client.character, ready:true });
        if(p.error) return send({ t:'error', msg:p.error });
        p.clientId = client.id;
        client.player = p; client.room = room;
        send({ t:'welcome', id:client.id, playerId:p.id, token:p.token });
        send({ t:'room', room:room.roomPayload() });
        return;
      }
      case 'join': {
        if(client.room) return send({ t:'error', msg:'이미 방에 있습니다' });
        const room = manager.findRoom(msg.code);
        if(!room) return send({ t:'error', msg:'해당 코드의 방이 없습니다' });
        if(room.players.size >= room.maxPlayers) return send({ t:'error', msg:'방이 가득 찼습니다' });
        if(room.password && String(msg.password || '') !== room.password) return send({ t:'error', msg:'비밀번호가 틀렸습니다' });
        if(room.state === 'playing') return send({ t:'error', msg:'이미 경기가 진행 중입니다' });
        const p = room.addPlayer({ name:client.name, character:client.character });
        if(p.error) return send({ t:'error', msg:p.error });
        p.clientId = client.id;
        client.player = p; client.room = room;
        send({ t:'welcome', id:client.id, playerId:p.id, token:p.token });
        send({ t:'room', room:room.roomPayload() });
        room.broadcastRoom();
        return;
      }
      case 'list': {
        send({ t:'rooms', rooms:manager.listPublic() });
        return;
      }
      case 'leave': {
        if(client.room && client.player){
          const room = client.room;
          room.removePlayer(client.player.id);
          if(room.players.size) room.broadcastRoom();
          client.room = null; client.player = null;
        }
        send({ t:'left' });
        return;
      }
      case 'ready': {
        if(client.player && client.room){
          client.player.ready = !!msg.ready;
          client.room.broadcastRoom();
        }
        return;
      }
      case 'start': {
        if(!client.room || !client.player) return send({ t:'error', msg:'방에 없습니다' });
        const res = client.room.start(client.player.id);
        if(res.error) send({ t:'error', msg:res.error });
        return;
      }
      case 'input': {
        const p = client.player, room = client.room;
        if(!p || !room || room.state !== 'playing') return;
        if(!p.msgWindow.allow(now)) return;
        const prev = p.lastInputAt || now;
        const dt = Math.min(0.5, (now - prev) / 1000);
        p.lastInputAt = now;
        const v = validateInput(p, msg, dt);
        if(!v.ok){ if(v.reason === 'speed' && (p.cheatFlags.speed % 8 === 0)) send({ t:'correct', pos:[p.pos.x, p.pos.y, p.pos.z] }); return; }
        p.pos = v.pos; p.yaw = v.yaw; p.pitch = v.pitch; p.crouch = v.crouch;
        return;
      }
      case 'fire': {
        const p = client.player, room = client.room;
        if(!p || !room || room.state !== 'playing' || !room.sim) return;
        if(!p.alive) return;
        const v = validateFire(p, msg, now);
        if(!v.ok){
          if(LOG_LEVEL === 'debug') log('[fire rejected]', p.name, v.reason, v.od || '');
          return;
        }
        if(v.weapon.cls === 'gadget') return;   // 가젯은 로컬 연출용 (서버 피해 없음)
        room.sim.resolveFire(p, v.weapon, v.dirs);
        return;
      }
      case 'claim': {
        // 클라이언트가 계산한 킬을 그대로 믿지 않고 로그만 남깁니다.
        if(client.player && client.room && LOG_LEVEL === 'debug'){
          log('[claim]', client.player.name, JSON.stringify(msg));
        }
        return;
      }
      case 'result': {
        return;
      }
      case 'ping': {
        send({ t:'pong', at:msg.at || now, server:now });
        return;
      }
      case 'chat': {
        if(!client.room || !client.player) return;
        const text = String(msg.text || '').slice(0, 120).replace(/[<>]/g, '');
        client.room.broadcast({ t:'chat', from:client.player.id, name:client.player.name, text });
        return;
      }
      default:
        return;
    }
  }

  server.listen(PORT, () => {
    log(`[BLOCK:FIRE] server listening on :${PORT}  (db=${db.kind()}, client=${serveClient && fs.existsSync(clientDir) ? 'served' : 'external'})`);
    log(`[BLOCK:FIRE] websocket endpoint: ws://localhost:${PORT}/`);
  });

  const shutdown = () => {
    log('[BLOCK:FIRE] shutting down…');
    for(const room of manager.rooms.values()) if(room.sim) room.sim.stop();
    wss.close();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 2500);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch(err => {
  console.error('server failed to start', err);
  process.exit(1);
});
