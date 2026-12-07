<?php

declare(strict_types = 1);

$tests     = [];
$directory = new RecursiveDirectoryIterator(__DIR__ . '/../files');
$files     = new RecursiveIteratorIterator($directory);

foreach ($files as $file) {
    if (!$file->isFile() || $file->getExtension() !== 'php') {
        continue;
    }

    foreach (require $file->getPathname() as $agent => $properties) {
        $tests[$agent] = $properties;
    }
}

$realWorld = json_decode(
    file_get_contents(__DIR__ . '/../real-world-2026.json'),
    true,
    512,
    \JSON_THROW_ON_ERROR
);
foreach ($realWorld['cases'] as $case) {
    $agent = $case['ua'];
    if (isset($tests[$agent])) {
        throw new RuntimeException('Duplicate curated user agent: ' . $agent);
    }
    $tests[$agent] = $case['expected'];
}

echo json_encode(
    ['tests' => $tests],
    \JSON_THROW_ON_ERROR | \JSON_PRETTY_PRINT | \JSON_UNESCAPED_SLASHES | \JSON_UNESCAPED_UNICODE
);
