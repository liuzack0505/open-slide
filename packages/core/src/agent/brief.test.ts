import { describe, expect, it } from 'vitest';
import {
  emptyBrief,
  mergeBrief,
  missingBriefFields,
  readyByFor,
  remoteHosts,
  type StoryBrief,
  withReadyBy,
} from './brief.ts';
import { parseBriefHeader, serializeBriefHeader, writeBriefIntoPlan } from './brief-header.ts';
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
      path: '~/exp/two-step',
      fetch: 'mask acceptance results',
      files: ['masks/', 'poses/'],
    },
    { host: 'local', path: '~/data/objects', fetch: '', files: [] },
  ],
  previousDecks: 'slides/old-talk',
  theme: '',
  review: true,
};

describe('brief header', () => {
  it('round-trips through the plan header', () => {
    const text = serializeBriefHeader(brief);
    expect(text).toContain(
      '- RTX5090-server-2:~/exp/two-step — mask acceptance results; files: masks/, poses/',
    );
    expect(text).toContain('Review: on');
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

  it('reports missing required fields and remote hosts', () => {
    expect(missingBriefFields(emptyBrief())).toEqual(['topic', 'audience', 'report', 'sources']);
    expect(missingBriefFields(brief)).toEqual([]);
    expect(remoteHosts(brief)).toEqual(['RTX5090-server-2']);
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
      sources: [{ host: 'DSX', path: '/data', fetch: '', files: [] }],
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
      { host: 'DSX', path: '~/exp', fetch: 'masks', files: ['a/', 'b.csv'] },
      { host: 'local', path: '~/data', fetch: '', files: ['x.png'] },
    ]);
  });
});
