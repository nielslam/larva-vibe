/**
 * Rustige regel-diff (LCS) voor verwacht vs. werkelijk, met optioneel witruimte negeren.
 * Paren van gewijzigde regels krijgen een gemeenschappelijk voor- en achterstuk, zodat alleen het
 * verschil gemarkeerd wordt.
 */
export type RowKind = 'same' | 'changed' | 'removed' | 'added';

export interface Segment {
  text: string;
  mark: boolean;
}

export interface DiffRow {
  kind: RowKind;
  leftNo: number | null;
  rightNo: number | null;
  left: Segment[] | null;
  right: Segment[] | null;
}

const MAX_CELLS = 4_000_000;

export function diffLines(expected: string, actual: string, ignoreWhitespace: boolean): DiffRow[] {
  const a = splitLines(expected);
  const b = splitLines(actual);
  const norm = (s: string) => (ignoreWhitespace ? s.replace(/\s+/g, ' ').trim() : s);
  const na = a.map(norm);
  const nb = b.map(norm);

  // Gemeenschappelijk begin en eind overslaan: houdt de LCS-tabel klein.
  let start = 0;
  while (start < na.length && start < nb.length && na[start] === nb[start]) start++;
  let endA = na.length;
  let endB = nb.length;
  while (endA > start && endB > start && na[endA - 1] === nb[endB - 1]) {
    endA--;
    endB--;
  }

  const ops: ('=' | '-' | '+')[] = [];
  for (let i = 0; i < start; i++) ops.push('=');
  const n = endA - start;
  const m = endB - start;
  if (n * m > MAX_CELLS) {
    for (let i = 0; i < n; i++) ops.push('-');
    for (let j = 0; j < m; j++) ops.push('+');
  } else {
    const lcs: Uint32Array[] = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        lcs[i][j] = na[start + i] === nb[start + j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
      }
    }
    let i = 0;
    let j = 0;
    while (i < n || j < m) {
      if (i < n && j < m && na[start + i] === nb[start + j]) {
        ops.push('=');
        i++;
        j++;
      } else if (j < m && (i >= n || lcs[i][j + 1] >= lcs[i + 1][j])) {
        ops.push('+');
        j++;
      } else {
        ops.push('-');
        i++;
      }
    }
  }
  for (let i = endA; i < na.length; i++) ops.push('=');

  // Ops omzetten naar rijen; opeenvolgende - en + worden paarsgewijs 'changed'.
  const rows: DiffRow[] = [];
  let ia = 0;
  let ib = 0;
  let k = 0;
  while (k < ops.length) {
    if (ops[k] === '=') {
      rows.push({ kind: 'same', leftNo: ia + 1, rightNo: ib + 1, left: plain(a[ia]), right: plain(b[ib]) });
      ia++;
      ib++;
      k++;
      continue;
    }
    const removed: number[] = [];
    const added: number[] = [];
    while (k < ops.length && ops[k] !== '=') {
      if (ops[k] === '-') removed.push(ia++);
      else added.push(ib++);
      k++;
    }
    const pairs = Math.max(removed.length, added.length);
    for (let p = 0; p < pairs; p++) {
      const l = removed[p];
      const r = added[p];
      if (l !== undefined && r !== undefined) {
        const [left, right] = inline(a[l], b[r]);
        rows.push({ kind: 'changed', leftNo: l + 1, rightNo: r + 1, left, right });
      } else if (l !== undefined) {
        rows.push({ kind: 'removed', leftNo: l + 1, rightNo: null, left: [{ text: a[l], mark: true }], right: null });
      } else {
        rows.push({ kind: 'added', leftNo: null, rightNo: r + 1, left: null, right: [{ text: b[r], mark: true }] });
      }
    }
  }
  return rows;
}

function splitLines(s: string): string[] {
  const lines = (s ?? '').replace(/\r\n?/g, '\n').replace(/\t/g, '    ').split('\n');
  if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop();
  return lines;
}

function plain(text: string): Segment[] {
  return [{ text, mark: false }];
}

function inline(l: string, r: string): [Segment[], Segment[]] {
  // Inspringing telt niet mee: markeer alleen wat binnen de regel echt verschilt.
  const il = l.length - l.trimStart().length;
  const ir = r.length - r.trimStart().length;
  const lc = l.slice(il);
  const rc = r.slice(ir);
  let p = 0;
  while (p < lc.length && p < rc.length && lc[p] === rc[p]) p++;
  let s = 0;
  while (s < lc.length - p && s < rc.length - p && lc[lc.length - 1 - s] === rc[rc.length - 1 - s]) s++;
  const seg = (t: string, indent: number): Segment[] => {
    const c = t.slice(indent);
    return [
      { text: t.slice(0, indent) + c.slice(0, p), mark: false },
      { text: c.slice(p, c.length - s), mark: true },
      { text: c.slice(c.length - s), mark: false },
    ].filter((x) => x.text.length > 0);
  };
  return [seg(l, il), seg(r, ir)];
}

/** Rijen met alleen 'same' inklappen tot een contextblok, zoals bij een unified diff. */
export interface Fold {
  fold: true;
  count: number;
  rows: DiffRow[];
}

export function foldRows(rows: DiffRow[], context = 3): (DiffRow | Fold)[] {
  const out: (DiffRow | Fold)[] = [];
  let i = 0;
  while (i < rows.length) {
    if (rows[i].kind !== 'same') {
      out.push(rows[i++]);
      continue;
    }
    let j = i;
    while (j < rows.length && rows[j].kind === 'same') j++;
    const run = rows.slice(i, j);
    const head = i === 0 ? 0 : context;
    const tail = j === rows.length ? 0 : context;
    if (run.length > head + tail + 2) {
      out.push(...run.slice(0, head));
      out.push({ fold: true, count: run.length - head - tail, rows: run.slice(head, run.length - tail) });
      out.push(...run.slice(run.length - tail));
    } else {
      out.push(...run);
    }
    i = j;
  }
  return out;
}
