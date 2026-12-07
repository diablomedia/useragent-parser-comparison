const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { mkdtempSync, readFileSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { test } = require('node:test');

test('render the accuracy table and include the same data for hydration', () => {
    const output = mkdtempSync(join(tmpdir(), 'comparison-site-'));
    try {
        const label = 'Browser </script> & parser';
        const metric = { scored: 1, correct: 1, coverage_percent: 100 };
        const data = {
            metadata: {
                example: { name: label, language: 'Rust', latest: true },
            },
            historical: { accuracy: { rows: [] }, benchmarks: [] },
            total_runs: 1,
            runs: [
                {
                    id: 'aabb',
                    commit: 'aabb',
                    created_at: '2026-01-01T00:00:00+00:00',
                    accuracy: {
                        expected_agents: 1,
                        expected_properties: 1,
                        parsers: {
                            example: { browser: metric, overall: metric },
                        },
                    },
                },
            ],
        };
        writeFileSync(join(output, 'data.json'), JSON.stringify(data));
        execFileSync(process.execPath, [join(__dirname, 'build.cjs'), output]);

        const page = readFileSync(join(output, 'index.html'), 'utf8');
        const table = page.match(/<tbody>(.*?)<\/tbody>/s)[1];
        assert.match(table, /Browser &lt;\/script> &amp; parser/);
        assert.match(table, /100\.0%/);
        assert.match(page, /aria-labelledby="language-label"/);
        assert.match(page, /Most accurate/);
        assert.match(page, /src=".\/assets\/diablo-media.svg"/);
        assert.ok(readFileSync(join(output, 'assets/diablo-media.svg')).length);

        const json = page.match(
            /<script id="dashboard-data" type="application\/json">(.*?)<\/script>/s
        )[1];
        assert.deepEqual(JSON.parse(json), data);
        const client = page.match(/src="(dashboard\.[0-9a-f]{12}\.js)"/)[1];
        const css = page.match(/href="(style\.[0-9a-f]{12}\.css)"/)[1];
        assert.ok(readFileSync(join(output, client)).length);
        assert.ok(readFileSync(join(output, css)).length);
    } finally {
        rmSync(output, { recursive: true, force: true });
    }
});
