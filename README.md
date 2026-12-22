# GAME PULSE

A multilingual Telegram bot for managing game-update announcements across users' own Telegram channels. OXIDE is the first service being built.

## Current bot foundation

- Language selection: English, Russian, Arabic, Turkish.
- Optional mandatory-channel subscription check.
- OXIDE service menu.
- Multiple Telegram channels per user.
- Checks that the bot is an administrator with posting permission before saving a channel.
- Per-channel extra text and image settings.
- Post preview using a shared OXIDE announcement builder.
- Confirmation before deleting a channel.
- SQLite storage with user/channel settings separated.

## Not connected yet

- Live OXIDE version and release-note source.
- Authorized APK/file source and Yoto publishing.
- Automatic scheduled publishing to saved channels.
- Hosting and production deployment.

The bot must only distribute game files from a source the operator is authorized to redistribute. A Yoto API key provides upload/publishing access; it does not itself provide the game APK.

## Stack

- Python 3.11+
- aiogram 3
- aiosqlite / SQLite
- python-dotenv

## Local setup

1. Create a Telegram bot with BotFather.
2. Copy `.env.example` to `.env` and set `BOT_TOKEN`.
3. Optionally set `REQUIRED_CHANNEL` to a public channel username or supported chat reference.
4. Install dependencies: `pip install -r requirements.txt`.
5. Start the bot: `python -m app`.

Never commit real tokens, session files, or `.env` files.

## Tests

Run the built-in unit tests with:

```bash
python -m unittest discover -s tests
```
