import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { FfToggle } from '@frankframework/ui-angular';
import { DiffRow, Fold, diffLines, foldRows } from './diff';

/** Verwacht vs. werkelijk naast elkaar, met alleen de verschillen gemarkeerd. */
@Component({
  selector: 'lv-diff-view',
  imports: [FfToggle],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="bar">
      <span class="legend">
        <span class="key key-exp">Expected</span>
        <span class="key key-act">Actual</span>
        @if (changes() === 0) {
          <span class="muted">No line differences{{ ignoreWs() ? ' (whitespace ignored)' : '' }}: Larva compares the structure, not the layout.</span>
        } @else {
          <span class="muted">{{ changes() }} {{ changes() === 1 ? 'line differs' : 'lines differ' }}</span>
        }
      </span>
      @if (options()) {
        <ff-toggle [checked]="ignoreWs()" (checkedChange)="ignoreWs.set($event)">Ignore whitespace</ff-toggle>
      }
    </div>
    <div class="diff" role="table" aria-label="Expected versus actual">
      <div class="row head" role="row">
        <span role="columnheader" class="no"></span>
        <span role="columnheader">Expected <small>{{ expectedLabel() }}</small></span>
        <span role="columnheader" class="no"></span>
        <span role="columnheader">Actual <small>{{ actualLabel() }}</small></span>
      </div>
      @for (item of view(); track $index) {
        @if (isFold(item)) {
          <button type="button" class="fold" (click)="unfold(item)">
            ⋯ {{ item.count }} unchanged {{ item.count === 1 ? 'line' : 'lines' }} (show)
          </button>
        } @else {
          <div class="row" role="row" [class]="'row ' + item.kind">
            <span class="no" role="cell">{{ item.leftNo ?? '' }}</span>
            <span class="cell left" role="cell"
              >@if (item.left) {@for (s of item.left; track $index) {<span [class.mark]="s.mark">{{ s.text }}</span>}}</span
            >
            <span class="no" role="cell">{{ item.rightNo ?? '' }}</span>
            <span class="cell right" role="cell"
              >@if (item.right) {@for (s of item.right; track $index) {<span [class.mark]="s.mark">{{ s.text }}</span>}}</span
            >
          </div>
        }
      }
    </div>
  `,
  styles: `
    :host { display: block; min-width: 0; }
    .bar { display: flex; align-items: center; justify-content: space-between; gap: var(--ff-space-3); flex-wrap: wrap; margin-block-end: var(--ff-space-2); font-size: 0.8125rem; }
    .legend { display: inline-flex; gap: var(--ff-space-3); align-items: center; flex-wrap: wrap; }
    .key { display: inline-flex; align-items: center; gap: 6px; font-weight: 600; }
    .key::before { content: ''; width: 10px; height: 10px; border-radius: 2px; }
    .key-exp::before { background: var(--lv-del-strong); }
    .key-act::before { background: var(--lv-add-strong); }
    .muted { color: var(--ff-color-text-secondary); }
    .diff { border: 1px solid var(--ff-color-border-default); border-radius: var(--ff-radius-card); overflow: auto; max-height: 60vh; background: var(--ff-color-bg-surface); font: 0.8125rem/1.55 var(--ff-font-family-mono); }
    .row { display: grid; grid-template-columns: 3rem minmax(0, 1fr) 3rem minmax(0, 1fr); min-width: 720px; }
    .row.head { position: sticky; top: 0; z-index: 1; background: var(--ff-color-bg-subtle); font: 600 0.75rem/2 var(--ff-font-family-sans); border-block-end: 1px solid var(--ff-color-border-default); }
    .row.head small { font-weight: 400; color: var(--ff-color-text-secondary); }
    .no { text-align: end; padding-inline: 6px; color: var(--ff-color-text-muted); user-select: none; border-inline-end: 1px solid var(--ff-color-border-default); }
    .cell { white-space: pre-wrap; overflow-wrap: anywhere; padding-inline: 8px; }
    .changed .left, .removed .left { background: var(--lv-del); }
    .changed .right, .added .right { background: var(--lv-add); }
    .mark { border-radius: 2px; }
    .left .mark { background: var(--lv-del-strong); }
    .right .mark { background: var(--lv-add-strong); }
    .removed .right, .added .left { background: repeating-linear-gradient(135deg, transparent 0 6px, var(--ff-color-bg-subtle) 6px 8px); }
    .fold { display: block; width: 100%; min-width: 720px; text-align: start; padding: 2px 3.5rem; border: 0; border-block: 1px dashed var(--ff-color-border-default); background: var(--ff-color-bg-subtle); color: var(--ff-color-text-secondary); font: 0.75rem/1.8 var(--ff-font-family-sans); cursor: pointer; }
    .fold:hover { color: var(--ff-color-text-primary); }
  `,
})
export class DiffView {
  readonly expected = input.required<string>();
  readonly actual = input.required<string>();
  readonly expectedLabel = input('');
  readonly actualLabel = input('');
  /** Technische schakelaars (witruimte) alleen tonen in Advanced. */
  readonly options = input(false);
  protected readonly ignoreWs = signal(true);
  private readonly expandAll = signal(false);

  protected readonly rows = computed<DiffRow[]>(() => diffLines(this.expected(), this.actual(), this.ignoreWs()));
  protected readonly changes = computed(() => this.rows().filter((r) => r.kind !== 'same').length);
  protected readonly view = computed<(DiffRow | Fold)[]>(() => (this.expandAll() ? this.rows() : foldRows(this.rows())));

  protected isFold(item: DiffRow | Fold): item is Fold {
    return 'fold' in item;
  }

  protected unfold(_item: Fold): void {
    this.expandAll.set(true);
  }
}
