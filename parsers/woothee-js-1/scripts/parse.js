function secondsSince(start) {
    var elapsed = process.hrtime(start);
    return elapsed[0] + elapsed[1] / 1000000000;
}

var initStart = process.hrtime();
var parser = require('woothee');
// Trigger a parse to force cache loading
parser.parse('Test String');
var initTime = secondsSince(initStart);

var package = require(require('path').dirname(require.resolve('woothee')) +
    '/../package.json');
var version = package.version;

var benchmark = false;
var benchmarkPos = process.argv.indexOf('--benchmark');
if (benchmarkPos >= 0) {
    process.argv.splice(benchmarkPos, 1);
    benchmark = true;
}

var lineReader = require('readline').createInterface({
    input: require('fs').createReadStream(process.argv[2])
});

var output = {
    results: [],
    parse_time: 0,
    init_time: initTime,
    memory_used: 0,
    version: version
};

lineReader.on('line', function(line) {
    if (line === '') {
        return;
    }

    var start = process.hrtime();
    var r = parser.parse(line);
    var end = secondsSince(start);

    output.parse_time += end;

    if (benchmark) {
        return;
    }

    var result = {
        useragent: line,
        parsed: {
            browser: {
                name: r.name ? r.name : null,
                version: r.version ? r.version : null
            },
            platform: {
                name: r.os ? r.os : null,
                version: r.os_version ? r.os_version : null
            },
            device: {
                name: null,
                brand: null,
                type: r.category ? r.category : null,
                ismobile: null
            }
        },
        time: end
    };

    output.results.push(result);
});

lineReader.on('close', function() {
    output.memory_used = process.memoryUsage().heapUsed;
    console.log(JSON.stringify(output, null, 2));
});
