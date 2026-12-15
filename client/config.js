/* ============================================================
   BLOCK : FIRE — deploy config
   이 파일 하나만 고치면 전체 앱의 서버 주소가 바뀝니다.
   (Cloudflare Pages / Vercel 같은 정적 배포에서 백엔드 연결용)
   ============================================================ */
window.BF_CONFIG = {
  /* 멀티플레이 서버 주소. 비워 두면 로컬(오프라인) 모드로만 동작합니다.
     예) 'wss://block-fire-server.onrender.com'
         'wss://block-fire.example.workers.dev'
     http(s):// 로 적어도 자동으로 ws(s):// 로 변환됩니다. */
  MULTIPLAYER_SERVER_URL: 'wss://block-fire-online.onrender.com',

  /* 게임 이름/버전 표기 */
  GAME_NAME: 'BLOCK : FIRE',
  GAME_VERSION: '1.0.0',

  /* 초대 링크에 붙는 쿼리 키 (예: https://.../?room=ABC123) */
  ROOM_QUERY_KEY: 'room',

  /* 서버 연결이 없을 때 기본으로 열리는 모드 */
  OFFLINE_FALLBACK: true
};
