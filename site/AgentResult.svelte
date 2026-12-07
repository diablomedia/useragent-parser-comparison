<script>
    import { metadata, fieldScore } from './model.js';
    let { data, record, parser = '' } = $props();

    const sections = ['browser', 'platform', 'device'];
    const parsed = $derived(record.parsers[parser]);
    const comparison = $derived(
        parser ? fieldScore(record.expected, parsed) : null
    );
    const columnGroups = [
        ['Browser', 'browser', ['name', 'version']],
        ['Platform', 'platform', ['name', 'version']],
        ['Device', 'device', ['name', 'brand', 'type', 'ismobile']],
    ];
    const columns = columnGroups.flatMap(([, section, fields]) =>
        fields.map((field) => [section, field])
    );
    const rows = $derived(
        Object.entries(record.parsers)
            .map(([id, result]) => ({
                id,
                name: metadata(data, id).name,
                result,
                score: fieldScore(record.expected, result),
            }))
            .sort(
                (first, second) =>
                    second.score.correct - first.score.correct ||
                    first.score.different - second.score.different ||
                    first.name.localeCompare(second.name)
            )
    );

    function display(value) {
        if (value == null) return '—';
        return value === '' ? '(empty)' : String(value);
    }
</script>

<div class="agent-result" aria-live="polite">
    {#if parser}
        <h3>Full result</h3>
        <p class="ua">{record.ua}</p>
        <div class="comparison-score">
            {#if comparison.asserted}
                <span>{comparison.correct}/{comparison.asserted} match</span>
                {#if comparison.different}<span class="wrong"
                        >{comparison.different} different</span
                    >{/if}
                {#if comparison.missing}<span>{comparison.missing} missing</span
                    >{/if}
            {:else}
                <span>No expected fields</span>
            {/if}
        </div>
        <div class="field-comparison">
            {#each sections as section}
                {@const expected = record.expected?.[section] || {}}
                {@const actual = parsed?.[section] || {}}
                {@const fields = [
                    ...new Set([
                        ...Object.keys(expected),
                        ...Object.keys(actual),
                    ]),
                ].filter((key) => expected[key] != null || actual[key] != null)}
                <div class="comparison-card">
                    <table aria-label={section + ' fields'}>
                        <thead
                            ><tr
                                ><th scope="col">{section}</th><th scope="col"
                                    >Expected</th
                                ><th scope="col">Parsed</th></tr
                            ></thead
                        >
                        <tbody>
                            {#each fields as key}
                                {@const missing =
                                    expected[key] != null &&
                                    (actual[key] == null || actual[key] === '')}
                                {@const wrong =
                                    expected[key] != null &&
                                    !missing &&
                                    actual[key] !== expected[key]}
                                <tr>
                                    <th scope="row">{key}</th>
                                    <td>{display(expected[key])}</td>
                                    <td class:wrong class:missing
                                        >{missing
                                            ? 'Not reported'
                                            : display(actual[key])}</td
                                    >
                                </tr>
                            {:else}
                                <tr><td colspan="3">No values</td></tr>
                            {/each}
                        </tbody>
                    </table>
                </div>
            {/each}
        </div>
    {:else}
        {#if record.sources.length}
            <div class="agent-sources">
                <strong>Found in</strong>
                {#each record.sources as source}
                    <span>{source}</span>
                {/each}
            </div>
        {/if}
        <!-- svelte-ignore a11y_no_noninteractive_tabindex (Allow keyboard scrolling of the result matrix.) -->
        <div
            class="agent-matrix-scroll"
            tabindex="0"
            role="region"
            aria-label="Parser results for this agent"
        >
            <table
                class="agent-matrix"
                aria-label="Every parser’s result for this agent"
            >
                <colgroup><col class="agent-source-column" /></colgroup>
                {#each columnGroups as [, section, fields] (section)}
                    <colgroup span={fields.length}></colgroup>
                {/each}
                <thead>
                    <tr>
                        <th scope="col" rowspan="2">Source</th>
                        {#each columnGroups as [label, , fields] (label)}
                            <th scope="colgroup" colspan={fields.length}
                                >{label}</th
                            >
                        {/each}
                    </tr>
                    <tr>
                        {#each columns as [section, field] (section + '.' + field)}
                            <th scope="col" class="agent-field-label"
                                >{field}</th
                            >
                        {/each}
                    </tr>
                </thead>
                <tbody>
                    <tr class="agent-expected-row">
                        <th scope="row">Expected</th>
                        {#each columns as [section, field] (section + '.' + field)}
                            {@const value = record.expected?.[section]?.[field]}
                            <td class:not-set={value == null}
                                >{value == null
                                    ? 'Not set'
                                    : display(value)}</td
                            >
                        {/each}
                    </tr>
                    {#each rows as { id, name, result, score } (id)}
                        <tr>
                            <th scope="row">
                                <span>{name}</span>
                                <span
                                    class="score"
                                    class:good={score.asserted > 0 &&
                                        score.correct === score.asserted}
                                    class:bad={score.different > 0}
                                >
                                    {#if score.asserted}
                                        {score.correct}/{score.asserted} match{#if score.different}
                                            · {score.different} different{/if}{#if score.missing}
                                            · {score.missing} missing{/if}
                                    {:else}No expected fields{/if}
                                </span>
                            </th>
                            {#each columns as [section, field] (section + '.' + field)}
                                {@const expected =
                                    record.expected?.[section]?.[field]}
                                {@const actual = result?.[section]?.[field]}
                                {@const missing =
                                    actual == null || actual === ''}
                                {@const different =
                                    expected != null &&
                                    !missing &&
                                    actual !== expected}
                                <td
                                    class:different
                                    class:unscored={expected == null}
                                    class:missing={expected != null && missing}
                                >
                                    {#if different}<span aria-hidden="true"
                                            >≠
                                        </span><span class="agent-sr-only"
                                            >Differs:
                                        </span>{/if}
                                    {#if expected != null && missing}
                                        <span aria-hidden="true">—</span><span
                                            class="agent-sr-only"
                                            >Not reported</span
                                        >
                                    {:else if !missing}{display(actual)}{/if}
                                </td>
                            {/each}
                        </tr>
                    {/each}
                </tbody>
            </table>
        </div>
        <p class="agent-matrix-legend">
            <strong>≠ Red</strong> values differ from the expected answer. A dash
            marks an expected field the parser didn’t report. Gray values appear where
            no answer was expected.
        </p>
    {/if}
</div>
