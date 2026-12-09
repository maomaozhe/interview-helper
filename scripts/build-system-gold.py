"""Seal the 2026-12-10 routing and SQL labels. Refuses to overwrite an existing directory."""
from __future__ import annotations

import argparse
from pathlib import Path

from eval.system_build import build_current_gold


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--facts", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    build_current_gold(args.facts, args.output)
    print(args.output)


if __name__ == "__main__":
    main()
