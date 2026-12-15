/* BLOCK : FIRE — static game data
   All numbers here are the single source of truth for balance and UI. */

export const CHARACTERS = [
  { id:'frost', name:'FROST', file:'assets/squad/Frost.glb', role:'정찰 · 원거리',
    color:'#4cc9ff', accent:'#35a7ff', tag:'빙결 정찰병',
    desc:'긴 사거리와 안정적인 조준. 얼음 계열 장비로 시야를 확보합니다.' },
  { id:'nyx', name:'NYX', file:'assets/squad/Nyx.glb', role:'침투 · 기습',
    color:'#ff5fa2', accent:'#c04bff', tag:'야간 침투조',
    desc:'빠른 기동과 근거리 화력. 소음이 적은 무기를 선호합니다.' },
  { id:'ember', name:'EMBER', file:'assets/squad/Ember.glb', role:'화력 · 돌격',
    color:'#ff7a3c', accent:'#ff4b23', tag:'화염 돌격수',
    desc:'정면 돌파에 특화. 연사 무기와 폭발성 가젯을 씁니다.' },
  { id:'bolt', name:'BOLT', file:'assets/squad/Bolt.glb', role:'기동 · 지원',
    color:'#ffc23c', accent:'#ffe066', tag:'고속 지원반',
    desc:'전장을 빠르게 가로지르며 아군을 엄호합니다.' },
  { id:'moss', name:'MOSS', file:'assets/squad/Moss.glb', role:'엄폐 · 생존',
    color:'#57d98a', accent:'#38dfa1', tag:'정글 생존자',
    desc:'엄폐와 회복에 능합니다. 지속 교전에서 강합니다.' }
];

/* weapon classes */
export const CLASS_LABEL = {
  pistol:'권총', rifle:'소총', smg:'기관단총', shotgun:'샷건',
  sniper:'저격총', melee:'근접', gadget:'가젯'
};

/* 15 base weapons — file names come from the Arsenal GLB set.
   barrels point along +X in model space, normalized at load. */
export const WEAPONS = [
  { id:'flurry', name:'FLURRY', cls:'pistol', char:'frost', file:'assets/arsenal/FLURRY.glb',
    dmg:22, rpm:320, mag:12, reserve:84, reload:1.25, spread:1.5, adsSpread:0.45, range:48, falloff:0.7,
    pellets:1, auto:false, zoom:1.25, recoil:0.9, move:1.05, hs:1.8, cost:0, rarity:1,
    desc:'표준 반자동 권총. 가볍고 재장전이 빠릅니다.' },
  { id:'wink', name:'WINK', cls:'pistol', char:'nyx', file:'assets/arsenal/WINK.glb',
    dmg:38, rpm:170, mag:8, reserve:48, reload:1.6, spread:2.0, adsSpread:0.5, range:56, falloff:0.65,
    pellets:1, auto:false, zoom:1.35, recoil:1.5, move:1.0, hs:2.0, cost:0, rarity:2,
    desc:'한 발이 무거운 대구경 권총. 조준 사격에 강합니다.' },
  { id:'glacier', name:'GLACIER', cls:'rifle', char:'frost', file:'assets/arsenal/GLACIER.glb',
    dmg:26, rpm:600, mag:30, reserve:180, reload:2.05, spread:1.6, adsSpread:0.5, range:70, falloff:0.8,
    pellets:1, auto:true, zoom:1.6, recoil:1.1, move:0.92, hs:1.8, cost:0, rarity:2,
    desc:'균형형 돌격소총. 어떤 교전에도 답이 있습니다.' },
  { id:'solstice', name:'SOLSTICE', cls:'rifle', char:'ember', file:'assets/arsenal/SOLSTICE.glb',
    dmg:31, rpm:460, mag:25, reserve:150, reload:2.25, spread:1.9, adsSpread:0.55, range:62, falloff:0.75,
    pellets:1, auto:true, zoom:1.55, recoil:1.6, move:0.88, hs:1.8, cost:0, rarity:2,
    desc:'강한 한 발, 느린 연사. 중거리 화력전에 적합합니다.' },
  { id:'dynamo', name:'DYNAMO', cls:'rifle', char:'bolt', file:'assets/arsenal/DYNAMO.glb',
    dmg:23, rpm:700, mag:32, reserve:192, reload:1.95, spread:1.75, adsSpread:0.6, range:64, falloff:0.78,
    pellets:1, auto:true, zoom:1.5, recoil:1.0, move:0.95, hs:1.7, cost:0, rarity:2,
    desc:'빠른 연사와 넉넉한 탄창. 압박에 강합니다.' },
  { id:'cinder', name:'CINDER', cls:'smg', char:'ember', file:'assets/arsenal/CINDER.glb',
    dmg:15, rpm:760, mag:32, reserve:192, reload:1.85, spread:2.4, adsSpread:0.95, range:32, falloff:0.6,
    pellets:1, auto:true, zoom:1.3, recoil:0.8, move:1.08, hs:1.5, cost:0, rarity:1,
    desc:'근거리 연사형 기관단총. 실내 교전의 정답.' },
  { id:'zip', name:'ZIP', cls:'smg', char:'bolt', file:'assets/arsenal/ZIP.glb',
    dmg:13, rpm:920, mag:40, reserve:240, reload:2.0, spread:2.9, adsSpread:1.15, range:28, falloff:0.55,
    pellets:1, auto:true, zoom:1.25, recoil:0.7, move:1.12, hs:1.5, cost:0, rarity:1,
    desc:'최고 연사. 탄을 쏟아붓는 근접전용.' },
  { id:'bud', name:'BUD', cls:'shotgun', char:'moss', file:'assets/arsenal/BUD.glb',
    dmg:12, rpm:75, mag:6, reserve:36, reload:2.4, spread:4.2, adsSpread:2.6, range:18, falloff:0.35,
    pellets:8, auto:false, zoom:1.15, recoil:2.6, move:0.9, hs:1.4, cost:0, rarity:2,
    desc:'8발 산탄. 한 번에 밀어붙이는 근접 화력.' },
  { id:'orbit', name:'ORBIT', cls:'shotgun', char:'bolt', file:'assets/arsenal/ORBIT.glb',
    dmg:10, rpm:62, mag:8, reserve:48, reload:2.7, spread:5.0, adsSpread:3.0, range:16, falloff:0.3,
    pellets:10, auto:false, zoom:1.1, recoil:3.0, move:0.86, hs:1.4, cost:0, rarity:3,
    desc:'10발 산탄을 넓게 뿌립니다. 좁은 골목에서 위협적.' },
  { id:'eclipse', name:'ECLIPSE', cls:'sniper', char:'nyx', file:'assets/arsenal/ECLIPSE.glb',
    dmg:96, rpm:48, mag:5, reserve:30, reload:2.9, spread:3.6, adsSpread:0.05, range:120, falloff:0.98,
    pellets:1, auto:false, zoom:4.2, recoil:3.4, move:0.8, hs:2.2, cost:0, rarity:3,
    desc:'4.2배율 저격총. 한 발로 판을 바꿉니다.' },
  { id:'canopy', name:'CANOPY', cls:'sniper', char:'moss', file:'assets/arsenal/CANOPY.glb',
    dmg:78, rpm:60, mag:6, reserve:36, reload:2.6, spread:3.2, adsSpread:0.08, range:110, falloff:0.96,
    pellets:1, auto:false, zoom:3.4, recoil:3.0, move:0.82, hs:2.1, cost:0, rarity:3,
    desc:'3.4배율 지정사수 소총. 연사가 조금 더 빠릅니다.' },
  { id:'snowdrop', name:'SNOWDROP', cls:'gadget', char:'frost', file:'assets/arsenal/SNOWDROP.glb',
    dmg:42, rpm:40, mag:2, reserve:4, reload:2.2, spread:0, adsSpread:0, range:22, falloff:1,
    pellets:1, auto:false, zoom:1.0, recoil:0.5, move:1.0, hs:1, cost:0, rarity:2,
    gadget:{ kind:'frost', radius:5.2, duration:3.5, slow:0.45, label:'빙결 수류탄' },
    desc:'착탄 지점에 냉기 폭발. 이동을 늦추고 피해를 줍니다.' },
  { id:'pixel_cat', name:'PIXEL_CAT', cls:'gadget', char:'nyx', file:'assets/arsenal/PIXEL_CAT.glb',
    dmg:34, rpm:40, mag:2, reserve:4, reload:2.2, spread:0, adsSpread:0, range:22, falloff:1,
    pellets:1, auto:false, zoom:1.0, recoil:0.5, move:1.0, hs:1, cost:0, rarity:2,
    gadget:{ kind:'emp', radius:6.0, duration:2.5, slow:0.6, label:'EMP 펄스' },
    desc:'전자기 펄스로 주변 적의 조준을 흔듭니다.' },
  { id:'sun_disk', name:'SUN_DISK', cls:'gadget', char:'ember', file:'assets/arsenal/SUN_DISK.glb',
    dmg:22, rpm:40, mag:2, reserve:4, reload:2.4, spread:0, adsSpread:0, range:24, falloff:1,
    pellets:1, auto:false, zoom:1.0, recoil:0.5, move:0.95, hs:1, cost:0, rarity:3,
    gadget:{ kind:'fire', radius:4.8, duration:6, dps:9, label:'소각 지대' },
    desc:'불타는 지대를 만듭니다. 지속 피해를 줍니다.' },
  { id:'bloom', name:'BLOOM', cls:'gadget', char:'moss', file:'assets/arsenal/BLOOM.glb',
    dmg:0, rpm:40, mag:2, reserve:4, reload:2.4, spread:0, adsSpread:0, range:20, falloff:1,
    pellets:1, auto:false, zoom:1.0, recoil:0.5, move:1.0, hs:1, cost:0, rarity:3,
    gadget:{ kind:'heal', radius:4.5, duration:6, heal:12, label:'회복 지대' },
    desc:'아군을 회복시키는 지대를 만듭니다.' }
];

export const WEAPON_BY_ID = Object.fromEntries(WEAPONS.map(w=>[w.id,w]));

export const SKIN_STAGES = [
  { stage:0, key:'base', name:'기본', price:0, tag:'ORIGINAL' },
  { stage:1, key:'spark', name:'01 SPARK', price:420, tag:'발광 라인' },
  { stage:2, key:'prism', name:'02 PRISM', price:980, tag:'크리스털' },
  { stage:3, key:'crown', name:'03 CROWN', price:1900, tag:'광륜 · 날개' }
];

export function skinFile(weapon, stage){
  if(stage === 0) return weapon.file;
  const pad = stage === 1 ? '01' : stage === 2 ? '02' : '03';
  return `assets/ascend/${pad}/${weapon.name}_${pad}.glb`;
}
export function skinKey(id, stage){ return id + '::' + stage; }
export function skinName(stage){
  const s = SKIN_STAGES[stage] || SKIN_STAGES[0];
  return s.name;
}

export const MAPS = [
  { id:'tide', idx:'MAP 01', name:'TIDE 07', sub:'CARGO PORT / 해상 항구 발전소',
    desc:'39개 충돌 상자, 코랄·블루 스폰, FFA 10인 스폰이 원본 Tide.json과 1:1로 연결됩니다.',
    palette:['#3fa9c9','#1d4a66','#e8d5a8'], size:'40 × 40 m', levels:'지상 · 2층 통로', glb:true,
    tags:['항구','터빈','등대','바다'] },
  { id:'factory', idx:'MAP 02', name:'ABANDONED FACTORY', sub:'버려진 공장',
    desc:'대형 창고와 컨테이너, 철제 계단, 2층 통로, 파이프 설비가 얽힌 폐쇄형 맵.',
    palette:['#7b8794','#3c4652','#c07b3a'], size:'46 × 46 m', levels:'지상 · 2층 · 옥상', glb:false,
    tags:['창고','계단','파이프'] },
  { id:'neon', idx:'MAP 03', name:'NEON CITY', sub:'야간 도시',
    desc:'골목과 상가 건물, 옥상 이동과 네온 간판. 실내외를 오가는 도심 교전.',
    palette:['#ff3d81','#2a1b46','#25e6d0'], size:'52 × 52 m', levels:'지상 · 옥상', glb:false,
    tags:['골목','옥상','간판'] },
  { id:'frozen', idx:'MAP 04', name:'FROZEN BASE', sub:'설원 기지',
    desc:'눈 지형과 얼어붙은 호수, 기지 건물과 바위 엄폐물. 눈보라 파티클이 흐릅니다.',
    palette:['#cfe8ff','#8fb4d6','#3f6a94'], size:'48 × 48 m', levels:'지상 · 기지 내부', glb:false,
    tags:['설원','호수','기지'] },
  { id:'temple', idx:'MAP 05', name:'LOST TEMPLE', sub:'정글 유적',
    desc:'나무와 석조 유적, 덩굴이 감긴 다리와 동굴, 폭포가 있는 3층 구조.',
    palette:['#4e8f5a','#2f4a33','#c8b483'], size:'50 × 50 m', levels:'지상 · 유적 2층 · 동굴', glb:false,
    tags:['유적','다리','폭포'] },
  { id:'desert', idx:'MAP 06', name:'DESERT TOWN', sub:'사막 마을',
    desc:'모래 언덕과 흙벽 건축물, 좁은 골목과 옥상 계단, 버려진 차량 엄폐물.',
    palette:['#e3b46b','#a87a44','#6f4a28'], size:'48 × 48 m', levels:'지상 · 옥상', glb:false,
    tags:['모래','골목','차량'] }
];

export const MODES = [
  { id:'dm', name:'개인 데스매치', short:'DM', team:false, respawn:true, icon:'◈',
    desc:'모두가 적. 최다 킬이 승리.', scoreLabel:'킬' },
  { id:'tdm', name:'팀 데스매치', short:'TDM', team:true, respawn:true, icon:'⚔',
    desc:'코랄 vs 블루. 팀 합계 킬로 승부.', scoreLabel:'팀 킬' },
  { id:'survival', name:'서바이벌', short:'SURV', team:false, respawn:false, icon:'☠',
    desc:'리스폰 없음. 마지막 생존자가 승리.', scoreLabel:'생존' },
  { id:'zombie', name:'좀비 협동', short:'CO-OP', team:true, respawn:true, icon:'☣',
    desc:'라운드마다 강해지는 AI 좀비를 막아냅니다.', scoreLabel:'라운드' },
  { id:'practice', name:'연습 모드', short:'TRAIN', team:false, respawn:true, icon:'◎',
    desc:'AI 봇과 움직이는 표적으로 훈련.', scoreLabel:'점수' },
  { id:'free', name:'자유 모드', short:'FREE', team:false, respawn:true, icon:'✧',
    desc:'점수 제한 없이 맵을 자유롭게 누립니다.', scoreLabel:'킬' }
];
export const MODE_BY_ID = Object.fromEntries(MODES.map(m=>[m.id,m]));

export const DIFFICULTY = {
  easy:{ id:'easy', name:'쉬움', aim:0.35, reaction:0.85, speed:0.78, dmg:0.7, fov:0.9 },
  normal:{ id:'normal', name:'보통', aim:0.55, reaction:0.5, speed:0.92, dmg:1, fov:1 },
  hard:{ id:'hard', name:'어려움', aim:0.78, reaction:0.28, speed:1.05, dmg:1.2, fov:1.15 }
};

export const COLORS = [
  { name:'코랄', hex:'#ff5b45' }, { name:'선셋', hex:'#ff8f3c' },
  { name:'골드', hex:'#ffc23c' }, { name:'라임', hex:'#b7f34a' },
  { name:'민트', hex:'#38dfa1' }, { name:'시안', hex:'#35e0e0' },
  { name:'스카이', hex:'#35a7ff' }, { name:'네이비', hex:'#3a5a8c' },
  { name:'퍼플', hex:'#9b5cff' }, { name:'핑크', hex:'#ff5fa2' },
  { name:'화이트', hex:'#eef3fb' }, { name:'그레이', hex:'#8a97a8' },
  { name:'차콜', hex:'#39424f' }, { name:'블랙', hex:'#161b22' },
  { name:'브라운', hex:'#8a6240' }, { name:'올리브', hex:'#6d7a3a' }
];

/* box built parts: size [w,h,d], pos relative to anchor origin in metres, color slot ('main'|'alt') */
export const COSMETICS = {
  hair:[
    { id:'hair_none', name:'기본', price:0, boxes:[] },
    { id:'hair_spike', name:'스파이크', price:180, main:'#2a2f3a', boxes:[
      { s:[0.40,0.12,0.40], p:[0,0.14,0] },
      { s:[0.10,0.16,0.10], p:[-0.12,0.26,-0.06], alt:1 },
      { s:[0.10,0.20,0.10], p:[0.0,0.28,0.02], alt:1 },
      { s:[0.10,0.15,0.10], p:[0.13,0.25,-0.05], alt:1 }
    ]},
    { id:'hair_pony', name:'포니테일', price:220, main:'#5a3a22', boxes:[
      { s:[0.42,0.14,0.42], p:[0,0.12,0] },
      { s:[0.14,0.34,0.14], p:[0,0.02,-0.28] },
      { s:[0.10,0.20,0.10], p:[0,-0.16,-0.36] }
    ]},
    { id:'hair_buzz', name:'버즈컷', price:150, main:'#3d2a1c', boxes:[
      { s:[0.38,0.06,0.38], p:[0,0.13,0] }
    ]},
    { id:'hair_mohawk', name:'모히칸', price:320, main:'#c94f2a', boxes:[
      { s:[0.06,0.16,0.40], p:[0,0.20,0] },
      { s:[0.06,0.10,0.16], p:[0,0.30,-0.06] }
    ]},
    { id:'hair_wave', name:'롱웨이브', price:380, main:'#1f2430', boxes:[
      { s:[0.46,0.18,0.46], p:[0,0.10,0] },
      { s:[0.44,0.34,0.10], p:[0,-0.03,-0.20] },
      { s:[0.10,0.40,0.16], p:[-0.23,-0.05,0.02] },
      { s:[0.10,0.40,0.16], p:[0.23,-0.05,0.02] }
    ]}
  ],
  hat:[
    { id:'hat_none', name:'없음', price:0, boxes:[] },
    { id:'hat_cap', name:'캡', price:200, main:'#2c3f61', boxes:[
      { s:[0.40,0.10,0.40], p:[0,0.20,0] },
      { s:[0.36,0.03,0.18], p:[0,0.17,0.24] }
    ]},
    { id:'hat_beanie', name:'비니', price:240, main:'#8a4b2a', boxes:[
      { s:[0.42,0.18,0.42], p:[0,0.18,0] },
      { s:[0.10,0.10,0.10], p:[0,0.30,0], alt:1 }
    ]},
    { id:'hat_helmet', name:'헬멧', price:420, main:'#4b5f7a', boxes:[
      { s:[0.48,0.24,0.50], p:[0,0.19,0] },
      { s:[0.50,0.06,0.16], p:[0,0.10,0.20] },
      { s:[0.06,0.06,0.06], p:[0.26,0.20,0], alt:1 }
    ]},
    { id:'hat_hood', name:'후드', price:340, main:'#2b3444', boxes:[
      { s:[0.50,0.26,0.52], p:[0,0.16,0] },
      { s:[0.50,0.30,0.10], p:[0,-0.04,-0.24] }
    ]},
    { id:'hat_crown', name:'크라운', price:1200, main:'#ffc23c', boxes:[
      { s:[0.40,0.08,0.40], p:[0,0.26,0] },
      { s:[0.06,0.12,0.06], p:[-0.14,0.34,0.12] },
      { s:[0.06,0.16,0.06], p:[0,0.36,0] },
      { s:[0.06,0.12,0.06], p:[0.14,0.34,-0.12] }
    ]}
  ],
  glasses:[
    { id:'gl_none', name:'없음', price:0, boxes:[] },
    { id:'gl_sport', name:'스포츠 고글', price:180, main:'#1b2230', boxes:[
      { s:[0.40,0.10,0.06], p:[0,0.02,0.19] },
      { s:[0.06,0.04,0.10], p:[0.20,0.02,0.10] }
    ]},
    { id:'gl_round', name:'라운드', price:200, main:'#c9d7e8', boxes:[
      { s:[0.12,0.12,0.05], p:[-0.09,0.02,0.19] },
      { s:[0.12,0.12,0.05], p:[0.09,0.02,0.19] },
      { s:[0.08,0.02,0.03], p:[0,0.03,0.19] }
    ]},
    { id:'gl_visor', name:'바이저', price:380, main:'#2b3550', boxes:[
      { s:[0.44,0.14,0.10], p:[0,0.03,0.17] },
      { s:[0.44,0.03,0.06], p:[0,0.10,0.19], alt:1 }
    ]},
    { id:'gl_pixel', name:'픽셀 셰이드', price:460, main:'#12141a', boxes:[
      { s:[0.34,0.06,0.04], p:[0,0.04,0.20] },
      { s:[0.10,0.02,0.04], p:[0,0.00,0.20], alt:1 }
    ]}
  ],
  top:[
    { id:'top_none', name:'기본', price:0, boxes:[] },
    { id:'top_vest', name:'전술 베스트', price:260, main:'#3b4a5f', boxes:[
      { s:[0.62,0.50,0.42], p:[0,0.05,0.0] },
      { s:[0.16,0.14,0.06], p:[-0.16,-0.04,0.23] },
      { s:[0.16,0.14,0.06], p:[0.16,-0.04,0.23] }
    ]},
    { id:'top_jacket', name:'파카', price:340, main:'#2f3b4d', boxes:[
      { s:[0.66,0.56,0.46], p:[0,0.02,0] },
      { s:[0.66,0.10,0.46], p:[0,0.30,0], alt:1 },
      { s:[0.10,0.40,0.10], p:[0.34,0.0,0.02] }
    ]},
    { id:'top_hoodie', name:'후디', price:300, main:'#6a4a7a', boxes:[
      { s:[0.64,0.52,0.44], p:[0,0.04,0] },
      { s:[0.30,0.14,0.14], p:[0,0.28,-0.20], alt:1 }
    ]},
    { id:'top_armor', name:'플레이트 아머', price:980, main:'#8794a6', boxes:[
      { s:[0.60,0.40,0.46], p:[0,0.10,0] },
      { s:[0.34,0.22,0.06], p:[0,0.14,0.24], alt:1 },
      { s:[0.20,0.10,0.10], p:[0,0.30,0.16] }
    ]}
  ],
  bottom:[
    { id:'bt_none', name:'기본', price:0, boxes:[] },
    { id:'bt_cargo', name:'카고 팬츠', price:220, main:'#3c4a3a', boxes:[
      { s:[0.56,0.34,0.40], p:[0,-0.10,0] },
      { s:[0.14,0.14,0.06], p:[-0.24,-0.12,0.20] },
      { s:[0.14,0.14,0.06], p:[0.24,-0.12,0.20] }
    ]},
    { id:'bt_shorts', name:'숏 팬츠', price:180, main:'#5b6b7c', boxes:[
      { s:[0.54,0.16,0.38], p:[0,-0.02,0] }
    ]},
    { id:'bt_legarmor', name:'아머 레그', price:620, main:'#77879c', boxes:[
      { s:[0.56,0.20,0.42], p:[0,-0.04,0] },
      { s:[0.16,0.28,0.10], p:[-0.16,-0.16,0.20], alt:1 },
      { s:[0.16,0.28,0.10], p:[0.16,-0.16,0.20], alt:1 }
    ]},
    { id:'bt_skirt', name:'탤런 스커트', price:420, main:'#4a3b5c', boxes:[
      { s:[0.58,0.26,0.44], p:[0,-0.06,0] },
      { s:[0.62,0.04,0.46], p:[0,-0.20,0], alt:1 }
    ]}
  ],
  acc:[
    { id:'acc_none', name:'없음', price:0, boxes:[] },
    { id:'acc_pack', name:'백팩', price:260, main:'#39424f', anchor:'back', boxes:[
      { s:[0.40,0.46,0.20], p:[0,0.10,-0.34] },
      { s:[0.10,0.10,0.06], p:[0,0.20,-0.44], alt:1 }
    ]},
    { id:'acc_wing', name:'숄더 윙', price:520, main:'#4b6fa8', anchor:'back', boxes:[
      { s:[0.10,0.36,0.28], p:[-0.26,0.24,-0.28] },
      { s:[0.10,0.36,0.28], p:[0.26,0.24,-0.28] }
    ]},
    { id:'acc_scarf', name:'스카프', price:200, main:'#ff5b45', boxes:[
      { s:[0.40,0.10,0.36], p:[0,-0.06,0.02] },
      { s:[0.14,0.36,0.08], p:[0.12,-0.24,0.18], alt:1 }
    ]},
    { id:'acc_drone', name:'드론', price:880, main:'#9fb2c9', anchor:'back', boxes:[
      { s:[0.24,0.12,0.24], p:[0.36,0.34,-0.20] },
      { s:[0.06,0.06,0.06], p:[0.48,0.34,-0.20], alt:1 },
      { s:[0.06,0.06,0.06], p:[0.24,0.34,-0.20], alt:1 }
    ]}
  ]
};

export const COSMETIC_CATEGORY = {
  hair:'헤어', hat:'모자', glasses:'안경', top:'상의', bottom:'하의', acc:'액세서리'
};
export const COSMETIC_BY_ID = {};
for(const cat of Object.keys(COSMETICS)) for(const item of COSMETICS[cat]){ item.cat = cat; COSMETIC_BY_ID[item.id] = item; }

export const MISSIONS = [
  { id:'m_kill5', text:'적 5명 처치', metric:'kills', goal:5, xp:120, coin:80 },
  { id:'m_play2', text:'경기 2회 완료', metric:'matches', goal:2, xp:100, coin:60 },
  { id:'m_win1', text:'경기 1회 승리', metric:'wins', goal:1, xp:150, coin:100 },
  { id:'m_head3', text:'헤드샷 3회', metric:'headshots', goal:3, xp:130, coin:90 },
  { id:'m_reload10', text:'재장전 10회', metric:'reloads', goal:10, xp:80, coin:50 },
  { id:'m_survive', text:'서바이벌 1회 완료', metric:'survivalMatches', goal:1, xp:140, coin:90 },
  { id:'m_zombie1', text:'좀비 웨이브 1회 클리어', metric:'zombieRounds', goal:1, xp:160, coin:110 },
  { id:'m_map3', text:'서로 다른 맵 2곳 플레이', metric:'uniqueMaps', goal:2, xp:110, coin:70 }
];

export const ACHIEVEMENTS = [
  { id:'a_first', name:'첫 발사', desc:'첫 경기를 완료', metric:'matches', goal:1 },
  { id:'a_kill10', name:'사수', desc:'누적 10 킬', metric:'kills', goal:10 },
  { id:'a_kill50', name:'베테랑', desc:'누적 50 킬', metric:'kills', goal:50 },
  { id:'a_win3', name:'승리 습관', desc:'3승 달성', metric:'wins', goal:3 },
  { id:'a_hs10', name:'정밀 사격', desc:'헤드샷 10회', metric:'headshots', goal:10 },
  { id:'a_lv5', name:'성장', desc:'레벨 5 달성', metric:'level', goal:5 },
  { id:'a_map6', name:'전장 순례', desc:'6개 맵 모두 플레이', metric:'uniqueMaps', goal:6 },
  { id:'a_zombie5', name:'방역 완료', desc:'좀비 5 웨이브', metric:'zombieRounds', goal:5 }
];

export const DEFAULT_SETTINGS = {
  quality:'mid', resolution:1, shadow:1, fov:82, shake:1,
  volMaster:80, volBgm:45, volSfx:80,
  sens:52, adsSens:70, touchSens:58, btnSize:100, btnAlpha:80, btnLayout:'right', fireBtn:'right',
  gyro:0, aimAssist:1, haptic:1, playerName:'댕댕2'
};

export const BOT_NAMES = [
  'Rex','Nova','Kilo','Milo','Ace','Juno','Vex','Rook','Pixel','Zen','Fable','Orbit',
  'Echo','Hazel','Rune','Cove','Brisk','Sable','Tide','Quill','Mako','Dune','Ion','Vale'
];

export const DEFAULT_SERVER = '';

export const XP_TABLE = level => 500 + (level - 1) * 260;
export const COIN_PER_KILL = 12;
export const COIN_PER_WIN = 90;
export const XP_PER_KILL = 22;
export const XP_PER_WIN = 140;
