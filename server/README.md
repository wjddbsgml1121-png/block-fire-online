# BLOCK : FIRE — 서버 (Node.js + Express + ws)

권위(authoritative) 멀티플레이 서버. 방 관리, 20Hz 상태 브로드캐스트, 서버 판정 사격/체력/리스폰/점수,
기본 안티치트, 플레이어 전적 저장을 담당합니다.

## 실행
```bash
cd server
cp .env.example .env      # 필요하면 값 수정
npm install               # express, ws, dotenv (+ optional pg, better-sqlite3)
npm start                 # http://localhost:8080  ws://localhost:8080/
```

- `SERVE_CLIENT=true`(기본) + `../client` 폴더가 있으면 정적 클라이언트까지 함께 서빙합니다.
- 클라이언트만 따로 배포했다면 `SERVE_CLIENT=false`로 두고 WebSocket 주소만 알려 주세요.

## 점검
```bash
node test/smoke.js ws://127.0.0.1:8080
curl http://127.0.0.1:8080/health
curl http://127.0.0.1:8080/api/rooms
curl http://127.0.0.1:8080/api/leaderboard
```

smoke 테스트가 확인하는 항목: welcome / 방 생성 / 참가 / 방장 확인 / 공개방 목록 /
비방장 시작 차단 / 매치 시작 / 스냅샷 / 이동 브로드캐스트 / 순간이동 차단 / 서버 판정 피격 /
연사 제한 / HTTP health.

## HTTP API
| 메서드 | 경로 | 설명 |
|---|---|---|
| GET | `/health` | 상태, DB 종류, 방/인원 수 |
| GET | `/api/rooms` | 공개 방 목록 |
| GET | `/api/leaderboard` | 상위 20명 |
| GET | `/api/player/:name` | 플레이어 프로필 |

## WebSocket 메시지
클라이언트 → 서버
```
{t:'hello', name, character, token?}
{t:'create', cfg:{name, map, mode, maxPlayers, scoreLimit, timeLimit, public, password}}
{t:'join', code, password}
{t:'list'} {t:'ready', ready} {t:'start'} {t:'leave'}
{t:'input', pos:[x,y,z], yaw, pitch, crouch, slot}
{t:'fire', weapon, origin:[x,y,z], dirs:[[x,y,z], ...]}
{t:'ping', at} {t:'chat', text}
```
서버 → 클라이언트
```
{t:'welcome', id, playerId?, token, profile?}
{t:'room', room:{code,name,map,mode,maxPlayers,scoreLimit,timeLimit,public,hostId,state,players[]}}
{t:'rooms', rooms[]}
{t:'start', code, map, mode, startAt}
{t:'snap', tick, timeLeft, scores:{coral,blue}, players:[{id,name,character,team,pos,yaw,pitch,hp,alive,kills,deaths,score}]}
{t:'hit', from, to, dmg, hs, killed, hp}
{t:'kill', killer, victim, killerName, victimName, weapon, hs}
{t:'respawn', id}
{t:'end', reason, winner, scores:[], coral, blue}
{t:'correct', pos}     // 안티치트 보정
{t:'error', msg}
```

## 안티치트 (`src/anticheat.js`)
- 최대 이동 속도/순간이동 거리 검증(클라이언트 보고 위치를 신뢰하지 않음)
- 무기별 연사 간격 제한, 초당 발사 횟수 제한
- eye origin 검증(보고된 사격 원점이 실제 눈 위치에서 1.6m 이내)
- 방향 벡터 정규화 · 최대 12개(pellets) 제한, 메시지 초당 90개 제한
- TIDE 07은 원본 `Tide.json` 장애물로 벽 차폐 판정 (다른 맵은 클라이언트 전용 지형)

## 저장소 (`src/db.js`, `db/schema.sql`)
- `DATABASE_URL` → PostgreSQL(`pg`), `db/schema.sql` 자동 적용
- `DB_PATH` → SQLite(`better-sqlite3`, optionalDependency)
- 둘 다 없으면 `data/players.json` 파일 저장소 (의존성 0)
- 저장 내용: 닉네임, 레벨/XP/코인, 킬/데스/헤드샷/승/경기 수, 로드아웃, 꾸미기, 해금, 경기 기록

## 배포
- **Render**: `render.yaml` 사용 (rootDir `server`, health `/health`)
- **Railway/Fly**: Start `node src/index.js`, PORT 환경변수 사용
- **Docker**: `docker build -f server/Dockerfile .` (루트에서 빌드하면 client까지 포함)
- HTTPS 도메인이면 클라이언트는 반드시 `wss://`로 접속합니다.

## 알려진 제약
- 좀비 협동/연습 모드는 서버에서 지원하지 않습니다(오프라인 전용).
- 서버는 봇을 생성하지 않습니다. 빈 자리는 실제 접속자로만 채워집니다.
- PostgreSQL/SQLite 경로는 코드만 구현되어 있고, 이 환경에서는 JSON 저장소로만 검증했습니다.
