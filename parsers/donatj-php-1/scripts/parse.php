<?php

declare(strict_types = 1);

$bootStartedAt = microtime(true);
use Composer\InstalledVersions;
use UserAgentParserComparison\Support\ParserRunner;

$comparisonDir = dirname(__DIR__, 3);
require dirname(__DIR__) . '/vendor/autoload.php';
require $comparisonDir . '/parsers/_shared/ParserRunner.php';

ParserRunner::run($argv, static function (): callable {
    return static function (string $agent): array {
        $result = \donatj\UserAgent\parse_user_agent($agent);

        return [
            'browser'  => ['name' => $result['browser'] ?? null, 'version' => $result['version'] ?? null],
            'platform' => ['name' => $result['platform'] ?? null, 'version' => null],
            'device'   => ['name' => null, 'brand' => null, 'type' => null, 'ismobile' => null],
        ];
    };
}, InstalledVersions::getPrettyVersion('donatj/phpuseragentparser') ?? 'unknown', $bootStartedAt);
