<?php

declare(strict_types = 1);

namespace UserAgentParserComparison\Support;

use BrowscapPHP\Browscap;
use BrowscapPHP\BrowscapUpdater;
use Composer\InstalledVersions;
use MatthiasMullie\Scrapbook\Adapters\MemoryStore;
use MatthiasMullie\Scrapbook\Psr16\SimpleCache;
use Psr\Log\NullLogger;

final class BrowscapPhpAdapter
{
    /** @param array<int, string> $arguments */
    public static function run(
        array $arguments,
        string $autoloadFile,
        string $iniFile,
        string $packageName,
        float $bootStartedAt,
    ): void {
        $memoryLimit = getenv('BROWSCAP_PHP_MEMORY_LIMIT');
        if (ini_set('memory_limit', $memoryLimit !== false && $memoryLimit !== '' ? $memoryLimit : '2G') === false) {
            throw new \RuntimeException('Could not set parser memory limit');
        }

        if (!is_file($autoloadFile)) {
            throw new \RuntimeException('Install parser dependencies first: ' . $autoloadFile);
        }
        if (!is_file($iniFile)) {
            throw new \RuntimeException('Prepare the matching browscap data release first: ' . $iniFile);
        }

        require $autoloadFile;
        require_once __DIR__ . '/ParserRunner.php';

        ParserRunner::run($arguments, static function () use ($iniFile): callable {
            $cache  = new SimpleCache(new MemoryStore());
            $logger = new NullLogger();
            (new BrowscapUpdater($cache, $logger))->convertFile($iniFile);
            $parser = new Browscap($cache, $logger);

            return static function (string $agent) use ($parser): array {
                $result = $parser->getBrowser($agent);

                return [
                    'browser' => [
                        'name'    => $result->browser,
                        'version' => $result->version === '0.0' ? null : $result->version,
                    ],
                    'platform' => [
                        'name'    => $result->platform,
                        'version' => in_array($result->platform_version, ['unknown', '0.0'], true)
                            ? null
                            : $result->platform_version,
                    ],
                    'device' => [
                        'name'     => $result->device_name,
                        'brand'    => $result->device_brand_name,
                        'type'     => $result->device_type,
                        'ismobile' => $result->ismobiledevice,
                    ],
                ];
            };
        }, InstalledVersions::getPrettyVersion($packageName) ?? 'unknown', $bootStartedAt);
    }
}
