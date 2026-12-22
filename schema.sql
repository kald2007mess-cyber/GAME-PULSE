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

CREATE TABLE IF NOT EXISTS oxide_uploads (
  upload_id TEXT PRIMARY KEY,
  filename TEXT NOT NULL,
  file_size INTEGER NOT NULL,
  version TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  part_size INTEGER NOT NULL,
  parts INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'receiving',
  download_token TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS oxide_deliveries (
  upload_id TEXT NOT NULL,
  user_id INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  material_url TEXT,
  error TEXT,
  PRIMARY KEY(upload_id,user_id)
);
CREATE TABLE IF NOT EXISTS oxide_channel_deliveries (
  upload_id TEXT NOT NULL,
  user_id INTEGER NOT NULL,
  channel_id INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  PRIMARY KEY(upload_id,user_id,channel_id)
);
