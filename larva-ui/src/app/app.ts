import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, ElementRef, HostListener, inject, viewChild } from '@angular/core';
import { FfAppLogo, FfButton, FfKbd, FfPageBanner, FfSearch, FfSelect, FfSkeleton, FfToggle } from '@frankframework/ui-angular';
import { RunView } from './run-view';
import { ScenarioDetailView } from './scenario-detail';
import { ScenarioTree } from './scenario-tree';
import { Store } from './store';
import { duration, statusLabel, tone } from './format';

@Component({
  selector: 'lv-root',
  imports: [
    FfAppLogo,
    FfButton,
    FfKbd,
    FfPageBanner,
    FfSearch,
    FfSelect,
    FfSkeleton,
    FfToggle,
    RunView,
    ScenarioDetailView,
    ScenarioTree,
    DatePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {
  protected readonly store = inject(Store);
  protected readonly duration = duration;
  protected readonly statusLabel = statusLabel;
  protected readonly tone = tone;
  private readonly searchBox = viewChild<ElementRef<HTMLElement>>('searchBox');
  private readonly runView = viewChild(RunView);
  private readonly help = viewChild<ElementRef<HTMLDialogElement>>('help');

  protected readonly timeoutOptions = [
    { value: '', label: 'Default' },
    { value: '2000', label: '2 seconds' },
    { value: '10000', label: '10 seconds' },
    { value: '30000', label: '30 seconds' },
    { value: '120000', label: '2 minutes' },
  ];

  /** Matrix scenario × run (oud → nieuw) uit de run-samenvattingen; geen API-wijziging nodig. */
  protected readonly matrix = computed(() => {
    const runs = [...this.store.runs()].filter((r) => r.status === 'DONE' && r.root === this.store.root()).reverse().slice(-30);
    const all = this.store.allScenarios();
    const rows = all.map((sc) => ({
      id: sc.id,
      label: sc.description || sc.id,
      cells: runs.map((r) => {
        const inRun = r.options.selection.length === 0 || r.options.selection.includes(sc.id);
        return !inRun ? 'skip' : r.failedScenarios.includes(sc.id) ? 'fail' : 'ok';
      }),
    }));
    return { runs, rows };
  });

  constructor() {
    void this.store.init();
  }

  protected logLevelOptions(): { value: string; label: string }[] {
    return (this.store.info()?.logLevels ?? []).map((l) => ({ value: l, label: l }));
  }

  protected rootOptions(): { value: string; label: string }[] {
    return this.store.roots().map((r) => ({ value: r.name, label: r.exists ? r.name : `${r.name} (missing)` }));
  }

  protected selectVisible(on: boolean): void {
    const ids = this.store.visibleIds();
    if (on) this.store.toggle(ids, true);
    else this.store.toggle(ids, false);
  }

  protected openHelp(): void {
    this.help()?.nativeElement.showModal();
  }

  protected toggleTheme(): void {
    this.store.theme.set(this.store.theme() === 'dark' ? 'light' : 'dark');
  }

  @HostListener('document:keydown', ['$event'])
  protected onKey(e: KeyboardEvent): void {
    const target = e.target as HTMLElement | null;
    const typing = !!target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      void this.store.run();
      return;
    }
    if (typing || e.ctrlKey || e.metaKey || e.altKey) {
      if (e.key === 'Escape' && typing) (target as HTMLElement).blur();
      return;
    }
    switch (e.key) {
      case '/':
        e.preventDefault();
        this.searchBox()?.nativeElement.querySelector('input')?.focus();
        break;
      case 'r':
        void this.store.run();
        break;
      case 'f':
        void this.store.rerunFailed();
        break;
      case 'a':
        this.store.advanced.set(!this.store.advanced());
        break;
      case 't':
        this.toggleTheme();
        break;
      case 'h':
        this.store.view.set('history');
        void this.store.loadRuns();
        break;
      case 'j':
        this.store.view.set('run');
        this.runView()?.moveFailed(1);
        break;
      case 'k':
        this.store.view.set('run');
        this.runView()?.moveFailed(-1);
        break;
      case '?':
        this.openHelp();
        break;
      case 'Escape':
        if (this.store.view() === 'scenario' || this.store.view() === 'history') {
          this.store.view.set(this.store.currentRun() ? 'run' : 'home');
        }
        break;
    }
  }
}
