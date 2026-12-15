/* BLOCK : FIRE — player physics + camera state (shared by local player and bots) */
import * as THREE from 'three';

export const STEP_HEIGHT = 0.58;
export const PLAYER_RADIUS = 0.36;
export const STAND_HEIGHT = 1.72;
export const CROUCH_HEIGHT = 1.18;
export const EYE_STAND = 1.62;
export const EYE_CROUCH = 1.08;
const GRAVITY = 23.5;

export class Player {
  constructor(opts){
    opts = opts || {};
    this.id = opts.id || 'p' + Math.random().toString(36).slice(2, 7);
    this.name = opts.name || 'PLAYER';
    this.team = opts.team || 'ffa';
    this.pos = new THREE.Vector3(opts.x || 0, opts.y || 0, opts.z || 0);
    this.vel = new THREE.Vector3();
    this.yaw = opts.yaw || 0;
    this.pitch = 0;
    this.hp = 100; this.maxHp = 100; this.armor = 0;
    this.alive = true;
    this.crouch = false;
    this.grounded = true;
    this.radius = PLAYER_RADIUS;
    this.height = STAND_HEIGHT;
    this.eyeHeight = EYE_STAND;
    this.walkSpeed = 5.3;
    this.runSpeed = 7.5;
    this.crouchSpeed = 2.5;
    this.jumpVel = 7.4;
    this.bobT = 0;
    this.bobAmt = 0;
    this.kills = 0; this.deaths = 0; this.score = 0;
    this.streak = 0;
    this.lastHitBy = null;
    this.recoil = { x:0, y:0, targetX:0, targetY:0 };
    this.adsAmount = 0;   // 0..1
    this.isBot = false;
    this.scene = null;    // model wrapper for bots
    this.deadAt = 0;
    this.sprinting = false;
    this.moving = false;
    this.shake = 0;
  }

  spawn(point){
    this.pos.set(point.x, point.y || 0, point.z);
    this.vel.set(0, 0, 0);
    this.yaw = point.yaw || 0;
    this.pitch = 0;
    this.hp = this.maxHp; this.alive = true;
    this.crouch = false;
    this.grounded = true;
    this.recoil.x = this.recoil.y = this.recoil.targetX = this.recoil.targetY = 0;
  }

  get headY(){ return this.pos.y + this.height - 0.14; }
  get eyeY(){ return this.pos.y + this.eyeHeight; }
  get forward(){
    return new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
  }
  aimDir(){
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    return new THREE.Vector3(-Math.sin(this.yaw) * cp, sp, -Math.cos(this.yaw) * cp);
  }
  eyePos(){ return new THREE.Vector3(this.pos.x, this.eyeY, this.pos.z); }

  overlapsCircle(s){
    const cx = Math.max(s.x - s.w/2, Math.min(this.pos.x, s.x + s.w/2));
    const cz = Math.max(s.z - s.d/2, Math.min(this.pos.z, s.z + s.d/2));
    const dx = this.pos.x - cx, dz = this.pos.z - cz;
    return dx * dx + dz * dz < this.radius * this.radius;
  }

  supportHeight(solids, groundY){
    let best = groundY;
    const feet = this.pos.y;
    for(const s of solids){
      if(s.top > feet + STEP_HEIGHT + 0.02) continue;
      if(s.y0 > feet + 0.4) continue;
      if(!this.overlapsCircle(s)) continue;
      if(s.top > best) best = s.top;
    }
    return best;
  }

  blocksHorizontal(solids, feetY, headY){
    const head = headY;
    for(const s of solids){
      if(s.top <= feetY + STEP_HEIGHT) continue;
      if(s.y0 >= head - 0.02) continue;
      if(!this.overlapsCircle(s)) continue;
      return s;
    }
    return null;
  }

  /* axis-separated movement so we slide along walls */
  moveAxis(solids, dx, dz){
    this.pos.x += dx;
    let s = this.blocksHorizontal(solids, this.pos.y, this.pos.y + this.height);
    if(s){
      const left = s.x - s.w/2, right = s.x + s.w/2;
      if(dx > 0) this.pos.x = left - this.radius - 0.001;
      else if(dx < 0) this.pos.x = right + this.radius + 0.001;
    }
    this.pos.z += dz;
    s = this.blocksHorizontal(solids, this.pos.y, this.pos.y + this.height);
    if(s){
      const back = s.z - s.d/2, front = s.z + s.d/2;
      if(dz > 0) this.pos.z = back - this.radius - 0.001;
      else if(dz < 0) this.pos.z = front + this.radius + 0.001;
    }
  }

  update(dt, input, world){
    if(!this.alive) return;
    const solids = world.solids || [];
    const groundY = world.groundY || 0;

    if(input.crouch !== this.crouch){
      if(input.crouch){
        this.crouch = true;
      } else {
        // stand only if there is head room
        const test = Object.assign(Object.create(Object.getPrototypeOf(this)), this);
        test.height = STAND_HEIGHT;
        const blocker = this.blocksHorizontal(solids, this.pos.y, this.pos.y + STAND_HEIGHT);
        if(!blocker) this.crouch = false;
      }
    }
    this.height = this.crouch ? CROUCH_HEIGHT : STAND_HEIGHT;
    this.eyeHeight = this.crouch ? EYE_CROUCH : EYE_STAND;

    const ads = this.adsAmount;
    let speed = this.crouch ? this.crouchSpeed : (input.run ? this.runSpeed : this.walkSpeed);
    speed *= (1 - ads * 0.42);

    const ix = Math.max(-1, Math.min(1, input.right || 0));
    const iz = Math.max(-1, Math.min(1, input.fwd || 0));
    const len = Math.hypot(ix, iz) || 1;
    const nx = ix / len, nz = iz / len;
    const sinY = Math.sin(this.yaw), cosY = Math.cos(this.yaw);
    // forward = (-sin, -cos), right = (cos, -sin)
    let wishX = (-sinY * nz + cosY * nx) * speed;
    let wishZ = (-cosY * nz - sinY * nx) * speed;
    const moving = (Math.abs(ix) > 0.02 || Math.abs(iz) > 0.02);
    this.moving = moving;
    this.sprinting = !!(input.run && !this.crouch && moving && iz > 0.1);

    const accel = this.grounded ? 16 : 4.5;
    this.vel.x += (wishX - this.vel.x) * Math.min(1, accel * dt);
    this.vel.z += (wishZ - this.vel.z) * Math.min(1, accel * dt);
    if(!moving && this.grounded){
      const f = Math.max(0, 1 - 12 * dt);
      this.vel.x *= f; this.vel.z *= f;
    }

    if(input.jump && this.grounded){
      this.vel.y = this.jumpVel;
      this.grounded = false;
      if(this.onJump) this.onJump();
    }
    this.vel.y -= GRAVITY * dt;

    const maxStep = 0.35;
    let moved = 0;
    const dx = this.vel.x * dt, dz = this.vel.z * dt;
    const dist = Math.hypot(dx, dz);
    const steps = Math.max(1, Math.ceil(dist / maxStep));
    for(let i = 0; i < steps; i++){
      this.moveAxis(solids, dx / steps, dz / steps);
    }
    moved = dist;

    const prevY = this.pos.y;
    this.pos.y += this.vel.y * dt;
    const support = this.supportHeight(solids, groundY);
    if(this.pos.y <= support + 0.001 && this.vel.y <= 0){
      if(prevY - support > 0.55 && this.vel.y < -6 && this.onLand) this.onLand(-this.vel.y);
      this.pos.y = support;
      this.vel.y = 0;
      this.grounded = true;
    } else {
      this.grounded = false;
    }
    // stepping up onto a low box while walking
    if(this.grounded) this.pos.y = support;

    if(moving && this.grounded){
      this.bobT += dt * (this.sprinting ? 13 : 9.5);
      this.bobAmt += (1 - this.bobAmt) * Math.min(1, dt * 8);
    } else {
      this.bobAmt += (0 - this.bobAmt) * Math.min(1, dt * 8);
    }

    // recoil recovery
    this.recoil.x += (this.recoil.targetX - this.recoil.x) * Math.min(1, dt * 14);
    this.recoil.y += (this.recoil.targetY - this.recoil.y) * Math.min(1, dt * 14);
    this.recoil.targetX *= Math.max(0, 1 - dt * 8);
    this.recoil.targetY *= Math.max(0, 1 - dt * 8);
    this.shake *= Math.max(0, 1 - dt * 6);
  }

  applyDamage(amount, from){
    if(!this.alive) return 0;
    let dmg = amount;
    if(this.armor > 0){
      const absorbed = Math.min(this.armor, dmg * 0.5);
      this.armor -= absorbed;
      dmg -= absorbed;
    }
    this.hp = Math.max(0, this.hp - dmg);
    this.lastHitBy = from || null;
    this.shake = Math.min(1.6, this.shake + Math.min(0.8, dmg / 40));
    if(this.hp <= 0){ this.alive = false; }
    return dmg;
  }
}

/* --- ray helpers --- */
export function rayAABB(orig, dir, s, maxDist){
  let tmin = 0, tmax = maxDist;
  const min = [s.x - s.w/2, s.y0, s.z - s.d/2];
  const max = [s.x + s.w/2, s.y0 + s.h, s.z + s.d/2];
  const o = [orig.x, orig.y, orig.z];
  const d = [dir.x, dir.y, dir.z];
  for(let i = 0; i < 3; i++){
    const di = d[i];
    if(Math.abs(di) < 1e-8){
      if(o[i] < min[i] || o[i] > max[i]) return null;
      continue;
    }
    let t1 = (min[i] - o[i]) / di;
    let t2 = (max[i] - o[i]) / di;
    if(t1 > t2){ const tmp = t1; t1 = t2; t2 = tmp; }
    if(t1 > tmin) tmin = t1;
    if(t2 < tmax) tmax = t2;
    if(tmin > tmax) return null;
  }
  return tmin;
}

export function rayWorld(orig, dir, solids, maxDist){
  let best = maxDist, hit = null;
  for(const s of solids){
    const t = rayAABB(orig, dir, s, best);
    if(t !== null && t >= 0 && t < best){ best = t; hit = s; }
  }
  return hit ? { dist:best, solid:hit } : null;
}

/* closest point on vertical segment to a ray -> capsule-ish hit test */
export function rayPlayer(orig, dir, target, maxDist){
  if(!target.alive) return null;
  const feet = target.pos.y, top = target.pos.y + target.height;
  const ax = target.pos.x, az = target.pos.z;
  const R = target.radius;
  const oy = orig.y, dy = dir.y;

  // solve for t where the ray is closest to the vertical axis, then refine by distance
  let best = null;
  // sample-free approach: ray vs infinite vertical cylinder
  const ox = orig.x - ax, oz = orig.z - az;
  const dx = dir.x, dz = dir.z;
  const a = dx*dx + dz*dz;
  const b = 2 * (ox*dx + oz*dz);
  const c = ox*ox + oz*oz - R*R;
  if(a < 1e-9){
    if(c > 0) return null;
    const tHit = Math.max(0, Math.min((feet - orig.y) / (dy || 1e-6), (top - orig.y) / (dy || 1e-6)));
    if(tHit <= 0 || tHit > maxDist) return null;
    best = { t:tHit, hs:false };
  } else {
    const disc = b*b - 4*a*c;
    if(disc < 0) return null;
    const sq = Math.sqrt(disc);
    const t1 = (-b - sq) / (2*a);
    const t2 = (-b + sq) / (2*a);
    const candidates = [t1, t2];
    for(const t of candidates){
      if(t <= 0 || t > maxDist) continue;
      const y = orig.y + dy * t;
      if(y < feet - 0.05 || y > top + 0.05) continue;
      if(!best || t < best.t) best = { t, hs:false };
    }
    // head sphere
    const hy = feet + target.height - 0.16;
    const hx = ox, hz = oz, hyy = orig.y - hy;
    const A = dx*dx + dy*dy + dz*dz;
    const B = 2 * (hx*dx + hyy*dy + hz*dz);
    const C = hx*hx + hyy*hyy + hz*hz - 0.30 * 0.30;
    const d2 = B*B - 4*A*C;
    if(d2 >= 0){
      const s2 = Math.sqrt(d2);
      const ts = [(-B - s2) / (2*A), (-B + s2) / (2*A)];
      for(const t of ts){
        if(t <= 0 || t > maxDist) continue;
        if(!best || t < best.t) best = { t, hs:true };
      }
    }
  }
  if(!best) return null;
  const hitY = orig.y + dir.y * best.t;
  const hs = hitY > feet + target.height * 0.80;
  return { dist:best.t, headshot:hs };
}
