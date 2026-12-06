<?php

declare(strict_types = 1);

$bootStartedAt = microtime(true);
use Composer\InstalledVersions;
use UAParser\Parser;
use UserAgentParserComparison\Support\ParserRunner;

$comparisonDir = dirname(__DIR__, 3);
require dirname(__DIR__) . '/vendor/autoload.php';
require $comparisonDir . '/parsers/_shared/ParserRunner.php';

ParserRunner::run($argv, static function (): callable {
    $parser = Parser::create();

    return static function (string $agent) use ($parser): array {
        $result         = $parser->parse($agent);
        $browserVersion = $result->ua->toVersion();
        $osVersion      = $result->os->toVersion();

        return [
            'browser' => [
                'name'    => $result->ua->family,
                'version' => $browserVersion === '0' ? null : $browserVersion,
            ],
            'platform' => [
                'name'    => $result->os->family,
                'version' => $osVersion === '0' ? null : $osVersion,
            ],
            'device' => [
                'name'     => $result->device->model,
                'brand'    => $result->device->brand,
                'type'     => null,
                'ismobile' => null,
            ],
        ];
    };
}, InstalledVersions::getPrettyVersion('ua-parser/uap-php') ?? 'unknown', $bootStartedAt);
