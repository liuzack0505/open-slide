import { type BriefSource, emptyBrief, isFilledSource, type StoryBrief } from './brief.ts';

type TextKey = 'topic' | 'audience' | 'report' | 'readyBy' | 'length' | 'theme' | 'previousDecks';
type TextLine = { key: TextKey; label: string; blank: 'keep' | 'omit' | 'none' };

const TEXT_LINES: TextLine[] = [
  { key: 'topic', label: 'Topic', blank: 'keep' },
  { key: 'audience', label: 'Audience', blank: 'keep' },
  { key: 'report', label: 'Report', blank: 'keep' },
  { key: 'readyBy', label: 'Ready by', blank: 'omit' },
  { key: 'length', label: 'Length', blank: 'omit' },
  { key: 'theme', label: 'Theme', blank: 'none' },
];
const PREVIOUS_DECKS: TextLine = { key: 'previousDecks', label: 'Previous decks', blank: 'none' };
const PLAN_ID = 'Plan id';
const REVIEW = 'Review';
const STRUCTURE = 'Draft structure';
const SOURCES = 'Sources';

const TEXT_BY_LABEL = new Map(
  [...TEXT_LINES, PREVIOUS_DECKS].map((line) => [line.label.toLowerCase(), line]),
);
const KNOWN_KEYS = new Set<string>([
  ...TEXT_BY_LABEL.keys(),
  ...[PLAN_ID, STRUCTURE, SOURCES].map((k) => k.toLowerCase()),
]);
const REVIEW_WAITING_RE = /^waiting(?:\s+\(patch (\d+)\))?$/i;

const INDENTED_RE = /^\s{2,}\S/;
const SOURCE_RE = /^-\s+([^:\s]+):(.*?)(?:\s+—\s+(.*))?$/;

const oneLine = (s: string) => s.replace(/\s*\n\s*/g, ' ').trim();

function keyLine(line: string): { key: string; value: string } | null {
  const m = /^([A-Za-z][A-Za-z ]*?):\s?(.*)$/.exec(line);
  return m ? { key: m[1].trim().toLowerCase(), value: m[2].trim() } : null;
}

function splitPlan(markdown: string): { header: string; body: string } {
  const match = /^## /m.exec(markdown);
  if (!match) return { header: markdown, body: '' };
  return { header: markdown.slice(0, match.index), body: markdown.slice(match.index) };
}

export type PlanReview = { patch: number | null };

// The skills write `Review: waiting` when planning stops for the user, and
// `Review: waiting (patch <n>)` when a patch does.
export function parsePlanReview(markdown: string): PlanReview | null {
  for (const line of splitPlan(markdown).header.split(/\r?\n/)) {
    const kv = keyLine(line);
    if (kv?.key !== REVIEW.toLowerCase()) continue;
    const m = REVIEW_WAITING_RE.exec(kv.value);
    if (m) return { patch: m[1] ? Number(m[1]) : null };
  }
  return null;
}

function parseSourceLine(line: string): BriefSource | null {
  const m = SOURCE_RE.exec(line);
  if (!m) return null;
  const tail = (m[3] ?? '').trim();
  const files = /(?:^|;\s*)files:(.*)$/.exec(tail);
  const session = /^session=([\w-]+)/.exec(m[2].trim())?.[1] ?? '';
  return {
    host: m[1],
    session,
    path: session ? '' : m[2].trim(),
    fetch: (files ? tail.slice(0, files.index) : tail).trim(),
    files: session
      ? []
      : (files?.[1] ?? '')
          .split(',')
          .map((f) => f.trim())
          .filter(Boolean),
  };
}

export function parseBriefHeader(markdown: string): StoryBrief {
  const brief = emptyBrief();
  let block: 'structure' | 'sources' | null = null;
  const structure: string[] = [];
  for (const line of splitPlan(markdown).header.split(/\r?\n/)) {
    if (block === 'structure' && INDENTED_RE.test(line)) {
      structure.push(line.replace(/^\s{2}/, ''));
      continue;
    }
    if (block === 'sources') {
      const source = parseSourceLine(line.trim());
      if (source) {
        brief.sources.push(source);
        continue;
      }
    }
    block = null;
    const title = /^#\s+(.*)$/.exec(line);
    if (title) {
      brief.title = title[1].trim();
      continue;
    }
    const kv = keyLine(line);
    if (!kv) continue;
    const text = TEXT_BY_LABEL.get(kv.key);
    if (text) {
      brief[text.key] = text.blank === 'none' && kv.value === 'none' ? '' : kv.value;
    } else if (kv.key === PLAN_ID.toLowerCase()) {
      brief.planId = kv.value;
    } else if (kv.key === STRUCTURE.toLowerCase()) {
      if (kv.value) structure.push(kv.value);
      block = 'structure';
    } else if (kv.key === SOURCES.toLowerCase()) {
      block = 'sources';
    }
  }
  brief.structure = structure.join('\n').trim();
  return brief;
}

function sourceLine(s: BriefSource): string {
  const parts: string[] = [];
  if (oneLine(s.fetch)) parts.push(oneLine(s.fetch));
  const files = (s.session ? [] : s.files).map((f) => f.replace(/,/g, ' ').trim()).filter(Boolean);
  if (files.length) parts.push(`files: ${files.join(', ')}`);
  const tail = parts.length ? ` — ${parts.join('; ')}` : '';
  return `- ${s.host}:${s.session ? `session=${s.session}` : oneLine(s.path)}${tail}`;
}

function textLine({ key, label, blank }: TextLine, brief: StoryBrief): string | null {
  const value = oneLine(brief[key]);
  if (value || blank === 'keep') return `${label}: ${value}`;
  return blank === 'none' ? `${label}: none` : null;
}

// Lines the brief does not own, such as `Icon set:`, `Slides:` or `Patched:`
// that the skills add later, must survive every save from the form.
function keptHeaderLines(header: string): string[] {
  const kept: string[] = [];
  let inOwnedBlock = false;
  for (const line of header.split(/\r?\n/)) {
    if (/^#\s/.test(line)) continue;
    if (inOwnedBlock && (INDENTED_RE.test(line) || /^-\s/.test(line))) continue;
    inOwnedBlock = false;
    const kv = keyLine(line);
    if (kv && KNOWN_KEYS.has(kv.key)) {
      inOwnedBlock = true;
      continue;
    }
    // `Review: on` and `Review: off` are a choice the brief no longer has.
    if (kv?.key === REVIEW.toLowerCase() && !REVIEW_WAITING_RE.test(kv.value)) continue;
    if (line.trim()) kept.push(line);
  }
  return kept;
}

export function serializeBriefHeader(brief: StoryBrief, previousHeader = ''): string {
  const title = oneLine(brief.title) || oneLine(brief.topic) || 'Untitled deck';
  const out = [`# ${title}`, ''];
  if (brief.planId) out.push(`${PLAN_ID}: ${brief.planId}`);
  for (const line of TEXT_LINES) {
    const text = textLine(line, brief);
    if (text !== null) out.push(text);
  }
  const structure = brief.structure.trim();
  if (structure) {
    out.push(`${STRUCTURE}:`);
    for (const line of structure.split(/\r?\n/)) out.push(`  ${line.trimEnd()}`);
  }
  out.push(`${SOURCES}:`);
  for (const s of brief.sources) {
    if (isFilledSource(s)) out.push(sourceLine(s));
  }
  out.push(textLine(PREVIOUS_DECKS, brief) ?? '');
  out.push(...keptHeaderLines(previousHeader));
  return `${out.join('\n')}\n`;
}

export function writeBriefIntoPlan(brief: StoryBrief, existing: string): string {
  const { header, body } = splitPlan(existing);
  const next = serializeBriefHeader(brief, header);
  return body ? `${next}\n${body}` : next;
}
