'use strict';

const $ = id => document.getElementById(id);
const state = {
    data: null,
    view: 'accuracy',
    sort: 'parser',
    direction: 1,
    selected: null
};
const escapeHtml = value =>
    String(value ?? '').replace(
        /[&<>"']/g,
        character =>
            ({
                '&': '&amp;',
                '<': '&lt;',
                '>': '&gt;',
                '"': '&quot;',
                "'": '&#39;'
            }[character])
    );
const number = value =>
    value == null
        ? '—'
        : Number(value).toLocaleString(undefined, { maximumFractionDigits: 2 });
const percent = value => (value == null ? '—' : `${Number(value).toFixed(1)}%`);
const seconds = value =>
    value == null ? '—' : `${Number(value).toFixed(value < 1 ? 3 : 2)} s`;
const memory = value =>
    value == null ? '—' : `${(Number(value) / (1024 * 1024)).toFixed(1)} MiB`;
const accuracy = metric =>
    metric?.accuracy_percent ??
    (metric?.scored ? (metric.correct / metric.scored) * 100 : null);
const previousRun = run => {
    const i = state.data.runs.findIndex(item => item.id === run.id);
    return state.data.runs[i + 1] || null;
};

function selection() {
    const value = $('run').value;
    if (value === 'archive-accuracy')
        return {
            kind: 'archive-accuracy',
            report: state.data.historical.accuracy
        };
    if (value.startsWith('archive-benchmark-'))
        return {
            kind: 'archive-benchmark',
            report: state.data.historical.benchmarks.find(
                item => item.id === value.slice(18)
            )
        };
    const run =
        state.data.runs.find(item => item.id === value.slice(4)) ||
        state.data.runs[0];
    return { kind: 'current', run, previous: previousRun(run) };
}

function metadata(id, historicalLanguage) {
    const meta = state.data.metadata[id] || {};
    return {
        name: meta.name || id,
        language: historicalLanguage || meta.language || 'Unknown',
        latest: meta.latest === true
    };
}

function delta(current, old, lowerIsBetter = false, suffix = ' pp') {
    if (current == null || old == null) return '<span class="sub">—</span>';
    const difference = current - old;
    const favorable = lowerIsBetter ? difference < 0 : difference > 0;
    const style =
        Math.abs(difference) < 0.005 ? 'neutral' : favorable ? 'good' : 'bad';
    const display =
        suffix === '%' && old !== 0 ? (difference / old) * 100 : difference;
    if (suffix === '%' && old === 0) return '<span class="sub">—</span>';
    return `<span class="delta ${style}">${
        display > 0 ? '+' : ''
    }${display.toFixed(1)}${suffix}</span>`;
}

function hasComparableAccuracy(selected) {
    return (
        selected.previous &&
        selected.run.accuracy.suite_sha256 ===
            selected.previous.accuracy?.suite_sha256
    );
}
function hasComparableBenchmark(selected) {
    return (
        selected.previous &&
        selected.run.benchmark.file_sha256 ===
            selected.previous.benchmark?.file_sha256 &&
        selected.run.benchmark.iterations ===
            selected.previous.benchmark?.iterations
    );
}

function rows(selected) {
    if (selected.kind === 'archive-accuracy')
        return selected.report.rows.map(item => ({
            id: item.parser,
            name: metadata(item.parser, item.language).name,
            language: item.language,
            latest: false,
            version: item.version,
            browser: accuracy(item.browser),
            platform: accuracy(item.platform),
            device: accuracy(item.device),
            overall: accuracy(item.overall),
            scored: item.overall.scored,
            correct: item.overall.correct,
            coverage: null,
            delta: null
        }));
    if (selected.kind === 'archive-benchmark')
        return selected.report.rows.map(item => ({
            id: item.parser,
            name: metadata(item.parser, item.language).name,
            language: item.language,
            latest: false,
            init: item.init_seconds,
            parse: item.parse_seconds,
            extra: item.extra_seconds,
            rss: item.memory_bytes
        }));
    const isAccuracy = state.view === 'accuracy';
    const source = isAccuracy
        ? selected.run.accuracy.parsers
        : selected.run.benchmark.parsers;
    const previous = isAccuracy
        ? selected.previous?.accuracy?.parsers
        : selected.previous?.benchmark?.parsers;
    const comparable = isAccuracy
        ? hasComparableAccuracy(selected)
        : hasComparableBenchmark(selected);
    return Object.entries(source).map(([id, result]) => {
        const meta = metadata(id);
        const old = comparable ? previous?.[id] : null;
        if (isAccuracy)
            return {
                id,
                ...meta,
                version: result.version,
                browser: accuracy(result.browser),
                platform: accuracy(result.platform),
                device: accuracy(result.device),
                overall: accuracy(result.overall),
                scored: result.overall.scored,
                correct: result.overall.correct,
                coverage: result.overall.coverage_percent,
                delta: old
                    ? accuracy(result.overall) - accuracy(old.overall)
                    : null,
                coverageDelta: old
                    ? result.overall.coverage_percent -
                      old.overall.coverage_percent
                    : null
            };
        return {
            id,
            ...meta,
            version: result.version,
            wall: result.wall_seconds,
            cpu: result.cpu_seconds,
            rss: result.peak_rss_bytes,
            wallDelta:
                old?.wall_seconds == null
                    ? null
                    : result.wall_seconds - old.wall_seconds,
            rssDelta:
                old?.peak_rss_bytes == null
                    ? null
                    : result.peak_rss_bytes - old.peak_rss_bytes,
            oldWall: old?.wall_seconds,
            oldRss: old?.peak_rss_bytes
        };
    });
}

function cell(value, detail = '') {
    return `<td>${value}${
        detail ? `<span class="sub">${detail}</span>` : ''
    }</td>`;
}
function parserCell(row) {
    return `<td><span class="parser-name">${escapeHtml(row.name)}${
        row.latest ? '<span class="badge">LATEST</span>' : ''
    }</span><span class="parser-id">${escapeHtml(row.id)}</span></td>`;
}
function tableHead(columns) {
    $('head').innerHTML = `<tr>${columns
        .map(
            ([key, title]) =>
                `<th data-sort="${key}" scope="col" tabindex="0" aria-sort="${
                    state.sort === key
                        ? state.direction === 1
                            ? 'ascending'
                            : 'descending'
                        : 'none'
                }">${title}${
                    state.sort === key
                        ? state.direction === 1
                            ? ' ↑'
                            : ' ↓'
                        : ''
                }</th>`
        )
        .join('')}</tr>`;
}
function renderTable(selected, filtered) {
    const archive = selected.kind !== 'current';
    if (state.view === 'accuracy') {
        tableHead([
            ['parser', 'Parser'],
            ['version', 'Version'],
            ['browser', 'Browser'],
            ['platform', 'Platform'],
            ['device', 'Device'],
            ['overall', 'Overall'],
            ['coverage', 'Coverage'],
            ['delta', 'Change']
        ]);
        $('body').innerHTML = filtered
            .map(
                row =>
                    `<tr data-parser="${escapeHtml(row.id)}">${parserCell(
                        row
                    )}${cell(escapeHtml(row.version))}${cell(
                        percent(row.browser)
                    )}${cell(percent(row.platform))}${cell(
                        percent(row.device)
                    )}${cell(
                        percent(row.overall),
                        `${number(row.correct)} / ${number(row.scored)} scored`
                    )}${cell(
                        percent(row.coverage),
                        row.coverageDelta == null
                            ? ''
                            : `Coverage ${
                                  row.coverageDelta > 0 ? '+' : ''
                              }${row.coverageDelta.toFixed(1)} pp`
                    )}${cell(
                        archive
                            ? '—'
                            : delta(
                                  row.overall,
                                  row.delta == null
                                      ? null
                                      : row.overall - row.delta
                              )
                    )}</tr>`
            )
            .join('');
    } else if (archive) {
        tableHead([
            ['parser', 'Parser'],
            ['init', 'Init'],
            ['parse', 'Parse'],
            ['extra', 'Extra'],
            ['rss', 'Reported memory']
        ]);
        $('body').innerHTML = filtered
            .map(
                row =>
                    `<tr data-parser="${escapeHtml(row.id)}">${parserCell(
                        row
                    )}${cell(seconds(row.init))}${cell(
                        seconds(row.parse)
                    )}${cell(seconds(row.extra))}${cell(memory(row.rss))}</tr>`
            )
            .join('');
    } else {
        tableHead([
            ['parser', 'Parser'],
            ['version', 'Version'],
            ['wall', 'Wall time'],
            ['cpu', 'CPU time'],
            ['rss', 'Peak RSS'],
            ['wallDelta', 'Wall change'],
            ['rssDelta', 'Memory change']
        ]);
        $('body').innerHTML = filtered
            .map(
                row =>
                    `<tr data-parser="${escapeHtml(row.id)}">${parserCell(
                        row
                    )}${cell(escapeHtml(row.version))}${cell(
                        seconds(row.wall)
                    )}${cell(seconds(row.cpu))}${cell(memory(row.rss))}${cell(
                        delta(row.wall, row.oldWall, true, '%')
                    )}${cell(delta(row.rss, row.oldRss, true, '%'))}</tr>`
            )
            .join('');
    }
    $('empty').hidden = filtered.length > 0;
}

function renderContext(selected, count) {
    const parts = [`<strong>${count} parser${count === 1 ? '' : 's'}</strong>`];
    if (selected.kind === 'current') {
        const run = selected.run;
        parts.push(
            `${escapeHtml(
                new Date(run.created_at).toLocaleString()
            )} · commit <a href="https://github.com/diablomedia/useragent-parser-comparison/commit/${encodeURIComponent(
                run.commit
            )}">${escapeHtml(run.id)}</a>`
        );
        if (state.view === 'accuracy') {
            parts.push(
                `${number(
                    run.accuracy.expected_agents
                )} known agents · ${number(
                    run.accuracy.expected_properties
                )} expected properties`
            );
            if (selected.previous && !hasComparableAccuracy(selected))
                parts.push(
                    '<span class="warning">Known-answer set changed; deltas are hidden</span>'
                );
        } else {
            const benchmark = run.benchmark;
            parts.push(
                `${escapeHtml(benchmark.file)} · ${number(
                    benchmark.agents
                )} agents · ${number(benchmark.iterations)} ${
                    benchmark.iterations === 1 ? 'run' : 'runs'
                } per parser`
            );
            parts.push(
                `${escapeHtml(benchmark.environment.runner_os)} · ${escapeHtml(
                    benchmark.environment.cpu_model || 'CPU unknown'
                )} · PHP ${escapeHtml(
                    benchmark.environment.php_version || '?'
                )} · Node ${escapeHtml(
                    benchmark.environment.node_version || '?'
                )}`
            );
            if (selected.previous && !hasComparableBenchmark(selected))
                parts.push(
                    '<span class="warning">Benchmark input or run count changed; deltas are hidden</span>'
                );
            else if (
                selected.previous &&
                JSON.stringify(benchmark.environment) !==
                    JSON.stringify(selected.previous.benchmark.environment)
            )
                parts.push(
                    '<span class="warning">Runner environment changed; compare timing with care</span>'
                );
        }
    } else {
        parts.push(
            `${escapeHtml(selected.report.label)} · ${escapeHtml(
                selected.report.date
            )}`
        );
        if (selected.kind === 'archive-benchmark')
            parts.push(escapeHtml(selected.report.environment));
        else
            parts.push(
                '<span class="warning">Historical accuracy uses a different test set</span>'
            );
    }
    $('context').innerHTML = parts.map(part => `<span>${part}</span>`).join('');
    $('run-status').textContent = `${state.data.runs.length} current run${
        state.data.runs.length === 1 ? '' : 's'
    } · ${state.data.total_runs} saved snapshot${
        state.data.total_runs === 1 ? '' : 's'
    }`;
}

function renderDetail(selected) {
    const element = $('detail');
    if (!state.selected) {
        element.hidden = true;
        return;
    }
    const id = state.selected;
    const info = metadata(id);
    let html = `<h2>${escapeHtml(info.name)}</h2><p>${escapeHtml(
        id
    )} · ${escapeHtml(info.language)}</p>`;
    if (selected.kind === 'current') {
        const items = state.data.runs
            .filter(run =>
                state.view === 'accuracy'
                    ? run.accuracy.parsers[id]
                    : run.benchmark.parsers[id]
            )
            .slice(0, 8);
        if (items.length) {
            html += `<p>Recent ${
                state.view === 'accuracy'
                    ? 'overall accuracy and coverage'
                    : 'wall time and peak memory'
            } for this adapter:</p><div class="history">`;
            html +=
                items
                    .map(run => {
                        const result =
                            state.view === 'accuracy'
                                ? run.accuracy.parsers[id].overall
                                : run.benchmark.parsers[id];
                        const main =
                            state.view === 'accuracy'
                                ? percent(accuracy(result))
                                : seconds(result.wall_seconds);
                        const other =
                            state.view === 'accuracy'
                                ? `${percent(result.coverage_percent)} coverage`
                                : `${memory(result.peak_rss_bytes)} RSS`;
                        return `<div class="history-item"><span>${escapeHtml(
                            new Date(run.created_at).toLocaleDateString()
                        )}</span><strong>${main}</strong><span>${other}</span></div>`;
                    })
                    .join('') + '</div>';
        }
    } else
        html +=
            '<p>This archived measurement is not directly comparable with the current runs.</p>';
    element.innerHTML = html;
    element.hidden = false;
}

function render() {
    if (!state.data) return;
    const selected = selection();
    if (selected.kind === 'archive-accuracy') state.view = 'accuracy';
    if (selected.kind === 'archive-benchmark') state.view = 'benchmark';
    $('accuracy-tab').classList.toggle('active', state.view === 'accuracy');
    $('benchmark-tab').classList.toggle('active', state.view === 'benchmark');
    $('accuracy-tab').setAttribute('aria-selected', state.view === 'accuracy');
    $('benchmark-tab').setAttribute(
        'aria-selected',
        state.view === 'benchmark'
    );
    const term = $('search')
        .value.trim()
        .toLowerCase();
    const filtered = rows(selected).filter(
        row =>
            ($('language').value === 'all' ||
                row.language === $('language').value) &&
            (!$('latest').checked || row.latest) &&
            (!term ||
                `${row.id} ${row.name} ${row.version || ''}`
                    .toLowerCase()
                    .includes(term))
    );
    filtered.sort((a, b) => {
        const x = a[state.sort],
            y = b[state.sort];
        if (x == null) return 1;
        if (y == null) return -1;
        return (
            state.direction *
            (typeof x === 'number' && typeof y === 'number'
                ? x - y
                : String(x).localeCompare(String(y)))
        );
    });
    renderContext(selected, filtered.length);
    renderTable(selected, filtered);
    renderDetail(selected);
}

function populateRuns() {
    const current = state.data.runs.map(
        run =>
            `<option value="run:${escapeHtml(run.id)}">${escapeHtml(
                new Date(run.created_at).toLocaleDateString()
            )} · ${escapeHtml(run.id)}</option>`
    );
    const archive = [
        `<option value="archive-accuracy">2018 accuracy archive</option>`,
        ...state.data.historical.benchmarks.map(
            item =>
                `<option value="archive-benchmark-${escapeHtml(
                    item.id
                )}">${escapeHtml(item.label)}</option>`
        )
    ];
    $('run').innerHTML = [...current, ...archive].join('');
}

async function start() {
    try {
        const response = await fetch('data.json');
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        state.data = await response.json();
        if (!state.data.runs.length) throw new Error('No current runs');
        populateRuns();
        for (const id of ['run', 'language', 'latest', 'search'])
            $(id).addEventListener(id === 'search' ? 'input' : 'change', () => {
                if (id === 'run') {
                    if ($('run').value.startsWith('archive-'))
                        $('latest').checked = false;
                    const archiveBenchmark = $('run').value.startsWith(
                        'archive-benchmark-'
                    );
                    state.sort = archiveBenchmark ? 'parse' : 'overall';
                    state.direction = archiveBenchmark ? 1 : -1;
                }
                state.selected = null;
                render();
            });
        for (const view of ['accuracy', 'benchmark'])
            $(`${view}-tab`).addEventListener('click', () => {
                state.view = view;
                if ($('run').value.startsWith('archive-'))
                    $('run').value =
                        view === 'accuracy'
                            ? 'archive-accuracy'
                            : `archive-benchmark-${state.data.historical.benchmarks[0].id}`;
                state.sort =
                    view === 'accuracy'
                        ? 'overall'
                        : $('run').value.startsWith('archive-')
                        ? 'parse'
                        : 'wall';
                state.direction = view === 'accuracy' ? -1 : 1;
                state.selected = null;
                render();
            });
        $('head').addEventListener('click', event => {
            const key = event.target.closest('th')?.dataset.sort;
            if (!key) return;
            state.direction =
                state.sort === key
                    ? -state.direction
                    : key === 'parser'
                    ? 1
                    : -1;
            state.sort = key;
            render();
        });
        $('head').addEventListener('keydown', event => {
            if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                event.target.click();
            }
        });
        $('body').addEventListener('click', event => {
            state.selected = event.target.closest('tr')?.dataset.parser;
            renderDetail(selection());
        });
        state.sort = 'overall';
        state.direction = -1;
        render();
    } catch (error) {
        $('run-status').textContent = 'Results unavailable';
        $(
            'context'
        ).textContent = `Could not load comparison data: ${error.message}`;
    }
}
start();
