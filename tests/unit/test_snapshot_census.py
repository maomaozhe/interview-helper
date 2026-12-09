"""The snapshot census checks bytes it is given and skips when private data is absent."""
from pathlib import Path

import pytest

from eval.census import DEFAULT_SNAPSHOT, audit_snapshot, write_census
from eval.common import digest, write_json
from interview_intelligence.ingestion.snapshot import decode_source


def _snapshot(root: Path, text: str, quote: str | None = None):
    quote = text if quote is None else quote
    start = text.index(quote)
    raw = text.encode()
    (root / "sources").mkdir()
    (root / "sources" / "source.md").write_bytes(raw)
    source_hash = digest(raw)
    facts = {"snapshot": {"corpus_revision": 1, "indexed_revision": 1},
             "documents": [{"build_id": "b", "revision_id": "r", "decision": "INCLUDED",
                            "source_path": "sources/source.md", "source_hash": source_hash}],
             "interviews": [{"id": "i", "build_id": "b", "analytics_eligible": True}],
             "questions": [{"id": "q", "interview_id": "i", "canonical_question_id": "c",
                            "source_spans": [{"revision_id": "r", "start_char": start,
                                              "end_char": start + len(quote), "quote": quote,
                                              "start_line": text.count("\n", 0, start) + 1,
                                              "end_line": text.count("\n", 0, start + len(quote) - 1) + 1}]}],
             "canonicals": [{"id": "c"}], "followups": []}
    write_json(root / "facts.json", facts)
    return source_hash


def test_matching_span_and_hash_pass(tmp_path):
    text = "一面\nRedis为什么快？\n"
    _snapshot(tmp_path, text, "Redis为什么快？")
    report = audit_snapshot(tmp_path)
    assert report["status"] == "PASS"
    assert report["counts"]["active_questions"] == 1
    assert decode_source((tmp_path / "sources" / "source.md").read_bytes()) == text


def test_rewritten_quote_fails_without_touching_other_checks(tmp_path):
    _snapshot(tmp_path, "Redis为什么快？", "Redis为什么快？")
    facts_path = tmp_path / "facts.json"
    facts = facts_path.read_text(encoding="utf-8").replace("Redis为什么快？", "Redis为什么慢？", 1)
    facts_path.write_text(facts, encoding="utf-8")
    report = audit_snapshot(tmp_path)
    assert report["status"] == "FAIL"
    assert report["errors"][0]["code"] == "SPAN_TEXT"


def test_missing_snapshot_is_a_skip_and_output_must_be_new(tmp_path):
    assert audit_snapshot(tmp_path / "absent")["status"] == "SKIPPED"
    source = tmp_path / "snapshot"
    source.mkdir()
    _snapshot(source, "唯一提问")
    output = tmp_path / "report"
    assert write_census(source, output)["status"] == "PASS"
    assert (output / "summary.md").is_file()
    with pytest.raises(FileExistsError):
        write_census(source, output)


def test_private_r295_export_matches_its_sources_when_present():
    if not (DEFAULT_SNAPSHOT / "facts.json").is_file():
        pytest.skip("Private r295 snapshot is not in this checkout.")
    report = audit_snapshot(DEFAULT_SNAPSHOT)
    assert report["status"] == "PASS"
    assert report["errors"] == []
    assert report["snapshot"]["corpus_revision"] == 295
    assert report["counts"]["documents"] == 184
    assert report["counts"]["decisions"] == {"INCLUDED": 172, "EXCLUDED": 12}
    assert report["counts"]["interviews"] == 187
    assert report["counts"]["questions"] == 2807
    assert report["counts"]["active_questions"] == 2807
    assert report["counts"]["canonicals"] == 2482
    assert report["counts"]["active_canonicals"] == 2482
    assert report["counts"]["followups"] == 14
