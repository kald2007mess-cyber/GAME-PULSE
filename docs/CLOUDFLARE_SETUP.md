# Cloudflare setup for the OXIDE delivery pipeline

Do this once before enabling the phone-side uploader.

## 1. Create the R2 bucket

In the Cloudflare dashboard:
1. Open **R2 Object Storage**.
2. Create a bucket named exactly `game-pulse-oxide-file` (singular, matching the existing bucket).

The Worker binding name in `wrangler.toml` is `OXIDE_FILES`.

## 2. Create the Queue

1. Open **Workers & Pages → Queues**.
2. Create a queue named exactly `game-pulse-oxide-upload`.

The same queue is configured as the Worker's producer and consumer through `wrangler.toml`.

## 3. Configure Worker secrets

Open **Workers & Pages → game-pulse → Settings → Variables and Secrets** and add these as encrypted secrets:

- `YOTO_ENCRYPTION_KEY`: a new strong random secret used only to encrypt each user's Yoto API key in D1.
- `OXIDE_INGEST_SECRET`: a new strong random secret that authorizes the phone's private upload requests.

Generate two separate values locally in Termux:

```sh
openssl rand -hex 32
openssl rand -hex 32
```

Do not send either value in Telegram or this chat. Save the second value in the phone's local `oxide-auto-publisher/.env` as `OXIDE_INGEST_SECRET`; it must exactly match the Worker's secret. Save the Worker URL as `GAME_PULSE_URL`.

Keep the existing `BOT_TOKEN`, `WEBHOOK_SECRET`, `ADMIN_ID`, and D1 binding unchanged.

## 4. Deploy

Deploy the `main` branch after the R2 bucket and Queue exist. The repository's `wrangler.toml` declares the bindings. Confirm that the deployed Worker has:

- D1: `DB`
- R2: `OXIDE_FILES`
- Queue producer and consumer: `OXIDE_UPLOAD_QUEUE`

The Worker creates its additional D1 tables with safe `CREATE TABLE IF NOT EXISTS` statements.

## 5. User setup after deployment

Each user must:
1. Open the Telegram bot in a private chat.
2. Connect their own Yoto User API key.
3. Select a Yoto storage bot and press **Start** in that storage bot once.
4. Add the channel(s) where GAME PULSE is allowed to publish.

The phone automation should only be enabled after a small test archive has been received and published successfully.
