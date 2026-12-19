import { randomBytes } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { AGENTS_SKILLS_DIR } from '../cli/sync.ts';
import { type BriefSource, isFilledSource, remoteHosts, type StoryBrief } from './brief.ts';
import { parseBriefHeader, writeBriefIntoPlan } from './brief-header.ts';
import { type PlanStructure, parsePlanStructure } from './plan-structure.ts';
import type { RemoteTrust } from './remote-trust.ts';
import { listSshHosts } from './ssh.ts';

const PLAN_ID_TOPIC_MAX = 32;

// The id names the plan's folders on a host, so it must stay a safe folder
// name and never repeat: two decks may share a topic, or a deck's folder name.
export function newPlanId(topic: string): string {
  const slug = topic
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+/, '')
    .slice(0, PLAN_ID_TOPIC_MAX)
    .replace(/-+$/, '');
  return `${slug || 'plan'}-${randomBytes(3).toString('hex')}`;
}

export function planFile(deckDir: string): string {
  return path.join(deckDir, 'plan', 'slide-plan.md');
}

export async function readPlanBrief(deckDir: string): Promise<StoryBrief | null> {
  try {
    return parseBriefHeader(await fs.readFile(planFile(deckDir), 'utf8'));
  } catch {
    return null;
  }
}

const SECTION_RE = /^## Section — (.+?)(?:\s+\(patch \d+\))?\s*$/gm;

export function planSections(markdown: string): string[] {
  return [...markdown.matchAll(SECTION_RE)].map((m) => m[1].trim());
}

export async function readPlan(
  deckDir: string,
): Promise<{ brief: StoryBrief; sections: string[] } | null> {
  const text = await fs.readFile(planFile(deckDir), 'utf8').catch(() => null);
  return text === null ? null : { brief: parseBriefHeader(text), sections: planSections(text) };
}

export type PlanView = PlanStructure & { built: boolean };

// `built` tells a plan still waiting for its first build from one whose deck
// exists: slide-plan-build writes build.json when it has built the pages.
export async function readPlanView(deckDir: string): Promise<PlanView | null> {
  const text = await fs.readFile(planFile(deckDir), 'utf8').catch(() => null);
  if (text === null) return null;
  const built = await fs.stat(path.join(deckDir, 'plan', 'build.json')).then(
    () => true,
    () => false,
  );
  return { ...parsePlanStructure(text), built };
}

const planEdits = new Map<string, Promise<unknown>>();

// Edits to one plan run one after another: two comments posted together
// would otherwise both read the same text and the second write would drop
// the first.
export function editPlan(
  deckDir: string,
  change: (markdown: string) => string | null,
): Promise<boolean> {
  const file = planFile(deckDir);
  const edit = (planEdits.get(file) ?? Promise.resolve()).then(async () => {
    const text = await fs.readFile(file, 'utf8').catch(() => null);
    const next = text === null ? null : change(text);
    if (next === null) return false;
    await fs.writeFile(file, next);
    return true;
  });
  const settled = edit.catch(() => {});
  planEdits.set(file, settled);
  void settled.then(() => {
    if (planEdits.get(file) === settled) planEdits.delete(file);
  });
  return edit;
}

export async function addPlanSources(deckDir: string, sources: BriefSource[]): Promise<boolean> {
  const brief = await readPlanBrief(deckDir);
  if (!brief) return false;
  const key = (s: BriefSource) => `${s.host}\0${s.session}\0${s.path.trim()}`;
  const known = new Set(brief.sources.map(key));
  const added = sources.filter((s) => isFilledSource(s) && !known.has(key(s)));
  await writePlanBrief(deckDir, { ...brief, sources: [...brief.sources, ...added] });
  return true;
}

export async function writePlanBrief(deckDir: string, brief: StoryBrief): Promise<void> {
  const file = planFile(deckDir);
  const existing = await fs.readFile(file, 'utf8').catch(() => '');
  // Given once and kept for good: a host already holds folders under this name.
  const planId = parseBriefHeader(existing).planId || newPlanId(brief.topic);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, writeBriefIntoPlan({ ...brief, planId }, existing));
}

async function isLink(target: string): Promise<boolean> {
  return (await fs.lstat(target).catch(() => null))?.isSymbolicLink() ?? false;
}

// A host is trusted when the plan names it, the user picked it in a form, and
// the SSH config knows it. The agent edits the plan, so the plan alone cannot
// grant trust.
export async function remoteTrustForDeck(opts: {
  cwd: string;
  deckDir: string;
  pickedHosts: Iterable<string>;
  knownHosts?: Iterable<string>;
}): Promise<RemoteTrust | null> {
  const brief = await readPlanBrief(opts.deckDir);
  if (!brief) return null;
  const known = new Set(opts.knownHosts ?? (await listSshHosts()));
  const picked = new Set(opts.pickedHosts);
  const hosts = remoteHosts(brief).filter((h) => known.has(h) && picked.has(h));
  if (!hosts.length) return null;
  const assets = path.join(opts.deckDir, 'assets');
  return {
    cwd: opts.cwd,
    hosts,
    readRoots: [opts.deckDir, path.join(opts.cwd, AGENTS_SKILLS_DIR, 'slide-plan')],
    // An assets folder that is a link would send fetched files somewhere else.
    writeRoot: (await isLink(assets)) ? null : assets,
  };
}
