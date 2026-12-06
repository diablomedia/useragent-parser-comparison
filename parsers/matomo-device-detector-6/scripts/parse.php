<?php

declare(strict_types = 1);

$bootStartedAt = microtime(true);

use Composer\InstalledVersions;
use DeviceDetector\DeviceDetector;
use UserAgentParserComparison\Support\ParserRunner;

$comparisonDir = dirname(__DIR__, 3);
require dirname(__DIR__) . '/vendor/autoload.php';
require $comparisonDir . '/parsers/_shared/ParserRunner.php';

ParserRunner::run($argv, static function (): callable {
    $detector = new DeviceDetector('');
    $detector->skipBotDetection();

    return static function (string $agent) use ($detector): array {
        $detector->setUserAgent($agent);
        $detector->parse();
        $client = $detector->getClient();
        $os     = $detector->getOs();
        $model  = $detector->getModel();
        $brand  = $detector->getBrandName();
        $type   = $detector->getDeviceName();

        return [
            'browser' => [
                'name'    => $client['name']    ?? null,
                'version' => $client['version'] ?? null,
            ],
            'platform' => [
                'name'    => $os['name']    ?? null,
                'version' => $os['version'] ?? null,
            ],
            'device' => [
                'name'     => $model ?: null,
                'brand'    => $brand ?: null,
                'type'     => $type ?: null,
                'ismobile' => $detector->isMobile(),
            ],
        ];
    };
}, InstalledVersions::getPrettyVersion('matomo/device-detector') ?? 'unknown', $bootStartedAt);
