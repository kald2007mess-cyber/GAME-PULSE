from pathlib import Path
import aiosqlite

class Database:
    def __init__(self,path): self.path=path
    async def init(self):
        Path(self.path).parent.mkdir(parents=True,exist_ok=True)
        async with aiosqlite.connect(self.path) as db:
            await db.executescript('''PRAGMA foreign_keys=ON; CREATE TABLE IF NOT EXISTS users(user_id INTEGER PRIMARY KEY,language TEXT DEFAULT NULL,subscription_verified INTEGER NOT NULL DEFAULT 0); CREATE TABLE IF NOT EXISTS channels(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER NOT NULL,chat_id TEXT NOT NULL,title TEXT NOT NULL,username TEXT,UNIQUE(user_id,chat_id),FOREIGN KEY(user_id) REFERENCES users(user_id) ON DELETE CASCADE); CREATE TABLE IF NOT EXISTS channel_settings(channel_id INTEGER PRIMARY KEY,extra_text TEXT NOT NULL DEFAULT '',image_file_id TEXT,FOREIGN KEY(channel_id) REFERENCES channels(id) ON DELETE CASCADE);''')
            await db.commit()
    async def ensure_user(self,user_id):
        async with aiosqlite.connect(self.path) as db: await db.execute('INSERT OR IGNORE INTO users(user_id) VALUES (?)',(user_id,)); await db.commit()
    async def set_language(self,user_id,language):
        async with aiosqlite.connect(self.path) as db: await db.execute('UPDATE users SET language=? WHERE user_id=?',(language,user_id)); await db.commit()
    async def get_language(self,user_id):
        async with aiosqlite.connect(self.path) as db:
            async with db.execute('SELECT language FROM users WHERE user_id=?',(user_id,)) as cur: row=await cur.fetchone()
        return row[0] if row and row[0] else None
