-- SwayMe 첫 데이터베이스 구조
-- 기울기(deg)는 -45(왼쪽 선택지 a) ~ 45(오른쪽 선택지 b) 사이의 정수입니다.

CREATE TABLE users (
  id         TEXT PRIMARY KEY,
  handle     TEXT UNIQUE,                       -- 로그인 아이디. 손님은 NULL
  nick       TEXT NOT NULL,
  pw         TEXT,                              -- 비밀번호 확인값 (원래 비밀번호는 서버에 오지 않음)
  recovery   TEXT,                              -- 복구 코드 확인값
  role       TEXT NOT NULL DEFAULT 'guest' CHECK (role IN ('guest', 'member', 'admin')),
  created_at INTEGER NOT NULL,
  seen_at    INTEGER NOT NULL                   -- 마지막으로 소식을 확인한 시각
);

CREATE TABLE sessions (
  id         TEXT PRIMARY KEY,                  -- 쿠키 토큰의 SHA-256
  user_id    TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX sessions_user ON sessions (user_id);
CREATE INDEX sessions_expiry ON sessions (expires_at);

CREATE TABLE questions (
  id         TEXT PRIMARY KEY,
  kind       TEXT NOT NULL CHECK (kind IN ('mine', 'daily')),
  no         INTEGER UNIQUE,                    -- 오늘의 고민 번호
  owner_id   TEXT REFERENCES users (id) ON DELETE CASCADE,
  title      TEXT NOT NULL,
  detail     TEXT NOT NULL DEFAULT '',
  a          TEXT NOT NULL,
  b          TEXT NOT NULL,
  deg_start  INTEGER NOT NULL DEFAULT 0,        -- 올릴 때 주인의 기울기
  deg        INTEGER NOT NULL DEFAULT 0,        -- 지금 주인의 기울기
  open_to    TEXT NOT NULL DEFAULT 'link' CHECK (open_to IN ('link', 'plaza')),
  state      TEXT NOT NULL DEFAULT 'open' CHECK (state IN ('open', 'decided', 'hidden')),
  picked     TEXT CHECK (picked IN ('a', 'b')),
  picked_at  INTEGER,
  feel       TEXT CHECK (feel IN ('good', 'soso', 'bad')),
  closes_at  INTEGER,
  pushes     INTEGER NOT NULL DEFAULT 0,
  counsels   INTEGER NOT NULL DEFAULT 0,        -- AI 변호인을 부른 횟수
  created_at INTEGER NOT NULL
);
CREATE INDEX questions_owner ON questions (owner_id, created_at);
CREATE INDEX questions_plaza ON questions (open_to, state, created_at);

CREATE TABLE pushes (
  id          TEXT PRIMARY KEY,
  question_id TEXT NOT NULL REFERENCES questions (id) ON DELETE CASCADE,
  author_id   TEXT REFERENCES users (id) ON DELETE CASCADE,
  source      TEXT NOT NULL DEFAULT 'person' CHECK (source IN ('person', 'ai', 'editor')),
  side        TEXT NOT NULL CHECK (side IN ('a', 'b')),
  body        TEXT NOT NULL DEFAULT '',         -- 비어 있으면 말없이 민 것
  moved       INTEGER NOT NULL DEFAULT 0,       -- 이 말이 움직인 각도의 합
  movers      INTEGER NOT NULL DEFAULT 0,       -- 이 말에 움직인 사람 수
  shown       INTEGER NOT NULL DEFAULT 0,       -- 오늘의 고민에서 보여 준 횟수
  hidden      INTEGER NOT NULL DEFAULT 0,       -- 0 보임, 1 고민 주인이 가림, 2 신고로 가림, 3 운영자가 가림, 4 확인 대기
  created_at  INTEGER NOT NULL
);
CREATE INDEX pushes_question ON pushes (question_id, created_at);
CREATE INDEX pushes_author ON pushes (author_id, created_at);
CREATE INDEX pushes_waiting ON pushes (hidden) WHERE hidden = 4;

-- 고민 주인의 마음이 움직인 기록
CREATE TABLE moves (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  question_id TEXT NOT NULL REFERENCES questions (id) ON DELETE CASCADE,
  push_id     TEXT REFERENCES pushes (id) ON DELETE SET NULL,
  deg_from    INTEGER NOT NULL,
  deg_to      INTEGER NOT NULL,
  created_at  INTEGER NOT NULL
);
CREATE INDEX moves_question ON moves (question_id, id);
CREATE INDEX moves_push ON moves (push_id, created_at);

-- 오늘의 고민에 참여한 기록
CREATE TABLE plays (
  question_id TEXT NOT NULL REFERENCES questions (id) ON DELETE CASCADE,
  user_id     TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  before      INTEGER NOT NULL,
  after       INTEGER,
  push_id     TEXT REFERENCES pushes (id) ON DELETE SET NULL,
  seen        TEXT NOT NULL DEFAULT '',         -- 보여 준 한마디 id 목록
  created_at  INTEGER NOT NULL,
  done_at     INTEGER,
  PRIMARY KEY (question_id, user_id)
) WITHOUT ROWID;
CREATE INDEX plays_user ON plays (user_id, done_at);
CREATE INDEX plays_push ON plays (push_id) WHERE push_id IS NOT NULL;

-- 오늘의 고민 집계. slot 0~9 처음 기울기 구간, 10~19 나중 기울기 구간, 20 움직인 각도 합, 21 참여자, 22 움직인 사람
CREATE TABLE tally (
  question_id TEXT NOT NULL REFERENCES questions (id) ON DELETE CASCADE,
  slot        INTEGER NOT NULL,
  n           INTEGER NOT NULL,
  PRIMARY KEY (question_id, slot)
) WITHOUT ROWID;

CREATE TABLE reports (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  target     TEXT NOT NULL,                     -- 'q:고민id' 또는 'p:한마디id'
  reporter   TEXT NOT NULL,
  reason     TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  handled_at INTEGER,
  UNIQUE (target, reporter)
);

CREATE TABLE letters (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    TEXT REFERENCES users (id) ON DELETE SET NULL,
  body       TEXT NOT NULL,
  reply_to   TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  handled_at INTEGER
);

CREATE TABLE limits (
  k     TEXT PRIMARY KEY,
  n     INTEGER NOT NULL,
  until INTEGER NOT NULL
) WITHOUT ROWID;
