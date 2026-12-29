/**
 * Client-side search over epochs and objects.
 *
 * Scoring (per entry, best over name and aliases): exact 100, prefix 85,
 * word-start 70, substring 50, in-order subsequence (≥ 3 chars) ≤ 25 — used only
 * as a typo fallback when nothing matches directly; aliases
 * score 5 less than the name. Case- and diacritic-insensitive.
 *
 * Designed for the few dozen Phase 2 entries; Phase 8 swaps the implementation
 * for a worker-backed index over the catalogues behind the same functions.
 */

import type { Epoch } from '@/content/epochs';
import type { ObjectInfo, ObjectKind } from '@/content/objects';
import type { Provenance } from '@/layers/Layer';

export type ResultKind = 'epoch' | ObjectKind;

export interface SearchEntry {
  id: string;
  kind: ResultKind;
  name: string;
  aliases: readonly string[];
  /** Secondary line, e.g. "372 kyr after the Big Bang" or "Spiral galaxy". */
  detail: string;
  provenance: Provenance;
  sample?: boolean;
  uncertain?: boolean;
}

export interface SearchMatch {
  /** The text that matched (the name or one alias). */
  text: string;
  isAlias: boolean;
  /** Matched character range in `text` for highlighting (contiguous matches only). */
  start: number;
  end: number;
}

export interface SearchResult {
  entry: SearchEntry;
  score: number;
  match: SearchMatch;
}

export const GROUP_ORDER: readonly ResultKind[] = [
  'epoch',
  'galaxy',
  'star',
  'planet',
  'nebula',
  'cluster',
  'structure',
];

export const GROUP_LABEL: Record<ResultKind, string> = {
  epoch: 'Epochs',
  galaxy: 'Galaxies',
  star: 'Stars',
  planet: 'Planets',
  nebula: 'Nebulae',
  cluster: 'Star clusters',
  structure: 'Large-scale structure',
};

export const normalize = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();

export function buildIndex(
  epochs: readonly Epoch[],
  epochAliases: Readonly<Record<string, readonly string[]>>,
  epochDetail: (e: Epoch) => string,
  objects: readonly ObjectInfo[],
): SearchEntry[] {
  return [
    ...epochs.map<SearchEntry>((e) => ({
      id: e.id,
      kind: 'epoch',
      name: e.label,
      aliases: [e.short, ...(epochAliases[e.id] ?? [])].filter((a) => a !== e.label),
      detail: epochDetail(e),
      provenance: e.provenance,
      ...(e.uncertain ? { uncertain: true } : {}),
    })),
    ...objects.map<SearchEntry>((o) => ({
      id: o.id,
      kind: o.kind,
      name: o.name,
      aliases: o.aliases,
      detail: o.typeLabel,
      provenance: o.provenance,
      sample: o.sample,
    })),
  ];
}

/** Catalogues bring tens of thousands of texts: normalise each once. */
const normalized = new Map<string, string>();
const cachedNormalize = (s: string): string => {
  let t = normalized.get(s);
  if (t === undefined) normalized.set(s, (t = normalize(s)));
  return t;
};

/** Score one text against a normalised query; null if no match. */
function scoreText(text: string, q: string): { score: number; start: number; end: number } | null {
  const t = cachedNormalize(text);
  if (t === q) return { score: 100, start: 0, end: text.length };
  // catalogue numbers typed without the space: "ngc224"
  if (/\d/.test(q) && t.replace(' ', '') === q) return { score: 98, start: 0, end: text.length };
  if (t.startsWith(q)) return { score: 85, start: 0, end: q.length };
  const word = t.search(new RegExp(`(^|[\\s\\-·(])${escapeRe(q)}`));
  if (word >= 0) {
    const start = t[word] === q[0] ? word : word + 1;
    return { score: 70, start, end: start + q.length };
  }
  const sub = t.indexOf(q);
  if (sub >= 0) return { score: 50, start: sub, end: sub + q.length };
  if (q.length >= 3) {
    // in-order subsequence, penalised by gaps
    let i = 0;
    let gaps = 0;
    let last = -1;
    for (let j = 0; j < t.length && i < q.length; j++) {
      if (t[j] === q[i]) {
        if (last >= 0) gaps += j - last - 1;
        last = j;
        i++;
      }
    }
    if (i === q.length) return { score: Math.max(5, 25 - gaps), start: -1, end: -1 };
  }
  return null;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function search(index: readonly SearchEntry[], query: string, limit = 20): SearchResult[] {
  const q = normalize(query);
  if (!q) return [];
  const results: SearchResult[] = [];
  for (const entry of index) {
    let best: SearchResult | null = null;
    const texts: Array<[string, boolean]> = [
      [entry.name, false],
      ...entry.aliases.map((a) => [a, true] as [string, boolean]),
    ];
    for (const [text, isAlias] of texts) {
      const s = scoreText(text, q);
      if (!s) continue;
      const score = s.score - (isAlias ? 5 : 0);
      if (!best || score > best.score) {
        best = { entry, score, match: { text, isAlias, start: s.start, end: s.end } };
      }
    }
    if (best) results.push(best);
  }
  // Loose subsequence matches (score < 50) are a typo fallback only: they are
  // noise when anything matches directly (e.g. "star" ⊂ "laST scAtteRing").
  if (results.some((r) => r.score >= 45)) {
    for (let i = results.length - 1; i >= 0; i--) if (results[i]!.score < 45) results.splice(i, 1);
  }
  results.sort(
    (a, b) =>
      b.score - a.score ||
      a.entry.name.length - b.entry.name.length ||
      a.entry.name.localeCompare(b.entry.name),
  );
  return results.slice(0, limit);
}

export interface ResultGroup {
  kind: ResultKind;
  label: string;
  results: SearchResult[];
}

/** Groups in a fixed order; within a group, by score. The best group comes first. */
export function groupResults(results: readonly SearchResult[]): ResultGroup[] {
  const groups = GROUP_ORDER.map<ResultGroup>((kind) => ({
    kind,
    label: GROUP_LABEL[kind],
    results: results.filter((r) => r.entry.kind === kind),
  })).filter((g) => g.results.length > 0);
  // the group holding the overall best match goes first
  const top = results[0]?.entry.kind;
  return top
    ? [...groups.filter((g) => g.kind === top), ...groups.filter((g) => g.kind !== top)]
    : groups;
}
