"""Audit one exported corpus snapshot. No database, model, or network."""
from __future__ import annotations

from collections import Counter
from pathlib import Path

from eval.common import digest, read_json, write_json
from interview_intelligence.ingestion.snapshot import decode_source

DEFAULT_SNAPSHOT = Path("data/gold/user-scope-five-20261016-v2/snapshot")
ERROR_LIMIT = 20


def _span_ok(text: str, span: dict) -> bool:
    start, end = span.get("start_char"), span.get("end_char")
    if not (type(start) is int and type(end) is int and 0 <= start < end <= len(text)):
        return False
    if text[start:end] != span.get("quote"):
        return False
    first = text.count("\n", 0, start) + 1
    last = text.count("\n", 0, end - 1) + 1
    return span.get("start_line") == first and span.get("end_line") == last


def audit_snapshot(snapshot: Path) -> dict:
    """Recompute identities the export claims: hashes, spans, and active counts."""
    snapshot = Path(snapshot)
    facts_path = snapshot / "facts.json"
    if not facts_path.is_file():
        return {"status": "SKIPPED", "reason": "SNAPSHOT_FACTS_ABSENT", "snapshot": str(snapshot)}
    facts = read_json(facts_path)
    errors: list[dict] = []

    def fail(code: str, **detail):
        if len(errors) < ERROR_LIMIT:
            errors.append({"code": code, **detail})

    documents = facts.get("documents", [])
    interviews = facts.get("interviews", [])
    questions = facts.get("questions", [])
    canonicals = facts.get("canonicals", [])
    followups = facts.get("followups", [])
    texts: dict[str, str] = {}
    for document in documents:
        relative = document.get("source_path")
        file = snapshot / relative if isinstance(relative, str) else None
        raw = file.read_bytes() if file and file.is_file() else None
        if raw is None or digest(raw) != document.get("source_hash"):
            fail("SOURCE_HASH", path=relative)
            continue
        texts[document.get("revision_id")] = decode_source(raw)
    builds = {document.get("build_id"): document for document in documents}
    sessions = {interview.get("id"): interview for interview in interviews}
    canonical_ids = {item.get("id") for item in canonicals}
    question_ids = set()
    for question in questions:
        identity = question.get("id")
        if identity in question_ids:
            fail("DUPLICATE_QUESTION", id=identity)
        question_ids.add(identity)
        interview = sessions.get(question.get("interview_id"))
        document = builds.get(interview.get("build_id")) if interview else None
        if document is None:
            fail("QUESTION_WITHOUT_DOCUMENT", id=identity)
            continue
        if question.get("canonical_question_id") not in canonical_ids:
            fail("UNKNOWN_CANONICAL", id=identity)
        text = texts.get(document.get("revision_id"))
        if text is None:
            continue
        for span in question.get("source_spans") or []:
            if span.get("revision_id") != document.get("revision_id"):
                fail("SPAN_REVISION", id=identity)
            elif not _span_ok(text, span):
                fail("SPAN_TEXT", id=identity)
    for link in followups:
        if link.get("source_id") not in question_ids or link.get("target_id") not in question_ids:
            fail("FOLLOWUP_ENDPOINT", source_id=link.get("source_id"))
    included = {document["build_id"] for document in documents if document.get("decision") == "INCLUDED"}
    active_interviews = {interview["id"] for interview in interviews
                         if interview.get("analytics_eligible") and interview.get("build_id") in included}
    active = [question for question in questions if question.get("interview_id") in active_interviews]
    counts = {
        "documents": len(documents),
        "decisions": dict(Counter(document.get("decision") for document in documents)),
        "interviews": len(interviews),
        "questions": len(questions),
        "active_questions": len(active),
        "canonicals": len(canonicals),
        "active_canonicals": len({question.get("canonical_question_id") for question in active}),
        "followups": len(followups),
        "source_files_checked": len(texts),
    }
    return {"status": "PASS" if not errors else "FAIL", "schema": "corpus_snapshot_census_v1",
            "snapshot": facts.get("snapshot"), "counts": counts,
            "error_count": len(errors) if len(errors) < ERROR_LIMIT else f"{ERROR_LIMIT}+",
            "errors": errors,
            "scope": "Exported facts and source bytes only. Not a retrieval or answer-quality gate."}


def write_census(snapshot: Path, output: Path) -> dict:
    output = Path(output)
    output.mkdir(parents=True, exist_ok=False)
    report = audit_snapshot(snapshot)
    write_json(output / "report.json", report)
    counts = report.get("counts", {})
    lines = ["# 语料快照普查", "",
             f"状态：{report['status']}。这是导出快照的字节与引用核对，不是模型质量结论。", ""]
    for key, value in counts.items():
        lines.append(f"- {key}: {value}")
    if report.get("errors"):
        lines.extend(["", "## 失败样本"])
        lines.extend(f"- {item}" for item in report["errors"])
    (output / "summary.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    return report
