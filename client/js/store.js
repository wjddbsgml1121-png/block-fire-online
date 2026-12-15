/* BLOCK : FIRE — local profile store (localStorage) */
import { DEFAULT_SETTINGS, MISSIONS, ACHIEVEMENTS, COSMETICS, XP_TABLE,
  COIN_PER_KILL, COIN_PER_WIN, XP_PER_KILL, XP_PER_WIN, WEAPON_BY_ID, MAPS } from './data.js';

const KEY = 'bf_profile_v1';
const SETKEY = 'bf_settings_v1';

function todayKey(){
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}
function uid(){ return Math.random().toString(36).slice(2,10); }

const DEFAULT_COS = { hair:'hair_none', hat:'hat_none', glasses:'gl_none', top:'top_none', bottom:'bt_none', acc:'acc_none' };
const DEFAULT_COS_COLOR = { hair:'#2a2f3a', hat:'#2c3f61', glasses:'#1b2230', top:'#3b4a5f', bottom:'#3c4a3a', acc:'#ff5b45' };

export function makeDefaultProfile(){
  const p = {
    id: uid(),
    name:'댕댕2',
    createdAt: Date.now(),
    level:1, xp:0, coins:600,
    character:'frost',
    cosmetics: Object.assign({}, DEFAULT_COS),
    cosColors: Object.assign({}, DEFAULT_COS_COLOR),
    accent:'#ff5b45',
    loadout:{ 1:'glacier', 2:'flurry', 3:'snowdrop' },
    unlocks:{ weapons:{ glacier:1, flurry:1, cinder:1, bud:1, snowdrop:1 }, skins:{}, cosmetics:{} },
    stats:{ kills:0, deaths:0, headshots:0, wins:0, matches:0, reloads:0, survivalMatches:0,
      zombieRounds:0, playTime:0, uniqueMaps:[], weaponKills:{} },
    missions:{ date:'', items:[] },
    achievements:{},
    history:[],
    settings: Object.assign({}, DEFAULT_SETTINGS),
    serverUrl:''
  };
  return p;
}

function mergeDefaults(p){
  const d = makeDefaultProfile();
  const out = Object.assign({}, d, p);
  out.stats = Object.assign({}, d.stats, p.stats || {});
  out.unlocks = Object.assign({}, d.unlocks, p.unlocks || {});
  out.unlocks.weapons = Object.assign({}, d.unlocks.weapons, (p.unlocks && p.unlocks.weapons) || {});
  out.unlocks.skins = Object.assign({}, (p.unlocks && p.unlocks.skins) || {});
  out.unlocks.cosmetics = Object.assign({}, (p.unlocks && p.unlocks.cosmetics) || {});
  out.cosmetics = Object.assign({}, d.cosmetics, p.cosmetics || {});
  out.cosColors = Object.assign({}, d.cosColors, p.cosColors || {});
  out.loadout = Object.assign({}, d.loadout, p.loadout || {});
  out.settings = Object.assign({}, DEFAULT_SETTINGS, p.settings || {});
  out.history = Array.isArray(p.history) ? p.history : [];
  out.stats.uniqueMaps = Array.isArray(out.stats.uniqueMaps) ? out.stats.uniqueMaps : [];
  return out;
}

export class Store {
  constructor(){
    this.listeners = [];
    this.profile = this.read();
    this.ensureDailyMissions();
  }

  read(){
    let raw = null;
    try { raw = localStorage.getItem(KEY); } catch(e){ raw = null; }
    if(!raw) return makeDefaultProfile();
    try {
      const p = JSON.parse(raw);
      return mergeDefaults(p);
    } catch(e){
      return makeDefaultProfile();
    }
  }

  save(){
    try { localStorage.setItem(KEY, JSON.stringify(this.profile)); } catch(e){}
    this.emit();
  }

  onChange(fn){ this.listeners.push(fn); }
  emit(){ for(const fn of this.listeners){ try{ fn(this.profile); }catch(e){} } }

  /* ---------- settings ---------- */
  get settings(){ return this.profile.settings; }
  setSetting(k, v){
    this.profile.settings[k] = v;
    try { localStorage.setItem(SETKEY, JSON.stringify(this.profile.settings)); } catch(e){}
    this.save();
  }
  setSettings(obj){
    Object.assign(this.profile.settings, obj);
    try { localStorage.setItem(SETKEY, JSON.stringify(this.profile.settings)); } catch(e){}
    this.save();
  }

  /* ---------- level / currency ---------- */
  get level(){ return this.profile.level; }
  get xp(){ return this.profile.xp; }
  xpNeeded(){ return XP_TABLE(this.profile.level); }
  addXp(amount){
    let p = this.profile;
    p.xp += Math.max(0, Math.round(amount));
    let leveled = 0;
    while(p.xp >= XP_TABLE(p.level)){
      p.xp -= XP_TABLE(p.level);
      p.level += 1;
      leveled++;
    }
    this.save();
    return leveled;
  }
  addCoins(n){ this.profile.coins = Math.max(0, this.profile.coins + Math.round(n)); this.save(); }
  spendCoins(n){
    if(this.profile.coins < n) return false;
    this.profile.coins -= n; this.save(); return true;
  }

  /* ---------- unlocks ---------- */
  hasWeapon(id){
    const w = WEAPON_BY_ID[id];
    if(!w) return false;
    if(!w.cost) return true;
    return !!this.profile.unlocks.weapons[id];
  }
  unlockWeapon(id){
    const w = WEAPON_BY_ID[id]; if(!w) return false;
    if(this.hasWeapon(id)) return true;
    if(!this.spendCoins(w.cost)) return false;
    this.profile.unlocks.weapons[id] = 1; this.save(); return true;
  }
  hasSkin(id, stage){
    if(stage === 0) return this.hasWeapon(id);
    return !!this.profile.unlocks.skins[id + '::' + stage];
  }
  unlockSkin(id, stage, price){
    const k = id + '::' + stage;
    if(this.profile.unlocks.skins[k]) return true;
    if(!this.spendCoins(price)) return false;
    this.profile.unlocks.skins[k] = 1; this.save(); return true;
  }
  hasCosmetic(id){
    const item = this.findCosmetic(id);
    if(!item) return false;
    if(!item.price) return true;
    return !!this.profile.unlocks.cosmetics[id];
  }
  unlockCosmetic(id){
    const item = this.findCosmetic(id); if(!item) return false;
    if(this.hasCosmetic(id)) return true;
    if(!this.spendCoins(item.price)) return false;
    this.profile.unlocks.cosmetics[id] = 1; this.save(); return true;
  }
  findCosmetic(id){
    for(const cat of Object.keys(COSMETICS)){
      const f = COSMETICS[cat].find(x => x.id === id);
      if(f) return f;
    }
    return null;
  }

  /* ---------- daily missions ---------- */
  ensureDailyMissions(){
    const t = todayKey();
    const m = this.profile.missions;
    if(m && m.date === t && Array.isArray(m.items) && m.items.length) return;
    // deterministic 3-of-N rotation per day (seeded shuffle, no unbounded loop)
    let seed = (Number(t.replace(/-/g,'')) % 2147483647) || 1;
    const rnd = () => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed / 0x7fffffff;
    };
    const pool = MISSIONS.map((m, i) => i);
    for(let i = pool.length - 1; i > 0; i--){
      const j = Math.floor(rnd() * (i + 1));
      const tmp = pool[i]; pool[i] = pool[j]; pool[j] = tmp;
    }
    const idx = pool.slice(0, 3);
    this.profile.missions = {
      date: t,
      items: idx.map(i => ({ id: MISSIONS[i].id, progress:0, done:false, claimed:false }))
    };
    this.save();
  }
  bumpMission(metric, amount){
    if(amount === undefined) amount = 1;
    let changed = false;
    for(const it of this.profile.missions.items){
      const def = MISSIONS.find(x => x.id === it.id);
      if(!def || def.metric !== metric || it.done) continue;
      it.progress = Math.min(def.goal, it.progress + amount);
      if(it.progress >= def.goal){ it.done = true; }
      changed = true;
    }
    if(changed) this.save();
    return this.missionsReady();
  }
  missionsReady(){
    return this.profile.missions.items.filter(it => it.done && !it.claimed);
  }
  claimMission(id){
    const it = this.profile.missions.items.find(x => x.id === id);
    if(!it || !it.done || it.claimed) return null;
    const def = MISSIONS.find(x => x.id === id);
    it.claimed = true;
    this.profile.coins += def.coin;
    this.addXp(def.xp);
    this.save();
    return def;
  }
  claimAllMissions(){
    const out = [];
    for(const it of this.profile.missions.items.slice()){
      if(it.done && !it.claimed){
        const d = this.claimMission(it.id);
        if(d) out.push(d);
      }
    }
    return out;
  }

  /* ---------- achievements ---------- */
  checkAchievements(){
    const got = [];
    const st = this.profile.stats;
    for(const a of ACHIEVEMENTS){
      if(this.profile.achievements[a.id]) continue;
      let val = 0;
      if(a.metric === 'level') val = this.profile.level;
      else if(a.metric === 'uniqueMaps') val = st.uniqueMaps.length;
      else val = st[a.metric] || 0;
      if(val >= a.goal){
        this.profile.achievements[a.id] = 1;
        this.profile.coins += 120;
        got.push(a);
      }
    }
    if(got.length) this.save();
    return got;
  }

  /* ---------- match record ---------- */
  recordMatch(res){
    const p = this.profile, st = p.stats;
    st.matches += 1;
    st.kills += res.kills || 0;
    st.deaths += res.deaths || 0;
    st.headshots += res.headshots || 0;
    st.reloads += res.reloads || 0;
    st.playTime += Math.round(res.duration || 0);
    if(res.win) st.wins += 1;
    if(res.mode === 'survival') st.survivalMatches += 1;
    if(res.mode === 'zombie') st.zombieRounds += res.rounds || 0;
    if(res.mapId && !st.uniqueMaps.includes(res.mapId)) st.uniqueMaps.push(res.mapId);
    if(res.weaponKills){
      for(const k of Object.keys(res.weaponKills)){
        st.weaponKills[k] = (st.weaponKills[k] || 0) + res.weaponKills[k];
      }
    }
    const coin = (res.kills || 0) * COIN_PER_KILL + (res.win ? COIN_PER_WIN : 0) + (res.bonusCoin || 0);
    const xp = (res.kills || 0) * XP_PER_KILL + (res.win ? XP_PER_WIN : 0) + (res.bonusXp || 0);
    p.coins += coin;
    const leveled = this.addXp(xp);
    res.coinGain = coin; res.xpGain = xp; res.levelUp = leveled;

    this.bumpMission('kills', res.kills || 0);
    this.bumpMission('matches', 1);
    if(res.win) this.bumpMission('wins', 1);
    this.bumpMission('headshots', res.headshots || 0);
    this.bumpMission('reloads', res.reloads || 0);
    if(res.mode === 'survival') this.bumpMission('survivalMatches', 1);
    if(res.mode === 'zombie') this.bumpMission('zombieRounds', res.rounds || 0);
    if(res.mapId) this.bumpMission('uniqueMaps', 0);

    p.history.unshift({
      t: Date.now(), mode:res.mode, mapId:res.mapId, win:!!res.win,
      kills:res.kills || 0, deaths:res.deaths || 0, score:res.score || 0, place:res.place || 0
    });
    if(p.history.length > 40) p.history.length = 40;
    this.save();
    return { coin, xp, leveled, achievements: this.checkAchievements() };
  }

  /* ---------- ranking (local board) ---------- */
  ranking(){
    const st = this.profile.stats;
    const base = [
      { name:'TIDE_ACE', score: 4820 }, { name:'NyxRunner', score: 4310 },
      { name:'CoralFox', score: 3980 }, { name:'BoltMain', score: 3640 },
      { name:'Mossy', score: 3320 }, { name:'GlacierX', score: 3010 },
      { name:'PixelCat', score: 2760 }, { name:'Frostbyte', score: 2440 }
    ];
    const mine = st.kills * 40 + st.wins * 150 - st.deaths * 5;
    const rows = base.map((b, i) => ({ name:b.name, score:b.score, me:false }));
    rows.push({ name:this.profile.name || '나', score:Math.max(0, mine), me:true });
    rows.sort((a,b) => b.score - a.score);
    return rows.slice(0, 8);
  }

  /* ---------- character ---------- */
  setCharacter(id){ this.profile.character = id; this.save(); }
  setCosmetic(cat, id){ this.profile.cosmetics[cat] = id; this.save(); }
  setCosColor(cat, hex){ this.profile.cosColors[cat] = hex; this.save(); }
  setAccent(hex){ this.profile.accent = hex; this.save(); }
  setLoadout(slot, weaponId){ this.profile.loadout[slot] = weaponId; this.save(); }
  setName(name){ this.profile.name = (name || '').trim() || '플레이어'; this.save(); }
  setServerUrl(url){ this.profile.serverUrl = url || ''; this.save(); }

  reset(){
    this.profile = makeDefaultProfile();
    this.ensureDailyMissions();
    this.save();
  }
}
