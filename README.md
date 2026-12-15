# BLOCK : FIRE — 3D 온라인 FPS

로블록스 스타일 블록 슈터. Three.js 정적 웹 클라이언트 + Node.js 권위 서버(WebSocket).
제공된 66개 GLB(캐릭터 5 · TIDE 07 맵 · 기본 무기 15 · 진화 스킨 45)를 그대로 사용합니다.

```
block-fire-online/
├─ client/                 ← 정적 웹앱 (Cloudflare Pages / Vercel / 미니앱 그대로 배포 가능)
│  ├─ index.html           lang="ko" data-wide
│  ├─ config.js            ★ 서버 URL 단일 설정 파일
│  ├─ css/                 style.css (메뉴) · hud.css (전투 HUD·터치)
│  ├─ js/                  main.js, data.js, store.js, loader.js, audio.js, ui.js,
│  │                       stage.js, character.js, net/client.js
│  │  └─ game/             engine.js, runtime.js, maps.js, player.js, weapons.js, bots.js, hud.js, input.js
│  ├─ vendor/three/        three 0.170.0 (MIT) 로컬 사본 — CDN 요청 0건
│  └─ assets/              66 GLB + Tide.json + 라이선스 + manifest.json
└─ server/                 ← Node.js + Express + ws 권위 서버
   ├─ src/index.js, rooms.js, gameLoop.js, anticheat.js, db.js
   ├─ db/schema.sql, package.json, .env.example, Dockerfile, render.yaml, test/smoke.js
```

---

## 1. 빠르게 실행

### 클라이언트 (정적)
```bash
cd client
python3 -m http.server 8080
# 브라우저에서 http://localhost:8080/ 접속 → '입장하기'
```
ES 모듈 + importmap을 쓰므로 `file://`이 아니라 **HTTP 서버**로 열어야 합니다.

### 서버 (멀티플레이)
```bash
cd server
cp .env.example .env
npm install            # express, ws, dotenv (+ optional: pg, better-sqlite3)
npm start              # 기본 포트 8080
node test/smoke.js ws://127.0.0.1:8080   # 13개 자동 점검
```
`SERVE_CLIENT=true`이면 서버가 `../client`도 함께 서빙합니다. 이때는
`http://localhost:8080/` 하나로 클라이언트+서버가 같이 동작하고,
클라이언트는 `config.js`가 비어 있어도 **같은 주소의 WebSocket**에 붙습니다.

---

## 2. 배포

### 프론트엔드 — Cloudflare Pages / Vercel
1. `client/` 폴더를 그대로 업로드 (빌드 명령 없음, 출력 디렉터리 = `client`).
2. `client/config.js` 한 파일만 수정:
   ```js
   MULTIPLAYER_SERVER_URL: 'wss://block-fire-server.onrender.com'
   ```
3. 배포 후에는 인게임 **친구와 플레이 → 멀티플레이 서버**에서 주소를 다시 입력해 덮어쓸 수도 있습니다
   (우선순위: 인게임 저장값 → `config.js` → 같은 주소).

### 백엔드 — Render / Railway / Fly.io / Docker
| 항목 | 값 |
|---|---|
| Root Directory | `server` |
| Build | `npm install --omit=dev` |
| Start | `node src/index.js` |
| Health | `GET /health` |
| WebSocket | `wss://<호스트>/` (경로 제한 없음) |

- Render: 저장소에 포함된 `render.yaml`을 그대로 사용할 수 있습니다.
- Docker: `docker build -f server/Dockerfile -t block-fire . && docker run -p 8080:8080 block-fire`
  (루트에서 빌드하면 클라이언트까지 한 이미지에 포함됩니다.)
- HTTPS 환경에서는 반드시 `wss://`로 접속해야 합니다(브라우저 혼합 콘텐츠 차단).

### 환경 변수 (`server/.env`)
| 이름 | 설명 | 기본 |
|---|---|---|
| `PORT` | HTTP/WS 포트 | 8080 |
| `ALLOWED_ORIGINS` | CORS 허용 오리진(쉼표) 또는 `*` | `*` |
| `SERVE_CLIENT` | `../client` 정적 서빙 | true |
| `DATABASE_URL` | PostgreSQL 연결 문자열 | (없음) |
| `DB_PATH` | SQLite 파일 경로 | (없음) |
| `MAX_ROOMS` | 동시 방 수 | 200 |
| `LOG_LEVEL` | debug / info / warn | info |

DB는 **PostgreSQL → SQLite → JSON 파일** 순서로 자동 선택됩니다(아무것도 없으면 `server/data/players.json`).

---

## 3. 게임 내용

### 캐릭터 · 꾸미기
- `Frost / Nyx / Ember / Bolt / Moss` 5종 GLB. 로비 3D 스테이지에서 무기를 든 대기 모션
  (숨쉬기·무기 흔들림·고개 움직임)을 재생합니다.
- 파츠 6종(헤어·모자·안경·상의·하의·액세서리) × 각 5~6개를 **실제 박스 메시로 모델에 부착**,
  색상 16종 + 액센트 발광색을 즉시 반영. 회전·확대 지원.
- 액센트 색은 캐릭터 GLB의 `Flare`/`Sun` 머티리얼을 직접 틴트합니다.

### 무기 15종 + 진화 스킨 45종 = 60 GLB
| 계열 | 무기 |
|---|---|
| 권총 | FLURRY, WINK |
| 소총 | GLACIER, SOLSTICE, DYNAMO |
| 기관단총 | CINDER, ZIP |
| 샷건 | BUD, ORBIT |
| 저격총 | ECLIPSE (4.2x), CANOPY (3.4x) |
| 가젯 | SNOWDROP(빙결), PIXEL_CAT(EMP), SUN_DISK(소각), BLOOM(회복) |

각 무기마다 `기본 / 01 SPARK / 02 PRISM / 03 CROWN` 4단계 외형(`Arsenal/GLB`, `Ascend/01~03`)을
무기 보관함·상점에서 3D로 미리 봅니다. 데미지·연사·사거리·탄창·재장전·조준 배율·반동이 모두 다릅니다.

### 맵 6종
| # | 이름 | 특징 | 충돌체 |
|---|---|---|---|
| 01 | TIDE 07 (CARGO PORT) | `Tide.glb` 원본 + `Tide.json` 39개 충돌 상자·팀/FFA 스폰 그대로 | 39 |
| 02 | ABANDONED FACTORY | 창고·컨테이너·철제 계단·2층 통로·파이프 | 44 |
| 03 | NEON CITY | 골목·상가·옥상·간판·차량 | 81 |
| 04 | FROZEN BASE | 설원·얼어붙은 호수·기지·눈 파티클 | 70 |
| 05 | LOST TEMPLE | 정글·석조 유적·다리·폭포·동굴 | 65 |
| 06 | DESERT TOWN | 모래·흙벽 건물·골목·옥상·차량 | 106 |

모든 맵은 AABB 충돌 + 단차 0.58m 자동 계단 오르기, 낙사 판정, 맵 외곽 이탈 방지,
실제 3D 렌더링으로 만든 미리보기 썸네일(방 만들기 화면)을 제공합니다.

### 모드 6종
개인 데스매치 · 팀 데스매치(코랄 vs 블루) · 서바이벌(리스폰 없음) · 좀비 협동(라운드별 강화) ·
연습(움직이는 표적/봇) · 자유 모드.

### 조작
- **PC**: WASD, 마우스 360°(Pointer Lock), 좌클릭 발사, 우클릭 ADS, Space 점프, Shift 달리기,
  Ctrl/C 앉기, R 재장전, 1/2/3 무기, Q 교체, Tab 점수판, Esc 일시정지.
- **모바일**: 왼쪽 조이스틱 + 달리기, 오른쪽 드래그 시점, 발사/조준/재장전/점프/앉기/무기교체 버튼.
  `pointerId`별로 입력을 분리해 **이동+조준+발사 동시 멀티터치**가 서로를 취소하지 않습니다.
  세로 화면에서는 회전 안내 게이트 + `screen.orientation.lock('landscape')` 시도,
  safe-area 대응, 스크롤/확대/텍스트 선택 차단.

### 성장 · 보상
레벨/XP, 코인, 승·패·킬·데스, 헤드샷, 무기별 킬, MVP, 일일 미션 3종(매일 교체·수령),
업적 8종, 로컬 랭킹, 경기 결과 화면. 모두 `localStorage`에 저장되며 서버 DB에도 기록됩니다.

### 사운드
외부 오디오 파일 없이 Web Audio로 합성: 로비/전투 BGM, 맵별 환경음, 15종 발사음 계열,
재장전, 피격, 점프/착지, 히트마커, 승/패, 레벨업, 메뉴 클릭. BGM/효과음 볼륨 분리.

---

## 4. 멀티플레이 프로토콜 (요약)

클라이언트 → 서버: `hello`, `create`, `join`, `list`, `ready`, `start`, `leave`, `input`, `fire`, `ping`, `chat`
서버 → 클라이언트: `welcome`, `room`, `rooms`, `start`, `snap`(20Hz), `hit`, `kill`, `respawn`, `end`, `correct`, `error`

- 서버가 위치·체력·점수·리스폰·승패를 판정합니다(권위 서버). 클라이언트는 예측 후 스냅샷으로 보정.
- 기본 안티치트: 이동 속도/순간이동 제한, 발사 rate 제한, eye origin 검증, dir 정규화·개수 제한,
  메시지 rate 제한. TIDE 07은 원본 장애물 JSON으로 벽 차폐까지 서버에서 판정합니다.
- 6자리 초대 코드, 비밀번호 방, 방장 이양, 재접속 토큰(2분), 초대 링크 `?room=CODE`.

---

## 5. 구현 완료 / 미검증 항목 (정직한 구분)

### 직접 실행해 확인한 것 (Playwright + Chromium, 로컬)
- 66개 GLB 전부 로딩(9.0MB, 실측 진행률), 콘솔 에러 0 / pageerror 0
- 로딩 → 로비 → 10개 메뉴 화면 → 방 만들기/참가 → 6개 맵 입장 → 이동·사격·재장전·피격·HUD
- 6개 맵 · 6개 모드 스폰 및 렌더링, 봇 AI 교전, 킬/점수/결과 화면
- 모바일 가로(844×390) 터치 HUD, 멀티터치(조이스틱+시점+발사) 동시 입력, 세로 회전 게이트
- 서버: `node test/smoke.js` 13개 항목 통과 (방 생성/참가/권한/스냅샷/이동/안티치트/서버 판정 피격/연사 제한/health)
- 온라인 2클라이언트 실측: 방 코드 공유 → 동시 입장 → 이동 동기화 → 서버 판정 피격으로 상대 HP 감소

### 미실행 / 미검증 (환경 제약)
- **실제 클라우드 배포**(Cloudflare Pages/Vercel/Render)는 하지 않았습니다. 배포 가이드만 제공합니다.
- HTTPS/WSS 환경, 실제 인터넷 지연·패킷 손실에서의 체감은 측정하지 못했습니다(로컬 loopback만).
- PostgreSQL/SQLite 경로는 코드만 구현했고 실제 DB에 붙여 검증하지 않았습니다(JSON 저장소로만 실측).
  `pg`/`better-sqlite3`는 optionalDependency라 미설치 상태에서도 동작합니다.
- 좀비 협동·연습 모드는 **오프라인 전용**입니다(서버에는 AI 시뮬레이션이 없음).
- 서버 벽 차폐는 TIDE 07만 지원합니다. 나머지 5개 맵은 절차 생성 지형이 클라이언트에만 있어
  서버 판정에 지형 차폐가 없습니다(문서화된 제약).

---

## 6. 외부 리소스 / 라이선스
- **Three.js r170** — MIT (`client/vendor/three/`, `client/assets/licenses/Three.txt`)
- **DejaVu Sans** — 폰트 라이선스 (`client/assets/licenses/DejaVu.txt`) · 원본 Blender 제작 자료 기준
- 게임 코드·UI는 이 프로젝트에서 새로 작성했습니다. 외부 CDN/폰트/오디오 런타임 요청은 0건입니다.
- GLB 66개는 제공된 `block-fire-src/BLOCK-FIRE/` 원본을 수정 없이 복사해 사용했습니다.
