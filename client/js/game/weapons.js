/* BLOCK : FIRE — weapon stats, firing logic and the first-person viewmodel */
import * as THREE from 'three';
import { WEAPON_BY_ID, SKIN_STAGES } from '../data.js';
import { gripWeapon } from '../character.js';

const FIRE_SOUND = {
  pistol:'shoot_pistol', rifle:'shoot_rifle', smg:'shoot_smg',
  shotgun:'shoot_shotgun', sniper:'shoot_sniper', melee:'shoot_melee', gadget:'dry'
};
const VIEW_LEN = { pistol:0.30, rifle:0.74, smg:0.54, shotgun:0.66, sniper:0.86, melee:0.40, gadget:0.24 };

/* best skin stage the player owns for this weapon */
export function bestSkinStage(profile, weaponId){
  let best = 0;
  for(const s of SKIN_STAGES){
    if(s.stage === 0) continue;
    if(profile.unlocks.skins[weaponId + '::' + s.stage]) best = Math.max(best, s.stage);
  }
  return best;
}

export class WeaponSystem {
  constructor(profile){
    this.profile = profile;
    this.slots = [];
    this.state = [];
    this.slot = 0;
    this.lastFire = 0;
    this.reloading = false;
    this.reloadEnd = 0;
    this.reloadStart = 0;
    this.pendingSwitch = -1;
    this.switchAt = 0;
    this.spreadKick = 0;
    this.recoilKick = 0;
    this.onReloaded = null;
    this.reloads = 0;
    this.build();
  }

  build(){
    const lo = this.profile.loadout || {};
    const ids = [lo[1] || 'glacier', lo[2] || 'flurry', lo[3] || 'snowdrop'];
    this.slots = ids.map((id, i) => {
      const def = WEAPON_BY_ID[id] || WEAPON_BY_ID.glacier;
      return def;
    }).filter(Boolean);
    while(this.slots.length < 3) this.slots.push(WEAPON_BY_ID.glacier);
    this.state = this.slots.map(def => ({ ammo:def.mag, reserve:def.reserve }));
    this.slot = 0;
    this.reloading = false;
  }

  get def(){ return this.slots[this.slot]; }
  get st(){ return this.state[this.slot]; }
  get ammo(){ return this.st.ammo; }
  get reserve(){ return this.st.reserve; }
  get skinStage(){ return bestSkinStage(this.profile, this.def.id); }
  get reloadingNow(){ return this.reloading; }
  get reloadProgress(){
    if(!this.reloading) return 0;
    const now = performance.now() / 1000;
    return Math.max(0, Math.min(1, (now - this.reloadStart) / Math.max(0.01, this.reloadEnd - this.reloadStart)));
  }

  switchTo(i){
    if(i === this.slot || i < 0 || i >= this.slots.length) return false;
    if(this.reloading) this.reloading = false;
    this.slot = i;
    this.spreadKick = 0;
    this.switchAt = performance.now() / 1000 + 0.22;
    return true;
  }
  next(){
    for(let k = 1; k <= this.slots.length; k++){
      const i = (this.slot + k) % this.slots.length;
      if(this.switchTo(i)) return true;
    }
    return false;
  }

  canFire(){
    const now = performance.now() / 1000;
    if(this.reloading) return false;
    if(now < this.switchAt) return false;
    const def = this.def;
    const interval = 60 / Math.max(1, def.rpm);
    if(now - this.lastFire < interval) return false;
    return this.st.ammo > 0;
  }

  /* returns { shots:[{origin,dir}], def } or null */
  fire(player, adsAmount, moving){
    const now = performance.now() / 1000;
    if(!this.canFire()) return null;
    const def = this.def;
    this.lastFire = now;
    this.st.ammo -= 1;

    const spreadBase = adsAmount > 0.6 ? def.adsSpread : def.spread;
    const moveFactor = moving ? 1.45 : 1;
    const kick = 1 + this.spreadKick * 0.35;
    const spreadDeg = spreadBase * moveFactor * kick;
    const origin = player.eyePos();
    const baseDir = player.aimDir();
    const shots = [];
    const n = def.pellets || 1;
    for(let i = 0; i < n; i++){
      const s = (spreadDeg * Math.PI / 180);
      const yawOff = (Math.random() - 0.5) * 2 * s;
      const pitchOff = (Math.random() - 0.5) * 2 * s;
      const dir = baseDir.clone();
      const right = new THREE.Vector3().crossVectors(baseDir, new THREE.Vector3(0,1,0)).normalize();
      const up = new THREE.Vector3().crossVectors(right, baseDir).normalize();
      dir.addScaledVector(right, Math.tan(yawOff)).addScaledVector(up, Math.tan(pitchOff)).normalize();
      shots.push({ origin:origin.clone(), dir });
    }
    this.spreadKick = Math.min(1.8, this.spreadKick + (def.auto ? 0.5 : 0.9));
    this.recoilKick = def.recoil || 1;
    return { shots, def };
  }

  reload(){
    const now = performance.now() / 1000;
    const def = this.def, st = this.st;
    if(this.reloading || st.ammo >= def.mag || st.reserve <= 0) return false;
    this.reloading = true;
    this.reloadStart = now;
    this.reloadEnd = now + def.reload;
    this.reloads++;
    return true;
  }

  update(dt, player, adsAmount, moving){
    const now = performance.now() / 1000;
    this.spreadKick *= Math.max(0, 1 - dt * (adsAmount > 0.6 ? 5.5 : 3.2));
    if(this.reloading && now >= this.reloadEnd){
      const def = this.def, st = this.st;
      const need = def.mag - st.ammo;
      const take = Math.min(need, st.reserve);
      st.ammo += take;
      st.reserve -= take;
      this.reloading = false;
      if(this.onReloaded) this.onReloaded(def);
    }
  }

  refill(){
    this.state = this.slots.map(def => ({ ammo:def.mag, reserve:def.reserve }));
    this.reloading = false;
  }
}

/* ------------------------------------------------------------------
   First person viewmodel: blocky arms + weapon GLB, rendered in its own pass
   ------------------------------------------------------------------ */
export class ViewModel {
  constructor(assets, quality){
    this.assets = assets;
    this.quality = quality || 'mid';
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.01, 12);
    this.root = new THREE.Group();
    this.scene.add(this.root);

    const hemi = new THREE.HemisphereLight(0xdfefff, 0x2b3646, 1.5);
    this.scene.add(hemi);
    const key = new THREE.DirectionalLight(0xffffff, 2.0);
    key.position.set(0.6, 1.2, 0.8);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0x88bbff, 1.1);
    rim.position.set(-1, 0.4, -0.8);
    this.scene.add(rim);

    const mat = new THREE.MeshStandardMaterial({ color:0x4a5c74, roughness:0.7, metalness:0.15 });
    const gloveMat = new THREE.MeshStandardMaterial({ color:0x26303d, roughness:0.8, metalness:0.1 });
    this.armMat = mat; this.gloveMat = gloveMat;

    this.arms = new THREE.Group();
    this.root.add(this.arms);

    const box = (w,h,d,m) => new THREE.Mesh(new THREE.BoxGeometry(w,h,d), m);

    // right arm (lower right -> toward weapon grip)
    this.rArm = new THREE.Group();
    const rUpper = box(0.085, 0.085, 0.52, mat); rUpper.position.set(0, 0, 0.26);
    const rHand = box(0.095, 0.095, 0.12, gloveMat); rHand.position.set(0, 0, -0.02);
    this.rArm.add(rUpper, rHand);
    this.rArm.position.set(0.20, -0.24, -0.06);
    this.rArm.rotation.set(0.10, 0.06, 0.05);

    // left arm supports the handguard
    this.lArm = new THREE.Group();
    const lUpper = box(0.085, 0.085, 0.58, mat); lUpper.position.set(0, 0, 0.29);
    const lHand = box(0.1, 0.09, 0.13, gloveMat); lHand.position.set(0, 0, -0.02);
    this.lArm.add(lUpper, lHand);
    this.lArm.position.set(-0.10, -0.26, -0.26);
    this.lArm.rotation.set(0.18, -0.20, -0.05);

    this.arms.add(this.rArm, this.lArm);

    this.weaponHolder = new THREE.Group();
    this.root.add(this.weaponHolder);

    // muzzle flash
    this.flash = new THREE.Mesh(
      new THREE.PlaneGeometry(0.34, 0.34),
      new THREE.MeshBasicMaterial({ color:0xffe6a8, transparent:true, opacity:0, blending:THREE.AdditiveBlending, depthWrite:false })
    );
    this.flash.visible = false;
    this.weaponHolder.add(this.flash);
    this.flashLight = new THREE.PointLight(0xffc070, 0, 3, 2);
    this.root.add(this.flashLight);

    this.model = null;
    this.weaponName = null;
    this.stage = -1;
    this.kick = 0;
    this.sway = new THREE.Vector2(0, 0);
    this.recoilT = 0;
    this.setupDone = false;
  }

  setWeapon(weaponName, stage){
    if(this.weaponName === weaponName && this.stage === stage && this.model) return;
    if(this.model){ this.weaponHolder.remove(this.model); }
    this.model = null;
    this.weaponName = weaponName; this.stage = stage;
    const gltf = this.assets.weapon(weaponName, stage || 0);
    if(!gltf) return;
    const def = Object.values(WEAPON_BY_ID).find(w => w.name === weaponName);
    const len = def ? (VIEW_LEN[def.cls] || 0.8) : 0.8;
    const model = gripWeapon(gltf, len);
    if(!model) return;
    this.model = model;
    model.position.z = -len * 0.5;      // grip at the holder, barrel forward
    this.weaponHolder.add(model);
    this.weaponLen = len;
    this.flash.position.set(0, 0, -len * 1.02);
    this.twoHanded = def ? (def.cls === 'rifle' || def.cls === 'smg' || def.cls === 'shotgun' || def.cls === 'sniper') : true;
    this.lArm.visible = this.twoHanded;
  }

  muzzleWorld(){
    const v = new THREE.Vector3(0, 0, -0.25);
    this.flash.getWorldPosition(v);
    v.z -= 0.2;
    return v;
  }

  fire(){
    this.recoilT = 1;
    this.flash.visible = true;
    this.flash.material.opacity = 0.95;
    this.flash.rotation.z = Math.random() * Math.PI;
    this.flash.scale.setScalar(0.8 + Math.random() * 0.5);
    if(this.flashLight) this.flashLight.intensity = 6;
    this.flashTime = 0.055;
  }

  reloadAnim(t){ /* driven by reloading flag in update */ }

  update(dt, state){
    state = state || {};
    const adsm = state.ads === undefined ? 0 : state.ads;
    const move = state.moving ? 1 : 0;
    const t = state.t || 0;

    this.recoilT = Math.max(0, this.recoilT - dt * 7);
    if(this.flashTime > 0){
      this.flashTime -= dt;
      this.flash.material.opacity = Math.max(0, this.flashTime / 0.055) * 0.95;
      if(this.flashLight) this.flashLight.intensity = Math.max(0, this.flashTime / 0.055) * 6;
      if(this.flashTime <= 0){ this.flash.visible = false; if(this.flashLight) this.flashLight.intensity = 0; }
    }

    const bobX = Math.sin(t * 9.5) * 0.012 * move * (1 - adsm * 0.7);
    const bobY = Math.abs(Math.cos(t * 9.5)) * 0.012 * move * (1 - adsm * 0.7);
    const breathe = Math.sin(t * 1.6) * 0.004 * (1 - adsm * 0.4);

    // base pose -> ADS pose
    const hipPos = new THREE.Vector3(0.235, -0.215, -0.62);
    const adsPos = new THREE.Vector3(0.0, -0.085, -0.56);
    const hipRot = new THREE.Euler(0.03, 0.16, 0.03);
    const adsRot = new THREE.Euler(0.005, 0, 0);

    let pos = hipPos.clone().lerp(adsPos, adsm);
    let rot = new THREE.Euler(
      hipRot.x + (adsRot.x - hipRot.x) * adsm,
      hipRot.y + (adsRot.y - hipRot.y) * adsm,
      hipRot.z + (adsRot.z - hipRot.z) * adsm
    );

    // reload dip
    let reloadDip = 0;
    if(state.reloading){
      const p = state.reloadProgress || 0;
      reloadDip = Math.sin(Math.min(1, p) * Math.PI) * 1;
      rot.x += reloadDip * 0.55;
      rot.z += reloadDip * 0.45;
      pos.y -= reloadDip * 0.12;
      pos.z += reloadDip * 0.04;
    }

    // fire kick
    pos.z += this.recoilT * 0.055;
    pos.y += this.recoilT * 0.012;
    rot.x -= this.recoilT * 0.10;

    // landing / sprint sway
    if(state.sprint){ rot.z += Math.sin(t * 12) * 0.05; pos.y -= 0.02; }

    this.weaponHolder.position.set(pos.x + bobX, pos.y + bobY + breathe, pos.z);
    this.weaponHolder.rotation.copy(rot);

    // arms follow the weapon
    this.rArm.position.set(0.205 + bobX * 0.6, -0.245 + bobY * 0.5 + breathe, -0.30 + this.recoilT * 0.02);
    this.rArm.rotation.set(0.10 + this.recoilT * 0.12, 0.06, 0.05);
    this.lArm.position.set(-0.115 + bobX * 0.5, -0.275 + bobY * 0.5, -0.46);
    this.lArm.rotation.set(0.16 + (this.twoHanded ? 0.05 : 0), -0.2, -0.04 - reloadDip * 0.3);
    if(!this.twoHanded) this.lArm.visible = false;

    this.camera.fov = 50 - adsm * 10;
    this.camera.updateProjectionMatrix();
  }

  resize(aspect){
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }
}
