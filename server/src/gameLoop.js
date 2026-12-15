/* BLOCK : FIRE — authoritative match simulation (20 Hz)
   서버가 위치/체력/점수/리스폰/승패를 판정하고 스냅샷을 브로드캐스트합니다. */

const { WEAPON_TABLE } = require('./anticheat');

const TICK_MS = 50;
const RESPAWN_MS = 3200;

class GameSim {
  constructor(room){
    this.room = room;
    this.tick = 0;
    this.startedAt = Date.now();
    this.timeLeft = room.timeLimit;
    this.timer = null;
    this.scores = { coral:0, blue:0 };
    this.colliders = room.colliders || [];
  }

  elapsed(){ return Math.round((Date.now() - this.startedAt) / 1000); }

  start(){
    for(const p of this.room.players.values()){
      this.room.respawn(p);
      p.kills = 0; p.deaths = 0; p.score = 0; p.headshots = 0;
    }
    this.timer = setInterval(() => this.step(), TICK_MS);
    if(this.timer.unref) this.timer.unref();
  }

  stop(){
    if(this.timer){ clearInterval(this.timer); this.timer = null; }
  }

  step(){
    try{
      const now = Date.now();
      this.tick += 1;
      const dt = TICK_MS / 1000;
      this.timeLeft = Math.max(0, this.timeLeft - dt);

      for(const p of this.room.players.values()){
        if(!p.alive){
          if(this.room.modeDef.respawn && p.respawnAt && now >= p.respawnAt){
            this.room.respawn(p);
            this.room.broadcast({ t:'respawn', id:p.id });
          }
          continue;
        }
        if(p.pos.y < -12){
          this.kill(p, null, '추락', false);
          continue;
        }
      }

      this.room.broadcast({
        t:'snap',
        tick:this.tick,
        timeLeft:+this.timeLeft.toFixed(1),
        scores:this.scores,
        players:Array.from(this.room.players.values()).map(p => p.toSnap())
      });

      if(this.timeLeft <= 0){
        this.room.end('시간 종료');
        return;
      }
      if(this.room.modeDef.team){
        if(this.scores.coral >= this.room.scoreLimit || this.scores.blue >= this.room.scoreLimit){
          this.room.end('목표 점수 달성');
          return;
        }
      } else {
        let top = 0;
        for(const p of this.room.players.values()) top = Math.max(top, p.score);
        if(top >= this.room.scoreLimit * 100){
          this.room.end('목표 점수 달성');
          return;
        }
      }
      if(this.room.players.size === 0) this.stop();
    }catch(err){
      console.error('[sim] step error', err);
    }
  }

  /* --- geometry helpers --- */
  eyeOf(p){
    return { x:p.pos.x, y:p.pos.y + (p.crouch ? 1.08 : 1.62), z:p.pos.z };
  }

  hitCylinder(origin, dir, target, maxDist){
    if(!target.alive) return null;
    const R = 0.42;
    const feet = target.pos.y, top = target.pos.y + (target.crouch ? 1.18 : 1.72);
    const ox = origin.x - target.pos.x, oz = origin.z - target.pos.z;
    const a = dir.x * dir.x + dir.z * dir.z;
    const b = 2 * (ox * dir.x + oz * dir.z);
    const c = ox * ox + oz * oz - R * R;
    if(a < 1e-9) return null;
    const disc = b * b - 4 * a * c;
    if(disc < 0) return null;
    const sq = Math.sqrt(disc);
    const t1 = (-b - sq) / (2 * a);
    const t2 = (-b + sq) / (2 * a);
    for(const t of [t1, t2]){
      if(t <= 0 || t > maxDist) continue;
      const y = origin.y + dir.y * t;
      if(y < feet - 0.05 || y > top + 0.05) continue;
      const hs = y > feet + (top - feet) * 0.8;
      return { t, headshot:hs };
    }
    return null;
  }

  blocked(origin, dir, dist){
    if(!this.colliders || !this.colliders.length) return false;
    for(const s of this.colliders){
      const t = rayBox(origin, dir, s, dist);
      if(t !== null && t < dist) return true;
    }
    return false;
  }

  resolveFire(shooter, weapon, dirs){
    const origin = this.eyeOf(shooter);
    const targets = Array.from(this.room.players.values()).filter(p => p !== shooter && p.alive && this.enemy(shooter, p));
    for(const dir of dirs){
      let best = null;
      for(const t of targets){
        const hit = this.hitCylinder(origin, dir, t, weapon.range * 1.4);
        if(hit && (!best || hit.t < best.t)) best = { t:hit.t, target:t, headshot:hit.headshot };
      }
      if(!best) continue;
      if(this.blocked(origin, dir, best.t)) continue;
      let dmg = weapon.dmg * (weapon.pellets > 1 ? Math.max(1, Math.round(weapon.pellets * 0.45)) : 1);
      if(best.t > weapon.range) dmg *= weapon.falloff;
      if(best.headshot) dmg *= weapon.hs;
      dmg = Math.max(1, Math.round(dmg));
      this.damage(shooter, best.target, dmg, best.headshot, weapon);
    }
  }

  enemy(a, b){
    if(this.room.modeDef.team) return a.team !== b.team;
    return a.id !== b.id;
  }

  damage(from, to, dmg, headshot, weapon){
    if(!to.alive) return;
    to.hp = Math.max(0, to.hp - dmg);
    if(headshot) from.headshots += 1;
    const killed = to.hp <= 0;
    this.room.broadcast({ t:'hit', from:from.id, to:to.id, dmg, hs:!!headshot, weapon:'', killed,
      hp:to.hp, at:[+to.pos.x.toFixed(2), +to.pos.y.toFixed(2), +to.pos.z.toFixed(2)] });
    if(killed) this.kill(to, from, 'GUN', headshot);
  }

  kill(victim, killer, weaponName, headshot){
    if(!victim.alive) return;
    victim.alive = false;
    victim.deaths += 1;
    victim.hp = 0;
    victim.respawnAt = Date.now() + RESPAWN_MS;
    if(killer && killer !== victim){
      killer.kills += 1;
      killer.score += 100 + (headshot ? 25 : 0);
      if(this.room.modeDef.team){
        if(killer.team === 'coral') this.scores.coral += 1;
        else if(killer.team === 'blue') this.scores.blue += 1;
      }
    }
    this.room.broadcast({
      t:'kill',
      killer: killer ? killer.id : null,
      victim: victim.id,
      victimName: victim.name,
      killerName: killer ? killer.name : '—',
      weapon: weaponName || '—', hs:!!headshot
    });
    if(!this.room.modeDef.respawn){
      const alive = Array.from(this.room.players.values()).filter(p => p.alive);
      if(alive.length <= 1){
        setTimeout(() => this.room.end('마지막 생존자 결정'), 600);
      }
    }
  }
}

function rayBox(origin, dir, s, maxDist){
  const min = [s.x - s.w / 2, s.y0, s.z - s.d / 2];
  const max = [s.x + s.w / 2, s.y0 + s.h, s.z + s.d / 2];
  const o = [origin.x, origin.y, origin.z];
  const d = [dir.x, dir.y, dir.z];
  let tmin = 0, tmax = maxDist;
  for(let i = 0; i < 3; i++){
    if(Math.abs(d[i]) < 1e-8){
      if(o[i] < min[i] || o[i] > max[i]) return null;
      continue;
    }
    let t1 = (min[i] - o[i]) / d[i];
    let t2 = (max[i] - o[i]) / d[i];
    if(t1 > t2){ const tmp = t1; t1 = t2; t2 = tmp; }
    if(t1 > tmin) tmin = t1;
    if(t2 < tmax) tmax = t2;
    if(tmin > tmax) return null;
  }
  return tmin;
}

module.exports = { GameSim, TICK_MS, WEAPON_TABLE };
