import { parseSite } from '@wiki-forge/catalog';
import type {
  ReleaseAsset,
  ReleaseBlocker,
  ReleaseCoverage,
  ReleaseDatabase,
  ReleasePlan,
  ReleaseSitemap,
  ReleaseWorkerEntry,
} from '@wiki-forge/build/release';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function strictRecord(
  value: unknown,
  label: string,
  expectedKeys: readonly string[],
): Record<string, unknown> {
  if (!isRecord(value)) throw new Error(`${label} must be an object`);
  const keys = Reflect.ownKeys(value);
  if (
    keys.length !== expectedKeys.length ||
    keys.some((key) => typeof key !== 'string' || !expectedKeys.includes(key))
  ) {
    throw new Error(`${label} contains missing or unknown fields`);
  }
  return value;
}

function requiredString(value: unknown, label: string): string {
  if (typeof value !== 'string' || value.length === 0)
    throw new Error(`${label} must be a non-empty string`);
  return value;
}

function nullableString(value: unknown, label: string): string | null {
  return value === null ? null : requiredString(value, label);
}

function nonNegativeInteger(value: unknown, label: string): number {
  if (!Number.isSafeInteger(value) || typeof value !== 'number' || value < 0) {
    throw new Error(`${label} must be a non-negative safe integer`);
  }
  return value;
}

function sha256(value: unknown, label: string): string {
  const digest = requiredString(value, label);
  if (!/^[a-f0-9]{64}$/.test(digest))
    throw new Error(`${label} must be a lowercase SHA-256 digest`);
  return digest;
}

function stringArray(value: unknown, label: string): string[] {
  if (!Array.isArray(value)) throw new Error(`${label} must be an array`);
  const result: string[] = [];
  for (const entry of value) result.push(requiredString(entry, label));
  return result;
}

function parseCoverage(value: unknown): ReleaseCoverage {
  const record = strictRecord(value, 'Release coverage', [
    'path',
    'sha256',
    'status',
    'checkedAt',
    'scope',
    'evidenceUrls',
  ]);
  const status = record['status'];
  if (status !== 'complete' && status !== 'missing' && status !== 'invalid') {
    throw new Error('Release coverage status is invalid');
  }
  const digest = nullableString(record['sha256'], 'Release coverage sha256');
  if (digest !== null && !/^[a-f0-9]{64}$/.test(digest)) {
    throw new Error('Release coverage sha256 is invalid');
  }
  return {
    path: nullableString(record['path'], 'Release coverage path'),
    sha256: digest,
    status,
    checkedAt: nullableString(record['checkedAt'], 'Release coverage checkedAt'),
    scope: nullableString(record['scope'], 'Release coverage scope'),
    evidenceUrls: stringArray(record['evidenceUrls'], 'Release coverage evidenceUrls'),
  };
}

function parseAsset(value: unknown): ReleaseAsset {
  const record = strictRecord(value, 'Release asset', ['path', 'sizeBytes', 'sha256']);
  return {
    path: requiredString(record['path'], 'Release asset path'),
    sizeBytes: nonNegativeInteger(record['sizeBytes'], 'Release asset sizeBytes'),
    sha256: sha256(record['sha256'], 'Release asset sha256'),
  };
}

function parseDatabase(value: unknown): ReleaseDatabase {
  const record = strictRecord(value, 'Release database', [
    'localPath',
    'sizeBytes',
    'sha256',
    'objectPath',
    'url',
    'samples',
  ]);
  if (!Array.isArray(record['samples']))
    throw new Error('Release database samples must be an array');
  const samples = record['samples'].map((value) => {
    const sample = strictRecord(value, 'Release database sample', ['offset', 'hex']);
    const hex = requiredString(sample['hex'], 'Release database sample hex');
    if (!/^[a-f0-9]{2}$/.test(hex)) throw new Error('Release database sample hex is invalid');
    return {
      offset: nonNegativeInteger(sample['offset'], 'Release database sample offset'),
      hex,
    };
  });
  return {
    localPath: requiredString(record['localPath'], 'Release database localPath'),
    sizeBytes: nonNegativeInteger(record['sizeBytes'], 'Release database sizeBytes'),
    sha256: sha256(record['sha256'], 'Release database sha256'),
    objectPath: nullableString(record['objectPath'], 'Release database objectPath'),
    url: nullableString(record['url'], 'Release database url'),
    samples,
  };
}

function parseWorkerEntry(value: unknown): ReleaseWorkerEntry | null {
  if (value === null) return null;
  const record = strictRecord(value, 'Release worker entry', ['path', 'sizeBytes', 'sha256']);
  return {
    path: requiredString(record['path'], 'Release worker entry path'),
    sizeBytes: nonNegativeInteger(record['sizeBytes'], 'Release worker entry sizeBytes'),
    sha256: sha256(record['sha256'], 'Release worker entry sha256'),
  };
}

function parseSitemap(value: unknown): ReleaseSitemap {
  const record = strictRecord(value, 'Release sitemap', ['paths', 'submissionUrls']);
  return {
    paths: stringArray(record['paths'], 'Release sitemap paths'),
    submissionUrls: stringArray(record['submissionUrls'], 'Release sitemap submissionUrls'),
  };
}

function parseBlocker(value: unknown): ReleaseBlocker {
  const record = strictRecord(value, 'Release blocker', ['code', 'message']);
  return {
    code: requiredString(record['code'], 'Release blocker code'),
    message: requiredString(record['message'], 'Release blocker message'),
  };
}

export function parseReleasePlan(value: unknown): ReleasePlan {
  const record = strictRecord(value, 'Release plan', [
    'version',
    'generatedAt',
    'site',
    'preparedDirectory',
    'sourceDirectory',
    'releaseDirectory',
    'assetsDirectory',
    'manifestPath',
    'manifestSha256',
    'siteConfigSha256',
    'coverage',
    'files',
    'database',
    'workerEntry',
    'workerConfigPath',
    'workerConfigSha256',
    'sitemap',
    'blockers',
  ]);
  if (record['version'] !== 1) throw new Error('Unsupported release plan version');
  if (!Array.isArray(record['files']) || !Array.isArray(record['blockers'])) {
    throw new Error('Release plan files and blockers must be arrays');
  }
  const generatedAt = requiredString(record['generatedAt'], 'Release plan generatedAt');
  if (!Number.isFinite(Date.parse(generatedAt)))
    throw new Error('Release plan generatedAt is invalid');

  return {
    version: 1,
    generatedAt,
    site: parseSite(record['site']),
    preparedDirectory: requiredString(
      record['preparedDirectory'],
      'Release plan preparedDirectory',
    ),
    sourceDirectory: requiredString(record['sourceDirectory'], 'Release plan sourceDirectory'),
    releaseDirectory: requiredString(record['releaseDirectory'], 'Release plan releaseDirectory'),
    assetsDirectory: requiredString(record['assetsDirectory'], 'Release plan assetsDirectory'),
    manifestPath: requiredString(record['manifestPath'], 'Release plan manifestPath'),
    manifestSha256: sha256(record['manifestSha256'], 'Release plan manifestSha256'),
    siteConfigSha256: sha256(record['siteConfigSha256'], 'Release plan siteConfigSha256'),
    coverage: parseCoverage(record['coverage']),
    files: record['files'].map(parseAsset),
    database: parseDatabase(record['database']),
    workerEntry: parseWorkerEntry(record['workerEntry']),
    workerConfigPath: requiredString(record['workerConfigPath'], 'Release plan workerConfigPath'),
    workerConfigSha256: sha256(record['workerConfigSha256'], 'Release plan workerConfigSha256'),
    sitemap: parseSitemap(record['sitemap']),
    blockers: record['blockers'].map(parseBlocker),
  };
}
