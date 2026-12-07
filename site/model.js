export const number = value =>
    value == null
        ? '—'
        : Number(value).toLocaleString('en-US', { maximumFractionDigits: 2 });
export const percent = value =>
    value == null ? '—' : `${Number(value).toFixed(1)}%`;
export const seconds = value =>
    value == null ? '—' : `${Number(value).toFixed(value < 1 ? 3 : 2)} s`;
export const memory = value =>
    value == null ? '—' : `${(Number(value) / (1024 * 1024)).toFixed(1)} MiB`;
export const microseconds = value =>
    value == null ? '—' : `${number(value)} µs`;
export const agentRate = value =>
    value == null
        ? ''
        : `${Math.round(value).toLocaleString('en-US')} agents/s`;
export const accuracy = metric =>
    metric?.accuracy_percent ??
    (metric?.scored ? (metric.correct / metric.scored) * 100 : null);

export function selection(data, value) {
    if (value === 'archive-accuracy')
        return {
            kind: 'archive-accuracy',
            report: data.historical.accuracy
        };
    if (value.startsWith('archive-benchmark-'))
        return {
            kind: 'archive-benchmark',
            report: data.historical.benchmarks.find(
                item => item.id === value.slice('archive-benchmark-'.length)
            )
        };
    const position = Math.max(
        0,
        data.runs.findIndex(item => item.id === value.slice(4))
    );
    return {
        kind: 'current',
        run: data.runs[position],
        previous: data.runs[position + 1]
    };
}

export function metadata(data, id, historicalLanguage) {
    const meta = data.metadata[id] || {};
    return {
        name: meta.name || id,
        language: historicalLanguage || meta.language || 'Unknown',
        latest: meta.latest === true
    };
}

export function delta(current, old, lowerIsBetter = false, suffix = ' pp') {
    if (current == null || old == null) return null;
    const difference = current - old;
    const favorable = lowerIsBetter ? difference < 0 : difference > 0;
    const style =
        Math.abs(difference) < 0.005 ? 'neutral' : favorable ? 'good' : 'bad';
    const display =
        suffix === '%' && old !== 0 ? (difference / old) * 100 : difference;
    if (suffix === '%' && old === 0) return null;
    return {
        style,
        text: `${display > 0 ? '+' : ''}${display.toFixed(1)}${suffix}`
    };
}

export function hasComparableAccuracy(selected, datasetId) {
    const dataset = datasetId || 'curated';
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
export function hasComparableBenchmark(selected) {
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

export function rows(data, selected, view, datasetId) {
    if (selected.kind === 'archive-accuracy')
        return selected.report.rows.map(item => ({
            id: item.parser,
            name: metadata(data, item.parser, item.language).name,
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
            name: metadata(data, item.parser, item.language).name,
            language: item.language,
            latest: false,
            init: item.init_seconds,
            parse: item.parse_seconds,
            extra: item.extra_seconds,
            rss: item.memory_bytes
        }));
    const isAccuracy = view !== 'benchmark';
    const dataset = datasetId || 'curated';
    const source = isAccuracy
        ? selected.run.accuracy.datasets?.[dataset]?.parsers ||
          selected.run.accuracy.parsers
        : selected.run.benchmark.parsers;
    const previous = isAccuracy
        ? selected.previous?.accuracy?.datasets?.[dataset]?.parsers ||
          (dataset === 'curated' ? selected.previous?.accuracy?.parsers : null)
        : selected.previous?.benchmark?.parsers;
    const comparable = isAccuracy
        ? hasComparableAccuracy(selected, datasetId)
        : hasComparableBenchmark(selected);
    return Object.entries(source).map(([id, result]) => {
        const meta = metadata(data, id);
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

export function unpackFields(values, fields) {
    if (!values) return null;
    const result = { browser: {}, platform: {}, device: {} };
    fields.forEach((path, position) => {
        const [section, field] = path.split('.');
        result[section][field] = values[position];
    });
    return result;
}

export function expectedName(section) {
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
    return Object.hasOwn(labels, raw) ? labels[raw] : raw;
}

export function fieldScore(expected, actual) {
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
    return { asserted, correct, different, missing };
}
