/* BLOCK : FIRE — persistence layer
   - PostgreSQL  : DATABASE_URL 이 있을 때 (pg)
   - SQLite      : DB_PATH 가 있을 때 (better-sqlite3, optional)
   - JSON 파일   : 둘 다 없을 때 (의존성 0, 기본값)
   모든 경로는 같은 인터페이스를 사용합니다. */

const fs = require('fs');
const path = require('path');

const TABLE_WEAPONS = ['flurry','wink','glacier','solstice','dynamo','cinder','zip','bud','orbit','eclipse','canopy','snowdrop','pixel_cat','sun_disk','bloom'];

function defaultProfile(name){
  return {
    name: name || 'PLAYER',
    character: 'frost',
    level: 1, xp: 0, coins: 600,
    kills: 0, deaths: 0, headshots: 0, wins: 0, matches: 0,
    loadout: { 1:'glacier', 2:'flurry', 3:'snowdrop' },
    cosmetics: {}, unlocks: {}, updatedAt: new Date().toISOString()
  };
}

class JsonStore {
  constructor(file){
    this.file = file;
    this.data = { players: {}, matches: [] };
    try{
      fs.mkdirSync(path.dirname(file), { recursive: true });
      if(fs.existsSync(file)) this.data = JSON.parse(fs.readFileSync(file, 'utf8'));
    }catch(err){ console.warn('[db] json load failed', err.message); }
    this.dirty = false;
    this.timer = setInterval(() => this.flush(), 4000);
    if(this.timer.unref) this.timer.unref();
  }
  kind(){ return 'json'; }
  async loadPlayer(name){
    return this.data.players[String(name)] || null;
  }
  async savePlayer(profile){
    if(!profile || !profile.name) return;
    this.data.players[profile.name] = Object.assign(defaultProfile(profile.name), profile, { updatedAt:new Date().toISOString() });
    this.dirty = true;
    return this.data.players[profile.name];
  }
  async applyMatchResult(entries, match){
    for(const e of entries){
      const p = this.data.players[e.name] || defaultProfile(e.name);
      p.kills += e.kills || 0;
      p.deaths += e.deaths || 0;
      p.headshots += e.headshots || 0;
      p.matches += 1;
      if(e.win) p.wins += 1;
      p.coins += (e.kills || 0) * 12 + (e.win ? 90 : 0);
      p.xp += (e.kills || 0) * 22 + (e.win ? 140 : 0);
      while(p.xp >= 500 + (p.level - 1) * 260){ p.xp -= 500 + (p.level - 1) * 260; p.level += 1; }
      p.updatedAt = new Date().toISOString();
      this.data.players[e.name] = p;
    }
    this.data.matches.unshift(Object.assign({ at:new Date().toISOString() }, match));
    if(this.data.matches.length > 200) this.data.matches.length = 200;
    this.dirty = true;
    return true;
  }
  async leaderboard(limit){
    const rows = Object.values(this.data.players).map(p => ({
      name:p.name, level:p.level, kills:p.kills, deaths:p.deaths, wins:p.wins, matches:p.matches,
      rating:(p.kills || 0) * 40 + (p.wins || 0) * 150 - (p.deaths || 0) * 5
    }));
    rows.sort((a, b) => b.rating - a.rating);
    return rows.slice(0, limit || 20);
  }
  flush(){
    if(!this.dirty) return;
    try{
      fs.writeFileSync(this.file, JSON.stringify(this.data, null, 1));
      this.dirty = false;
    }catch(err){ console.warn('[db] json flush failed', err.message); }
  }
}

class SqlStore {
  constructor(kind, client){
    this.k = kind;
    this.client = client;
  }
  kind(){ return this.k; }
  placeholders(n){
    if(this.k === 'postgres') return Array.from({ length:n }, (_, i) => '$' + (i + 1)).join(',');
    return Array.from({ length:n }, () => '?').join(',');
  }
  async loadPlayer(name){
    const sql = this.k === 'postgres'
      ? 'SELECT * FROM players WHERE name = $1'
      : 'SELECT * FROM players WHERE name = ?';
    const res = this.k === 'postgres' ? await this.client.query(sql, [name]) : this.client.prepare(sql).get(name);
    const row = this.k === 'postgres' ? (res.rows && res.rows[0]) : res;
    if(!row) return null;
    const parse = v => (typeof v === 'string' ? safeJson(v) : v);
    return {
      name:row.name, character:row.character_id, level:row.level, xp:row.xp, coins:row.coins,
      kills:row.kills, deaths:row.deaths, headshots:row.headshots, wins:row.wins, matches:row.matches,
      loadout:parse(row.loadout), cosmetics:parse(row.cosmetics), unlocks:parse(row.unlocks),
      updatedAt:row.updated_at
    };
  }
  async savePlayer(p){
    if(!p || !p.name) return null;
    const cur = await this.loadPlayer(p.name) || defaultProfile(p.name);
    const merged = Object.assign(cur, p);
    if(this.k === 'postgres'){
      const sql = `INSERT INTO players (name, character_id, level, xp, coins, kills, deaths, headshots, wins, matches, loadout, cosmetics, unlocks)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
        ON CONFLICT (name) DO UPDATE SET character_id=$2, level=$3, xp=$4, coins=$5, kills=$6, deaths=$7,
          headshots=$8, wins=$9, matches=$10, loadout=$11, cosmetics=$12, unlocks=$13, updated_at=NOW()`;
      await this.client.query(sql, [merged.name, merged.character || 'frost', merged.level || 1, merged.xp || 0,
        merged.coins || 0, merged.kills || 0, merged.deaths || 0, merged.headshots || 0, merged.wins || 0,
        merged.matches || 0, JSON.stringify(merged.loadout || {}), JSON.stringify(merged.cosmetics || {}), JSON.stringify(merged.unlocks || {})]);
    } else {
      const sql = `INSERT INTO players (name, character_id, level, xp, coins, kills, deaths, headshots, wins, matches, loadout, cosmetics, unlocks)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
        ON CONFLICT(name) DO UPDATE SET character_id=?, level=?, xp=?, coins=?, kills=?, deaths=?,
          headshots=?, wins=?, matches=?, loadout=?, cosmetics=?, unlocks=?`;
      this.client.prepare(sql).run(merged.name, merged.character || 'frost', merged.level || 1, merged.xp || 0,
        merged.coins || 0, merged.kills || 0, merged.deaths || 0, merged.headshots || 0, merged.wins || 0,
        merged.matches || 0, JSON.stringify(merged.loadout || {}), JSON.stringify(merged.cosmetics || {}), JSON.stringify(merged.unlocks || {}),
        merged.character || 'frost', merged.level || 1, merged.xp || 0, merged.coins || 0, merged.kills || 0, merged.deaths || 0,
        merged.headshots || 0, merged.wins || 0, merged.matches || 0, JSON.stringify(merged.loadout || {}), JSON.stringify(merged.cosmetics || {}), JSON.stringify(merged.unlocks || {}));
    }
    return merged;
  }
  async applyMatchResult(entries, match){
    for(const e of entries){
      const p = await this.loadPlayer(e.name) || defaultProfile(e.name);
      p.kills = (p.kills || 0) + (e.kills || 0);
      p.deaths = (p.deaths || 0) + (e.deaths || 0);
      p.headshots = (p.headshots || 0) + (e.headshots || 0);
      p.matches = (p.matches || 0) + 1;
      if(e.win) p.wins = (p.wins || 0) + 1;
      p.coins = (p.coins || 0) + (e.kills || 0) * 12 + (e.win ? 90 : 0);
      p.xp = (p.xp || 0) + (e.kills || 0) * 22 + (e.win ? 140 : 0);
      while(p.xp >= 500 + (p.level - 1) * 260){ p.xp -= 500 + (p.level - 1) * 260; p.level += 1; }
      await this.savePlayer(p);
    }
    if(this.k === 'postgres'){
      await this.client.query(
        'INSERT INTO matches (room_code, map_id, mode_id, duration_sec, winner_team, result) VALUES ($1,$2,$3,$4,$5,$6)',
        [match.roomCode, match.map, match.mode, match.duration || 0, match.winner || null, JSON.stringify(match)]
      );
    }
    return true;
  }
  async leaderboard(limit){
    if(this.k === 'postgres'){
      const res = await this.client.query(
        'SELECT name, level, kills, deaths, wins, matches, (kills*40 + wins*150 - deaths*5) AS rating FROM players ORDER BY rating DESC LIMIT $1',
        [limit || 20]
      );
      return res.rows;
    }
    return this.client.prepare(
      'SELECT name, level, kills, deaths, wins, matches, (kills*40 + wins*150 - deaths*5) AS rating FROM players ORDER BY rating DESC LIMIT ?'
    ).all(limit || 20);
  }
}

function safeJson(s){
  try{ return JSON.parse(s); }catch(e){ return {}; }
}

async function createStore(env, rootDir){
  if(env.DATABASE_URL){
    try{
      const { Pool } = require('pg');
      const pool = new Pool({ connectionString: env.DATABASE_URL, ssl: env.PGSSL === 'false' ? false : { rejectUnauthorized:false } });
      const sql = fs.readFileSync(path.join(rootDir, 'db', 'schema.sql'), 'utf8');
      await pool.query(sql).catch(err => console.warn('[db] schema apply warning:', err.message));
      console.log('[db] PostgreSQL 연결됨');
      return new SqlStore('postgres', pool);
    }catch(err){
      console.warn('[db] PostgreSQL 사용 불가, 파일 저장소로 대체:', err.message);
    }
  }
  if(env.DB_PATH){
    try{
      const Database = require('better-sqlite3');
      const file = path.resolve(rootDir, env.DB_PATH);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const db = new Database(file);
      db.exec(`
        CREATE TABLE IF NOT EXISTS players (
          name TEXT PRIMARY KEY, character_id TEXT, level INTEGER DEFAULT 1, xp INTEGER DEFAULT 0,
          coins INTEGER DEFAULT 600, kills INTEGER DEFAULT 0, deaths INTEGER DEFAULT 0,
          headshots INTEGER DEFAULT 0, wins INTEGER DEFAULT 0, matches INTEGER DEFAULT 0,
          loadout TEXT, cosmetics TEXT, unlocks TEXT, updated_at TEXT DEFAULT (datetime('now'))
        );`);
      console.log('[db] SQLite:', file);
      return new SqlStore('sqlite', db);
    }catch(err){
      console.warn('[db] better-sqlite3 사용 불가, 파일 저장소로 대체:', err.message);
    }
  }
  const file = path.join(rootDir, 'data', 'players.json');
  console.log('[db] JSON 파일 저장소:', file);
  return new JsonStore(file);
}

module.exports = { createStore, defaultProfile, TABLE_WEAPONS };
