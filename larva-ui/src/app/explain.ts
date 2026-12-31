import { StepResult } from './api';
import { diffLines, DiffRow } from './diff';

/** Korte uitleg in gewone woorden waarom een stap faalde, afgeleid uit de diff. */
export interface WhatsWrong {
  sentence: string;
  more: number;
}

const XML_VALUE = /<([\w:.-]+)(?:\s[^>]*)?>([^<]*)<\/\1>/;
const JSON_VALUE = /"([^"]+)"\s*:\s*("(?:[^"\\]|\\.)*"|[^,}\]]+)/;

function text(row: DiffRow, side: 'left' | 'right'): string {
  return (row[side] ?? []).map((s) => s.text).join('').trim();
}

function clip(s: string, n = 60): string {
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}

export function whatsWrong(step: StepResult): WhatsWrong {
  if (!step.compared) {
    const first = (step.message ?? 'The step failed').split('\n').find((l) => l.trim()) ?? 'The step failed';
    return { sentence: clip(first, 200), more: 0 };
  }
  const rows = diffLines(step.expectedPrepared ?? step.expected ?? '', step.actualPrepared ?? step.actual ?? '', true).filter(
    (r) => r.kind !== 'same',
  );
  if (rows.length === 0) return { sentence: 'The structure differs from what was expected', more: 0 };
  const r = rows[0];
  const exp = text(r, 'left');
  const act = text(r, 'right');
  const more = rows.length - 1;
  if (r.kind === 'changed') {
    const xe = XML_VALUE.exec(exp);
    const xa = XML_VALUE.exec(act);
    if (xe && xa && xe[1] === xa[1]) return { sentence: `${xe[1]} was ${xa[2] || '(empty)'} but ${xe[2] || '(empty)'} was expected`, more };
    const je = JSON_VALUE.exec(exp);
    const ja = JSON_VALUE.exec(act);
    if (je && ja && je[1] === ja[1]) return { sentence: `${je[1]} was ${ja[2].trim()} but ${je[2].trim()} was expected`, more };
    return { sentence: `Got “${clip(act)}” where “${clip(exp)}” was expected`, more };
  }
  if (r.kind === 'removed') return { sentence: `Missing from the result: “${clip(exp)}”`, more };
  return { sentence: `Unexpected in the result: “${clip(act)}”`, more };
}

/** Namen van de delen die Larva negeerde (zichtbaar als IGNORE in de voorbereide verwachting). */
export function ignoredParts(step: StepResult): string[] {
  const src = step.expectedPrepared ?? '';
  if (!src.includes('IGNORE')) return [];
  const names = new Set<string>();
  for (const m of src.matchAll(/<([\w:.-]+)(?:\s[^>]*)?>[^<]*IGNORE[^<]*<\/\1>/g)) names.add(m[1]);
  for (const m of src.matchAll(/"([^"]+)"\s*:\s*"[^"]*IGNORE[^"]*"/g)) names.add(m[1]);
  return names.size ? [...names] : ['some parts'];
}
