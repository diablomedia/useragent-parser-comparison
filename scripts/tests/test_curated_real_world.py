"""Guard the checked-in known-answer fixture against accidental drift."""

import json
import sys
import unittest
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from build_curated_real_world import OUTPUT, ROOT, classify, read_agents, select
from build_pages import diverse_agents


class CuratedRealWorldTest(unittest.TestCase):
    def test_fixture_is_reproducible_and_sourced(self):
        cases = json.loads(OUTPUT.read_text())['cases']
        self.assertEqual(cases, select())
        self.assertEqual(len(cases), 427)
        self.assertEqual(len({case['ua'] for case in cases}), len(cases))
        browsers = Counter(case['expected']['browser']['name'] for case in cases)
        self.assertGreaterEqual(len(browsers), 10)
        android = [case for case in cases if case['expected']['platform']['name'] == 'android']
        self.assertGreaterEqual(len({case['device_token'] for case in android}), 40)
        self.assertLessEqual(sum(case['device_token'] == 'K' for case in android), 15)
        self.assertGreaterEqual(len({case['expected']['device']['brand'] for case in cases if case['expected']['device']['brand']}), 4)
        source_agents = {
            path.name: set(read_agents(path))
            for path in (ROOT / 'files').glob('top-1000-2026*.txt')
        }
        for case in cases:
            self.assertEqual(classify(case['ua'])[1], case['expected'])
            self.assertTrue(case['sources'])
            for source in case['sources']:
                self.assertIn(case['ua'], source_agents[source])

    def test_embedded_browser_and_conflicting_safari_are_excluded(self):
        embedded = ('Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 '
                    '(KHTML, like Gecko) Chrome/157.0.0.0 Mobile Safari/537.36 '
                    '[FB_IAB/FB4A;FBAV/588.0.0.42.55;]')
        conflicting = ('Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) '
                       'AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 '
                       'Mobile/15E148 Safari/604.1')
        conflicting_app = conflicting + ' Ddg/27.2'
        self.assertIsNone(classify(embedded))
        self.assertIsNone(classify(conflicting))
        self.assertIsNone(classify(conflicting_app))

    def test_sparse_device_and_platform_expectations(self):
        cases = select()
        self.assertTrue(any(case['expected']['platform']['name'] == 'ipados' for case in cases))
        self.assertTrue(all(case['expected']['device']['name'] is None for case in cases
                            if case['expected']['browser']['name'] in ('facebook app', 'instagram app')
                            and case['expected']['platform']['name'] == 'ios'))
        self.assertFalse(any('Windows NT 11.0' in case['ua'] or 'Android 15; Pixel 2' in case['ua']
                             for case in cases))

    def test_explorer_opens_with_varied_agents(self):
        cases = {case['ua']: case for case in select()}
        expected = {ua: case['expected'] for ua, case in cases.items()}
        first = diverse_agents(list(cases), expected, cases)[:15]
        self.assertEqual(len({expected[ua]['browser']['name'] for ua in first}), 12)
        self.assertGreaterEqual(len({expected[ua]['platform']['name'] for ua in first}), 4)
        self.assertTrue(all(cases[ua]['device_token'] not in ('', None, 'K') for ua in first
                            if expected[ua]['platform']['name'] == 'android'))


if __name__ == '__main__':
    unittest.main()
