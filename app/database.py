from pathlib import Path
import aiosqlite

class Database:
    def __init__(self, path: str):
        self.path = path

    async def init(self):
        Path(self.path).parent.mkdir(parents=True, exist_ok=True)
        async with aiosqlite.connect(self.path) as db:
            await db.executescript("""
            PRAGMA foreign_keys=ON;
            CREATE TABLE IF NOT EXISTS users(
                user_id INTEGER PRIMARY KEY,
                language TEXT DEFAULT NULL,
                subscription_verified INTEGER NOT NULL DEFAULT 0
            );
            CREATE TABLE IF NOT EXISTS channels(
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                chat_id TEXT NOT NULL,
                title TEXT NOT NULL,
                username TEXT,
                UNIQUE(user_id, chat_id),
                FOREIGN KEY(user_id) REFERENCES users(user_id) ON DELETE CASCADE
            );
            CREATE TABLE IF NOT EXISTS channel_settings(
                channel_id INTEGER PRIMARY KEY,
                extra_text TEXT NOT NULL DEFAULT '',
                image_file_id TEXT,
                FOREIGN KEY(channel_id) REFERENCES channels(id) ON DELETE CASCADE
            );
            """)
            await db.commit()

    async def ensure_user(self, user_id: int):
        async with aiosqlite.connect(self.path) as db:
            await db.execute("INSERT OR IGNORE INTO users(user_id) VALUES (?)", (user_id,))
            await db.commit()

    async def set_language(self, user_id: int, language: str):
        async with aiosqlite.connect(self.path) as db:
            await db.execute("UPDATE users SET language=? WHERE user_id=?", (language, user_id))
            await db.commit()

    async def get_language(self, user_id: int):
        async with aiosqlite.connect(self.path) as db:
            async with db.execute("SELECT language FROM users WHERE user_id=?", (user_id,)) as cur:
                row = await cur.fetchone()
        return row[0] if row and row[0] else None

    async def add_channel(self, user_id: int, chat_id: str, title: str, username: str | None):
        async with aiosqlite.connect(self.path) as db:
            cur = await db.execute(
                "INSERT OR IGNORE INTO channels(user_id,chat_id,title,username) VALUES(?,?,?,?)",
                (user_id, chat_id, title, username)
            )
            await db.commit()
            async with db.execute("SELECT id FROM channels WHERE user_id=? AND chat_id=?", (user_id, chat_id)) as q:
                row = await q.fetchone()
            if row:
                await db.execute("INSERT OR IGNORE INTO channel_settings(channel_id) VALUES(?)", (row[0],))
                await db.commit()
            return row[0] if row else None

    async def list_channels(self, user_id: int):
        async with aiosqlite.connect(self.path) as db:
            async with db.execute("SELECT id,title,username,chat_id FROM channels WHERE user_id=? ORDER BY id DESC", (user_id,)) as cur:
                return await cur.fetchall()

    async def get_channel(self, user_id: int, channel_id: int):
        async with aiosqlite.connect(self.path) as db:
            async with db.execute(
                """SELECT c.id,c.title,c.username,c.chat_id,s.extra_text,s.image_file_id
                   FROM channels c LEFT JOIN channel_settings s ON s.channel_id=c.id
                   WHERE c.user_id=? AND c.id=?""", (user_id, channel_id)
            ) as cur:
                return await cur.fetchone()

    async def remove_channel(self, user_id: int, channel_id: int):
        async with aiosqlite.connect(self.path) as db:
            await db.execute("DELETE FROM channels WHERE user_id=? AND id=?", (user_id, channel_id))
            await db.commit()

    async def set_extra_text(self, user_id: int, channel_id: int, value: str):
        async with aiosqlite.connect(self.path) as db:
            await db.execute(
                """UPDATE channel_settings SET extra_text=? WHERE channel_id=?
                   AND channel_id IN (SELECT id FROM channels WHERE user_id=?)""",
                (value, channel_id, user_id)
            )
            await db.commit()

    async def set_image(self, user_id: int, channel_id: int, file_id: str | None):
        async with aiosqlite.connect(self.path) as db:
            await db.execute(
                """UPDATE channel_settings SET image_file_id=? WHERE channel_id=?
                   AND channel_id IN (SELECT id FROM channels WHERE user_id=?)""",
                (file_id, channel_id, user_id)
            )
            await db.commit()
