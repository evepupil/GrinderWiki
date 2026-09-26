import { verifyPlanFreshness } from './verify.js';
import type { ReleaseAdapters, ReleaseExecutionResult, ReleasePlan } from './types.js';

export async function executeReleasePlan(
  plan: ReleasePlan,
  adapters: ReleaseAdapters,
): Promise<ReleaseExecutionResult> {
  validateAdapters(adapters);
  await verifyPlanFreshness(plan);

  const context = { plan };
  await adapters.uploadDatabase(context);
  await adapters.verifyDatabase(context);
  await adapters.publishSite(context);
  await adapters.verifySite(context);
  const sitemap = await adapters.submitSitemap(context);
  validateSitemapResult(sitemap);

  return {
    status: 'complete',
    completedStages: [
      'uploadDatabase',
      'verifyDatabase',
      'publishSite',
      'verifySite',
      'submitSitemap',
    ],
    sitemap,
  };
}

function validateAdapters(adapters: unknown): asserts adapters is ReleaseAdapters {
  if (
    typeof adapters !== 'object' ||
    adapters === null ||
    !('uploadDatabase' in adapters) ||
    typeof adapters.uploadDatabase !== 'function' ||
    !('verifyDatabase' in adapters) ||
    typeof adapters.verifyDatabase !== 'function' ||
    !('publishSite' in adapters) ||
    typeof adapters.publishSite !== 'function' ||
    !('verifySite' in adapters) ||
    typeof adapters.verifySite !== 'function' ||
    !('submitSitemap' in adapters) ||
    typeof adapters.submitSitemap !== 'function'
  ) {
    throw new Error('Release adapters must provide all five ordered stages.');
  }
}

function validateSitemapResult(
  result: unknown,
): asserts result is NonNullable<ReleaseExecutionResult['sitemap']> {
  if (
    typeof result !== 'object' ||
    result === null ||
    !('status' in result) ||
    (result.status !== 'submitted' && result.status !== 'not-submitted') ||
    !('channels' in result) ||
    !Array.isArray(result.channels) ||
    !result.channels.every((channel: unknown) => typeof channel === 'string')
  ) {
    throw new Error('Sitemap adapter returned an invalid submission result.');
  }
}
