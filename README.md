# GAME PULSE

Automatic Multi-Game Updates Telegram Bot.

A multilingual Telegram bot for managing automated game-update announcements across users' Telegram channels. OXIDE is the first planned service, with room for more games.

## Stack
- Python 3.11+
- aiogram 3
- SQLite for initial development
- English, Russian, Arabic, Turkish

## Run
1. Create a bot with BotFather.
2. Copy `.env.example` to `.env` and set `BOT_TOKEN`.
3. Install dependencies: `pip install -r requirements.txt`
4. Start: `python -m app`

Never commit real tokens or `.env` files. Game update sources, authorized file delivery, and Yoto publishing will be integrated as separate modules after the bot foundation is tested.
