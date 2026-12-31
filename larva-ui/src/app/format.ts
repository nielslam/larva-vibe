import { ResultStatus, StepInfo } from './api';

export function duration(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return '';
  if (ms < 1000) return `${ms} ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)} s`;
  const m = Math.floor(ms / 60_000);
  return `${m} min ${Math.round((ms % 60_000) / 1000)} s`;
}

/** "Send to" / "Expect from" leest prettiger dan write/read. */
export function stepLabel(step: StepInfo): string {
  const a = step.action ?? '';
  if (step.index === null) return 'After the scenario';
  if (a.startsWith('write')) return 'Send to';
  if (a.startsWith('read')) return 'Expect from';
  return a;
}

export type Tone = 'success' | 'error' | 'info' | 'neutral' | 'warning';

export function tone(status: ResultStatus | string): Tone {
  switch (status) {
    case 'OK':
    case 'DONE':
      return 'success';
    case 'AUTOSAVED':
      return 'warning';
    case 'FAILED':
    case 'ERROR':
      return 'error';
    case 'RUNNING':
    case 'QUEUED':
      return 'info';
    default:
      return 'neutral';
  }
}

export function statusLabel(status: ResultStatus | string): string {
  switch (status) {
    case 'OK':
      return '✓ Passed';
    case 'AUTOSAVED':
      return '✓ Passed after autosave';
    case 'FAILED':
      return '✕ Failed';
    case 'RUNNING':
      return '◐ Running';
    case 'PENDING':
      return '○ Waiting';
    case 'SKIPPED':
      return '– Not run';
    case 'QUEUED':
      return '○ Queued';
    case 'DONE':
      return '✓ Done';
    case 'ERROR':
      return '✕ Error';
    default:
      return status;
  }
}
