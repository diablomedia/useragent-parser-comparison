<?php

declare(strict_types = 1);

$bootStartedAt = microtime(true);
$comparisonDir = dirname(__DIR__, 3);
$adapterDir    = dirname(__DIR__);
$tag           = getenv('BROWSCAP_DATA_TAG') ?: 'data-6001008.1';
$iniFile       = getenv('BROWSCAP_STANDARD_INI') ?: getenv('BROWSCAP_LEGACY_INI') ?: $comparisonDir . '/data/browscap-release/' . $tag . '/php_browscap.ini';

require $comparisonDir . '/parsers/_shared/BrowscapPhpAdapter.php';

UserAgentParserComparison\Support\BrowscapPhpAdapter::run(
    $argv,
    $adapterDir . '/vendor/autoload.php',
    $iniFile,
    'browscap/browscap-php',
    $bootStartedAt
);
