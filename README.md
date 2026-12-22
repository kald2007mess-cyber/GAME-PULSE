# GAME PULSE

GAME PULSE is a Cloudflare Worker Telegram bot for managing game-update announcements across users' own Telegram channels. OXIDE is the first game service.

## Runtime

- Cloudflare Workers (JavaScript ES modules)
- Cloudflare D1 database (binding: `DB`)
- Telegram Bot API webhook

## Current bot foundation

- Language selection: English, Russian, Arabic, Turkish.
- Optional mandatory-channel subscription check.
- OXIDE service menu.
- Multiple Telegram channels per user.
- Checks that the bot is an administrator with posting permission before saving a channel.
- Per-channel extra text and image settings.
- Preview and channel customization.
- Basic administrator-only `/admin` summary.

## Yoto User API layer

Yoto account controls are now connected to the administrator menu in the Telegram bot.

- API wrapper: `src/yoto.js`
- Admin menu: `/admin` → Yoto Files, or `/yoto`.
- HTTP Range source adapter: `src/yoto-source.js`
- Each user connects their own Yoto User API key in a private chat with the bot. The key is validated and encrypted at rest using the Cloudflare secret `YOTO_ENCRYPTION_KEY`.
- Never put API keys in source code, commits, Telegram messages, or logs.
- Do not enable Yoto's `withdraw` permission; withdrawals are outside this project.

The upload workflow uses Yoto's returned `part_size`, `parts`, and `parallelism`, checks `received_parts` to resume, retries temporary API failures, finishes the upload, and then creates a material link.

### File-source requirement

Yoto's upload API accepts byte parts. The caller must provide a random-access source with:

```js
{
  readPart(partNumber, offset, length): Promise<Uint8Array>
}
```

`createHttpRangeSource()` adapts a trusted HTTPS object that supports HTTP Range requests (206 responses), such as a staged object in R2.

A Cloudflare Worker cannot read a phone's local storage directly. Telegram Bot API file downloads also have size limitations. Large Telegram files therefore still require a separate MTProto-capable transfer component or another authorized staging route. That component has not been implemented yet; large-file support must not be considered complete.

## Not connected / not verified yet

- Yoto upload and material publishing from an actual file source (not connected to a user-facing upload flow yet).
- Yoto API credentials and real account calls remain unverified.
- MTProto large-file bridge / authorized file staging.
- Automatic OXIDE package discovery and file ingestion.
- Yoto-to-channel publishing flow.
- Scheduled publishing and complete administrator controls.
- End-to-end production verification.

No real Yoto upload or Telegram channel publishing test is performed until the final testing phase.

## Cloudflare configuration

The Worker expects these bindings / variables where applicable:

- D1 binding: `DB` -> `game-pulse-db`
- Secret: `BOT_TOKEN`
- Secret: `WEBHOOK_SECRET`
- Secret: `YOTO_ENCRYPTION_KEY` (required before users can connect their Yoto accounts)
- Variable: `ADMIN_ID`

Never commit real tokens, session files, or secrets.

## Deployment

Deploy the Worker with Wrangler from the repository root after reviewing the configured D1 binding and required secrets.


## User Yoto setup

1. A user opens the bot in a private chat and selects **Yoto Files account**.
2. The user sends their own Yoto User API key (prefix `yfa_`). The Worker validates it with Yoto, encrypts it using AES-GCM, and stores only the encrypted value in D1.
3. The user selects one of the storage bots returned by their own Yoto account.
4. The selected storage bot is saved against that Telegram user ID and will be the destination for that user's future OXIDE package.

Set a strong random Cloudflare Worker secret named `YOTO_ENCRYPTION_KEY` before enabling this flow. Never request or paste users' keys into public chats. If the secret is lost, stored credentials cannot be decrypted and users must reconnect.


## Automatic OXIDE update delivery pipeline

The private ingestion endpoint accepts a package from the trusted phone automation, stages it in Cloudflare R2 in 8 MiB parts, and queues fan-out delivery. The queue consumer uploads the package separately to each user's selected Yoto storage bot using that user's encrypted Yoto credential, then publishes the returned download URL to that user's registered Telegram channels.

### Required Cloudflare resources

- R2 bucket: `game-pulse-oxide-files` (binding `OXIDE_FILES`).
- Cloudflare Queue: `game-pulse-oxide-upload` (producer and consumer binding `OXIDE_UPLOAD_QUEUE`).
- D1 tables are declared in `schema.sql`; the Worker also creates its pipeline tables with `CREATE TABLE IF NOT EXISTS`.
- Worker secrets: `YOTO_ENCRYPTION_KEY` (strong random secret) and `OXIDE_INGEST_SECRET` (strong random secret used by the trusted phone uploader).

### Phone uploader

The script `scripts/oxide_ingest.py` sends a prepared OXIDE split-package archive to the private Worker endpoint. Set `GAME_PULSE_URL` and `OXIDE_INGEST_SECRET` in Termux, then run:

```sh
python scripts/oxide_ingest.py /path/to/OXIDE-version.zip --version 1.25.12131b --notes-file /path/to/release-notes.txt
```

The file is transferred in 8 MiB HTTPS chunks. The ingestion endpoint is private and does not publish the file itself to a public Telegram channel. After it is queued, GAME PULSE performs the Yoto uploads and channel posts automatically.

This pipeline is implemented in source but is not deployed or end-to-end tested yet. Cloudflare R2/Queue resources and the two secrets must be configured before it can run. The Android phone still needs its OXIDE export/archive automation to call this uploader after a verified Google Play update.
