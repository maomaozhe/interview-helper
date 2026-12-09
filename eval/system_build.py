"""Seal the 2026-12-10 routing and SQL labels. Refuses to overwrite an existing directory."""
from __future__ import annotations

import json
from pathlib import Path

from eval.common import digest, write_json, write_jsonl
from eval.system_labels import AUTHORIZATION, build_routing_rows, build_sql_rows
from eval.validate_gold import validate_gold


def build_current_gold(facts_path: Path, output: Path) -> None:
    if output.exists():
        raise FileExistsError(output)
    facts_bytes = facts_path.read_bytes()
    facts = json.loads(facts_bytes.decode("utf-8"))
    snapshot = facts["snapshot"]
    output.mkdir(parents=True)
    write_jsonl(output / "routing.jsonl", build_routing_rows())
    write_jsonl(output / "sql.jsonl", build_sql_rows(facts))
    manifest = {
        "version": "system-current-20261210-v1",
        "status": "frozen",
        "kind": "delegated_agent_current",
        "release_eligible": False,
        "annotation_guide": "docs/annotation-guide.md",
        "review_authorization": AUTHORIZATION,
        "snapshot": {
            "corpus_revision": snapshot["corpus_revision"],
            "indexed_revision": snapshot["indexed_revision"],
            "task_annotation_revision": snapshot["task_annotation_revision"],
            "as_of": snapshot["as_of"],
            "task_annotation_policy": snapshot["task_annotation_policy"],
        },
        "facts_sha256": digest(facts_bytes),
        "facts_note": "SQL expectations were computed from the facts file passed to the sealer.",
        "limitations": [
            "Routing rows are plan contracts, not observed task success.",
            "SQL expectations follow the exported canonicals and KNOWN labels.",
            "This pack does not certify the V1 semantic release.",
        ],
        "extraction": [],
        "task_labels": [],
        "dedup": [],
        "retrieval": [],
        "routing": "routing.jsonl",
        "sql": "sql.jsonl",
    }
    write_json(output / "manifest.json", manifest)
    loaded = validate_gold(output, "routing", split="test", review_policy="delegated_agent", verify_sources=False)
    validate_gold(output, "sql", split="test", review_policy="delegated_agent", verify_sources=False)
    file_hashes = {name: digest((output / name).read_bytes()) for name in ("manifest.json", "routing.jsonl", "sql.jsonl")}
    write_json(output / "freeze.json", {"dataset_sha256": digest(loaded), "file_hashes": file_hashes})
    validate_gold(output, "routing", split="test", review_policy="delegated_agent", verify_sources=False)
    validate_gold(output, "sql", split="test", review_policy="delegated_agent", verify_sources=False)
