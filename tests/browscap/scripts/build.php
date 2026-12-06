<?php

declare(strict_types = 1);

ini_set('memory_limit', '512M');

$comparisonDir = dirname(__DIR__, 3);
$builder       = getenv('BROWSCAP_BUILDER_CHECKOUT') ?: dirname($comparisonDir, 2) . '/browscap/browscap';
$issueDir      = $builder . '/tests/issues';
if (!is_dir($issueDir)) {
    throw new RuntimeException('Browscap fixtures not found: ' . $issueDir);
}

$tests = [];
$files = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($issueDir));
foreach ($files as $fixture) {
    if (!$fixture->isFile() || $fixture->getExtension() !== 'php') {
        continue;
    }
    if (in_array($fixture->getFilename(), ['issue-000-invalids.php', 'issue-000-invalid-versions.php'], true)) {
        continue;
    }

    foreach (require $fixture->getPathname() as $data) {
        if (empty($data['full']) || empty($data['ua'])) {
            continue;
        }

        $properties = $data['properties'];
        $type       = $properties['Device_Type'] ?? null;
        $isMobile   = match ($type) {
            'Mobile Phone', 'Tablet', 'Mobile Device' => true,
            'Desktop', 'TV Device'                    => false,
            default                                   => null,
        };

        $tests[$data['ua']] = [
            'browser' => [
                'name'    => $properties['Browser'] ?? null,
                'version' => ($properties['Version'] ?? null) === '0.0' ? null : ($properties['Version'] ?? null),
            ],
            'platform' => [
                'name'    => $properties['Platform'] ?? null,
                'version' => ($properties['Platform_Version'] ?? null) === '0.0' ? null : ($properties['Platform_Version'] ?? null),
            ],
            'device' => [
                'name'     => $properties['Device_Name']       ?? null,
                'brand'    => $properties['Device_Brand_Name'] ?? null,
                'type'     => $type,
                'ismobile' => $isMobile,
            ],
        ];
    }
}

echo json_encode(
    ['tests' => $tests, 'version' => 'local-fixtures'],
    \JSON_THROW_ON_ERROR | \JSON_PRETTY_PRINT | \JSON_UNESCAPED_SLASHES | \JSON_UNESCAPED_UNICODE
);
