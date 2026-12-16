"""Publish a safe projection of the Nordl rights register for the data cards (kit/v2/sources.json).

The coverage register lives in the private nordl-platform repo (docs/COVERAGE-REGISTER.json). Data cards show,
for each dataset they use, the seven permissions with status and conditions, the terms page, update rate, archive
state and commercial class. Internal notes, file paths and evidence text are never published.

Usage: python scripts/build_kit_sources.py --register <COVERAGE-REGISTER.json> --register-commit <sha> ID [ID ...]
"""
import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

PERMISSIONS = ("internal_research", "permanent_retention", "public_display", "commercial_redistribution",
               "derived_analytics", "api_delivery", "broadcast")
STATUSES = {"allowed", "allowed_with_conditions", "not_allowed", "unknown"}
ARCHIVE = {"r2-ca": "Content-addressed archive (Cloudflare R2)", "r2-dated": "Permanent dated archive (Cloudflare R2)", "append-git": "Kept history in git (appended)",
           "git-versions": "Only previous versions in git; no dated archive", "none": "Not archived"}
OUT = Path(__file__).resolve().parents[1] / "kit/v2/sources.json"


def project(row):
    perms = {}
    for key in PERMISSIONS:
        p = (row.get("permissions") or {}).get(key)
        status = p.get("status") if isinstance(p, dict) else None
        status = status if status in STATUSES else "unknown"
        entry = {"status": status}
        cond = p.get("conditions") if isinstance(p, dict) else None
        if status == "allowed_with_conditions" and isinstance(cond, str) and cond.strip():
            entry["conditions"] = cond.strip()[:240]
        perms[key] = entry
    meta = row.get("permissions") or {}
    terms = row.get("terms_url") or meta.get("_terms_url")
    return {
        "id": row["id"],
        "name": row.get("name"),
        "source": row.get("source"),
        "termsUrl": terms if isinstance(terms, str) and terms.startswith("https://") else None,
        "frequency": row.get("frequency"),
        "archive": ARCHIVE.get(row.get("retention"), "Not stated"),
        "commercialClass": row.get("commercial_class"),
        "permissionsChecked": meta.get("_checked") if isinstance(meta.get("_checked"), str) else None,
        "permissions": perms,
    }


def build(register, ids, commit):
    rows = {r["id"]: r for r in register["rows"]}
    missing = [i for i in ids if i not in rows]
    if missing:
        raise ValueError("not in register: " + ", ".join(missing))
    return {"schema": 1, "generated": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "register": {"repo": "nordl-platform", "path": "docs/COVERAGE-REGISTER.json", "commit": commit},
            "rule": "Unknown permissions are treated as restricted until verified.",
            "sources": [project(rows[i]) for i in sorted(set(ids))]}


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--register", required=True, type=Path)
    p.add_argument("--register-commit", required=True)
    p.add_argument("--out", type=Path, default=OUT)
    p.add_argument("ids", nargs="+")
    a = p.parse_args()
    doc = build(json.loads(a.register.read_text(encoding="utf-8")), a.ids, a.register_commit)
    a.out.write_text(json.dumps(doc, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"{len(doc['sources'])} sources -> {a.out}", file=sys.stderr)


if __name__ == "__main__":
    main()
