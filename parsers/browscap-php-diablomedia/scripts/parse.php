<?php

declare(strict_types = 1);

$bootStartedAt = microtime(true);
$comparisonDir = dirname(__DIR__, 3);
$adapterDir    = dirname(__DIR__);
$tag           = getenv('BROWSCAP_DATA_TAG') ?: 'data-6001008.1';
$iniFile       = getenv('BROWSCAP_COMPACT_FULL_INI') ?: $comparisonDir . '/data/browscap-release/' . $tag . '/compact_full_php_browscap.ini';

require $comparisonDir . '/parsers/_shared/BrowscapPhpAdapter.php';

UserAgentParserComparison\Support\BrowscapPhpAdapter::run(
    $argv,
    $adapterDir . '/vendor/autoload.php',
    $iniFile,
    'diablomedia/browscap-php',
    $bootStartedAt
);
