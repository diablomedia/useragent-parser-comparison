<script>
    import { untrack } from 'svelte';
    import AgentResult from './AgentResult.svelte';
    import {
        expectedName,
        metadata,
        number,
        percent,
        unpackFields,
    } from './model.js';

    let {
        data,
        resources,
        datasetId,
        setDataset,
        inspector = false,
        parser = $bindable(''),
    } = $props();

    const datasets = $derived(data.datasets || []);
    const statuses = ['Exact', 'Different', 'Partial', 'No data', 'Unscored'];
    const statusOptions = [1, 2, 3, 0, 4, -1];
    const sections = ['browser', 'platform', 'device'];
    const pageSize = 15;
    const agreementSegments = [
        ['exact', 'All fields match', 0],
        ['partial', 'Partial', 2],
        ['different', 'Different', 1],
        ['absent', 'No data', 3],
    ];
    let status = $state(1);
    let field = $state('');
    let search = $state('');
    let page = $state(0);
    let selected = $state(null);
    let loadedIndex = $state.raw(null);
    let loadedVerdicts = $state.raw(null);
    let indexError = $state('');
    let verdictError = $state('');
    const dataset = $derived(datasets.find((item) => item.id === datasetId));
    const index = $derived(
        loadedIndex?.suite === datasetId ? loadedIndex : null
    );
    const verdicts = $derived(
        loadedVerdicts &&
            loadedVerdicts.index === index &&
            loadedVerdicts.parser === parser
            ? loadedVerdicts.rows
            : null
    );
    const parserOptions = $derived(
        (index?.parsers || [])
            .map((id) => ({ id, name: metadata(data, id).name }))
            .sort((first, second) => first.name.localeCompare(second.name))
    );

    $effect(() => {
        const currentDataset = dataset;
        const currentResources = resources;
        let active = true;
        loadedIndex = null;
        indexError = '';
        field = '';
        search = '';
        resetPage();
        if (currentDataset) {
            currentResources.index(currentDataset).then(
                (result) => {
                    if (active) loadedIndex = result;
                },
                (error) => {
                    if (active)
                        indexError = `Could not load dataset: ${error.message}`;
                }
            );
        }
        return () => {
            active = false;
        };
    });

    $effect(() => {
        if (!inspector || !parserOptions.length) return;
        const selectedParser = untrack(() => parser);
        if (!parserOptions.some((option) => option.id === selectedParser)) {
            parser = parserOptions[0].id;
        }
    });

    $effect(() => {
        if (!inspector) return;
        const currentIndex = index;
        const currentParser = parser;
        const currentDataset = dataset;
        const currentResources = resources;
        let active = true;
        loadedVerdicts = null;
        verdictError = '';
        resetPage();
        if (currentIndex && currentIndex.parsers.includes(currentParser)) {
            currentResources
                .verdicts(currentDataset, currentIndex, currentParser)
                .then(
                    (rows) => {
                        if (active)
                            loadedVerdicts = {
                                index: currentIndex,
                                parser: currentParser,
                                rows,
                            };
                    },
                    (error) => {
                        if (active)
                            verdictError = `Could not load parser index: ${error.message}`;
                    }
                );
        }
        return () => {
            active = false;
        };
    });
    const counts = $derived(countResults(verdicts));
    const matches = $derived(
        filterAgents(index, inspector, verdicts, status, field, search)
    );
    const pages = $derived(Math.max(1, Math.ceil(matches.length / pageSize)));
    const visible = $derived(
        matches.slice(page * pageSize, (page + 1) * pageSize)
    );

    const parserInfo = $derived(metadata(data, parser));
    const fieldStats = $derived(summarizeFields(index?.fields || [], verdicts));

    function summarizeFields(fields, results) {
        if (!results) return [];
        const summary = fields.map((name, position) => ({
            name,
            mask: 1 << position,
            wrong: 0,
            missing: 0,
        }));
        for (const [, wrong, missing] of results) {
            for (const field of summary) {
                if (wrong & field.mask) field.wrong++;
                if (missing & field.mask) field.missing++;
            }
        }
        return summary;
    }

    function pickField(name) {
        field = field === name ? '' : name;
        // Show both wrong values and missing fields for the selected field.
        status = -1;
        resetPage();
    }

    function resetPage(next = 0) {
        page = next;
        selected = null;
    }

    function countResults(rows) {
        const totals = [0, 0, 0, 0, 0];
        for (const [code] of rows || []) totals[code]++;
        return totals;
    }

    function filterAgents(currentIndex, inspect, results, code, path, query) {
        if (!currentIndex || (inspect && !results)) return [];
        const term = query.trim().toLowerCase();
        const fieldPosition = currentIndex.fields.indexOf(path);
        const positions = [];
        currentIndex.agents.forEach((ua, position) => {
            if (term && !ua.toLowerCase().includes(term)) return;
            if (inspect) {
                const [result, wrong, missing] = results[position];
                if (code >= 0 && result !== code) return;
                if (
                    fieldPosition >= 0 &&
                    !((wrong | missing) & (1 << fieldPosition))
                )
                    return;
            }
            positions.push(position);
        });
        return positions;
    }

    function countFields(mask, fields) {
        return fields.reduce(
            (total, _, position) =>
                total + Number(Boolean(mask & (1 << position))),
            0
        );
    }
</script>

{#snippet agentSearch()}
    <div class="control search">
        <label for="agent-search">Find an agent</label>
        <input
            id="agent-search"
            type="search"
            placeholder="Search user-agent strings…"
            bind:value={search}
            oninput={() => resetPage()}
            disabled={!index}
        />
    </div>
{/snippet}

<section
    class:parser-inspector={inspector}
    class:agent-explorer={!inspector}
    aria-labelledby={inspector ? undefined : 'compare-agents-title'}
>
    {#if !inspector}
        <header class="agent-explorer-header">
            <div>
                {#if dataset}
                    <p class="eyebrow agent-dataset">
                        {dataset.label} · {number(dataset.agents)} agents
                    </p>
                {/if}
                <h2 id="compare-agents-title">Compare individual agents</h2>
                <p>
                    Open an agent to see every parser’s answer next to the
                    expected values.
                </p>
            </div>
            {@render agentSearch()}
        </header>
        {#if index}
            <div class="agreement-legend" aria-label="Agreement legend">
                <span
                    >Bar shows how the {number(index.parsers.length)} parsers did
                    on each agent</span
                >
                {#each agreementSegments as [type, label] (type)}
                    <span
                        ><i class="agreement-{type}" aria-hidden="true"
                        ></i>{label}</span
                    >
                {/each}
            </div>
        {/if}
    {:else}
        <div class="controls inspector-controls">
            <div class="control">
                <label for="inspect-parser">Parser</label>
                <select
                    id="inspect-parser"
                    bind:value={parser}
                    disabled={!index}
                >
                    {#each parserOptions as option}<option value={option.id}
                            >{option.name}</option
                        >{/each}
                </select>
            </div>
            <div class="control">
                <label for="inspect-dataset">Test dataset</label>
                <select
                    id="inspect-dataset"
                    value={datasetId}
                    onchange={(event) => setDataset(event.currentTarget.value)}
                >
                    {#each datasets as item}<option value={item.id}
                            >{item.label} ({number(item.agents)})</option
                        >{/each}
                </select>
            </div>
            <div class="control">
                <label for="inspect-field">Field</label>
                <select
                    id="inspect-field"
                    bind:value={field}
                    onchange={() => resetPage()}
                    disabled={!index}
                >
                    <option value="">All fields</option>
                    {#each index?.fields || [] as path}<option value={path}
                            >{path}</option
                        >{/each}
                </select>
            </div>
            {@render agentSearch()}
        </div>
    {/if}

    {#if inspector && dataset && dataset.id !== 'curated'}
        <p class="inspector-caveat">
            These expected answers come from the selected parser project and may
            favor its own parser.
        </p>
    {/if}
    {#if inspector && verdicts && verdicts.length}
        <div class="inspector-summary">
            <section class="inspector-card" aria-label="Parser summary">
                <div class="inspector-summary-heading">
                    <div>
                        <h2>{parserInfo.name}</h2>
                        <p>
                            {parser} · {parserInfo.language} · {dataset.label}
                        </p>
                    </div>
                    <div class="match-rate">
                        <strong
                            >{percent(
                                (100 * counts[0]) / verdicts.length
                            )}</strong
                        >
                        <span
                            >of {number(verdicts.length)} agents fully match</span
                        >
                    </div>
                </div>
                <div
                    class="verdict-track"
                    role="img"
                    aria-label={statuses
                        .map(
                            (label, code) =>
                                number(counts[code]) + ' ' + label.toLowerCase()
                        )
                        .join(', ')}
                >
                    {#each counts as count, code}
                        {#if count}<span
                                data-verdict={code}
                                style:width={(100 * count) / verdicts.length +
                                    '%'}
                            ></span>{/if}
                    {/each}
                </div>
                <div
                    class="inspector-statuses"
                    role="group"
                    aria-label="Filter by result"
                >
                    {#each statusOptions as code}
                        <button
                            type="button"
                            class="inspect-status"
                            data-verdict={code}
                            aria-pressed={status === code}
                            onclick={() => {
                                status = code;
                                resetPage();
                            }}
                        >
                            <span class="verdict-swatch" aria-hidden="true"
                            ></span>
                            <span>{statuses[code] || 'All agents'}</span>
                            <strong
                                >{number(
                                    code < 0 ? verdicts.length : counts[code]
                                )}</strong
                            >
                        </button>
                    {/each}
                </div>
            </section>
            <section
                class="inspector-card field-summary"
                aria-labelledby="field-summary-title"
            >
                <h3 id="field-summary-title">Where it misses</h3>
                <p class="field-legend">
                    <span class="field-wrong">Wrong value</span><span
                        class="field-missing">Not reported</span
                    >
                </p>
                {#each fieldStats as item (item.name)}
                    <button
                        type="button"
                        class="field-stat"
                        aria-pressed={field === item.name}
                        onclick={() => pickField(item.name)}
                    >
                        <span>{item.name}</span>
                        <span class="field-track" aria-hidden="true">
                            <span
                                class="field-wrong"
                                style:width={(100 * item.wrong) /
                                    verdicts.length +
                                    '%'}
                            ></span>
                            <span
                                class="field-missing"
                                style:width={(100 * item.missing) /
                                    verdicts.length +
                                    '%'}
                            ></span>
                        </span>
                        <small
                            >{item.wrong || item.missing
                                ? [
                                      item.wrong
                                          ? number(item.wrong) + ' wrong'
                                          : '',
                                      item.missing
                                          ? number(item.missing) + ' missing'
                                          : '',
                                  ]
                                      .filter(Boolean)
                                      .join(' · ')
                                : 'None'}</small
                        >
                    </button>
                {/each}
            </section>
        </div>
    {/if}

    <section class="matching-agents" aria-label="Matching agents">
        {#if inspector || !index || indexError || !matches.length}
            <p class="agent-status" aria-live="polite">
                {#if !dataset}Select a dataset to browse its agents.
                {:else if indexError || verdictError}{indexError ||
                        verdictError}
                {:else if !index}Loading agent index…
                {:else if inspector && !verdicts}Loading parser results…
                {:else if !inspector && !matches.length}No agents match this
                    search.
                {:else}{number(matches.length)} matching agent{matches.length ===
                    1
                        ? ''
                        : 's'} of {number(index.agents.length)}
                {/if}
                {#if inspector && verdicts}<small
                        >Missing fields are counted separately from wrong values</small
                    >{/if}
            </p>
        {/if}

        {#if index && (!inspector || verdicts) && (inspector || visible.length)}
            <div class="agent-list">
                <div class="agent-list-scroll">
                    <table
                        class={inspector ? 'inspect-table' : 'agent-list-table'}
                        aria-label={inspector
                            ? undefined
                            : 'Agents in ' + dataset.label}
                    >
                        <thead>
                            <tr>
                                <th>User agent</th>
                                {#if inspector}<th>Result</th><th
                                        >Field summary</th
                                    >
                                {:else}<th>Expected browser</th><th
                                        >Expected platform</th
                                    ><th>Expected device</th><th>Agreement</th>
                                {/if}
                                <th class="agent-expand-cell"
                                    ><span class="agent-sr-only"
                                        >Parser results</span
                                    ></th
                                >
                            </tr>
                        </thead>
                        <tbody>
                            {#each visible as position (position)}
                                <tr
                                    class="agent-summary-row"
                                    class:selected={selected === position}
                                    class:inspect-row={inspector}
                                >
                                    <td class="agent-ua-cell">
                                        <span class="agent-ua-text"
                                            >{index.agents[position]}</span
                                        >
                                    </td>
                                    {#if inspector}
                                        {@const [code, wrong, missing] =
                                            verdicts[position]}
                                        <td
                                            ><span
                                                class="inspect-result inspect-result-{code}"
                                                >{statuses[code]}</span
                                            ></td
                                        >
                                        <td>
                                            <div class="inspect-field-summary">
                                                {#if wrong}<strong
                                                        >{countFields(
                                                            wrong,
                                                            index.fields
                                                        )} different</strong
                                                    >{/if}
                                                {#if missing}<span
                                                        >{countFields(
                                                            missing,
                                                            index.fields
                                                        )} missing</span
                                                    >{/if}
                                                {#if !wrong && !missing}
                                                    <span
                                                        >{code === 4
                                                            ? 'No expected fields'
                                                            : '—'}</span
                                                    >
                                                {/if}
                                            </div>
                                        </td>
                                    {:else}
                                        {@const expected = unpackFields(
                                            index.rows[position][0],
                                            index.fields
                                        )}
                                        {@const agreement =
                                            index.rows[position][1]}
                                        {#each sections as section}
                                            {@const name = expectedName(
                                                expected?.[section]
                                            )}
                                            {@const info =
                                                section === 'device' &&
                                                expected.device.name
                                                    ? [
                                                          expected.device.brand,
                                                          expected.device.type,
                                                      ]
                                                          .filter(Boolean)
                                                          .join(' · ')
                                                    : expected?.[section]
                                                          ?.version}
                                            <td>
                                                {#if name}<strong>{name}</strong
                                                    >{#if info}<span class="sub"
                                                            >{info}</span
                                                        >{/if}
                                                {:else}<span class="sub">—</span
                                                    >{/if}
                                            </td>
                                        {/each}
                                        <td class="agreement-cell">
                                            {#if agreement}
                                                {@const [
                                                    exact,
                                                    different,
                                                    partial,
                                                    absent,
                                                ] = agreement}
                                                <div class="agreement-summary">
                                                    <strong
                                                        >{exact} exact</strong
                                                    >
                                                    {#if different}<span
                                                            class="agreement-different-label"
                                                            >{different} differ</span
                                                        >{/if}
                                                </div>
                                                <span
                                                    class="agreement-track"
                                                    aria-hidden="true"
                                                >
                                                    {#each agreementSegments as [type, , offset] (type)}
                                                        {#if agreement[offset]}
                                                            <span
                                                                class="agreement-{type}"
                                                                style:flex-grow={agreement[
                                                                    offset
                                                                ]}
                                                            ></span>
                                                        {/if}
                                                    {/each}
                                                </span>
                                                <span class="sub"
                                                    >{partial} partial · {absent}
                                                    no data</span
                                                >
                                            {:else}<span class="sub"
                                                    >No expected fields</span
                                                >{/if}
                                        </td>
                                    {/if}
                                    <td class="agent-expand-cell">
                                        <button
                                            type="button"
                                            class="agent-expand"
                                            aria-expanded={selected ===
                                                position}
                                            aria-label={(selected === position
                                                ? 'Hide'
                                                : 'Show') +
                                                ' parser results for ' +
                                                index.agents[position]}
                                            onclick={() => {
                                                selected =
                                                    selected === position
                                                        ? null
                                                        : position;
                                            }}
                                        >
                                            <svg
                                                width="16"
                                                height="16"
                                                viewBox="0 0 24 24"
                                                fill="none"
                                                stroke="currentColor"
                                                stroke-width="2.5"
                                                stroke-linecap="round"
                                                stroke-linejoin="round"
                                                aria-hidden="true"
                                            >
                                                <path d="m6 9 6 6 6-6" />
                                            </svg>
                                        </button>
                                    </td>
                                </tr>
                                {#if selected === position}
                                    <tr class="agent-detail-row"
                                        ><td colspan={inspector ? 4 : 6}>
                                            {#await resources.record(dataset, index, position)}
                                                <p
                                                    class="agent-result"
                                                    aria-live="polite"
                                                >
                                                    Loading parser results…
                                                </p>
                                            {:then record}
                                                <AgentResult
                                                    {data}
                                                    {record}
                                                    parser={inspector
                                                        ? parser
                                                        : ''}
                                                />
                                            {:catch error}
                                                <p
                                                    class="agent-result"
                                                    aria-live="polite"
                                                >
                                                    Could not load parser
                                                    results: {error.message}
                                                </p>
                                            {/await}
                                        </td></tr
                                    >
                                {/if}
                            {/each}
                        </tbody>
                    </table>
                </div>
            </div>
        {/if}

        {#if inspector}
            <div class="agent-pagination">
                <button
                    type="button"
                    disabled={page === 0}
                    onclick={() => resetPage(page - 1)}>Previous</button
                >
                <span
                    >{matches.length
                        ? `Page ${page + 1} of ${pages}`
                        : index && (!inspector || verdicts)
                          ? 'No matching agents'
                          : ''}</span
                >
                <button
                    type="button"
                    disabled={page >= pages - 1}
                    onclick={() => resetPage(page + 1)}>Next</button
                >
            </div>
        {:else if matches.length}
            <div class="agent-pagination explorer-pagination">
                <span aria-live="polite">
                    Showing {number(page * pageSize + 1)}–{number(
                        page * pageSize + visible.length
                    )} of {number(matches.length)}
                    {search.trim() ? 'matching agents' : 'agents'}
                </span>
                <div>
                    <button
                        type="button"
                        disabled={page === 0}
                        onclick={() => resetPage(page - 1)}>Previous</button
                    >
                    <button
                        type="button"
                        disabled={page >= pages - 1}
                        onclick={() => resetPage(page + 1)}>Next</button
                    >
                </div>
            </div>
        {/if}
    </section>
</section>
