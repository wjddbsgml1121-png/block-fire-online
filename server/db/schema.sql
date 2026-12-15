-- BLOCK : FIRE — 데이터베이스 스키마
-- PostgreSQL 기준입니다. SQLite에서는 아래 주석의 대체 타입을 사용하세요.
--   BIGSERIAL -> INTEGER PRIMARY KEY AUTOINCREMENT
--   JSONB     -> TEXT (JSON 문자열)
--   TIMESTAMPTZ -> TEXT (ISO 문자열)

CREATE TABLE IF NOT EXISTS players (
  id            BIGSERIAL PRIMARY KEY,
  name          VARCHAR(24) NOT NULL UNIQUE,
  character_id  VARCHAR(16) NOT NULL DEFAULT 'frost',
  level         INTEGER     NOT NULL DEFAULT 1,
  xp            INTEGER     NOT NULL DEFAULT 0,
  coins         INTEGER     NOT NULL DEFAULT 600,
  kills         INTEGER     NOT NULL DEFAULT 0,
  deaths        INTEGER     NOT NULL DEFAULT 0,
  headshots     INTEGER     NOT NULL DEFAULT 0,
  wins          INTEGER     NOT NULL DEFAULT 0,
  matches       INTEGER     NOT NULL DEFAULT 0,
  loadout       JSONB       NOT NULL DEFAULT '{"1":"glacier","2":"flurry","3":"snowdrop"}',
  cosmetics     JSONB       NOT NULL DEFAULT '{}',
  unlocks       JSONB       NOT NULL DEFAULT '{}',
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS matches (
  id            BIGSERIAL PRIMARY KEY,
  room_code     VARCHAR(8)  NOT NULL,
  map_id        VARCHAR(16) NOT NULL,
  mode_id       VARCHAR(16) NOT NULL,
  started_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ended_at      TIMESTAMPTZ,
  duration_sec  INTEGER     NOT NULL DEFAULT 0,
  winner_team   VARCHAR(16),
  result        JSONB
);

CREATE TABLE IF NOT EXISTS match_players (
  id            BIGSERIAL PRIMARY KEY,
  match_id      BIGINT      NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  player_name   VARCHAR(24) NOT NULL,
  team          VARCHAR(16) NOT NULL DEFAULT 'ffa',
  kills         INTEGER     NOT NULL DEFAULT 0,
  deaths        INTEGER     NOT NULL DEFAULT 0,
  headshots     INTEGER     NOT NULL DEFAULT 0,
  score         INTEGER     NOT NULL DEFAULT 0,
  is_bot        BOOLEAN     NOT NULL DEFAULT FALSE
);

CREATE INDEX IF NOT EXISTS idx_match_players_match ON match_players(match_id);
CREATE INDEX IF NOT EXISTS idx_matches_ended ON matches(ended_at DESC);
CREATE INDEX IF NOT EXISTS idx_players_score ON players(kills DESC, wins DESC);

-- 랭킹 뷰 (상위 플레이어)
CREATE OR REPLACE VIEW leaderboard AS
SELECT name,
       level,
       kills,
       deaths,
       wins,
       matches,
       (kills * 40 + wins * 150 - deaths * 5) AS rating
FROM players
ORDER BY rating DESC
LIMIT 100;
