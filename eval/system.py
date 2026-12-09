"""Current evaluation release: sealed gold, delegated labels, no live model claim."""
from __future__ import annotations

import json
from pathlib import Path

from eval.common import digest, read_json, write_json
from eval.source_gold import release_eligibility_issues
from eval.validate_gold import MINIMUM_TEST_SIZE, GoldValidationError, validate_gold

CATALOG = Path(__file__).with_name("system_catalog.json")


def load_catalog(path: Path | None = None) -> dict:
    catalog = read_json(path or CATALOG)
    if catalog.get("schema") != "evaluation_system_v1" or not isinstance(catalog.get("modules"), list):
        raise GoldValidationError("evaluation catalog is invalid")
    return catalog


def _counts(manifest: dict, section: str) -> dict:
    rows = [row for row in manifest[section] if row.get("split") == "test"]
    positives = [row for row in rows if section not in {"extraction", "retrieval"} or row.get("sample_kind", "positive") == "positive"]
    return {"test": len(rows), "positive": len(positives), "minimum_positive": MINIMUM_TEST_SIZE[section]}


def _oracle_issues(manifest: dict, facts: dict) -> list[str]:
    from eval.oracle import frequency_list

    issues = []
    for row in manifest["sql"]:
        request = row.get("request")
        if not isinstance(request, dict):
            issues.append(f"{row.get('id')}: request missing")
            continue
        truth = frequency_list(facts, request)
        expected = {item["id"]: item.get("value") for item in row["assertions"]}
        if expected.get("ordered_ids") != truth["ids"] or expected.get("counts") != truth["counts"] or expected.get("total") != truth["total"]:
            issues.append(f"{row['id']}: frozen expectation differs from the facts oracle")
    return issues


def audit_catalog(catalog: dict, gold_root: Path) -> dict:
    modules = []
    for spec in catalog["modules"]:
        section = spec["section"]
        dataset = gold_root / spec["dataset"]
        entry = {"section": section, "dataset": spec["dataset"], "role": spec.get("role")}
        if not (dataset / "manifest.json").is_file():
            entry.update(status="SKIPPED", reason="DATASET_ABSENT")
            modules.append(entry)
            continue
        try:
            manifest = validate_gold(dataset, section, split="test", review_policy="delegated_agent", verify_sources=True)
        except (GoldValidationError, OSError, ValueError, KeyError, TypeError) as error:
            detail = str(error) if isinstance(error, GoldValidationError) else type(error).__name__
            entry.update(status="FAIL", reason=detail)
            modules.append(entry)
            continue
        entry.update(status="PASS", version=manifest.get("version"), counts=_counts(manifest, section),
                     release_blocks=release_eligibility_issues(manifest, section))
        if section == "sql":
            facts_path = gold_root / spec["facts"]
            recorded = manifest.get("facts_sha256")
            if not facts_path.is_file():
                entry.update(status="FAIL", reason="FACTS_ABSENT")
            elif digest(facts_path.read_bytes()) != recorded:
                entry.update(status="FAIL", reason="FACTS_HASH_MISMATCH")
            else:
                facts = json.loads(facts_path.read_text(encoding="utf-8"))
                issues = _oracle_issues(manifest, facts)
                if issues:
                    entry.update(status="FAIL", reason="ORACLE_MISMATCH", oracle_issues=issues[:8])
                else:
                    entry["oracle"] = "independent_exported_facts_frequency_v1"
        modules.append(entry)
    statuses = {item["status"] for item in modules}
    if "FAIL" in statuses:
        status = "FAIL"
    elif statuses == {"SKIPPED"}:
        status = "SKIPPED"
    elif statuses == {"PASS"}:
        status = "COMPLETE_OFFLINE"
    else:
        status = "PARTIAL"
    return {"schema": "evaluation_system_report_v1", "catalog_id": catalog.get("id"), "status": status,
            "quality_gate": "NOT_CLAIMED",
            "quality_reason": "离线金标和查题计划不能代替真实模型运行。完整 V1 语义发布仍然阻断。",
            "modules": modules}


def write_system_report(gold_root: Path, output: Path, catalog_path: Path | None = None) -> dict:
    if output.exists():
        raise GoldValidationError("OUTPUT_ALREADY_EXISTS")
    report = audit_catalog(load_catalog(catalog_path), gold_root)
    output.mkdir(parents=True, exist_ok=False)
    write_json(output / "report.json", report)
    lines = ["# 当前测评体系", "", f"状态：{report['status']}。质量门禁：{report['quality_gate']}。", "",
             report["quality_reason"], "", "| 模块 | 状态 | 规模 | 说明 |", "| --- | --- | --- | --- |"]
    for item in report["modules"]:
        counts = item.get("counts") or {}
        scale = f"{counts.get('positive', '—')}/{counts.get('minimum_positive', '—')}" if counts else "—"
        roles = {"adopted_freeze": "沿用已封存标注", "labeled_20261210": "2026-12-10 本次标注"}
        blocks = {
            "dataset explicitly excludes release certification": "这套数据自己标明不能当发布证明",
            "only source-reviewed anchors; corpus relevance is not exhaustive": "只审了来源锚点，不是全库相关性",
        }
        note = item.get("reason") or roles.get(item.get("role"), item.get("role") or "")
        if item.get("release_blocks"):
            rendered = [blocks.get(block, block) for block in item["release_blocks"]]
            note = (note + "；" if note else "") + "；".join(rendered)
        lines.append(f"| {item['section']} | {item['status']} | {scale} | {note} |")
    lines.extend(["", "检索如果只审了锚点，不能当成全库召回。SQL 期望核对的是冻结导出上的频率名单，不是归并质量。", ""])
    (output / "summary.md").write_text("\n".join(lines), encoding="utf-8")
    return report
