# GAME PULSE

GAME PULSE is a private Telegram bot and Cloudflare Worker pipeline for distributing verified OXIDE updates to each user's own Telegram channels. Google Play updates are detected and exported by the user's Android phone automation in the companion OXIDE-ARENA project.

## End-to-end flow

1. Google Play updates OXIDE on the trusted Android phone.
2. The existing Termux/MacroDroid automation detects the installed version and exports the complete APK split set.
3. The phone sends the package privately over HTTPS in 8 MiB chunks to the GAME PULSE ingestion endpoint. The large APK archive is not posted to a public Telegram channel.
4. GAME PULSE stages the package in Cloudflare R2 and queues delivery.
5. For every user who connected a Yoto account and selected a storage bot, GAME PULSE uploads that package to that user's own Yoto account.
6. GAME PULSE takes the download URL returned by Yoto and publishes the OXIDE announcement to that user's registered Telegram channel(s), using the requested announcement layout.

## Telegram bot features

- English, Russian, Arabic and Turkish language selection.
- Optional mandatory-channel subscription check.
- OXIDE service and multiple channel registration per user.
- Checks that GAME PULSE is an administrator with posting permission before saving a channel.
- Per-channel extra text and image settings, preview and channel customization.
- Each user connects their own Yoto User API key in a private chat and selects one of their own Yoto storage bots. Users who connect after a release can retry the saved update from their Yoto settings menu.
- No shared Yoto balance or withdrawal features are used.

## User Yoto connection

1. Open the bot in a private chat and select **Yoto Files account**.
2. Send the user's own Yoto User API key (prefix `yfa_`). The Worker validates it, attempts to delete the submitted Telegram message, encrypts the key with AES-GCM, and stores only the encrypted value in D1.
3. Select one of the storage bots returned by that user's Yoto account.
4. Add the Telegram channel(s) where the OXIDE update should be published. GAME PULSE must be an administrator with permission to post.

The Cloudflare secret `YOTO_ENCRYPTION_KEY` must be configured before users connect. If it is lost or changed, existing encrypted credentials cannot be decrypted and users must reconnect. Never put a Yoto API key in a group, source code, commits, or logs.

## Private phone ingestion

The endpoint accepts:
- `POST /ingest/start` with filename, size, version and optional release notes.
- `PUT /ingest/{upload_id}/{part_number}` for each raw 8 MiB file part.
- `POST /ingest/{upload_id}/complete` to validate staged parts and queue delivery.

Every request requires `X-OXIDE-INGEST-KEY`, matching the Worker secret `OXIDE_INGEST_SECRET`. The Termux helper is `scripts/oxide_ingest.py`; it accepts either a ZIP file or a folder containing the exported APK split files. The OXIDE-ARENA companion repository contains a copy wired into `oxide_auto_update.sh`.

Example:
```sh
export GAME_PULSE_URL="https://game-pulse.kald2007mess.workers.dev"
export OXIDE_INGEST_SECRET="same-secret-as-Cloudflare"
python scripts/oxide_ingest.py /path/to/exported-apks --version 1.25.12131b
```

Optional release notes can be passed with `--notes-file`. Google Play's installed APK set does not itself provide a dependable changelog; if no notes are supplied, the channel post uses a generic update note.

See [`docs/CLOUDFLARE_SETUP.md`](docs/CLOUDFLARE_SETUP.md) for the dashboard steps and secret setup.

## Required Cloudflare configuration

- D1 binding: `DB` -> `game-pulse-db`
- R2 binding: `OXIDE_FILES` -> bucket `game-pulse-oxide-file` (singular)
- Queue producer/consumer binding: `OXIDE_UPLOAD_QUEUE` -> queue `game-pulse-oxide-upload`
- Secret: `BOT_TOKEN`
- Secret: `WEBHOOK_SECRET`
- Secret: `YOTO_ENCRYPTION_KEY` (strong random encryption secret)
- Secret: `OXIDE_INGEST_SECRET` (strong random phone-ingestion secret)
- Variable: `ADMIN_ID`

D1 schema is in `schema.sql`. The Worker also creates the pipeline tables using `CREATE TABLE IF NOT EXISTS`.

## Verification status

The integration code and the phone-side call have been added to GitHub, but the Worker has not been deployed with the new R2/Queue bindings and secrets, and no live Yoto upload or channel post has been tested. Do not treat automatic delivery as active until Cloudflare resources are configured and the final end-to-end test passes.
