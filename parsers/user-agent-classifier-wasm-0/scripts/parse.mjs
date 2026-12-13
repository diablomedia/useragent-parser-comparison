import { createReadStream, readFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { init } from "user-agent-classifier-wasm";

function secondsSince(start) {
	const elapsed = process.hrtime(start);
	return elapsed[0] + elapsed[1] / 1000000000;
}

const initStart = process.hrtime();
const wasmPath = new URL(
	import.meta.resolve("user-agent-classifier-wasm/wasm_pkg.wasm"),
);
const parse = await init(readFileSync(wasmPath));
// Trigger a parse to warm up
parse("Test String");
const initTime = secondsSince(initStart);

const pkg = JSON.parse(
	readFileSync(new URL("../package.json", wasmPath), "utf8"),
);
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

function formatVersion(ver) {
	return ver ? ver.join(".") : null;
}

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
				name: r.browser ? r.browser.name : null,
				version: r.browser ? formatVersion(r.browser.version) : null,
			},
			platform: {
				name: r.platform ? r.platform.name : null,
				version: r.platform ? formatVersion(r.platform.version) : null,
			},
			device: {
				name: null,
				brand: null,
				type: r.is_bot ? "bot" : null,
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
