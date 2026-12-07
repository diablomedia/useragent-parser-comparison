<script>
    import {
        number,
        hasComparableAccuracy,
        hasComparableBenchmark,
    } from './model.js';

    let { selected, view, datasetId, datasets, count } = $props();

    const suite = $derived(
        selected.run?.accuracy.datasets?.[datasetId] ? datasetId : 'curated'
    );
    const dataset = $derived(
        selected.run?.accuracy.datasets?.[suite] || selected.run?.accuracy
    );
    const label = $derived(
        datasets.find((item) => item.id === suite)?.label || 'Curated · all'
    );
    const benchmark = $derived(selected.run?.benchmark);
</script>

<section class="context" aria-live="polite">
    <span><strong>{count} parser{count === 1 ? '' : 's'}</strong></span>
    {#if selected.kind === 'current'}
        <span>
            <time datetime={selected.run.created_at}
                >{selected.run.created_at.slice(0, 10)}
                {selected.run.created_at.slice(11, 19)} UTC</time
            >
            · commit
            <a
                href="https://github.com/diablomedia/useragent-parser-comparison/commit/{encodeURIComponent(
                    selected.run.commit
                )}">{selected.run.id}</a
            >
        </span>
        {#if view !== 'benchmark'}
            <span
                >{label} · {number(dataset.expected_agents)} agents · {number(
                    dataset.expected_properties
                )} expected properties</span
            >
            {#if suite !== 'curated' && view === 'accuracy'}
                <span class="warning"
                    >This suite’s expected answers come from a parser project
                    and may favor its own parser</span
                >
            {/if}
            {#if dataset.unscored_agents}
                <span class="warning"
                    >{number(dataset.unscored_agents)} agents have no expected fields</span
                >
            {/if}
            {#if selected.previous && !hasComparableAccuracy(selected, datasetId)}
                <span class="warning"
                    >Known-answer set changed; deltas are hidden</span
                >
            {/if}
        {:else}
            <span class="scroll-hint"
                >Scroll the table right for all metrics →</span
            >
            <span
                >{benchmark.file} · {number(benchmark.agents)} agents · {number(
                    benchmark.iterations
                )}
                {benchmark.iterations === 1 ? 'run' : 'runs'} per parser</span
            >
            <span
                >{benchmark.environment.runner_os} · {benchmark.environment
                    .cpu_model || 'CPU unknown'} · PHP {benchmark.environment
                    .php_version || '?'} · Node {benchmark.environment
                    .node_version || '?'}</span
            >
            {#if selected.previous && !hasComparableBenchmark(selected)}
                <span class="warning"
                    >Benchmark input, run count, or measurement method changed;
                    deltas are hidden</span
                >
            {:else if selected.previous && JSON.stringify(benchmark.environment) !== JSON.stringify(selected.previous.benchmark.environment)}
                <span class="warning"
                    >Runner environment changed; compare timing with care</span
                >
            {/if}
        {/if}
    {:else}
        <span>{selected.report.label} · {selected.report.date}</span>
        {#if selected.kind === 'archive-benchmark'}
            <span>{selected.report.environment}</span>
        {:else}
            <span class="warning"
                >Historical accuracy uses a different test set</span
            >
        {/if}
    {/if}
</section>
