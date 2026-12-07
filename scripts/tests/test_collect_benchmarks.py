"""Check adapter timing interpretation before it is published."""

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from collect_benchmarks import adapter_metrics


class AdapterMetricsTest(unittest.TestCase):
    def test_breakdown_and_per_agent_rate(self):
        sample = adapter_metrics(
            {'init_time': 1.0, 'parse_time': 0.25, 'memory_used': 4096},
            {'wall_seconds': 1.5, 'cpu_seconds': 1.2, 'peak_rss_bytes': 8192},
            1000,
        )
        self.assertAlmostEqual(sample['extra_seconds'], 0.25)
        self.assertAlmostEqual(sample['parse_microseconds_per_agent'], 250)
        self.assertAlmostEqual(sample['agents_per_second'], 4000)
        self.assertEqual(sample['reported_memory_bytes'], 4096)
        self.assertEqual(sample['peak_rss_bytes'], 8192)

    def test_invalid_or_inconsistent_adapter_timing_is_rejected(self):
        observed = {'wall_seconds': 1.0}
        with self.assertRaisesRegex(ValueError, 'invalid parse_time'):
            adapter_metrics({'init_time': 0, 'parse_time': float('nan'), 'memory_used': 10}, observed, 1)
        with self.assertRaisesRegex(ValueError, 'exceed measured wall'):
            adapter_metrics({'init_time': 0.8, 'parse_time': 0.5, 'memory_used': 10}, observed, 1)


if __name__ == '__main__':
    unittest.main()
