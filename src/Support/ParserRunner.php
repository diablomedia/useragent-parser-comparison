<?php

declare(strict_types=1);

namespace UserAgentParserComparison\Support;

use RuntimeException;
use SplFileObject;

final class ParserRunner
{
    /**
     * @param callable(): callable(string): array<string, array<string, mixed>> $initialize
     */
    public static function run(array $arguments, callable $initialize, string $version, ?float $bootStartedAt = null): void
    {
        $filename = $arguments[1] ?? null;
        if (!is_string($filename) || !is_file($filename)) {
            throw new RuntimeException('Pass a readable user-agent file as the first argument');
        }

        $benchmark = in_array('--benchmark', $arguments, true);
        $started = $bootStartedAt ?? microtime(true);
        $parse = $initialize();
        $initTime = microtime(true) - $started;
        $parseTime = 0.0;
        $results = [];

        $file = new SplFileObject($filename);
        while (!$file->eof()) {
            $agent = rtrim($file->fgets(), "\r\n");
            if ($agent === '') {
                continue;
            }

            $started = microtime(true);
            $parsed = $parse($agent);
            $elapsed = microtime(true) - $started;
            $parseTime += $elapsed;

            if (!$benchmark) {
                $results[] = [
                    'useragent' => $agent,
                    'parsed' => $parsed,
                    'time' => $elapsed,
                ];
            }
        }

        echo json_encode([
            'results' => $results,
            'parse_time' => $parseTime,
            'init_time' => $initTime,
            'memory_used' => memory_get_peak_usage(true),
            'version' => $version,
        ], JSON_THROW_ON_ERROR | JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    }
}
