/* BLOCK : FIRE — shared 3D stage used by lobby, customize and armory */
import * as THREE from 'three';
import { buildCharacter, applyAccent, applyCosmetics, idleAnim, gripWeapon } from './character.js';
import { WEAPON_BY_ID } from './data.js';

const SKY_VERT = `
varying vec3 vP;
void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }
`;
const SKY_FRAG = `
varying vec3 vP;
uniform vec3 top; uniform vec3 bottom; uniform vec3 horizon;
void main(){
  highp float h = normalize(vP).y * 0.5 + 0.5;
  vec3 c = mix(bottom, horizon, smoothstep(0.0, 0.55, h));
  c = mix(c, top, smoothstep(0.5, 1.0, h));
  gl_FragColor = vec4(c, 1.0);
}
`;

export class Stage3D {
  constructor(canvas, opts){
    opts = opts || {};
    this.canvas = canvas;
    this.opts = opts;
    this.quality = opts.quality || 'mid';
    this.running = false;
    this.raf = 0;
    this.t = 0;
    this.yaw = opts.autoYaw === undefined ? 0.35 : opts.autoYaw;
    this.pitch = 0.06;
    this.dist = opts.dist || 4.2;
    this.targetDist = this.dist;
    this.autoSpin = opts.autoSpin === undefined ? true : opts.autoSpin;
    this.dragging = false;
    this.lastX = 0; this.lastY = 0;
    this.character = null;
    this.weapon = null;
    this.disposers = [];

    const renderer = new THREE.WebGLRenderer({ canvas, antialias:true, alpha:false, powerPreference:'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.quality === 'high' ? 2 : 1.5));
    renderer.shadowMap.enabled = opts.shadows !== false;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    if('outputColorSpace' in renderer) renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    this.renderer = renderer;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.05, 200);

    this.buildSky(opts.sky || { top:'#1b3a5c', horizon:'#2e6d8f', bottom:'#08111c' });
    this.buildLights();
    this.buildGround(opts.ground || '#16324a');
    if(opts.blocks !== false) this.buildBlockDecor();
    this.bindPointer();
    this.resize();
    window.addEventListener('resize', this.onResize = () => this.resize());
  }

  buildSky(colors){
    const geo = new THREE.SphereGeometry(90, 24, 16);
    const mat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, side: THREE.BackSide, depthWrite:false,
      uniforms:{
        top:{ value:new THREE.Color(colors.top) },
        horizon:{ value:new THREE.Color(colors.horizon) },
        bottom:{ value:new THREE.Color(colors.bottom) }
      }
    });
    this.sky = new THREE.Mesh(geo, mat);
    this.scene.add(this.sky);
    this.scene.fog = new THREE.Fog(new THREE.Color(colors.horizon), 16, 62);
  }

  buildLights(){
    const hemi = new THREE.HemisphereLight(0xcfe6ff, 0x24303f, 1.1);
    this.scene.add(hemi);
    const key = new THREE.DirectionalLight(0xffffff, 2.1);
    key.position.set(4.5, 8, 5.5);
    key.castShadow = this.opts.shadows !== false;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.near = 0.5; key.shadow.camera.far = 30;
    key.shadow.camera.left = -6; key.shadow.camera.right = 6;
    key.shadow.camera.top = 6; key.shadow.camera.bottom = -6;
    key.shadow.bias = -0.0012;
    this.scene.add(key);
    this.keyLight = key;
    const rim = new THREE.DirectionalLight(new THREE.Color('#ff7a5f'), 1.3);
    rim.position.set(-5, 3.2, -4.5);
    this.scene.add(rim);
    const fill = new THREE.PointLight(new THREE.Color('#4bc7ff'), 14, 18, 2);
    fill.position.set(-2.2, 2.4, 3.2);
    this.scene.add(fill);
    this.rimLight = rim;
  }

  buildGround(color){
    const g = new THREE.Mesh(
      new THREE.CylinderGeometry(3.3, 3.55, 0.34, 48, 1),
      new THREE.MeshStandardMaterial({ color:new THREE.Color(color), roughness:0.85, metalness:0.1 })
    );
    g.position.y = -0.17;
    g.receiveShadow = true;
    this.scene.add(g);
    this.platform = g;
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(3.36, 0.035, 8, 64),
      new THREE.MeshStandardMaterial({ color:new THREE.Color('#ff5b45'), emissive:new THREE.Color('#ff5b45'), emissiveIntensity:0.8, roughness:0.4 })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.01;
    this.scene.add(ring);
    this.ring = ring;
    // grid floor far below for depth
    const grid = new THREE.GridHelper(60, 60, 0x1f3d5a, 0x142a40);
    grid.position.y = -0.35;
    if(grid.material) grid.material.transparent = true, grid.material.opacity = 0.55;
    this.scene.add(grid);
    this.grid = grid;
  }

  buildBlockDecor(){
    const group = new THREE.Group();
    const colors = ['#24435f', '#1d3550', '#2f5578', '#3d6b95', '#ff5b45'];
    for(let i = 0; i < 22; i++){
      const s = 0.16 + Math.random() * 0.5;
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(s, s, s),
        new THREE.MeshStandardMaterial({ color:new THREE.Color(colors[i % colors.length]), roughness:0.75, metalness:0.15, transparent:true, opacity:0.9 })
      );
      const ang = Math.random() * Math.PI * 2;
      const rad = 6.5 + Math.random() * 7;
      m.position.set(Math.cos(ang) * rad, Math.random() * 5.6 + 0.2, Math.sin(ang) * rad - 2);
      m.rotation.set(Math.random(), Math.random(), Math.random());
      m.userData.spin = (Math.random() - 0.5) * 0.3;
      m.userData.base = m.position.y;
      m.userData.ph = Math.random() * 6.28;
      group.add(m);
    }
    this.scene.add(group);
    this.decor = group;

    // floating dust points
    const N = 180;
    const pos = new Float32Array(N * 3);
    for(let i = 0; i < N; i++){
      pos[i*3] = (Math.random() - 0.5) * 22;
      pos[i*3+1] = Math.random() * 7;
      pos[i*3+2] = (Math.random() - 0.5) * 22;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color:0x9fd4ff, size:0.035, transparent:true, opacity:0.55, depthWrite:false }));
    this.scene.add(pts);
    this.dust = pts;
  }

  bindPointer(){
    const c = this.canvas;
    let id = null;
    const down = e => {
      if(id !== null) return;
      id = e.pointerId;
      this.dragging = true; this.lastX = e.clientX; this.lastY = e.clientY;
      try{ c.setPointerCapture(id); }catch(err){}
    };
    const move = e => {
      if(!this.dragging || e.pointerId !== id) return;
      const dx = e.clientX - this.lastX, dy = e.clientY - this.lastY;
      this.lastX = e.clientX; this.lastY = e.clientY;
      this.yaw -= dx * 0.008;
      this.pitch = Math.max(-0.35, Math.min(0.6, this.pitch + dy * 0.004));
      this.userRotated = true;
    };
    const up = e => {
      if(e.pointerId !== id) return;
      this.dragging = false; id = null;
      try{ c.releasePointerCapture(e.pointerId); }catch(err){}
    };
    c.addEventListener('pointerdown', down);
    c.addEventListener('pointermove', move);
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
    c.addEventListener('wheel', e => {
      e.preventDefault();
      this.targetDist = Math.max(1.6, Math.min(9, this.targetDist + e.deltaY * 0.002));
    }, { passive:false });
    this.disposers.push(() => {
      c.removeEventListener('pointerdown', down);
      c.removeEventListener('pointermove', move);
      c.removeEventListener('pointerup', up);
      c.removeEventListener('pointercancel', up);
    });
  }

  onResize(){ this.resize(); }

  resize(){
    const c = this.canvas;
    const rect = c.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width || c.clientWidth || 300));
    const h = Math.max(1, Math.round(rect.height || c.clientHeight || 300));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.vw = w; this.vh = h;
  }

  setCharacter(assets, profile){
    if(this.character){ this.scene.remove(this.character); this.character = null; }
    if(this.weaponMount){ if(this.weaponMount.parent) this.weaponMount.parent.remove(this.weaponMount); this.weaponMount = null; }
    if(this.weaponHolder){ this.weaponHolder = null; }
    const root = buildCharacter(assets, profile.character, { shadows:this.opts.shadows !== false });
    if(!root) return;
    applyAccent(root, profile.accent);
    applyCosmetics(root, profile);
    root.position.set(0, 0, 0);
    this.scene.add(root);
    this.character = root;
    this.baseYaw = this.opts.baseYaw || 0;
    root.rotation.y = this.baseYaw;
  }

  /* show a weapon held in the right hand (lobby) */
  setHeldWeapon(assets, weaponId, stageIdx){
    const w = WEAPON_BY_ID[weaponId];
    if(!w || !this.character) return;
    const gltf = assets.weapon(w.name, stageIdx || 0);
    if(!gltf) return;
    const model = gripWeapon(gltf, w.cls === 'sniper' || w.cls === 'rifle' ? 0.98 : w.cls === 'shotgun' ? 0.84 : w.cls === 'melee' ? 0.44 : 0.38);
    // kept in world space and driven from the character's transform (avoids the GLB root scale)
    const mount = new THREE.Group();
    this.scene.add(mount);
    const holder = new THREE.Group();
    holder.add(model);
    mount.add(holder);
    holder.userData.baseRot = [0.02, Math.PI - 0.28, 0.03];
    this.weaponHolder = holder;
    this.weaponMount = mount;
    this.weaponOffset = new THREE.Vector3(-0.40, 0.98, 0.34);
    this.heldWeaponId = weaponId;
    this.applyWeaponPose([-0.40, 0.98, 0.34], holder.userData.baseRot);
  }

  /* pose the held weapon: offset from the character root in metres + local rotation */
  applyWeaponPose(pos, rot){
    if(!this.weaponHolder || !this.weaponMount) return;
    this.weaponOffset = new THREE.Vector3(pos[0], pos[1], pos[2]);
    if(rot){
      this.weaponHolder.userData.baseRot = [rot[0], rot[1], rot[2]];
      this.weaponHolder.rotation.set(rot[0], rot[1], rot[2]);
    }
  }

  setWeaponOnly(assets, weaponName, stageIdx){
    if(this.character){ this.scene.remove(this.character); this.character = null; }
    if(this.weaponMount){ if(this.weaponMount.parent) this.weaponMount.parent.remove(this.weaponMount); this.weaponMount = null; }
    if(this.weaponHolder){ this.weaponHolder = null; }
    if(this.weaponOnly){ this.scene.remove(this.weaponOnly); this.weaponOnly = null; }
    const gltf = assets.weapon(weaponName, stageIdx || 0);
    if(!gltf) return;
    const model = gripWeapon(gltf, 1.5);
    const g = new THREE.Group();
    g.add(model);
    g.position.y = 1.05;
    this.scene.add(g);
    this.weaponOnly = g;
    this.weaponModel = model;
  }

  start(){
    if(this.running) return;
    this.running = true;
    const tick = now => {
      if(!this.running) return;
      this.raf = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - (this.lastNow || now)) / 1000 || 0.016);
      this.lastNow = now;
      this.t += dt;
      this.update(dt);
      this.renderer.render(this.scene, this.camera);
    };
    this.lastNow = performance.now();
    this.raf = requestAnimationFrame(tick);
  }

  stop(){
    this.running = false;
    if(this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  update(dt){
    if(this.autoSpin && !this.dragging && !this.userRotated) this.yaw += dt * 0.22;
    this.dist += (this.targetDist - this.dist) * Math.min(1, dt * 8);
    const cy = Math.cos(this.pitch), sy = Math.sin(this.pitch);
    const cx = Math.sin(this.yaw) * cy, cz = Math.cos(this.yaw) * cy;
    const lookY = this.opts.lookY || 1.12;
    const lookX = this.opts.lookX || 0;
    this.camera.position.set(lookX + cx * this.dist, lookY + sy * this.dist, cz * this.dist);
    this.camera.lookAt(lookX, lookY, 0);
    if(this.character){
      idleAnim(this.character, this.t, { baseY:0, amp:1 });
      if(this.weaponHolder && this.weaponHolder.userData.baseRot){
        const b = this.weaponHolder.userData.baseRot;
        this.weaponHolder.rotation.z = b[2] + Math.sin(this.t * 1.1) * 0.02;
        this.weaponHolder.rotation.x = b[0] + Math.sin(this.t * 0.9 + 1) * 0.015;
      }
      if(this.weaponMount && this.weaponOffset){
        const yaw = this.character.rotation.y;
        const o = this.weaponOffset;
        const cos = Math.cos(yaw), sin = Math.sin(yaw);
        this.weaponMount.position.set(
          this.character.position.x + cos * o.x + sin * o.z,
          this.character.position.y + o.y,
          this.character.position.z - sin * o.x + cos * o.z
        );
        this.weaponMount.rotation.y = yaw;
      }
    }
    if(this.weaponOnly){
      this.weaponOnly.rotation.y = Math.sin(this.t * 0.4) * 0.06;
      this.weaponOnly.position.y = 1.05 + Math.sin(this.t * 1.2) * 0.012;
    }
    if(this.decor){
      for(const m of this.decor.children){
        m.rotation.y += m.userData.spin * dt;
        m.position.y = m.userData.base + Math.sin(this.t * 0.8 + m.userData.ph) * 0.12;
      }
    }
    if(this.ring) this.ring.material.emissiveIntensity = 0.6 + Math.sin(this.t * 2) * 0.25;
    if(this.dust) this.dust.rotation.y += dt * 0.02;
  }

  zoom(f){
    this.targetDist = Math.max(1.2, Math.min(9, this.targetDist * f));
  }
  rotateBy(a){ this.yaw += a; this.userRotated = true; }
  resetView(){ this.yaw = this.opts.autoYaw || 0.35; this.pitch = 0.06; this.targetDist = this.opts.dist || 4.2; this.userRotated = false; }

  dispose(){
    this.stop();
    for(const d of this.disposers){ try{ d(); }catch(e){} }
    if(this.renderer){ this.renderer.dispose(); }
    this.scene.traverse(o => {
      if(o.geometry) o.geometry.dispose();
      if(o.material){
        const ms = Array.isArray(o.material) ? o.material : [o.material];
        for(const m of ms){ if(m.map) m.map.dispose(); m.dispose(); }
      }
    });
    window.removeEventListener('resize', this.onResize);
  }
}
