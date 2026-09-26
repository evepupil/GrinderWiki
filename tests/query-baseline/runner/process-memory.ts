import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export interface MemorySnapshot {
  readonly rootPid: number;
  readonly processCount: number;
  readonly workingSetBytes: number;
}

export interface MemoryReport {
  readonly available: boolean;
  readonly scope: string;
  readonly samplingIntervalMs: number;
  readonly sampleCount: number;
  readonly peakWorkingSetBytes: number | null;
  readonly lastSample: MemorySnapshot | null;
  readonly errors: readonly string[];
}

export class ProcessTreeSampler {
  private readonly errors: string[] = [];
  private peakWorkingSetBytes = 0;
  private sampleCount = 0;
  private lastSample: MemorySnapshot | null = null;
  private interval: NodeJS.Timeout | undefined;
  private pending = Promise.resolve();
  private sampling = false;

  constructor(
    private readonly rootPid: number,
    private readonly samplingIntervalMs = 1_000,
  ) {
    if (!Number.isSafeInteger(rootPid) || rootPid <= 0) {
      throw new Error('Browser process PID must be a positive safe integer');
    }
  }

  start(): void {
    if (this.interval) return;
    const sampleIfIdle = (): void => {
      if (this.sampling) return;
      this.sampling = true;
      this.pending = this.sample()
        .catch((error: unknown) => {
          this.errors.push(errorMessage(error));
        })
        .finally(() => {
          this.sampling = false;
        });
    };
    this.interval = setInterval(() => {
      sampleIfIdle();
    }, this.samplingIntervalMs);
    sampleIfIdle();
  }

  async stop(): Promise<MemoryReport> {
    if (this.interval) clearInterval(this.interval);
    this.interval = undefined;
    await this.pending;
    if (this.sampleCount === 0) {
      try {
        await this.sample();
      } catch (error) {
        this.errors.push(errorMessage(error));
      }
    }
    return this.report();
  }

  report(): MemoryReport {
    return {
      available: this.sampleCount > 0,
      scope:
        'Working set summed across the launched test browser process and its Win32_Process descendants',
      samplingIntervalMs: this.samplingIntervalMs,
      sampleCount: this.sampleCount,
      peakWorkingSetBytes: this.sampleCount > 0 ? this.peakWorkingSetBytes : null,
      lastSample: this.lastSample,
      errors: [...this.errors],
    };
  }

  private async sample(): Promise<void> {
    if (process.platform !== 'win32')
      throw new Error('Windows CIM sampling is unavailable on this platform');
    const script = [
      "$ErrorActionPreference='Stop'",
      '$rootPid=[long]::Parse($env:WIKI_FORGE_BROWSER_ROOT_PID)',
      '$processes=@(Get-CimInstance -ClassName Win32_Process)',
      "if (-not ($processes | Where-Object { [long]$_.ProcessId -eq $rootPid })) { throw 'Test browser process is no longer running' }",
      '$ids=[System.Collections.Generic.HashSet[long]]::new()',
      '[void]$ids.Add($rootPid)',
      'do { $changed=$false; foreach ($item in $processes) { if ($ids.Contains([long]$item.ParentProcessId) -and $ids.Add([long]$item.ProcessId)) { $changed=$true } } } while ($changed)',
      '$matches=@($processes | Where-Object { $ids.Contains([long]$_.ProcessId) })',
      '$workingSet=($matches | Measure-Object -Property WorkingSetSize -Sum).Sum',
      '[pscustomobject]@{ rootPid=$rootPid; processCount=$matches.Count; workingSetBytes=[long]$workingSet } | ConvertTo-Json -Compress',
    ].join('; ');
    const encoded = Buffer.from(script, 'utf16le').toString('base64');
    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded],
      {
        timeout: 15_000,
        windowsHide: true,
        maxBuffer: 1024 * 1024,
        env: { ...process.env, WIKI_FORGE_BROWSER_ROOT_PID: String(this.rootPid) },
      },
    );
    const jsonLine = stdout.trim().split(/\r?\n/).at(-1);
    if (!jsonLine) throw new Error('PowerShell CIM returned no process-tree sample');
    const parsed = JSON.parse(jsonLine) as {
      rootPid: number;
      processCount: number;
      workingSetBytes: number;
    };
    if (
      parsed.rootPid !== this.rootPid ||
      !Number.isSafeInteger(parsed.processCount) ||
      parsed.processCount < 1 ||
      !Number.isFinite(parsed.workingSetBytes) ||
      parsed.workingSetBytes < 0
    ) {
      throw new Error('PowerShell CIM returned an invalid process-tree sample');
    }
    this.sampleCount += 1;
    this.lastSample = parsed;
    this.peakWorkingSetBytes = Math.max(this.peakWorkingSetBytes, parsed.workingSetBytes);
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
