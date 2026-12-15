/* BLOCK : FIRE — combat HUD */
import { $, el, esc } from '../ui.js';
import { MODE_BY_ID, WEAPON_BY_ID } from '../data.js';

export class HUD {
  constructor(){
    this.root = $('#hud');
    this.minimap = $('#minimap');
    this.mmCtx = this.minimap ? this.minimap.getContext('2d') : null;
    this.staticMap = null;
    this.lastText = 0;
    this.lastMinimap = 0;
    this.bannerTimer = 0;
    this.streakTimer = 0;
    this.hitTimer = 0;
    this.dmgTimers = [];
    this.bind();
  }

  bind(){
    this.el = {
      hp:$('#hp-val'), hpFill:$('#hp-fill'), armor:$('#armor-val'),
      ammoMag:$('#ammo-mag'), ammoRes:$('#ammo-res'), ammoBox:$('.ammo'), ammoHint:$('#ammo-hint'),
      timer:$('#match-timer'), coral:$('#score-coral'), blue:$('#score-blue'),
      mode:$('#match-mode'), mmLabel:$('#mm-label'),
      wcName:$('#wc-name'), wcType:$('#wc-type'), wcSlot:$('#wc-slot'),
      reloadBar:$('.reload-bar'), reloadFill:$('#reload-fill'), reloadText:$('#reload-text'),
      weaponSlots:$('#weapon-slots'),
      crosshair:$('#crosshair'), hitmarker:$('#hitmarker'),
      killfeed:$('#killfeed'), respawn:$('#respawn'), respawnTime:$('#respawn-time'),
      banner:$('#round-banner'), streak:$('#streak'),
      scoreboard:$('#scoreboard'), sbBody:$('#sb-body'), sbTitle:$('#sb-title'),
      dmgDirs:$('#dmg-dirs'), xp:$('#hud-xp'), hudXpStrip:$('.xp-strip')
    };
  }

  setMap(built){
    this.built = built;
    this.el.mmLabel.textContent = built.info ? built.info.name : built.id.toUpperCase();
    this.buildStaticMinimap();
  }

  buildStaticMinimap(){
    if(!this.mmCtx || !this.built) return;
    const size = 200;
    const c = document.createElement('canvas');
    c.width = size; c.height = size;
    const g = c.getContext('2d');
    const b = this.built.bounds;
    const spanX = b.maxX - b.minX, spanZ = b.maxZ - b.minZ;
    const span = Math.max(spanX, spanZ);
    g.fillStyle = 'rgba(9,15,25,0.55)';
    g.fillRect(0, 0, size, size);
    const toX = x => (x - b.minX) / span * size + (size - spanX / span * size) / 2;
    const toY = z => (z - b.minZ) / span * size + (size - spanZ / span * size) / 2;
    const sc = size / span;
    // solids
    for(const s of this.built.solids){
      const h = s.top;
      let col = 'rgba(120,148,180,0.55)';
      if(h > 3) col = 'rgba(150,178,210,0.75)';
      if(h > 6) col = 'rgba(178,203,232,0.85)';
      if(s.y0 > 1.5) col = 'rgba(120,200,255,0.5)';
      g.fillStyle = col;
      g.fillRect(toX(s.x - s.w/2), toY(s.z - s.d/2), Math.max(1.2, s.w * sc), Math.max(1.2, s.d * sc));
    }
    // border
    g.strokeStyle = 'rgba(140,180,220,0.35)';
    g.lineWidth = 2;
    g.strokeRect(1, 1, size - 2, size - 2);
    this.staticMap = c;
    this.mmSpan = span;
    this.mmBounds = b;
  }

  drawMinimap(player, bots){
    if(!this.mmCtx || !this.staticMap) return;
    const size = 200;
    const g = this.mmCtx;
    g.clearRect(0, 0, size, size);
    g.drawImage(this.staticMap, 0, 0);
    const b = this.mmBounds;
    const span = this.mmSpan;
    const toX = x => (x - b.minX) / span * size + (size - (b.maxX - b.minX) / span * size) / 2;
    const toY = z => (z - b.minZ) / span * size + (size - (b.maxZ - b.minZ) / span * size) / 2;

    for(const bot of bots){
      if(!bot.alive) continue;
      g.beginPath();
      g.fillStyle = bot.kind === 'zombie' ? '#7bff8a' : bot.team === 'coral' ? '#ff7a63' : bot.team === 'blue' ? '#5cb8ff' : '#ffc23c';
      g.arc(toX(bot.pos.x), toY(bot.pos.z), 3.2, 0, Math.PI * 2);
      g.fill();
    }
    // player arrow
    const px = toX(player.pos.x), py = toY(player.pos.z);
    g.save();
    g.translate(px, py);
    g.rotate(-player.yaw);
    g.beginPath();
    g.fillStyle = '#ffffff';
    g.moveTo(0, -6);
    g.lineTo(4.5, 5);
    g.lineTo(0, 2.5);
    g.lineTo(-4.5, 5);
    g.closePath();
    g.fill();
    g.strokeStyle = 'rgba(0,0,0,.6)';
    g.lineWidth = 1;
    g.stroke();
    g.restore();
    // view cone
    g.save();
    g.translate(px, py);
    g.rotate(-player.yaw);
    g.beginPath();
    g.moveTo(0, 0);
    g.arc(0, 0, 26, -Math.PI/2 - 0.5, -Math.PI/2 + 0.5);
    g.closePath();
    g.fillStyle = 'rgba(255,255,255,0.08)';
    g.fill();
    g.restore();
  }

  setWeapons(slots, current, states){
    if(!this.el.weaponSlots) return;
    this.el.weaponSlots.innerHTML = '';
    slots.forEach((def, i) => {
      const st = states[i];
      const d = el('div', 'ws-item' + (i === current ? ' on' : ''), `${i+1} ${esc(def.name)}`);
      this.el.weaponSlots.appendChild(d);
    });
  }

  update(state, dtMs){
    const now = performance.now();
    const p = state.player;
    const def = state.def;

    if(now - this.lastText > 90){
      this.lastText = now;
      this.el.hp.textContent = Math.ceil(p.hp);
      const ratio = Math.max(0, p.hp / p.maxHp);
      this.el.hpFill.style.width = (ratio * 100) + '%';
      this.el.hpFill.className = 'hp-fill' + (ratio < 0.25 ? ' crit' : ratio < 0.5 ? ' warn' : '');
      this.el.armor.textContent = Math.ceil(p.armor);

      this.el.ammoMag.textContent = state.ammo;
      this.el.ammoRes.textContent = state.reserve;
      this.el.ammoBox.classList.toggle('low', state.ammo <= Math.max(1, Math.ceil(def.mag * 0.25)));
      this.el.ammoHint.textContent = state.reloading ? '재장전 중…' : state.ammo === 0 ? (state.reserve === 0 ? '탄약 없음' : 'R 재장전') : (def.auto ? '연사' : '단발');

      const t = Math.max(0, state.timeLeft);
      if(t > 4000){
        this.el.timer.textContent = '∞';
      } else {
        const mm = Math.floor(t / 60), ss = Math.floor(t % 60);
        this.el.timer.textContent = `${String(mm).padStart(2,'0')}:${String(ss).padStart(2,'0')}`;
      }
      this.el.coral.textContent = state.scoreCoral;
      this.el.blue.textContent = state.scoreBlue;
      this.el.mode.textContent = state.modeLabel;

      this.el.wcName.textContent = def.name;
      this.el.wcType.textContent = state.typeLabel;
      this.el.wcSlot.textContent = (state.slot + 1);
    }

    // reload bar
    if(this.el.reloadBar){
      if(state.reloading){
        this.el.reloadBar.classList.add('on');
        this.el.reloadFill.style.width = (state.reloadProgress * 100) + '%';
        this.el.reloadText.textContent = '재장전';
      } else this.el.reloadBar.classList.remove('on');
    }

    // crosshair spread
    if(this.el.crosshair){
      const spread = state.spread;
      const gap = 6 + spread * 12;
      this.el.crosshair.style.setProperty('--gap', gap.toFixed(1) + 'px');
      this.el.crosshair.classList.toggle('ads', state.ads > 0.6);
    }

    if(now - this.lastMinimap > 70){
      this.lastMinimap = now;
      this.drawMinimap(p, state.bots || []);
    }

    // timers
    if(this.hitTimer > 0){
      this.hitTimer -= dtMs;
      if(this.hitTimer <= 0) this.el.hitmarker.classList.remove('show', 'kill');
    }
    if(this.bannerTimer > 0){
      this.bannerTimer -= dtMs;
      if(this.bannerTimer <= 0) this.el.banner.classList.remove('on');
    }
    if(this.streakTimer > 0){
      this.streakTimer -= dtMs;
      if(this.streakTimer <= 0) this.el.streak.classList.remove('on');
    }
    for(let i = this.dmgTimers.length - 1; i >= 0; i--){
      this.dmgTimers[i].t -= dtMs;
      if(this.dmgTimers[i].t <= 0){
        const d = this.dmgTimers[i].el;
        if(d && d.parentNode) d.parentNode.removeChild(d);
        this.dmgTimers.splice(i, 1);
      }
    }
  }

  hitmarker(kill){
    if(!this.el.hitmarker) return;
    this.el.hitmarker.classList.remove('show', 'kill');
    void this.el.hitmarker.offsetWidth;
    this.el.hitmarker.classList.add('show');
    if(kill) this.el.hitmarker.classList.add('kill');
    this.hitTimer = 300;
  }

  damageFrom(worldPos, player){
    if(!this.el.dmgDirs) return;
    const dx = worldPos.x - player.pos.x;
    const dz = worldPos.z - player.pos.z;
    const ang = Math.atan2(dx, dz) - player.yaw;
    const d = el('div', 'dd');
    d.style.transform = `rotate(${(-ang * 180 / Math.PI).toFixed(1)}deg)`;
    this.el.dmgDirs.appendChild(d);
    this.dmgTimers.push({ el:d, t:820 });
  }

  killfeed(killer, victim, weaponName, hs, isMe){
    if(!this.el.killfeed) return;
    const row = el('div', 'kf-row');
    row.innerHTML = `<span class="a">${esc(killer)}</span><span class="w">${esc(weaponName)}</span>${hs ? '<span class="hs">◎</span>' : ''}<span class="b">${esc(victim)}</span>`;
    if(isMe) row.style.borderColor = 'rgba(255,91,69,.85)';
    this.el.killfeed.appendChild(row);
    while(this.el.killfeed.children.length > 5) this.el.killfeed.removeChild(this.el.killfeed.firstChild);
    setTimeout(() => { if(row.parentNode) row.parentNode.removeChild(row); }, 5200);
  }

  banner(text, sub, ms){
    if(!this.el.banner) return;
    this.el.banner.innerHTML = esc(text) + (sub ? `<small>${esc(sub)}</small>` : '');
    this.el.banner.classList.add('on');
    this.bannerTimer = ms || 2200;
  }

  streak(text){
    if(!this.el.streak) return;
    this.el.streak.textContent = text;
    this.el.streak.classList.add('on');
    this.streakTimer = 1800;
  }

  showRespawn(sec, show){
    if(!this.el.respawn) return;
    this.el.respawn.classList.toggle('on', !!show);
    if(show) this.el.respawnTime.textContent = Math.max(0, Math.ceil(sec));
  }

  scoreboard(open, data){
    if(!this.el.scoreboard) return;
    this.el.scoreboard.classList.toggle('on', !!open);
    if(open && data) this.renderScoreboard(data);
  }

  renderScoreboard(data){
    const wrap = this.el.sbBody;
    if(!wrap) return;
    wrap.innerHTML = '';
    const mkTable = (rows, title, cls) => {
      const box = el('div', 'sb-team');
      const head = el('div', 'sb-team-head ' + cls, `<span>${esc(title)}</span><span>${rows.reduce((a,r)=>a+(r.score||0),0)}</span>`);
      box.appendChild(head);
      const header = el('div', 'sb-row head', '<span>#</span><span class="sb-n">플레이어</span><span class="sb-k">킬</span><span class="sb-d">데스</span><span class="sb-s">점수</span>');
      box.appendChild(header);
      rows.sort((a,b) => (b.score || 0) - (a.score || 0)).forEach((r, i) => {
        const row = el('div', 'sb-row' + (r.me ? ' me' : ''), `
          <span>${i+1}</span>
          <span class="sb-n">${esc(r.name)}${r.bot ? ' <span style="opacity:.5;font-size:9px">AI</span>' : ''}</span>
          <span class="sb-k">${r.kills || 0}</span>
          <span class="sb-d">${r.deaths || 0}</span>
          <span class="sb-s">${r.score || 0}</span>`);
        box.appendChild(row);
      });
      return box;
    };

    if(data.teams){
      wrap.appendChild(mkTable(data.teams.coral || [], 'CORAL 코랄', 'coral'));
      wrap.appendChild(mkTable(data.teams.blue || [], 'BLUE 블루', 'blue'));
      if(data.teams.ffa && data.teams.ffa.length) wrap.appendChild(mkTable(data.teams.ffa, 'FFA', 'coral'));
    } else {
      wrap.appendChild(mkTable(data.rows || [], data.title || '점수판', 'coral'));
    }
    if(this.el.sbTitle) this.el.sbTitle.textContent = data.title || '점수판';
  }

  reset(){
    if(this.el.killfeed) this.el.killfeed.innerHTML = '';
    if(this.el.dmgDirs) this.el.dmgDirs.innerHTML = '';
    this.dmgTimers = [];
    this.showRespawn(0, false);
    if(this.el.banner) this.el.banner.classList.remove('on');
    if(this.el.streak) this.el.streak.classList.remove('on');
    this.scoreboard(false);
  }
}
