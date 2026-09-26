import { spawn } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import path from 'node:path';

export interface SiteBuildOptions {
  readonly projectRoot: string;
  readonly preparedRoot: string;
  readonly outputDirectory: string;
}

/**
 * Locate the pnpm CLI entry script so it can be executed with process.execPath.
 * Shell string concatenation is never used for spawning.
 */
export function resolvePnpmCli(): string {
  const execPath = process.env['npm_execpath'];
  if (execPath !== undefined && execPath.length > 0 && /pnpm/i.test(path.basename(execPath))) {
    if (existsSync(execPath) && statSync(execPath).isFile()) return execPath;
  }

  const searchDirectories = (process.env['PATH'] ?? '').split(path.delimiter);
  for (const directory of searchDirectories) {
    if (directory.length === 0) continue;
    const candidates = [
      path.join(directory, 'pnpm.cjs'),
      path.join(directory, 'node_modules', 'pnpm', 'bin', 'pnpm.cjs'),
    ];
    for (const candidate of candidates) {
      if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
    }
  }

  throw new Error(
    'Could not locate the pnpm CLI. Run this command through pnpm so npm_execpath is set, or add pnpm to PATH.',
  );
}

/**
 * Run the same Astro build the site package exposes, passing the local prepared
 * directory and output directory through absolute environment variables.
 */
export async function runAstroSiteBuild(options: SiteBuildOptions): Promise<void> {
  const pnpmCli = resolvePnpmCli();
  const environment: NodeJS.ProcessEnv = {
    ...process.env,
    SITE_PREPARED_ROOT: path.resolve(options.preparedRoot),
    SITE_OUTPUT: path.resolve(options.outputDirectory),
  };

  await spawnOnce(process.execPath, [pnpmCli, '--filter', '@wiki-forge/site', 'build'], {
    cwd: options.projectRoot,
    env: environment,
  });
}

interface SpawnOptions {
  readonly cwd: string;
  readonly env: NodeJS.ProcessEnv;
}

function spawnOnce(command: string, args: readonly string[], options: SpawnOptions): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, [...args], {
      cwd: options.cwd,
      env: options.env,
      stdio: 'inherit',
      windowsHide: true,
    });

    child.on('error', reject);
    child.on('close', (code, signal) => {
      if (code === 0) {
        resolve();
        return;
      }
      const reason = signal === null ? `exit code ${String(code)}` : `signal ${signal}`;
      reject(new Error(`Site build failed (${reason})`));
    });
  });
}
