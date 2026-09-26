import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { parseSite } from '@wiki-forge/catalog';
import { createReleasePlan, executeReleasePlan, hashJson } from '@wiki-forge/build/release';
import type { ReleaseAdapters, ReleaseBlocker, ReleasePlan } from '@wiki-forge/build/release';
import type { SiteContext } from '../site-config.js';
import { parseReleasePlan } from './release-plan.js';

const ADAPTERS_MODULE = '@wiki-forge/build/release/adapters';

export interface DeployReport {
  readonly planPath: string;
  readonly blockers: readonly ReleaseBlocker[];
  readonly status: 'planned' | 'complete';
  readonly sitemapStatus?: 'submitted' | 'not-submitted';
}

export async function runDeploy(options: {
  readonly site: SiteContext;
  readonly mode: 'dry-run' | 'execute';
}): Promise<DeployReport> {
  const { site, mode } = options;
  const releaseDirectory = path.resolve(site.projectRoot, 'artifacts', site.siteId, 'release');
  const planPath = path.join(releaseDirectory, 'plan.json');

  if (mode === 'dry-run') {
    const plan = await createReleasePlan({
      site: site.site,
      preparedDirectory: site.preparedDirectory,
      outputDirectory: site.outputDirectory,
      releaseDirectory,
      coveragePath: path.resolve(site.projectRoot, 'sites', site.siteId, 'coverage.json'),
      workerEntryPath: path.resolve(site.projectRoot, 'apps', 'share-worker', 'src', 'worker.ts'),
    });
    return { planPath, blockers: plan.blockers, status: 'planned' };
  }

  const plan = await readExistingPlan(planPath);
  assertPlanMatchesCurrentSite(plan, site, releaseDirectory);
  if (plan.blockers.length > 0) {
    throw new Error(
      `Existing release plan is blocked: ${plan.blockers.map(({ code }) => code).join(', ')}`,
    );
  }

  try {
    const adapterValue = await loadCloudflareAdapters(site.projectRoot);
    const result = await executeReleasePlan(plan, adapterValue);
    return {
      planPath,
      blockers: plan.blockers,
      status: 'complete',
      sitemapStatus: result.sitemap.status,
    };
  } catch {
    throw new Error(
      'Release execution failed; credential and environment details were suppressed.',
    );
  }
}

async function readExistingPlan(planPath: string): Promise<ReleasePlan> {
  let value: unknown;
  try {
    value = JSON.parse(await readFile(planPath, 'utf8'));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Could not read existing release plan ${planPath}: ${message}`, {
      cause: error,
    });
  }
  return parseReleasePlan(value);
}

function sameDeployment(
  current: SiteContext['site']['deployment'],
  planned: SiteContext['site']['deployment'],
): boolean {
  if (current === undefined || planned === undefined) return current === planned;
  return (
    current.workerName === planned.workerName &&
    current.bucket === planned.bucket &&
    current.objectPrefix === planned.objectPrefix
  );
}

function assertPlanMatchesCurrentSite(
  plan: ReleasePlan,
  site: SiteContext,
  releaseDirectory: string,
): void {
  const currentSite = parseSite(site.site);
  if (
    plan.site.id !== site.siteId ||
    plan.site.id !== currentSite.id ||
    plan.site.origin !== currentSite.origin ||
    !sameDeployment(plan.site.deployment, currentSite.deployment)
  ) {
    throw new Error(
      'Existing release plan does not match the current site id, origin, or deployment configuration.',
    );
  }
  if (plan.siteConfigSha256 !== hashJson(currentSite)) {
    throw new Error('Existing release plan does not match the full current site configuration.');
  }
  if (
    path.resolve(plan.releaseDirectory) !== releaseDirectory ||
    path.resolve(plan.preparedDirectory) !== path.resolve(site.preparedDirectory) ||
    path.resolve(plan.sourceDirectory) !== path.resolve(site.outputDirectory)
  ) {
    throw new Error('Existing release plan paths do not match the current site build.');
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isReleaseAdapters(value: unknown): value is ReleaseAdapters {
  if (!isRecord(value)) return false;
  return (
    typeof value['uploadDatabase'] === 'function' &&
    typeof value['verifyDatabase'] === 'function' &&
    typeof value['publishSite'] === 'function' &&
    typeof value['verifySite'] === 'function' &&
    typeof value['submitSitemap'] === 'function'
  );
}

async function loadCloudflareAdapters(projectRoot: string): Promise<ReleaseAdapters> {
  const moduleName: string = ADAPTERS_MODULE;
  const adapterModule: unknown = await import(moduleName);
  if (!isRecord(adapterModule) || typeof adapterModule['createCloudflareAdapters'] !== 'function') {
    throw new Error('Cloudflare release adapters are not available.');
  }
  const factory = adapterModule['createCloudflareAdapters'];
  const adapters: unknown = await Reflect.apply(factory, undefined, [{ projectRoot }]);
  if (!isReleaseAdapters(adapters)) throw new Error('Cloudflare release adapters are invalid.');
  return adapters;
}
