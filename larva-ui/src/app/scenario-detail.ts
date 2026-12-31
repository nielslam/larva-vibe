import { KeyValuePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { FfButton, FfSkeleton, FfTag } from '@frankframework/ui-angular';
import { Store } from './store';
import { stepLabel, statusLabel, tone } from './format';

/** Uitleg van één scenario: wat het doet, stap voor stap, in gewone woorden. Alleen lezen. */
@Component({
  selector: 'lv-scenario-detail',
  imports: [FfButton, FfTag, FfSkeleton, KeyValuePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="top">
      <button ff-button variant="ghost" size="sm" (click)="back()">← Back to {{ store.currentRun() ? 'results' : 'start' }}</button>
    </div>
    @if (store.scenarioLoading() && !store.scenario()) {
      <ff-skeleton shape="block" />
    } @else if (store.scenario(); as s) {
      <header class="head">
        <div>
          <p class="path">{{ s.file }}</p>
          <h1>{{ s.description }}</h1>
          @if (lastResult(); as r) {
            <p class="last">Last run: <ff-tag [tone]="tone(r.status)">{{ statusLabel(r.status) }}</ff-tag></p>
          }
        </div>
        <button ff-button [disabled]="store.running()" (click)="store.run([s.id], s.id)">Run this scenario</button>
      </header>

      @if (s.warnings.length > 0 || s.stepError) {
        <ul class="warnings">
          @if (s.stepError) { <li>{{ s.stepError }}</li> }
          @for (w of s.warnings; track $index) { <li>{{ w }}</li> }
        </ul>
      }

      <h2>Steps</h2>
      <p class="muted">Larva runs these steps in order and stops at the first step that fails.</p>
      <ol class="timeline">
        @for (step of s.steps; track step.key) {
          <li class="step" [class.read]="step.direction === 'read'">
            <span class="marker" aria-hidden="true">{{ step.index }}</span>
            <div class="card">
              <div class="step-head">
                <span class="kind">{{ stepLabel(step) }}</span>
                <code class="target">{{ step.target }}</code>
                <span class="file">{{ step.inline ? 'inline value' : step.file }}</span>
                @if (step.ignore) { <ff-tag tone="neutral">ignored</ff-tag> }
              </div>
              <p class="explain">
                @if (step.direction === 'write') {
                  Sends this message to <strong>{{ step.target }}</strong>.
                } @else {
                  Waits for the answer of <strong>{{ step.target }}</strong> and compares it with this expected message.
                }
              </p>
              @if (step.content !== null && step.content !== undefined) {
                <pre class="content">{{ step.content }}</pre>
              }
              @if (store.advanced() && ((step.parameters ?? {}) | keyvalue).length > 0) {
                <dl class="kv">
                  @for (p of (step.parameters ?? {}) | keyvalue; track p.key) {
                    <dt>{{ p.key }}</dt><dd>{{ p.value }}</dd>
                  }
                </dl>
              }
            </div>
          </li>
        }
      </ol>

      @if (s.ignores.length > 0) {
        <h2>Ignored when comparing</h2>
        <ul class="ignores">
          @for (i of ignoreGroups(); track i.name) {
            <li><code>{{ i.type }}</code> {{ i.text }}</li>
          }
        </ul>
      }

      <h2>Where the steps go</h2>
      <ul class="actions">
        @for (a of s.actions; track a.name) {
          <li>
            <code class="target">{{ a.name }}</code>
            <span class="muted">{{ shortClass(a.className) }}</span>
            @if (store.advanced()) {
              <dl class="kv">
                @for (p of a.settings | keyvalue; track p.key) {
                  <dt>{{ p.key }}</dt><dd>{{ p.value }}</dd>
                }
              </dl>
            }
          </li>
        }
      </ul>
      @if (store.advanced()) {
        <h2>Scenario properties</h2>
        <dl class="kv">
          @for (p of s.scenarioProperties | keyvalue; track p.key) {
            <dt>{{ p.key }}</dt><dd>{{ p.value }}</dd>
          }
        </dl>
        <p class="muted small">Values of keys that look like secrets (password, token, …) are masked by the API.</p>
      }
    }
  `,
  styles: `
    :host { display: block; }
    .top { margin-block-end: var(--ff-space-2); }
    .head { display: flex; justify-content: space-between; align-items: flex-start; gap: var(--ff-space-4); flex-wrap: wrap; }
    .path { margin: 0; font: 0.75rem var(--ff-font-family-mono); color: var(--ff-color-text-secondary); }
    h1 { margin: 4px 0; font-size: 1.375rem; }
    h2 { margin: var(--ff-space-6) 0 var(--ff-space-1); font-size: 0.9375rem; }
    .last { margin: 0; font-size: 0.8125rem; }
    .muted { color: var(--ff-color-text-secondary); font-size: 0.8125rem; margin-block-start: 0; }
    .small { font-size: 0.75rem; }
    .warnings { color: var(--ff-color-status-warning-fg); }
    .timeline { list-style: none; margin: var(--ff-space-3) 0 0; padding: 0; }
    .step { position: relative; padding-inline-start: 2.25rem; padding-block-end: var(--ff-space-4); }
    .step::before { content: ''; position: absolute; inset-inline-start: calc(0.75rem - 1px); top: 1.6rem; bottom: 0; width: 2px; background: var(--ff-color-border-default); }
    .step:last-child::before { display: none; }
    .marker { position: absolute; inset-inline-start: 0; top: 0.2rem; display: grid; place-items: center; width: 1.5rem; height: 1.5rem; border-radius: 50%; font-size: 0.75rem; font-weight: 700; background: var(--ff-color-bg-subtle); border: 1px solid var(--ff-color-border-default); color: var(--ff-color-text-secondary); }
    .step-head { display: flex; flex-wrap: wrap; gap: var(--ff-space-2); align-items: center; }
    .kind { font-size: 0.6875rem; font-weight: 600; letter-spacing: 0.04em; text-transform: uppercase; color: var(--ff-color-text-secondary); }
    .target { font: 600 0.8125rem var(--ff-font-family-mono); }
    .file { font: 0.75rem var(--ff-font-family-mono); color: var(--ff-color-text-secondary); }
    .explain { margin: 2px 0 var(--ff-space-2); font-size: 0.8125rem; }
    .content { margin: 0; background: var(--ff-color-bg-surface); border: 1px solid var(--ff-color-border-default); border-radius: var(--ff-radius-card); padding: var(--ff-space-3); font: 0.75rem/1.5 var(--ff-font-family-mono); white-space: pre-wrap; max-height: 320px; overflow: auto; }
    .ignores, .actions { padding-inline-start: 1.2rem; font-size: 0.8125rem; }
    .ignores li, .actions li { margin-block: 4px; }
    .actions .muted { margin-inline-start: var(--ff-space-2); }
    .kv { display: grid; grid-template-columns: max-content 1fr; gap: 2px var(--ff-space-3); font-size: 0.75rem; margin: var(--ff-space-1) 0; }
    .kv dt { font-family: var(--ff-font-family-mono); color: var(--ff-color-text-secondary); }
    .kv dd { margin: 0; font-family: var(--ff-font-family-mono); overflow-wrap: anywhere; }
  `,
})
export class ScenarioDetailView {
  protected readonly store = inject(Store);
  protected readonly stepLabel = stepLabel;
  protected readonly statusLabel = statusLabel;
  protected readonly tone = tone;

  protected readonly lastResult = computed(() => {
    const id = this.store.scenarioId();
    return this.store.currentRun()?.scenarios.find((s) => s.id === id && s.status !== 'PENDING');
  });

  /** key1/key2-paren samenvoegen tot één leesbare regel. */
  protected readonly ignoreGroups = computed(() => {
    const s = this.store.scenario();
    if (!s) return [];
    const groups = new Map<string, { name: string; type: string; parts: Record<string, string> }>();
    for (const i of s.ignores) {
      const name = i.key.replace(/\.(key1|key2|key|pattern|margin)$/, '');
      const part = i.key.slice(name.length + 1) || 'value';
      const g = groups.get(name) ?? { name, type: i.type, parts: {} };
      g.parts[part] = i.value;
      groups.set(name, g);
    }
    return [...groups.values()].map((g) => ({
      name: g.name,
      type: g.type,
      text: g.parts['key1'] !== undefined ? `text between “${g.parts['key1']}” and “${g.parts['key2'] ?? '?'}”` : `“${g.parts['key'] ?? g.parts['value'] ?? ''}”`,
    }));
  });

  protected shortClass(c: string): string {
    return c?.split('.').pop() ?? '';
  }

  protected back(): void {
    this.store.view.set(this.store.currentRun() ? 'run' : 'home');
  }
}
