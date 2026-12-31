import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { FfCheckbox } from '@frankframework/ui-angular';
import { TreeFolder, TreeScenario } from './api';
import { Store } from './store';

/** Scenarioboom met vinkjes per map en scenario; klik op de naam opent de uitleg van het scenario. */
@Component({
  selector: 'lv-scenario-tree',
  imports: [FfCheckbox, NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (store.filteredTree(); as tree) {
      @if (tree.children.length === 0) {
        <p class="none">No scenarios match “{{ store.search() }}”.</p>
      }
      <ul class="tree" role="tree" aria-label="Scenarios">
        <ng-container [ngTemplateOutlet]="nodes" [ngTemplateOutletContext]="{ $implicit: tree, depth: 0 }" />
      </ul>
    }

    <ng-template #nodes let-folder let-depth="depth">
      @for (node of folder.children; track node.type + (node.type === 'folder' ? node.path : node.id)) {
        @if (node.type === 'folder') {
          <li role="treeitem" [attr.aria-expanded]="!isCollapsed(node)" class="folder">
            <div class="line" [style.padding-inline-start.px]="depth * 16">
              <button type="button" class="chev" [attr.aria-label]="(isCollapsed(node) ? 'Expand ' : 'Collapse ') + node.name" (click)="store.toggleCollapsed(node.path)">
                {{ isCollapsed(node) ? '▸' : '▾' }}
              </button>
              <ff-checkbox
                [checked]="store.folderState(node) === 'all'"
                [indeterminate]="store.folderState(node) === 'some'"
                (checkedChange)="store.toggle(store.idsIn(node), $event)"
                [aria-label]="'Select folder ' + node.name"
              />
              <button type="button" class="folder-name" (click)="store.toggleCollapsed(node.path)">
                <span aria-hidden="true">📁</span> {{ node.name }}
              </button>
              <span class="count">{{ node.scenarioCount }}</span>
            </div>
            @if (!isCollapsed(node)) {
              <ul role="group">
                <ng-container [ngTemplateOutlet]="nodes" [ngTemplateOutletContext]="{ $implicit: node, depth: depth + 1 }" />
              </ul>
            }
          </li>
        } @else {
          <li role="treeitem" class="scenario" [class.open]="store.view() === 'scenario' && store.scenarioId() === node.id">
            <div class="line" [style.padding-inline-start.px]="depth * 16 + 22">
              <ff-checkbox
                [checked]="store.selected().has(node.id)"
                (checkedChange)="store.toggle([node.id], $event)"
                [aria-label]="'Select ' + node.id"
              />
              <button type="button" class="scenario-name" (click)="store.openScenario(node.id)" [title]="'Show the steps of ' + node.id">
                <span class="name">{{ node.name }}
                  @if (lastStatus(node); as st) {
                    <span class="dot" [class]="'dot ' + st" [title]="'Last run: ' + st"></span>
                  }
                </span>
                <span class="desc">{{ node.description }}</span>
              </button>
            </div>
          </li>
        }
      }
    </ng-template>
  `,
  styles: `
    :host { display: block; }
    .tree, ul { list-style: none; margin: 0; padding: 0; }
    .line { display: flex; align-items: flex-start; gap: 6px; padding-block: 3px; padding-inline-end: 8px; border-radius: var(--ff-radius-control); }
    .line:hover { background: var(--ff-color-bg-hover); }
    .chev { border: 0; background: none; width: 16px; padding: 0; color: var(--ff-color-text-secondary); cursor: pointer; font-size: 0.75rem; line-height: 1.6rem; }
    ff-checkbox { padding-block-start: 3px; }
    .folder-name { border: 0; background: none; font: inherit; font-weight: 600; color: var(--ff-color-text-primary); cursor: pointer; padding: 2px 0; text-align: start; flex: 1; }
    .count { color: var(--ff-color-text-muted); font-size: 0.75rem; padding-block-start: 4px; }
    .scenario-name { border: 0; background: none; font: inherit; color: var(--ff-color-text-primary); cursor: pointer; padding: 1px 0; text-align: start; display: grid; min-width: 0; flex: 1; }
    .scenario-name:hover .name { text-decoration: underline; }
    .name { font-family: var(--ff-font-family-mono); font-size: 0.8125rem; display: inline-flex; align-items: center; gap: 6px; }
    .desc { color: var(--ff-color-text-secondary); font-size: 0.75rem; line-height: 1.35; overflow-wrap: anywhere; }
    .open > .line { background: var(--ff-color-nav-selected-bg); }
    .dot { width: 8px; height: 8px; border-radius: 50%; display: inline-block; }
    .dot.OK, .dot.AUTOSAVED { background: var(--ff-color-status-success-solid); }
    .dot.FAILED { background: var(--ff-color-status-error-solid); }
    .dot.RUNNING { background: var(--ff-color-status-info-solid); }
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
    return st === 'PENDING' ? undefined : st;
  }
}
