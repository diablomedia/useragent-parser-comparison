"""Regression checks for published comparison snapshots."""

import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from build_pages import agreement_summary, build, parser_verdict, snapshot
from merge_pages_accuracy import merge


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
        expected_dir = self.root / 'expected/normalized'
        expected_dir.mkdir(parents=True)
        (expected_dir / 'curated.json').write_text(json.dumps({'tests': {
            'sample agent': {'browser': {'name': 'browser', 'version': '1'}, 'platform': {}, 'device': {}}
        }}))
        results_dir = self.root / 'results/parser-1/normalized'
        results_dir.mkdir(parents=True)
        (results_dir / 'curated.json').write_text(json.dumps({'results': [
            {'useragent': 'sample agent', 'parsed': {'browser': {'name': 'browser', 'version': '1'}, 'platform': {}, 'device': {}}}
        ]}))

    def test_rebuild_preserves_previous_snapshot_and_replaces_same_commit(self):
        old = snapshot(self.summary, self.benchmark, 'a' * 40, self.expected)
        previous = self.root / 'previous'
        previous.mkdir()
        (previous / (old['id'] + '.json')).write_text(json.dumps(old))
        output = self.root / 'dist'
        build(self.summary, self.benchmark, self.expected, previous, output, 'b' * 40)
        report = json.loads((output / 'data.json').read_text())
        page = (output / 'index.html').read_text()
        self.assertRegex(page, r'app\.js\?v=[0-9a-f]{12}')
        self.assertRegex(page, r'style\.css\?v=[0-9a-f]{12}')
        self.assertEqual([run['id'] for run in report['runs']], ['b' * 12, 'a' * 12])
        self.assertTrue((output / 'snapshots' / ('a' * 12 + '.json')).is_file())
        self.assertEqual(report['total_runs'], 2)
        self.assertEqual(len(report['historical']['accuracy']['rows']), 25)
        self.assertEqual(report['datasets'][0]['agents'], 1)
        self.assertNotIn('baseline', [dataset['id'] for dataset in report['datasets']])
        self.assertNotIn('real-world-2026', [dataset['id'] for dataset in report['datasets']])
        index = json.loads((output / report['datasets'][0]['index']).read_text())
        self.assertEqual(index['agents'], ['sample agent'])
        self.assertEqual(index['rows'][0], [['browser', '1', None, None, None, None, None, None], [1, 0, 0, 0]])
        verdicts = json.loads((output / 'datasets/curated/verdicts/parser-1.json').read_text())
        self.assertEqual(verdicts['rows'], [[0, 0, 0]])
        chunk = json.loads((output / 'datasets/curated/0000.json').read_text())
        self.assertEqual(chunk[0][1][0][1], '1')
        # A repeat publication for the same commit should update its measurement, not add a run.
        build(self.summary, self.benchmark, self.expected, output / 'snapshots', self.root / 'repeat', 'b' * 40)
        repeated = json.loads((self.root / 'repeat' / 'data.json').read_text())
        self.assertEqual(repeated['total_runs'], 2)

    def test_mismatched_parser_sets_fail(self):
        self.benchmark.write_text(json.dumps({'parsers': {}}))
        with self.assertRaisesRegex(ValueError, 'parser sets differ'):
            snapshot(self.summary, self.benchmark, 'c' * 40, self.expected)

    def test_accuracy_artifacts_feed_the_site_builder(self):
        artifacts = self.root / 'artifacts'
        source_report = json.loads(self.summary.read_text())
        for suite in ('curated', 'matomo'):
            shard = artifacts / f'accuracy-{suite}'
            expected_dir = shard / 'expected/normalized'
            results_dir = shard / 'results/parser-1/normalized'
            expected_dir.mkdir(parents=True)
            results_dir.mkdir(parents=True)
            (expected_dir / f'{suite}.json').write_bytes(
                (self.root / 'expected/normalized/curated.json').read_bytes())
            (results_dir / f'{suite}.json').write_bytes(
                (self.root / 'results/parser-1/normalized/curated.json').read_bytes())
            (shard / 'summary.json').write_text(json.dumps({
                'schema_version': 1, 'suites': {suite: source_report['suites']['curated']},
            }))

        merged = self.root / 'merged'
        with self.assertRaisesRegex(ValueError, 'Expected 3 accuracy artifacts, found 2'):
            merge(artifacts, merged, {'parser-1'}, 3)
        self.assertFalse(merged.exists())
        merge(artifacts, merged, {'parser-1'}, 2)
        output = self.root / 'merged-site'
        build(merged / 'summary.json', self.benchmark, self.expected, self.root / 'none', output, 'a' * 40)
        report = json.loads((output / 'data.json').read_text())
        self.assertEqual([dataset['id'] for dataset in report['datasets']], ['curated', 'matomo'])
        self.assertTrue((output / 'datasets/matomo/verdicts/parser-1.json').is_file())

    def test_agreement_separates_differences_from_missing_data(self):
        expected = {'browser': {'name': 'chrome', 'version': '1'},
                    'platform': {'name': 'android'}, 'device': {'name': None}}
        results = [expected, {'browser': {'name': 'chrome', 'version': None},
                              'platform': {'name': 'android'}},
                   {'browser': {'name': 'firefox', 'version': '1'},
                    'platform': {'name': 'android'}}, None]
        self.assertEqual(agreement_summary(expected, results), [1, 1, 1, 1])
        self.assertIsNone(agreement_summary({'browser': {'name': None}}, results))

    def test_parser_verdict_identifies_wrong_and_missing_fields(self):
        expected = {'browser': {'name': 'chrome', 'version': '1'},
                    'platform': {'name': 'android'}, 'device': {}}
        self.assertEqual(parser_verdict(expected, expected), [0, 0, 0])
        self.assertEqual(parser_verdict(expected, {'browser': {'name': 'firefox'},
                                                   'platform': {'name': 'android'}}), [1, 1, 2])
        self.assertEqual(parser_verdict(expected, {'browser': {'name': 'chrome'},
                                                   'platform': {'name': 'android'}}), [2, 0, 2])
        self.assertEqual(parser_verdict(expected, None), [3, 0, 7])
        self.assertEqual(parser_verdict({'browser': {}, 'platform': {}, 'device': {}}, None), [4, 0, 0])

    def test_dataset_results_split_at_chunk_boundary(self):
        agents = [f'sample agent {number}' for number in range(76)]
        values = {'browser': {'name': 'browser', 'version': '1'}, 'platform': {}, 'device': {}}
        (self.root / 'expected/normalized/curated.json').write_text(
            json.dumps({'tests': {agent: values for agent in agents}})
        )
        (self.root / 'results/parser-1/normalized/curated.json').write_text(
            json.dumps({'results': [{'useragent': agent, 'parsed': values} for agent in agents]})
        )
        output = self.root / 'chunked'
        build(self.summary, self.benchmark, self.expected, self.root / 'none', output, 'd' * 40)
        self.assertEqual(len(json.loads((output / 'datasets/curated/0000.json').read_text())), 75)
        self.assertEqual(len(json.loads((output / 'datasets/curated/0001.json').read_text())), 1)

    def test_imported_suite_is_selectable_with_expected_summary(self):
        summary = json.loads(self.summary.read_text())
        summary['suites']['matomo'] = {
            'expected_agents': 2, 'expected_properties': 3,
            'parsers': {'parser-1': {'version': '1'}},
        }
        self.summary.write_text(json.dumps(summary))
        (self.root / 'expected/normalized/matomo.json').write_text(json.dumps({'tests': {
            'alphabetically first blank answer agent': {'browser': {'version': ''}, 'platform': {}, 'device': {}},
            'other agent': {'browser': {'name': 'safari', 'version': '2'},
                            'platform': {}, 'device': {}}
        }}))
        (self.root / 'results/parser-1/normalized/matomo.json').write_text(
            json.dumps({'results': [{'useragent': 'other agent', 'parsed': {
                'browser': {'name': 'safari', 'version': '2'}, 'platform': {}, 'device': {}
            }}]})
        )
        output = self.root / 'imported'
        build(self.summary, self.benchmark, self.expected, self.root / 'none', output, 'e' * 40)
        report = json.loads((output / 'data.json').read_text())
        imported = next(dataset for dataset in report['datasets'] if dataset['id'] == 'matomo')
        self.assertEqual((imported['label'], imported['agents']), ('Matomo Device Detector', 2))
        index = json.loads((output / imported['index']).read_text())
        self.assertEqual(index['agents'], ['other agent', 'alphabetically first blank answer agent'])
        self.assertEqual(index['rows'][0][1], [1, 0, 0, 0])
        self.assertEqual(index['rows'][1][1], [0, 0, 0, 1])


if __name__ == '__main__':
    unittest.main()
