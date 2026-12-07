<script>
    import Agents from './Agents.svelte';
    import Context from './Context.svelte';
    import ParserDetail from './ParserDetail.svelte';
    import Results from './Results.svelte';
    import { selection, rows } from './model.js';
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
    let latest = $state(true);
    let view = $state('accuracy');
    let sort = $state('overall');
    let direction = $state(-1);
    let selectedParser = $state(null);
    let datasetId = $state('');
    let inspectorParser = $state('');

    const selected = $derived(selection(data, runChoice || latestRun));
    const archive = $derived(selected.kind !== 'current');
    const filtered = $derived(
        filterRows(
            rows(data, selected, view, datasetId),
            language,
            latest,
            search,
            sort,
            direction
        )
    );

    function filterRows(
        results,
        languageFilter,
        latestOnly,
        query,
        key,
        order
    ) {
        const term = query.trim().toLowerCase();
        return results
            .filter(
                (row) =>
                    (languageFilter === 'all' ||
                        row.language === languageFilter) &&
                    (!latestOnly || row.latest) &&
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
        if (value.startsWith('archive-')) latest = false;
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
        if (!datasetId && datasets.length) {
            datasetId =
                datasets.find((item) => item.id === 'curated')?.id ||
                datasets[0].id;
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

<main>
    <header class="hero">
        <div class="eyebrow">DIABLO MEDIA · PARSER LAB</div>
        <h1>User Agent Parser<br /><em>Comparison</em></h1>
        <p>
            Explore accuracy, coverage, time, and memory across user-agent
            parsers. Current runs use the same inputs for every adapter; 2018
            results are available as an archive.
        </p>
        <div class="hero-meta">
            <span
                >{data.runs.length} current run{data.runs.length === 1
                    ? ''
                    : 's'} · {data.total_runs} saved snapshot{data.total_runs ===
                1
                    ? ''
                    : 's'}</span
            >
            <a href="https://github.com/diablomedia/useragent-parser-comparison"
                >View source ↗</a
            >
        </div>
    </header>

    {#if view !== 'inspect'}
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
            <div class="control">
                <label for="language">Language</label>
                <select
                    id="language"
                    bind:value={language}
                    onchange={() => {
                        selectedParser = null;
                    }}
                >
                    <option value="all">All languages</option>
                    {#each languages as item}<option value={item}>{item}</option
                        >{/each}
                </select>
            </div>
            <div class="control search">
                <label for="search">Parser</label>
                <input
                    id="search"
                    type="search"
                    placeholder="Search parsers…"
                    bind:value={search}
                    oninput={() => {
                        selectedParser = null;
                    }}
                />
            </div>
            <label class="toggle">
                <input
                    type="checkbox"
                    bind:checked={latest}
                    onchange={() => {
                        selectedParser = null;
                    }}
                />
                <span>Latest adapters only</span>
            </label>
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

    <Context {selected} {view} {datasetId} {datasets} count={filtered.length} />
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
                selectedParser = id;
            }}
        />
        {#if selectedParser}
            <ParserDetail
                {data}
                {selected}
                parser={selectedParser}
                {view}
                {datasetId}
                {openInspector}
            />
        {/if}
        {#if view === 'accuracy' && selected.run?.id === data.runs[0].id && datasets.length}
            <Agents {data} {resources} {datasetId} {setDataset} />
        {/if}
    {/if}

    <footer>
        <p>
            Accuracy is measured against known answers. Coverage is the share of
            expected properties a parser reports. A high accuracy score with low
            coverage may reflect fewer scored fields.
        </p>
        <p>
            Current performance uses three fresh processes per adapter and
            reports medians. Init and parse times come from each adapter; parse
            time per agent and throughput are derived from the total parse time.
            Extra is wall time after init and parse. Parser memory is
            adapter-reported and varies by language; peak RSS is measured by the
            operating system. GitHub-hosted runner hardware can vary; changes
            between runs are directional, especially when the runner changes.
            Historical 2018 measurements used a different method and are kept
            separate.
        </p>
        <p>
            <a
                href="https://github.com/diablomedia/useragent-parser-comparison#how-to-use"
                >Run comparisons locally ↗</a
            >
        </p>
    </footer>
</main>
