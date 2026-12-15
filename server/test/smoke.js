/* BLOCK : FIRE — server smoke test
   실행: node test/smoke.js [ws://127.0.0.1:8080]
   두 개의 가상 클라이언트로 방 생성 → 참가 → 시작 → 이동/사격 → 스냅샷/피격 확인 */

const WebSocket = require('ws');
const url = process.argv[2] || 'ws://127.0.0.1:8080';

function wait(ms){ return new Promise(r => setTimeout(r, ms)); }

function connect(name){
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const client = { ws, name, messages:[], events:{} };
    ws.on('open', () => {
      ws.send(JSON.stringify({ t:'hello', name, character:'frost' }));
      resolve(client);
    });
    ws.on('error', reject);
    ws.on('message', raw => {
      let msg; try{ msg = JSON.parse(String(raw)); }catch(e){ return; }
      client.messages.push(msg);
      if(msg.t){
        (client.events[msg.t] = client.events[msg.t] || []).push(msg);
        if(client.waiters && client.waiters[msg.t]){
          client.waiters[msg.t].forEach(fn => fn(msg));
          client.waiters[msg.t] = [];
        }
      }
    });
  });
}
function on(client, type){
  return new Promise(resolve => {
    client.waiters = client.waiters || {};
    (client.waiters[type] = client.waiters[type] || []).push(resolve);
  });
}
function send(client, obj){ client.ws.send(JSON.stringify(obj)); }

(async () => {
  const results = [];
  const check = (label, ok, detail) => { results.push({ label, ok, detail }); console.log((ok ? 'PASS' : 'FAIL') + ' · ' + label + (detail ? ' · ' + detail : '')); };

  const a = await connect('SmokeHost');
  await wait(200);
  check('welcome', a.events.welcome && a.events.welcome.length > 0);

  send(a, { t:'create', cfg:{ name:'Smoke Room', map:'tide', mode:'tdm', maxPlayers:4, scoreLimit:10, timeLimit:60, public:true, password:'' } });
  const roomA = await Promise.race([on(a, 'room'), wait(2500).then(() => null)]);
  check('room created', !!roomA, roomA && roomA.room.code);

  const code = roomA && roomA.room.code;
  const b = await connect('SmokeGuest');
  await wait(200);
  send(b, { t:'join', code, password:'' });
  const roomB = await Promise.race([on(b, 'room'), wait(2500).then(() => null)]);
  check('guest joined', !!roomB && roomB.room.players.length >= 2, roomB && (roomB.room.players.length + ' players'));

  const listOwner = a.events.room ? a.events.room[a.events.room.length - 1] : roomA;
  check('host is host', listOwner && listOwner.room.hostId === roomA.room.hostId);

  send(a, { t:'list' });
  const rooms = await Promise.race([on(a, 'rooms'), wait(2000).then(() => null)]);
  check('public room list', !!rooms && rooms.rooms.some(r => r.code === code));

  send(b, { t:'start' });
  await wait(300);
  check('non-host cannot start', (b.events.error || []).some(e => /방장/.test(e.msg)));

  send(a, { t:'start' });
  const startA = await Promise.race([on(a, 'start'), wait(2000).then(() => null)]);
  check('match started', !!startA, startA && startA.mode);

  const snap = await Promise.race([on(a, 'snap'), wait(2500).then(() => null)]);
  check('snapshot received', !!snap && Array.isArray(snap.players), snap && (snap.players.length + ' players, tick ' + snap.tick));

  // 이동 입력 (정상) — 작은 스텝으로 이동
  const walk = async (client, from, to, yaw) => {
    const steps = 10;
    for(let i = 1; i <= steps; i++){
      const x = from[0] + (to[0] - from[0]) * i / steps;
      const z = from[1] + (to[1] - from[1]) * i / steps;
      send(client, { t:'input', pos:[+x.toFixed(2), 0, +z.toFixed(2)], yaw, pitch:0, crouch:0, slot:0 });
      await wait(28);
    }
  };
  const guestStart = snap.players.find(p => p.name === 'SmokeGuest').pos;
  await walk(b, [guestStart[0], guestStart[2]], [0, 10], 0);
  await wait(120);
  const snap2 = await Promise.race([on(a, 'snap'), wait(1500).then(() => null)]);
  const guest = snap2 && snap2.players.find(p => p.name === 'SmokeGuest');
  check('state broadcast (moved)', !!guest && Math.abs(guest.pos[2] - 10) < 1.2, guest && JSON.stringify(guest.pos));

  // 속도 조작 시도 (순간이동)
  send(b, { t:'input', pos:[120, 0, 6], yaw:0.2, pitch:0, crouch:0, slot:0 });
  await wait(200);
  const snap3 = await Promise.race([on(a, 'snap'), wait(1500).then(() => null)]);
  const guest3 = snap3 && snap3.players.find(p => p.name === 'SmokeGuest');
  check('anti-cheat rejects teleport', !!guest3 && Math.abs(guest3.pos[0]) < 40, guest3 && JSON.stringify(guest3.pos));

  // 사격: 두 플레이어를 가까이 두고 발사
  const hostStart = snap.players.find(p => p.name === 'SmokeHost').pos;
  await walk(a, [hostStart[0], hostStart[2]], [0, 4], Math.PI);
  await wait(150);
  const hitPromise = Promise.race([on(a, 'hit'), wait(2000).then(() => null)]);
  // host looks toward +z? yaw=PI faces +Z ; guest at z=10 is behind → aim yaw 0 faces -Z toward guest at z=4? host at z=4 guest z=10 => direction +Z => yaw PI
  send(a, { t:'fire', weapon:'glacier', origin:[0, 1.62, 4], dirs:[[0, 0, 1]] });
  const hit = await hitPromise;
  check('server-resolved hit', !!hit, hit && ('dmg ' + hit.dmg + ' hs ' + hit.hs));

  // 연사 제한
  const before = (a.events.hit || []).length;
  for(let i = 0; i < 12; i++) send(a, { t:'fire', weapon:'glacier', origin:[0, 1.62, 4], dirs:[[0, 0, 1]] });
  await wait(400);
  const after = (a.events.hit || []).length;
  check('fire-rate limit applies', after - before < 12, (after - before) + ' processed of 12');

  const health = await fetch(url.replace('ws://', 'http://').replace('wss://', 'https://') + '/health').then(r => r.json()).catch(() => null);
  check('http /health', !!health && health.ok, health && JSON.stringify(health.stats));

  const failed = results.filter(r => !r.ok);
  console.log('\n' + (failed.length ? 'SMOKE FAILED: ' + failed.length : 'SMOKE OK: ' + results.length) + ' checks');
  a.ws.close(); b.ws.close();
  process.exit(failed.length ? 1 : 0);
})().catch(err => {
  console.error('smoke test crashed', err);
  process.exit(1);
});
