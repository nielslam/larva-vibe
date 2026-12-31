import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { FfButton, FfSegmentedControl, FfTag } from '@frankframework/ui-angular';
import { firstValueFrom } from 'rxjs';
import { LarvaApi, ResultStatus, ScenarioResult, StepResult } from './api';
import { DiffView } from './diff-view';
import { Store } from './store';
import { baseName, duration, stepLabel, stepSentence, tone, statusLabel } from './format';
import { ignoredParts, whatsWrong, WhatsWrong } from './explain';

/** Resultaat van een run: samenvatting, gefaalde scenario's eerst, per scenario een stappentijdlijn met diff. */
@Component({
  selector: 'lv-run-view',
  imports: [FfButton, FfTag, FfSegmentedControl, DiffView, DatePipe, NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './run-view.html',
  styleUrl: './run-view.css',
})
export class RunView {
  protected readonly store = inject(Store);
  private readonly api = inject(LarvaApi);
  protected readonly run = this.store.currentRun;

  protected readonly open = signal<ReadonlySet<string>>(new Set());
  protected readonly showPassed = signal(false);
  protected readonly compareMode = signal<'prepared' | 'original'>('prepared');
  protected readonly rawOutput = signal<string | null>(null);
  protected readonly rawShown = signal(false);
  protected readonly compareOptions = [
    { value: 'prepared', label: 'As Larva compared it' },
    { value: 'original', label: 'Raw files' },
  ];

  protected readonly duration = duration;
  protected readonly stepLabel = stepLabel;
  protected readonly stepSentence = stepSentence;
  protected readonly baseName = baseName;
  protected readonly copied = signal<string | null>(null);
  protected readonly tone = tone;
  protected readonly statusLabel = statusLabel;

  private openedFor: string | null = null;

  constructor() {
    // Bij een nieuwe run: het eerste gefaalde scenario openklappen zodra het bekend is.
    effect(() => {
      const r = this.run();
      if (!r) return;
      if (this.openedFor !== r.id) {
        this.openedFor = r.id;
        this.open.set(new Set());
        this.rawOutput.set(null);
        this.rawShown.set(false);
      }
      const firstFailed = r.scenarios.find((s) => s.status === 'FAILED');
      if (firstFailed && this.open().size === 0 && !this.autoOpened.has(r.id)) {
        this.autoOpened.add(r.id);
        this.open.set(new Set([firstFailed.id]));
      }
    });
  }
  private readonly autoOpened = new Set<string>();

  protected readonly failed = computed(() => this.run()?.scenarios.filter((s) => s.status === 'FAILED') ?? []);
  protected readonly active = computed(() => this.run()?.scenarios.filter((s) => s.status === 'RUNNING' || s.status === 'PENDING') ?? []);
  protected readonly passed = computed(() => this.run()?.scenarios.filter((s) => s.status === 'OK' || s.status === 'AUTOSAVED') ?? []);

  protected readonly headline = computed(() => {
    const r = this.run();
    if (!r) return '';
    const c = r.counts;
    if (r.status === 'QUEUED') return 'Waiting to start…';
    if (r.status === 'RUNNING') return `Running ${Math.min(c.done + 1, c.total)} of ${c.total}…`;
    if (r.status === 'ERROR') return 'The run stopped with an error';
    if (c.failed === 0) return c.total === 1 ? 'The scenario passed' : `All ${c.total} scenarios passed`;
    if (c.failed === c.total) return c.total === 1 ? 'The scenario failed' : `All ${c.total} scenarios failed`;
    return `${c.failed} of ${c.total} scenarios failed`;
  });

  protected readonly overall = computed<'ok' | 'failed' | 'running' | 'error'>(() => {
    const r = this.run();
    if (!r || r.status === 'RUNNING' || r.status === 'QUEUED') return 'running';
    if (r.status === 'ERROR') return 'error';
    return r.counts.failed > 0 ? 'failed' : 'ok';
  });

  protected pct(n: number): number {
    const t = this.run()?.counts.total ?? 0;
    return t === 0 ? 0 : (100 * n) / t;
  }

  protected isOpen(s: ScenarioResult): boolean {
    return this.open().has(s.id);
  }

  protected toggle(s: ScenarioResult): void {
    const next = new Set(this.open());
    if (next.has(s.id)) next.delete(s.id);
    else next.add(s.id);
    this.open.set(next);
  }

  /** Voor sneltoetsen j/k: volgende/vorige gefaalde scenario openen. */
  moveFailed(delta: number): void {
    const list = this.failed();
    if (list.length === 0) return;
    const current = list.findIndex((s) => this.open().has(s.id));
    const next = list[(current + delta + list.length) % list.length];
    this.open.set(new Set([next.id]));
    queueMicrotask(() => document.getElementById('sc-' + cssId(next.id))?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
  }

  protected anchor(id: string): string {
    return 'sc-' + cssId(id);
  }

  protected expected(step: StepResult): string {
    return (this.compareMode() === 'prepared' ? step.expectedPrepared : step.expected) ?? '';
  }

  protected actual(step: StepResult): string {
    return (this.compareMode() === 'prepared' ? step.actualPrepared : step.actual) ?? '';
  }

  protected failedStep(s: ScenarioResult): StepResult | undefined {
    return s.steps.find((st) => st.status === 'FAILED');
  }

  private readonly whyCache = new WeakMap<StepResult, WhatsWrong>();
  protected why(step: StepResult): WhatsWrong {
    let w = this.whyCache.get(step);
    if (!w) this.whyCache.set(step, (w = whatsWrong(step)));
    return w;
  }

  protected ignored(step: StepResult): string[] {
    return ignoredParts(step);
  }

  protected async copy(text: string, id: string): Promise<void> {
    await navigator.clipboard?.writeText(text);
    this.copied.set(id);
    setTimeout(() => this.copied.set(null), 1500);
  }

  protected stepTone(status: ResultStatus): string {
    return status.toLowerCase();
  }

  protected async toggleRaw(): Promise<void> {
    const r = this.run();
    if (!r) return;
    this.rawShown.set(!this.rawShown());
    if (this.rawShown()) {
      this.rawOutput.set(await firstValueFrom(this.api.output(r.id)));
    }
  }

  protected async copyRaw(): Promise<void> {
    await navigator.clipboard?.writeText(this.rawOutput() ?? '');
  }
}

function cssId(id: string): string {
  return id.replace(/[^a-zA-Z0-9_-]/g, '_');
}
