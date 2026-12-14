import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";
import { parse } from "user-agent-classifier";
import pkg from "user-agent-classifier/package.json" with { type: "json" };

function secondsSince(start) {
	const elapsed = process.hrtime(start);
	return elapsed[0] + elapsed[1] / 1000000000;
}

const initStart = process.hrtime();
// Trigger a parse to warm up
parse("Test String");
const initTime = secondsSince(initStart);

const version = pkg.version;

let benchmark = false;
const args = process.argv.slice(2);
const benchmarkPos = args.indexOf("--benchmark");
if (benchmarkPos >= 0) {
	args.splice(benchmarkPos, 1);
	benchmark = true;
}

const lineReader = createInterface({
	input: createReadStream(args[0]),
});

const output = {
	results: [],
	parse_time: 0,
	init_time: initTime,
	memory_used: 0,
	version: version,
};

lineReader.on("line", (line) => {
	if (line === "") {
		return;
	}

	const start = process.hrtime();
	const r = parse(line);
	const end = secondsSince(start);

	output.parse_time += end;

	if (benchmark) {
		return;
	}

	output.results.push({
		useragent: line,
		parsed: {
			browser: {
				name: r.browser?.name ?? null,
				version: r.browser?.version?.join(".") ?? null,
			},
			platform: {
				name: r.platform?.name ?? null,
				version: r.platform?.version?.join(".") ?? null,
			},
			device: {
				name: null,
				brand: null,
				type: r.is_bot
					? "bot"
					: r.platform?.name === "iPad"
						? "tablet"
						: r.is_mobile
							? "phone"
							: null,
				ismobile: r.is_mobile,
			},
		},
		time: end,
	});
});

lineReader.on("close", () => {
	output.memory_used = process.memoryUsage().heapUsed;
	console.log(JSON.stringify(output, null, 2));
});
