"""Regression checks for published comparison snapshots."""

import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from build_pages import build, snapshot


class PagesBuildTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.expected = self.root / 'expected.json'
        self.expected.write_text('{"tests":{}}')
        self.summary = self.root / 'summary.json'
        self.benchmark = self.root / 'benchmark.json'
        self.summary.write_text(json.dumps({'suites': {'curated': {
            'expected_agents': 2, 'expected_occurrences': 2, 'expected_properties': 4,
            'parsers': {'parser-1': {'version': '1', 'overall': {'correct': 3, 'scored': 4, 'accuracy_percent': 75, 'coverage_percent': 100}}},
        }}}))
        self.benchmark.write_text(json.dumps({'file': 'agents.txt', 'file_sha256': 'abc', 'iterations': 3, 'parsers': {'parser-1': {'wall_seconds': 1}}}))

    def test_rebuild_preserves_previous_snapshot_and_replaces_same_commit(self):
        old = snapshot(self.summary, self.benchmark, 'a' * 40, self.expected)
        previous = self.root / 'previous'
        previous.mkdir()
        (previous / (old['id'] + '.json')).write_text(json.dumps(old))
        output = self.root / 'dist'
        build(self.summary, self.benchmark, self.expected, previous, output, 'b' * 40)
        report = json.loads((output / 'data.json').read_text())
        self.assertEqual([run['id'] for run in report['runs']], ['b' * 12, 'a' * 12])
        self.assertTrue((output / 'snapshots' / ('a' * 12 + '.json')).is_file())
        self.assertEqual(report['total_runs'], 2)
        self.assertEqual(len(report['historical']['accuracy']['rows']), 25)
        # A repeat publication for the same commit should update its measurement, not add a run.
        build(self.summary, self.benchmark, self.expected, output / 'snapshots', self.root / 'repeat', 'b' * 40)
        repeated = json.loads((self.root / 'repeat' / 'data.json').read_text())
        self.assertEqual(repeated['total_runs'], 2)

    def test_mismatched_parser_sets_fail(self):
        self.benchmark.write_text(json.dumps({'parsers': {}}))
        with self.assertRaisesRegex(ValueError, 'parser sets differ'):
            snapshot(self.summary, self.benchmark, 'c' * 40, self.expected)


if __name__ == '__main__':
    unittest.main()
