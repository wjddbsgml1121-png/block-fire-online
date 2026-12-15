/* BLOCK : FIRE — basic server-side anti-cheat
   목적: 순간이동/속도 조작, 과도한 연사, 사거리·데미지 조작, 메시지 폭주를 막습니다. */

const WEAPON_TABLE = {
  flurry:    { dmg:22, rpm:320, range:48,  falloff:0.7,  pellets:1,  hs:1.8, cls:'pistol' },
  wink:      { dmg:38, rpm:170, range:56,  falloff:0.65, pellets:1,  hs:2.0, cls:'pistol' },
  glacier:   { dmg:26, rpm:600, range:70,  falloff:0.8,  pellets:1,  hs:1.8, cls:'rifle' },
  solstice:  { dmg:31, rpm:460, range:62,  falloff:0.75, pellets:1,  hs:1.8, cls:'rifle' },
  dynamo:    { dmg:23, rpm:700, range:64,  falloff:0.78, pellets:1,  hs:1.7, cls:'rifle' },
  cinder:    { dmg:15, rpm:760, range:32,  falloff:0.6,  pellets:1,  hs:1.5, cls:'smg' },
  zip:       { dmg:13, rpm:920, range:28,  falloff:0.55, pellets:1,  hs:1.5, cls:'smg' },
  bud:       { dmg:12, rpm:75,  range:18,  falloff:0.35, pellets:8,  hs:1.4, cls:'shotgun' },
  orbit:     { dmg:10, rpm:62,  range:16,  falloff:0.3,  pellets:10, hs:1.4, cls:'shotgun' },
  eclipse:   { dmg:96, rpm:48,  range:120, falloff:0.98, pellets:1,  hs:2.2, cls:'sniper' },
  canopy:    { dmg:78, rpm:60,  range:110, falloff:0.96, pellets:1,  hs:2.1, cls:'sniper' },
  snowdrop:  { dmg:42, rpm:40,  range:22,  falloff:1,    pellets:1,  hs:1,   cls:'gadget' },
  pixel_cat: { dmg:34, rpm:40,  range:22,  falloff:1,    pellets:1,  hs:1,   cls:'gadget' },
  sun_disk:  { dmg:22, rpm:40,  range:24,  falloff:1,    pellets:1,  hs:1,   cls:'gadget' },
  bloom:     { dmg:0,  rpm:40,  range:20,  falloff:1,    pellets:1,  hs:1,   cls:'gadget' }
};

const LIMITS = {
  maxSpeed: 9.6,          // m/s (달리기 7.5 + 여유)
  maxVertical: 14,        // 점프/낙하 허용
  maxTeleport: 14,        // 한 틱(50ms)에 허용되는 최대 이동
  maxMessagesPerSec: 90,
  maxFirePerSec: 26,
  maxDirPerShot: 12,
  maxPitch: 1.55,
  originTolerance: 1.6,   // eye 위치와 보고된 origin 차이
  maxNameLen: 14
};

class RateWindow {
  constructor(limit, windowMs){
    this.limit = limit; this.windowMs = windowMs; this.hits = [];
  }
  allow(now){
    const t = now || Date.now();
    while(this.hits.length && t - this.hits[0] > this.windowMs) this.hits.shift();
    if(this.hits.length >= this.limit) return false;
    this.hits.push(t);
    return true;
  }
}

function clamp(v, lo, hi){ return Math.max(lo, Math.min(hi, v)); }
function num(v, fallback){ const n = Number(v); return Number.isFinite(n) ? n : fallback; }
function cleanName(raw){
  let s = String(raw || '').replace(/[\u0000-\u001f<>]/g, '').trim();
  if(!s) s = 'PLAYER';
  return s.slice(0, LIMITS.maxNameLen);
}
function cleanCharacter(raw){
  const ok = ['frost','nyx','ember','bolt','moss'];
  return ok.includes(raw) ? raw : 'frost';
}

/* 입력(위치/시선) 검증: 마지막 유효 위치에서 최대 이동 거리를 넘으면 되돌립니다. */
function validateInput(player, msg, dtSec){
  const pos = Array.isArray(msg.pos) ? msg.pos : null;
  if(!pos || pos.length < 3) return { ok:false, reason:'bad_pos' };
  const x = num(pos[0], player.pos.x), y = num(pos[1], player.pos.y), z = num(pos[2], player.pos.z);
  const last = player.pos;
  const dist = Math.hypot(x - last.x, y - last.y, z - last.z);
  const dt = Math.max(0.016, Math.min(0.5, dtSec || 0.05));
  const allowed = Math.max(LIMITS.maxTeleport, LIMITS.maxSpeed * dt * 1.6 + 0.6);
  if(dist > allowed){
    player.cheatFlags.speed = (player.cheatFlags.speed || 0) + 1;
    return { ok:false, reason:'speed', dist, allowed };
  }
  const yaw = num(msg.yaw, player.yaw);
  const pitch = clamp(num(msg.pitch, player.pitch), -LIMITS.maxPitch, LIMITS.maxPitch);
  return {
    ok:true,
    pos:{ x:clamp(x, -260, 260), y:clamp(y, -30, 120), z:clamp(z, -260, 260) },
    yaw, pitch,
    crouch: !!msg.crouch,
    slot: clamp(Math.round(num(msg.slot, 0)), 0, 2)
  };
}

/* 사격 검증: 무기 존재, 연사 제한, origin 근접, 데미지 계산 */
function validateFire(player, msg, now){
  const w = WEAPON_TABLE[msg.weapon];
  if(!w) return { ok:false, reason:'unknown_weapon' };
  if(!player.fireWindow.allow(now)) return { ok:false, reason:'fire_rate' };
  const origin = Array.isArray(msg.origin) ? msg.origin : null;
  const dirs = Array.isArray(msg.dirs) ? msg.dirs.slice(0, LIMITS.maxDirPerShot) : null;
  if(!origin || !dirs || !dirs.length) return { ok:false, reason:'bad_shot' };
  const eye = { x:player.pos.x, y:player.pos.y + (player.crouch ? 1.08 : 1.62), z:player.pos.z };
  const od = Math.hypot(origin[0] - eye.x, origin[1] - eye.y, origin[2] - eye.z);
  if(!(od <= LIMITS.originTolerance)){
    player.cheatFlags.origin = (player.cheatFlags.origin || 0) + 1;
    return { ok:false, reason:'origin_mismatch', od };
  }
  const interval = 60 / Math.max(1, w.rpm);
  if(player.lastFireAt && now - player.lastFireAt < interval * 0.72){
    player.cheatFlags.rate = (player.cheatFlags.rate || 0) + 1;
    return { ok:false, reason:'too_fast' };
  }
  const cleanDirs = [];
  for(const d of dirs){
    if(!Array.isArray(d) || d.length < 3) continue;
    const v = { x:num(d[0], 0), y:num(d[1], 0), z:num(d[2], 0) };
    const len = Math.hypot(v.x, v.y, v.z);
    if(len < 0.001 || len > 3) continue;
    cleanDirs.push({ x:v.x / len, y:v.y / len, z:v.z / len });
  }
  if(!cleanDirs.length) return { ok:false, reason:'bad_dirs' };
  player.lastFireAt = now;
  return { ok:true, weapon:w, dirs:cleanDirs, eye };
}

module.exports = { WEAPON_TABLE, LIMITS, RateWindow, validateInput, validateFire, cleanName, cleanCharacter, clamp, num };
