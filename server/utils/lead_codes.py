"""Branch-specific, human-readable lead code helpers."""
import re


def branch_prefix(branch: dict | None) -> str:
    """Return a stable short code, e.g. Surat -> SRT."""
    if not branch:
        return "LEAD"

    explicit_prefix = str(branch.get("leadPrefix") or "").strip().upper()
    if explicit_prefix:
        return re.sub(r"[^A-Z0-9]", "", explicit_prefix)[:6] or "LEAD"

    words = re.findall(r"[A-Za-z0-9]+", str(branch.get("name") or ""))
    if not words:
        return "LEAD"

    name = "".join(words).upper()
    # Preserve the first letter and then use consonants. Surat becomes SRT.
    consonants = "".join(char for char in name[1:] if char not in "AEIOU")
    prefix = (name[0] + consonants)[:3]
    return prefix.ljust(3, "X")


def format_lead_code(branch: dict | None, sequence: int | None) -> str:
    return f"{branch_prefix(branch)}-{max(int(sequence or 1), 1):02d}"
