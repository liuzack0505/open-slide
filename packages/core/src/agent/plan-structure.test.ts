import { describe, expect, it } from 'vitest';
import { countBridges, parsePlanStructure, pickLabel, planHasPick } from './plan-structure.ts';

const PLAN = `# Masks

Topic: Mask acceptance
Review: waiting (patch 2)
Sources:
- local:~/exp

## Section — Problem
Shared context.

### Slide — Why masks fail
Title: Why masks fail
Notes:
Bridge: this line is the speaker's text.

### Slide — What a mask is (patch 2)
Bridge: the audience never saw a mask
Title: What a mask is

## Section — Background (patch 2)
Bridge: no one knows MCMC

### Slide — MCMC in one picture
Title: MCMC in one picture
`;

describe('parsePlanStructure', () => {
  const plan = parsePlanStructure(PLAN);

  it('reads the title, the review and the sections in order', () => {
    expect(plan.title).toBe('Masks');
    expect(plan.review).toEqual({ patch: 2 });
    expect(plan.sections.map((s) => s.name)).toEqual(['Problem', 'Background']);
  });

  it('keeps the origin mark out of names and titles', () => {
    expect(plan.sections[1]).toMatchObject({ name: 'Background', patch: 2 });
    expect(plan.sections[0].slides[1]).toMatchObject({ title: 'What a mask is', patch: 2 });
    expect(plan.sections[0].patch).toBeNull();
  });

  it('reads a bridge only from the line under its heading', () => {
    expect(plan.sections[0].bridge).toBeNull();
    expect(plan.sections[0].slides[0].bridge).toBeNull();
    expect(plan.sections[0].slides[1].bridge).toBe('the audience never saw a mask');
    expect(plan.sections[1].bridge).toBe('no one knows MCMC');
    expect(plan.sections[1].slides[0].bridge).toBeNull();
    expect(countBridges(plan)).toBe(2);
  });

  it('reads a plan with only a header as having no sections', () => {
    const header = parsePlanStructure('# T\n\nTopic: t\n');
    expect(header).toEqual({ title: 'T', review: null, sections: [] });
  });

  it('knows whether a pick still names something in the plan', () => {
    expect(planHasPick(plan, { section: 'Problem' })).toBe(true);
    expect(planHasPick(plan, { section: 'Problem', slide: 'What a mask is' })).toBe(true);
    expect(planHasPick(plan, { section: 'Problem', slide: 'Gone' })).toBe(false);
    expect(planHasPick(plan, { section: 'Gone' })).toBe(false);
    expect(pickLabel({ section: 'Problem', slide: 'Why masks fail' })).toBe(
      'Problem / Why masks fail',
    );
  });
});
