<?php

declare(strict_types = 1);

namespace UserAgentParserComparison\Command\Helper;

use function Safe\file_get_contents;
use function Safe\json_decode;
use function Safe\shell_exec;

use Symfony\Component\Console\Helper\Helper;
use Symfony\Component\Console\Helper\QuestionHelper;
use Symfony\Component\Console\Helper\Table;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Output\OutputInterface;
use Symfony\Component\Console\Question\ChoiceQuestion;

final class Parsers extends Helper
{
    /**
     * @var string
     */
    private $parsersDir = __DIR__ . '/../../../parsers';

    public function getName(): string
    {
        return 'parsers';
    }

    /** @return array<string, array{path: string, metadata: array<string, mixed>, parse: callable(string, bool=): ?array<string, mixed>}> */
    public function getParsers(InputInterface $input, OutputInterface $output, bool $multiple = true): array
    {
        $rows    = [];
        $names   = [];
        $parsers = [];
        $current = [];

        /** @var \SplFileInfo $parserDir */
        foreach (new \FilesystemIterator($this->parsersDir) as $parserDir) {
            if (!$parserDir->isDir() || !is_file($parserDir->getPathname() . '/parse.sh')) {
                continue;
            }

            $metadata = [];

            if (file_exists($parserDir->getPathname() . '/metadata.json')) {
                try {
                    $contents = file_get_contents($parserDir->getPathname() . '/metadata.json');

                    try {
                        $metadata = json_decode($contents, true);
                    } catch (\Exception $e) {
                        $output->writeln('<error>An error occured while parsing metadata for parser ' . $parserDir->getPathname() . '</error>');
                    }
                } catch (\Exception $e) {
                    $output->writeln('<error>Could not read metadata file for parser in ' . $parserDir->getPathname() . '</error>');
                }
            }

            $parsers[$parserDir->getFilename()] = [
                'path'     => $parserDir->getPathname(),
                'metadata' => $metadata,
                'parse'    => static function (string $file, bool $benchmark = false) use ($parserDir, $output): ?array {
                    $args = [
                        escapeshellarg($file),
                    ];
                    if ($benchmark === true) {
                        $args[] = '--benchmark';
                    }

                    $result = shell_exec(escapeshellarg($parserDir->getPathname() . '/parse.sh') . ' ' . implode(' ', $args));

                    if ($result !== null) {
                        $result = trim($result);

                        try {
                            $result = json_decode($result, true);
                        } catch (\Exception $e) {
                            $output->writeln('<error>' . $result . $e->getMessage() . '</error>');

                            return null;
                        }
                    }

                    return $result;
                },
            ];

            $rows[] = [
                $metadata['name']        ?? $parserDir->getFilename(),
                $metadata['language']    ?? '',
                $metadata['data_source'] ?? '',
            ];

            $names[$metadata['name'] ?? $parserDir->getFilename()] = $parserDir->getFilename();
            if (($metadata['maintained'] ?? false) === true) {
                $current[$parserDir->getFilename()] = $parsers[$parserDir->getFilename()];
            }
        }

        $requested = $input->getOption('parsers');
        if (is_string($requested) && trim($requested) !== '') {
            $selectedParsers = [];
            foreach (explode(',', $requested) as $requestedName) {
                $requestedName = trim($requestedName);
                if (!isset($parsers[$requestedName])) {
                    throw new \InvalidArgumentException('Unknown parser: ' . $requestedName);
                }
                $selectedParsers[$requestedName] = $parsers[$requestedName];
            }
            ksort($selectedParsers);

            return $selectedParsers;
        }

        if (!$input->isInteractive()) {
            if (!$multiple) {
                throw new \InvalidArgumentException('Specify --parsers when selecting one parser noninteractively');
            }

            ksort($current);

            return $current;
        }

        $table = new Table($output);
        $table->setHeaders(['Name', 'Language', 'Data Source']);
        $table->setRows($rows);
        $table->render();

        $questions = array_keys($names);
        sort($questions);

        if ($multiple === true) {
            $questions[] = 'Current Parsers';
            $questions[] = 'All Parsers';
        }

        if ($multiple === true) {
            $questionText = 'Choose which parsers to use, separate multiple with commas (press enter for current parsers)';
            $default      = count($questions) - 2;
        } else {
            $questionText = 'Select the parser to use';
            $default      = null;
        }

        $question = new ChoiceQuestion(
            $questionText,
            $questions,
            $default
        );

        if ($multiple === true) {
            $question->setMultiselect(true);
        }

        $helperSet = $this->getHelperSet();
        if ($helperSet === null) {
            throw new \LogicException('Helper set is unavailable');
        }
        $helper = $helperSet->get('question');
        if (!$helper instanceof QuestionHelper) {
            throw new \LogicException('Question helper is unavailable');
        }
        $answers = $helper->ask($input, $output, $question);

        $answers         = (array) $answers;
        $selectedParsers = [];

        foreach ($answers as $name) {
            if ($name === 'Current Parsers') {
                $selectedParsers = $current;

                break;
            }
            if ($name === 'All Parsers') {
                $selectedParsers = $parsers;

                break;
            }

            $selectedParsers[$names[$name]] = $parsers[$names[$name]];
        }

        ksort($selectedParsers);

        return $selectedParsers;
    }
}
