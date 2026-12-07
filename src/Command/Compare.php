<?php

declare(strict_types = 1);

namespace UserAgentParserComparison\Command;

use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\ArrayInput;
use Symfony\Component\Console\Input\InputArgument;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Input\InputOption;
use Symfony\Component\Console\Output\OutputInterface;

final class Compare extends Command
{
    protected function configure(): void
    {
        $this->setName('compare')
            ->setDescription('Runs tests, normalizes the results then analyzes the results')
            ->addOption('run', 'r', InputOption::VALUE_OPTIONAL, 'The name of the test run, if omitted will be generated from date')
            ->addOption('parsers', null, InputOption::VALUE_REQUIRED, 'Comma-separated parser directory names')
            ->addOption('suites', null, InputOption::VALUE_REQUIRED, 'Comma-separated test suite directory names')
            ->addOption('summary-only', null, InputOption::VALUE_NONE, 'Write a compact JSON summary without building interactive detail')
            ->addArgument('file', InputArgument::OPTIONAL, 'Path to a file to use as the source of useragents rather than test suites')
            ->setHelp('This command is a "meta" command that will execute the Test, Normalize and Analyze commands in order');
    }

    /**
     * @throws \Exception
     */
    protected function execute(InputInterface $input, OutputInterface $output): int
    {
        $file = $input->getArgument('file');

        // Prepare our test directory to store the data from this run
        $name = $input->getOption('run');

        $application = $this->getApplication();

        if ($application === null) {
            throw new \Exception('Could not retrieve Symfony Application, aborting');
        }

        if (in_array($name, [null, '', '0'], true)) {
            $name = date('YmdHis');
        }

        if (!in_array($file, [null, '', '0'], true)) {
            $command   = $application->find('parse');
            $arguments = [
                'command'     => 'parse',
                'file'        => $file,
                'run'         => $name,
                '--no-output' => true,
            ];
            if ($input->getOption('parsers') !== null) {
                $arguments['--parsers'] = $input->getOption('parsers');
            }

            $parseInput = new ArrayInput($arguments);
            $parseInput->setInteractive($input->isInteractive());
            $returnCode = $command->run($parseInput, $output);

            if ($returnCode > 0) {
                $output->writeln('<error>There was an error executing the "parse" command, cannot continue.</error>');

                return $returnCode;
            }
        } else {
            $command   = $application->find('test');
            $arguments = [
                'command' => 'test',
                'run'     => $name,
            ];
            if ($input->getOption('parsers') !== null) {
                $arguments['--parsers'] = $input->getOption('parsers');
            }
            if ($input->getOption('suites') !== null) {
                $arguments['--suites'] = $input->getOption('suites');
            }

            $testInput = new ArrayInput($arguments);
            $testInput->setInteractive($input->isInteractive());
            $returnCode = $command->run($testInput, $output);

            if ($returnCode > 0) {
                $output->writeln('<error>There was an error executing the "test" command, cannot continue.</error>');

                return $returnCode;
            }
        }

        $command   = $application->find('normalize');
        $arguments = [
            'command' => 'normalize',
            'run'     => $name,
        ];

        $normalizeInput = new ArrayInput($arguments);
        $normalizeInput->setInteractive($input->isInteractive());
        $returnCode = $command->run($normalizeInput, $output);

        if ($returnCode > 0) {
            $output->writeln('<error>There was an error executing the "normalize" command, cannot continue.</error>');

            return $returnCode;
        }

        $command   = $application->find('analyze');
        $arguments = [
            'command' => 'analyze',
            'run'     => $name,
        ];
        if ($input->getOption('summary-only') || !$input->isInteractive()) {
            $arguments['--summary-only'] = true;
        }

        $analyzeInput = new ArrayInput($arguments);
        $analyzeInput->setInteractive($input->isInteractive());
        $returnCode = $command->run($analyzeInput, $output);

        if ($returnCode > 0) {
            $output->writeln('<error>There was an error executing the "analyze" command, cannot continue.</error>');

            return $returnCode;
        }

        return 0;
    }
}
