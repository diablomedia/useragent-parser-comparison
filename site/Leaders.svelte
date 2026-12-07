<script>
    import {
        accuracyReport,
        agentRate,
        memory,
        microseconds,
        number,
        percent,
        rows,
        seconds,
    } from './model.js';

    let { data, selected, datasetId } = $props();

    const archivedBenchmark = $derived(selected.kind === 'archive-benchmark');
    const accuracy = $derived(
        archivedBenchmark ? [] : rows(data, selected, 'accuracy', datasetId)
    );
    const performance = $derived(
        selected.kind === 'archive-accuracy'
            ? []
            : rows(data, selected, 'benchmark')
    );
    const expected = $derived(
        accuracyReport(selected.run, datasetId)?.expected_properties
    );
    const benchmarkFile = $derived(
        (archivedBenchmark ? selected.report : selected.run?.benchmark)?.file
    );
    const bestAccuracy = $derived(best(accuracy, 'overall'));
    const bestCoverage = $derived(best(accuracy, 'coverage'));
    const fastest = $derived(
        best(performance, archivedBenchmark ? 'parse' : 'parsePerAgent', true)
    );
    const lightest = $derived(best(performance, 'rss', true));
    const leaders = $derived([
        [
            'Most accurate',
            percent(bestAccuracy?.overall),
            bestAccuracy,
            bestAccuracy
                ? `${number(bestAccuracy.correct)} of ${number(bestAccuracy.scored)} scored properties correct`
                : 'Accuracy unavailable for this run',
        ],
        [
            'Widest coverage',
            percent(bestCoverage?.coverage),
            bestCoverage,
            bestCoverage
                ? expected == null
                    ? 'Share of expected properties reported'
                    : `of ${number(expected)} expected properties reported`
                : 'Coverage unavailable for this run',
        ],
        [
            'Fastest parse',
            archivedBenchmark
                ? seconds(fastest?.parse)
                : microseconds(fastest?.parsePerAgent),
            fastest,
            fastest
                ? [
                      archivedBenchmark
                          ? 'Total parse time'
                          : agentRate(fastest.agentsPerSecond),
                      benchmarkFile,
                  ]
                      .filter(Boolean)
                      .join(' · ')
                : 'Parse timing unavailable for this run',
        ],
        [
            'Lightest footprint',
            memory(lightest?.rss),
            lightest,
            lightest
                ? [
                      archivedBenchmark
                          ? 'Reported memory'
                          : 'Peak resident memory',
                      benchmarkFile,
                  ]
                      .filter(Boolean)
                      .join(' · ')
                : 'Memory measurements unavailable for this run',
        ],
    ]);

    function best(results, metric, lower = false) {
        let leader;
        for (const result of results) {
            const value = result[metric];
            if (!Number.isFinite(value)) continue;
            if (
                !leader ||
                (lower ? value < leader[metric] : value > leader[metric])
            )
                leader = result;
        }
        return leader;
    }
</script>

<section
    class="leaders"
    aria-label="Leaders for the selected results"
    aria-live="polite"
>
    {#each leaders as [label, value, parser, description] (label)}
        <article class="leader">
            <h2 class="eyebrow">{label}</h2>
            <strong class="leader-value">{value}</strong>
            {#if parser}<span class="leader-parser">{parser.name}</span>{/if}
            <small>{description}</small>
        </article>
    {/each}
</section>
