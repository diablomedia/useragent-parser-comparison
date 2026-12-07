<script>
    import {
        metadata,
        accuracy,
        accuracyReport,
        percent,
        seconds,
        memory,
        microseconds,
        number,
    } from './model.js';

    let { data, selected, parser, view, datasetId, openInspector, result } =
        $props();

    const info = $derived(metadata(data, parser));
    const history = $derived(
        data.runs
            .map((run) => ({
                run,
                result:
                    view === 'accuracy'
                        ? accuracyReport(run, datasetId)?.parsers?.[parser]
                              ?.overall
                        : run.benchmark?.parsers?.[parser],
            }))
            .filter((item) => item.result)
            .slice(0, 8)
    );
    const metrics = $derived(
        !result
            ? []
            : view === 'accuracy'
              ? [
                    [
                        'Overall accuracy',
                        percent(result.overall),
                        number(result.correct) + ' correct',
                    ],
                    [
                        'Coverage',
                        percent(result.coverage),
                        number(result.scored) + ' scored',
                    ],
                    ['Browser', percent(result.browser), ''],
                    ['Platform', percent(result.platform), ''],
                ]
              : [
                    ['Wall time', seconds(result.wall), ''],
                    ['Parse / agent', microseconds(result.parsePerAgent), ''],
                    ['Peak RSS', memory(result.rss), ''],
                    ['Init', seconds(result.init), ''],
                ]
    );
</script>

<section class="detail" aria-live="polite">
    <div class="detail-title">
        <p class="eyebrow">Selected parser</p>
        <h2>{info.name}</h2>
        <p>
            {parser} · {info.language}{result?.version
                ? ' · ' + result.version
                : ''}
        </p>
        {#if view === 'accuracy' && selected.run?.id === data.runs[0].id}
            <button
                class="inspect-link"
                type="button"
                onclick={() => openInspector(parser)}
                >Inspect differences →</button
            >
        {/if}
    </div>
    {#if selected.kind === 'current'}
        <div class="detail-metrics">
            {#each metrics as [label, value, caption]}
                <div>
                    <span>{label}</span>
                    <strong>{value}</strong>
                    {#if caption}<small>{caption}</small>{/if}
                </div>
            {/each}
        </div>
        {#if history.length}
            <div class="detail-history">
                <p>
                    Recent {view === 'accuracy'
                        ? 'accuracy and coverage'
                        : 'wall time, parse speed, and peak memory'}
                </p>
                <div class="history">
                    {#each history as { run, result: previous }}
                        <div class="history-item">
                            <span
                                >{run.created_at.slice(0, 10)} · {run.id.slice(
                                    0,
                                    7
                                )}</span
                            >
                            {#if view === 'accuracy'}
                                <strong>{percent(accuracy(previous))}</strong>
                                <span
                                    >{percent(previous.coverage_percent)} coverage</span
                                >
                            {:else}
                                <strong>{seconds(previous.wall_seconds)}</strong
                                >
                                <span
                                    >{memory(previous.peak_rss_bytes)} RSS{previous.parse_microseconds_per_agent ==
                                    null
                                        ? ''
                                        : ' · ' +
                                          microseconds(
                                              previous.parse_microseconds_per_agent
                                          ) +
                                          '/agent'}</span
                                >
                            {/if}
                        </div>
                    {/each}
                </div>
            </div>
        {/if}
    {:else}
        <p>
            This archived measurement is not directly comparable with the
            current runs.
        </p>
    {/if}
</section>
