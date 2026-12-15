export const LOCAL_HOST = 'local';

export const isLocalHost = (host: string) => host === LOCAL_HOST;

export type BriefSource = {
  host: string;
  session: string;
  path: string;
  fetch: string;
  files: string[];
};

export type StoryBrief = {
  planId: string;
  title: string;
  topic: string;
  audience: string;
  report: string;
  readyBy: string;
  length: string;
  structure: string;
  sources: BriefSource[];
  previousDecks: string;
  theme: string;
  review: boolean;
};

export function emptyBrief(): StoryBrief {
  return {
    planId: '',
    title: '',
    topic: '',
    audience: '',
    report: '',
    readyBy: '',
    length: '',
    structure: '',
    sources: [],
    previousDecks: '',
    theme: '',
    review: false,
  };
}

export function emptySource(): BriefSource {
  return { host: LOCAL_HOST, session: '', path: '', fetch: '', files: [] };
}

export const isFilledSource = (s: BriefSource) =>
  Boolean(s.host && (s.path.trim() || s.session.trim()));

export type BriefField = 'topic' | 'audience' | 'report' | 'sources';

export function missingBriefFields(brief: StoryBrief): BriefField[] {
  const missing: BriefField[] = [];
  if (!brief.topic.trim()) missing.push('topic');
  if (!brief.audience.trim()) missing.push('audience');
  if (!brief.report.trim()) missing.push('report');
  if (!brief.sources.some(isFilledSource)) missing.push('sources');
  return missing;
}

export function remoteHosts(brief: Pick<StoryBrief, 'sources'>): string[] {
  const hosts = new Set<string>();
  for (const s of brief.sources) {
    if (s.host && !isLocalHost(s.host)) hosts.add(s.host);
  }
  return [...hosts];
}

// Report and Ready by are local wall-clock stamps, "YYYY-MM-DD HH:mm", the
// form a person types into the plan header and a datetime-local input reads.
export const stampToInput = (stamp: string) => stamp.trim().replace(' ', 'T').slice(0, 16);
export const inputToStamp = (value: string) => value.replace('T', ' ');

const pad = (n: number) => String(n).padStart(2, '0');

function formatStamp(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const READY_BY_LEAD_HOURS = 2;

export function readyByFor(report: string): string {
  const d = new Date(stampToInput(report));
  if (Number.isNaN(d.getTime())) return '';
  d.setHours(d.getHours() - READY_BY_LEAD_HOURS);
  return formatStamp(d);
}

export function withReadyBy(brief: StoryBrief): StoryBrief {
  if (brief.readyBy.trim() || !brief.report.trim()) return brief;
  return { ...brief, readyBy: readyByFor(brief.report) };
}

const STRING_FIELDS = [
  'title',
  'topic',
  'audience',
  'report',
  'readyBy',
  'length',
  'structure',
  'previousDecks',
  'theme',
] as const;

export function normalizeBrief(raw: unknown): Partial<StoryBrief> {
  if (!raw || typeof raw !== 'object') return {};
  const r = raw as Record<string, unknown>;
  const out: Partial<StoryBrief> = {};
  for (const key of STRING_FIELDS) {
    if (typeof r[key] === 'string') out[key] = (r[key] as string).slice(0, 4000);
  }
  if (typeof r.review === 'boolean') out.review = r.review;
  if (Array.isArray(r.sources)) {
    out.sources = r.sources
      .map((s): BriefSource | null => {
        if (!s || typeof s !== 'object') return null;
        const o = s as Record<string, unknown>;
        const host = typeof o.host === 'string' && o.host.trim() ? o.host.trim() : LOCAL_HOST;
        if (!/^[\w.@-]+$/.test(host)) return null;
        const raw = typeof o.session === 'string' ? o.session.trim() : '';
        const session = /^[\w-]{1,100}$/.test(raw) ? raw : '';
        return {
          host,
          session,
          path: !session && typeof o.path === 'string' ? o.path.slice(0, 1000) : '',
          fetch: typeof o.fetch === 'string' ? o.fetch.slice(0, 2000) : '',
          files:
            !session && Array.isArray(o.files)
              ? o.files.filter((f): f is string => typeof f === 'string').slice(0, 200)
              : [],
        };
      })
      .filter((s): s is BriefSource => s !== null)
      .slice(0, 20);
  }
  return out;
}

export function mergeBrief(base: StoryBrief, patch: Partial<StoryBrief>): StoryBrief {
  const next = { ...base };
  for (const key of STRING_FIELDS) {
    const value = patch[key];
    if (typeof value === 'string' && value.trim()) next[key] = value;
  }
  if (typeof patch.review === 'boolean') next.review = patch.review;
  if (patch.sources?.length) next.sources = patch.sources;
  return next;
}
