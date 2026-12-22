#!/usr/bin/env python3
"""Upload a prepared OXIDE package to the private GAME PULSE ingestion endpoint."""
import argparse
import json
import os
import sys
import time
import tempfile
import zipfile
import urllib.error
import urllib.request
from pathlib import Path


def request(url, secret, method="GET", data=None, content_type="application/json"):
    headers = {"X-OXIDE-INGEST-KEY": secret}
    if content_type:
        headers["Content-Type"] = content_type
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    with urllib.request.urlopen(req, timeout=180) as response:
        raw = response.read()
        return json.loads(raw.decode("utf-8")) if raw else {}


def retry_request(*args, attempts=5, **kwargs):
    last_error = None
    for attempt in range(attempts):
        try:
            return request(*args, **kwargs)
        except (urllib.error.URLError, TimeoutError, OSError) as exc:
            last_error = exc
            if attempt + 1 < attempts:
                time.sleep(min(30, 2 ** attempt))
    raise RuntimeError(f"Request failed after {attempts} attempts: {last_error}")


def main():
    parser = argparse.ArgumentParser(description="Send a verified OXIDE update archive to GAME PULSE.")
    parser.add_argument("file", type=Path, help="ZIP archive or folder containing the exported OXIDE split APK files")
    parser.add_argument("--version", required=True, help="Game version, e.g. 1.25.12131b")
    parser.add_argument("--notes", default="", help="Release notes text")
    parser.add_argument("--notes-file", type=Path, help="Read release notes from a UTF-8 text file")
    parser.add_argument("--base-url", default=os.environ.get("GAME_PULSE_URL", "").rstrip("/"))
    args = parser.parse_args()

    secret = os.environ.get("OXIDE_INGEST_SECRET", "")
    if not args.base_url or not secret:
        parser.error("Set GAME_PULSE_URL and OXIDE_INGEST_SECRET in the environment.")
    archive_path = args.file
    temporary_archive = None
    if args.file.is_dir():
        apks = sorted(p for p in args.file.rglob("*.apk") if p.is_file())
        if not apks:
            parser.error(f"No APK split files found in: {args.file}")
        temp = tempfile.NamedTemporaryFile(prefix="oxide-", suffix=".zip", delete=False)
        temporary_archive = Path(temp.name)
        temp.close()
        with zipfile.ZipFile(temporary_archive, "w", compression=zipfile.ZIP_STORED) as archive:
            for apk in apks:
                archive.write(apk, apk.name)
        archive_path = temporary_archive
    elif not args.file.is_file():
        parser.error(f"File or directory does not exist: {args.file}")
    size = archive_path.stat().st_size
    if size < 1 or size > 2_000_000_000:
        parser.error("Package size must be between 1 byte and 2,000,000,000 bytes.")

    notes = args.notes_file.read_text(encoding="utf-8") if args.notes_file else args.notes
    payload = json.dumps({
        "filename": ("OXIDE-" + args.version + ".zip") if args.file.is_dir() else args.file.name,
        "size": size,
        "version": args.version,
        "notes": notes[:3000],
    }).encode("utf-8")
    plan = retry_request(
        args.base_url + "/ingest/start", secret, "POST", payload
    )
    if not plan.get("ok"):
        raise RuntimeError(f"Could not start upload: {plan}")
    upload_id = plan["upload_id"]
    part_size = int(plan["part_size"])
    parts = int(plan["parts"])
    print(f"Upload started: {upload_id} ({parts} parts)")

    with archive_path.open("rb") as handle:
        for part in range(parts):
            chunk = handle.read(part_size)
            if not chunk:
                raise RuntimeError(f"Unexpected end of file at part {part}")
            url = f"{args.base_url}/ingest/{upload_id}/{part}"
            last_error = None
            for attempt in range(5):
                try:
                    result = request(url, secret, "PUT", chunk, "application/octet-stream")
                    if not result.get("ok"):
                        raise RuntimeError(str(result))
                    last_error = None
                    break
                except (urllib.error.URLError, TimeoutError, OSError, RuntimeError) as exc:
                    last_error = exc
                    if attempt < 4:
                        time.sleep(min(30, 2 ** attempt))
            if last_error:
                raise RuntimeError(f"Part {part} failed: {last_error}")
            print(f"Uploaded part {part + 1}/{parts}")

        if handle.read(1):
            raise RuntimeError("File changed while it was being uploaded.")

    result = retry_request(
        args.base_url + f"/ingest/{upload_id}/complete",
        secret,
        "POST",
        b"{}",
    )
    if not result.get("ok"):
        raise RuntimeError(f"Could not queue OXIDE delivery: {result}")
    print(f"GAME PULSE accepted OXIDE {args.version}; status: {result.get('status')}")
    if temporary_archive:
        temporary_archive.unlink(missing_ok=True)


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        sys.exit(1)
