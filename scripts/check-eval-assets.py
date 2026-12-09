"""Check private gold seals and content-addressed snapshots.

A public checkout has neither, so this exits 0 with SKIPPED. A private checkout
that lost bytes exits 2. This does not score model quality.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from eval.common import digest, read_json  # noqa: E402


def gold_issues(root: Path) -> list[str]:
    issues = []
    for freeze_path in sorted(root.rglob("freeze.json")):
        freeze = read_json(freeze_path)
        files = freeze.get("file_hashes", freeze.get("files"))
        if not isinstance(files, dict) or not files:
            issues.append(f"{freeze_path.relative_to(root).as_posix()}: FREEZE_MAP_MISSING")
            continue
        for relative, expected in files.items():
            file = freeze_path.parent / relative
            actual = digest(file.read_bytes()) if file.is_file() else None
            if actual != expected:
                issues.append(f"{freeze_path.parent.relative_to(root).as_posix()}/{relative}: HASH")
                if len(issues) >= 20:
                    return issues
    return issues


def snapshot_issues(root: Path) -> list[str]:
    issues = []
    if not root.is_dir():
        return issues
    for file in sorted(root.iterdir()):
        if not file.is_file():
            continue
        stem = file.name.split(".", 1)[0]
        if len(stem) == 64 and digest(file.read_bytes()) != stem:
            issues.append(f"data/snapshots/{file.name}: NAME_HASH")
            if len(issues) >= 20:
                break
    return issues


def main() -> int:
    gold, snapshots = ROOT / "data" / "gold", ROOT / "data" / "snapshots"
    freezes = list(gold.rglob("freeze.json")) if gold.is_dir() else []
    named = [path for path in snapshots.iterdir() if path.is_file() and len(path.name.split(".", 1)[0]) == 64] if snapshots.is_dir() else []
    if not freezes and not named:
        print(json.dumps({"status": "SKIPPED", "reason": "PRIVATE_EVAL_ASSETS_ABSENT"}, ensure_ascii=False))
        return 0
    issues = gold_issues(gold) + snapshot_issues(snapshots)
    print(json.dumps({"status": "PASS" if not issues else "FAIL", "freezes": len(freezes),
                      "content_addressed_snapshots": len(named), "issues": issues}, ensure_ascii=False, indent=2))
    return 2 if issues else 0


if __name__ == "__main__":
    raise SystemExit(main())
