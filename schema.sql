CREATE TABLE IF NOT EXISTS users (
  user_id INTEGER PRIMARY KEY,
  language TEXT NOT NULL DEFAULT '',
  state TEXT,
  state_data TEXT
);
CREATE TABLE IF NOT EXISTS channels (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  chat_id TEXT NOT NULL,
  title TEXT NOT NULL,
  username TEXT,
  extra_text TEXT NOT NULL DEFAULT '',
  image_file_id TEXT,
  UNIQUE(user_id, chat_id)
);
CREATE INDEX IF NOT EXISTS idx_channels_user_id ON channels(user_id);

CREATE TABLE IF NOT EXISTS yoto_accounts (
  user_id INTEGER PRIMARY KEY,
  encrypted_key TEXT NOT NULL,
  bot_id TEXT,
  connected_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
