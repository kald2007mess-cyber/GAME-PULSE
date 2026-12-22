import os
from dataclasses import dataclass
from dotenv import load_dotenv
load_dotenv()
@dataclass(frozen=True)
class Config:
    bot_token: str
    required_channel: str | None
    database_path: str
def load_config() -> Config:
    token=os.getenv('BOT_TOKEN','').strip()
    if not token or token=='put_your_telegram_bot_token_here': raise RuntimeError('Set BOT_TOKEN in .env')
    return Config(token,os.getenv('REQUIRED_CHANNEL','').strip() or None,os.getenv('DATABASE_PATH','data/game_pulse.db'))
