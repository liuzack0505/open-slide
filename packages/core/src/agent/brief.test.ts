import { describe, expect, it } from 'vitest';
import {
  emptyBrief,
  mergeBrief,
  missingBriefFields,
  normalizeBrief,
  readyByFor,
  remoteHosts,
  type StoryBrief,
  withReadyBy,
} from './brief.ts';
import {
  parseBriefHeader,
  parsePlanReview,
  serializeBriefHeader,
  writeBriefIntoPlan,
} from './brief-header.ts';
import { extractBriefBlock, stripBriefBlock } from './prompt.ts';

const brief: StoryBrief = {
  ...emptyBrief(),
  title: 'Two-step masks',
  topic: 'Mask acceptance in two-step training',
  audience: 'Lab members, know segmentation',
  report: '2026-12-12 14:00',
  readyBy: '2026-12-12 12:00',
  length: '20 min',
  structure: 'Motivation\nMethod\n  - step one\nResults',
  sources: [
    {
      host: 'RTX5090-server-2',
      session: '',
      path: '~/exp/two-step',
      fetch: 'mask acceptance results',
      files: ['masks/', 'poses/'],
    },
    { host: 'local', session: '', path: '~/data/objects', fetch: '', files: [] },
    {
      host: 'DSX',
      session: '40fdb25d-2b5b-4467-b171-a443e58e671a',
      path: '',
      fetch: 'reconstruction runs',
      files: [],
    },
  ],
  previousDecks: 'slides/old-talk',
  theme: '',
};

describe('brief header', () => {
  it('round-trips through the plan header', () => {
    const text = serializeBriefHeader(brief);
    expect(text).toContain(
      '- RTX5090-server-2:~/exp/two-step — mask acceptance results; files: masks/, poses/',
    );
    expect(text).not.toContain('Review:');
    expect(parseBriefHeader(text)).toEqual(brief);
  });

  it('keeps lines it does not own and the plan body', () => {
    const existing = `# Old\n\nTopic: old\nIcon set: lucide-static@0.1.0\nSlides: 12\nSources:\n- local:~/x\n\n## Section — Intro\nbody\n`;
    const next = writeBriefIntoPlan(brief, existing);
    expect(next).toContain('Icon set: lucide-static@0.1.0');
    expect(next).toContain('Slides: 12');
    expect(next).not.toContain('Topic: old');
    expect(next).not.toContain('- local:~/x\n');
    expect(next.endsWith('## Section — Intro\nbody\n')).toBe(true);
    expect(parseBriefHeader(next).topic).toBe(brief.topic);
  });

  it('keeps a waiting review and drops the old review choice', () => {
    const waiting = `# T\n\nTopic: t\nReview: waiting (patch 2)\nSources:\n- local:~/x\n`;
    expect(writeBriefIntoPlan(brief, waiting)).toContain('Review: waiting (patch 2)');
    expect(parsePlanReview(waiting)).toEqual({ patch: 2 });
    expect(parsePlanReview('# T\n\nReview: waiting\n')).toEqual({ patch: null });
    for (const old of ['on', 'off']) {
      const text = `# T\n\nTopic: t\nReview: ${old}\n`;
      expect(parsePlanReview(text)).toBeNull();
      expect(writeBriefIntoPlan(brief, text)).not.toContain('Review:');
    }
    expect(parsePlanReview('# T\n\n## Section — A\nReview: waiting\n')).toBeNull();
  });

  it('reports missing required fields and remote hosts', () => {
    expect(missingBriefFields(emptyBrief())).toEqual(['topic', 'audience', 'report', 'sources']);
    expect(missingBriefFields(brief)).toEqual([]);
    expect(remoteHosts(brief)).toEqual(['RTX5090-server-2', 'DSX']);
  });
});

describe('brief block', () => {
  it('extracts a partial brief and strips the block', () => {
    const reply =
      'Let us fill the brief.\n<open-slide-brief>\n{"topic":"Masks","sources":[{"host":"DSX","path":"/data"}],"bogus":1}\n</open-slide-brief>';
    const got = extractBriefBlock(reply);
    expect(got?.text).toBe('Let us fill the brief.');
    expect(got?.brief).toEqual({
      topic: 'Masks',
      sources: [{ host: 'DSX', session: '', path: '/data', fetch: '', files: [] }],
    });
    expect(stripBriefBlock(reply)).toBe('Let us fill the brief.');
  });

  it('survives bad JSON and a block still streaming', () => {
    expect(extractBriefBlock('<open-slide-brief>{oops</open-slide-brief>')?.brief).toEqual({});
    expect(stripBriefBlock('Working <open-slide-brief>{"topic":')).toBe('Working');
  });

  it('merges only non-empty values', () => {
    const merged = mergeBrief(brief, { topic: '', audience: 'Managers', sources: [] });
    expect(merged.topic).toBe(brief.topic);
    expect(merged.audience).toBe('Managers');
    expect(merged.sources).toEqual(brief.sources);
  });
});

describe('ready by', () => {
  it('defaults to two hours before the report, across midnight', () => {
    expect(readyByFor('2026-12-12 01:30')).toBe('2026-12-11 23:30');
    expect(readyByFor('not a date')).toBe('');
  });

  it('fills only an empty Ready by', () => {
    const base = { ...emptyBrief(), report: '2026-12-12 14:00' };
    expect(withReadyBy(base).readyBy).toBe('2026-12-12 12:00');
    expect(withReadyBy({ ...base, readyBy: '2026-12-12 09:00' }).readyBy).toBe('2026-12-12 09:00');
    expect(withReadyBy(emptyBrief()).readyBy).toBe('');
  });

  it('parses files from a source line with or without a fetch note', () => {
    const plan = 'Sources:\n- DSX:~/exp — masks; files: a/, b.csv\n- local:~/data — files: x.png\n';
    expect(parseBriefHeader(plan).sources).toEqual([
      { host: 'DSX', session: '', path: '~/exp', fetch: 'masks', files: ['a/', 'b.csv'] },
      { host: 'local', session: '', path: '~/data', fetch: '', files: ['x.png'] },
    ]);
  });
});

describe('session sources', () => {
  it('writes a session without a folder or files, and drops them when reading', () => {
    const plan = serializeBriefHeader({
      ...emptyBrief(),
      topic: 't',
      sources: [
        { host: 'DSX', session: 'abc-123', path: '~/exp', fetch: 'runs', files: ['a/'] },
        { host: 'local', session: 'def-456', path: '', fetch: '', files: [] },
      ],
    });
    expect(plan).toContain('- DSX:session=abc-123 — runs\n');
    expect(plan).toContain('- local:session=def-456\n');
    expect(
      parseBriefHeader('Sources:\n- DSX:session=abc-123 ~/old — runs; files: a/\n').sources,
    ).toEqual([{ host: 'DSX', session: 'abc-123', path: '', fetch: 'runs', files: [] }]);
  });

  it('drops a folder and files the agent sends with a session', () => {
    const got = extractBriefBlock(
      '<open-slide-brief>{"sources":[{"host":"DSX","session":"abc-123","path":"/x","files":["a"]}]}</open-slide-brief>',
    );
    expect(got?.brief.sources).toEqual([
      { host: 'DSX', session: 'abc-123', path: '', fetch: '', files: [] },
    ]);
  });

  it('counts a session alone as a source', () => {
    const brief = {
      ...emptyBrief(),
      sources: [{ host: 'DSX', session: 'abc-123', path: '', fetch: '', files: [] }],
    };
    expect(missingBriefFields(brief)).not.toContain('sources');
  });
});

describe('plan id', () => {
  it('is written under the title and read back', () => {
    const header = serializeBriefHeader({
      ...emptyBrief(),
      planId: 'masks-0a1b2c',
      topic: 'Masks',
    });
    expect(header.startsWith('# Masks\n\nPlan id: masks-0a1b2c\nTopic: Masks\n')).toBe(true);
    expect(parseBriefHeader(header).planId).toBe('masks-0a1b2c');
  });

  it('is left out of a header that has none, and is never taken from the browser', () => {
    expect(serializeBriefHeader({ ...emptyBrief(), topic: 'Masks' })).not.toContain('Plan id');
    expect(normalizeBrief({ planId: 'forged', topic: 'Masks' })).toEqual({ topic: 'Masks' });
  });

  it('is not repeated when a header is saved again', () => {
    const first = serializeBriefHeader({ ...emptyBrief(), planId: 'masks-0a1b2c', topic: 'Masks' });
    const again = writeBriefIntoPlan({ ...parseBriefHeader(first), audience: 'Lab' }, first);
    expect(again.match(/Plan id:/g)).toHaveLength(1);
  });
});
