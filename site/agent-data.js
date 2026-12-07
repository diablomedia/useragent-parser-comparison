import { unpackFields } from './model.js';

export function agentData(version) {
    const requests = new Map();

    function load(path) {
        // Keep one promise per resource so rows that share a chunk also share its fetch.
        if (!requests.has(path)) {
            requests.set(
                path,
                fetch(`${path}?v=${encodeURIComponent(version)}`)
                    .then(response => {
                        if (!response.ok)
                            throw new Error(`HTTP ${response.status}`);
                        return response.json();
                    })
                    .catch(error => {
                        requests.delete(path);
                        throw error;
                    })
            );
        }
        return requests.get(path);
    }

    return {
        index: dataset => load(dataset.index),
        async verdicts(dataset, index, parser) {
            const path = `datasets/${dataset.id}/verdicts/${encodeURIComponent(
                parser
            )}.json`;
            const verdicts = await load(path);
            if (
                verdicts.parser !== parser ||
                verdicts.rows.length !== index.agents.length
            ) {
                throw new Error('Parser index does not match dataset');
            }
            return verdicts.rows;
        },
        async record(dataset, index, position) {
            const chunk = String(
                Math.floor(position / index.chunk_size)
            ).padStart(4, '0');
            const rows = await load(`datasets/${dataset.id}/${chunk}.json`);
            const compact = rows[position % index.chunk_size];
            if (!compact || compact[1].length !== index.parsers.length) {
                throw new Error('Dataset index and result chunk differ');
            }
            return {
                ua: index.agents[position],
                sources: index.sources?.[position] || [],
                expected: unpackFields(compact[0], index.fields),
                parsers: Object.fromEntries(
                    index.parsers.map((id, offset) => [
                        id,
                        unpackFields(compact[1][offset], index.fields)
                    ])
                )
            };
        }
    };
}
