/* BLOCK : FIRE — application boot, lobby and all menu screens */
import * as THREE from 'three';
import { Assets } from './loader.js';
import { Store } from './store.js';
import { AudioEngine } from './audio.js';
import { UI, $, $$, el, esc } from './ui.js';
import { Stage3D } from './stage.js';
import { NetClient } from './net/client.js';
import { Match } from './game/runtime.js';
import { buildMap, mapPreview } from './game/maps.js';
import {
  CHARACTERS, WEAPONS, WEAPON_BY_ID, CLASS_LABEL, SKIN_STAGES, COSMETICS, COSMETIC_CATEGORY,
  COSMETIC_BY_ID, COLORS, MAPS, MODES, MODE_BY_ID, MISSIONS, ACHIEVEMENTS, DIFFICULTY
} from './data.js';

const $id = id => document.getElementById(id);
const BF_CONFIG = window.BF_CONFIG || {};
const CONFIG_SERVER = BF_CONFIG.MULTIPLAYER_SERVER_URL || '';
const CONFIG_ROOM_KEY = BF_CONFIG.ROOM_QUERY_KEY || 'room';

class App {
  constructor(){
    this.store = new Store();
    this.audio = new AudioEngine();
    this.ui = new UI(this.audio);
    this.assets = new Assets();
    this.loaded = false;
    this.lobbyStage = null;
    this.czStage = null;
    this.arStage = null;
    this.match = null;
    this.net = new NetClient(this.store, this.ui);
    this.mapUrls = new Map();
    this.createCfg = {
      mapId:'tide', modeId:'tdm', maxPlayers:10, timeLimit:300, scoreLimit:30,
      public:true, password:'', bots:1, difficulty:'normal'
    };
    this.practiceMap = 'tide';
    this.practiceKind = 'range';
    this.lastConfig = null;
    this.armoryClass = 'all';
    this.armoryWeapon = 'glacier';
    this.armoryStage = 0;
    this.shopTab = 'weapon';
    this.czCat = 'hair';
    this.roomCfg = null;
    this.boundOfflineRoom = false;
  }

  async boot(){
    this.applySettingsToUi();
    this.setupLoadingStage();
    this.bindGlobalButtons();
    this.bindLobbyMenu();
    this.bindSettings();
    this.bindCreate();
    this.bindPractice();
    this.bindQuick();
    this.bindFriends();
    this.bindJoin();
    this.bindCustomize();
    this.bindArmory();
    this.bindShop();
    this.bindStats();
    this.bindRoom();
    this.bindNet();
    this.autoConnectServer();
    this.wireInviteLink();

    this.audio.setVolumes({
      master:this.store.settings.volMaster / 100,
      bgm:this.store.settings.volBgm / 100,
      sfx:this.store.settings.volSfx / 100
    });

    const tips = [
      'TIP · 우클릭으로 정밀 조준, Shift로 달리기',
      'TIP · 모바일은 화면 왼쪽 조이스틱, 오른쪽 드래그로 조준',
      'TIP · 가젯은 좌클릭으로 던집니다. 회복 지대는 아군에게 유효',
      'TIP · 01 SPARK / 02 PRISM / 03 CROWN 스킨은 무기 보관함에서 확인',
      'TIP · TIDE 07은 원본 Blender 충돌 데이터를 그대로 사용합니다'
    ];
    let tipIndex = 0;
    this.tipTimer = setInterval(() => {
      tipIndex = (tipIndex + 1) % tips.length;
      const t = $id('load-tip');
      if(t) t.textContent = tips[tipIndex];
    }, 3200);

    const stageNames = { 'assets/squad':'캐릭터 모델', 'assets/tide':'TIDE 07 맵', 'assets/arsenal':'무기 모델', 'assets/ascend':'진화 스킨' };
    let lastPct = 0;
    try{
      const result = await this.assets.loadAll(p => {
        const pct = Math.round(p.frac * 100);
        if(pct !== lastPct || p.doneFiles % 6 === 0){
          lastPct = pct;
          const fill = $id('load-fill');
          if(fill) fill.style.width = pct + '%';
          $id('load-pct').textContent = pct + '%';
          const key = Object.keys(stageNames).find(k => p.stage.startsWith(k)) || '';
          $id('load-stage').textContent = (stageNames[key] || '리소스') + ' 불러오는 중… ' + (p.stage.split('/').pop() || '');
          $id('load-files').textContent = `${p.doneFiles} / ${p.totalFiles} 파일`;
        }
      });
      this.loadMs = result.ms;
      this.loadErrors = result.errors || [];
    }catch(err){
      console.error(err);
      $id('load-stage').textContent = '불러오기 실패: ' + err.message;
      this.loadErrors = [err.message];
    }
    clearInterval(this.tipTimer);
    $id('load-fill').style.width = '100%';
    $id('load-pct').textContent = '100%';
    $id('load-stage').textContent = '준비 완료';
    $id('load-files').textContent = `${this.assets.glb.size} GLB · ${(this.assets.totalBytes/1048576).toFixed(1)} MB · ${this.loadMs || 0}ms`;
    const startBtn = $id('load-start');
    startBtn.disabled = false;
    startBtn.textContent = '입장하기';
    startBtn.onclick = () => this.enterLobby();
    this.loaded = true;
    if(this.loadErrors.length){
      console.warn('asset errors', this.loadErrors);
    }
  }

  setupLoadingStage(){
    try{
      this.loadStage = new Stage3D($id('load-canvas'), {
        autoSpin:true, dist:10.5, lookY:2.9,
        sky:{ top:'#0f2338', horizon:'#16324f', bottom:'#070b12' },
        ground:'#132c44', shadows:false
      });
      this.loadStage.start();
    }catch(err){
      console.warn('loading stage unavailable', err);
    }
  }

  enterLobby(){
    this.audio.resume();
    if(this.loadStage){ this.loadStage.dispose(); this.loadStage = null; }
    this.ui.show('lobby');
    this.initLobbyStage();
    this.audio.startBgm('lobby');
    this.refreshLobby();
    const inv = new URLSearchParams(location.search).get(CONFIG_ROOM_KEY);
    if(inv){
      $id('join-code').value = inv.toUpperCase();
      setTimeout(() => {
        this.ui.toast('초대 코드 ' + inv.toUpperCase() + ' — 서버 연결 후 참가할 수 있어요', 'gold', 4200);
      }, 500);
    }
  }

  initLobbyStage(){
    if(this.lobbyStage) return;
    try{
      const small = window.innerHeight < 560;
      this.lobbyStage = new Stage3D($id('lobby-canvas'), {
        autoSpin:true, dist:small ? 4.9 : 5.8, lookY:small ? 0.55 : 1.05, lookX:small ? -0.25 : -0.55,
        sky:{ top:'#14314e', horizon:'#2b6b8c', bottom:'#071019' },
        ground:'#15344c', shadows:true, quality:this.store.settings.quality
      });
      this.lobbyStage.start();
    }catch(err){
      console.error('lobby stage failed', err);
      return;
    }
    this.refreshLobbyModel();
  }

  refreshLobbyModel(){
    if(!this.lobbyStage) return;
    const p = this.store.profile;
    this.lobbyStage.setCharacter(this.assets, p);
    const w = this.currentWeaponDef();
    this.lobbyStage.setHeldWeapon(this.assets, w.id, this.bestSkin(w.id));
    const ch = CHARACTERS.find(c => c.id === p.character) || CHARACTERS[0];
    $id('lsl-char').textContent = ch.name;
    $id('lsl-weapon').textContent = w.name + ' · ' + CLASS_LABEL[w.cls];
  }

  currentWeaponDef(){
    const id = (this.store.profile.loadout && this.store.profile.loadout[1]) || 'glacier';
    return WEAPON_BY_ID[id] || WEAPONS[0];
  }
  bestSkin(id){
    let best = 0;
    for(const s of SKIN_STAGES){ if(s.stage && this.store.profile.unlocks.skins[id + '::' + s.stage]) best = s.stage; }
    return best;
  }

  refreshLobby(){
    const p = this.store.profile;
    $id('chip-name').textContent = p.name;
    $id('chip-lv').textContent = 'LV ' + p.level;
    const need = this.store.xpNeeded();
    $id('chip-fill').style.width = Math.min(100, (p.xp / need) * 100) + '%';
    $id('chip-avatar').textContent = (CHARACTERS.find(c => c.id === p.character) || CHARACTERS[0]).name.slice(0, 2);
    $id('coin-val').textContent = p.coins.toLocaleString('ko-KR');
    const badge = $id('net-badge');
    const txt = $id('net-badge-text');
    if(this.net.connected){
      badge.className = 'net-badge is-online';
      txt.textContent = '온라인 · ' + this.net.latency + 'ms';
    } else {
      badge.className = 'net-badge is-local';
      txt.textContent = '로컬 모드';
    }
    $id('lobby-note').textContent = this.net.connected
      ? '온라인 연결됨 · 친구를 초대할 수 있어요'
      : '로컬 모드 · AI 봇과 바로 플레이할 수 있어요';
    this.renderDaily();
    this.refreshLobbyModel();
  }

  renderDaily(){
    const wrap = $id('daily-list');
    if(!wrap) return;
    const items = this.store.profile.missions.items;
    wrap.innerHTML = '';
    let done = 0;
    for(const it of items){
      const def = MISSIONS.find(m => m.id === it.id);
      if(!def) continue;
      if(it.done) done++;
      const row = el('div', 'dm-row' + (it.done ? ' done' : ''));
      row.innerHTML = `<span class="dm-box">${it.done ? '✓' : ''}</span>
        <span class="dm-txt">${esc(def.text)}</span>
        <span class="dm-num">${it.progress}/${def.goal}</span>`;
      if(it.done && !it.claimed){
        const btn = el('button', 'btn btn-sm', '수령');
        btn.style.padding = '2px 7px';
        btn.style.fontSize = '9.5px';
        btn.onclick = () => {
          const d = this.store.claimMission(it.id);
          if(d){ this.audio.sfx('coin'); this.ui.toast(`미션 완료 · +${d.coin} 코인 · +${d.xp} XP`, 'gold'); this.refreshLobby(); }
        };
        row.appendChild(btn);
      }
      wrap.appendChild(row);
    }
    $id('daily-count').textContent = done + '/' + items.length;
    if(done === items.length && items.length) $id('daily-count').textContent = '완료';
  }

  /* ================= global buttons ================= */
  bindGlobalButtons(){
    $id('btn-lobby-sound').onclick = e => {
      this.audio.resume();
      this.audio.muted = !this.audio.muted;
      this.audio.applyVolumes();
      e.currentTarget.textContent = this.audio.muted ? '🔇 음소거' : '🔊 효과음';
      this.ui.toast(this.audio.muted ? '소리를 껐어요' : '소리를 켰어요');
    };
    $id('modal').addEventListener('click', e => { if(e.target.id === 'modal') this.ui.closeModal(); });
  }

  bindLobbyMenu(){
    $$('#lobby-menu .menu-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const target = btn.dataset.screen;
        this.openScreen(target);
      });
    });
  }

  openScreen(name){
    if(!this.loaded && name !== 'loading') return;
    if(name === 'lobby'){ this.showLobby(); return; }
    if(this.lobbyStage){ this.lobbyStage.stop(); }
    this.ui.show(name, { push:true });
    switch(name){
      case 'create': this.refreshCreate(); break;
      case 'practice': this.refreshPractice(); break;
      case 'customize': this.openCustomize(); break;
      case 'armory': this.openArmory(); break;
      case 'shop': this.openShop(); break;
      case 'stats': this.openStats(); break;
      case 'settings': this.refreshSettings(); break;
      case 'join': this.refreshJoin(); break;
      case 'friends': this.refreshFriends(); break;
      case 'quick': this.refreshQuick(); break;
      case 'room': break;
    }
  }

  showLobby(){
    this.closeStage('cz');
    this.closeStage('ar');
    this.ui.show('lobby');
    if(this.lobbyStage){ this.lobbyStage.resize(); this.lobbyStage.start(); }
    this.refreshLobby();
    this.audio.startBgm('lobby');
    this.audio.stopAmbience();
  }

  closeStage(which){
    if(which === 'cz' && this.czStage){ this.czStage.dispose(); this.czStage = null; }
    if(which === 'ar' && this.arStage){ this.arStage.dispose(); this.arStage = null; }
  }

  /* ================= match flow ================= */
  startMatch(cfg){
    if(this.match){ this.match.dispose(); this.match = null; }
    if(this.lobbyStage){ this.lobbyStage.stop(); }
    this.closeStage('cz'); this.closeStage('ar');
    this.audio.resume();
    this.ui.show('game');
    const mode = MODE_BY_ID[cfg.mode] || MODE_BY_ID.tdm;
    const config = Object.assign({
      mapId:'tide', mode:'tdm', maxPlayers:10, timeLimit:300, scoreLimit:30,
      bots:1, difficulty:'normal', practiceKind:'range'
    }, cfg);
    config.timeLimit = mode.id === 'practice' || mode.id === 'free' ? 99999 : config.timeLimit;
    this.lastConfig = Object.assign({}, config);
    try{
      this.match = new Match(this, config);
      this.match.start();
    }catch(err){
      console.error('match start failed', err);
      this.ui.modal('게임을 시작할 수 없습니다', esc(err.message) + '<br>WebGL 지원 브라우저인지 확인해 주세요.', [{ label:'로비로', primary:true, onClick:() => this.leaveMatch() }]);
    }
  }

  leaveMatch(){
    if(this.match){ this.match.dispose(); this.match = null; }
    this.showLobby();
  }

  openSettingsFromMatch(){
    this.showLobby();
    this.openScreen('settings');
  }

  /* ================= quick ================= */
  bindQuick(){
    $id('qs-go').onclick = () => {
      this.startMatch({
        mapId:'tide', mode:'tdm', maxPlayers:10, scoreLimit:30, timeLimit:300,
        bots:1, difficulty:'normal'
      });
    };
    $id('qs-last-go').onclick = () => {
      if(this.lastConfig) this.startMatch(Object.assign({}, this.lastConfig, { net:null }));
    };
  }

  refreshQuick(){
    const box = $id('qs-last');
    const btn = $id('qs-last-go');
    if(this.lastConfig){
      const m = MAPS.find(x => x.id === this.lastConfig.mapId);
      const md = MODE_BY_ID[this.lastConfig.mode];
      box.textContent = `${md ? md.name : this.lastConfig.mode} · ${m ? m.name : this.lastConfig.mapId} · ${this.lastConfig.maxPlayers || 10}명`;
      btn.disabled = false;
    } else {
      box.textContent = '아직 기록 없음 — 아래 버튼으로 바로 시작하세요';
      btn.disabled = true;
    }
    $id('qs-mode-info').textContent = this.net.connected
      ? '서버 연결됨 · 온라인 방을 만들면 친구가 참가할 수 있어요'
      : '로컬 모드 · AI 봇과 플레이합니다 (서버 연결 시 온라인 활성)';
  }

  /* ================= friends ================= */
  bindFriends(){
    $id('fr-nick').value = this.store.profile.name;
    $id('fr-create').onclick = () => {
      const nick = ($id('fr-nick').value || '').trim() || this.store.profile.name;
      this.store.setName(nick);
      const cfg = { name:nick + '의 방', map:'tide', mode:'tdm', maxPlayers:10, scoreLimit:30, timeLimit:300, public:true, password:'', difficulty:'normal' };
      if(this.net.connected){
        this.net.createRoom(cfg);
        this.setRoomCfg(cfg);
        this.ui.show('room', { push:true });
        this.renderRoom(null);
      } else {
        this.openLocalRoom(cfg);
      }
    };
    $id('fr-join').onclick = () => {
      const code = ($id('fr-code').value || '').trim().toUpperCase();
      if(code.length !== 6){ this.ui.toast('6자리 코드를 입력해 주세요', 'err'); return; }
      if(!this.net.connected){ this.ui.modal('서버 연결이 필요합니다', '지금은 로컬 모드입니다. 아래 서버 주소를 연결하면 친구 방에 참가할 수 있어요.', [{ label:'확인', primary:true }]); return; }
      this.net.joinRoom(code, '');
    };
    $id('srv-connect').onclick = () => {
      const url = ($id('srv-url').value || '').trim();
      if(!url){ this.ui.toast('서버 주소를 입력해 주세요', 'err'); return; }
      this.store.setServerUrl(url);
      this.net.connect(url);
      this.ui.toast('서버에 연결 중…');
    };
    $id('srv-default').onclick = () => {
      const def = this.defaultServer();
      $id('srv-url').value = def;
      if(!def) this.ui.toast('기본 서버가 설정되지 않았습니다. 직접 입력해 주세요');
    };
    $id('srv-url').value = this.defaultServer();
    $id('srv-default').title = CONFIG_SERVER ? 'config.js 기본값: ' + CONFIG_SERVER : '현재 페이지 주소(동일 서버) 사용';
  }

  /* server URL resolution: in-game override -> client/config.js -> same origin (if served by the node server) */
  defaultServer(){
    const saved = (this.store.profile.serverUrl || '').trim();
    if(saved) return saved;
    if(CONFIG_SERVER) return CONFIG_SERVER;
    if(location.protocol === 'http:' || location.protocol === 'https:'){
      // the node server serves client/ itself, so same-origin websocket works
      return (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host;
    }
    return '';
  }
  configuredServer(){ return CONFIG_SERVER; }

  /* connect on boot when a server address is configured (config.js or the player's saved address) */
  autoConnectServer(){
    if(this.autoConnectTried) return;
    const url = ((this.store.profile.serverUrl || '').trim()) || CONFIG_SERVER;
    if(!url) return;
    this.autoConnectTried = true;
    this.net.connect(url);
  }

  refreshFriends(){
    const st = $id('srv-state');
    if(this.net.connected){ st.className = 'tag tag-on'; st.textContent = '연결됨 · ' + this.net.latency + 'ms'; }
    else { st.className = 'tag tag-off'; st.textContent = '미연결'; }
    $id('fr-join-note').textContent = this.net.connected
      ? '연결됨 · 친구가 만든 방 코드를 입력하세요'
      : '로컬 모드입니다. 서버 연결 시 실제 친구와 함께 플레이합니다.';
  }

  /* ================= create ================= */
  bindCreate(){
    const maxSel = $id('cr-max');
    for(let i = 2; i <= 10; i++){
      const o = el('option', null, i + '명');
      o.value = i;
      maxSel.appendChild(o);
    }
    maxSel.value = 10;
    const timeSel = $id('cr-time');
    [[120,'2분'],[180,'3분'],[300,'5분'],[600,'10분'],[900,'15분']].forEach(t => {
      const o = el('option', null, t[1]); o.value = t[0]; timeSel.appendChild(o);
    });
    timeSel.value = 300;
    const scoreSel = $id('cr-score');
    [10, 20, 30, 50, 100].forEach(v => {
      const o = el('option', null, v + '점'); o.value = v; scoreSel.appendChild(o);
    });
    scoreSel.value = 30;

    $id('cr-go').onclick = () => this.submitCreate(false);
    $id('cr-offline').onclick = () => this.submitCreate(true);

    $id('cr-name').addEventListener('input', () => {
      this.createCfg.name = $id('cr-name').value;
    });
  }

  submitCreate(forceLocal){
    const cfg = {
      name: ($id('cr-name').value || '').trim() || (this.store.profile.name + '의 방'),
      map: this.createCfg.mapId,
      mode: this.createCfg.modeId,
      maxPlayers: parseInt($id('cr-max').value, 10),
      scoreLimit: parseInt($id('cr-score').value, 10),
      timeLimit: parseInt($id('cr-time').value, 10),
      public: $id('cr-public').value === '1',
      password: ($id('cr-pass').value || '').trim(),
      bots: parseInt($id('cr-bots').value, 10),
      difficulty: $id('cr-diff').value
    };
    const nick = ($id('cr-nick').value || '').trim() || this.store.profile.name;
    this.store.setName(nick);
    if(!forceLocal && this.net.connected){
      this.net.createRoom(cfg);
      this.setRoomCfg(cfg);
      this.ui.show('room', { push:true });
      this.renderRoom(null);
      return;
    }
    if(!forceLocal && !this.net.connected){
      this.openLocalRoom(cfg);
      return;
    }
    // straight into a local match with bots
    this.startMatch({
      mapId:cfg.map, mode:cfg.mode, maxPlayers:cfg.maxPlayers,
      scoreLimit:cfg.scoreLimit, timeLimit:cfg.timeLimit,
      bots:cfg.bots || 1, difficulty:cfg.difficulty
    });
  }

  refreshCreate(){
    this.buildMapGrid($id('cr-map-grid'), this.createCfg.mapId, id => {
      this.createCfg.mapId = id;
      this.refreshCreate();
    });
    this.buildModeGrid($id('cr-mode-grid'), this.createCfg.modeId, id => {
      this.createCfg.modeId = id;
      this.refreshCreate();
    });
    const m = MAPS.find(x => x.id === this.createCfg.mapId);
    const md = MODE_BY_ID[this.createCfg.modeId];
    $id('cr-map-name').textContent = m ? m.name : '';
    $id('cr-mode-name').textContent = md ? md.name : '';
  }

  buildMapGrid(container, selected, onPick){
    if(!container) return;
    container.innerHTML = '';
    for(const m of MAPS){
      const card = el('button', 'map-card' + (m.id === selected ? ' is-on' : ''));
      card.type = 'button';
      const url = this.mapUrls.get(m.id);
      if(url){
        const img = document.createElement('img');
        img.src = url; img.alt = m.name;
        card.appendChild(img);
      } else {
        const ph = el('div', 'mc-load', '미리보기…');
        ph.style.position = 'relative';
        ph.style.aspectRatio = '16/10';
        ph.style.background = `linear-gradient(135deg,${m.palette[0]},${m.palette[1]})`;
        card.appendChild(ph);
      }
      const body = el('div', 'mc-body', `<div class="mc-name">${esc(m.idx)} · ${esc(m.name)}</div><div class="mc-sub">${esc(m.sub)}</div>`);
      card.appendChild(body);
      card.onclick = () => { this.audio.sfx('click'); onPick(m.id); };
      container.appendChild(card);
    }
    this.ensurePreviews();
  }

  async ensurePreviews(){
    for(const m of MAPS){
      if(this.mapUrls.has(m.id)) continue;
      this.mapUrls.set(m.id, null);
      try{
        const built = buildMap(m.id, this.assets);
        const url = mapPreview(built, 320, 200);
        this.mapUrls.set(m.id, url);
        if(url){
          $$('.map-card').forEach(card => {
            const imgName = card.querySelector('.mc-name');
            if(imgName && imgName.textContent.includes(m.name)){
              const old = card.querySelector('.mc-load');
              if(old){
                const img = document.createElement('img');
                img.src = url; img.alt = m.name;
                card.replaceChild(img, old);
              }
            }
          });
        }
      }catch(err){
        console.warn('map preview failed', m.id, err);
      }
      await new Promise(r => setTimeout(r, 30));
    }
  }

  buildModeGrid(container, selected, onPick){
    if(!container) return;
    container.innerHTML = '';
    for(const md of MODES){
      const card = el('button', 'mode-card' + (md.id === selected ? ' is-on' : ''),
        `<b>${md.icon} ${esc(md.name)}</b><i>${esc(md.desc)}</i>`);
      card.type = 'button';
      card.onclick = () => { this.audio.sfx('click'); onPick(md.id); };
      container.appendChild(card);
    }
  }

  /* ================= practice ================= */
  bindPractice(){
    $$('.practice-card').forEach(card => {
      card.onclick = () => {
        const kind = card.dataset.practice;
        this.practiceKind = kind;
        if(kind === 'move'){
          this.startMatch({ mapId:this.practiceMap, mode:'free', maxPlayers:2, bots:0, timeLimit:99999, scoreLimit:0 });
        } else if(kind === 'bots'){
          this.startMatch({ mapId:this.practiceMap, mode:'practice', practiceKind:'bots', maxPlayers:6, bots:1, difficulty:'easy', timeLimit:99999, scoreLimit:0 });
        } else {
          this.startMatch({ mapId:this.practiceMap, mode:'practice', practiceKind:'range', maxPlayers:2, bots:0, timeLimit:99999, scoreLimit:0 });
        }
      };
    });
  }

  refreshPractice(){
    this.buildMapGrid($id('pr-map-grid'), this.practiceMap, id => {
      this.practiceMap = id;
      this.refreshPractice();
    });
    const m = MAPS.find(x => x.id === this.practiceMap);
    $id('pr-map-name').textContent = m ? m.name : '';
  }

  /* ================= join ================= */
  bindJoin(){
    $id('join-go').onclick = () => {
      const code = ($id('join-code').value || '').trim().toUpperCase();
      if(code.length !== 6){ this.ui.toast('6자리 코드를 입력해 주세요', 'err'); return; }
      if(!this.net.connected){ this.ui.toast('서버 미연결 · 로컬 모드에서는 참가할 수 없어요', 'err'); return; }
      this.net.joinRoom(code, '');
    };
    $id('join-refresh').onclick = () => {
      if(this.net.connected) this.net.listRooms();
      else this.refreshJoin();
    };
  }

  refreshJoin(){
    const list = $id('room-list');
    list.innerHTML = '';
    if(!this.net.connected){
      $id('join-note').textContent = '서버 미연결: 공개 방 목록은 서버 연결 후 표시됩니다. 지금은 AI 봇과 로컬 플레이만 가능합니다.';
      list.innerHTML = '<div class="room-empty">서버에 연결하면 공개 방 목록이 여기에 표시됩니다.</div>';
      return;
    }
    $id('join-note').textContent = '공개 방 목록';
    this.net.listRooms();
  }

  renderRoomList(rooms){
    const list = $id('room-list');
    if(!list) return;
    list.innerHTML = '';
    if(!rooms || !rooms.length){
      list.innerHTML = '<div class="room-empty">지금 열린 공개 방이 없습니다. 방을 만들어 보세요.</div>';
      return;
    }
    for(const r of rooms){
      const row = el('div', 'room-row');
      row.innerHTML = `<div class="rr-main"><b>${esc(r.name)}</b>
        <div class="rr-sub">${esc(r.mode.toUpperCase())} · ${esc(String(r.map).toUpperCase())} · ${r.players}/${r.maxPlayers}명 ${r.locked ? '· 🔒 비공개' : ''}</div></div>`;
      const btn = el('button', 'btn btn-sm btn-primary', '참가');
      btn.onclick = () => {
        if(r.locked){
          this.ui.modal('비밀번호가 필요합니다', '방 비밀번호를 입력해 주세요.<br><input id="join-pass" class="code-input" style="letter-spacing:2px;font-size:15px;margin-top:8px" maxlength="16" />', [
            { label:'취소' },
            { label:'참가', primary:true, onClick:() => {
              const pass = ($id('join-pass') || {}).value || '';
              this.net.joinRoom(r.code, pass);
            } }
          ]);
          return;
        }
        this.net.joinRoom(r.code, '');
      };
      row.appendChild(btn);
      list.appendChild(row);
    }
  }

  /* ================= customize ================= */
  bindCustomize(){
    $id('cz-zoom-in').onclick = () => this.czStage && this.czStage.zoom(0.86);
    $id('cz-zoom-out').onclick = () => this.czStage && this.czStage.zoom(1.16);
    $id('cz-rotate-l').onclick = () => this.czStage && this.czStage.rotateBy(-0.3);
    $id('cz-rotate-r').onclick = () => this.czStage && this.czStage.rotateBy(0.3);
    $id('cz-reset').onclick = () => this.czStage && this.czStage.resetView();
    $id('cz-save').onclick = () => { this.ui.toast('적용했어요', 'ok'); this.showLobby(); };
    $id('cz-random').onclick = () => {
      const p = this.store.profile;
      const chars = CHARACTERS[Math.floor(Math.random() * CHARACTERS.length)].id;
      this.store.setCharacter(chars);
      for(const cat of Object.keys(COSMETICS)){
        const items = COSMETICS[cat].filter(i => !i.price || this.store.hasCosmetic(i.id));
        const pick = items[Math.floor(Math.random() * items.length)];
        this.store.setCosmetic(cat, pick.id);
        this.store.setCosColor(cat, COLORS[Math.floor(Math.random() * COLORS.length)].hex);
      }
      this.store.setAccent(COLORS[Math.floor(Math.random() * COLORS.length)].hex);
      this.refreshCustomize();
      this.applyCzModel();
    };
  }

  openCustomize(){
    const canvas = $id('cz-canvas');
    if(!this.czStage){
      try{
        this.czStage = new Stage3D(canvas, {
          autoSpin:false, dist:4.7, lookY:1.02, autoYaw:0.45,
          sky:{ top:'#1c3450', horizon:'#2a5473', bottom:'#08121d' },
          ground:'#15344c', shadows:true
        });
      }catch(err){ console.warn(err); }
    }
    if(this.czStage){ this.czStage.resize(); this.czStage.start(); }
    this.refreshCustomize();
    this.applyCzModel();
  }

  applyCzModel(){
    if(!this.czStage) return;
    this.czStage.setCharacter(this.assets, this.store.profile);
    const w = this.currentWeaponDef();
    this.czStage.setHeldWeapon(this.assets, w.id, this.bestSkin(w.id));
  }

  refreshCustomize(){
    const p = this.store.profile;
    const ch = CHARACTERS.find(c => c.id === p.character) || CHARACTERS[0];
    $id('cz-name').textContent = ch.name;
    const chars = $id('cz-chars');
    chars.innerHTML = '';
    for(const c of CHARACTERS){
      const b = el('button', 'char-btn' + (c.id === p.character ? ' is-on' : ''),
        `<span>${esc(c.name)}</span><i>${esc(c.role.split(' · ')[0])}</i>`);
      b.onclick = () => {
        this.store.setCharacter(c.id);
        this.refreshCustomize();
        this.applyCzModel();
        this.audio.sfx('click');
      };
      chars.appendChild(b);
    }
    $$('#cz-tabs .cz-tab').forEach(t => {
      t.classList.toggle('is-on', t.dataset.cat === this.czCat);
      t.onclick = () => { this.czCat = t.dataset.cat; this.refreshCustomize(); };
    });
    const box = $id('cz-items');
    box.innerHTML = '';
    const items = COSMETICS[this.czCat] || [];
    for(const item of items){
      const owned = this.store.hasCosmetic(item.id);
      const on = p.cosmetics[this.czCat] === item.id;
      const b = el('button', 'cz-item' + (on ? ' is-on' : ''),
        `<b>${esc(item.name)}</b><i>${owned ? (item.price ? '보유' : '기본') : '🔒 ' + item.price + ' 코인'}</i>`);
      b.onclick = () => {
        if(!owned && item.price){
          if(this.store.unlockCosmetic(item.id)){
            this.audio.sfx('coin');
            this.ui.toast(`${item.name} 해금!`, 'gold');
          } else {
            this.ui.toast('코인이 부족합니다', 'err');
            return;
          }
        }
        this.store.setCosmetic(this.czCat, item.id);
        this.refreshCustomize();
        this.applyCzModel();
        this.audio.sfx('click');
      };
      box.appendChild(b);
    }
    // colors
    const sw = $id('cz-swatches');
    sw.innerHTML = '';
    const cur = p.cosColors[this.czCat];
    for(const c of COLORS){
      const b = el('button', 'sw-sw' + (c.hex === cur ? ' is-on' : ''));
      b.style.background = c.hex;
      b.title = c.name;
      b.onclick = () => {
        this.store.setCosColor(this.czCat, c.hex);
        $id('cz-color-name').textContent = c.name;
        this.refreshCustomize();
        this.applyCzModel();
      };
      sw.appendChild(b);
    }
    const accent = $id('cz-accent');
    accent.innerHTML = '';
    for(const c of COLORS){
      const b = el('button', 'sw-sw' + (c.hex === p.accent ? ' is-on' : ''));
      b.style.background = c.hex;
      b.title = c.name;
      b.onclick = () => {
        this.store.setAccent(c.hex);
        this.refreshCustomize();
        this.applyCzModel();
        this.audio.sfx('click');
      };
      accent.appendChild(b);
    }
  }

  /* ================= armory ================= */
  bindArmory(){
    $id('ar-spin').onclick = e => {
      if(!this.arStage) return;
      this.arStage.autoSpin = !this.arStage.autoSpin;
      e.currentTarget.textContent = this.arStage.autoSpin ? '자동 회전 켜짐' : '자동 회전 꺼짐';
    };
    $id('ar-equip').onclick = () => {
      const def = WEAPON_BY_ID[this.armoryWeapon];
      if(!def) return;
      if(!this.store.hasWeapon(def.id)){
        this.ui.toast('아직 해금되지 않은 무기입니다. 상점에서 해금하세요', 'err');
        return;
      }
      const slot = def.cls === 'pistol' ? 2 : (def.cls === 'gadget' || def.cls === 'melee') ? 3 : 1;
      this.store.setLoadout(slot, def.id);
      this.audio.sfx('coin');
      this.ui.toast(`${def.name} 을(를) 슬롯 ${slot} 에 장착했어요`, 'ok');
      this.refreshArmory();
    };
  }

  openArmory(){
    const canvas = $id('ar-canvas');
    if(!this.arStage){
      try{
        this.arStage = new Stage3D(canvas, {
          autoSpin:true, dist:2.5, lookY:1.05, autoYaw:0.7,
          sky:{ top:'#172a42', horizon:'#23445f', bottom:'#07111b' },
          ground:'#12293c', shadows:true, blocks:false
        });
      }catch(err){ console.warn(err); }
    }
    if(this.arStage){ this.arStage.resize(); this.arStage.start(); }
    this.refreshArmory();
  }

  refreshArmory(){
    const p = this.store.profile;
    $$('#ar-filters .chip').forEach(c => {
      c.classList.toggle('is-on', c.dataset.class === this.armoryClass);
      c.onclick = () => { this.armoryClass = c.dataset.class; this.refreshArmory(); };
    });
    const grid = $id('ar-grid');
    grid.innerHTML = '';
    let shown = 0;
    for(const w of WEAPONS){
      if(this.armoryClass !== 'all' && w.cls !== this.armoryClass) continue;
      for(const stage of SKIN_STAGES){
        if(stage.stage > 0 && !this.store.hasSkin(w.id, stage.stage) && !this.store.hasWeapon(w.id)) {
          // still show locked skins of locked weapons greyed
        }
        shown++;
        const owned = this.store.hasSkin(w.id, stage.stage);
        const cell = el('button', 'ar-cell' + (w.id === this.armoryWeapon && stage.stage === this.armoryStage ? ' is-on' : '') + (owned ? '' : ' is-locked'));
        cell.innerHTML = `<b>${esc(w.name)}</b><i>${stage.stage === 0 ? '기본' : stage.name}</i>
          <span class="rarity" style="background:${stage.stage === 0 ? '#8fa4c4' : stage.stage === 1 ? '#35a7ff' : stage.stage === 2 ? '#c04bff' : '#ffc23c'}"></span>`;
        cell.onclick = () => {
          this.armoryWeapon = w.id;
          this.armoryStage = stage.stage;
          this.refreshArmory();
        };
        grid.appendChild(cell);
      }
    }
    const def = WEAPON_BY_ID[this.armoryWeapon] || WEAPONS[0];
    $id('ar-name').textContent = def.name;
    $id('ar-type').textContent = CLASS_LABEL[def.cls] + ' · ' + (this.armoryStage === 0 ? '기본 외형' : SKIN_STAGES[this.armoryStage].name);
    if(this.arStage){
      this.arStage.setWeaponOnly(this.assets, def.name, this.armoryStage);
    }
    // stats
    const stats = $id('ar-stats');
    const pct = v => Math.max(2, Math.min(100, v));
    stats.innerHTML = `
      <div class="stat-line"><span>데미지</span><b>${def.dmg}${def.pellets > 1 ? ' ×' + def.pellets : ''}</b></div>
      <div class="stat-line"><span>연사</span><b>${def.rpm} RPM</b></div>
      <div class="stat-line"><span>명중률</span><span class="sbar"><i style="width:${pct(100 - def.spread * 12)}%"></i></span></div>
      <div class="stat-line"><span>사거리</span><span class="sbar"><i style="width:${pct(def.range)}%"></i></span></div>
      <div class="stat-line"><span>탄창</span><b>${def.mag} / ${def.reserve}</b></div>
      <div class="stat-line"><span>재장전</span><b>${def.reload.toFixed(2)}s</b></div>
      <div class="stat-line"><span>조준 배율</span><b>${def.zoom.toFixed(1)}x</b></div>
      <div class="stat-line"><span>반동</span><span class="sbar"><i style="width:${pct(def.recoil * 26)}%"></i></span></div>`;
    const slots = $id('ar-slots');
    slots.innerHTML = '';
    for(const s of [1,2,3]){
      const id = p.loadout[s];
      const wdef = WEAPON_BY_ID[id];
      const div = el('div', 'slot' + (wdef ? ' filled' : ''), wdef ? `<b>${esc(wdef.name)}</b>${CLASS_LABEL[wdef.cls]}` : '비어 있음');
      slots.appendChild(div);
    }
  }

  /* ================= shop ================= */
  bindShop(){
    $$('#shop-tabs .cz-tab').forEach(t => {
      t.onclick = () => { this.shopTab = t.dataset.shop; this.openShop(); };
    });
  }

  openShop(){
    const p = this.store.profile;
    $id('shop-coin').textContent = p.coins.toLocaleString('ko-KR');
    $$('#shop-tabs .cz-tab').forEach(t => t.classList.toggle('is-on', t.dataset.shop === this.shopTab));
    const grid = $id('shop-grid');
    grid.innerHTML = '';
    const card = (title, sub, price, owned, onBuy, art) => {
      const c = el('div', 'shop-card', `<div class="sc-art">${art || '◆'}</div><b>${esc(title)}</b><div class="sc-sub">${esc(sub)}</div>`);
      const row = el('div', 'sc-buy');
      if(owned){
        row.appendChild(el('span', 'owned', '보유'));
      } else {
        row.appendChild(el('span', 'price', '◆ ' + price));
        const b = el('button', 'btn btn-sm btn-primary', '해금');
        b.onclick = onBuy;
        row.appendChild(b);
      }
      c.appendChild(row);
      grid.appendChild(c);
    };

    if(this.shopTab === 'weapon'){
      for(const w of WEAPONS){
        for(const stage of SKIN_STAGES){
          if(!stage.stage) continue;
          const owned = this.store.hasSkin(w.id, stage.stage);
          const art = stage.stage === 1 ? '✦' : stage.stage === 2 ? '❖' : '♛';
          card(`${w.name} · ${stage.name}`, `${CLASS_LABEL[w.cls]} · ${stage.tag}`, stage.price, owned, () => {
            if(!this.store.hasWeapon(w.id)){ this.ui.toast('먼저 무기를 해금해야 합니다', 'err'); return; }
            if(this.store.unlockSkin(w.id, stage.stage, stage.price)){
              this.audio.sfx('coin');
              this.ui.toast(`${w.name} ${stage.name} 해금!`, 'gold');
              this.openShop();
            } else this.ui.toast('코인이 부족합니다', 'err');
          }, art);
        }
      }
      for(const w of WEAPONS){
        if(this.store.hasWeapon(w.id)) continue;
        card(w.name + ' (무기)', CLASS_LABEL[w.cls] + ' · 기본 해금', w.cost, false, () => {
          if(this.store.unlockWeapon(w.id)){ this.audio.sfx('coin'); this.ui.toast(w.name + ' 해금!', 'gold'); this.openShop(); }
          else this.ui.toast('코인이 부족합니다', 'err');
        }, '▮');
      }
    } else if(this.shopTab === 'cosmetic'){
      for(const cat of Object.keys(COSMETICS)){
        for(const item of COSMETICS[cat]){
          if(!item.price) continue;
          const owned = this.store.hasCosmetic(item.id);
          card(`${COSMETIC_CATEGORY[cat]} · ${item.name}`, '꾸미기 파츠', item.price, owned, () => {
            if(this.store.unlockCosmetic(item.id)){ this.audio.sfx('coin'); this.ui.toast(item.name + ' 해금!', 'gold'); this.openShop(); }
            else this.ui.toast('코인이 부족합니다', 'err');
          }, '✎');
        }
      }
    } else {
      const bundles = [
        { id:'b_starter', name:'스타터 팩', sub:'코인 1,200 + SPARK 스킨 2종', price:0, coins:1200 },
        { id:'b_skin', name:'스킨 컬렉션', sub:'PRISM 스킨 3종 무작위', price:2400 },
        { id:'b_gear', name:'기어 팩', sub:'꾸미기 파츠 3종 무작위', price:1600 }
      ];
      for(const b of bundles){
        card(b.name, b.sub, b.price || 0, false, () => {
          if(b.id === 'b_starter'){
            if(this.store.spendCoins(0)){ this.store.addCoins(1200); this.audio.sfx('coin'); this.ui.toast('스타터 코인 +1,200', 'gold'); this.openShop(); }
            return;
          }
          if(!this.store.spendCoins(b.price)){ this.ui.toast('코인이 부족합니다', 'err'); return; }
          this.audio.sfx('coin');
          this.ui.toast(b.name + ' 구매 완료', 'gold');
          this.openShop();
        }, '★');
      }
      const note = el('div', 'info-strip', '패키지는 게임 내 코인으로만 구매합니다. 실제 결제는 없습니다.');
      grid.appendChild(note);
    }
  }

  /* ================= stats ================= */
  bindStats(){}

  openStats(){
    const p = this.store.profile;
    const st = p.stats;
    const kd = st.deaths ? (st.kills / st.deaths).toFixed(2) : st.kills.toFixed(2);
    const cards = [
      ['레벨', 'LV ' + p.level], ['킬', st.kills], ['데스', st.deaths],
      ['K/D', kd], ['승리', st.wins], ['경기', st.matches]
    ];
    $id('stat-cards').innerHTML = cards.map(c => `<div class="stat-card"><i>${c[0]}</i><b>${c[1]}</b></div>`).join('');
    const ranks = this.store.ranking();
    $id('rank-list').innerHTML = ranks.map((r, i) =>
      `<div class="rank-row${r.me ? ' me' : ''}"><span class="rk">${i+1}</span><span class="rn">${esc(r.name)}</span><span class="rv">${r.score}</span></div>`
    ).join('');
    const ach = ACHIEVEMENTS;
    let got = 0;
    $id('ach-list').innerHTML = ach.map(a => {
      const done = !!p.achievements[a.id];
      if(done) got++;
      let val = a.metric === 'level' ? p.level : a.metric === 'uniqueMaps' ? st.uniqueMaps.length : (st[a.metric] || 0);
      return `<div class="ach-item${done ? ' done' : ''}"><span class="ai-ico">${done ? '★' : '☆'}</span>
        <span class="ai-txt">${esc(a.name)}<i>${esc(a.desc)} · ${Math.min(val, a.goal)}/${a.goal}</i></span>
        ${done ? '<span class="ai-done">달성</span>' : ''}</div>`;
    }).join('');
    $id('ach-count').textContent = got + '/' + ach.length;
    // daily missions (also reachable on phones where the lobby panel is hidden)
    const mBox = $id('stats-missions');
    if(mBox){
      mBox.innerHTML = '';
      let doneN = 0;
      for(const it of p.missions.items){
        const def = MISSIONS.find(m => m.id === it.id);
        if(!def) continue;
        if(it.done) doneN++;
        const row = el('div', 'dm-row' + (it.done ? ' done' : ''));
        row.innerHTML = `<span class="dm-box">${it.done ? '✓' : ''}</span><span class="dm-txt">${esc(def.text)}</span><span class="dm-num">${it.progress}/${def.goal}</span>`;
        if(it.done && !it.claimed){
          const btn = el('button', 'btn btn-sm', '수령');
          btn.onclick = () => {
            const d = this.store.claimMission(it.id);
            if(d){ this.audio.sfx('coin'); this.ui.toast(`+${d.coin} 코인 · +${d.xp} XP`, 'gold'); this.openStats(); this.refreshLobby(); }
          };
          row.appendChild(btn);
        }
        mBox.appendChild(row);
      }
      $id('mission-count').textContent = doneN + '/' + p.missions.items.length;
    }
    const wk = $id('weapon-kills');
    const entries = Object.keys(st.weaponKills || {}).sort((a,b) => st.weaponKills[b] - st.weaponKills[a]).slice(0, 10);
    wk.innerHTML = entries.length
      ? entries.map(k => `<div class="wk-row"><span>${esc(k)}</span><b>${st.weaponKills[k]}</b></div>`).join('')
      : '<div class="wk-row"><span>아직 기록 없음</span><b>0</b></div>';
  }

  /* ================= settings ================= */
  bindSettings(){
    const bind = (id, key, type, after) => {
      const node = $id(id);
      if(!node) return;
      const upd = () => {
        let v = node.value;
        if(type === 'int') v = parseInt(v, 10);
        else if(type === 'float') v = parseFloat(v);
        this.store.setSetting(key, v);
        if(after) after(v);
        $id('set-note').textContent = '설정이 저장되었습니다 · ' + new Date().toLocaleTimeString('ko-KR');
      };
      node.addEventListener('input', upd);
      node.addEventListener('change', upd);
    };
    bind('set-quality', 'quality', 'string', v => {
      if(this.lobbyStage) this.lobbyStage.quality = v;
      if(this.match) this.match.engine.applySettings(this.store.settings);
    });
    bind('set-resolution', 'resolution', 'float', () => { if(this.match) this.match.engine.applySettings(this.store.settings); });
    bind('set-shadow', 'shadow', 'int', () => { if(this.match) this.match.engine.applySettings(this.store.settings); });
    bind('set-fov', 'fov', 'int', () => { if(this.match) this.match.engine.applySettings(this.store.settings); });
    bind('set-shake', 'shake', 'int');
    bind('set-vol-master', 'volMaster', 'int', () => this.applyAudio());
    bind('set-vol-bgm', 'volBgm', 'int', () => this.applyAudio());
    bind('set-vol-sfx', 'volSfx', 'int', () => this.applyAudio());
    bind('set-sens', 'sens', 'int');
    bind('set-ads', 'adsSens', 'int');
    bind('set-tsens', 'touchSens', 'int', v => { if(this.match) this.match.input.settings.touchSens = v; });
    bind('set-bsize', 'btnSize', 'int', v => this.applyTouchLayout());
    bind('set-balpha', 'btnAlpha', 'int', v => this.applyTouchLayout());
    bind('set-blayout', 'btnLayout', 'string', () => this.applyTouchLayout());
    bind('set-firebtn', 'fireBtn', 'string', () => this.applyTouchLayout());
    bind('set-gyro', 'gyro', 'int', v => { if(this.match) this.match.input.enableGyro(v); this.ui.toast(v ? '자이로 조준을 켰어요' : '자이로 조준을 껐어요'); });
    bind('set-aimassist', 'aimAssist', 'int');
    bind('set-haptic', 'haptic', 'int');

    $id('set-nick').addEventListener('change', e => {
      this.store.setName(e.target.value);
      this.refreshLobby();
      this.ui.toast('닉네임을 바꿨어요');
    });
    $id('set-bpos').onclick = () => {
      this.store.setSetting('btnSize', 100);
      this.store.setSetting('btnAlpha', 80);
      this.store.setSetting('btnLayout', 'right');
      this.store.setSetting('fireBtn', 'right');
      this.applyTouchLayout();
      this.refreshSettings();
      this.ui.toast('버튼 배치를 초기화했어요');
    };
    $id('set-reset').onclick = () => {
      this.ui.confirm('모든 전적·코인·해금 기록을 삭제할까요?', () => {
        this.store.reset();
        this.refreshLobby();
        this.refreshSettings();
        this.ui.toast('기록을 삭제했어요', 'ok');
      });
    };
  }

  applyAudio(){
    const s = this.store.settings;
    this.audio.setVolumes({ master:s.volMaster / 100, bgm:s.volBgm / 100, sfx:s.volSfx / 100 });
  }

  applyTouchLayout(){
    const s = this.store.settings;
    const layer = $id('touch-layer');
    if(!layer) return;
    layer.style.setProperty('--btn-scale', (s.btnSize / 100).toFixed(2));
    layer.style.setProperty('--btn-alpha', (s.btnAlpha / 100).toFixed(2));
    document.body.classList.toggle('layout-left', s.btnLayout === 'left');
    document.body.classList.toggle('fire-both', s.fireBtn === 'both');
  }

  applySettingsToUi(){
    const s = this.store.settings;
    const set = (id, v) => { const n = $id(id); if(n) n.value = v; };
    set('set-quality', s.quality); set('set-resolution', s.resolution); set('set-shadow', s.shadow);
    set('set-fov', s.fov); set('set-shake', s.shake);
    set('set-vol-master', s.volMaster); set('set-vol-bgm', s.volBgm); set('set-vol-sfx', s.volSfx);
    set('set-sens', s.sens); set('set-ads', s.adsSens); set('set-tsens', s.touchSens);
    set('set-bsize', s.btnSize); set('set-balpha', s.btnAlpha); set('set-blayout', s.btnLayout);
    set('set-firebtn', s.fireBtn); set('set-gyro', s.gyro); set('set-aimassist', s.aimAssist);
    set('set-haptic', s.haptic); set('set-nick', s.playerName || this.store.profile.name);
    this.applyTouchLayout();
  }

  refreshSettings(){
    this.applySettingsToUi();
    const n = $id('set-nick');
    if(n) n.value = this.store.profile.name;
  }

  /* ================= room ================= */
  setRoomCfg(cfg){
    this.roomCfg = cfg;
  }

  openLocalRoom(cfg){
    this.setRoomCfg(cfg);
    this.boundOfflineRoom = true;
    this.ui.show('room', { push:true });
    this.renderRoom(null);
    this.genLocalCode();
  }

  genLocalCode(){
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    for(let i = 0; i < 6; i++) code += chars[Math.floor(Math.random() * chars.length)];
    this.localCode = code;
    $id('room-code').textContent = code;
  }

  bindRoom(){
    $id('room-leave').onclick = () => {
      if(this.net.connected && this.net.room) this.net.leave();
      this.showLobby();
    };
    $id('room-copy-code').onclick = () => {
      this.copyText(this.localCode || ($id('room-code').textContent || ''));
    };
    $id('room-copy-link').onclick = () => {
      const code = this.localCode || $id('room-code').textContent;
      this.copyText(this.inviteUrl(code));
    };
    $id('room-start').onclick = () => {
      if(this.net.connected && this.net.room){
        this.net.start();
      } else {
        const c = this.roomCfg || {};
        this.startMatch({
          mapId:c.map || 'tide', mode:c.mode || 'tdm',
          maxPlayers:c.maxPlayers || 10, scoreLimit:c.scoreLimit || 30,
          timeLimit:c.timeLimit || 300, bots:c.bots === undefined ? 1 : c.bots,
          difficulty:c.difficulty || 'normal'
        });
      }
    };
    $id('room-fill').onclick = () => {
      if(this.roomCfg) this.roomCfg.bots = 2;
      this.renderRoom(this.net.room);
      this.ui.toast('AI 봇으로 빈 자리를 채웁니다', 'ok');
    };
    $id('room-ready').onclick = () => {
      if(this.net.connected && this.net.room) this.net.ready(true);
      this.ui.toast('준비 완료');
    };
  }

  copyText(text){
    if(!text) return;
    const done = () => this.ui.toast('복사했어요', 'ok');
    if(navigator.clipboard && navigator.clipboard.writeText){
      navigator.clipboard.writeText(text).then(done).catch(() => this.fallbackCopy(text, done));
    } else this.fallbackCopy(text, done);
  }
  fallbackCopy(text, done){
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try{ document.execCommand('copy'); done(); }catch(e){ this.ui.toast('복사 실패 · ' + text, 'err'); }
    ta.remove();
  }

  renderRoom(room){
    const cfg = this.roomCfg || {};
    const code = room ? room.code : (this.localCode || '------');
    $id('room-code').textContent = code;
    const mode = MODE_BY_ID[room ? room.mode : cfg.mode] || MODE_BY_ID.tdm;
    const map = MAPS.find(x => x.id === (room ? room.map : cfg.map)) || MAPS[0];
    const maxPlayers = room ? room.maxPlayers : (cfg.maxPlayers || 10);
    $id('room-sub').textContent = (room ? room.name : (cfg.name || '내 방')) + ' · ' + mode.name + ' · ' + map.name;
    $id('room-mode-note').textContent = this.net.connected && room
      ? '서버 연결됨 · 코드를 공유하면 친구가 참가합니다'
      : '로컬 방입니다. 코드 공유는 서버 연결 후 실제 참가로 이어집니다.';
    const settings = $id('room-settings');
    settings.innerHTML = `
      <div class="rs-row"><span>맵</span><b>${esc(map.idx)} ${esc(map.name)}</b></div>
      <div class="rs-row"><span>모드</span><b>${esc(mode.name)}</b></div>
      <div class="rs-row"><span>최대 인원</span><b>${maxPlayers}명</b></div>
      <div class="rs-row"><span>경기 시간</span><b>${Math.round((room ? room.timeLimit : cfg.timeLimit || 300)/60)}분</b></div>
      <div class="rs-row"><span>목표 점수</span><b>${room ? room.scoreLimit : cfg.scoreLimit || 30}점</b></div>
      <div class="rs-row"><span>공개</span><b>${(room ? room.public : cfg.public) ? '공개' : '비공개'}</b></div>`;

    const list = $id('room-players');
    list.innerHTML = '';
    const players = room ? (room.players || []) : [];
    const rows = [];
    if(room && players.length){
      for(const pl of players){
        rows.push({ name:pl.name, host:pl.id === room.hostId, bot:false, ready:pl.ready, team:pl.team });
      }
    } else {
      rows.push({ name:this.store.profile.name, host:true, bot:false, ready:true, team:'coral' });
    }
    const botFill = !room && (cfg.bots === 2 || cfg.bots === 1) ? Math.min(maxPlayers - rows.length, 9) : 0;
    for(let i = 0; i < botFill; i++){
      rows.push({ name:'AI BOT ' + (i+1), host:false, bot:true, ready:true, team:i % 2 ? 'coral' : 'blue' });
    }
    for(const r of rows){
      const row = el('div', 'rp-row' + (r.bot ? ' bot' : '') + (r.host ? ' host' : ''));
      row.innerHTML = `<span class="rp-av" style="background:${r.team === 'blue' ? '#1b436b' : '#5a221a'}">${esc((r.name || '?').slice(0,2))}</span>
        <span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(r.name)}</span>
        ${r.host ? '<span class="rp-tag">방장</span>' : ''}
        ${r.bot ? '<span class="rp-tag">AI</span>' : ''}`;
      list.appendChild(row);
    }
    $id('room-count').textContent = rows.length + '/' + maxPlayers;
    $id('room-honest').textContent = this.net.connected && room
      ? '서버에 연결되어 있습니다. 방장이 시작하면 전원이 함께 입장합니다.'
      : '현재 오프라인/로컬 모드입니다. AI 봇은 초대된 친구가 아닙니다 — 서버 연결 시 실제 친구가 참가할 수 있습니다.';
    $id('room-start').textContent = (room && this.net.selfId && room.hostId !== this.net.selfId) ? '방장을 기다리는 중' : '게임 시작';
    $id('room-start').disabled = !!(room && this.net.selfId && room.hostId !== this.net.selfId);
    $id('room-fill').style.display = this.net.connected && room ? 'none' : '';
    $id('room-ready').style.display = this.net.connected && room ? '' : 'none';
  }

  /* ================= net wiring ================= */
  bindNet(){
    this.net.on('open', () => {
      this.ui.toast('서버 연결됨', 'ok');
      this.refreshLobby();
      this.refreshFriends();
    });
    this.net.on('close', () => {
      this.refreshLobby();
      if(this.ui.current === 'room') this.ui.toast('서버 연결이 끊겼습니다. 로컬 모드로 전환합니다', 'err');
    });
    this.net.on('error', msg => this.ui.toast(msg, 'err', 3200));
    this.net.on('welcome', msg => {
      if(this.pendingCreateCfg){ this.net.createRoom(this.pendingCreateCfg); this.pendingCreateCfg = null; }
    });
    this.net.on('room', room => {
      this.setRoomCfg({ name:room.name, map:room.map, mode:room.mode, maxPlayers:room.maxPlayers,
        scoreLimit:room.scoreLimit, timeLimit:room.timeLimit, public:room.public, bots:0, difficulty:'normal' });
      if(this.ui.current !== 'room' && !(room && room.state === 'playing' && this.match)) this.ui.show('room', { push:true });
      this.renderRoom(room);
      this.audio.sfx('click');
    });
    this.net.on('rooms', rooms => this.renderRoomList(rooms));
    this.net.on('start', msg => {
      const room = this.net.room;
      const cfg = {
        mapId:(room && room.map) || 'tide',
        mode:(room && room.mode) || 'tdm',
        maxPlayers:(room && room.maxPlayers) || 10,
        scoreLimit:(room && room.scoreLimit) || 30,
        timeLimit:(room && room.timeLimit) || 300,
        bots:0, difficulty:'normal', net:this.net
      };
      this.startMatch(cfg);
    });
    this.net.on('hit', msg => {
      if(!this.match) return;
      const m = this.match;
      if(msg.to === this.net.selfId){
        m.applyDamage(m.player, msg.dmg, null, msg.weapon, msg.hs);
      }
      if(msg.from === this.net.selfId){
        m.hud.hitmarker(!!msg.killed);
        this.audio.sfx(msg.killed ? 'hit_kill' : 'hit');
      }
    });
    this.net.on('kill', msg => {
      if(!this.match) return;
      this.match.hud.killfeed(msg.killerName || '?', msg.victimName || '?', msg.weapon || '—', msg.hs, msg.killer === this.net.selfId);
    });
    this.net.on('end', msg => {
      if(this.match) this.match.endMatch(msg.reason || '경기 종료');
    });
    this.net.on('left', () => {
      if(this.ui.current === 'room') this.showLobby();
    });
  }

  wireInviteLink(){
    const code = new URLSearchParams(location.search).get(CONFIG_ROOM_KEY);
    if(code) $id('fr-code').value = code.toUpperCase();
  }

  inviteUrl(code){
    return location.origin + location.pathname + '?' + CONFIG_ROOM_KEY + '=' + code;
  }
}

const app = new App();
window.__BF = app;
app.boot().catch(err => {
  console.error(err);
  const stage = document.getElementById('load-stage');
  if(stage) stage.textContent = '초기화 오류: ' + err.message;
});
