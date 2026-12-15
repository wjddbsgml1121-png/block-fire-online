/* BLOCK : FIRE — character assembly: GLB + cosmetic parts + accent tint */
import * as THREE from 'three';
import { cloneScene } from './loader.js';
import { COSMETIC_BY_ID, CHARACTERS } from './data.js';

const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
const matCache = new Map();

function partMat(color){
  const key = color || '#888888';
  let m = matCache.get(key);
  if(!m){
    m = new THREE.MeshStandardMaterial({ color:new THREE.Color(key), roughness:0.6, metalness:0.1 });
    matCache.set(key, m);
  }
  return m;
}

function makeBox(size, color, x, y, z){
  const mesh = new THREE.Mesh(UNIT_BOX, partMat(color));
  mesh.scale.set(size[0], size[1], size[2]);
  mesh.position.set(x || 0, y || 0, z || 0);
  mesh.castShadow = true;
  return mesh;
}

export function measure(root){
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const H = Math.max(0.1, box.max.y - box.min.y);
  const head = root.getObjectByName('Head');
  const hp = new THREE.Vector3();
  if(head) head.getWorldPosition(hp);
  const neckY = head ? hp.y : box.min.y + H * 0.73;
  return {
    box, H, head, neckY,
    headTop: box.max.y,
    eyeY: neckY + (box.max.y - neckY) * 0.52,
    chestY: box.min.y + H * 0.60,
    hipY: box.min.y + H * 0.455,
    backZ: box.min.z
  };
}

function worldScaleOf(obj){
  const v = new THREE.Vector3();
  obj.getWorldScale(v);
  return v.x || 1;
}

export function buildCharacter(assets, charId, opts){
  opts = opts || {};
  const gltf = assets.character(charId);
  if(!gltf) return null;
  const root = cloneScene(gltf, true);
  root.name = 'char-' + charId;
  root.traverse(o => {
    if(o.isMesh){
      o.castShadow = opts.shadows !== false;
      o.receiveShadow = false;
    }
  });
  return root;
}

/* Recolour the accent materials ('Flare', 'Sun') so everyone can tell players apart. */
export function applyAccent(root, hex){
  if(!root) return;
  const c = new THREE.Color(hex);
  root.traverse(o => {
    if(!o.isMesh || !o.material) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for(const m of mats){
      if(!m || !m.name) continue;
      if(m.name !== 'Flare' && m.name !== 'Sun') continue;
      if(m.userData.baseHex === undefined) m.userData.baseHex = m.color.getHex();
      m.color.setHex(m.userData.baseHex);
      if(m.name === 'Flare'){
        m.color.lerp(c, 0.8);
        m.emissive = m.emissive || new THREE.Color(0, 0, 0);
        m.emissive.copy(c).multiplyScalar(0.18);
      } else {
        m.color.lerp(c, 0.3);
      }
    }
  });
}

/* Build cosmetic parts. Returns dispose(). */
export function applyCosmetics(root, profile){
  if(!root) return function(){};
  const created = root.userData.cosGroups || [];
  for(const g of created){ if(g.parent) g.parent.remove(g); }
  root.userData.cosGroups = [];
  const groups = root.userData.cosGroups;

  const a = measure(root);
  const cos = profile.cosmetics || {};
  const colors = profile.cosColors || {};
  const s = worldScaleOf(root);

  const groupAt = (parentPoint, parentObj) => {
    const g = new THREE.Group();
    if(parentObj){
      const ps = worldScaleOf(parentObj);
      const pw = new THREE.Vector3();
      parentObj.getWorldPosition(pw);
      g.scale.setScalar(1 / ps);
      g.position.set((parentPoint.x - pw.x) / ps, (parentPoint.y - pw.y) / ps, (parentPoint.z - pw.z) / ps);
      parentObj.add(g);
    } else {
      const anchor = new THREE.Group();
      anchor.scale.setScalar(1 / s);   // cancel the model root scale
      root.add(anchor);
      groups.push(anchor);
      g.position.copy(parentPoint);    // metres, in the anchor's cancelled space
      g.scale.setScalar(1);
      anchor.add(g);
      groups.push(g);
      return g;
    }
    groups.push(g);
    return g;
  };

  const buildInto = (parent, item, cat) => {
    if(!item || !item.boxes || !item.boxes.length) return;
    const main = colors[cat] || item.main || '#888888';
    const alt = new THREE.Color(main).offsetHSL(0, -0.02, 0.17).getStyle();
    for(const b of item.boxes){
      parent.add(makeBox(b.s, b.alt ? alt : main, b.p[0], b.p[1], b.p[2]));
    }
  };

  // head parts follow the Head pivot
  const headAnchor = new THREE.Vector3(0, a.headTop - 0.26, 0);
  const eyeAnchor  = new THREE.Vector3(0, a.eyeY, 0);
  const chestAnchor= new THREE.Vector3(0, a.chestY, 0);
  const hipAnchor  = new THREE.Vector3(0, a.hipY, 0);
  const backAnchor = new THREE.Vector3(0, a.chestY - 0.02, a.backZ + 0.04);

  const hair = COSMETIC_BY_ID[cos.hair];
  const hat  = COSMETIC_BY_ID[cos.hat];
  const gl   = COSMETIC_BY_ID[cos.glasses];
  const top  = COSMETIC_BY_ID[cos.top];
  const bot  = COSMETIC_BY_ID[cos.bottom];
  const acc  = COSMETIC_BY_ID[cos.acc];

  const headParent = a.head || null;
  if(hair) buildInto(groupAt(headAnchor, headParent), hair, 'hair');
  if(hat)  buildInto(groupAt(headAnchor, headParent), hat, 'hat');
  if(gl)   buildInto(groupAt(eyeAnchor, headParent), gl, 'glasses');
  if(top)  buildInto(groupAt(chestAnchor, null), top, 'top');
  if(bot)  buildInto(groupAt(hipAnchor, null), bot, 'bottom');
  if(acc)  buildInto(groupAt(acc.anchor === 'back' ? backAnchor : hipAnchor, null), acc, 'acc');

  return function dispose(){
    for(const g of groups){ if(g.parent) g.parent.remove(g); }
    root.userData.cosGroups = [];
  };
}

/* Idle: breathing bob, head turn, torso sway (procedural; the GLBs are unrigged) */
export function idleAnim(root, t, opts){
  opts = opts || {};
  if(!root) return;
  const amp = opts.amp === undefined ? 1 : opts.amp;
  const phase = opts.phase || 0;
  root.position.y = (opts.baseY || 0) + Math.sin(t * 1.5 + phase) * 0.018 * amp;
  root.rotation.z = Math.sin(t * 0.7 + phase) * 0.007 * amp;
  const head = root.getObjectByName('Head');
  if(head){
    if(head.userData.baseRotY === undefined){
      head.userData.baseRotY = head.rotation.y;
      head.userData.baseRotX = head.rotation.x;
    }
    head.rotation.y = head.userData.baseRotY + Math.sin(t * 0.45 + phase) * 0.13 * amp;
    head.rotation.x = head.userData.baseRotX + Math.sin(t * 0.33 + 1.2 + phase) * 0.05 * amp;
  }
}

export function charAccent(id){
  const c = CHARACTERS.find(x => x.id === id);
  return c ? c.accent : '#ff5b45';
}

/* weapon model normalized for holding: returns group pointing -Z, length in metres */
export function gripWeapon(gltf, targetLen){
  if(!gltf) return null;
  const scene = gltf.scene.clone(true);
  scene.traverse(o => { if(o.isMesh){ o.castShadow = true; } });
  scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(scene);
  const size = new THREE.Vector3(); box.getSize(size);
  const center = new THREE.Vector3(); box.getCenter(center);
  const s = (targetLen || 0.9) / Math.max(0.001, size.x);

  const spin = new THREE.Group();      // +X barrel -> -Z
  spin.rotation.y = Math.PI / 2;
  spin.scale.setScalar(s);
  scene.position.set(-center.x, -center.y, -center.z);
  spin.add(scene);

  const out = new THREE.Group();
  out.add(spin);
  out.userData.len = size.x * s;
  return out;
}
