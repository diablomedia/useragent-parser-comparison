#!/usr/bin/env python3
"""Build the static comparison dashboard from a current run and saved snapshots."""

from __future__ import annotations

import argparse
import hashlib
import json
import shutil
from datetime import datetime, timezone
from pathlib import Path

from latest_parsers import ROOT


def read_json(path: Path) -> dict:
    return json.loads(path.read_text())


def snapshot(summary_path: Path, benchmark_path: Path, commit: str, expected_path: Path) -> dict:
    summary = read_json(summary_path)
    suite = summary['suites']['curated']
    benchmark = read_json(benchmark_path)
    if set(suite['parsers']) != set(benchmark['parsers']):
        raise ValueError('Accuracy and benchmark parser sets differ')
    if not commit or any(char not in '0123456789abcdef' for char in commit.lower()):
        raise ValueError('Commit must be a Git SHA')
    return {
        'id': commit[:12],
        'commit': commit,
        'created_at': datetime.now(timezone.utc).isoformat(timespec='seconds'),
        'accuracy': {
            'suite': 'curated',
            'suite_sha256': hashlib.sha256(expected_path.read_bytes()).hexdigest(),
            'expected_agents': suite['expected_agents'],
            'expected_occurrences': suite['expected_occurrences'],
            'expected_properties': suite['expected_properties'],
            'parsers': suite['parsers'],
        },
        'benchmark': benchmark,
    }


def build(summary: Path, benchmark: Path, expected: Path, previous: Path, output: Path, commit: str) -> None:
    current = snapshot(summary, benchmark, commit, expected)
    snapshots = {current['id']: current}
    if previous.is_dir():
        for path in sorted(previous.glob('*.json')):
            old = read_json(path)
            if old.get('id') != path.stem or 'commit' not in old:
                raise ValueError(f'Invalid saved snapshot: {path}')
            snapshots.setdefault(old['id'], old)
    ordered = sorted(snapshots.values(), key=lambda item: item['created_at'], reverse=True)
    # A rerun of the same commit replaces its measurement without duplicating history.
    ordered = [current] + [item for item in ordered if item['id'] != current['id']]
    metadata = {
        path.parent.name: read_json(path)
        for path in sorted((ROOT / 'parsers').glob('*/metadata.json'))
    }
    payload = {
        'schema_version': 1,
        'generated_at': current['created_at'],
        'metadata': metadata,
        'historical': read_json(ROOT / 'site' / 'historical.json'),
        'runs': ordered,
        'total_runs': len(ordered),
    }
    if output.is_symlink():
        raise ValueError('Output must not be a symlink')
    output.mkdir(parents=True, exist_ok=True)
    for filename in ('index.html', 'style.css', 'app.js'):
        shutil.copy2(ROOT / 'site' / filename, output / filename)
    (output / '.nojekyll').touch()
    (output / 'data.json').write_text(json.dumps(payload, separators=(',', ':')) + '\n')
    saved = output / 'snapshots'
    saved.mkdir(exist_ok=True)
    for stale in saved.glob('*.json'):
        stale.unlink()
    for item in ordered:
        (saved / (item['id'] + '.json')).write_text(json.dumps(item, separators=(',', ':')) + '\n')
    print(f'Built {output} with {len(ordered)} snapshot(s)')


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--summary', type=Path, required=True)
    parser.add_argument('--benchmark', type=Path, required=True)
    parser.add_argument('--expected', type=Path, required=True)
    parser.add_argument('--previous', type=Path, default=Path('previous-snapshots'))
    parser.add_argument('--output', type=Path, default=Path('dist'))
    parser.add_argument('--commit', required=True)
    args = parser.parse_args()
    build(args.summary, args.benchmark, args.expected, args.previous, args.output, args.commit)


if __name__ == '__main__':
    main()
