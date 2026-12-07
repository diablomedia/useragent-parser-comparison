<script>
    import { onMount } from 'svelte';
    import AgentResult from './AgentResult.svelte';
    import { expectedName, metadata, number, unpackFields } from './model.js';

    export let data;
    export let resources;
    export let datasetId;
    export let setDataset;
    export let inspector = false;
    export let parser = '';

    const datasets = data.datasets || [];
    const statuses = ['Exact', 'Different', 'Partial', 'No data', 'Unscored'];
    const statusOptions = [1, 2, 3, 0, 4, -1];
    const sections = ['browser', 'platform', 'device'];
    const pageSize = 15;
    let ready = false;
    let status = 1;
    let field = '';
    let search = '';
    let page = 0;
    let selected = null;
    let index;
    let verdicts;
    let indexError = '';
    let verdictError = '';
    let indexRequest = 0;
    let verdictRequest = 0;

    onMount(() => {
        ready = true;
        return () => {
            indexRequest++;
            verdictRequest++;
        };
    });

    $: dataset = datasets.find((item) => item.id === datasetId);
    $: if (ready) loadIndex(dataset);
    $: parserOptions = (index?.parsers || [])
        .map((id) => ({ id, name: metadata(data, id).name }))
        .sort((first, second) => first.name.localeCompare(second.name));
    $: if (
        parserOptions.length &&
        !parserOptions.some((option) => option.id === parser)
    ) {
        parser = index.parsers.includes('browscap-php-diablomedia')
            ? 'browscap-php-diablomedia'
            : parserOptions[0].id;
    }
    $: if (inspector && ready) loadVerdicts(dataset, index, parser);
    $: counts = countResults(verdicts);
    $: matches = filterAgents(
        index,
        inspector,
        verdicts,
        status,
        field,
        search
    );
    $: pages = Math.max(1, Math.ceil(matches.length / pageSize));
    $: visible = matches.slice(page * pageSize, (page + 1) * pageSize);

    async function loadIndex(currentDataset) {
        const request = ++indexRequest;
        index = null;
        indexError = '';
        field = '';
        search = '';
        resetPage();
        if (!currentDataset) return;
        try {
            const result = await resources.index(currentDataset);
            if (request === indexRequest) index = result;
        } catch (error) {
            if (request === indexRequest)
                indexError = `Could not load dataset: ${error.message}`;
        }
    }

    async function loadVerdicts(currentDataset, currentIndex, currentParser) {
        const request = ++verdictRequest;
        verdicts = null;
        verdictError = '';
        resetPage();
        if (!currentIndex || !currentIndex.parsers.includes(currentParser))
            return;
        try {
            const result = await resources.verdicts(
                currentDataset,
                currentIndex,
                currentParser
            );
            if (request === verdictRequest) verdicts = result;
        } catch (error) {
            if (request === verdictRequest)
                verdictError = `Could not load parser index: ${error.message}`;
        }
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

    function fieldList(mask, names) {
        return names.filter((_, position) => mask & (1 << position));
    }

    function fieldValue(result, path) {
        const [section, key] = path.split('.');
        const value = result?.[section]?.[key];
        return value === '' ? '(empty)' : String(value ?? '—');
    }
</script>

<section class:parser-inspector={inspector} class:agent-explorer={!inspector}>
    {#if inspector}
        <div class="inspector-heading">
            <div>
                <h2>Inspect a parser</h2>
                <p>
                    Find user agents whose reported values differ from this
                    suite’s expected answers.
                </p>
            </div>
            <span class="inspector-note"
                >Missing results are tracked separately</span
            >
        </div>
    {:else}
        <h2>Compare individual agents</h2>
        <p>
            Choose a test dataset to compare expected results and see how many
            parsers match every stated field. Open a row for the full parser
            results.
        </p>
    {/if}

    <div class="controls" class:inspector-controls={inspector}>
        {#if inspector}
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
        {/if}
        <div class="control">
            <label for={inspector ? 'inspect-dataset' : 'dataset'}
                >Test dataset</label
            >
            <select
                id={inspector ? 'inspect-dataset' : 'dataset'}
                value={datasetId}
                on:change={(event) => setDataset(event.currentTarget.value)}
            >
                <option value="">Choose a dataset…</option>
                {#each datasets as item}<option value={item.id}
                        >{item.label} ({number(item.agents)})</option
                    >{/each}
            </select>
        </div>
        {#if inspector}
            <div class="control">
                <label for="inspect-field">Field</label>
                <select
                    id="inspect-field"
                    bind:value={field}
                    on:change={() => resetPage()}
                    disabled={!index}
                >
                    <option value="">All fields</option>
                    {#each index?.fields || [] as path}<option value={path}
                            >{path}</option
                        >{/each}
                </select>
            </div>
        {/if}
        <div class="control search">
            <label for="agent-search">Find an agent</label>
            <input
                id="agent-search"
                type="search"
                placeholder="Search user-agent strings…"
                bind:value={search}
                on:input={() => resetPage()}
                disabled={!index}
            />
        </div>
    </div>

    {#if inspector && dataset && dataset.id !== 'curated'}
        <p class="inspector-caveat">
            These expected answers come from the selected parser project and may
            favor its own parser.
        </p>
    {/if}
    {#if inspector}
        <div class="inspector-statuses" aria-label="Result status">
            {#each statusOptions as code}
                <button
                    type="button"
                    class="inspect-status"
                    class:active={status === code}
                    class:different={code === 1}
                    aria-pressed={status === code}
                    on:click={() => {
                        status = code;
                        resetPage();
                    }}
                >
                    <span>{statuses[code] || 'All agents'}</span>
                    <strong
                        >{number(
                            code < 0 ? verdicts?.length || 0 : counts[code]
                        )}</strong
                    >
                </button>
            {/each}
        </div>
    {/if}

    <p class="agent-status" aria-live="polite">
        {#if !dataset}Select a dataset to browse its agents.
        {:else if indexError || verdictError}{indexError || verdictError}
        {:else if !index}Loading agent index…
        {:else if inspector && !verdicts}Loading parser results…
        {:else}{number(matches.length)} matching agent{matches.length === 1
                ? ''
                : 's'} of {number(index.agents.length)}
        {/if}
    </p>

    {#if index && (!inspector || verdicts)}
        <div class="agent-list">
            <div class="agent-list-scroll">
                <table class={inspector ? 'inspect-table' : 'agent-list-table'}>
                    <thead>
                        <tr>
                            <th>User agent</th>
                            {#if inspector}<th>Result</th><th
                                    >Expected → parsed</th
                                >
                            {:else}<th>Expected browser</th><th
                                    >Expected platform</th
                                ><th>Expected device</th><th>Agreement</th>{/if}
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
                                    <button
                                        type="button"
                                        aria-expanded={selected === position}
                                        on:click={() => {
                                            selected =
                                                selected === position
                                                    ? null
                                                    : position;
                                        }}
                                    >
                                        <span class="agent-ua-text"
                                            >{index.agents[position]}</span
                                        ><span
                                            class="agent-chevron"
                                            aria-hidden="true">▾</span
                                        >
                                    </button>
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
                                        {#if code === 0}<span
                                                class="inspect-correct"
                                                >All expected fields match</span
                                            >
                                        {:else if code === 4}<span class="sub"
                                                >No expected fields to compare</span
                                            >
                                        {:else if code === 3}<span class="sub"
                                                >No expected fields reported</span
                                            >
                                        {:else}
                                            {#if wrong}
                                                {#await resources.record(dataset, index, position)}
                                                    <span class="sub"
                                                        >Loading values…</span
                                                    >
                                                {:then record}
                                                    {#each fieldList(wrong, index.fields) as path}
                                                        <span
                                                            class="inspect-diff"
                                                            ><strong
                                                                >{path}</strong
                                                            ><span
                                                                >{fieldValue(
                                                                    record.expected,
                                                                    path
                                                                )}
                                                                <b
                                                                    aria-label="became"
                                                                    >→</b
                                                                >
                                                                {fieldValue(
                                                                    record
                                                                        .parsers[
                                                                        parser
                                                                    ],
                                                                    path
                                                                )}</span
                                                            ></span
                                                        >
                                                    {/each}
                                                {:catch error}
                                                    <span class="sub"
                                                        >Could not load result: {error.message}</span
                                                    >
                                                {/await}
                                            {/if}
                                            {#each fieldList(missing, index.fields) as path}<span
                                                    class="inspect-missing"
                                                    >{path} not reported</span
                                                >{/each}
                                        {/if}
                                    </td>
                                {:else}
                                    {@const expected = unpackFields(
                                        index.rows[position][0],
                                        index.fields
                                    )}
                                    {@const agreement = index.rows[position][1]}
                                    {#each sections as section}
                                        {@const name = expectedName(
                                            expected?.[section]
                                        )}
                                        <td>
                                            {#if name}<strong>{name}</strong
                                                >{#if expected[section].version}<span
                                                        class="sub"
                                                        >{expected[section]
                                                            .version}</span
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
                                            <strong>{exact} exact</strong
                                            >{#if different}<span
                                                    class="agreement-different-label"
                                                    >{different} differ</span
                                                >{/if}
                                            <span
                                                class="agreement-track"
                                                aria-hidden="true"
                                            >
                                                <span
                                                    class="agreement-exact"
                                                    style="width:{(100 *
                                                        exact) /
                                                        index.parsers.length}%"
                                                />
                                                <span
                                                    class="agreement-partial"
                                                    style="width:{(100 *
                                                        partial) /
                                                        index.parsers.length}%"
                                                />
                                                <span
                                                    class="agreement-different"
                                                    style="width:{(100 *
                                                        different) /
                                                        index.parsers.length}%"
                                                />
                                            </span>
                                            <span class="sub"
                                                >{partial} partial · {absent} no
                                                data</span
                                            >
                                        {:else}<span class="sub"
                                                >No expected fields</span
                                            >{/if}
                                    </td>
                                {/if}
                            </tr>
                            {#if selected === position}
                                <tr class="agent-detail-row"
                                    ><td colspan={inspector ? 3 : 5}>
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
                                                parser={inspector ? parser : ''}
                                            />
                                        {:catch error}
                                            <p
                                                class="agent-result"
                                                aria-live="polite"
                                            >
                                                Could not load parser results: {error.message}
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

    <div class="agent-pagination">
        <button
            type="button"
            disabled={page === 0}
            on:click={() => resetPage(page - 1)}>Previous</button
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
            on:click={() => resetPage(page + 1)}>Next</button
        >
    </div>
</section>
