<script>
    import {
        number,
        percent,
        seconds,
        memory,
        microseconds,
        agentRate,
        delta,
    } from './model.js';

    let {
        rows,
        view,
        archive,
        sort,
        direction,
        sortBy,
        select,
        selectedParser,
    } = $props();

    const accuracyColumns = [
        ['version', 'Version'],
        ['browser', 'Browser'],
        ['platform', 'Platform'],
        ['device', 'Device'],
        ['overall', 'Overall'],
        ['coverage', 'Coverage'],
        ['delta', 'Change'],
    ];
    const archiveColumns = [
        ['init', 'Init'],
        ['parse', 'Parse'],
        ['extra', 'Extra'],
        ['rss', 'Reported memory'],
    ];
    const benchmarkColumns = [
        ['version', 'Version'],
        ['init', 'Init'],
        ['parse', 'Parse total'],
        ['parsePerAgent', 'Parse / agent'],
        ['extra', 'Extra'],
        ['wall', 'Wall time'],
        ['cpu', 'CPU time'],
        ['rss', 'Peak RSS'],
        ['reportedMemory', 'Parser memory'],
        ['wallDelta', 'Wall change'],
        ['rssDelta', 'Memory change'],
    ];
    const columns = $derived([
        ['parser', 'Parser'],
        ...(view === 'accuracy'
            ? accuracyColumns
            : archive
              ? archiveColumns
              : benchmarkColumns),
    ]);

    function formatCell(key, row) {
        switch (key) {
            case 'version':
                return { text: row.version ?? '—' };
            case 'browser':
            case 'platform':
            case 'device':
                return { text: percent(row[key]) };
            case 'overall':
                return {
                    text: percent(row.overall),
                    detail: `${number(row.correct)} / ${number(
                        row.scored
                    )} scored`,
                };
            case 'coverage':
                return {
                    text: percent(row.coverage),
                    detail:
                        row.coverageDelta == null
                            ? ''
                            : `Coverage ${
                                  row.coverageDelta > 0 ? '+' : ''
                              }${row.coverageDelta.toFixed(1)} pp`,
                };
            case 'delta':
                return {
                    text: '—',
                    change:
                        !archive && row.delta != null
                            ? delta(row.overall, row.overall - row.delta)
                            : null,
                };
            case 'parsePerAgent':
                return {
                    text: microseconds(row.parsePerAgent),
                    detail: agentRate(row.agentsPerSecond),
                };
            case 'rss':
            case 'reportedMemory':
                return { text: memory(row[key]) };
            case 'wallDelta':
                return {
                    text: '—',
                    change: delta(row.wall, row.oldWall, true, '%'),
                };
            case 'rssDelta':
                return {
                    text: '—',
                    change: delta(row.rss, row.oldRss, true, '%'),
                };
            default:
                return { text: seconds(row[key]) };
        }
    }
</script>

<section class="table-wrap" id="parser-table" aria-label="Parser results">
    <table>
        <thead>
            <tr>
                {#each columns as [key, title]}
                    <th
                        scope="col"
                        aria-sort={sort === key
                            ? direction === 1
                                ? 'ascending'
                                : 'descending'
                            : 'none'}
                    >
                        <button
                            class="table-action"
                            type="button"
                            onclick={() => sortBy(key)}
                        >
                            {title}{sort === key
                                ? direction === 1
                                    ? ' ↑'
                                    : ' ↓'
                                : ''}
                        </button>
                    </th>
                {/each}
            </tr>
        </thead>
        <tbody>
            {#each rows as row (row.id)}
                <tr data-parser={row.id} onclick={() => select(row.id)}>
                    <td>
                        <button
                            class="table-action"
                            type="button"
                            aria-expanded={selectedParser === row.id}
                            onclick={(event) => {
                                event.stopPropagation();
                                select(row.id);
                            }}
                        >
                            <span class="parser-name"
                                >{row.name}{#if row.latest}<span class="badge"
                                        >LATEST</span
                                    >{/if}</span
                            >
                            <span class="parser-id">{row.id}</span>
                        </button>
                    </td>
                    {#each columns.slice(1) as [key]}
                        {@const cell = formatCell(key, row)}
                        <td>
                            {#if cell.change}
                                <span class="delta {cell.change.style}"
                                    >{cell.change.text}</span
                                >
                            {:else}
                                {cell.text}
                                {#if cell.detail}<span class="sub"
                                        >{cell.detail}</span
                                    >{/if}
                            {/if}
                        </td>
                    {/each}
                </tr>
            {/each}
        </tbody>
    </table>
    {#if !rows.length}
        <p class="empty">No parsers match these filters.</p>
    {/if}
</section>
