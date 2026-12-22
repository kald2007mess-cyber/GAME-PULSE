"""Helpers for formatting OXIDE update announcements."""

DEFAULT_HEADER = "⚡ New Beta for Oxide: Survival Island!"
SEPARATOR = "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"

def build_oxide_post(version: str, notes: list[str] | None = None, extra_text: str = "") -> str:
    """Build a plain-text preview/post body; notes are formatted as a readable list."""
    clean_notes = [str(note).strip() for note in (notes or []) if str(note).strip()]
    lines = [
        SEPARATOR,
        SEPARATOR,
        DEFAULT_HEADER,
        "",
        f"⚙️ VERSION | {version}",
        "",
        "✨ What's new.",
        "",
    ]
    if clean_notes:
        lines.extend(f"» {note}" for note in clean_notes)
    else:
        lines.append("» Update notes will be added when a verified source is connected.")
    if extra_text.strip():
        lines.extend(["", extra_text.strip()])
    lines.extend(["", "━━━━━━━━━━━━━━━", "ANDROID", "━━━━━━━━━━━━━━━"])
    return "\\n".join(lines)
