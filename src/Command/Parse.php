<?php

declare(strict_types = 1);

namespace UserAgentParserComparison\Command;

use function Safe\fclose;
use function Safe\file_put_contents;
use function Safe\fopen;
use function Safe\fputcsv;
use function Safe\json_encode;
use function Safe\mkdir;
use function Safe\rewind;
use function Safe\stream_get_contents;

use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Helper\QuestionHelper;
use Symfony\Component\Console\Helper\Table;
use Symfony\Component\Console\Helper\TableCell;
use Symfony\Component\Console\Helper\TableSeparator;
use Symfony\Component\Console\Input\InputArgument;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Input\InputOption;
use Symfony\Component\Console\Output\OutputInterface;
use Symfony\Component\Console\Question\ChoiceQuestion;

final class Parse extends Command
{
    /**
     * @var string
     */
    private $runDir = __DIR__ . '/../../data/test-runs';

    private function getQuestionHelper(): QuestionHelper
    {
        $helper = $this->getHelper('question');
        if (!$helper instanceof QuestionHelper) {
            throw new \LogicException('Question helper is unavailable');
        }

        return $helper;
    }

    protected function configure(): void
    {
        $this->setName('parse')
            ->setDescription('Parses useragents in a file using the selected parser(s)')
            ->addArgument('file', InputArgument::REQUIRED, 'Path to the file to parse')
            ->addArgument('run', InputArgument::OPTIONAL, 'Name of the run, for storing results')
            ->addOption('normalize', null, InputOption::VALUE_NONE, 'Whether to normalize the output')
            ->addOption('csv', null, InputOption::VALUE_NONE, 'Outputs CSV without showing CLI table')
            ->addOption('no-output', null, InputOption::VALUE_NONE, 'Disables output after parsing, useful when chaining commands')
            ->addOption('parsers', null, InputOption::VALUE_REQUIRED, 'Comma-separated parser directory names')
            ->addOption('csv-file', null, InputOption::VALUE_OPTIONAL, 'File name to output CSV data to, implies the options "csv" and "no-output"')
            ->setHelp('Parses the useragent strings (one per line) from the passed in file and outputs the parsed properties.');
    }

    protected function execute(InputInterface $input, OutputInterface $output): int
    {
        /** @var string $filename */
        $filename  = $input->getArgument('file');
        $normalize = $input->getOption('normalize');
        $csv       = $input->getOption('csv');

        /** @var string|null $name */
        $name     = $input->getArgument('run');
        $noOutput = $input->getOption('no-output');

        /** @var string|null $csvFile */
        $csvFile = $input->getOption('csv-file');

        if ($csvFile !== null && $csvFile !== '') {
            $noOutput = true;
            $csv      = true;
        } elseif ($csv) {
            $output->writeln(
                '<error>csvFile parameter is required if csv parameter is specified</error>'
            );

            return 1;
        }

        $parserHelper = $this->getHelper('parsers');
        if (!$parserHelper instanceof Helper\Parsers) {
            throw new \LogicException('Parser helper is unavailable');
        }

        /** @var Helper\Normalize $normalizeHelper */
        $normalizeHelper = $this->getHelper('normalize');
        $questionHelper  = $this->getQuestionHelper();

        $table = new Table($output);
        $table->setHeaders([
            [new TableCell('UserAgent', ['colspan' => '7']), 'Parse Time'],
            ['browser_name', 'browser_version', 'platform_name', 'platform_version', 'device_name', 'device_brand', 'device_type', 'is_mobile'],
        ]);

        $parsers = $parserHelper->getParsers($input, $output);

        if ($name !== null && $name !== '') {
            if (file_exists($this->runDir . '/' . $name)) {
                $output->writeln('<error>Run already exists: ' . $name . '</error>');

                return 1;
            }
            mkdir($this->runDir . '/' . $name);
            mkdir($this->runDir . '/' . $name . '/results');
        }

        $output->writeln('<comment>Preparing to parse ' . $filename . '</comment>');

        $failedParsers = 0;
        foreach ($parsers as $parserName => $parser) {
            $output->write('  <info> Testing against the <fg=green;options=bold,underscore>' . $parserName . '</> parser... </info>');
            $result = $parser['parse']($filename);

            if ($result === null || $result === []) {
                ++$failedParsers;
                $output->writeln(
                    '<error>The <fg=red;options=bold,underscore>' . $parserName . '</> parser did not return any data, there may have been an error</error>'
                );

                continue;
            }

            if (isset($result['version'])) {
                $parsers[$parserName]['metadata']['version'] = $result['version'];
            }

            if ($name !== null && $name !== '') {
                if (!file_exists($this->runDir . '/' . $name . '/results/' . $parserName)) {
                    mkdir($this->runDir . '/' . $name . '/results/' . $parserName);
                }

                file_put_contents(
                    $this->runDir . '/' . $name . '/results/' . $parserName . '/' . basename($filename) . '.json',
                    json_encode($result, \JSON_PRETTY_PRINT | \JSON_UNESCAPED_SLASHES | \JSON_UNESCAPED_UNICODE)
                );
            }

            $rows = [];
            foreach ($result['results'] as $parsed) {
                if (!isset($parsed['parsed'])) {
                    $output->writeLn('<error>There was no "parsed" property in the result</error>');

                    continue;
                }

                if ($normalize) {
                    $parsed['parsed'] = $normalizeHelper->normalize($parsed['parsed']);
                }

                $rows[] = [
                    new TableCell('<fg=yellow>' . $parsed['useragent'] . '</>', ['colspan' => '7']),
                    (string) round($parsed['time'], 5) . 's',
                ];
                $rows[] = [
                    $parsed['parsed']['browser']['name'],
                    $parsed['parsed']['browser']['version'],
                    $parsed['parsed']['platform']['name'],
                    $parsed['parsed']['platform']['version'],
                    $parsed['parsed']['device']['name'],
                    $parsed['parsed']['device']['brand'],
                    $parsed['parsed']['device']['type'],
                    $parsed['parsed']['device']['ismobile'],
                ];
                $rows[] = new TableSeparator();
            }

            $output->writeln('<info>done!</info>');

            array_pop($rows);

            $table->setRows($rows);

            $answer = '';

            if ($csv !== true && $noOutput !== true) {
                $table->render();

                $question = new ChoiceQuestion('What would you like to do?', ['Dump as CSV', 'Continue'], 1);

                $answer = $questionHelper->ask($input, $output, $question);
            }

            if (($csv === true || $answer === 'Dump as CSV') && $csvFile !== null && $csvFile !== '') {
                try {
                    $title = [
                        'useragent',
                        'browser_name',
                        'browser_version',
                        'platform_name',
                        'platform_version',
                        'device_name',
                        'device_brand',
                        'device_type',
                        'ismobile',
                        'time',
                    ];

                    $this->putcsv($title, $csvFile);
                } catch (\Exception $e) {
                    $output->writeln('<error> error</error>');
                }

                foreach ($result['results'] as $parsed) {
                    $out = [
                        $parsed['useragent'],
                        $parsed['parsed']['browser']['name'],
                        $parsed['parsed']['browser']['version'],
                        $parsed['parsed']['platform']['name'],
                        $parsed['parsed']['platform']['version'],
                        $parsed['parsed']['device']['name'],
                        $parsed['parsed']['device']['brand'],
                        $parsed['parsed']['device']['type'],
                        $parsed['parsed']['device']['ismobile'],
                        $parsed['time'],
                    ];

                    try {
                        $this->putcsv($out, $csvFile);
                    } catch (\Exception $e) {
                        $output->writeln('<error> error</error>');
                    }
                }

                $output->writeln('Wrote CSV data to ' . $csvFile);
            }
        }

        if ($name !== null && $name !== '') {
            file_put_contents(
                $this->runDir . '/' . $name . '/metadata.json',
                json_encode(['parsers' => $parsers, 'date' => time(), 'file' => basename($filename)], \JSON_PRETTY_PRINT | \JSON_UNESCAPED_SLASHES | \JSON_UNESCAPED_UNICODE)
            );
        }

        return $failedParsers === 0 ? 0 : 1;
    }

    /**
     * @throws \Exception if cannot open file stream
     */
    /** @param array<int, mixed> $input */
    private function putcsv(array $input, string $csvFile): string
    {
        $delimiter = ',';
        $enclosure = '"';

        if ($csvFile !== '') {
            $fp = fopen($csvFile, 'a+');
        } else {
            $fp = fopen('php://temp', 'r+');
        }

        fputcsv($fp, $input, $delimiter, $enclosure);
        rewind($fp);
        $data = mb_rtrim(stream_get_contents($fp), "\n");
        fclose($fp);

        if ($csvFile !== '') {
            return '';
        }

        return $data;
    }
}
