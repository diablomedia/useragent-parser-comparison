<script>
    import { metadata, fieldScore } from './model.js';
    export let data;
    export let record;
    export let parser = '';

    const sections = ['browser', 'platform', 'device'];
    $: rows = [
        ['Expected', record.expected, null],
        ...(parser
            ? [[parser, record.parsers[parser]]]
            : Object.entries(record.parsers)
        ).map(([id, result]) => [
            metadata(data, id).name,
            result,
            fieldScore(record.expected, result),
        ]),
    ];
</script>

<div class="agent-result" aria-live="polite">
    <h3>{parser ? 'Full result' : 'Parser results'}</h3>
    <p class="ua">{record.ua}</p>
    {#if record.sources.length && !parser}<p class="muted">
            Found in: {record.sources.join(', ')}
        </p>{/if}
    <div class="table-wrap">
        <table>
            <thead
                ><tr
                    ><th>Source</th><th>Browser</th><th>Platform</th><th
                        >Device</th
                    ></tr
                ></thead
            >
            <tbody>
                {#each rows as [name, result, score]}
                    <tr>
                        <td>
                            <strong>{name}</strong>
                            {#if score}
                                <br />
                                {#if !score.asserted}
                                    <span class="score">No expected fields</span
                                    >
                                {:else}
                                    <span
                                        class="score"
                                        class:good={score.correct ===
                                            score.asserted}
                                        >{score.correct}/{score.asserted} match</span
                                    >
                                    {#if score.different}<span class="score bad"
                                            >{score.different} different</span
                                        >{/if}
                                    {#if score.missing}<span
                                            class="score incomplete"
                                            >{score.missing} missing</span
                                        >{/if}
                                {/if}
                            {/if}
                        </td>
                        {#each sections as section}
                            {@const actual = result?.[section] || {}}
                            {@const expected = score
                                ? record.expected?.[section] || {}
                                : {}}
                            {@const reported = Object.entries(actual).filter(
                                ([, value]) => value != null && value !== ''
                            )}
                            {@const missing = Object.keys(expected).filter(
                                (key) =>
                                    expected[key] != null &&
                                    (actual[key] == null || actual[key] === '')
                            )}
                            <td>
                                {#each reported as [key, value]}
                                    {@const different =
                                        expected[key] != null &&
                                        expected[key] !== value}
                                    <span class="field" class:different>
                                        <span class="sub">{key}</span>{String(
                                            value
                                        )}
                                        {#if different}<span
                                                class="expected-hint"
                                                >Expected {String(
                                                    expected[key]
                                                )}</span
                                            >{/if}
                                    </span>
                                {/each}
                                {#each missing as key}<span
                                        class="field missing"
                                        >{key} not reported</span
                                    >{/each}
                                {#if !reported.length && !missing.length}<span
                                        class="sub">No value</span
                                    >{/if}
                            </td>
                        {/each}
                    </tr>
                {/each}
            </tbody>
        </table>
    </div>
</div>
