export interface InitArguments {
  readonly site: string;
  readonly name: string;
  readonly category: string;
}

export interface DeployArguments {
  readonly site: string;
  readonly mode: 'dry-run' | 'execute';
}

export function parseInitArguments(args: readonly string[]): InitArguments {
  let site: string | undefined;
  let name: string | undefined;
  let category: string | undefined;

  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    if (argument === '--site') {
      site = assignValue(site, readValue(args, index + 1, '--site'), '--site');
      index += 1;
    } else if (argument === '--name') {
      name = assignValue(name, readValue(args, index + 1, '--name'), '--name');
      index += 1;
    } else if (argument === '--category') {
      category = assignValue(category, readValue(args, index + 1, '--category'), '--category');
      index += 1;
    } else {
      throw new Error(`Unknown argument for init: ${argument ?? ''}`);
    }
  }

  if (site === undefined) throw new Error('Missing required option --site');
  if (name === undefined) throw new Error('Missing required option --name');
  if (category === undefined) throw new Error('Missing required option --category');
  return { site, name, category };
}

export function parseDeployArguments(args: readonly string[]): DeployArguments {
  let site: string | undefined;
  let mode: DeployArguments['mode'] | undefined;

  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    if (argument === '--site') {
      site = assignValue(site, readValue(args, index + 1, '--site'), '--site');
      index += 1;
    } else if (argument === '--dry-run') {
      if (mode === 'dry-run') throw new Error('Option --dry-run was given more than once');
      if (mode === 'execute')
        throw new Error('Options --dry-run and --execute are mutually exclusive');
      mode = 'dry-run';
    } else if (argument === '--execute') {
      if (mode === 'execute') throw new Error('Option --execute was given more than once');
      if (mode === 'dry-run')
        throw new Error('Options --dry-run and --execute are mutually exclusive');
      mode = 'execute';
    } else {
      throw new Error(`Unknown argument for deploy: ${argument ?? ''}`);
    }
  }

  if (site === undefined) throw new Error('Missing required option --site');
  if (mode === undefined) throw new Error('Choose exactly one of --dry-run or --execute');
  return { site, mode };
}

function assignValue(current: string | undefined, value: string, option: string): string {
  if (current !== undefined) throw new Error(`Option ${option} was given more than once`);
  return value;
}

function readValue(args: readonly string[], index: number, option: string): string {
  const value = args[index];
  if (value === undefined || value.length === 0 || value.startsWith('--')) {
    throw new Error(`Option ${option} requires a value`);
  }
  return value;
}
