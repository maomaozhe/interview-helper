"""Private seals are checked byte for byte; a public tree without them is skipped."""
import importlib.util
import json
from pathlib import Path

from eval.common import digest, write_json

SCRIPT = Path(__file__).resolve().parents[2] / "scripts" / "check-eval-assets.py"


def _run(root: Path):
    spec = importlib.util.spec_from_file_location("check_eval_assets", SCRIPT)
    checker = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(checker)
    checker.ROOT = root
    return checker.main()


def test_public_tree_without_seals_skips(tmp_path, capsys):
    (tmp_path / "data" / "gold" / "v1").mkdir(parents=True)
    write_json(tmp_path / "data" / "gold" / "v1" / "manifest.json", {"version": "v1"})
    assert _run(tmp_path) == 0
    assert json.loads(capsys.readouterr().out)["status"] == "SKIPPED"


def test_changed_sealed_file_fails_and_matching_snapshot_name_passes(tmp_path, capsys):
    dataset = tmp_path / "data" / "gold" / "sample"
    dataset.mkdir(parents=True)
    (dataset / "cases.jsonl").write_text('{"id":"q"}\n', encoding="utf-8")
    write_json(dataset / "freeze.json", {"file_hashes": {"cases.jsonl": digest((dataset / "cases.jsonl").read_bytes())}})
    snapshots = tmp_path / "data" / "snapshots"
    snapshots.mkdir()
    body = b"original\n"
    (snapshots / f"{digest(body)}.md").write_bytes(body)
    assert _run(tmp_path) == 0
    capsys.readouterr()
    (dataset / "cases.jsonl").write_text('{"id":"changed"}\n', encoding="utf-8")
    assert _run(tmp_path) == 2
    assert json.loads(capsys.readouterr().out)["status"] == "FAIL"
