<script>
    import Agents from './Agents.svelte';
    import Context from './Context.svelte';
    import Leaders from './Leaders.svelte';
    import ParserDetail from './ParserDetail.svelte';
    import Results from './Results.svelte';
    import { accuracyReport, number, selection, rows } from './model.js';
    import { agentData } from './agent-data.js';

    let { data } = $props();

    const tabs = [
        ['accuracy', 'Accuracy'],
        ['benchmark', 'Performance'],
        ['inspect', 'Inspect parser'],
    ];
    const archivedBenchmark = 'archive-benchmark-';
    const datasets = $derived(data.datasets || []);
    const resources = $derived(agentData(data.runs[0].created_at));
    const latestRun = $derived(`run:${data.runs[0].id}`);
    const languages = $derived(
        [
            ...new Set(
                Object.values(data.metadata)
                    .map((parser) => parser.language)
                    .filter(Boolean)
            ),
        ].sort((first, second) => first.localeCompare(second))
    );
    let runChoice = $state('');
    let language = $state('all');
    let search = $state('');
    let view = $state('accuracy');
    let sort = $state('overall');
    let direction = $state(-1);
    let selectedParser = $state(null);
    let datasetId = $state('curated');
    let inspectorParser = $state('');

    const selected = $derived(selection(data, runChoice || latestRun));
    const archive = $derived(selected.kind !== 'current');
    const comparisonDatasets = $derived(
        datasets.filter((item) => accuracyReport(selected.run, item.id))
    );
    const comparisonDatasetId = $derived(
        accuracyReport(selected.run, datasetId) ? datasetId : 'curated'
    );
    const report = $derived(accuracyReport(selected.run, comparisonDatasetId));
    const comparisonRows = $derived(
        rows(data, selected, view, comparisonDatasetId)
    );
    const comparisonLanguages = $derived(
        new Set(comparisonRows.map((row) => row.language))
    );
    const heroStats = $derived([
        ['Parsers', comparisonRows.length],
        ['Languages', comparisonLanguages.size],
        ...(view === 'accuracy' && report
            ? [
                  ['Test agents', report.expected_agents],
                  ['Expected properties', report.expected_properties],
              ]
            : []),
        ...(view === 'benchmark' && selected.run?.benchmark
            ? [
                  ['Benchmark agents', selected.run.benchmark.agents],
                  ['Runs per parser', selected.run.benchmark.iterations],
              ]
            : []),
    ]);
    const languageCounts = $derived.by(() => {
        const counts = new Map();
        for (const { language } of comparisonRows) {
            counts.set(language, (counts.get(language) || 0) + 1);
        }
        return counts;
    });
    const filtered = $derived(
        filterRows(comparisonRows, language, search, sort, direction)
    );

    function filterRows(results, languageFilter, query, key, order) {
        const term = query.trim().toLowerCase();
        return results
            .filter(
                (row) =>
                    (languageFilter === 'all' ||
                        row.language === languageFilter) &&
                    (!term ||
                        `${row.id} ${row.name} ${row.version || ''}`
                            .toLowerCase()
                            .includes(term))
            )
            .sort((first, second) => {
                const x = key === 'parser' ? first.name : first[key];
                const y = key === 'parser' ? second.name : second[key];
                if (x == null) return y == null ? 0 : 1;
                if (y == null) return -1;
                return (
                    order *
                    (typeof x === 'number' && typeof y === 'number'
                        ? x - y
                        : String(x).localeCompare(String(y)))
                );
            });
    }

    function setRun(value) {
        runChoice = value;
        if (value === 'archive-accuracy') view = 'accuracy';
        if (value.startsWith(archivedBenchmark)) view = 'benchmark';
        resetSort();
    }

    function resetSort() {
        sort =
            view === 'accuracy'
                ? 'overall'
                : runChoice.startsWith(archivedBenchmark)
                  ? 'parse'
                  : 'wall';
        direction = view === 'accuracy' ? -1 : 1;
        selectedParser = null;
    }

    function openInspector(parser = '') {
        runChoice = latestRun;
        view = 'inspect';
        selectedParser = null;
        if (parser) inspectorParser = parser;
        if (
            !datasets.some((item) => item.id === datasetId) &&
            datasets.length
        ) {
            datasetId = datasets[0].id;
        }
    }

    function changeView(next) {
        if (next === 'inspect') {
            openInspector();
            return;
        }
        view = next;
        if (archive) {
            runChoice =
                view === 'accuracy'
                    ? 'archive-accuracy'
                    : `${archivedBenchmark}${data.historical.benchmarks[0].id}`;
        }
        resetSort();
    }

    function sortBy(key) {
        direction = key === sort ? -direction : key === 'parser' ? 1 : -1;
        sort = key;
    }

    function setDataset(id) {
        datasetId = id;
        selectedParser = null;
    }
</script>

<header class="hero" class:inspect-hero={view === 'inspect'}>
    <div class="site-wrap hero-inner">
        <div class="masthead">
            <div class="brand">
                <img
                    src="./assets/diablo-media.svg"
                    width="205"
                    height="36"
                    alt="Diablo Media"
                />
                <span class="eyebrow">Parser Lab</span>
            </div>
            <a
                class="source-link"
                href="https://github.com/diablomedia/useragent-parser-comparison"
                >View source ↗</a
            >
        </div>
        {#if view === 'inspect'}
            <div class="hero-title">
                <h1>Inspect a <em>parser</em></h1>
                <p>
                    Find the user agents where a parser’s answers differ from
                    the suite’s expected values, and see which fields differ.
                </p>
            </div>
        {:else}
            <div class="hero-overview">
                <div class="hero-title">
                    <h1>User Agent Parser <em>Comparison</em></h1>
                    <p>
                        Accuracy, coverage, speed and memory for user-agent
                        parsers. Every current adapter parses the same inputs.
                        Explore archived results in the run selector.
                    </p>
                </div>
                <dl class="hero-stats">
                    {#each heroStats as [label, value] (label)}
                        <div>
                            <dt>{label}</dt>
                            <dd>{number(value)}</dd>
                        </div>
                    {/each}
                </dl>
            </div>
        {/if}
    </div>
</header>

<main class="site-wrap" class:inspector-page={view === 'inspect'}>
    {#if view !== 'inspect'}
        <Leaders {data} {selected} datasetId={comparisonDatasetId} />
        <section class="controls" aria-label="Comparison filters">
            <div class="control">
                <label for="run">Run</label>
                <select
                    id="run"
                    value={runChoice || latestRun}
                    onchange={(event) => setRun(event.currentTarget.value)}
                >
                    {#each data.runs as run}
                        <option value="run:{run.id}"
                            >{run.created_at.slice(0, 10)} · {run.id}</option
                        >
                    {/each}
                    <option value="archive-accuracy"
                        >2018 accuracy archive</option
                    >
                    {#each data.historical.benchmarks as item}
                        <option value="{archivedBenchmark}{item.id}"
                            >{item.label}</option
                        >
                    {/each}
                </select>
            </div>
            {#if view === 'accuracy' && comparisonDatasets.length}
                <div class="control">
                    <label for="comparison-dataset">Test dataset</label>
                    <select
                        id="comparison-dataset"
                        value={comparisonDatasetId}
                        onchange={(event) =>
                            setDataset(event.currentTarget.value)}
                    >
                        {#each comparisonDatasets as item (item.id)}
                            <option value={item.id}>{item.label}</option>
                        {/each}
                    </select>
                </div>
            {/if}
            <div class="control languages">
                <span class="control-label" id="language-label">Language</span>
                <div
                    class="language-pills"
                    role="group"
                    aria-labelledby="language-label"
                >
                    {#each ['all', ...languages] as item}
                        <button
                            type="button"
                            aria-pressed={language === item}
                            onclick={() => {
                                language = item;
                                selectedParser = null;
                            }}
                        >
                            {item === 'all' ? 'All' : item}
                            <span
                                >{number(
                                    item === 'all'
                                        ? comparisonRows.length
                                        : languageCounts.get(item) || 0
                                )}</span
                            >
                        </button>
                    {/each}
                </div>
            </div>
            <div class="control search">
                <label for="search">Parser</label>
                <input
                    id="search"
                    type="search"
                    placeholder="Search by name or id…"
                    bind:value={search}
                    oninput={() => {
                        selectedParser = null;
                    }}
                />
            </div>
        </section>
    {/if}
    <nav class="tabs" aria-label="Results view">
        {#each tabs as [id, label]}
            <button
                type="button"
                class:active={view === id}
                aria-pressed={view === id}
                onclick={() => changeView(id)}>{label}</button
            >
        {/each}
    </nav>

    {#if view !== 'inspect'}<Context
            {selected}
            {view}
            datasetId={comparisonDatasetId}
            {datasets}
            count={filtered.length}
        />{/if}
    {#if view === 'inspect'}
        <Agents
            {data}
            {resources}
            {datasetId}
            {setDataset}
            inspector
            bind:parser={inspectorParser}
        />
    {:else}
        <Results
            rows={filtered}
            {view}
            {archive}
            {sort}
            {direction}
            {sortBy}
            {selectedParser}
            select={(id) => {
                selectedParser = selectedParser === id ? null : id;
            }}
        />
        {#if selectedParser}
            <ParserDetail
                {data}
                {selected}
                parser={selectedParser}
                result={filtered.find((row) => row.id === selectedParser)}
                {view}
                datasetId={comparisonDatasetId}
                {openInspector}
            />
        {/if}
        {#if view === 'accuracy' && selected.run?.id === data.runs[0].id && datasets.length}
            <Agents {data} {resources} datasetId={comparisonDatasetId} />
        {/if}
    {/if}

    <footer>
        <div>
            <h2>How accuracy is scored</h2>
            <p>
                Accuracy is measured against known answers. Coverage is the
                share of expected properties a parser reports. A high accuracy
                score with low coverage may reflect fewer scored fields.
            </p>
        </div>
        <div>
            <h2>How performance is measured</h2>
            <p>
                Current performance uses three fresh processes per adapter and
                reports medians. Init and parse times come from each adapter;
                parse time per agent and throughput are derived from the total
                parse time. Extra is wall time after init and parse. Parser
                memory is adapter-reported and varies by language; peak RSS is
                measured by the operating system. GitHub-hosted runner hardware
                can vary; changes between runs are directional, especially when
                the runner changes. Historical 2018 measurements used a
                different method and are kept separate.
            </p>
        </div>
        <div>
            <h2>Run it yourself</h2>
            <p>
                <a
                    href="https://github.com/diablomedia/useragent-parser-comparison#how-to-use"
                    >Run comparisons locally ↗</a
                >
            </p>
        </div>
    </footer>
</main>
