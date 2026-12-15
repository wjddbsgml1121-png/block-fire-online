# BLOCK : FIRE — 프론트엔드 (정적 웹앱)

`client/` 폴더 하나로 완결되는 Three.js 게임 클라이언트입니다.
서버가 없어도 **AI 봇과 즉시 플레이**할 수 있고, 서버 주소만 넣으면 온라인 멀티플레이로 전환됩니다.

```
이 ZIP
├─ README.md            ← 지금 이 문서
└─ client/
   ├─ index.html
   ├─ config.js         ★ 서버 주소는 이 파일 하나만 고치면 됩니다
   ├─ css/  js/  vendor/three/  assets/ (66 GLB)
```

## 1. 로컬 실행
ES 모듈 + importmap을 사용하므로 `file://`이 아니라 HTTP로 열어야 합니다.

```bash
cd client
python3 -m http.server 8080
# 또는  npx serve client
# 브라우저: http://localhost:8080/
```

`입장하기` → 로비에서 `빠른 시작`을 누르면 바로 전투가 시작됩니다.

## 2. 서버 주소 설정 (한 파일)
`client/config.js`:
```js
window.BF_CONFIG = {
  MULTIPLAYER_SERVER_URL: 'wss://block-fire-server.onrender.com',
  GAME_NAME: 'BLOCK : FIRE',
  GAME_VERSION: '1.0.0',
  ROOM_QUERY_KEY: 'room',
  OFFLINE_FALLBACK: true
};
```
- `http://`/`https://`로 적어도 자동으로 `ws://`/`wss://`로 변환됩니다.
- 비워 두면 로컬(AI 봇) 모드로만 동작합니다.
- 인게임 **친구와 플레이 → 멀티플레이 서버**에서 주소를 입력하면 이 값보다 우선합니다(브라우저에 저장).
- 서버가 클라이언트를 함께 서빙하는 경우(config.js가 비어 있음) 같은 주소의 WebSocket에 자동 연결합니다.

## 3. 배포

### Cloudflare Pages
| 항목 | 값 |
|---|---|
| Framework preset | None |
| Build command | (비움) |
| Output directory | `client` |

### Vercel (정적)
```bash
vercel --prod
# Framework: Other, Root Directory: client, Build Command: 없음, Output: client
```

### 미니앱으로 등록
`client/` 폴더를 그대로 등록하면 됩니다. 외부 CDN 요청이 0건이라 오프라인 번들로도 동작합니다.

### HTTPS 주의
배포 도메인이 `https`라면 WebSocket도 반드시 `wss://`여야 합니다(혼합 콘텐츠 차단).
서버를 Render/Railway에 올리면 자동으로 `wss`가 제공됩니다.

## 4. 구성
- **그래픽**: Three.js r170 로컬 사본(`vendor/three`), 그림자/해상도/시야각/흔들림 설정
- **에셋**: 66개 GLB(캐릭터 5, TIDE 07 맵, 무기 15, 진화 스킨 45) + `Tide.json` 충돌 데이터
  `assets/manifest.json`이 파일 목록·바이트 크기를 담고 있어 로딩 진행률이 실제 바이트 기준으로 표시됩니다.
- **저장**: `localStorage` (`bf_profile_v1`) — 레벨/코인/해금/전적/설정
- **오디오**: Web Audio 합성(외부 음원 없음)

## 5. 조작
- **PC**: WASD · 마우스(Pointer Lock) · 좌클릭 사격 · 우클릭 ADS · Space 점프 · Shift 달리기 ·
  Ctrl/C 앉기 · R 재장전 · 1/2/3 무기 · Q 교체 · Tab 점수판 · Esc 일시정지
- **모바일 가로**: 왼쪽 조이스틱(달리기 포함) · 오른쪽 드래그 시점 · 발사/조준/재장전/점프/앉기/무기 버튼.
  세로로 들면 "휴대폰을 가로로 돌려주세요" 안내가 뜹니다.

## 6. 라이선스
- Three.js r170 — MIT (`client/assets/licenses/Three.txt`)
- DejaVu Sans — `client/assets/licenses/DejaVu.txt`
- 제공된 BLOCK : FIRE GLB/Blender 원본 자료 기반, 앱 코드는 이 프로젝트에서 작성
