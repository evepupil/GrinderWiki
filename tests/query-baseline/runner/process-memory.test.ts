import { expect, it } from 'vitest';
import { ProcessTreeSampler } from './process-memory.js';

it.runIf(process.platform === 'win32')(
  'does not report a missing browser as a zero-memory sample',
  async () => {
    const sampler = new ProcessTreeSampler(2_147_483_647);
    sampler.start();
    const report = await sampler.stop();
    expect(report.available).toBe(false);
    expect(report.sampleCount).toBe(0);
    expect(report.lastSample).toBeNull();
    expect(report.errors.join('\n')).toContain('Test browser process is no longer running');
  },
);
