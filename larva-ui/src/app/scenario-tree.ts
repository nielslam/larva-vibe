import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { FfCheckbox } from '@frankframework/ui-angular';
import { TreeFolder, TreeScenario } from './api';
import { Store } from './store';

/**
 * Rustige scenariolijst: de beschrijving is het label, de bestandsnaam staat er klein onder.
 * Klik = uitleg openen; ▶ bij hover = meteen draaien. Vinkjes alleen in kiesmodus.
 */
@Component({
  selector: 'lv-scenario-tree',
  imports: [FfCheckbox, NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (store.filteredTree(); as tree) {
      @if (tree.children.length === 0) {
        <p class="none">Nothing matches “{{ store.search() }}”.</p>
      }
      <ul class="tree" role="tree" aria-label="Scenarios">
        <ng-container [ngTemplateOutlet]="nodes" [ngTemplateOutletContext]="{ $implicit: tree, depth: 0 }" />
      </ul>
    }

    <ng-template #nodes let-folder let-depth="depth">
      @for (node of folder.children; track node.type + (node.type === 'folder' ? node.path : node.id)) {
        @if (node.type === 'folder') {
          <li role="treeitem" [attr.aria-expanded]="!isCollapsed(node)" class="folder">
            <div class="line folder-line" [style.padding-inline-start.px]="depth * 14">
              @if (store.selectMode()) {
                <ff-checkbox
                  [checked]="store.folderState(node) === 'all'"
                  [indeterminate]="store.folderState(node) === 'some'"
                  (checkedChange)="store.toggle(store.idsIn(node), $event)"
                  [aria-label]="'Select folder ' + node.name"
                />
              }
              <button type="button" class="folder-name" (click)="store.toggleCollapsed(node.path)">
                <span class="chev" aria-hidden="true">{{ isCollapsed(node) ? '▸' : '▾' }}</span>
                {{ node.name }}
                <span class="count">{{ node.scenarioCount }}</span>
                @if (failedIn(node); as n) { <span class="fails">{{ n }} failing</span> }
              </button>
              <button type="button" class="play" [disabled]="store.running()" (click)="store.run(store.idsIn(node), node.name)" [attr.aria-label]="'Run folder ' + node.name" [title]="'Run the ' + node.scenarioCount + ' scenarios in ' + node.name">▶</button>
            </div>
            @if (!isCollapsed(node)) {
              <ul role="group">
                <ng-container [ngTemplateOutlet]="nodes" [ngTemplateOutletContext]="{ $implicit: node, depth: depth + 1 }" />
              </ul>
            }
          </li>
        } @else {
          <li role="treeitem" class="scenario" [class.open]="store.view() === 'scenario' && store.scenarioId() === node.id">
            <div class="line" [style.padding-inline-start.px]="depth * 14 + 4">
              @if (store.selectMode()) {
                <ff-checkbox [checked]="store.selected().has(node.id)" (checkedChange)="store.toggle([node.id], $event)" [aria-label]="'Select ' + node.id" />
              } @else {
                <span class="dot" [class]="'dot ' + (lastStatus(node) ?? 'idle')" [title]="lastStatus(node) ? 'Last run: ' + lastStatus(node) : 'Not run yet'"></span>
              }
              <button type="button" class="scenario-name" (click)="store.openScenario(node.id)" [title]="node.description + ' (' + node.id + ')'">
                <span class="label">{{ node.description || node.name }}</span>
                <span class="sub">
                  <span class="id">{{ node.name }}</span>
                  @if (trend(node); as t) {
                    <span class="trend" [attr.aria-label]="'Recent runs: ' + t.join(', ')">
                      @for (r of t; track $index) { <i [class]="r"></i> }
                    </span>
                  }
                </span>
              </button>
              <button type="button" class="play" [disabled]="store.running()" (click)="store.run([node.id], node.id)" [attr.aria-label]="'Run ' + node.id" title="Run only this scenario">▶</button>
            </div>
          </li>
        }
      }
    </ng-template>
  `,
  styles: `
    :host { display: block; }
    .tree, ul { list-style: none; margin: 0; padding: 0; }
    .line { display: flex; align-items: flex-start; gap: 8px; padding: 5px 6px; border-radius: var(--ff-radius-control); }
    .line:hover { background: var(--ff-color-bg-hover); }
    .folder-line { align-items: center; margin-block-start: 6px; }
    .chev { display: inline-block; width: 12px; color: var(--ff-color-text-muted); font-size: 0.6875rem; }
    ff-checkbox { padding-block-start: 2px; }
    .folder-name { border: 0; background: none; font: inherit; font-size: 0.75rem; font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase; color: var(--ff-color-text-secondary); cursor: pointer; padding: 2px 0; text-align: start; flex: 1; display: inline-flex; align-items: center; gap: 6px; }
    .count { font-weight: 500; color: var(--ff-color-text-muted); }
    .fails { text-transform: none; letter-spacing: 0; font-weight: 600; color: var(--ff-color-status-error-fg); }
    .scenario-name { border: 0; background: none; font: inherit; color: var(--ff-color-text-primary); cursor: pointer; padding: 0; text-align: start; display: grid; gap: 1px; min-width: 0; flex: 1; }
    .label { font-size: 0.8125rem; line-height: 1.35; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
    .scenario-name:hover .label { text-decoration: underline; }
    .sub { display: flex; align-items: center; gap: 8px; }
    .id { font: 0.6875rem var(--ff-font-family-mono); color: var(--ff-color-text-muted); }
    .trend { display: inline-flex; gap: 2px; }
    .trend i { width: 4px; height: 10px; border-radius: 1px; }
    .trend i.ok { background: var(--ff-color-status-success-solid); opacity: 0.7; }
    .trend i.fail { background: var(--ff-color-status-error-solid); }
    .open > .line { background: var(--ff-color-nav-selected-bg); }
    .dot { flex: none; width: 8px; height: 8px; margin-block-start: 6px; border-radius: 50%; display: inline-block; border: 1px solid var(--ff-color-border-control); }
    .dot.OK, .dot.AUTOSAVED { background: var(--ff-color-status-success-solid); border-color: transparent; }
    .dot.FAILED { background: var(--ff-color-status-error-solid); border-color: transparent; }
    .dot.RUNNING { background: var(--ff-color-status-info-solid); border-color: transparent; }
    .play { flex: none; visibility: hidden; border: 0; background: none; color: var(--ff-color-text-secondary); cursor: pointer; font-size: 0.6875rem; width: 22px; height: 22px; border-radius: 50%; }
    .play:hover:not(:disabled) { background: var(--ff-color-brand-yellow-default); color: #111; }
    .play:disabled { cursor: default; }
    .line:hover .play, .play:focus-visible { visibility: visible; }
    .none { color: var(--ff-color-text-secondary); padding: var(--ff-space-3); }
  `,
})
export class ScenarioTree {
  protected readonly store = inject(Store);

  private readonly statusById = computed(() => {
    const m = new Map<string, string>();
    this.store.currentRun()?.scenarios.forEach((s) => m.set(s.id, s.status));
    return m;
  });

  protected isCollapsed(folder: TreeFolder): boolean {
    return !this.store.search() && this.store.collapsed().has(folder.path);
  }

  protected lastStatus(s: TreeScenario): string | undefined {
    const st = this.statusById().get(s.id);
    if (st && st !== 'PENDING') return st;
    const last = this.store.trend().get(s.id)?.at(-1);
    return last === 'ok' ? 'OK' : last === 'fail' ? 'FAILED' : undefined;
  }

  protected failedIn(folder: TreeFolder): number {
    const st = this.statusById();
    return this.store.idsIn(folder).filter((id) => st.get(id) === 'FAILED').length;
  }

  protected trend(s: TreeScenario): ('ok' | 'fail')[] | null {
    const t = this.store.trend().get(s.id);
    return t && t.length > 1 ? t.slice(-10) : null;
  }
}
