/* BLOCK : FIRE — match runtime: modes, spawning, damage, scoring, results */
import * as THREE from 'three';
import { Engine } from './engine.js';
import { Input } from './input.js';
import { HUD } from './hud.js';
import { Player, rayWorld, rayPlayer, rayAABB } from './player.js';
import { WeaponSystem, bestSkinStage } from './weapons.js';
import { Bot } from './bots.js';
import { buildMap } from './maps.js';
import { buildCharacter, applyAccent, applyCosmetics, gripWeapon } from '../character.js';
import { $, el, esc } from '../ui.js';
import { MODE_BY_ID, WEAPON_BY_ID, DIFFICULTY, MAPS, CHARACTERS } from '../data.js';

const TEAM_LABEL = { coral:'CORAL', blue:'BLUE', ffa:'FFA', zombie:'ZOMBIE' };

function angleLerp(a, b, t){
  let d = b - a;
  while(d > Math.PI) d -= Math.PI * 2;
  while(d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

class RemoteAvatar extends Player {
  constructor(info, assets){
    super({ id:info.id, name:info.name, team:info.team || 'ffa' });
    this.assets = assets;
    this.characterId = info.character || 'frost';
    this.targetPos = new THREE.Vector3();
    this.targetYaw = 0;
    this.model = null;
    this.nameSprite = null;
    this.isRemote = true;
  }
  build(scene, shadows){
    const root = buildCharacter(this.assets, this.characterId, { shadows });
    if(!root) return;
    applyAccent(root, this.team === 'blue' ? '#35a7ff' : this.team === 'coral' ? '#ff5b45' : '#ffc23c');
    this.model = root;
    root.position.copy(this.pos);
    scene.add(root);
    const c = document.createElement('canvas');
    c.width = 256; c.height = 64;
    const g = c.getContext('2d');
    g.font = 'bold 30px "Apple SD Gothic Neo","Malgun Gothic",sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 6; g.strokeStyle = 'rgba(0,0,0,.8)';
    g.strokeText(this.name, 128, 32);
    g.fillStyle = this.team === 'blue' ? '#a6d4ff' : '#ffb4a6';
    g.fillText(this.name, 128, 32);
    const tex = new THREE.CanvasTexture(c);
    if('colorSpace' in tex) tex.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map:tex, transparent:true, depthTest:false, depthWrite:false }));
    sp.scale.set(1.5, 0.375, 1);
    sp.center.set(0.5, 0);
    sp.position.set(0, 2.06, 0);
    root.add(sp);
    this.nameSprite = sp;
  }
  sync(dt){
    if(!this.model) return;
    this.model.visible = this.alive;
    this.pos.lerp(this.targetPos, Math.min(1, dt * 12));
    this.yaw = angleLerp(this.yaw, this.targetYaw, Math.min(1, dt * 12));
    this.model.position.copy(this.pos);
    this.model.rotation.y = this.yaw + Math.PI;
  }
}

export class Match {
  constructor(app, config){
    this.app = app;
    this.config = config;
    this.mode = MODE_BY_ID[config.mode] || MODE_BY_ID.tdm;
    this.mapInfo = MAPS.find(m => m.id === config.mapId) || MAPS[0];
    this.state = 'idle';
    this.paused = false;
    this.timeLeft = config.timeLimit || 300;
    this.scoreLimit = config.scoreLimit || 30;
    this.bots = [];
    this.remotes = [];
    this.projectiles = [];
    this.targets = [];
    this.scoreCoral = 0;
    this.scoreBlue = 0;
    this.round = 0;
    this.zombieWave = 0;
    this.intermission = 0;
    this.net = config.net || null;
    this.online = !!config.net;
    this.roundsCleared = 0;
    this.matchStart = 0;
    this.lastNetSend = 0;
    this.killsByWeapon = {};
    this.headshots = 0;
    this.reloadsDone = 0;
    this.endReason = '';
    this.respawnAt = 0;
    this.invulnUntil = 0;
    this.shots = 0;
  }

  /* ---------------- setup ---------------- */
  start(){
    const app = this.app;
    const canvas = $('#game-canvas');
    this.engine = new Engine(canvas, app.store.settings, app.assets);
    this.built = buildMap(this.mapInfo.id, app.assets);
    this.engine.loadMap(this.built);
    this.world = { solids:this.built.solids, groundY:this.built.groundY, bounds:this.built.bounds };

    this.hud = new HUD();
    this.hud.setMap(this.built);
    this.hud.reset();

    const isTeam = this.mode.team;
    const pteam = this.mode.id === 'zombie' ? 'coral' : (isTeam ? 'coral' : 'ffa');
    this.player = new Player({ name:app.store.profile.name || '플레이어', team:pteam, id:'me' });
    this.player.isLocal = true;
    this.weapons = new WeaponSystem(app.store.profile);
    this.weapons.onReloaded = () => { this.reloadsDone++; app.audio.sfx('reload_in'); };

    this.input = new Input(canvas, app.store.settings, app.ui.isTouch);
    this.bindInput();

    // spawn
    const sp = this.pickSpawn(pteam);
    this.player.spawn(sp);
    this.engine.vm.setWeapon(this.weapons.def.name, this.weapons.skinStage);
    this.engine.currentWeapon = this.weapons.def;
    this.hud.setWeapons(this.weapons.slots, this.weapons.slot, this.weapons.state);

    // bots / online
    if(this.online){
      this.setupOnline();
    } else {
      this.spawnBots();
      if(this.mode.id === 'practice' && this.config.practiceKind === 'range') this.spawnTargets();
      if(this.mode.id === 'zombie') this.startZombieWave(1);
    }

    app.audio.startBgm('combat');
    app.audio.ambience(this.built.ambience || 'tide');
    app.audio.sfx('spawn');
    this.hud.banner(this.mapInfo.name, this.mapInfo.sub, 2200);

    this.matchStart = performance.now() / 1000;
    this.state = 'running';
    this.engine.resize();
    this.hud.setWeapons(this.weapons.slots, this.weapons.slot, this.weapons.state);
    this.bindOverlayButtons();
    this.loop();
    this.input.requestLock();
  }

  bindOverlayButtons(){
    const resume = $('#pause-resume');
    if(resume) resume.onclick = () => this.resume();
    const quit = $('#pause-quit');
    if(quit) quit.onclick = () => { this.dispose(); this.app.leaveMatch(); };
    const settings = $('#pause-settings');
    if(settings) settings.onclick = () => { this.dispose(); this.app.openSettingsFromMatch(this.config); };
    const again = $('#res-again');
    if(again) again.onclick = () => { const c = Object.assign({}, this.config); this.dispose(); this.app.startMatch(c); };
    const lobby = $('#res-lobby');
    if(lobby) lobby.onclick = () => { this.dispose(); this.app.leaveMatch(); };
    const sbClose = $('#sb-close');
    if(sbClose) sbClose.onclick = () => this.hud.scoreboard(false);
  }

  bindInput(){
    const inp = this.input;
    inp.on('fireStart', () => this.tryShoot(true));
    inp.on('fireEnd', () => {});
    inp.on('reload', () => this.tryReload());
    inp.on('slot', n => {
      if(n === -1) this.weapons.next();
      else this.weapons.switchTo(n);
      this.engine.vm.setWeapon(this.weapons.def.name, this.weapons.skinStage);
      this.hud.setWeapons(this.weapons.slots, this.weapons.slot, this.weapons.state);
      this.app.audio.sfx('click');
    });
    inp.on('pause', () => this.togglePause());
    inp.on('scoreboard', open => {
      if(open) this.hud.scoreboard(true, this.scoreboardData());
      else this.hud.scoreboard(false);
    });
    inp.on('ads', () => {});
    inp.onLockChange = locked => {
      if(locked){ this.hadLock = true; return; }
      // only pause when we actually had the pointer locked (Esc) - not when the browser denies it
      if(this.hadLock && this.state === 'running' && !this.app.ui.isTouch && !this.paused) this.pause();
    };
  }

  /* pick the least-crowded spawn that is not on top of anyone */
  pickSpawn(team){
    const s = this.built.spawns;
    let list = s.ffa;
    if(team === 'coral' && s.coral && s.coral.length) list = s.coral;
    else if(team === 'blue' && s.blue && s.blue.length) list = s.blue;
    if(!list || !list.length) list = s.ffa;
    const fighters = this.allFighters().filter(f => f.alive);
    let best = list[0], bestD = -1;
    for(const c of list){
      let minD = 999;
      for(const f of fighters) minD = Math.min(minD, Math.hypot(f.pos.x - c.x, f.pos.z - c.z));
      minD += Math.random() * 1.5;
      if(minD > bestD){ bestD = minD; best = c; }
    }
    if(bestD < 2.2){
      // every point is crowded: nudge sideways so bodies do not overlap
      const a = Math.random() * Math.PI * 2;
      return { x:best.x + Math.cos(a) * 2.4, y:0, z:best.z + Math.sin(a) * 2.4, yaw:best.yaw || 0 };
    }
    return { x:best.x, y:0, z:best.z, yaw:best.yaw || 0 };
  }

  /* true when a point is not inside any solid and has room around it */
  pointClear(x, z, r){
    r = r || 0.6;
    for(const s of this.world.solids){
      if(s.top < 0.4) continue;
      if(x > s.x - s.w/2 - r && x < s.x + s.w/2 + r && z > s.z - s.d/2 - r && z < s.z + s.d/2 + r) return false;
    }
    return true;
  }

  botCount(){
    const max = Math.min(10, this.config.maxPlayers || 10);
    if(this.config.bots === 2) return max - 1;
    return Math.max(0, max - 1);
  }

  spawnBots(){
    const cfg = this.config;
    const count = this.mode.id === 'practice' && cfg.practiceKind !== 'bots' ? 0 : this.botCount();
    if(count <= 0) return;
    const diff = cfg.difficulty || 'normal';
    const pool = Object.keys(WEAPON_BY_ID);
    for(let i = 0; i < count; i++){
      let team = 'ffa';
      if(this.mode.team){
        // player is coral, so roughly half go blue
        team = (i % 2 === 0) ? 'blue' : 'coral';
      }
      const defId = pool[Math.floor(Math.random() * pool.length)];
      const def = WEAPON_BY_ID[defId];
      const char = CHARACTERS[Math.floor(Math.random() * CHARACTERS.length)].id;
      const sp = this.pickSpawn(team);
      const bot = new Bot({
        id:'bot' + i, name:null, team, def, difficulty:diff,
        assets:this.app.assets, x:sp.x, z:sp.z, yaw:sp.yaw, character:char
      });
      bot.spawn(sp);
      bot.buildModel(this.engine.scene, this.engine.settings.shadow > 0);
      this.bots.push(bot);
    }
  }

  spawnTargets(){
    // find a clear line in front of a spawn point
    const list = this.built.spawns.ffa.concat(this.built.spawns.coral || []);
    let base = null;
    for(const c of list){
      const yaw = c.yaw || 0;
      const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
      let ok = true;
      for(let d = 4; d <= 16; d += 2){
        if(!this.pointClear(c.x + fx * d, c.z + fz * d, 1.6)){ ok = false; break; }
      }
      if(ok){ base = { x:c.x, z:c.z, yaw }; break; }
    }
    if(!base) base = { x:0, z:0, yaw:0 };
    const fx = -Math.sin(base.yaw), fz = -Math.cos(base.yaw);
    const rx = Math.cos(base.yaw), rz = -Math.sin(base.yaw);
    for(let i = 0; i < 6; i++){
      const off = (i - 2.5) * 2.6;
      const dist = 9 + (i % 3) * 2.2;
      const px = base.x + fx * dist + rx * off;
      const pz = base.z + fz * dist + rz * off;
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.9, 0.9, 0.14),
        new THREE.MeshStandardMaterial({ color:new THREE.Color(i % 2 ? '#ff8a3c' : '#35a7ff'), emissive:new THREE.Color(i % 2 ? '#ff5b20' : '#1360a8'), emissiveIntensity:0.45, roughness:0.5 })
      );
      mesh.position.set(px, 1.4, pz);
      mesh.rotation.y = base.yaw + Math.PI;
      this.engine.scene.add(mesh);
      this.targets.push({ mesh, hp:3, phase:i * 0.8, alive:true, radius:1.4 + (i % 3) * 0.8, speed:0.6 + i * 0.08, center:new THREE.Vector3(px, 1.4, pz) });
    }
    // stand the player where the targets are in front of them
    this.player.spawn({ x:base.x - fx * 2, y:0, z:base.z - fz * 2, yaw:base.yaw });
    this.hud.banner('사격 훈련장', '움직이는 표적을 맞혀 보세요', 2400);
  }

  startZombieWave(n){
    this.zombieWave = n;
    const count = 3 + n * 2;
    for(let i = 0; i < count; i++){
      const sp = this.built.spawns.ffa[Math.floor(Math.random() * this.built.spawns.ffa.length)];
      const bot = new Bot({
        id:'z' + n + '_' + i, name:'ZOMBIE', team:'zombie', kind:'zombie',
        def:null, difficulty: n > 3 ? 'hard' : n > 1 ? 'normal' : 'easy',
        assets:this.app.assets, x:sp.x, z:sp.z, yaw:sp.yaw
      });
      bot.spawn({ x:sp.x, y:0, z:sp.z, yaw:sp.yaw });
      bot.maxHp = 90 + n * 42; bot.hp = bot.maxHp;
      bot.buildModel(this.engine.scene, this.engine.settings.shadow > 0);
      this.bots.push(bot);
    }
    this.hud.banner('라운드 ' + n, '좀비 ' + count + '마리', 2400);
    this.app.audio.sfx('zombie');
  }

  /* ---------------- online ---------------- */
  applySnapshot(msg){
    if(!msg) return;
    if(msg.scores){
      this.scoreCoral = msg.scores.coral || 0;
      this.scoreBlue = msg.scores.blue || 0;
    }
    if(typeof msg.timeLeft === 'number' && this.mode.id !== 'practice' && this.mode.id !== 'free') this.timeLeft = msg.timeLeft;
    const ids = new Set();
    for(const p of msg.players || []){
      ids.add(p.id);
      if(p.id === (this.net && this.net.selfId)){
        // the server owns spawning: adopt its position at the first snapshot / after a respawn
        if(p.pos && (!this.syncedOnce || this.needsServerPos)){
          this.player.pos.set(p.pos[0], p.pos[1], p.pos[2]);
          this.player.vel.set(0, 0, 0);
          this.syncedOnce = true;
          this.needsServerPos = false;
        }
        if(typeof p.hp === 'number' && p.hp !== this.player.hp){
          const dmg = this.player.hp - p.hp;
          if(dmg > 0 && this.player.alive){
            this.hud.damageFrom(this.player.pos, this.player);
            this.app.audio.sfx('hurt');
          }
          this.player.hp = p.hp;
        }
        if(p.alive === false && this.player.alive){ this.player.alive = false; this.respawnAt = performance.now()/1000 + 3.2; }
        if(p.alive === true && !this.player.alive && this.mode.id !== 'survival'){
          if(p.pos) this.player.pos.set(p.pos[0], p.pos[1], p.pos[2]);
          this.player.vel.set(0, 0, 0);
          this.player.alive = true;
          this.player.hp = p.hp || this.player.maxHp;
          this.player.crouch = false;
          this.weapons.refill();
          this.invulnUntil = performance.now()/1000 + 1.2;
          this.hud.showRespawn(0, false);
        }
        this.player.kills = p.kills || 0;
        this.player.deaths = p.deaths || 0;
        this.player.score = p.score || 0;
        continue;
      }
      let r = this.remotes.find(x => x.id === p.id);
      if(!r){
        this.addRemote({ id:p.id, name:p.name, character:p.character, team:p.team });
        r = this.remotes.find(x => x.id === p.id);
      }
      if(!r) continue;
      r.name = p.name || r.name;
      r.team = p.team || r.team;
      if(p.pos) r.targetPos.set(p.pos[0], p.pos[1], p.pos[2]);
      r.targetYaw = typeof p.yaw === 'number' ? p.yaw : r.targetYaw;
      r.hp = p.hp; r.alive = p.alive !== false;
      r.kills = p.kills || 0; r.deaths = p.deaths || 0;
    }
    for(const r of this.remotes.slice()){
      if(!ids.has(r.id)) this.removeRemote(r.id);
    }
  }

  setupOnline(){
    const net = this.net;
    this.remotes = [];
    if(net && net.room){
      const me = net.selfId;
      for(const p of net.room.players || []){
        if(p.id === me) {
          this.player.name = p.name || this.player.name;
          this.player.team = p.team || this.player.team;
          continue;
        }
        this.addRemote(p);
      }
    }
    if(net) net.bindMatch(this);
  }

  addRemote(info){
    if(this.remotes.find(r => r.id === info.id)) return;
    const r = new RemoteAvatar(info, this.app.assets);
    const sp = this.pickSpawn(info.team || 'blue');
    r.spawn(sp);
    r.targetPos.copy(r.pos);
    r.build(this.engine.scene, this.engine.settings.shadow > 0);
    this.remotes.push(r);
  }
  removeRemote(id){
    const i = this.remotes.findIndex(r => r.id === id);
    if(i >= 0){
      const r = this.remotes[i];
      if(r.model) this.engine.scene.remove(r.model);
      this.remotes.splice(i, 1);
    }
  }

  /* ---------------- loop ---------------- */
  loop(){
    if(this.state === 'disposed') return;
    this.raf = requestAnimationFrame(() => this.loop());
    const now = performance.now();
    let dt = (now - (this.lastNow || now)) / 1000;
    this.lastNow = now;
    if(!isFinite(dt) || dt <= 0) dt = 0.016;
    dt = Math.min(dt, 0.05);
    try{
      if(this.state === 'running' && !this.paused) this.update(dt);
      this.engine.update(dt);
      this.engine.render(this.player);
    }catch(err){
      console.error('match loop error', err);
      this.state = 'error';
    }
  }

  update(dt){
    const now = performance.now() / 1000;
    const app = this.app;
    const p = this.player;
    const inp = this.input;

    // look
    const look = inp.takeLook();
    if(p.alive){
      p.yaw -= look.x;
      p.pitch -= look.y;
      p.pitch = Math.max(-1.45, Math.min(1.45, p.pitch));
      if(app.store.settings.gyro && app.ui.isTouch){
        const g = inp.gyro;
        if(g.x || g.y){
          p.yaw -= (g.x || 0) * 0.00004;
          p.pitch -= (g.y || 0) * 0.00004;
        }
      }
      this.applyAimAssist(dt);
    }

    // ADS
    const wantAds = inp.ads && p.alive;
    const adsSpeed = 11;
    p.adsAmount += ((wantAds ? 1 : 0) - p.adsAmount) * Math.min(1, dt * adsSpeed);

    // movement
    const mv = inp.move;
    p.update(dt, {
      fwd:mv.fwd, right:mv.right, jump:inp.jumping, crouch:inp.crouch, run:inp.run
    }, this.world);

    // fell out of the map
    if(p.pos.y < (this.built.killY || -10)) this.killPlayer(p, null, '추락', false);

    // weapons
    this.weapons.update(dt, p, p.adsAmount, p.moving);
    if(p.alive && inp.firing){
      const def = this.weapons.def;
      if(def.auto || !this.semiLatch) this.tryShoot(false);
      this.semiLatch = true;
    }
    if(!inp.firing) this.semiLatch = false;

    // viewmodel
    this.engine.currentWeapon = this.weapons.def;
    this.engine.vm.update(dt, {
      ads:p.adsAmount,
      moving:p.moving,
      sprint:p.sprinting,
      reloading:this.weapons.reloading,
      reloadProgress:this.weapons.reloadProgress,
      t:now
    });

    // bots
    const ctx = this.botContext(now);
    for(const b of this.bots){
      if(!b.alive){
        if(this.mode.id !== 'survival' && this.mode.id !== 'zombie' && now - b.deadSince > 3.2) this.respawnBot(b);
        continue;
      }
      b.think(dt, ctx);
    }
    for(const r of this.remotes) r.sync(dt);

    this.updateProjectiles(dt);
    this.updateTargets(dt, now);

    // online sync
    if(this.online && this.net && this.net.connected){
      if(now - this.lastNetSend > 0.05){
        this.lastNetSend = now;
        this.net.sendInput(p, this.weapons.slot);
      }
    }

    // timers / win conditions
    if(this.mode.id === 'practice' || this.mode.id === 'free'){
      this.timeLeft = Math.max(0, this.timeLeft);
    } else {
      this.timeLeft -= dt;
    }
    if(this.mode.id === 'zombie'){
      const aliveZ = this.bots.filter(b => b.kind === 'zombie' && b.alive).length;
      const leftZ = this.bots.filter(b => b.kind === 'zombie').length;
      if(this.intermission > 0){
        this.intermission -= dt;
        if(this.intermission <= 0){
          this.startZombieWave(this.zombieWave + 1);
        }
      } else if(aliveZ === 0 && leftZ > 0){
        this.roundsCleared = Math.max(this.roundsCleared, this.zombieWave);
        this.intermission = 5;
        this.hud.banner('라운드 클리어', '다음 웨이브 준비', 3000);
        app.audio.sfx('win');
        app.store.bumpMission('zombieRounds', 1);
        this.zombieWaveDone = true;
      }
    }
    if(this.timeLeft <= 0 && this.mode.id !== 'practice' && this.mode.id !== 'free' && this.mode.id !== 'zombie'){
      this.endMatch('시간 종료');
      return;
    }
    if(this.mode.id === 'zombie' && this.zombieWave >= 6 && this.bots.filter(b => b.alive).length === 0 && this.intermission <= 0){
      this.endMatch('생존 성공');
      return;
    }
    if((this.mode.id === 'dm' || this.mode.id === 'tdm') && this.config.scoreLimit){
      const top = this.mode.team ? Math.max(this.scoreCoral, this.scoreBlue) : this.topScore();
      if(top >= this.config.scoreLimit){ this.endMatch('목표 점수 달성'); return; }
    }

    // respawn countdown
    if(!p.alive){
      const left = Math.max(0, this.respawnAt - now);
      if(this.mode.id === 'survival'){
        // handled by endMatch
      } else {
        this.hud.showRespawn(left, true);
        if(left <= 0) this.respawnPlayer();
      }
    } else {
      this.hud.showRespawn(0, false);
    }

    // HUD state
    this.hud.update({
      player:p,
      def:this.weapons.def,
      ammo:this.weapons.ammo,
      reserve:this.weapons.reserve,
      reloading:this.weapons.reloading,
      reloadProgress:this.weapons.reloadProgress,
      spread:this.weapons.spreadKick * 0.6 + (this.weapons.def.spread / 100) * 6,
      ads:p.adsAmount,
      slot:this.weapons.slot,
      typeLabel:(this.weapons.def.cls || 'rifle').toUpperCase ? this.weaponTypeLabel(this.weapons.def) : '',
      timeLeft:this.timeLeft,
      scoreCoral:this.scoreCoral,
      scoreBlue:this.scoreBlue,
      modeLabel:this.mode.name + ' · ' + this.mapInfo.name,
      bots:this.bots.concat(this.remotes)
    }, dt * 1000);

    if(this.hud.el.scoreboard.classList.contains('on') && Math.floor(now * 2) % 2 === 0){
      this.hud.renderScoreboard(this.scoreboardData());
    }
  }

  weaponTypeLabel(def){
    const map = { pistol:'권총', rifle:'소총', smg:'기관단총', shotgun:'샷건', sniper:'저격총', melee:'근접', gadget:'가젯' };
    return map[def.cls] || '무기';
  }

  topScore(){
    let best = this.player.score;
    for(const b of this.bots) best = Math.max(best, b.score);
    return best;
  }

  allFighters(){
    return [this.player].concat(this.bots).concat(this.remotes);
  }
  isEnemy(a, b){
    if(a === b) return false;
    if(this.mode.id === 'zombie') return (a.kind === 'zombie') !== (b.kind === 'zombie');
    if(this.mode.team) return a.team !== b.team;
    return true;
  }

  botContext(now){
    const self = this;
    const fighters = this.allFighters();
    return {
      now, world:this.world, engine:this.engine, audio:this.app.audio, listener:this.player,
      humans:fighters.filter(f => f.kind !== 'zombie'),
      enemiesOf(bot){ return fighters.filter(f => self.isEnemy(bot, f)); },
      randomSpawn(){
        const list = self.built.spawns.ffa;
        return list[Math.floor(Math.random() * list.length)];
      },
      onBotHit(bot, target, dmg, hs, def){
        self.applyDamage(target, dmg, bot, def.name, hs);
      },
      onMelee(bot, target, dmg){
        self.applyDamage(target, dmg, bot, 'MELEE', false);
        if(self.app.audio && self.player.pos.distanceTo(bot.pos) < 30) self.app.audio.sfx('hurt', { scale:0.5 });
      }
    };
  }

  /* ---------------- shooting ---------------- */
  tryReload(){
    if(this.weapons.reload()){
      this.app.audio.sfx('reload_out');
    } else {
      this.app.audio.sfx('dry');
    }
  }

  tryShoot(fromClick){
    const p = this.player;
    if(!p.alive || this.paused) return;
    const def = this.weapons.def;
    if(def.cls === 'gadget'){
      if(!this.weapons.canFire()) return;
      const now = performance.now() / 1000;
      if(now < this.switchLockUntil) return;
      const shot = this.weapons.fire(p, p.adsAmount, p.moving);
      if(!shot) return;
      this.throwGadget(def, p);
      this.app.audio.sfx('shoot_melee');
      return;
    }
    const shot = this.weapons.fire(p, p.adsAmount, p.moving);
    if(!shot){
      if(this.weapons.ammo === 0 && !this.weapons.reloading) this.app.audio.sfx('dry');
      return;
    }
    const now = performance.now() / 1000;
    this.shots += shot.shots.length;
    const targets = this.allFighters().filter(t => t.alive && this.isEnemy(p, t));
    let anyHit = false, anyKill = false;

    for(const s of shot.shots){
      const wallHit = rayWorld(s.origin, s.dir, this.world.solids, def.range * 2.2);
      let best = wallHit ? { dist:wallHit.dist, kind:'wall' } : { dist:def.range * 2, kind:'none' };
      for(const t of targets){
        const h = rayPlayer(s.origin, s.dir, t, best.dist);
        if(h && h.dist < best.dist){ best = { dist:h.dist, kind:'player', player:t, hs:h.headshot }; }
      }
      // practice targets
      for(const tg of this.targets){
        if(!tg.alive) continue;
        const box = { x:tg.mesh.position.x, y0:tg.mesh.position.y - 0.45, z:tg.mesh.position.z, w:0.9, d:0.9, h:0.9 };
        const tHit = rayAABB(s.origin, s.dir, box, best.dist);
        if(tHit !== null && tHit < best.dist){ best = { dist:tHit, kind:'target', target:tg }; }
      }
      const end = s.origin.clone().addScaledVector(s.dir, Math.min(best.dist, def.range * 2));
      this.engine.spawnTracer(s.origin, end, 0xfff2c4);
      if(best.kind === 'wall'){
        this.engine.spawnImpact(end, 0xffd07a);
      } else if(best.kind === 'player'){
        this.engine.spawnImpact(end, 0xff6b5b);
        anyHit = true;
        if(!this.online){
          const dist = best.dist;
          let dmg = def.dmg;
          if(dist > def.range) dmg *= def.falloff;
          if(best.hs) dmg *= def.hs;
          const dmgInt = Math.max(1, Math.round(dmg));
          this.applyDamage(best.player, dmgInt, p, def.name, best.hs);
          if(!best.player.alive) anyKill = true;
        }
      } else if(best.kind === 'target'){
        anyHit = true;
        this.hitTarget(best.target);
      }
    }
    if(anyHit){ this.hud.hitmarker(anyKill); this.app.audio.sfx(anyKill ? 'hit_kill' : 'hit'); }
    // recoil
    p.recoil.targetY += (def.recoil || 1) * (p.adsAmount > 0.5 ? 0.0025 : 0.0055);
    p.recoil.targetX += (Math.random() - 0.5) * (def.recoil || 1) * 0.0035;
    p.shake = Math.min(1.2, p.shake + (def.recoil || 1) * 0.08 * ((this.app.store.settings.shake || 0) / 2));
    // sound + viewmodel
    const snd = def.cls === 'pistol' ? 'shoot_pistol' : def.cls === 'smg' ? 'shoot_smg' : def.cls === 'shotgun' ? 'shoot_shotgun' : def.cls === 'sniper' ? 'shoot_sniper' : def.cls === 'melee' ? 'shoot_melee' : 'shoot_rifle';
    this.app.audio.sfx(snd);
    this.engine.vm.fire();
    if(this.online && this.net) this.net.sendFire(p, def, shot.shots);
    this.hud.setWeapons(this.weapons.slots, this.weapons.slot, this.weapons.state);
  }

  hitTarget(tg){
    tg.hp -= 1;
    if(tg.hp <= 0){
      tg.alive = false;
      tg.mesh.visible = false;
      this.player.score += 10;
      this.hud.streak('표적 명중 +10');
      setTimeout(() => {
        if(this.state !== 'running') return;
        tg.alive = true; tg.hp = 3; tg.mesh.visible = true;
      }, 1600);
    }
  }

  throwGadget(def, p){
    const g = def.gadget;
    if(!g) return;
    const mesh = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.16, 0),
      new THREE.MeshStandardMaterial({ color:new THREE.Color(def.cls === 'gadget' ? '#9fe8ff' : '#ffd166'), emissive:new THREE.Color('#66ccff'), emissiveIntensity:0.8 })
    );
    const start = p.eyePos();
    const dir = p.aimDir();
    mesh.position.copy(start);
    this.engine.scene.add(mesh);
    this.projectiles.push({
      mesh, pos:start.clone(), vel:dir.multiplyScalar(22).add(new THREE.Vector3(0, 5.2, 0)),
      def, at:performance.now() / 1000 + 2.6, from:p, team:p.team
    });
  }

  updateProjectiles(dt){
    const now = performance.now() / 1000;
    for(let i = this.projectiles.length - 1; i >= 0; i--){
      const pr = this.projectiles[i];
      pr.vel.y -= 21 * dt;
      pr.pos.addScaledVector(pr.vel, dt);
      pr.mesh.position.copy(pr.pos);
      pr.mesh.rotation.x += dt * 12;
      const ground = 0;
      let hitGround = pr.pos.y <= ground + 0.1;
      let hitWall = false;
      if(!hitGround){
        const box = { x:pr.pos.x, y0:pr.pos.y - 0.12, z:pr.pos.z, w:0.24, d:0.24, h:0.24 };
        for(const s of this.world.solids){
          if(pr.pos.x > s.x - s.w/2 && pr.pos.x < s.x + s.w/2 &&
             pr.pos.z > s.z - s.d/2 && pr.pos.z < s.z + s.d/2 &&
             pr.pos.y < s.top && pr.pos.y > s.y0){ hitWall = true; break; }
        }
      }
      if(hitGround || hitWall || now > pr.at){
        this.explodeGadget(pr);
        this.engine.scene.remove(pr.mesh);
        pr.mesh.geometry.dispose(); pr.mesh.material.dispose();
        this.projectiles.splice(i, 1);
      }
    }
  }

  explodeGadget(pr){
    const g = pr.def.gadget;
    this.app.audio.sfx(g.kind === 'heal' ? 'coin' : 'grenade');
    this.engine.addZone(g.kind, pr.pos, g.radius, g.duration || 4);
    const fighters = this.allFighters();
    for(const f of fighters){
      if(!f.alive) continue;
      const d = Math.hypot(f.pos.x - pr.pos.x, f.pos.z - pr.pos.z);
      if(d > g.radius) continue;
      const isAlly = !this.isEnemy(pr.from, f);
      if(g.kind === 'heal'){
        if(isAlly){ f.hp = Math.min(f.maxHp, f.hp + (g.heal || 10) * (g.duration || 5) * 0.5); }
      } else if(f !== pr.from){
        const falloff = 1 - d / g.radius;
        if(g.kind === 'fire'){
          f.hp -= Math.max(1, Math.round((g.dps || 8) * (g.duration || 5) * 0.25 * falloff));
          if(f.hp <= 0) this.killPlayer(f, pr.from, pr.def.name, false);
        } else {
          this.applyDamage(f, Math.round(pr.def.dmg * (0.5 + falloff * 0.5)), pr.from, pr.def.name, false);
        }
        if(g.slow) f.slowed = true;
      }
    }
  }

  /* ---------------- damage ---------------- */
  applyDamage(target, dmg, source, weaponName, headshot){
    if(!target || !target.alive) return;
    const now = performance.now() / 1000;
    if(target.isLocal && now < this.invulnUntil) return;
    const dealt = target.applyDamage(dmg, source);
    if(headshot && source === this.player) this.headshots++;
    if(target.isLocal){
      this.hud.damageFrom(source ? source.pos : target.pos, target);
      const flash = $('#screen-flash');
      if(flash){ flash.classList.add('on'); setTimeout(() => flash.classList.remove('on'), 110); }
      this.app.audio.sfx('hurt');
    }
    if(target.alive) return;
    this.killPlayer(target, source, weaponName, headshot);
  }

  killPlayer(victim, killer, weaponName, headshot){
    if(!victim.alive) return;
    victim.alive = false;
    victim.deaths++;
    victim.deadSince = performance.now() / 1000;
    if(killer && killer !== victim){
      killer.kills++;
      killer.score += 100 + (headshot ? 25 : 0);
      killer.streak = (killer.streak || 0) + 1;
      if(killer.kind !== 'zombie'){}
    }
    const kName = killer && killer !== victim ? killer.name : '—';
    const vName = victim.name;
    this.hud.killfeed(kName, vName, weaponName || '—', headshot, killer === this.player);
    if(killer === this.player){
      this.killsByWeapon[weaponName] = (this.killsByWeapon[weaponName] || 0) + 1;
      this.app.audio.sfx('hit_kill');
      if(this.player.streak >= 3) this.hud.streak(this.player.streak + ' 연속 처치!');
      if(victim.kind === 'zombie') this.player.score += 100;
    }
    if(this.mode.team && !this.online){
      if(killer && killer.team === 'coral') this.scoreCoral += 1;
      else if(killer && killer.team === 'blue') this.scoreBlue += 1;
      else if(victim.team === 'blue') this.scoreCoral += 1;
      else if(victim.team === 'coral') this.scoreBlue += 1;
    }
    if(this.online && this.net) this.net.sendKillEvent(killer, victim, weaponName, headshot);
    if(victim.isLocal){
      this.respawnAt = performance.now() / 1000 + 3.2;
      this.player.streak = 0;
      this.app.audio.sfx('lose', { scale:0.4 });
      if(this.mode.id === 'survival'){
        this.endMatch('전투 불능');
      }
    }
    if(this.online && victim.isRemote) this.removeRemote(victim.id);
  }

  respawnPlayer(){
    if(this.mode.id === 'survival') return;
    const sp = this.pickSpawn(this.player.team);
    this.player.spawn(sp);
    this.player.streak = 0;
    this.weapons.refill();
    this.engine.vm.setWeapon(this.weapons.def.name, this.weapons.skinStage);
    this.hud.showRespawn(0, false);
    this.invulnUntil = performance.now() / 1000 + 1.2;
    this.app.audio.sfx('spawn');
    this.engine.vm.setWeapon(this.weapons.def.name, this.weapons.skinStage);
    if(this.hadLock && !this.app.ui.isTouch) this.input.requestLock();
  }

  respawnBot(bot){
    if(this.mode.id === 'zombie') return;
    const sp = this.pickSpawn(bot.team);
    bot.spawn(sp);
    if(bot.model) bot.model.visible = true;
  }

  /* ---------------- targets & aim assist ---------------- */
  updateTargets(dt, now){
    for(const tg of this.targets){
      if(!tg.alive) continue;
      const t = now * tg.speed + tg.phase;
      tg.mesh.position.x = tg.center.x + Math.sin(t) * tg.radius;
      tg.mesh.position.z = tg.center.z + Math.cos(t * 0.8) * 1.6;
      tg.mesh.rotation.y = t;
    }
  }

  applyAimAssist(dt){
    const assist = this.app.store.settings.aimAssist;
    if(!assist || !this.app.ui.isTouch) return;
    const p = this.player;
    let best = null, bestAng = 0.14;
    for(const f of this.allFighters()){
      if(!f.alive || !this.isEnemy(p, f)) continue;
      const d = p.pos.distanceTo(f.pos);
      if(d > 45) continue;
      const dx = f.pos.x - p.pos.x, dz = f.pos.z - p.pos.z;
      const ang = Math.atan2(-dx, -dz);
      let diff = ang - p.yaw;
      while(diff > Math.PI) diff -= Math.PI * 2;
      while(diff < -Math.PI) diff += Math.PI * 2;
      const a = Math.abs(diff);
      if(a < bestAng){ bestAng = a; best = f; }
    }
    if(!best) return;
    const dx = best.pos.x - p.pos.x, dz = best.pos.z - p.pos.z;
    const ang = Math.atan2(-dx, -dz);
    const strength = assist === 2 ? 0.9 : 0.5;
    p.yaw = angleLerp(p.yaw, ang, Math.min(1, dt * 1.6 * strength));
    const eye = p.eyePos();
    const target = best.eyePos();
    const flat = Math.hypot(dx, dz);
    const wanted = Math.atan2(target.y - eye.y, Math.max(0.1, flat));
    p.pitch = p.pitch + (wanted - p.pitch) * Math.min(1, dt * 1.2 * strength);
  }

  /* ---------------- pause ---------------- */
  pause(){
    if(this.state !== 'running') return;
    this.paused = true;
    this.hadLock = this.input.locked;
    this.input.releaseLock();
    this.input.reset();
    $('#overlay-pause').classList.add('is-open');
    this.fillPauseStats();
  }
  resume(){
    this.paused = false;
    $('#overlay-pause').classList.remove('is-open');
    this.lastNow = performance.now();
    if(!this.app.ui.isTouch) this.input.requestLock();
  }
  togglePause(){
    if(this.paused) this.resume();
    else this.pause();
  }
  fillPauseStats(){
    const p = this.player;
    const box = $('#pause-stats');
    if(!box) return;
    box.innerHTML = `
      <div>킬<b>${p.kills}</b></div>
      <div>데스<b>${p.deaths}</b></div>
      <div>점수<b>${p.score}</b></div>`;
  }

  /* ---------------- scoreboard ---------------- */
  scoreboardData(){
    const me = this.player;
    const rowOf = (f) => ({ name:f.name, kills:f.kills, deaths:f.deaths, score:f.score, me:f === me, bot:f.isBot });
    if(this.mode.team){
      const coral = [rowOf(me)].concat(this.bots.filter(b => b.team === 'coral').map(rowOf));
      const blue = this.bots.filter(b => b.team === 'blue').map(rowOf);
      return { teams:{ coral, blue }, title:this.mode.name + ' · ' + this.mapInfo.name };
    }
    const rows = [rowOf(me)].concat(this.bots.map(rowOf));
    return { rows, title:this.mode.name + ' · ' + this.mapInfo.name };
  }

  /* ---------------- end ---------------- */
  endMatch(reason){
    if(this.state !== 'running') return;
    this.state = 'ended';
    this.endReason = reason;
    this.input.releaseLock();
    const p = this.player;
    const mode = this.mode.id;
    let win = false;
    let verdict = 'MATCH OVER';
    let scoreline = '';

    if(mode === 'tdm'){
      win = this.scoreCoral > this.scoreBlue;
      scoreline = `CORAL ${this.scoreCoral} : ${this.scoreBlue} BLUE`;
      verdict = win ? 'VICTORY' : this.scoreCoral === this.scoreBlue ? 'DRAW' : 'DEFEAT';
    } else if(mode === 'zombie'){
      win = this.roundsCleared >= 3;
      verdict = win ? 'SURVIVED' : 'OVERRUN';
      scoreline = `라운드 ${this.roundsCleared} 클리어`;
    } else if(mode === 'survival'){
      win = p.alive;
      verdict = win ? 'LAST STANDING' : 'ELIMINATED';
      scoreline = `생존 ${Math.round(performance.now()/1000 - this.matchStart)}초`;
    } else if(mode === 'practice'){
      verdict = 'TRAINING DONE';
      scoreline = `표적 점수 ${p.score}`;
    } else if(mode === 'free'){
      verdict = 'FREE ROAM';
      scoreline = `킬 ${p.kills}`;
    } else {
      const top = Math.max.apply(null, [p.score].concat(this.bots.map(b => b.score)));
      win = p.score >= top;
      verdict = win ? 'VICTORY' : 'DEFEAT';
      scoreline = `1위 ${top}점`;
    }

    const duration = performance.now() / 1000 - this.matchStart;
    const res = {
      mode, mapId:this.mapInfo.id, win, kills:p.kills, deaths:p.deaths,
      headshots:this.headshots, score:p.score, duration,
      rounds:this.roundsCleared, weaponKills:this.killsByWeapon, reloads:this.reloadsDone
    };
    const rewards = (mode === 'practice') ? { coin:0, xp:0, leveled:0, achievements:[] } : this.app.store.recordMatch(res);

    this.hud.showRespawn(0, false);
    this.fillResults(verdict, win, scoreline, res, rewards);
    $('#overlay-results').classList.add('is-open');
    this.app.audio.stopBgm();
    this.app.audio.stopAmbience();
    this.app.audio.sfx(win ? 'win' : 'lose');
    if(rewards.leveled) setTimeout(() => this.app.audio.sfx('levelup'), 700);
    if(this.net) this.net.sendMatchEnd(res);
  }

  fillResults(verdict, win, scoreline, res, rewards){
    const v = $('#res-verdict');
    v.textContent = verdict;
    v.classList.toggle('lose', !win);
    $('#res-mode').textContent = this.mode.name + ' · ' + this.mapInfo.name + ' · ' + this.endReason;
    $('#res-scoreline').textContent = scoreline;
    const grid = $('#res-grid');
    grid.innerHTML = `
      <div>킬<b>${res.kills}</b></div>
      <div>데스<b>${res.deaths}</b></div>
      <div>헤드샷<b>${res.headshots}</b></div>
      <div>점수<b>${res.score}</b></div>`;
    // MVP: highest score on the field
    const board = this.allFighters().map(f => ({ name:f.name, score:f.score, me:f === this.player }));
    board.sort((a, b) => b.score - a.score);
    const mvp = board[0];
    if(mvp && mvp.score > 0){
      $('#res-scoreline').textContent = scoreline + ' · MVP ' + mvp.name + (mvp.me ? ' (나)' : '');
    }
    const rewardsBox = $('#res-rewards');
    const lines = [];
    if(rewards.coin) lines.push(`<div class="rw"><span>코인</span><b>+${rewards.coin}</b></div>`);
    if(rewards.xp) lines.push(`<div class="rw"><span>XP</span><b>+${rewards.xp}</b></div>`);
    if(rewards.leveled) lines.push(`<div class="rw"><span>레벨 업!</span><b>LV ${this.app.store.level}</b></div>`);
    for(const a of rewards.achievements || []) lines.push(`<div class="rw"><span>업적 · ${esc(a.name)}</span><b>+120 코인</b></div>`);
    const ready = this.app.store.missionsReady();
    if(ready.length) lines.push(`<div class="rw"><span>일일 미션 ${ready.length}개 달성</span><b>로비에서 수령</b></div>`);
    if(!lines.length) lines.push('<div class="rw"><span>연습 경기 — 보상 없음</span><b>—</b></div>');
    rewardsBox.innerHTML = lines.join('');
  }

  /* ---------------- cleanup ---------------- */
  dispose(){
    if(this.state === 'disposed') return;
    this.state = 'disposed';
    if(this.raf) cancelAnimationFrame(this.raf);
    this.input.dispose();
    for(const b of this.bots) b.removeModel(this.engine.scene);
    for(const r of this.remotes) if(r.model) this.engine.scene.remove(r.model);
    for(const pr of this.projectiles){ this.engine.scene.remove(pr.mesh); }
    this.projectiles = [];
    for(const tg of this.targets){ this.engine.scene.remove(tg.mesh); }
    this.targets = [];
    this.engine.dispose();
    this.app.audio.stopBgm();
    this.app.audio.stopAmbience();
    $('#overlay-pause').classList.remove('is-open');
    $('#overlay-results').classList.remove('is-open');
    this.hud.reset();
    if(this.net) this.net.unbindMatch();
  }
}
