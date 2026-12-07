'use strict';

const $ = id => document.getElementById(id);
const state = {
    data: null,
    view: 'accuracy',
    sort: 'parser',
    direction: 1,
    selected: null,
    datasetId: '',
    datasetIndex: null,
    agentPage: 0,
    agentSelected: null,
    inspectorParser: '',
    inspectorVerdicts: null,
    inspectorStatus: 'different',
    inspectorPage: 0,
    inspectorSelected: null,
    inspectorGeneration: 0
};
const agentChunks = new Map();
const chunkLoads = new Map();
const verdictCache = new Map();
const inspectStatuses = [
    ['different', 1, 'Different'],
    ['partial', 2, 'Partial'],
    ['absent', 3, 'No data'],
    ['exact', 0, 'Exact'],
    ['unscored', 4, 'Unscored']
];
const datasetVersion = () => encodeURIComponent(state.data.runs[0].created_at);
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
const microseconds = value => (value == null ? '—' : `${number(value)} µs`);
const agentRate = value =>
    value == null ? '' : `${Math.round(value).toLocaleString()} agents/s`;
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
    const dataset = state.datasetId || 'curated';
    const current =
        selected.run.accuracy.datasets?.[dataset] ||
        (dataset === 'curated' ? selected.run.accuracy : null);
    const previous =
        selected.previous?.accuracy?.datasets?.[dataset] ||
        (dataset === 'curated' ? selected.previous?.accuracy : null);
    return (
        current && previous && current.suite_sha256 === previous.suite_sha256
    );
}
function hasComparableBenchmark(selected) {
    return (
        selected.previous &&
        selected.run.benchmark.file_sha256 ===
            selected.previous.benchmark?.file_sha256 &&
        selected.run.benchmark.iterations ===
            selected.previous.benchmark?.iterations &&
        selected.run.benchmark.measurement_version ===
            selected.previous.benchmark?.measurement_version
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
    const isAccuracy = state.view !== 'benchmark';
    const dataset = state.datasetId || 'curated';
    const source = isAccuracy
        ? selected.run.accuracy.datasets?.[dataset]?.parsers ||
          selected.run.accuracy.parsers
        : selected.run.benchmark.parsers;
    const previous = isAccuracy
        ? selected.previous?.accuracy?.datasets?.[dataset]?.parsers ||
          (dataset === 'curated' ? selected.previous?.accuracy?.parsers : null)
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
            init: result.init_seconds,
            parse: result.parse_seconds,
            parsePerAgent: result.parse_microseconds_per_agent,
            agentsPerSecond: result.agents_per_second,
            extra: result.extra_seconds,
            cpu: result.cpu_seconds,
            rss: result.peak_rss_bytes,
            reportedMemory: result.reported_memory_bytes,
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
            ['init', 'Init'],
            ['parse', 'Parse total'],
            ['parsePerAgent', 'Parse / agent'],
            ['extra', 'Extra'],
            ['wall', 'Wall time'],
            ['cpu', 'CPU time'],
            ['rss', 'Peak RSS'],
            ['reportedMemory', 'Parser memory'],
            ['wallDelta', 'Wall change'],
            ['rssDelta', 'Memory change']
        ]);
        $('body').innerHTML = filtered
            .map(
                row =>
                    `<tr data-parser="${escapeHtml(row.id)}">${parserCell(
                        row
                    )}${cell(escapeHtml(row.version))}${cell(
                        seconds(row.init)
                    )}${cell(seconds(row.parse))}${cell(
                        microseconds(row.parsePerAgent),
                        agentRate(row.agentsPerSecond)
                    )}${cell(seconds(row.extra))}${cell(
                        seconds(row.wall)
                    )}${cell(seconds(row.cpu))}${cell(memory(row.rss))}${cell(
                        memory(row.reportedMemory)
                    )}${cell(delta(row.wall, row.oldWall, true, '%'))}${cell(
                        delta(row.rss, row.oldRss, true, '%')
                    )}</tr>`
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
        if (state.view !== 'benchmark') {
            const datasetId = run.accuracy.datasets?.[state.datasetId]
                ? state.datasetId
                : 'curated';
            const dataset = run.accuracy.datasets?.[datasetId] || run.accuracy;
            const label =
                state.data.datasets?.find(item => item.id === datasetId)
                    ?.label || 'Curated · all';
            parts.push(
                `${escapeHtml(label)} · ${number(
                    dataset.expected_agents
                )} agents · ${number(
                    dataset.expected_properties
                )} expected properties`
            );
            if (datasetId !== 'curated' && state.view === 'accuracy')
                parts.push(
                    '<span class="warning">This suite’s expected answers come from a parser project and may favor its own parser</span>'
                );
            if (dataset.unscored_agents)
                parts.push(
                    `<span class="warning">${number(
                        dataset.unscored_agents
                    )} agents have no expected fields</span>`
                );
            if (selected.previous && !hasComparableAccuracy(selected))
                parts.push(
                    '<span class="warning">Known-answer set changed; deltas are hidden</span>'
                );
        } else {
            const benchmark = run.benchmark;
            parts.push(
                '<span class="scroll-hint">Scroll the table right for all metrics →</span>'
            );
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
                    '<span class="warning">Benchmark input, run count, or measurement method changed; deltas are hidden</span>'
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
    if (!state.selected || state.view === 'inspect') {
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
                    ? (run.accuracy.datasets?.[state.datasetId || 'curated']
                          ?.parsers ||
                          (state.datasetId ? null : run.accuracy.parsers))?.[id]
                    : run.benchmark.parsers[id]
            )
            .slice(0, 8);
        if (items.length) {
            html += `<p>Recent ${
                state.view === 'accuracy'
                    ? 'overall accuracy and coverage'
                    : 'wall time, parse speed, and peak memory'
            } for this adapter:</p><div class="history">`;
            html +=
                items
                    .map(run => {
                        const result =
                            state.view === 'accuracy'
                                ? (run.accuracy.datasets?.[
                                      state.datasetId || 'curated'
                                  ]?.parsers || run.accuracy.parsers)[id]
                                      .overall
                                : run.benchmark.parsers[id];
                        const main =
                            state.view === 'accuracy'
                                ? percent(accuracy(result))
                                : seconds(result.wall_seconds);
                        const other =
                            state.view === 'accuracy'
                                ? `${percent(result.coverage_percent)} coverage`
                                : `${memory(result.peak_rss_bytes)} RSS${
                                      result.parse_microseconds_per_agent ==
                                      null
                                          ? ''
                                          : ` · ${microseconds(
                                                result.parse_microseconds_per_agent
                                            )}/agent`
                                  }`;
                        return `<div class="history-item"><span>${escapeHtml(
                            new Date(run.created_at).toLocaleDateString()
                        )}</span><strong>${main}</strong><span>${other}</span></div>`;
                    })
                    .join('') + '</div>';
        }
    } else
        html +=
            '<p>This archived measurement is not directly comparable with the current runs.</p>';
    if (
        selected.kind === 'current' &&
        state.view === 'accuracy' &&
        selected.run.id === state.data.runs[0].id
    )
        html +=
            '<button id="inspect-this-parser" class="inspect-link" type="button">Inspect differences for this parser →</button>';
    element.innerHTML = html;
    element.hidden = false;
}

function renderExplorer(selected) {
    const available =
        state.view === 'accuracy' &&
        selected.kind === 'current' &&
        selected.run.id === state.data.runs[0].id &&
        state.data.datasets?.length;
    $('agent-explorer').hidden = !available;
}

function renderAgentList() {
    const index = state.datasetIndex;
    if (!index) {
        $('agent-list').innerHTML = '';
        $('agent-page').textContent = '';
        $('agent-prev').disabled = true;
        $('agent-next').disabled = true;
        return;
    }
    const term = $('agent-search')
        .value.trim()
        .toLowerCase();
    const matches = [];
    index.agents.forEach((ua, position) => {
        if (!term || ua.toLowerCase().includes(term)) matches.push(position);
    });
    const pageSize = 15;
    const pages = Math.max(1, Math.ceil(matches.length / pageSize));
    state.agentPage = Math.min(state.agentPage, pages - 1);
    const slice = matches.slice(
        state.agentPage * pageSize,
        (state.agentPage + 1) * pageSize
    );
    $('agent-status').textContent = `${number(matches.length)} matching agent${
        matches.length === 1 ? '' : 's'
    } of ${number(index.agents.length)}`;
    $(
        'agent-list'
    ).innerHTML = `<div class="agent-list-scroll"><table class="agent-list-table"><thead><tr><th>User agent</th><th>Expected browser</th><th>Expected platform</th><th>Expected device</th><th>Agreement</th></tr></thead><tbody>${slice
        .map(position => {
            const expected = unpackFields(
                index.rows[position][0],
                index.fields
            );
            const agreement = index.rows[position][1];
            const selected = state.agentSelected === position;
            const summary = agreementSummaryHtml(
                agreement,
                index.parsers.length
            );
            return `<tr data-agent-row="${position}" class="agent-summary-row ${
                selected ? 'selected' : ''
            }"><td class="agent-ua-cell"><button type="button" data-agent="${position}" aria-expanded="${selected}" aria-controls="agent-result"><span class="agent-ua-text">${escapeHtml(
                index.agents[position]
            )}</span><span class="agent-chevron" aria-hidden="true">▾</span></button></td><td>${expectedSummary(
                expected?.browser
            )}</td><td>${expectedSummary(
                expected?.platform
            )}</td><td>${expectedSummary(
                expected?.device
            )}</td><td class="agreement-cell">${summary}</td></tr>${
                selected
                    ? '<tr class="agent-detail-row"><td colspan="5"><div id="agent-result" class="agent-result" aria-live="polite">Loading parser results…</div></td></tr>'
                    : ''
            }`;
        })
        .join('')}</tbody></table></div>`;
    $('agent-page').textContent = matches.length
        ? `Page ${state.agentPage + 1} of ${pages}`
        : 'No matching agents';
    $('agent-prev').disabled = state.agentPage === 0;
    $('agent-next').disabled = state.agentPage >= pages - 1;
}

function agreementSummaryHtml(agreement, parserCount) {
    if (agreement == null) return '<span class="sub">No expected fields</span>';
    const [exact, different, partial, absent] = agreement;
    const width = count => `${((100 * count) / parserCount).toFixed(2)}%`;
    return `<strong>${exact} exact</strong>${
        different
            ? `<span class="agreement-different-label">${different} differ</span>`
            : ''
    }<span class="agreement-track" aria-hidden="true"><span class="agreement-exact" style="width:${width(
        exact
    )}"></span><span class="agreement-partial" style="width:${width(
        partial
    )}"></span><span class="agreement-different" style="width:${width(
        different
    )}"></span></span><span class="sub">${partial} partial · ${absent} no data</span>`;
}

function expectedSummary(section) {
    const labels = {
        chromeos: 'Chrome OS',
        duckduckgobrowser: 'DuckDuckGo',
        facebookapp: 'Facebook App',
        generaldesktop: 'Desktop',
        googleapp: 'Google App',
        instagramapp: 'Instagram App',
        ios: 'iOS',
        ipados: 'iPadOS',
        macosx: 'macOS',
        samsungbrowser: 'Samsung Internet',
        windowsnt100: 'Windows 10',
        yandexbrowser: 'Yandex Browser'
    };
    const raw =
        section?.name ||
        [section?.brand, section?.type].filter(Boolean).join(' · ');
    const name = labels[raw] || raw;
    if (!name) return '<span class="sub">—</span>';
    return `<strong>${escapeHtml(name)}</strong>${
        section.version
            ? `<span class="sub">${escapeHtml(section.version)}</span>`
            : ''
    }`;
}

function fields(section, expected = null) {
    const values = Object.entries(section || {}).filter(
        ([, value]) => value !== null && value !== ''
    );
    const reported = values.map(([key, value]) => {
        const target = expected?.[key];
        const different = target != null && value !== target;
        return `<span class="field ${
            different ? 'different' : ''
        }"><span class="sub">${escapeHtml(key)}</span>${escapeHtml(value)}${
            different
                ? `<span class="expected-hint">Expected ${escapeHtml(
                      target
                  )}</span>`
                : ''
        }</span>`;
    });
    const missing = Object.entries(expected || {})
        .filter(
            ([key, value]) =>
                value != null && (section?.[key] == null || section[key] === '')
        )
        .map(
            ([key]) =>
                `<span class="field missing">${escapeHtml(
                    key
                )} not reported</span>`
        );
    return (
        [...reported, ...missing].join('') ||
        '<span class="sub">No value</span>'
    );
}

function fieldScore(expected, actual) {
    let asserted = 0;
    let correct = 0;
    let different = 0;
    let missing = 0;
    for (const section of ['browser', 'platform', 'device']) {
        for (const [field, value] of Object.entries(expected[section] || {})) {
            if (value == null) continue;
            asserted++;
            const found = actual?.[section]?.[field];
            if (found == null || found === '') missing++;
            else if (found === value) correct++;
            else different++;
        }
    }
    if (asserted === 0) return '<span class="score">No expected fields</span>';
    return `<span class="score ${
        correct === asserted ? 'good' : ''
    }">${correct}/${asserted} match</span>${
        different ? `<span class="score bad">${different} different</span>` : ''
    }${
        missing
            ? `<span class="score incomplete">${missing} missing</span>`
            : ''
    }`;
}

function renderAgentCase(record) {
    const expected = record.expected;
    const provenance = record.sources?.length
        ? `<p class="muted">Found in: ${record.sources
              .map(escapeHtml)
              .join(', ')}</p>`
        : '';
    const row = (name, result, score = '') =>
        `<tr><td><strong>${escapeHtml(name)}</strong><br>${score}</td>${[
            'browser',
            'platform',
            'device'
        ]
            .map(
                section =>
                    `<td>${fields(
                        result?.[section],
                        score ? expected?.[section] : null
                    )}</td>`
            )
            .join('')}</tr>`;
    const parserRows = Object.entries(record.parsers).map(([id, result]) =>
        row(metadata(id).name, result, fieldScore(expected, result))
    );
    $(
        'agent-result'
    ).innerHTML = `<h3>Parser results</h3><p class="ua">${escapeHtml(
        record.ua
    )}</p>${provenance}<div class="table-wrap"><table><thead><tr><th>Source</th><th>Browser</th><th>Platform</th><th>Device</th></tr></thead><tbody>${row(
        'Expected',
        expected
    )}${parserRows.join('')}</tbody></table></div>`;
}

function unpackFields(values, fields) {
    if (!values) return null;
    const result = { browser: {}, platform: {}, device: {} };
    fields.forEach((path, position) => {
        const [section, field] = path.split('.');
        result[section][field] = values[position];
    });
    return result;
}

async function agentRecord(position) {
    const index = state.datasetIndex;
    if (!index) throw new Error('Dataset is not loaded');
    const datasetId = state.datasetId;
    const chunkNumber = Math.floor(position / index.chunk_size);
    const path = `datasets/${datasetId}/${String(chunkNumber).padStart(
        4,
        '0'
    )}.json`;
    if (!agentChunks.has(path)) {
        if (!chunkLoads.has(path))
            chunkLoads.set(
                path,
                fetch(`${path}?v=${datasetVersion()}`).then(async response => {
                    if (!response.ok)
                        throw new Error(`HTTP ${response.status}`);
                    return response.json();
                })
            );
        try {
            agentChunks.set(path, await chunkLoads.get(path));
        } finally {
            chunkLoads.delete(path);
        }
    }
    const compact = agentChunks.get(path)[position % index.chunk_size];
    if (!compact || compact[1].length !== index.parsers.length)
        throw new Error('Dataset index and result chunk differ');
    return {
        ua: index.agents[position],
        sources: index.sources?.[position] || [],
        expected: unpackFields(compact[0], index.fields),
        parsers: Object.fromEntries(
            index.parsers.map((id, number) => [
                id,
                unpackFields(compact[1][number], index.fields)
            ])
        )
    };
}

async function selectAgent(position) {
    if (!state.datasetIndex) return;
    if (state.agentSelected === position) {
        state.agentSelected = null;
        renderAgentList();
        return;
    }
    state.agentSelected = position;
    renderAgentList();
    const datasetId = state.datasetId;
    try {
        const record = await agentRecord(position);
        if (state.datasetId !== datasetId || state.agentSelected !== position)
            return;
        renderAgentCase(record);
        $('agent-result').scrollIntoView({
            block: 'start',
            behavior: 'smooth'
        });
    } catch (error) {
        if (state.datasetId === datasetId && state.agentSelected === position)
            $(
                'agent-result'
            ).textContent = `Could not load parser results: ${error.message}`;
    }
}

function inspectorStatusCounts() {
    const counts = [0, 0, 0, 0, 0];
    for (const row of state.inspectorVerdicts?.rows || []) counts[row[0]]++;
    return counts;
}

function renderInspectorStatuses() {
    const counts = inspectorStatusCounts();
    const options = [...inspectStatuses, ['all', null, 'All agents']];
    $('inspect-statuses').innerHTML = options
        .map(
            ([key, code, label]) =>
                `<button type="button" data-inspect-status="${key}" class="inspect-status ${
                    key === state.inspectorStatus ? 'active' : ''
                } ${
                    key === 'different' ? 'different' : ''
                }" aria-pressed="${key ===
                    state.inspectorStatus}"><span>${label}</span><strong>${number(
                    code == null
                        ? counts.reduce((a, b) => a + b, 0)
                        : counts[code]
                )}</strong></button>`
        )
        .join('');
}

function inspectorFieldList(mask, fieldNames) {
    return fieldNames.filter((_, position) => mask & (1 << position));
}

function inspectorDifferenceHtml(record, verdict, fieldNames) {
    const [status, wrong, missing] = verdict;
    if (status === 0)
        return '<span class="inspect-correct">All expected fields match</span>';
    if (status === 4)
        return '<span class="sub">No expected fields to compare</span>';
    const wrongFields = inspectorFieldList(wrong, fieldNames).map(path => {
        const [section, field] = path.split('.');
        const expected = record.expected?.[section]?.[field];
        const actual =
            record.parsers[state.inspectorParser]?.[section]?.[field];
        const value = item => escapeHtml(item === '' ? '(empty)' : item);
        return `<span class="inspect-diff"><strong>${escapeHtml(
            path
        )}</strong><span>${value(
            expected
        )} <b aria-label="became">→</b> ${value(actual)}</span></span>`;
    });
    const missingFields = inspectorFieldList(missing, fieldNames).map(
        path =>
            `<span class="inspect-missing">${escapeHtml(
                path
            )} not reported</span>`
    );
    return (
        [...wrongFields, ...missingFields].join('') ||
        '<span class="sub">No result</span>'
    );
}

async function fillInspectorRows(positions, generation) {
    const datasetId = state.datasetId;
    const parser = state.inspectorParser;
    await Promise.all(
        positions.map(async position => {
            try {
                const record = await agentRecord(position);
                if (
                    generation !== state.inspectorGeneration ||
                    datasetId !== state.datasetId ||
                    parser !== state.inspectorParser
                )
                    return;
                const cell = $('inspect-list').querySelector(
                    `[data-inspect-fields="${position}"]`
                );
                if (cell)
                    cell.innerHTML = inspectorDifferenceHtml(
                        record,
                        state.inspectorVerdicts.rows[position],
                        state.datasetIndex.fields
                    );
            } catch (error) {
                if (generation !== state.inspectorGeneration) return;
                const cell = $('inspect-list').querySelector(
                    `[data-inspect-fields="${position}"]`
                );
                if (cell)
                    cell.textContent = `Could not load result: ${error.message}`;
            }
        })
    );
}

function renderInspectorList() {
    const generation = ++state.inspectorGeneration;
    const index = state.datasetIndex;
    const verdicts = state.inspectorVerdicts;
    renderInspectorStatuses();
    if (!index || !verdicts) {
        $('inspect-list').innerHTML = '';
        $('inspect-count').textContent = index
            ? 'Loading parser results…'
            : 'Loading test dataset…';
        $('inspect-page').textContent = '';
        $('inspect-prev').disabled = true;
        $('inspect-next').disabled = true;
        return;
    }
    const term = $('inspect-search')
        .value.trim()
        .toLowerCase();
    const field = $('inspect-field').value;
    const fieldPosition = field ? index.fields.indexOf(field) : -1;
    const status = inspectStatuses.find(
        ([key]) => key === state.inspectorStatus
    )?.[1];
    const matches = [];
    index.agents.forEach((ua, position) => {
        const [code, wrong, missing] = verdicts.rows[position];
        if (status != null && code !== status) return;
        if (fieldPosition >= 0 && !((wrong | missing) & (1 << fieldPosition)))
            return;
        if (term && !ua.toLowerCase().includes(term)) return;
        matches.push(position);
    });
    const pageSize = 15;
    const pages = Math.max(1, Math.ceil(matches.length / pageSize));
    state.inspectorPage = Math.min(state.inspectorPage, pages - 1);
    const visible = matches.slice(
        state.inspectorPage * pageSize,
        (state.inspectorPage + 1) * pageSize
    );
    $('inspect-count').textContent = `${number(matches.length)} matching agent${
        matches.length === 1 ? '' : 's'
    } of ${number(index.agents.length)}`;
    $(
        'inspect-list'
    ).innerHTML = `<div class="agent-list-scroll"><table class="inspect-table"><thead><tr><th>User agent</th><th>Result</th><th>Expected → parsed</th></tr></thead><tbody>${visible
        .map(position => {
            const [code, wrong, missing] = verdicts.rows[position];
            const label =
                inspectStatuses.find(([, value]) => value === code)?.[2] ||
                'Unknown';
            const selected = state.inspectorSelected === position;
            const initial =
                code === 0
                    ? '<span class="inspect-correct">All expected fields match</span>'
                    : code === 4
                    ? '<span class="sub">No expected fields to compare</span>'
                    : code === 3
                    ? '<span class="sub">No expected fields reported</span>'
                    : code === 2
                    ? inspectorFieldList(missing, index.fields)
                          .map(
                              path =>
                                  `<span class="inspect-missing">${escapeHtml(
                                      path
                                  )} not reported</span>`
                          )
                          .join('')
                    : `<span class="sub">${inspectorFieldList(
                          wrong,
                          index.fields
                      )
                          .map(escapeHtml)
                          .join(' · ')} · Loading values…</span>`;
            return `<tr data-inspect-row="${position}" class="agent-summary-row inspect-row ${
                selected ? 'selected' : ''
            }"><td class="agent-ua-cell"><button type="button" aria-expanded="${selected}"><span class="agent-ua-text">${escapeHtml(
                index.agents[position]
            )}</span><span class="agent-chevron" aria-hidden="true">▾</span></button></td><td><span class="inspect-result inspect-result-${code}">${escapeHtml(
                label
            )}</span></td><td data-inspect-fields="${position}">${initial}</td></tr>${
                selected
                    ? '<tr class="agent-detail-row"><td colspan="3"><div id="inspect-result" class="agent-result">Loading full result…</div></td></tr>'
                    : ''
            }`;
        })
        .join('')}</tbody></table></div>`;
    $('inspect-page').textContent = matches.length
        ? `Page ${state.inspectorPage + 1} of ${pages}`
        : 'No matching agents';
    $('inspect-prev').disabled = state.inspectorPage === 0;
    $('inspect-next').disabled = state.inspectorPage >= pages - 1;
    const needingValues = visible.filter(
        position => verdicts.rows[position][0] === 1
    );
    if (needingValues.length) fillInspectorRows(needingValues, generation);
}

async function selectInspectorAgent(position) {
    if (state.inspectorSelected === position) {
        state.inspectorSelected = null;
        renderInspectorList();
        return;
    }
    state.inspectorSelected = position;
    renderInspectorList();
    const datasetId = state.datasetId;
    const parser = state.inspectorParser;
    try {
        const record = await agentRecord(position);
        if (
            state.inspectorSelected !== position ||
            state.datasetId !== datasetId ||
            state.inspectorParser !== parser
        )
            return;
        const result = record.parsers[parser];
        const row = (name, parsed, score = '') =>
            `<tr><td><strong>${escapeHtml(name)}</strong>${score}</td>${[
                'browser',
                'platform',
                'device'
            ]
                .map(
                    section =>
                        `<td>${fields(
                            parsed?.[section],
                            score ? record.expected?.[section] : null
                        )}</td>`
                )
                .join('')}</tr>`;
        $(
            'inspect-result'
        ).innerHTML = `<h3>Full result</h3><p class="ua">${escapeHtml(
            record.ua
        )}</p><div class="table-wrap"><table><thead><tr><th>Source</th><th>Browser</th><th>Platform</th><th>Device</th></tr></thead><tbody>${row(
            'Expected',
            record.expected
        )}${row(
            metadata(parser).name,
            result,
            fieldScore(record.expected, result)
        )}</tbody></table></div>`;
    } catch (error) {
        if (state.inspectorSelected === position)
            $(
                'inspect-result'
            ).textContent = `Could not load parser result: ${error.message}`;
    }
}

async function loadInspectorVerdicts() {
    state.inspectorVerdicts = null;
    state.inspectorPage = 0;
    state.inspectorSelected = null;
    renderInspectorList();
    const index = state.datasetIndex;
    const datasetId = state.datasetId;
    const parser = state.inspectorParser;
    if (!index || !parser) return;
    const path = `datasets/${datasetId}/verdicts/${parser}.json`;
    try {
        if (!verdictCache.has(path)) {
            const response = await fetch(`${path}?v=${datasetVersion()}`);
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            verdictCache.set(path, await response.json());
        }
        if (state.datasetId !== datasetId || state.inspectorParser !== parser)
            return;
        const verdicts = verdictCache.get(path);
        if (
            verdicts.parser !== parser ||
            verdicts.rows.length !== index.agents.length
        )
            throw new Error('Parser index does not match dataset');
        state.inspectorVerdicts = verdicts;
        renderInspectorList();
    } catch (error) {
        if (state.datasetId === datasetId && state.inspectorParser === parser)
            $(
                'inspect-count'
            ).textContent = `Could not load parser index: ${error.message}`;
    }
}

function populateInspectorParsers(index) {
    const parsers = [...index.parsers].sort((a, b) =>
        metadata(a).name.localeCompare(metadata(b).name)
    );
    if (!parsers.includes(state.inspectorParser))
        state.inspectorParser = parsers.includes('browscap-php-diablomedia')
            ? 'browscap-php-diablomedia'
            : parsers[0];
    $('inspect-parser').innerHTML = parsers
        .map(
            id =>
                `<option value="${escapeHtml(id)}">${escapeHtml(
                    metadata(id).name
                )}</option>`
        )
        .join('');
    $('inspect-parser').value = state.inspectorParser;
    $('inspect-field').innerHTML =
        '<option value="">All fields</option>' +
        index.fields
            .map(
                path =>
                    `<option value="${escapeHtml(path)}">${escapeHtml(
                        path
                    )}</option>`
            )
            .join('');
}

async function loadDataset(id) {
    state.datasetId = id;
    state.datasetIndex = null;
    state.agentPage = 0;
    state.agentSelected = null;
    state.inspectorVerdicts = null;
    state.inspectorSelected = null;
    $('dataset').value = id;
    $('inspect-dataset').value = id;
    $('inspect-caveat').hidden = !id || id === 'curated';
    $('agent-search').value = '';
    $('agent-search').disabled = !id;
    renderAgentList();
    renderInspectorList();
    render();
    if (!id) {
        $('agent-status').textContent =
            'Select a dataset to browse its agents.';
        return;
    }
    $('agent-status').textContent = 'Loading agent index…';
    try {
        const dataset = state.data.datasets.find(item => item.id === id);
        if (!dataset) throw new Error('Unknown dataset');
        const response = await fetch(`${dataset.index}?v=${datasetVersion()}`);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const index = await response.json();
        if (state.datasetId !== id) return;
        state.datasetIndex = index;
        renderAgentList();
        populateInspectorParsers(index);
        if (state.view === 'inspect') loadInspectorVerdicts();
    } catch (error) {
        if (state.datasetId === id)
            $(
                'agent-status'
            ).textContent = `Could not load dataset: ${error.message}`;
    }
}

function openInspector(parser = '') {
    $('run').value = `run:${state.data.runs[0].id}`;
    state.view = 'inspect';
    state.selected = null;
    if (parser) state.inspectorParser = parser;
    if (!state.datasetId) loadDataset('curated');
    else if (state.datasetIndex) {
        populateInspectorParsers(state.datasetIndex);
        loadInspectorVerdicts();
    }
    render();
}

function render() {
    if (!state.data) return;
    const selected = selection();
    if (selected.kind === 'archive-accuracy') state.view = 'accuracy';
    if (selected.kind === 'archive-benchmark') state.view = 'benchmark';
    for (const view of ['accuracy', 'benchmark', 'inspect']) {
        $(`${view}-tab`).classList.toggle('active', state.view === view);
        $(`${view}-tab`).setAttribute('aria-selected', state.view === view);
    }
    $('parser-table').hidden = state.view === 'inspect';
    $('parser-inspector').hidden = state.view !== 'inspect';
    $('comparison-controls').hidden = state.view === 'inspect';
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
    if (state.view !== 'inspect') renderTable(selected, filtered);
    renderDetail(selected);
    renderExplorer(selected);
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

function populateLanguages() {
    const languages = [
        ...new Set(
            Object.values(state.data.metadata || {})
                .map(parser => parser.language)
                .filter(Boolean)
        )
    ].sort((first, second) => first.localeCompare(second));
    $('language').innerHTML =
        '<option value="all">All languages</option>' +
        languages
            .map(
                language =>
                    `<option value="${escapeHtml(language)}">${escapeHtml(
                        language
                    )}</option>`
            )
            .join('');
}

async function start() {
    try {
        const response = await fetch('data.json', { cache: 'no-store' });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        state.data = await response.json();
        if (!state.data.runs.length) throw new Error('No current runs');
        populateRuns();
        populateLanguages();
        const datasetOptions =
            '<option value="">Choose a dataset…</option>' +
            (state.data.datasets || [])
                .map(
                    item =>
                        `<option value="${escapeHtml(item.id)}">${escapeHtml(
                            item.label
                        )} (${number(item.agents)})</option>`
                )
                .join('');
        $('dataset').innerHTML = datasetOptions;
        $('inspect-dataset').innerHTML = datasetOptions;
        $('dataset').addEventListener('change', () =>
            loadDataset($('dataset').value)
        );
        $('inspect-dataset').addEventListener('change', () =>
            loadDataset($('inspect-dataset').value)
        );
        $('inspect-parser').addEventListener('change', () => {
            state.inspectorParser = $('inspect-parser').value;
            loadInspectorVerdicts();
        });
        $('inspect-field').addEventListener('change', () => {
            state.inspectorPage = 0;
            state.inspectorSelected = null;
            renderInspectorList();
        });
        $('inspect-search').addEventListener('input', () => {
            state.inspectorPage = 0;
            state.inspectorSelected = null;
            renderInspectorList();
        });
        $('inspect-statuses').addEventListener('click', event => {
            const status = event.target.closest('[data-inspect-status]')
                ?.dataset.inspectStatus;
            if (!status) return;
            state.inspectorStatus = status;
            state.inspectorPage = 0;
            state.inspectorSelected = null;
            renderInspectorList();
        });
        $('inspect-prev').addEventListener('click', () => {
            state.inspectorPage--;
            state.inspectorSelected = null;
            renderInspectorList();
        });
        $('inspect-next').addEventListener('click', () => {
            state.inspectorPage++;
            state.inspectorSelected = null;
            renderInspectorList();
        });
        $('inspect-list').addEventListener('click', event => {
            const position = event.target.closest('tr[data-inspect-row]')
                ?.dataset.inspectRow;
            if (position != null) selectInspectorAgent(Number(position));
        });
        $('agent-search').addEventListener('input', () => {
            state.agentPage = 0;
            state.agentSelected = null;
            renderAgentList();
        });
        $('agent-prev').addEventListener('click', () => {
            state.agentPage--;
            state.agentSelected = null;
            renderAgentList();
        });
        $('agent-next').addEventListener('click', () => {
            state.agentPage++;
            state.agentSelected = null;
            renderAgentList();
        });
        $('agent-list').addEventListener('click', event => {
            const position = event.target.closest('tr[data-agent-row]')?.dataset
                .agentRow;
            if (position != null) selectAgent(Number(position));
        });
        $('agent-status').textContent =
            'Select a dataset to browse its agents.';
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
        $('inspect-tab').addEventListener('click', () => openInspector());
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
        $('detail').addEventListener('click', event => {
            if (event.target.closest('#inspect-this-parser') && state.selected)
                openInspector(state.selected);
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
