#!/usr/bin/env python3
"""Assemble the normalized accuracy artifacts for a Pages build."""

from __future__ import annotations

import argparse
import json
import shutil
from pathlib import Path

from latest_parsers import latest_parsers


def merge(artifacts: Path, output: Path, parsers: set[str], suite_count: int) -> None:
    inputs = sorted(artifacts.glob('accuracy-*'), key=lambda path: (
        path.name != 'accuracy-curated', path.name,
    ))
    if len(inputs) != suite_count:
        raise ValueError(f'Expected {suite_count} accuracy artifacts, found {len(inputs)}')

    suites = {}
    files = []
    for artifact in inputs:
        suite = artifact.name.removeprefix('accuracy-')
        report = json.loads((artifact / 'summary.json').read_text())
        if report['schema_version'] != 1 or set(report['suites']) != {suite}:
            raise ValueError(f'Invalid accuracy summary for {suite}')
        result = report['suites'][suite]
        if not result['expected_agents'] or set(result['parsers']) != parsers:
            raise ValueError(f'Incomplete accuracy summary for {suite}')

        paths = [Path('expected/normalized') / f'{suite}.json']
        paths.extend(Path('results') / parser / 'normalized' / f'{suite}.json'
                     for parser in sorted(parsers))
        for path in paths:
            source = artifact / path
            if not source.is_file():
                raise ValueError(f'Missing accuracy result for {suite}: {path}')
            files.append((source, output / path))
        suites[suite] = result

    if 'curated' not in suites:
        raise ValueError('Missing Curated accuracy artifact')

    for source, destination in files:
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source, destination)
    (output / 'summary.json').write_text(json.dumps({'suites': suites}, indent=2) + '\n')
    print(f'Assembled accuracy results for {len(suites)} suites')


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('artifacts', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('--suite-count', type=int, required=True)
    args = parser.parse_args()
    merge(args.artifacts, args.output, set(latest_parsers()), args.suite_count)


if __name__ == '__main__':
    main()
