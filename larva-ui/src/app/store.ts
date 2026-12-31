import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import {
  ApiInfo,
  LarvaApi,
  RunDetail,
  RunSummary,
  ScenarioDetail,
  ScenarioList,
  ScenarioRoot,
  TreeFolder,
  TreeNode,
  TreeScenario,
} from './api';

export type View = 'home' | 'run' | 'scenario' | 'history';
export type Theme = 'light' | 'dark';

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* privémodus: niet erg */
  }
}

export function errorText(e: unknown): string {
  if (e instanceof HttpErrorResponse) {
    if (e.status === 0) return 'The Frank!Framework is not reachable. Is the container running (docker compose up -d)?';
    if (e.status === 401 || e.status === 403) return 'Not allowed: Larva needs a user with the IbisTester role.';
    const body = e.error as { error?: string } | string | null;
    if (body && typeof body === 'object' && body.error) return body.error;
    return `${e.status} ${e.statusText}`;
  }
  return String(e);
}

/** Alle schermstatus van Larva Vibe op één plek, met signals. */
@Injectable({ providedIn: 'root' })
export class Store {
  private readonly api = inject(LarvaApi);

  readonly info = signal<ApiInfo | null>(null);
  readonly roots = signal<ScenarioRoot[]>([]);
  readonly root = signal<string | null>(null);
  readonly list = signal<ScenarioList | null>(null);
  readonly loadingTree = signal(false);
  readonly error = signal<string | null>(null);

  readonly selected = signal<ReadonlySet<string>>(new Set());
  readonly search = signal('');
  /** Kiesmodus: alleen dan zijn er vinkjes. Anders draait Run alles (of alles wat de zoekterm toont). */
  readonly selectMode = signal(false);
  readonly collapsed = signal<ReadonlySet<string>>(new Set());

  readonly view = signal<View>('home');
  readonly advanced = signal(read('larva-vibe:advanced') === 'true');
  readonly theme = signal<Theme>(document.documentElement.dataset['theme'] === 'dark' ? 'dark' : 'light');

  readonly logLevel = signal<string | null>(null);
  readonly timeoutMs = signal<number | null>(null);
  readonly multiThreaded = signal(false);

  readonly runs = signal<RunSummary[]>([]);
  readonly currentRun = signal<RunDetail | null>(null);
  readonly starting = signal(false);

  readonly scenarioId = signal<string | null>(null);
  readonly scenario = signal<ScenarioDetail | null>(null);
  readonly scenarioLoading = signal(false);

  private pollTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    effect(() => {
      const t = this.theme();
      document.documentElement.dataset['theme'] = t;
      write('larva-vibe:theme', t);
    });
    effect(() => write('larva-vibe:advanced', String(this.advanced())));
  }

  /** Alle scenario's in de huidige root, in boomvolgorde. */
  readonly allScenarios = computed<TreeScenario[]>(() => {
    const out: TreeScenario[] = [];
    const walk = (n: TreeNode) => (n.type === 'scenario' ? out.push(n) : n.children.forEach(walk));
    const tree = this.list()?.tree;
    if (tree) walk(tree);
    return out;
  });

  /** Boom gefilterd op de zoekterm (naam, pad of beschrijving). */
  readonly filteredTree = computed<TreeFolder | null>(() => {
    const tree = this.list()?.tree;
    const q = this.search().trim().toLowerCase();
    if (!tree || !q) return tree ?? null;
    const filter = (f: TreeFolder): TreeFolder | null => {
      const children: TreeNode[] = [];
      for (const c of f.children) {
        if (c.type === 'folder') {
          const sub = f.path === '' && c.name.toLowerCase().includes(q) ? c : filter(c);
          if (sub) children.push(sub);
        } else if (c.id.toLowerCase().includes(q) || c.description.toLowerCase().includes(q)) {
          children.push(c);
        }
      }
      return children.length || f.path === '' ? { ...f, children } : null;
    };
    return filter(tree);
  });

  readonly visibleIds = computed(() => {
    const out: string[] = [];
    const walk = (n: TreeNode) => (n.type === 'scenario' ? out.push(n.id) : n.children.forEach(walk));
    const t = this.filteredTree();
    if (t) walk(t);
    return out;
  });

  readonly selectionCount = computed(() => this.selected().size);

  /** Wat de grote Run-knop nu draait: de selectie (kiesmodus), de zoekresultaten, of alles. */
  readonly runTarget = computed<string[]>(() => {
    if (this.selectMode()) return this.allScenarios().map((s) => s.id).filter((id) => this.selected().has(id));
    if (this.search().trim()) return this.visibleIds();
    return this.allScenarios().map((s) => s.id);
  });

  readonly runLabel = computed(() => {
    const n = this.runTarget().length;
    const all = this.allScenarios().length;
    if (n === 0) return this.selectMode() ? 'Tick scenarios to run' : 'Nothing to run';
    if (n === all) return all === 1 ? 'Run the scenario' : `Run all ${all}`;
    if (this.selectMode()) return n === 1 ? 'Run 1 selected' : `Run ${n} selected`;
    return n === 1 ? 'Run 1 match' : `Run ${n} matches`;
  });

  /** Uitslag per scenario over de bewaarde runs heen, oud → nieuw (alleen afgeronde runs). */
  readonly trend = computed(() => {
    const all = this.allScenarios().map((s) => s.id);
    const m = new Map<string, ('ok' | 'fail')[]>();
    for (const r of [...this.runs()].reverse()) {
      if (r.status !== 'DONE' || r.root !== (this.root() ?? r.root)) continue;
      const failed = new Set(r.failedScenarios);
      for (const id of r.options.selection.length ? r.options.selection : all) {
        const list = m.get(id) ?? [];
        list.push(failed.has(id) ? 'fail' : 'ok');
        m.set(id, list);
      }
    }
    return m;
  });
  readonly running = computed(() => {
    const r = this.currentRun();
    return !!r && (r.status === 'RUNNING' || r.status === 'QUEUED');
  });

  async init(): Promise<void> {
    try {
      const [info, roots] = await Promise.all([firstValueFrom(this.api.info()), firstValueFrom(this.api.roots())]);
      this.info.set(info);
      this.roots.set(roots);
      const preferred = read('larva-vibe:root');
      const root = roots.find((r) => r.name === preferred && r.exists) ?? roots.find((r) => r.default) ?? roots.find((r) => r.exists);
      this.root.set(root?.name ?? null);
      await Promise.all([this.loadTree(), this.loadRuns()]);
      const latest = this.runs()[0];
      if (latest) {
        await this.openRun(latest.id, false);
      }
    } catch (e) {
      this.error.set(errorText(e));
    }
  }

  async chooseRoot(name: string): Promise<void> {
    this.root.set(name);
    write('larva-vibe:root', name);
    this.selected.set(new Set());
    await this.loadTree();
  }

  async loadTree(): Promise<void> {
    this.loadingTree.set(true);
    try {
      const list = await firstValueFrom(this.api.scenarios(this.root() ?? undefined));
      this.list.set(list);
      this.error.set(null);
      if (this.selected().size === 0) {
        this.selected.set(new Set(this.allScenarios().map((s) => s.id)));
      }
    } catch (e) {
      this.error.set(errorText(e));
    } finally {
      this.loadingTree.set(false);
    }
  }

  async loadRuns(): Promise<void> {
    try {
      this.runs.set(await firstValueFrom(this.api.runs()));
    } catch (e) {
      this.error.set(errorText(e));
    }
  }

  // ---- selectie ----------------------------------------------------------------------------------------

  idsIn(folder: TreeFolder): string[] {
    const out: string[] = [];
    const walk = (n: TreeNode) => (n.type === 'scenario' ? out.push(n.id) : n.children.forEach(walk));
    walk(folder);
    return out;
  }

  folderState(folder: TreeFolder): 'all' | 'some' | 'none' {
    const ids = this.idsIn(folder);
    const sel = this.selected();
    const n = ids.filter((id) => sel.has(id)).length;
    return n === 0 ? 'none' : n === ids.length ? 'all' : 'some';
  }

  toggle(ids: string[], on: boolean): void {
    const next = new Set(this.selected());
    ids.forEach((id) => (on ? next.add(id) : next.delete(id)));
    this.selected.set(next);
  }

  selectOnly(ids: string[]): void {
    this.selected.set(new Set(ids));
  }

  toggleCollapsed(path: string): void {
    const next = new Set(this.collapsed());
    if (next.has(path)) next.delete(path);
    else next.add(path);
    this.collapsed.set(next);
  }

  // ---- runs --------------------------------------------------------------------------------------------

  async run(ids?: string[], label?: string): Promise<void> {
    const scenarios = ids ?? this.runTarget();
    if (scenarios.length === 0 || this.starting()) return;
    this.starting.set(true);
    try {
      const all = this.allScenarios().length;
      const summary = await firstValueFrom(
        this.api.start({
          root: this.root() ?? undefined,
          scenarios: scenarios.length === all && !ids ? [] : scenarios,
          logLevel: this.advanced() ? (this.logLevel() ?? undefined) : undefined,
          timeoutMs: this.advanced() ? (this.timeoutMs() ?? undefined) : undefined,
          multiThreaded: this.advanced() ? this.multiThreaded() : false,
          label: label ?? (scenarios.length === all ? 'All scenarios' : scenarios.length === 1 ? scenarios[0] : `${scenarios.length} scenarios`),
        }),
      );
      this.error.set(null);
      await this.openRun(summary.id, true);
      await this.loadRuns();
    } catch (e) {
      this.error.set(errorText(e));
    } finally {
      this.starting.set(false);
    }
  }

  async rerunFailed(): Promise<void> {
    const run = this.currentRun();
    if (!run || run.failedScenarios.length === 0) return;
    await this.run(run.failedScenarios, `Rerun failed (${run.failedScenarios.length})`);
  }

  async openRun(id: string, show = true): Promise<void> {
    this.stopPolling();
    try {
      const run = await firstValueFrom(this.api.run(id));
      this.currentRun.set(run);
      if (show) this.view.set('run');
      else if (this.view() === 'home') this.view.set('run');
      if (run.status === 'RUNNING' || run.status === 'QUEUED') this.poll(id);
    } catch (e) {
      this.error.set(errorText(e));
    }
  }

  private poll(id: string): void {
    this.pollTimer = setTimeout(async () => {
      try {
        const run = await firstValueFrom(this.api.run(id));
        if (this.currentRun()?.id !== id) return;
        this.currentRun.set(run);
        if (run.status === 'RUNNING' || run.status === 'QUEUED') {
          this.poll(id);
        } else {
          await this.loadRuns();
        }
      } catch (e) {
        this.error.set(errorText(e));
        this.poll(id);
      }
    }, 600);
  }

  private stopPolling(): void {
    if (this.pollTimer) clearTimeout(this.pollTimer);
    this.pollTimer = null;
  }

  // ---- scenario-detail ---------------------------------------------------------------------------------

  async openScenario(id: string): Promise<void> {
    this.scenarioId.set(id);
    this.view.set('scenario');
    this.scenarioLoading.set(true);
    try {
      this.scenario.set(await firstValueFrom(this.api.scenario(id, this.root() ?? undefined)));
    } catch (e) {
      this.scenario.set(null);
      this.error.set(errorText(e));
    } finally {
      this.scenarioLoading.set(false);
    }
  }
}
