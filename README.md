# GAME PULSE

GAME PULSE is a Telegram bot and Cloudflare Worker pipeline for distributing each verified OXIDE update **once** to all registered user channels. Google Play updates are detected and exported by the Android phone automation in the companion OXIDE-ARENA project.

## End-to-end flow

1. Google Play updates OXIDE on the trusted Android phone.
2. Termux/MacroDroid detects the installed version and exports the complete APK split set into one ZIP archive.
3. The phone sends that archive privately over HTTPS in 8 MiB chunks to GAME PULSE.
4. GAME PULSE stores the chunks once in the private Cloudflare R2 bucket.
5. GAME PULSE transfers the staged package to the administrator's central Yoto storage once, then publishes the same Yoto download URL to every enabled registered Telegram channel.
6. The R2 objects remain private; the Worker streams the ZIP only when someone opens its secret download URL.

**No per-user Yoto upload is performed.** Users do not need a Yoto API key or storage bot. The download URL is a bearer link: anyone who receives it can download the package, so share it only where intended.

## Telegram bot features

- English, Russian, Arabic and Turkish language selection.
- Optional mandatory-channel subscription check.
- OXIDE service and multiple channel registration per user.
- Checks that GAME PULSE is an administrator with posting permission before saving a channel.
- Per-channel extra text, preview and channel customization.
- One central Yoto upload is reused for every registered channel; no per-user Yoto upload is performed.

## Private phone ingestion

The endpoint accepts:
- `POST /ingest/start` with filename, size, version and optional release notes.
- `PUT /ingest/{upload_id}/{part_number}` for each raw 8 MiB file part.
- `POST /ingest/{upload_id}/complete` to validate staged parts and queue distribution.

Every request requires `X-OXIDE-INGEST-KEY`, matching the Worker secret `OXIDE_INGEST_SECRET`. The Termux helper is `scripts/oxide_ingest.py`; it accepts either a ZIP file or a folder containing exported APK split files. The OXIDE-ARENA companion repository contains a copy wired into `oxide_auto_update.sh`.

Example:
```sh
export GAME_PULSE_URL="https://game-pulse.kald2007mess.workers.dev"
export OXIDE_INGEST_SECRET="same-secret-as-Cloudflare"
python scripts/oxide_ingest.py /path/to/exported-apks --version 1.25.12131b
```

The public download route is `GET /download/{unguessable-token}`. It streams the stored 8 MiB R2 parts as one ZIP response without making the R2 bucket public. Do not expose or log the full URL outside the intended audience.

Optional release notes can be passed with `--notes-file`. Google Play's installed APK set does not itself provide a dependable changelog; if no notes are supplied, the channel post uses a generic update note.

See [`docs/CLOUDFLARE_SETUP.md`](docs/CLOUDFLARE_SETUP.md) for dashboard setup.

## Required Cloudflare configuration

- D1 binding: `DB` -> `game-pulse-db`
- R2 binding: `OXIDE_FILES` -> bucket `game-pulse-oxide-file` (singular; keep Public Access disabled)
- Queue producer/consumer binding: `OXIDE_UPLOAD_QUEUE` -> queue `game-pulse-oxide-upload`
- Secret: `BOT_TOKEN`
- Secret: `WEBHOOK_SECRET`
- Secret: `OXIDE_INGEST_SECRET` (strong random phone-ingestion secret)
- Variable: `ADMIN_ID`

The administrator must connect one Yoto account in GAME PULSE and select its storage bot; this account is used for the single central upload. `YOTO_ENCRYPTION_KEY` must be configured to encrypt that account's API key. D1 schema is in `schema.sql`; the Worker also creates/migrates the ingestion tables at runtime.

## Verification status

The central one-upload distribution code has been committed to GitHub. It still needs a successful Cloudflare deployment and an end-to-end test using a small ZIP before enabling automatic OXIDE uploads. The actual large OXIDE archive has not yet been tested through the download streaming route.
