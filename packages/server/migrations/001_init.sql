-- Seventh Vault schema. Safe to run repeatedly (IF NOT EXISTS everywhere).
-- Only the server's database role should have access. Do NOT expose these
-- tables through a public REST layer (e.g. disable Supabase's Data API or
-- keep Row Level Security enabled with no policies).

CREATE TABLE IF NOT EXISTS rooms (
  id              TEXT PRIMARY KEY,
  code            TEXT NOT NULL UNIQUE,
  host_player_id  TEXT,
  status          TEXT NOT NULL CHECK (status IN ('lobby', 'playing', 'finished', 'closed')),
  max_players     INT  NOT NULL DEFAULT 10,
  settings        JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS room_players (
  id            TEXT PRIMARY KEY,
  room_id       TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  display_name  TEXT NOT NULL,
  seat          INT  NOT NULL,
  token_hash    TEXT NOT NULL,
  connected     BOOLEAN NOT NULL DEFAULT false,
  ready         BOOLEAN NOT NULL DEFAULT false,
  left_game     BOOLEAN NOT NULL DEFAULT false,
  joined_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS room_players_room_idx ON room_players(room_id);

CREATE TABLE IF NOT EXISTS games (
  id                TEXT PRIMARY KEY,
  room_id           TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  status            TEXT NOT NULL CHECK (status IN ('round', 'roundOver', 'gameOver')),
  round             INT  NOT NULL DEFAULT 1,
  dealer_player_id  TEXT,
  target_score      INT  NOT NULL DEFAULT 200,
  winner_player_id  TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at       TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS games_room_idx ON games(room_id);

-- Full authoritative engine state (turn, statuses, cards, draw pile, discard
-- pile, pending decision, action-resolution stack). Private to the server.
CREATE TABLE IF NOT EXISTS game_states (
  game_id     TEXT PRIMARY KEY REFERENCES games(id) ON DELETE CASCADE,
  version     INT  NOT NULL,
  state       JSONB NOT NULL,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS round_history (
  game_id      TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  round        INT  NOT NULL,
  player_id    TEXT NOT NULL,
  numbers      INT[] NOT NULL,
  modifiers    TEXT[] NOT NULL,
  result       TEXT NOT NULL,
  round_score  INT  NOT NULL,
  total_after  INT  NOT NULL,
  PRIMARY KEY (game_id, round, player_id)
);

CREATE TABLE IF NOT EXISTS player_totals (
  player_id         TEXT PRIMARY KEY,
  room_id           TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  display_name      TEXT NOT NULL,
  cumulative_score  INT  NOT NULL DEFAULT 0,
  games_played      INT  NOT NULL DEFAULT 0,
  games_won         INT  NOT NULL DEFAULT 0
);

-- Supabase: keep the auto-generated public API from reading game state.
DO $$ BEGIN
  EXECUTE 'ALTER TABLE rooms ENABLE ROW LEVEL SECURITY';
  EXECUTE 'ALTER TABLE room_players ENABLE ROW LEVEL SECURITY';
  EXECUTE 'ALTER TABLE games ENABLE ROW LEVEL SECURITY';
  EXECUTE 'ALTER TABLE game_states ENABLE ROW LEVEL SECURITY';
  EXECUTE 'ALTER TABLE round_history ENABLE ROW LEVEL SECURITY';
  EXECUTE 'ALTER TABLE player_totals ENABLE ROW LEVEL SECURITY';
END $$;
