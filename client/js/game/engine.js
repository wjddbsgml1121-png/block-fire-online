/* BLOCK : FIRE — combat renderer: scene, lights, tracers, impacts, zones */
import * as THREE from 'three';
import { ViewModel } from './weapons.js';

const SKY_VERT = `
varying vec3 vP;
void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }
`;
const SKY_FRAG = `
varying vec3 vP;
uniform vec3 top; uniform vec3 horizon; uniform vec3 bottom;
void main(){
  highp float h = normalize(vP).y * 0.5 + 0.5;
  vec3 c = mix(bottom, horizon, smoothstep(0.0, 0.54, h));
  c = mix(c, top, smoothstep(0.5, 1.0, h));
  gl_FragColor = vec4(c, 1.0);
}
`;

export class Engine {
  constructor(canvas, settings, assets){
    this.canvas = canvas;
    this.settings = settings;
    this.assets = assets;
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: settings.quality !== 'low', powerPreference:'high-performance' });
    renderer.setPixelRatio(this.pixelRatio());
    renderer.shadowMap.enabled = settings.shadow > 0 && settings.quality !== 'low';
    renderer.shadowMap.type = settings.shadow > 1 ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    if('outputColorSpace' in renderer) renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.02;
    renderer.autoClear = true;
    this.renderer = renderer;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(settings.fov || 82, 1, 0.05, 420);
    this.vm = new ViewModel(assets, settings.quality);
    this.clock = 0;

    this.tracers = [];
    this.sparks = [];
    this.zones = [];
    this.effects = [];
    this.pendingMap = null;
    this.bindResize();
  }

  pixelRatio(){
    let pr = window.devicePixelRatio || 1;
    const q = this.settings.quality;
    const cap = q === 'high' ? 2 : q === 'low' ? 1 : 1.5;
    pr = Math.min(pr, cap);
    return Math.max(0.5, pr * (this.settings.resolution || 1));
  }

  bindResize(){
    this.onResize = () => this.resize();
    window.addEventListener('resize', this.onResize);
    window.addEventListener('orientationchange', () => setTimeout(() => this.resize(), 150));
  }

  resize(){
    const c = this.canvas;
    const w = Math.max(1, c.clientWidth || window.innerWidth);
    const h = Math.max(1, c.clientHeight || window.innerHeight);
    this.renderer.setSize(w, h, false);
    this.renderer.setPixelRatio(this.pixelRatio());
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.vm.resize(w / h);
    this.viewW = w; this.viewH = h;
  }

  applySettings(s){
    this.settings = s;
    this.renderer.setPixelRatio(this.pixelRatio());
    this.renderer.shadowMap.enabled = s.shadow > 0 && s.quality !== 'low';
    this.camera.fov = s.fov || 82;
    this.camera.updateProjectionMatrix();
    if(this.sun){
      this.sun.castShadow = s.shadow > 0 && s.quality !== 'low';
      const size = s.shadow > 1 ? 2048 : 1024;
      if(this.sun.shadow.mapSize.x !== size){
        this.sun.shadow.mapSize.set(size, size);
        if(this.sun.shadow.map) { this.sun.shadow.map.dispose(); this.sun.shadow.map = null; }
      }
    }
    this.resize();
  }

  loadMap(built){
    if(this.mapGroup){ this.scene.remove(this.mapGroup); }
    this.map = built;
    this.mapGroup = built.group;
    this.scene.add(this.mapGroup);
    this.scene.background = new THREE.Color(built.sky.bottom);
    this.scene.fog = new THREE.Fog(new THREE.Color(built.fog.color), built.fog.near, built.fog.far);

    // sky dome
    if(this.sky){ this.scene.remove(this.sky); }
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(300, 20, 14),
      new THREE.ShaderMaterial({
        vertexShader:SKY_VERT, fragmentShader:SKY_FRAG, side:THREE.BackSide, depthWrite:false, fog:false,
        uniforms:{
          top:{ value:new THREE.Color(built.sky.top) },
          horizon:{ value:new THREE.Color(built.sky.horizon) },
          bottom:{ value:new THREE.Color(built.sky.bottom) }
        }
      })
    );
    this.scene.add(sky);
    this.sky = sky;

    // lights
    this.lights = new THREE.Group();
    const hemi = new THREE.HemisphereLight(0xdff0ff, new THREE.Color(built.sky.bottom), (built.ambient || 1) * 1.7);
    this.lights.add(hemi);
    const amb = new THREE.AmbientLight(0xffffff, 0.42);
    this.lights.add(amb);
    const sun = new THREE.DirectionalLight(new THREE.Color(built.sun.color), built.sun.intensity);
    sun.position.set(built.sun.pos[0], built.sun.pos[1], built.sun.pos[2]);
    sun.castShadow = this.settings.shadow > 0 && this.settings.quality !== 'low';
    sun.shadow.mapSize.set(this.settings.shadow > 1 ? 2048 : 1024, this.settings.shadow > 1 ? 2048 : 1024);
    const cam = sun.shadow.camera;
    cam.left = -34; cam.right = 34; cam.top = 34; cam.bottom = -34; cam.near = 1; cam.far = 140;
    sun.shadow.bias = -0.0009;
    this.lights.add(sun);
    this.sun = sun;
    this.scene.add(this.lights);
    this.mapLights = this.lights;

    // bullet impact spark pool
    this.buildImpactPool();
    this.resize();
  }

  buildImpactPool(){
    if(this.impactPool){
      for(const p of this.impactPool){ this.scene.remove(p.points); p.points.geometry.dispose(); p.points.material.dispose(); }
    }
    this.impactPool = [];
    const geo = new THREE.BufferGeometry();
    const N = 14;
    const pos = new Float32Array(N * 3);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    for(let i = 0; i < 12; i++){
      const points = new THREE.Points(geo.clone(), new THREE.PointsMaterial({ color:0xffd07a, size:0.06, transparent:true, opacity:0, depthWrite:false }));
      points.visible = false;
      points.userData = { life:0, dirs:[] };
      this.scene.add(points);
      this.impactPool.push({ points, geo:points.geometry });
    }
    // tracer pool
    if(!this.tracerGroup){
      this.tracerGroup = new THREE.Group();
      this.scene.add(this.tracerGroup);
    }
  }

  spawnTracer(from, to, color){
    // thin stretched box instead of THREE.Line: robust across GPUs (and reads better blocky)
    if(!this.tracerGeo) this.tracerGeo = new THREE.BoxGeometry(0.022, 0.022, 1);
    const dir = new THREE.Vector3().subVectors(to, from);
    const len = dir.length();
    if(len < 0.05) return;
    const mat = new THREE.MeshBasicMaterial({ color: color || 0xfff2c4, transparent:true, opacity:0.8, blending:THREE.AdditiveBlending, depthWrite:false });
    const line = new THREE.Mesh(this.tracerGeo, mat);
    line.position.copy(from).addScaledVector(dir, 0.5);
    line.lookAt(to);
    line.scale.set(1, 1, len);
    this.tracerGroup.add(line);
    this.tracers.push({ line, life:0.075, max:0.075 });
    if(this.tracers.length > 40){
      const old = this.tracers.shift();
      this.tracerGroup.remove(old.line);
      if(old.line.material) old.line.material.dispose();
    }
  }

  spawnImpact(point, color){
    const item = this.impactPool && this.impactPool.find(p => !p.points.visible);
    if(!item) return;
    const p = item.points;
    const arr = p.geometry.attributes.position.array;
    for(let i = 0; i < arr.length; i += 3){
      arr[i] = point.x; arr[i+1] = point.y; arr[i+2] = point.z;
    }
    p.geometry.attributes.position.needsUpdate = true;
    p.userData.dirs = [];
    for(let i = 0; i < arr.length / 3; i++){
      p.userData.dirs.push(new THREE.Vector3((Math.random()-0.5)*3, Math.random()*3, (Math.random()-0.5)*3));
    }
    p.material.color.set(color || 0xffd07a);
    p.material.opacity = 0.95;
    p.visible = true;
    p.userData.life = 0.28;
  }

  addZone(kind, point, radius, duration){
    const colors = { frost:'#8fdcff', emp:'#c08bff', fire:'#ff8a3c', heal:'#5cffb0' };
    const col = new THREE.Color(colors[kind] || '#ffd166');
    const geo = new THREE.CylinderGeometry(radius, radius, 0.16, 28, 1, true);
    const mat = new THREE.MeshBasicMaterial({ color:col, transparent:true, opacity:0.28, side:THREE.DoubleSide, depthWrite:false });
    const ring = new THREE.Mesh(geo, mat);
    ring.position.set(point.x, point.y + 0.1, point.z);
    this.scene.add(ring);
    const light = new THREE.PointLight(col, 2.4, radius * 3, 2);
    light.position.set(point.x, point.y + 1, point.z);
    this.scene.add(light);
    const zone = { kind, pos:point.clone(), radius, life:duration, max:duration, mesh:ring, light };
    this.zones.push(zone);
    return zone;
  }

  update(dt){
    this.clock += dt;
    // tracers fade
    for(let i = this.tracers.length - 1; i >= 0; i--){
      const t = this.tracers[i];
      t.life -= dt;
      t.line.material.opacity = Math.max(0, t.life / t.max) * 0.8;
      if(t.life <= 0){
        this.tracerGroup.remove(t.line);
        if(t.line.material) t.line.material.dispose();
        this.tracers.splice(i, 1);
      }
    }
    // impacts
    if(this.impactPool){
      for(const item of this.impactPool){
        const p = item.points;
        if(!p.visible) continue;
        p.userData.life -= dt;
        const arr = p.geometry.attributes.position.array;
        for(let i = 0; i < p.userData.dirs.length; i++){
          const d = p.userData.dirs[i];
          arr[i*3] += d.x * dt; arr[i*3+1] += d.y * dt; arr[i*3+2] += d.z * dt;
          d.y -= 9 * dt;
        }
        p.geometry.attributes.position.needsUpdate = true;
        p.material.opacity = Math.max(0, p.userData.life / 0.28);
        if(p.userData.life <= 0) p.visible = false;
      }
    }
    // zones
    for(let i = this.zones.length - 1; i >= 0; i--){
      const z = this.zones[i];
      z.life -= dt;
      const k = Math.max(0, z.life / z.max);
      z.mesh.material.opacity = 0.12 + k * 0.22;
      z.mesh.scale.setScalar(1 + (1 - k) * 0.12);
      if(z.light) z.light.intensity = 1.2 + Math.sin(this.clock * 8 + i) * 0.5;
      if(z.life <= 0){
        this.scene.remove(z.mesh); z.mesh.geometry.dispose(); z.mesh.material.dispose();
        if(z.light) this.scene.remove(z.light);
        this.zones.splice(i, 1);
      }
    }
    // map particles
    if(this.map && this.map.extra){
      for(const e of this.map.extra){
        if(e.update) e.update(dt, this.clock);
      }
    }
  }

  render(player){
    // camera from player
    const eye = player.eyePos();
    const shake = this.settings.shake || 0;
    const shakeAmt = shake * player.shake * 0.02;
    const bob = player.bobAmt * (player.sprinting ? 0.022 : 0.012) * (1 - player.adsAmount * 0.8);
    const camera = this.camera;
    const adsZoom = 1;
    let fov = this.settings.fov || 82;
    const def = this.currentWeapon;
    if(player.adsAmount > 0.01 && def && def.zoom > 1){
      const zoomFov = fov / def.zoom;
      fov = fov + (zoomFov - fov) * player.adsAmount;
    }
    if(Math.abs(camera.fov - fov) > 0.01){ camera.fov = fov; camera.updateProjectionMatrix(); }

    camera.position.set(
      eye.x + Math.sin(player.bobT) * bob + (Math.random() - 0.5) * shakeAmt,
      eye.y + Math.abs(Math.cos(player.bobT)) * bob * 0.6 + (Math.random() - 0.5) * shakeAmt,
      eye.z
    );
    const yaw = player.yaw + player.recoil.x;
    const pitch = Math.max(-1.45, Math.min(1.45, player.pitch + player.recoil.y));
    camera.rotation.set(pitch, yaw, 0, 'YXZ');

    const r = this.renderer;
    r.autoClear = false;
    r.clear(true, true, true);
    r.render(this.scene, camera);
    if(this.vm && this.vm.model){
      r.clearDepth();
      r.render(this.vm.scene, this.vm.camera);
    }
  }

  dispose(){
    window.removeEventListener('resize', this.onResize);
    this.renderer.dispose();
  }
}
