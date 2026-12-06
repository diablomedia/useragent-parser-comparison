#!/usr/bin/env python3
"""Print the parser adapters selected for published comparisons."""

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def latest_parsers(root: Path = ROOT) -> list[str]:
    selected = []
    for metadata_file in sorted((root / "parsers").glob("*/metadata.json")):
        metadata = json.loads(metadata_file.read_text())
        if metadata.get("latest") is not True:
            continue
        parser_dir = metadata_file.parent
        if not (parser_dir / "parse.sh").is_file():
            raise ValueError(f"Latest adapter has no parse.sh: {parser_dir.name}")
        selected.append(parser_dir.name)
    if not selected:
        raise ValueError("No parser adapters have latest: true")
    return selected


if __name__ == "__main__":
    print(",".join(latest_parsers()))
