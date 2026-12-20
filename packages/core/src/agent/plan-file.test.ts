import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { emptyBrief } from './brief.ts';
import {
  addPlanSources,
  newPlanId,
  planFile,
  readPlan,
  readPlanView,
  remoteTrustForDeck,
  writePlanBrief,
} from './plan-file.ts';
import { slidePatchPrompt } from './prompt.ts';
import { isTrustedRemoteCommand } from './remote-trust.ts';

let deck = '';
afterEach(async () => {
  if (deck) await fs.rm(deck, { recursive: true, force: true });
});

const PLAN = `# Masks

Topic: Mask acceptance
Sources:
- DSX:~/exp — masks
Icon set: lucide-static@1.0.0

## Section — Intro
x
## Section — Results (patch 2)
y
`;

describe('plan file', () => {
  it('reads the section outline without origin marks', async () => {
    deck = await fs.mkdtemp(path.join(os.tmpdir(), 'osd-deck-'));
    await fs.mkdir(path.join(deck, 'plan'));
    await fs.writeFile(planFile(deck), PLAN);
    expect((await readPlan(deck))?.sections).toEqual(['Intro', 'Results']);
  });

  it('tells a plan that was built from one still waiting for its first build', async () => {
    deck = await fs.mkdtemp(path.join(os.tmpdir(), 'osd-deck-'));
    expect(await readPlanView(deck)).toBeNull();
    await fs.mkdir(path.join(deck, 'plan'));
    await fs.writeFile(planFile(deck), PLAN.replace('Topic:', 'Review: waiting\nTopic:'));
    expect(await readPlanView(deck)).toMatchObject({
      title: 'Masks',
      built: false,
      review: { patch: null },
    });
    await fs.writeFile(path.join(deck, 'plan', 'build.json'), '{"applied":[]}');
    expect((await readPlanView(deck))?.built).toBe(true);
  });

  it('adds only new sources and keeps the rest of the plan', async () => {
    deck = await fs.mkdtemp(path.join(os.tmpdir(), 'osd-deck-'));
    await fs.mkdir(path.join(deck, 'plan'));
    await fs.writeFile(planFile(deck), PLAN);
    const ok = await addPlanSources(deck, [
      { host: 'DSX', session: '', path: '~/exp', fetch: 'again', files: [] },
      { host: 'DSX', session: 'abc-123', path: '', fetch: 'runs', files: [] },
      { host: 'local', session: '', path: '', fetch: '', files: [] },
    ]);
    const text = await fs.readFile(planFile(deck), 'utf8');
    expect(ok).toBe(true);
    expect(text).toContain('- DSX:~/exp — masks\n- DSX:session=abc-123 — runs\n');
    expect(text).toContain('Icon set: lucide-static@1.0.0');
    expect(text).toContain('## Section — Results (patch 2)\ny\n');
  });

  it('refuses to add sources to a deck without a plan', async () => {
    deck = await fs.mkdtemp(path.join(os.tmpdir(), 'osd-deck-'));
    expect(await addPlanSources(deck, [])).toBe(false);
  });
});

describe('slide-patch prompt', () => {
  it('carries the request, the draft structure and the new sources', () => {
    const text = slidePatchPrompt({
      change: 'Add a Failure cases section after Results',
      structure: 'Failure cases\n  - dragon\n  - mickey',
      sources: [{ host: 'DSX', session: 'abc-123', path: '', fetch: 'runs', files: [] }],
    });
    expect(text).toBe(
      '/slide-patch Add a Failure cases section after Results\n\nDraft structure of the new part:\nFailure cases\n  - dragon\n  - mickey\n\nNew sources, already added to the plan header:\n- DSX:session=abc-123 — runs',
    );
  });
});

describe('plan id', () => {
  it('is made from the topic and stays a safe folder name', () => {
    expect(newPlanId('Two-step masks: RTX 5090 結果!')).toMatch(
      /^two-step-masks-rtx-5090-[0-9a-f]{6}$/,
    );
    expect(newPlanId('  ')).toMatch(/^plan-[0-9a-f]{6}$/);
    expect(newPlanId('a'.repeat(80))).toMatch(/^a{32}-[0-9a-f]{6}$/);
    expect(newPlanId('Masks')).not.toBe(newPlanId('Masks'));
  });

  it('is given on the first save and kept when the topic changes', async () => {
    deck = await fs.mkdtemp(path.join(os.tmpdir(), 'osd-deck-'));
    await writePlanBrief(deck, { ...emptyBrief(), topic: 'Masks' });
    const first = (await readPlan(deck))?.brief.planId ?? '';
    expect(first).toMatch(/^masks-[0-9a-f]{6}$/);

    await writePlanBrief(deck, { ...emptyBrief(), topic: 'Poses', planId: 'forged' });
    const text = await fs.readFile(planFile(deck), 'utf8');
    expect(text).toContain(`Plan id: ${first}\n`);
    expect(text).toContain('Topic: Poses');
  });
});

describe('remoteTrustForDeck', () => {
  const knownHosts = ['lab-gpu', 'DSX'];
  const header = (sources: string[]) =>
    `# Plan\n\nTopic: t\nSources:\n${sources.map((x) => `- ${x}`).join('\n')}\n`;

  async function deckWith(sources: string[]): Promise<string> {
    // realpath: trust compares paths after following links, and the temp
    // folder is itself a link on macOS.
    deck = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'osd-deck-')));
    await fs.mkdir(path.join(deck, 'plan'), { recursive: true });
    await fs.mkdir(path.join(deck, 'assets'));
    await fs.writeFile(planFile(deck), header(sources));
    return deck;
  }
  const trust = (pickedHosts: string[]) =>
    remoteTrustForDeck({ cwd: path.dirname(deck), deckDir: deck, pickedHosts, knownHosts });

  it('trusts a host that the plan names and the user picked', async () => {
    await deckWith(['lab-gpu:~/exp', 'local:~/data']);
    expect((await trust(['lab-gpu']))?.hosts).toEqual(['lab-gpu']);
  });

  it('does not trust a host that only the plan names', async () => {
    await deckWith(['lab-gpu:~/exp', 'DSX:~/runs']);
    expect((await trust(['lab-gpu']))?.hosts).toEqual(['lab-gpu']);
    expect(await trust([])).toBeNull();
  });

  it('does not trust a picked host that the plan dropped or the SSH config lacks', async () => {
    await deckWith(['local:~/data', 'gone-host:~/x']);
    expect(await trust(['lab-gpu', 'gone-host'])).toBeNull();
  });

  it('allows no fetch when the assets folder is a link', async () => {
    await deckWith(['lab-gpu:~/exp']);
    const fetch = `scp lab-gpu:~/slideplan-out/p/p-1.zip ${path.join(deck, 'assets')}/`;
    expect(isTrustedRemoteCommand(fetch, await trust(['lab-gpu']))).toBe(true);

    const elsewhere = await fs.mkdtemp(path.join(os.tmpdir(), 'osd-elsewhere-'));
    await fs.rm(path.join(deck, 'assets'), { recursive: true });
    await fs.symlink(elsewhere, path.join(deck, 'assets'));
    const linked = await trust(['lab-gpu']);
    expect(isTrustedRemoteCommand(fetch, linked)).toBe(false);
    expect(isTrustedRemoteCommand('ssh lab-gpu true', linked)).toBe(true);
    await fs.rm(elsewhere, { recursive: true, force: true });
  });
});
