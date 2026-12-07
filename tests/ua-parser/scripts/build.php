<?php

declare(strict_types = 1);
error_reporting(\E_ERROR | \E_WARNING | \E_PARSE);
ini_set('memory_limit', '-1');
ini_set('max_execution_time', '-1');

use Symfony\Component\Yaml\Yaml;

require_once __DIR__ . '/../vendor/autoload.php';

$tests = [];

function processFixture($fixture, &$tests): void
{
    $provider = Yaml::parse(file_get_contents($fixture->getPathname()));

    foreach ($provider['test_cases'] ?? [] as $data) {
        $ua = $data['user_agent_string'] ?? '';
        if ($ua === '') {
            continue;
        }

        $key      = addcslashes($ua, "\n");
        $expected = $tests[$key] ?? [
            'browser'  => ['name' => null, 'version' => null],
            'platform' => ['name' => null, 'version' => null],
            'device'   => ['name' => null, 'brand' => null, 'type' => null, 'ismobile' => null],
        ];

        switch ($fixture->getFilename()) {
            case 'test_device.yaml':
                $expected['device']['name']  = $data['model'] ?? null;
                $expected['device']['brand'] = $data['brand'] ?? null;

                break;
            case 'test_os.yaml':
            case 'additional_os_tests.yaml':
                $expected['platform']['name']    = $data['family'] ?? null;
                $expected['platform']['version'] = ($data['major'] ?? '')
                    . (!empty($data['minor']) ? '.' . $data['minor'] : '');

                break;
            case 'test_ua.yaml':
            case 'firefox_user_agent_strings.yaml':
            case 'opera_mini_user_agent_strings.yaml':
            case 'pgts_browser_list.yaml':
                $major          = $data['major'] ?? '';
                $browserVersion = $major !== ''
                    ? $major . (!empty($data['minor']) ? '.' . $data['minor'] : '')
                    : '';
                $expected['browser']['name']    = $data['family'] ?? null;
                $expected['browser']['version'] = $browserVersion === '0' ? '' : $browserVersion;

                break;
        }

        $tests[$key] = $expected;
    }
}

$finder = new Symfony\Component\Finder\Finder();
$finder->files();
$finder->name('*.yaml');
$finder->ignoreDotFiles(true);
$finder->ignoreVCS(true);
$finder->sortByName();
$finder->ignoreUnreadableDirs();
$uapCore = getenv('UAP_CORE_FIXTURES') ?: __DIR__ . '/../node_modules/uap-core';
$finder->in($uapCore . '/tests');
// Supplemental files in tests_resources dir
$finder->in($uapCore . '/test_resources');

foreach ($finder as $fixture) {
    /** @var Symfony\Component\Finder\SplFileInfo $fixture */
    if (!$fixture->isFile() || $fixture->getExtension() !== 'yaml') {
        continue;
    }

    if ($fixture->getFilename() === 'pgts_browser_list-orig.yaml') {
        continue;
    }

    processFixture($fixture, $tests);
}

echo (new JsonClass\Json())->encode([
    'tests'   => $tests,
    'version' => substr(hash_file('sha512', $uapCore . '/regexes.yaml'), 0, 7),
], \JSON_PRETTY_PRINT | \JSON_UNESCAPED_SLASHES | \JSON_UNESCAPED_UNICODE);
