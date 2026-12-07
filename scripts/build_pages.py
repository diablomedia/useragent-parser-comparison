#!/usr/bin/env python3
"""Build the static comparison dashboard from a current run and saved snapshots."""

from __future__ import annotations

import argparse
import hashlib
import json
import shutil
from collections import deque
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


FIELDS = [
    ('browser', 'name'), ('browser', 'version'),
    ('platform', 'name'), ('platform', 'version'),
    ('device', 'name'), ('device', 'brand'), ('device', 'type'), ('device', 'ismobile'),
]


def parser_verdict(expected: dict, result: dict | None) -> list[int]:
    """Return status, differing field mask, and missing field mask."""
    asserted = reported = different = missing = 0
    for position, (section, field) in enumerate(FIELDS):
        value = expected.get(section, {}).get(field)
        if value is None:
            continue
        asserted += 1
        found = (result or {}).get(section, {}).get(field)
        if found is None or found == '':
            missing |= 1 << position
        else:
            reported += 1
            if found != value:
                different |= 1 << position
    if asserted == 0:
        status = 4  # No expected fields
    elif different:
        status = 1
    elif missing == 0:
        status = 0
    elif reported == 0:
        status = 3
    else:
        status = 2
    return [status, different, missing]


def agreement_summary(expected: dict, results: list[dict | None]) -> list[int] | None:
    """Count exact, differing, partial, and absent parser results."""
    counts = [0, 0, 0, 0]
    for result in results:
        status = parser_verdict(expected, result)[0]
        if status == 4:
            return None
        counts[status] += 1
    return counts


def has_expected_fields(expected: dict) -> bool:
    return any(value is not None
               for section in ('browser', 'platform', 'device')
               for value in expected.get(section, {}).values())


def has_visible_expected_fields(expected: dict) -> bool:
    return any(value not in (None, '')
               for section in ('browser', 'platform', 'device')
               for value in expected.get(section, {}).values())


def diverse_agents(agents: list[str], expected: dict, fixture_by_ua: dict) -> list[str]:
    """Interleave browser families and platforms in the real-world explorer."""
    families: dict[str, dict[str, list[str]]] = {}
    for ua in agents:
        answer = expected[ua]
        family = answer.get('browser', {}).get('name') or 'unknown'
        platform = answer.get('platform', {}).get('name') or 'unknown'
        families.setdefault(family, {}).setdefault(platform, []).append(ua)
    queues = []
    for family in sorted(families, key=lambda name: (-sum(map(len, families[name].values())), name)):
        platforms = families[family]
        for platform in platforms:
            platforms[platform].sort(key=lambda ua: (
                platform == 'android' and fixture_by_ua.get(ua, {}).get('device_token') in ('', None, 'K'),
                hashlib.sha256(ua.encode()).digest(),
            ))
        platform_names = deque(sorted(platforms, key=lambda name: (-len(platforms[name]), name)))
        family_agents = deque()
        while platform_names:
            platform = platform_names.popleft()
            family_agents.append(platforms[platform].pop(0))
            if platforms[platform]:
                platform_names.append(platform)
        queues.append(family_agents)
    ordered = []
    while queues:
        for queue in queues[:]:
            ordered.append(queue.popleft())
            if not queue:
                queues.remove(queue)
    return ordered


def build_datasets(summary_path: Path, output: Path) -> tuple[list[dict], dict]:
    """Write searchable indexes and small result chunks, separate from data.json."""
    run_dir = summary_path.parent
    summary = read_json(summary_path)
    destination = output / 'datasets'
    if destination.exists():
        shutil.rmtree(destination)
    destination.mkdir(exist_ok=True)
    sources = {'curated': [('curated', 'Curated · all')],
               'browscap': [('browscap', 'Browscap issue fixtures')]}
    fixture = ROOT / 'tests/curated/real-world-2026.json'
    fixture_by_ua = {case['ua']: case for case in read_json(fixture)['cases']} if fixture.is_file() else {}
    real_world = set(fixture_by_ua)
    manifest = []
    summaries = {}
    fields = FIELDS
    def pack(value: dict | None) -> list | None:
        return [value.get(section, {}).get(field) for section, field in fields] if value else None
    for suite, suite_data in summary['suites'].items():
        expected_file = run_dir / 'expected/normalized' / (suite + '.json')
        if not expected_file.is_file():
            raise ValueError(f'Missing normalized expectations for {suite}')
        expected = read_json(expected_file)['tests']
        actual = {}
        for parser in suite_data['parsers']:
            result_file = run_dir / 'results' / parser / 'normalized' / (suite + '.json')
            if not result_file.is_file():
                raise ValueError(f'Missing normalized results for {suite}/{parser}')
            actual[parser] = {
                row['useragent']: row['parsed']
                for row in read_json(result_file)['results']
            }
        metadata_file = ROOT / 'tests' / suite / 'metadata.json'
        suite_label = read_json(metadata_file).get('name', suite.replace('-', ' ').title()) \
            if metadata_file.is_file() else suite.replace('-', ' ').title()
        variants = sources.get(suite, [(suite, suite_label)])
        for dataset_id, label in variants:
            if suite == 'curated':
                agents = diverse_agents(sorted(set(expected) & real_world), expected, fixture_by_ua)
                agents.extend(sorted(set(expected) - real_world))
            else:
                agents = sorted(expected, key=lambda ua: (not has_visible_expected_fields(expected[ua]), ua))
            if not agents:
                continue
            unscored = sum(not has_expected_fields(expected[ua]) for ua in agents)
            dataset_summary = {
                'expected_agents': suite_data['expected_agents'],
                'expected_properties': suite_data['expected_properties'],
                'parsers': suite_data['parsers'],
            }
            digest = hashlib.sha256(expected_file.read_bytes()).hexdigest()
            summaries[dataset_id] = {**dataset_summary, 'suite_sha256': digest,
                                     'unscored_agents': unscored}
            folder = destination / dataset_id
            folder.mkdir(exist_ok=True)
            chunk_size = 75
            index = {'schema_version': 3, 'suite': suite, 'label': label,
                     'chunk_size': chunk_size, 'fields': [f'{section}.{field}' for section, field in fields],
                     'parsers': list(actual), 'agents': agents,
                     'rows': [[pack(expected[ua]), agreement_summary(
                         expected[ua], [results.get(ua) for results in actual.values()]
                     )] for ua in agents]}
            if suite == 'curated':
                index['sources'] = [fixture_by_ua.get(ua, {}).get('sources', []) for ua in agents]
            (folder / 'index.json').write_text(json.dumps(index, separators=(',', ':'), ensure_ascii=False) + '\n')
            verdicts = folder / 'verdicts'
            verdicts.mkdir(exist_ok=True)
            for parser, results in actual.items():
                rows = [parser_verdict(expected[ua], results.get(ua)) for ua in agents]
                (verdicts / f'{parser}.json').write_text(json.dumps(
                    {'schema_version': 1, 'parser': parser, 'rows': rows},
                    separators=(',', ':')
                ) + '\n')
            for start in range(0, len(agents), chunk_size):
                cases = [[pack(expected[ua]), [pack(results.get(ua)) for results in actual.values()]]
                         for ua in agents[start:start + chunk_size]]
                (folder / f'{start // chunk_size:04d}.json').write_text(
                    json.dumps(cases, separators=(',', ':'), ensure_ascii=False) + '\n'
                )
            manifest.append({'id': dataset_id, 'label': label, 'agents': len(agents),
                             'unscored_agents': unscored,
                             'index': f'datasets/{dataset_id}/index.json'})
    return manifest, summaries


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
    page = output / 'index.html'
    html = page.read_text()
    for filename in ('style.css', 'app.js'):
        digest = hashlib.sha256((output / filename).read_bytes()).hexdigest()[:12]
        html = html.replace(f'"{filename}"', f'"{filename}?v={digest}"')
    page.write_text(html)
    payload['datasets'], current['accuracy']['datasets'] = build_datasets(summary, output)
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
