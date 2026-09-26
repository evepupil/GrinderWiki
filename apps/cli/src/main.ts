#!/usr/bin/env node
import { runBackup } from './commands/backup.js';
import { runBuild } from './commands/build.js';
import { formatIngestReport, runIngest } from './commands/ingest.js';
import { errorMessage, loadSiteContext, parseSiteId } from './site-config.js';

const USAGE = [
  'Usage:',
  '  pnpm wiki ingest --site <id> --file <path>',
  '  pnpm wiki backup --site <id> [--out <new-path>]',
  '  pnpm wiki build --site <id>',
].join('\n');

const COMMANDS = new Set(['ingest', 'backup', 'build']);

interface ParsedArguments {
  readonly command: string;
  readonly site: string | undefined;
  readonly file: string | undefined;
  readonly out: string | undefined;
}

async function main(argv: readonly string[]): Promise<number> {
  const command = argv[0];
  if (command === undefined) {
    process.stderr.write(`Missing command.\n${USAGE}\n`);
    return 1;
  }
  if (command === '--help' || command === '-h' || command === 'help') {
    process.stdout.write(`${USAGE}\n`);
    return 0;
  }
  if (!COMMANDS.has(command)) {
    process.stderr.write(`Unknown command "${command}".\n${USAGE}\n`);
    return 1;
  }

  let parsed: ParsedArguments;
  try {
    parsed = parseArguments(command, argv.slice(1));
  } catch (error) {
    process.stderr.write(`${errorMessage(error)}\n${USAGE}\n`);
    return 1;
  }

  const siteId = parseSiteId(parsed.site);
  const site = loadSiteContext(siteId);

  switch (command) {
    case 'ingest': {
      if (parsed.file === undefined) throw new Error('Missing required option --file');
      const report = await runIngest({ site, filePath: parsed.file });
      process.stdout.write(`${formatIngestReport(report, parsed.file)}\n`);
      return report.failed.length > 0 ? 1 : 0;
    }
    case 'backup': {
      const report = await runBackup({ site, out: parsed.out });
      process.stdout.write(`Backup written to: ${report.destination}\n`);
      return 0;
    }
    case 'build': {
      const report = await runBuild({ site });
      process.stdout.write(
        `Prepared ${String(report.productCount)} product(s) in ${report.preparedDirectory}\n` +
          `Site built ${String(report.htmlFiles)} HTML file(s) in ${report.outputDirectory}\n`,
      );
      return 0;
    }
    default:
      throw new Error(`Unhandled command: ${command}`);
  }
}

/** Strict argument parsing: unknown options and stray values are rejected up front. */
function parseArguments(command: string, args: readonly string[]): ParsedArguments {
  let site: string | undefined;
  let file: string | undefined;
  let out: string | undefined;

  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    if (argument === undefined) continue;
    if (argument === '--site') {
      if (site !== undefined) throw new Error('Option --site was given more than once');
      site = readOptionValue(args, ++index, '--site');
    } else if (argument === '--file') {
      if (command !== 'ingest') throw new Error(`Unknown option for ${command}: --file`);
      if (file !== undefined) throw new Error('Option --file was given more than once');
      file = readOptionValue(args, ++index, '--file');
    } else if (argument === '--out') {
      if (command !== 'backup') throw new Error(`Unknown option for ${command}: --out`);
      if (out !== undefined) throw new Error('Option --out was given more than once');
      out = readOptionValue(args, ++index, '--out');
    } else {
      throw new Error(`Unknown argument: ${argument}`);
    }
  }

  if (command === 'ingest' && file === undefined) throw new Error('Missing required option --file');
  return { command, site, file, out };
}

function readOptionValue(args: readonly string[], index: number, option: string): string {
  const value = args[index];
  if (value === undefined || value.startsWith('--')) {
    throw new Error(`Option ${option} requires a value`);
  }
  return value;
}

try {
  process.exitCode = await main(process.argv.slice(2));
} catch (error) {
  process.stderr.write(`${errorMessage(error)}\n`);
  process.exitCode = 1;
}
