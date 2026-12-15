/* BLOCK : FIRE — GLB / JSON asset loader with byte-accurate progress */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const loader = new GLTFLoader();

export class Assets {
  constructor(){
    this.manifest = [];
    this.totalBytes = 1;
    this.doneBytes = 0;
    this.doneFiles = 0;
    this.totalFiles = 0;
    this.glb = new Map();     // path -> gltf
    this.json = new Map();    // path -> parsed json
    this.errors = [];
    this.onProgress = null;
  }

  async loadAll(onProgress){
    this.onProgress = onProgress || function(){};
    const res = await fetch('./assets/manifest.json', { cache:'force-cache' });
    if(!res.ok) throw new Error('manifest.json 을 불러오지 못했습니다 (' + res.status + ')');
    this.manifest = await res.json();
    this.totalBytes = this.manifest.reduce((a,b) => a + b.bytes, 0) || 1;
    this.totalFiles = this.manifest.length;
    const t0 = performance.now();

    // GLB first (visual core), then json, so the lobby can appear sooner
    const glbs = this.manifest.filter(m => m.path.endsWith('.glb'));
    const jsons = this.manifest.filter(m => m.path.endsWith('.json'));

    for(const item of glbs){
      try{
        const buf = await this.fetchBytes(item);
        const gltf = await this.parseGLB(buf, item.path);
        this.glb.set(item.path, gltf);
      }catch(err){
        this.errors.push(item.path + ': ' + (err && err.message ? err.message : err));
        console.warn('[assets]', item.path, err);
      }
      this.doneFiles++;
      this.report(item.path);
    }
    for(const item of jsons){
      try{
        const buf = await this.fetchBytes(item);
        this.json.set(item.path, JSON.parse(new TextDecoder().decode(buf)));
      }catch(err){
        this.errors.push(item.path + ': ' + (err && err.message ? err.message : err));
      }
      this.doneFiles++;
      this.report(item.path);
    }
    return { ms: Math.round(performance.now() - t0), errors: this.errors.slice() };
  }

  async fetchBytes(item){
    const r = await fetch('./' + item.path, { cache:'force-cache' });
    if(!r.ok) throw new Error('HTTP ' + r.status);
    if(!r.body || !r.body.getReader){
      const b = await r.arrayBuffer();
      this.doneBytes += b.byteLength || item.bytes;
      return b;
    }
    const reader = r.body.getReader();
    const chunks = [];
    let got = 0;
    for(;;){
      const step = await reader.read();
      if(step.done) break;
      chunks.push(step.value);
      got += step.value.byteLength;
      this.doneBytes += step.value.byteLength;
      this.report(item.path);
    }
    const out = new Uint8Array(got);
    let off = 0;
    for(const c of chunks){ out.set(c, off); off += c.byteLength; }
    return out.buffer;
  }

  parseGLB(buffer, path){
    return new Promise((resolve, reject) => {
      loader.parse(buffer, './assets/', gltf => resolve(gltf), err => reject(err || new Error('parse error ' + path)));
    });
  }

  report(stage){
    if(!this.onProgress) return;
    const frac = Math.min(1, this.doneBytes / this.totalBytes);
    this.onProgress({ frac, stage, doneFiles:this.doneFiles, totalFiles:this.totalFiles });
  }

  /* ---------- lookups ---------- */
  get(path){ return this.glb.get(path) || null; }

  character(id){
    const map = { frost:'assets/squad/Frost.glb', nyx:'assets/squad/Nyx.glb',
      ember:'assets/squad/Ember.glb', bolt:'assets/squad/Bolt.glb', moss:'assets/squad/Moss.glb' };
    return this.get(map[id] || map.frost);
  }

  weaponFile(name, stage){
    if(!stage) return 'assets/arsenal/' + name + '.glb';
    const pad = stage === 1 ? '01' : stage === 2 ? '02' : '03';
    return 'assets/ascend/' + pad + '/' + name + '_' + pad + '.glb';
  }
  weapon(name, stage){
    return this.get(this.weaponFile(name, stage || 0));
  }
  tide(){
    return this.get('assets/tide/Tide.glb');
  }
  tideData(){
    return this.json.get('assets/tide/Tide.json') || null;
  }
}

/* Clone a gltf scene for use in the world. Materials are shared unless `ownMats`. */
export function cloneScene(gltf, ownMats){
  if(!gltf) return null;
  const root = gltf.scene.clone(true);
  if(ownMats){
    root.traverse(o => {
      if(o.isMesh){
        if(Array.isArray(o.material)) o.material = o.material.map(m => m.clone());
        else if(o.material) o.material = o.material.clone();
      }
    });
  }
  return root;
}

/* Bounding box of an object in its own local space */
export function localBox(obj){
  const box = new THREE.Box3().setFromObject(obj);
  return box;
}

/* Normalize a weapon model so the barrel points to -Z, grip-ish center at origin,
   and its length is scaled to `targetLen` metres. */
export function normalizeWeapon(gltf, targetLen){
  const scene = gltf.scene.clone(true);
  const holder = new THREE.Group();
  holder.add(scene);
  scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(scene);
  const size = new THREE.Vector3(); box.getSize(size);
  const center = new THREE.Vector3(); box.getCenter(center);
  // model barrel runs along +X
  const yaw = new THREE.Group();
  yaw.rotation.y = Math.PI / 2;   // +X -> -Z
  scene.position.set(-center.x, -center.y, -center.z);
  yaw.add(holder);
  holder.add(scene);
  const s = targetLen / Math.max(0.0001, size.x);
  yaw.scale.setScalar(s);
  const out = new THREE.Group();
  out.add(yaw);
  out.userData.length = size.x * s;
  out.userData.nativeSize = size.toArray();
  return out;
}
