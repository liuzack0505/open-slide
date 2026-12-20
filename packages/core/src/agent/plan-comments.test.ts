import { describe, expect, it } from 'vitest';
import {
  addPlanComment,
  parsePlanCommentLine,
  removePlanComment,
  updatePlanComment,
} from './plan-comments.ts';
import { countPlanComments, parsePlanStructure } from './plan-structure.ts';

const PLAN = `# T

Topic: t

## Section — Intro (patch 1)
Bridge: no background
Shared context.

### Slide — Why
Title: Why

## Section — Results

### Slide — Why
Title: Why
`;

describe('plan comments', () => {
  it('puts a comment under the heading of its section', () => {
    const added = addPlanComment(PLAN, { section: 'Intro' }, 'drop "this" <now>');
    expect(added).not.toBeNull();
    const lines = added?.markdown.split('\n') ?? [];
    const at = lines.indexOf('## Section — Intro (patch 1)');
    expect(parsePlanCommentLine(lines[at + 1])).toMatchObject({ note: 'drop "this" <now>' });
    const plan = parsePlanStructure(added?.markdown ?? '');
    expect(plan.sections[0].comments).toHaveLength(1);
    expect(plan.sections[0].bridge).toBe('no background');
  });

  it('tells two slides with the same title apart by their section', () => {
    const added = addPlanComment(PLAN, { section: 'Results', slide: 'Why' }, 'more numbers');
    const plan = parsePlanStructure(added?.markdown ?? '');
    expect(plan.sections[0].slides[0].comments).toHaveLength(0);
    expect(plan.sections[1].slides[0].comments.map((c) => c.note)).toEqual(['more numbers']);
    expect(countPlanComments(plan)).toBe(1);
  });

  it('refuses a target the plan does not have', () => {
    expect(addPlanComment(PLAN, { section: 'Gone' }, 'x')).toBeNull();
    expect(addPlanComment(PLAN, { section: 'Intro', slide: 'Gone' }, 'x')).toBeNull();
  });

  it('removes one comment and leaves the plan as it was', () => {
    const added = addPlanComment(PLAN, { section: 'Results', slide: 'Why' }, 'x');
    const id = added?.comment.id ?? '';
    expect(id).toMatch(/^c-[a-f0-9]{8}$/);
    expect(removePlanComment(added?.markdown ?? '', id)).toBe(PLAN);
    expect(removePlanComment(PLAN, id)).toBeNull();
  });

  it('rewrites the note of one comment and keeps its id, time and place', () => {
    const added = addPlanComment(PLAN, { section: 'Intro' }, 'old');
    const id = added?.comment.id ?? '';
    const next = updatePlanComment(added?.markdown ?? '', id, 'new note');
    const comment = parsePlanStructure(next ?? '').sections[0].comments[0];
    expect(comment).toEqual({ id, ts: added?.comment.ts, note: 'new note' });
    expect(removePlanComment(next ?? '', id)).toBe(PLAN);
    expect(updatePlanComment(PLAN, id, 'x')).toBeNull();
  });

  it('keeps the line endings of a plan saved with CRLF', () => {
    const crlf = PLAN.replaceAll('\n', '\r\n');
    const added = addPlanComment(crlf, { section: 'Intro' }, 'old');
    const id = added?.comment.id ?? '';
    const next = updatePlanComment(added?.markdown ?? '', id, 'new');
    expect(next).not.toMatch(/[^\r]\n/);
    expect(parsePlanStructure(next ?? '').sections[0].comments[0].note).toBe('new');
    expect(removePlanComment(next ?? '', id)).toBe(crlf);
  });

  it('reads nothing from a line that only looks like a marker', () => {
    expect(parsePlanCommentLine('<!-- @plan-comment id="c-12" ts="t" text="!!!" -->')).toBeNull();
    expect(parsePlanCommentLine('Notes: <!-- @plan-comment -->')).toBeNull();
  });
});
