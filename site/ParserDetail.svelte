<script>
    import {
        metadata,
        accuracy,
        percent,
        seconds,
        memory,
        microseconds,
    } from './model.js';

    let { data, selected, parser, view, datasetId, openInspector } = $props();

    const info = $derived(metadata(data, parser));
    const history = $derived(
        data.runs
            .map((run) => ({
                run,
                result:
                    view === 'accuracy'
                        ? (run.accuracy.datasets?.[datasetId || 'curated']
                              ?.parsers ||
                              (!datasetId || datasetId === 'curated'
                                  ? run.accuracy.parsers
                                  : null))?.[parser]?.overall
                        : run.benchmark.parsers[parser],
            }))
            .filter((item) => item.result)
            .slice(0, 8)
    );
</script>

<section class="detail" aria-live="polite">
    <h2>{info.name}</h2>
    <p>{parser} · {info.language}</p>
    {#if selected.kind === 'current'}
        {#if history.length}
            <p>
                Recent {view === 'accuracy'
                    ? 'overall accuracy and coverage'
                    : 'wall time, parse speed, and peak memory'} for this adapter:
            </p>
            <div class="history">
                {#each history as { run, result }}
                    <div class="history-item">
                        <span>{run.created_at.slice(0, 10)}</span>
                        {#if view === 'accuracy'}
                            <strong>{percent(accuracy(result))}</strong>
                            <span
                                >{percent(result.coverage_percent)} coverage</span
                            >
                        {:else}
                            <strong>{seconds(result.wall_seconds)}</strong>
                            <span
                                >{memory(result.peak_rss_bytes)} RSS{result.parse_microseconds_per_agent ==
                                null
                                    ? ''
                                    : ` · ${microseconds(
                                          result.parse_microseconds_per_agent
                                      )}/agent`}</span
                            >
                        {/if}
                    </div>
                {/each}
            </div>
        {/if}
        {#if view === 'accuracy' && selected.run.id === data.runs[0].id}
            <button
                class="inspect-link"
                type="button"
                onclick={() => openInspector(parser)}
                >Inspect differences for this parser →</button
            >
        {/if}
    {:else}
        <p>
            This archived measurement is not directly comparable with the
            current runs.
        </p>
    {/if}
</section>
