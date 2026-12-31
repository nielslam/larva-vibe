import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

/** Basis-URL van de Larva Vibe REST-API (zelfde pad in de dev-server-proxy en in de container). */
export const API = '/iaf/larva-api';

export interface ApiInfo {
  api: string;
  apiVersion: string;
  frameworkVersion: string;
  instanceName: string;
  defaultTimeoutMs: number;
  defaultLogLevel: string;
  logLevels: string[];
  maxRunsKept: number;
}

export interface ScenarioRoot {
  name: string;
  directory: string;
  exists: boolean;
  default: boolean;
}

export interface TreeFolder {
  type: 'folder';
  name: string;
  path: string;
  scenarioCount: number;
  children: TreeNode[];
}

export interface TreeScenario {
  type: 'scenario';
  id: string;
  name: string;
  description: string;
  warnings: string[];
}

export type TreeNode = TreeFolder | TreeScenario;

export interface ScenarioList {
  root: string;
  directory: string;
  tree: TreeFolder;
  messages: string[];
}

export interface StepInfo {
  index: number | null;
  key?: string;
  target: string;
  action: string;
  direction?: 'read' | 'write';
  inline?: boolean;
  ignore?: boolean;
  value?: string;
  file?: string;
  content?: string | null;
  parameters?: Record<string, string>;
}

export interface ScenarioDetail extends TreeScenario {
  file: string;
  steps: StepInfo[];
  stepError?: string;
  actions: { name: string; className: string; settings: Record<string, string> }[];
  ignores: { type: string; key: string; value: string }[];
  scenarioProperties: Record<string, string>;
}

export type RunStatus = 'QUEUED' | 'RUNNING' | 'DONE' | 'ERROR';
export type ResultStatus = 'PENDING' | 'RUNNING' | 'OK' | 'FAILED' | 'AUTOSAVED' | 'SKIPPED';

export interface RunSummary {
  id: string;
  label: string | null;
  root: string;
  status: RunStatus;
  error: string | null;
  options: { logLevel: string; timeoutMs: number; multiThreaded: boolean; selection: string[] };
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  durationMs: number | null;
  counts: { total: number; passed: number; failed: number; autosaved: number; done: number };
  currentScenario: string | null;
  failedScenarios: string[];
  version: number;
}

export interface StepResult extends StepInfo {
  status: ResultStatus;
  message?: string;
  durationMs?: number;
  messages?: { description: string; content: string }[];
  compared?: boolean;
  diffMessage?: string;
  expected?: string;
  expectedPrepared?: string;
  actual?: string;
  actualPrepared?: string;
}

export interface ScenarioResult {
  id: string;
  description: string;
  status: ResultStatus;
  message: string | null;
  durationMs: number | null;
  warnings: string[];
  steps: StepResult[];
}

export interface RunDetail extends RunSummary {
  scenarios: ScenarioResult[];
  messages: { level: string; message: string }[];
}

export interface RunRequest {
  root?: string;
  scenarios: string[];
  logLevel?: string;
  timeoutMs?: number;
  multiThreaded?: boolean;
  label?: string;
}

@Injectable({ providedIn: 'root' })
export class LarvaApi {
  private readonly http = inject(HttpClient);

  info(): Observable<ApiInfo> {
    return this.http.get<ApiInfo>(`${API}/info`);
  }
  roots(): Observable<ScenarioRoot[]> {
    return this.http.get<ScenarioRoot[]>(`${API}/roots`);
  }
  scenarios(root?: string): Observable<ScenarioList> {
    return this.http.get<ScenarioList>(`${API}/scenarios`, { params: root ? { root } : {} });
  }
  scenario(id: string, root?: string): Observable<ScenarioDetail> {
    let params = new HttpParams().set('id', id);
    if (root) params = params.set('root', root);
    return this.http.get<ScenarioDetail>(`${API}/scenario`, { params });
  }
  runs(): Observable<RunSummary[]> {
    return this.http.get<RunSummary[]>(`${API}/runs`);
  }
  run(id: string): Observable<RunDetail> {
    return this.http.get<RunDetail>(`${API}/runs/${encodeURIComponent(id)}`);
  }
  output(id: string): Observable<string> {
    return this.http.get(`${API}/runs/${encodeURIComponent(id)}/output`, { responseType: 'text' });
  }
  start(request: RunRequest): Observable<RunSummary> {
    return this.http.post<RunSummary>(`${API}/runs`, request);
  }
}
