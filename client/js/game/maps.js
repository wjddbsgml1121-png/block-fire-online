/* BLOCK : FIRE — six battle maps built from boxes (+ the TIDE 07 GLB) */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MAPS } from '../data.js';

const DEG = Math.PI / 180;

class Builder {
  constructor(theme){
    this.theme = theme;
    this.solids = [];
    this.batches = new Map();
    this.group = new THREE.Group();
    this.extra = [];
    this.decor = new THREE.Group();
    this.group.add(this.decor);
  }

  add(x, y0, z, w, h, d, color, opt){
    opt = opt || {};
    const geo = new THREE.BoxGeometry(w, h, d);
    if(opt.rotY) geo.rotateY(opt.rotY);
    if(opt.rotX) geo.rotateX(opt.rotX);
    geo.translate(x, y0 + h / 2, z);
    const key = color + '|' + (opt.emissive || '');
    if(!this.batches.has(key)) this.batches.set(key, []);
    this.batches.get(key).push(geo);
    if(opt.solid !== false){
      let cw = w, cd = d;
      if(opt.rotY){ cw = Math.abs(w * Math.cos(opt.rotY)) + Math.abs(d * Math.sin(opt.rotY)); cd = Math.abs(d * Math.cos(opt.rotY)) + Math.abs(w * Math.sin(opt.rotY)); }
      this.solids.push({ x, y0, z, w:cw, d:cd, h, top:y0 + h });
    }
    return this;
  }

  /* cylinder decorative (never collides) */
  cyl(x, y0, z, r, h, color, seg){
    const geo = new THREE.CylinderGeometry(r, r, h, seg || 10);
    geo.translate(x, y0 + h / 2, z);
    const key = color + '|';
    if(!this.batches.has(key)) this.batches.set(key, []);
    this.batches.get(key).push(geo);
    return this;
  }

  stairs(x, z, w, d, steps, rise, run, color, dir){
    // dir: '+z' | '-z' | '+x' | '-x' (direction of climb)
    const alongX = dir === '+x' || dir === '-x';
    const sign = (dir === '-z' || dir === '-x') ? -1 : 1;
    for(let i = 0; i < steps; i++){
      const h = rise * (i + 1);
      const off = sign * (run * i + run / 2);
      if(alongX) this.add(x + off, 0, z, run, h, d, color);
      else this.add(x, 0, z + off, w, h, run, color);
    }
    return this;
  }

  finish(){
    for(const key of this.batches.keys()){
      const parts = key.split('|');
      const color = parts[0];
      const emissive = parts[1] || null;
      const geos = this.batches.get(key);
      const merged = mergeGeometries(geos, false);
      for(const g of geos) g.dispose();
      if(!merged) continue;
      const mat = new THREE.MeshLambertMaterial({
        color: new THREE.Color(color),
        emissive: emissive ? new THREE.Color(emissive) : new THREE.Color(0x000000),
        emissiveIntensity: emissive ? 1 : 0
      });
      const mesh = new THREE.Mesh(merged, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.isMap = true;
      this.group.add(mesh);
    }
    this.batches.clear();
    return this;
  }
}

function centerYaw(x, z){ return Math.atan2(x, z); }

function spawnRing(n, radius, yawCenter){
  const out = [];
  for(let i = 0; i < n; i++){
    const a = (i / n) * Math.PI * 2 + 0.2;
    const x = Math.cos(a) * radius, z = Math.sin(a) * radius;
    out.push({ x, z, yaw: yawCenter ? centerYaw(x, z) : a + Math.PI });
  }
  return out;
}

/* ---------------- MAP 01 — TIDE 07 (original GLB + json) ---------------- */
function buildTide(assets){
  const b = new Builder({ sky:'#1b3a5c' });
  const data = assets.tideData();
  const gltf = assets.tide();
  if(gltf){
    const model = gltf.scene.clone(true);
    model.traverse(o => {
      if(o.isMesh){ o.castShadow = true; o.receiveShadow = true; o.material.side = THREE.FrontSide; }
    });
    b.group.add(model);
  }
  const solids = [];
  if(data && data.obstacles){
    for(const o of data.obstacles){
      solids.push({ x:o.x, y0:0, z:o.z, w:o.w, d:o.d, h:o.h, top:o.h });
    }
  }
  const teams = (data && data.teams) || [[], []];
  const ffa = (data && data.ffa) || [];
  const coral = teams[0].map(p => ({ x:p.x, z:p.z, yaw:centerYaw(p.x, p.z) }));
  const blue = teams[1].map(p => ({ x:p.x, z:p.z, yaw:centerYaw(p.x, p.z) }));
  const free = ffa.map(p => ({ x:p.x, z:p.z, yaw:centerYaw(p.x, p.z) }));
  return {
    id:'tide', group:b.group, solids, extra:b.extra,
    spawns:{ coral, blue, ffa:free },
    bounds:{ minX:-20.2, maxX:20.2, minZ:-20.2, maxZ:20.2 },
    groundY:0, killY:-6,
    sky:{ top:'#173650', horizon:'#2f7f9e', bottom:'#071420' },
    fog:{ color:'#2b6d8c', near:40, far:150 },
    sun:{ color:'#fff3e0', intensity:2.4, pos:[30, 40, 18] },
    ambient:0.9,
    ambience:'tide',
    note:'원본 Tide.json 39개 충돌 상자 · 팀/FFA 스폰 그대로 사용'
  };
}

/* ---------------- MAP 02 — ABANDONED FACTORY ---------------- */
function buildFactory(){
  const b = new Builder({});
  const S = 23;
  // ground + perimeter
  b.add(0, -0.6, 0, S*2, 0.6, S*2, '#4d5a68');
  b.add(0, 0, -S, S*2, 9, 1.2, '#5f6c7c');
  b.add(0, 0, S, S*2, 9, 1.2, '#5f6c7c');
  b.add(-S, 0, 0, 1.2, 9, S*2, '#5f6c7c');
  b.add(S, 0, 0, 1.2, 9, S*2, '#5f6c7c');
  // roof beams (decor)
  for(let i = -3; i <= 3; i++) b.add(i * 6.5, 8.4, 0, 0.5, 0.5, S*2 - 2, '#2c3540', { solid:false });
  // main warehouse (north half)
  const wx = -3, wz = 9, ww = 24, wd = 12;
  b.add(wx - ww/2, 0, wz, 0.8, 6, wd, '#7b8794');           // west wall
  b.add(wx + ww/2, 0, wz, 0.8, 6, wd, '#7b8794');           // east wall
  // south wall doorway gap: split into two segments
  b.add(wx - 8, 0, wz - wd/2, 8, 6, 0.8, '#7b8794');
  b.add(wx + 8, 0, wz - wd/2, 8, 6, 0.8, '#7b8794');
  b.add(wx, 0, wz + wd/2, ww, 6, 0.8, '#6c7885');           // north wall
  b.add(wx, 6, wz, ww, 0.6, wd, '#3f4a57');                 // roof (walkable)
  // interior crates & machines
  b.add(wx - 7, 0, wz - 2, 3, 1.6, 3, '#a9713a');
  b.add(wx - 4, 0, wz - 2, 3, 1.3, 3, '#a9713a');
  b.add(wx + 5, 0, wz + 2, 4, 2.2, 3, '#68757f');
  b.add(wx + 5, 2.2, wz + 2, 2, 0.8, 2, '#3f4a57');
  b.add(wx - 1, 0, wz + 4, 6, 1.2, 2, '#586471');
  // mezzanine catwalk with rail
  b.add(14, 4, 4, 8, 0.5, 18, '#5b6875');
  b.add(10.2, 4.5, 4, 0.3, 1.1, 18, '#c07b3a', { solid:false });
  b.stairs(9.4, 10, 3.4, 1, 14, 0.29, 0.66, '#59666f', '-z');
  // containers
  const cont = [['#c0562f', -13, -4], ['#2f6ec0', -13, 4], ['#c9a42e', 6, -14]];
  for(const c of cont){
    b.add(c[1], 0, c[2], 6, 2.6, 2.8, c[0]);
    b.add(c[1], 2.6, c[2], 6, 2.6, 2.8, c[0]);
  }
  b.add(-17, 0, -14, 6, 2.6, 2.8, '#3f8f6a', { rotY:20*DEG });
  // pipes along the west
  for(let i = 0; i < 4; i++) b.cyl(-20.4, 1.2 + i * 1.1, -2 + i * 2, 0.35, 20, '#6d7a86', 8);
  // machines / furnaces (emissive)
  b.add(17, 0, -12, 3, 3.4, 3, '#4a5563');
  b.add(17, 1.4, -10.4, 2, 0.6, 0.2, '#ff7a3c', { emissive:'#ff5b20', solid:false });
  b.add(-6, 0, -17, 4, 2.8, 3, '#586471');
  b.add(-6, 2.8, -17, 1.2, 1.4, 1.2, '#3f4a57');
  // central low cover
  b.add(0, 0, 0, 3, 1.1, 8, '#4f5c69');
  b.add(-8, 0, -6, 2.4, 1.1, 2.4, '#a9713a');
  b.add(8, 0, 6, 2.4, 1.1, 2.4, '#a9713a');
  b.finish();

  return {
    id:'factory', group:b.group, solids:b.solids, extra:b.extra,
    spawns:{
      coral:[{x:-17,z:-19,yaw:centerYaw(-17,-19)},{x:-13,z:-20,yaw:centerYaw(-13,-20)},{x:-21,z:-19,yaw:centerYaw(-21,-19)},{x:-17,z:-15,yaw:centerYaw(-17,-15)},{x:-9,z:-20,yaw:centerYaw(-9,-20)}],
      blue:[{x:17,z:19,yaw:centerYaw(17,19)},{x:13,z:20,yaw:centerYaw(13,20)},{x:21,z:19,yaw:centerYaw(21,19)},{x:17,z:15,yaw:centerYaw(17,15)},{x:9,z:20,yaw:centerYaw(9,20)}],
      ffa:spawnRing(10, 16, true)
    },
    bounds:{ minX:-22.2, maxX:22.2, minZ:-22.2, maxZ:22.2 },
    groundY:0, killY:-8,
    sky:{ top:'#20293a', horizon:'#5d6a7a', bottom:'#0b1017' },
    fog:{ color:'#4c5866', near:22, far:90 },
    sun:{ color:'#e8dcc6', intensity:1.9, pos:[18, 26, -14] },
    ambient:0.85, ambience:'factory',
    note:'창고 · 컨테이너 · 2층 통로 · 파이프'
  };
}

/* ---------------- MAP 03 — NEON CITY ---------------- */
function buildNeon(){
  const b = new Builder({});
  const S = 26;
  b.add(0, -0.6, 0, S*2, 0.6, S*2, '#333c52');
  // roads (decor strips)
  b.add(0, 0.005, 0, 9, 0.02, S*2, '#262e40', { solid:false });
  b.add(0, 0.005, 0, S*2, 0.02, 9, '#262e40', { solid:false });
  for(let i = -4; i <= 4; i++){
    b.add(0, 0.02, i * 5, 0.5, 0.03, 2.4, '#3a4256', { solid:false });
    b.add(i * 5, 0.02, 0, 2.4, 0.03, 0.5, '#3a4256', { solid:false });
  }
  // perimeter
  b.add(0, 0, -S, S*2, 16, 1.5, '#2a3148');
  b.add(0, 0, S, S*2, 16, 1.5, '#2a3148');
  b.add(-S, 0, 0, 1.5, 16, S*2, '#2a3148');
  b.add(S, 0, 0, 1.5, 16, S*2, '#2a3148');

  const blocks = [
    { x:-15, z:-15, w:11, d:9, h:9, c:'#48567a', sign:'#ff3d81' },
    { x:-15, z:0, w:9, d:9, h:7, c:'#3f4d6e', sign:'#25e6d0' },
    { x:-15, z:15, w:11, d:9, h:11, c:'#4a4870', sign:'#ffb03d' },
    { x:0, z:-16, w:9, d:8, h:8, c:'#414f74', sign:'#9b5cff' },
    { x:15, z:-15, w:11, d:9, h:10, c:'#48567a', sign:'#ff3d81' },
    { x:16, z:2, w:9, d:10, h:7, c:'#3e4c70', sign:'#3dff9b' },
    { x:14, z:15, w:12, d:9, h:9, c:'#4a4870', sign:'#25e6d0' },
    { x:0, z:15, w:8, d:8, h:6, c:'#44527a', sign:'#ffb03d' }
  ];
  for(const bl of blocks){
    b.add(bl.x, 0, bl.z, bl.w, bl.h, bl.d, bl.c);
    // roof parapet
    b.add(bl.x, bl.h, bl.z - bl.d/2, bl.w, 0.8, 0.4, '#1c2436');
    b.add(bl.x, bl.h, bl.z + bl.d/2, bl.w, 0.8, 0.4, '#1c2436');
    // shop front glow strip
    b.add(bl.x, 0.1, bl.z + bl.d/2 + 0.35, bl.w * 0.7, 2.4, 0.12, bl.sign, { emissive:bl.sign, solid:false });
    b.add(bl.x, bl.h - 1.2, bl.z + bl.d/2 + 0.3, bl.w * 0.5, 0.5, 0.12, bl.sign, { emissive:bl.sign, solid:false });
    // rooftop AC
    b.add(bl.x + bl.w * 0.22, bl.h, bl.z, 1.6, 0.8, 1.6, '#39445c');
  }
  // rooftop access stairs (two)
  b.stairs(-19.5, -9, 2.6, 1, 16, 0.36, 0.42, '#39445c', '+z');
  b.stairs(20.5, 8, 2.6, 1, 14, 0.34, 0.44, '#39445c', '-z');
  // street lights
  for(let i = -1; i <= 1; i++){
    for(let j = -1; j <= 1; j++){
      if(i === 0 && j === 0) continue;
      b.cyl(i * 11, 0, j * 11, 0.16, 5.2, '#2a3446', 8);
      b.add(i * 11, 5.2, j * 11, 0.9, 0.3, 0.9, '#ffe9b0', { emissive:'#ffd166', solid:false });
    }
  }
  // cars
  const cars = [[-6,-4,'#c0392b'],[-6,4,'#2c3e70'],[6,-4,'#2d6b4f'],[6,4,'#8a6a22'],[-4,7,'#5a2d5a']];
  for(const c of cars){
    b.add(c[0], 0, c[1], 3.6, 0.9, 1.9, c[2]);
    b.add(c[0] - 0.2, 0.9, c[1], 1.8, 0.7, 1.7, '#1b2330');
  }
  // dumpsters / cover in alleys
  b.add(-6, 0, -9, 2.2, 1.2, 1.4, '#3d5a4a');
  b.add(7, 0, 9, 2.2, 1.2, 1.4, '#5a3d3d');
  b.add(-21, 0, 6, 1.8, 2.2, 1.8, '#39445c');
  b.add(21, 0, -6, 1.8, 2.2, 1.8, '#39445c');
  b.finish();
  return {
    id:'neon', group:b.group, solids:b.solids, extra:b.extra,
    spawns:{
      coral:[{x:-22,z:-22,yaw:centerYaw(-22,-22)},{x:-18,z:-23,yaw:centerYaw(-18,-23)},{x:-23,z:-17,yaw:centerYaw(-23,-17)},{x:-23,z:-11,yaw:centerYaw(-23,-11)},{x:-12,z:-23,yaw:centerYaw(-12,-23)}],
      blue:[{x:22,z:22,yaw:centerYaw(22,22)},{x:18,z:23,yaw:centerYaw(18,23)},{x:23,z:17,yaw:centerYaw(23,17)},{x:23,z:11,yaw:centerYaw(23,11)},{x:12,z:23,yaw:centerYaw(12,23)}],
      ffa:spawnRing(10, 19, true)
    },
    bounds:{ minX:-25.2, maxX:25.2, minZ:-25.2, maxZ:25.2 },
    groundY:0, killY:-8,
    sky:{ top:'#1b1236', horizon:'#4b2a68', bottom:'#0b0716' },
    fog:{ color:'#3a2154', near:30, far:120 },
    sun:{ color:'#d6c8ff', intensity:2.0, pos:[-20, 30, 16] },
    ambient:1.5, ambience:'neon',
    note:'골목길 · 상가 · 옥상 · 네온 간판'
  };
}

/* ---------------- MAP 04 — FROZEN BASE ---------------- */
function buildFrozen(){
  const b = new Builder({});
  const S = 24;
  b.add(0, -0.6, 0, S*2, 0.6, S*2, '#dfeaf7');
  // frozen lake (lower, walkable)
  b.add(-11, -0.35, 11, 14, 0.35, 12, '#a9d3e8');
  b.add(-11, -0.34, 11, 13.4, 0.36, 11.4, '#c4e6f5', { solid:false });
  // perimeter snow walls
  b.add(0, 0, -S, S*2, 6, 1.6, '#c6d9ec');
  b.add(0, 0, S, S*2, 6, 1.6, '#c6d9ec');
  b.add(-S, 0, 0, 1.6, 6, S*2, '#c6d9ec');
  b.add(S, 0, 0, 1.6, 6, S*2, '#c6d9ec');

  // main base building (south-east)
  const bx = 12, bz = 12, bw = 16, bd = 14;
  b.add(bx, 0, bz - bd/2, bw, 5, 0.9, '#9fb7cd');
  b.add(bx - bw/2, 0, bz, 0.9, 5, bd, '#9fb7cd');
  b.add(bx + bw/2, 0, bz, 0.9, 5, bd, '#9fb7cd');
  b.add(bx, 0, bz + bd/2, bw, 5, 0.9, '#93aac1');
  b.add(bx - 7, 0, bz - bd/2, 3, 5, 0.9, '#93aac1'); // door gap fill
  b.add(bx + 7, 0, bz - bd/2, 3, 5, 0.9, '#93aac1');
  b.add(bx, 5, bz, bw, 0.7, bd, '#71879c');            // roof
  b.add(bx, 5.7, bz, 5, 2.2, 5, '#8aa1b7');
  b.add(bx - 4, 0, bz + 2, 3, 1.4, 3, '#6d8298');
  b.add(bx + 4, 0, bz - 2, 2.6, 2.4, 2.6, '#3f5f7a');
  b.add(bx + 4, 1.0, bz - 2, 2.6, 0.3, 0.2, '#7fe9ff', { emissive:'#5ad6ff', solid:false });
  b.stairs(bx - 9.3, bz + 3, 2.6, 1, 15, 0.33, 0.55, '#8ba2b8', '-z');

  // watch tower (north-west)
  b.add(-14, 0, -14, 5, 0.6, 5, '#93aac1');
  for(const sx of [-1, 1]) for(const sz of [-1, 1]) b.add(-14 + sx*2, 0, -14 + sz*2, 0.5, 7.2, 0.5, '#7d93a9');
  b.add(-14, 7.2, -14, 6.4, 0.5, 6.4, '#93aac1');
  b.add(-14, 7.7, -16.8, 6.4, 1.1, 0.3, '#6b7f93');
  b.add(-14, 7.7, -11.2, 6.4, 1.1, 0.3, '#6b7f93');
  b.stairs(-8.6, -14, 2.4, 1, 22, 0.33, 0.5, '#8ba2b8', '-z');

  // rocks / ice blocks
  const rocks = [[-6,-6,3.2,2.2,3.2],[6,-10,2.6,1.8,2.6],[16,-6,3.6,2.6,2.8],[-18,6,3,2,3],[2,8,2.4,1.6,2.4],[-2,-18,3.4,2.2,2.6],[10,2,2.2,1.4,2.2]];
  for(const r of rocks) b.add(r[0], 0, r[1], r[2], r[3], r[4], '#b8cbdd', { rotY:(r[0]*13%40)*DEG });
  b.add(-11, -0.34, 11, 2.2, 1.4, 2.2, '#cfe9f7');   // ice block on lake
  b.add(-15, -0.34, 8, 1.8, 1.1, 1.8, '#cfe9f7');
  b.finish();

  // snow particles
  const N = 900;
  const pos = new Float32Array(N * 3);
  for(let i = 0; i < N; i++){
    pos[i*3] = (Math.random() - 0.5) * 56;
    pos[i*3+1] = Math.random() * 20;
    pos[i*3+2] = (Math.random() - 0.5) * 56;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const snow = new THREE.Points(geo, new THREE.PointsMaterial({ color:0xffffff, size:0.09, transparent:true, opacity:0.75, depthWrite:false }));
  b.group.add(snow);
  b.extra.push({ kind:'snow', object:snow, update(dt, t){
    const p = snow.geometry.attributes.position;
    for(let i = 0; i < p.count; i++){
      let y = p.getY(i) - dt * 1.6;
      if(y < 0) y = 20;
      p.setY(i, y);
      p.setX(i, p.getX(i) + Math.sin(t * 0.6 + i) * dt * 0.25);
    }
    p.needsUpdate = true;
  }});

  return {
    id:'frozen', group:b.group, solids:b.solids, extra:b.extra,
    spawns:{
      coral:[{x:-8,z:21,yaw:centerYaw(-8,21)},{x:-4,z:22,yaw:centerYaw(-4,22)},{x:-12,z:20,yaw:centerYaw(-12,20)},{x:0,z:21,yaw:centerYaw(0,21)},{x:-16,z:20,yaw:centerYaw(-16,20)}],
      blue:[{x:8,z:-21,yaw:centerYaw(8,-21)},{x:4,z:-22,yaw:centerYaw(4,-22)},{x:12,z:-20,yaw:centerYaw(12,-20)},{x:0,z:-21,yaw:centerYaw(0,-21)},{x:16,z:-20,yaw:centerYaw(16,-20)}],
      ffa:spawnRing(10, 17, true)
    },
    bounds:{ minX:-23.2, maxX:23.2, minZ:-23.2, maxZ:23.2 },
    groundY:0, killY:-10,
    sky:{ top:'#8fb6d8', horizon:'#cfe2f2', bottom:'#e8f2fa' },
    fog:{ color:'#cfe2f2', near:34, far:120 },
    sun:{ color:'#ffffff', intensity:2.2, pos:[-24, 30, 22] },
    ambient:1.15, ambience:'frozen',
    note:'설원 · 얼어붙은 호수 · 기지 · 눈 파티클'
  };
}

/* ---------------- MAP 05 — LOST TEMPLE ---------------- */
function buildTemple(){
  const b = new Builder({});
  const S = 25;
  b.add(0, -0.6, 0, S*2, 0.6, S*2, '#3f6b45');
  // perimeter (jungle wall)
  b.add(0, 0, -S, S*2, 9, 2, '#2f5236');
  b.add(0, 0, S, S*2, 9, 2, '#2f5236');
  b.add(-S, 0, 0, 2, 9, S*2, '#2f5236');
  b.add(S, 0, 0, 2, 9, S*2, '#2f5236');
  // central stepped temple pyramid
  b.add(0, 0, 0, 16, 1.2, 16, '#c8b483');
  b.add(0, 1.2, 0, 12, 1.2, 12, '#bfa976');
  b.add(0, 2.4, 0, 8, 1.6, 8, '#b3a06f');
  b.add(0, 4.0, 0, 4.5, 2.4, 4.5, '#a89463');
  b.add(0, 6.4, 0, 5.5, 0.4, 5.5, '#c8b483');
  for(const sx of [-1,1]) for(const sz of [-1,1]) b.add(sx*3.2, 4.0, sz*3.2, 1, 3.4, 1, '#b3a06f');
  // stairs up each face of pyramid
  b.stairs(0, -9.4, 4, 1, 4, 0.3, 0.8, '#c8b483', '+z');
  b.stairs(0, 9.4, 4, 1, 4, 0.3, 0.8, '#c8b483', '-z');
  b.stairs(-9.4, 0, 4, 1, 4, 0.3, 0.8, '#c8b483', '+x');
  b.stairs(9.4, 0, 4, 1, 4, 0.3, 0.8, '#c8b483', '-x');

  // stone pillars
  for(const p of [[-13,-13],[-8,-15],[-18,-8],[13,13],[8,15],[18,8],[-17,12],[17,-12]]){
    b.cyl(p[0], 0, p[1], 0.9, 4.2, '#b0a078', 8);
    b.add(p[0], 4.2, p[1], 2.2, 0.4, 2.2, '#c8b483');
  }
  // ruins walls (broken)
  b.add(-12, 0, 4, 6, 2.4, 0.8, '#a89463');
  b.add(-8, 0, 7, 0.8, 1.8, 5, '#a89463');
  b.add(13, 0, -4, 6, 2.6, 0.8, '#a89463');
  b.add(9, 0, -7, 0.8, 1.4, 5, '#a89463');
  // well / altar
  b.cyl(0, 6.8, 0, 1.1, 1.2, '#8f7d54', 10);
  b.add(0, 8.0, 0, 1.4, 0.3, 1.4, '#ffd166', { emissive:'#ffb03d', solid:false });

  // water canyon (north) with bridge
  b.add(0, -3.2, -20, 26, 3.2, 6, '#2f5f6a', { solid:true });
  b.add(0, -0.05, -20, 24, 0.05, 5.6, '#4aa8c0', { solid:false });
  b.add(0, 0, -17.6, 9, 0.5, 3, '#a89463');
  b.add(-5.5, 0.5, -17.6, 0.4, 1.1, 3, '#8f7d54', { solid:false });
  b.add(5.5, 0.5, -17.6, 0.4, 1.1, 3, '#8f7d54', { solid:false });
  // cave (east)
  b.add(23, 0, 20, 6, 4.4, 6, '#5d6b52');
  b.add(20.4, 0, 20, 0.6, 4.4, 6, '#6b7a5c');
  b.add(23, 4.4, 20, 6.4, 0.6, 6.4, '#4d5a45');
  b.add(23, 0, 17.2, 2, 2.2, 0.6, '#5d6b52'); // cave mouth sides
  b.add(23, 0, 22.8, 6, 4.4, 0.6, '#5d6b52');

  // trees
  for(const t of [[-20,18],[-19,-18],[6,19],[19,-20],[-6,16],[16,6],[-16,0]]){
    b.cyl(t[0], 0, t[1], 0.42, 3.4, '#4a3a28', 7);
    b.add(t[0], 2.6, t[1], 3.4, 1.5, 3.4, '#2f6b3a');
    b.add(t[0], 3.9, t[1], 2.4, 1.2, 2.4, '#3a7d46');
  }
  // low cover rocks
  b.add(-4, 0, 12, 2.8, 1.2, 2.2, '#7d8a6a');
  b.add(6, 0, -12, 3, 1.4, 2.4, '#7d8a6a');
  b.finish();

  // waterfall particles
  const N = 260;
  const pos = new Float32Array(N * 3);
  for(let i = 0; i < N; i++){
    pos[i*3] = -12 + Math.random() * 3;
    pos[i*3+1] = Math.random() * 6;
    pos[i*3+2] = -19 + Math.random() * 1.2;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const fall = new THREE.Points(geo, new THREE.PointsMaterial({ color:0xbfefff, size:0.12, transparent:true, opacity:0.8, depthWrite:false }));
  b.group.add(fall);
  b.extra.push({ kind:'water', object:fall, update(dt, t){
    const p = fall.geometry.attributes.position;
    for(let i = 0; i < p.count; i++){
      let y = p.getY(i) - dt * 6;
      if(y < -2.6) y = 5.6;
      p.setY(i, y);
    }
    p.needsUpdate = true;
  }});

  return {
    id:'temple', group:b.group, solids:b.solids, extra:b.extra,
    spawns:{
      coral:[{x:-10,z:21,yaw:centerYaw(-10,21)},{x:-5,z:22,yaw:centerYaw(-5,22)},{x:-15,z:21,yaw:centerYaw(-15,21)},{x:0,z:22,yaw:centerYaw(0,22)},{x:-20,z:20,yaw:centerYaw(-20,20)}],
      blue:[{x:10,z:-13,yaw:centerYaw(10,-13)},{x:5,z:-14,yaw:centerYaw(5,-14)},{x:15,z:-12,yaw:centerYaw(15,-12)},{x:0,z:-14,yaw:centerYaw(0,-14)},{x:19,z:-10,yaw:centerYaw(19,-10)}],
      ffa:spawnRing(10, 16, true)
    },
    bounds:{ minX:-23.5, maxX:23.5, minZ:-23.5, maxZ:23.5 },
    groundY:0, killY:-12,
    sky:{ top:'#4d8f7a', horizon:'#a8d3a0', bottom:'#24402c' },
    fog:{ color:'#8fbf93', near:28, far:110 },
    sun:{ color:'#f6ffd9', intensity:2.0, pos:[26, 32, -10] },
    ambient:1.0, ambience:'temple',
    note:'정글 · 석조 유적 · 다리 · 폭포 · 동굴'
  };
}

/* ---------------- MAP 06 — DESERT TOWN ---------------- */
function buildDesert(){
  const b = new Builder({});
  const S = 24;
  b.add(0, -0.6, 0, S*2, 0.6, S*2, '#e3b46b');
  b.add(0, 0, -S, S*2, 8, 2, '#c39a5f');
  b.add(0, 0, S, S*2, 8, 2, '#c39a5f');
  b.add(-S, 0, 0, 2, 8, S*2, '#c39a5f');
  b.add(S, 0, 0, 2, 8, S*2, '#c39a5f');

  const houses = [
    { x:-13, z:-12, w:12, d:10, h:6, c:'#d8ab6b' },
    { x:-13, z:4, w:9, d:10, h:5, c:'#cfa262' },
    { x:-14, z:17, w:11, d:8, h:7, c:'#d8ab6b' },
    { x:2, z:-17, w:9, d:8, h:6, c:'#cfa262' },
    { x:14, z:-12, w:12, d:10, h:8, c:'#d8ab6b' },
    { x:15, z:5, w:9, d:11, h:5, c:'#cfa262' },
    { x:13, z:18, w:12, d:8, h:7, c:'#d8ab6b' },
    { x:0, z:16, w:8, d:7, h:5, c:'#cfa262' }
  ];
  for(const h of houses){
    b.add(h.x, 0, h.z, h.w, h.h, h.d, h.c);
    // rooftop terrace parapet
    b.add(h.x, h.h, h.z - h.d/2 + 0.25, h.w, 0.9, 0.5, '#b8894f');
    b.add(h.x, h.h, h.z + h.d/2 - 0.25, h.w, 0.9, 0.5, '#b8894f');
    b.add(h.x - h.w/2 + 0.25, h.h, h.z, 0.5, 0.9, h.d, '#b8894f');
    b.add(h.x + h.w/2 - 0.25, h.h, h.z, 0.5, 0.9, h.d, '#b8894f');
    // door (dark inset) + awning
    b.add(h.x, 0, h.z + h.d/2 + 0.06, 2, 2.6, 0.12, '#4a2f18', { solid:false });
    b.add(h.x, 2.6, h.z + h.d/2 + 0.5, h.w * 0.7, 0.2, 1.4, '#8f3b2a', { solid:false });
    // window glow
    b.add(h.x + h.w * 0.3, 2.0, h.z + h.d/2 + 0.07, 1.2, 1.0, 0.1, '#ffd08a', { emissive:'#c98a2a', solid:false });
    b.add(h.x + h.w * 0.28, h.h, h.z + 1, 1.4, 1.0, 1.6, '#b8894f');
  }
  // rooftop stairs
  b.stairs(-19.4, 9, 2.4, 1, 14, 0.36, 0.44, '#c69a5e', '-z');
  b.stairs(19.4, -4, 2.4, 1, 16, 0.36, 0.44, '#c69a5e', '+z');
  b.stairs(4.6, 8, 2.2, 1, 12, 0.36, 0.44, '#c69a5e', '-z');
  // market stalls
  b.add(-6, 0, 9, 3.2, 1.0, 2.2, '#8f5f34');
  b.add(-6, 2.0, 9, 3.6, 0.2, 2.6, '#c34a3a', { solid:false });
  b.add(-6, 1.0, 9, 0.14, 1.0, 0.14, '#6f4a28', { solid:false });
  b.add(6, 0, -5, 3.2, 1.0, 2.2, '#8f5f34');
  b.add(6, 2.0, -5, 3.6, 0.2, 2.6, '#3a6a8f', { solid:false });
  // abandoned cars
  for(const c of [[-4,-2,'#7a4a2a'],[8,10,'#3f5a6b'],[-9,-5,'#6b3a3a']]){
    b.add(c[0], 0, c[1], 3.6, 0.9, 1.9, c[2]);
    b.add(c[0] - 0.3, 0.9, c[1], 1.8, 0.6, 1.6, '#4a3a2a');
  }
  // sand dunes (decor mounds via flat boxes)
  for(const d of [[-21,-20,6,0.6,6],[21,21,7,0.7,6],[0,21,5,0.5,4]]){
    b.add(d[0], 0, d[1], d[2], d[3], d[4], '#d8b276', { rotY:15*DEG });
  }
  b.finish();
  return {
    id:'desert', group:b.group, solids:b.solids, extra:b.extra,
    spawns:{
      coral:[{x:-21,z:-20,yaw:centerYaw(-21,-20)},{x:-17,z:-21,yaw:centerYaw(-17,-21)},{x:-22,z:-14,yaw:centerYaw(-22,-14)},{x:-21,z:-8,yaw:centerYaw(-21,-8)},{x:-12,z:-21,yaw:centerYaw(-12,-21)}],
      blue:[{x:21,z:20,yaw:centerYaw(21,20)},{x:17,z:21,yaw:centerYaw(17,21)},{x:22,z:14,yaw:centerYaw(22,14)},{x:21,z:8,yaw:centerYaw(21,8)},{x:12,z:21,yaw:centerYaw(12,21)}],
      ffa:spawnRing(10, 18, true)
    },
    bounds:{ minX:-23.2, maxX:23.2, minZ:-23.2, maxZ:23.2 },
    groundY:0, killY:-8,
    sky:{ top:'#7fb6d8', horizon:'#f0d6a4', bottom:'#c99a5a' },
    fog:{ color:'#e8cfa0', near:34, far:120 },
    sun:{ color:'#fff1cd', intensity:2.5, pos:[20, 34, 24] },
    ambient:1.05, ambience:'desert',
    note:'모래 · 흙벽 건물 · 좁은 골목 · 옥상'
  };
}

/* ---------------- public API ---------------- */
const BUILDERS = {
  tide: buildTide, factory: buildFactory, neon: buildNeon,
  frozen: buildFrozen, temple: buildTemple, desert: buildDesert
};

export function buildMap(id, assets){
  const fn = BUILDERS[id] || buildTide;
  const built = fn(assets);
  built.info = MAPS.find(m => m.id === built.id) || MAPS[0];
  return built;
}

/* real 3D map thumbnail (rendered once, cached by id) */
let previewRenderer = null;
const previewCache = new Map();

export function mapPreview(built, w, h){
  if(previewCache.has(built.id)) return previewCache.get(built.id);
  w = w || 320; h = h || 200;
  try{
    if(!previewRenderer){
      previewRenderer = new THREE.WebGLRenderer({ antialias:true, alpha:false, preserveDrawingBuffer:true });
      previewRenderer.setPixelRatio(1);
      if('outputColorSpace' in previewRenderer) previewRenderer.outputColorSpace = THREE.SRGBColorSpace;
    }
    previewRenderer.setSize(w, h, false);
    const scene = new THREE.Scene();
    const skyCol = built.sky ? built.sky.horizon : '#22354a';
    scene.background = new THREE.Color(skyCol);
    const cam = new THREE.PerspectiveCamera(42, w / h, 0.5, 500);
    const span = Math.max(built.bounds.maxX - built.bounds.minX, built.bounds.maxZ - built.bounds.minZ);
    cam.position.set(span * 0.62, span * 0.78, span * 0.86);
    cam.lookAt(0, 0, 0);
    const hemi = new THREE.HemisphereLight(0xffffff, 0x445566, 1.15);
    scene.add(hemi);
    const dir = new THREE.DirectionalLight(0xffffff, 1.9);
    dir.position.set(span * 0.5, span * 0.9, span * 0.4);
    scene.add(dir);
    scene.add(built.group);
    previewRenderer.render(scene, cam);
    const url = previewRenderer.domElement.toDataURL('image/jpeg', 0.86);
    scene.remove(built.group);
    previewRenderer.dispose();
    previewRenderer = null;
    previewCache.set(built.id, url);
    return url;
  }catch(err){
    console.warn('preview failed', err);
    previewCache.set(built.id, null);
    return null;
  }
}

export function hasPreview(id){ return previewCache.has(id); }
