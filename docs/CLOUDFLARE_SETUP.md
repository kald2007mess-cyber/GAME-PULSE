# Cloudflare setup for the central OXIDE distribution pipeline

Do this once before enabling the phone-side uploader.

## 1. R2 bucket

In Cloudflare **R2 Object Storage**, use the existing bucket named exactly `game-pulse-oxide-file` (singular). Keep **Public Access disabled**. The Worker binding is `OXIDE_FILES`.

## 2. Queue

Use the existing queue named exactly `game-pulse-oxide-upload`. The Worker's producer and consumer are declared in `wrangler.toml).

## 3. Worker secrets

Open **Workers & Pages → game-pulse → Settings → Variables and Secrets**.

Required:
- `OXIDE_INGEST_SECRET`: strong random secret authorizing the phone's private upload requests.
- Keep existing `BOT_TOKEN` and `WEBHOOK_SECRET`.

Generate a value locally in Termux:
```sh
openssl rand -hex 32
```
Do not send it in Telegram or this chat. Save the same value in the phone's local `oxide-auto-publisher/.env` as `OXIDE_INGEST_SECRET`. Set `GAME_PULSE_URL=https://game-pulse.kald2007mess.workers.dev`.

The old `YOTO_ENCRYPTION_KEY` secret can remain, but it is no longer required by the central distribution path.

## 4. Bindings

Confirm the Worker has:
- D1: `DB` -> `game-pulse-db`
- R2: `OXIDE_FILES` -> `game-pulse-oxide-file`
- Queue producer and consumer: `OXIDE_UPLOAD_QUEUE` -> `game-pulse-oxide-upload`

Deploy the latest `main` branch after code changes.

## 5. Telegram setup

Each user only needs to:
1. Open GAME PULSE and choose a language.
2. Add the Telegram channel(s) where the bot is an administrator with permission to post.

No Yoto API key or Yoto storage bot is required. Every registered channel receives the same central R2 download URL. Anyone with that URL can download the file, while the R2 bucket itself stays private.

Before enabling MacroDroid automation, test with a small ZIP and confirm the channel post and download both work.
