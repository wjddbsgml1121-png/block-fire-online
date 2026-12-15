/* BLOCK : FIRE — AI opponents (bots) and zombies */
import * as THREE from 'three';
import { Player, rayWorld } from './player.js';
import { buildCharacter, applyAccent, gripWeapon, charAccent, idleAnim } from '../character.js';
import { WEAPON_BY_ID, DIFFICULTY, CHARACTERS, BOT_NAMES } from '../data.js';

const TEAM_COLOR = { coral:'#ff5b45', blue:'#35a7ff', ffa:'#ffc23c', zombie:'#7bff8a' };

function makeSprite(text, color, opts){
  opts = opts || {};
  const c = document.createElement('canvas');
  const w = 256, h = 64;
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.clearRect(0, 0, w, h);
  g.font = 'bold 30px "Apple SD Gothic Neo","Malgun Gothic",sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineWidth = 6;
  g.strokeStyle = 'rgba(0,0,0,.82)';
  g.strokeText(text, w/2, h/2);
  g.fillStyle = color || '#ffffff';
  g.fillText(text, w/2, h/2);
  const tex = new THREE.CanvasTexture(c);
  if('colorSpace' in tex) tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map:tex, transparent:true, depthTest:true, depthWrite:false, opacity:opts.opacity === undefined ? 1 : opts.opacity });
  const sp = new THREE.Sprite(mat);
  sp.scale.set(1.5, 0.375, 1);
  sp.center.set(0.5, 0);
  return sp;
}

let botCounter = 0;

export class Bot extends Player {
  constructor(opts){
    super(opts);
    this.isBot = true;
    this.def = opts.def || WEAPON_BY_ID.glacier;
    this.diff = DIFFICULTY[opts.difficulty || 'normal'];
    this.kind = opts.kind || 'soldier';     // soldier | zombie
    this.assets = opts.assets;
    this.characterId = opts.character || CHARACTERS[(botCounter++) % CHARACTERS.length].id;
    this.name = opts.name || BOT_NAMES[(botCounter++) % BOT_NAMES.length];
    this.target = null;
    this.thinkAt = 0;
    this.fireAt = 0;
    this.reactionUntil = 0;
    this.ammo = this.def.mag;
    this.reloadEnd = 0;
    this.strafeDir = Math.random() < 0.5 ? 1 : -1;
    this.strafeSwitch = 0;
    this.wander = null;
    this.losCache = { at:0, has:false };
    this.aimError = new THREE.Vector2((Math.random()-0.5) * 0.1, 0);
    this.model = null;
    this.nameSprite = null;
    this.hpBar = null;
    this.hpBarBg = null;
    this.shootTracerCb = null;
    this.deadSince = 0;
    this.speedScale = this.kind === 'zombie' ? 0.85 : 1;
    this.walkPhase = Math.random() * 10;
    this.attackAt = 0;
    if(this.kind === 'zombie'){
      this.maxHp = 120; this.hp = 120;
      this.walkSpeed = 4.6; this.runSpeed = 6.2;
      this.characterId = opts.character || 'nyx';
    } else {
      this.walkSpeed = 5.0; this.runSpeed = 7.0;
    }
    this.stats = { kills:0, deaths:0, score:0, headshots:0 };
  }

  buildModel(scene, shadows){
    if(!this.assets) return;
    const root = buildCharacter(this.assets, this.characterId, { shadows });
    if(!root) return;
    const teamCol = this.kind === 'zombie' ? '#5cff8a' : (this.team === 'coral' ? '#ff5b45' : this.team === 'blue' ? '#35a7ff' : charAccent(this.characterId));
    applyAccent(root, teamCol);
    if(this.kind !== 'zombie' && this.def){
      const gltf = this.assets.weapon(this.def.name, 0);
      if(gltf){
        const model = gripWeapon(gltf, this.def.cls === 'sniper' || this.def.cls === 'rifle' ? 0.95 : 0.38);
        root.updateMatrixWorld(true);
        const ws = new THREE.Vector3();
        root.getWorldScale(ws);
        const sc = ws.x || 1;
        const mount = new THREE.Group();
        mount.scale.setScalar(1 / sc);
        root.add(mount);
        mount.position.set(0.46 / sc, 1.02 / sc, -0.30 / sc);
        const holder = new THREE.Group();
        holder.add(model);
        holder.rotation.set(-0.08, 0.45, -0.06);
        mount.add(holder);
        this.weaponHolder = holder;
      }
    }
    this.model = root;
    this.model.position.copy(this.pos);
    scene.add(root);

    const nameCol = this.kind === 'zombie' ? '#9cff9c' : (this.team === 'coral' ? '#ffb4a6' : this.team === 'blue' ? '#a6d4ff' : '#ffe0a1');
    const label = this.kind === 'zombie' ? 'ZOMBIE' : this.name;
    this.nameSprite = makeSprite(label, nameCol);
    this.nameSprite.position.set(0, 2.06, 0);
    this.model.add(this.nameSprite);

    // health bar (two sprites; fill anchored left)
    const bg = new THREE.Sprite(new THREE.SpriteMaterial({ color:0x101a26, transparent:true, opacity:0.85, depthTest:true, depthWrite:false }));
    bg.scale.set(0.9, 0.07, 1);
    bg.center.set(0.5, 0);
    bg.position.set(0, 1.98, 0);
    this.model.add(bg);
    const fill = new THREE.Sprite(new THREE.SpriteMaterial({ color:this.kind === 'zombie' ? 0x6bff8a : (this.team === 'blue' ? 0x35a7ff : 0xff5b45), transparent:true, depthTest:true, depthWrite:false }));
    fill.scale.set(0.86, 0.05, 1);
    fill.center.set(0, 0);
    fill.position.set(-0.43, 1.99, 0);
    this.model.add(fill);
    this.hpBarBg = bg; this.hpBar = fill;
    if(this.kind === 'zombie' && this.nameSprite) this.nameSprite.visible = false;
  }

  removeModel(scene){
    if(this.model){
      scene.remove(this.model);
      this.model.traverse(o => { if(o.material && o.material.map && o.material.map.dispose) o.material.map.dispose(); });
      this.model = null;
    }
  }

  hasLOS(ctx){
    const now = ctx.now;
    if(now - this.losCache.at < 0.12) return this.losCache.has;
    const from = this.eyePos();
    const to = this.target ? this.target.eyePos() : null;
    let has = false;
    if(to){
      const dir = to.clone().sub(from);
      const dist = dir.length();
      dir.normalize();
      const hit = rayWorld(from, dir, ctx.world.solids, dist - 0.2);
      has = !hit;
    }
    this.losCache = { at:now, has };
    return has;
  }

  pickTarget(ctx){
    let best = null, bestD = Infinity;
    const enemies = this.kind === 'zombie' ? ctx.humans : ctx.enemiesOf(this);
    for(const p of enemies){
      if(!p.alive) continue;
      const d = this.pos.distanceTo(p.pos);
      if(d < bestD){ bestD = d; best = p; }
    }
    this.target = best;
    return best;
  }

  think(dt, ctx){
    if(!this.alive) return;
    const now = ctx.now;
    if(now >= this.thinkAt){
      this.thinkAt = now + 0.22 + Math.random() * 0.16;
      if(!this.target || !this.target.alive) this.pickTarget(ctx);
      else {
        const d = this.pos.distanceTo(this.target.pos);
        if(d > 70) this.pickTarget(ctx);
      }
    }
    const target = this.target;
    let fwd = 0, right = 0, run = false, jump = false;
    let desiredYaw = this.yaw;

    if(target && target.alive){
      const eye = this.eyePos();
      const tp = target.eyePos();
      const dx = tp.x - eye.x, dy = tp.y - eye.y, dz = tp.z - eye.z;
      const flat = Math.hypot(dx, dz);
      desiredYaw = Math.atan2(-dx, -dz);
      const desiredPitch = Math.atan2(dy, Math.max(0.1, flat));
      const los = this.hasLOS(ctx);

      const pref = this.kind === 'zombie' ? 1.6 :
        this.def.cls === 'shotgun' ? 7 : this.def.cls === 'smg' ? 11 :
        this.def.cls === 'sniper' ? 30 : this.def.cls === 'melee' ? 2 : 17;
      const d = this.pos.distanceTo(target.pos);
      if(d > pref + 2) fwd = 1;
      else if(d < pref - 3) fwd = -0.65;
      else fwd = 0.06;
      if(now > this.strafeSwitch){ this.strafeDir *= -1; this.strafeSwitch = now + 0.7 + Math.random(); }
      right = this.strafeDir * 0.75;
      if(!los) right *= 1.4;

      // aim smoothing
      let dyaw = desiredYaw - this.yaw;
      while(dyaw > Math.PI) dyaw -= Math.PI * 2;
      while(dyaw < -Math.PI) dyaw += Math.PI * 2;
      const turn = (this.kind === 'zombie' ? 5.5 : 4.2 + this.diff.aim * 4) * dt;
      this.yaw += Math.max(-turn, Math.min(turn, dyaw));
      this.pitch += Math.max(-turn * 0.6, Math.min(turn * 0.6, desiredPitch - this.pitch));

      // shoot
      if(los && this.kind !== 'zombie') this.tryShoot(dt, ctx, target, Math.abs(dyaw));
      if(this.kind === 'zombie'){
        if(d < 2.2 && now > this.attackAt){
          this.attackAt = now + 1.05;
          if(ctx.onMelee) ctx.onMelee(this, target, 14 + this.diff.dmg * 6);
        }
        if(d > 2 && d < 14 && Math.random() < 0.2) jump = Math.random() < 0.2;
      }
      // reload
      if(this.ammo <= 0 && now > this.reloadEnd){
        this.reloadEnd = now + this.def.reload;
        this.ammo = this.def.mag;
        if(ctx.audio && this.pos.distanceTo(ctx.listener.pos) < 30) ctx.audio.sfx('reload_in', { scale:0.5 });
      }
    } else {
      // wander
      if(!this.wander || now > this.wander.until || this.pos.distanceTo(this.wander.point) < 1.4){
        const sp = ctx.randomSpawn();
        this.wander = { point:new THREE.Vector3(sp.x, 0, sp.z), until:now + 8 };
      }
      const dir = this.wander.point.clone().sub(this.pos);
      dir.y = 0;
      const l = dir.length() || 1;
      dir.divideScalar(l);
      desiredYaw = Math.atan2(-dir.x, -dir.z);
      let dyaw = desiredYaw - this.yaw;
      while(dyaw > Math.PI) dyaw -= Math.PI * 2;
      while(dyaw < -Math.PI) dyaw += Math.PI * 2;
      this.yaw += Math.max(-3 * dt, Math.min(3 * dt, dyaw));
      fwd = 0.85;
      run = false;
    }

    // obstacle avoidance: probe ahead
    const ahead = this.forward.clone().multiplyScalar(1.5);
    const probeFrom = new THREE.Vector3(this.pos.x, this.pos.y + 0.9, this.pos.z);
    const hit = rayWorld(probeFrom, this.forward, ctx.world.solids, 1.5);
    if(hit){
      fwd = 0.15;
      right += 0.9 * this.strafeDir;
      if(Math.random() < 0.06) jump = true;
    }

    this.yaw += this.strafeDir * 0 * dt;
    this.update(dt, { fwd, right, jump, crouch:false, run:true }, ctx.world);
    this.syncModel(dt, ctx);
  }

  tryShoot(dt, ctx, target, angleErr){
    const now = ctx.now;
    if(now < this.reactionUntil) return;
    if(angleErr > 0.22) return;
    if(now < this.fireAt) return;
    if(now < this.reloadEnd) return;
    const def = this.def;
    const interval = 60 / Math.max(1, def.rpm);
    this.fireAt = now + interval * (def.auto ? 1 : 1.15);
    if(this.ammo <= 0) return;
    this.ammo--;
    const dist = this.pos.distanceTo(target.pos);

    // hit probability from skill, range and target movement
    const baseAcc = this.diff.aim;
    const rangeFactor = Math.max(0.25, 1 - dist / (def.range * 1.35));
    const moveFactor = target.moving ? 0.78 : 1;
    let p = baseAcc * rangeFactor * moveFactor;
    p = Math.max(0.06, Math.min(0.94, p));

    const from = this.eyePos();
    const aimPoint = target.eyePos();
    aimPoint.y -= 0.25 + Math.random() * 0.5;
    const dir = aimPoint.clone().sub(from).normalize();
    const missAngle = (1 - p) * 0.09;
    dir.x += (Math.random() - 0.5) * missAngle * 2;
    dir.y += (Math.random() - 0.5) * missAngle;
    dir.z += (Math.random() - 0.5) * missAngle * 2;
    dir.normalize();

    const worldHit = rayWorld(from, dir, ctx.world.solids, def.range * 1.4);
    let end = from.clone().addScaledVector(dir, Math.min(def.range * 1.3, worldHit ? worldHit.dist : def.range * 1.3));
    let didHit = false, hs = false;
    if(!worldHit || worldHit.dist > dist - 0.4){
      if(Math.random() < p){
        didHit = true;
        hs = Math.random() < 0.12;
      }
    }
    if(didHit){
      let dmg = def.dmg * (def.pellets > 1 ? Math.max(1, Math.round(def.pellets * 0.4)) : 1);
      if(dist > def.range) dmg *= def.falloff;
      if(hs) dmg *= def.hs;
      dmg *= this.diff.dmg;
      if(ctx.onBotHit) ctx.onBotHit(this, target, Math.round(dmg), hs, def);
      end = target.eyePos();
    }
    if(ctx.engine){
      ctx.engine.spawnTracer(from, end, this.team === 'blue' ? 0x9fd4ff : 0xffc9a0);
    }
    if(ctx.audio && ctx.listener && this.pos.distanceTo(ctx.listener.pos) < 45){
      const snd = def.cls === 'pistol' ? 'shoot_pistol' : def.cls === 'smg' ? 'shoot_smg' : def.cls === 'shotgun' ? 'shoot_shotgun' : def.cls === 'sniper' ? 'shoot_sniper' : 'shoot_rifle';
      ctx.audio.sfx(snd, { scale: Math.max(0.18, 1 - this.pos.distanceTo(ctx.listener.pos) / 50) });
    }
  }

  syncModel(dt, ctx){
    if(!this.model) return;
    if(!this.alive){
      this.model.visible = false;
      return;
    }
    this.model.visible = true;
    this.model.position.copy(this.pos);
    // the character GLB faces +Z in model space; yaw 0 looks toward -Z
    this.model.rotation.y = this.yaw + Math.PI;
    this.walkPhase += dt * (this.moving ? 8 : 2);
    const bob = this.moving ? Math.abs(Math.sin(this.walkPhase)) * 0.05 : Math.sin(this.walkPhase * 0.5) * 0.012;
    this.model.position.y = this.pos.y + bob;
    this.model.rotation.z = this.moving ? Math.sin(this.walkPhase) * 0.03 : 0;
    if(this.kind === 'zombie'){
      this.model.rotation.x = 0.14 + Math.sin(this.walkPhase) * 0.02;
    }
    if(this.weaponHolder){
      this.weaponHolder.rotation.z = -0.1 + Math.sin(this.walkPhase * 0.8) * 0.03;
    }
    if(this.hpBar){
      const ratio = Math.max(0, this.hp / this.maxHp);
      this.hpBar.scale.x = 0.86 * ratio;
      this.hpBar.material.color.set(this.kind === 'zombie' ? 0x6bff8a : (ratio > 0.5 ? (this.team === 'blue' ? 0x35a7ff : 0xff5b45) : ratio > 0.25 ? 0xffc23c : 0xff4757));
    }
    if(this.nameSprite){
      const dist = ctx.listener ? this.pos.distanceTo(ctx.listener.pos) : 20;
      this.nameSprite.visible = dist < 40;
      if(this.hpBarBg) this.hpBarBg.visible = dist < 40;
      if(this.hpBar) this.hpBar.visible = dist < 40;
    }
  }
}
