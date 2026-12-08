import fs from 'node:fs/promises';
import path from 'node:path';
import { AGENTS_SKILLS_DIR } from '../cli/sync.ts';
import { type BriefSource, isFilledSource, remoteHosts, type StoryBrief } from './brief.ts';
import { parseBriefHeader, writeBriefIntoPlan } from './brief-header.ts';
import type { RemoteTrust } from './remote-trust.ts';
import { listSshHosts } from './ssh.ts';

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

// Sources join the header before the patch runs: remote trust reads the
// header's Sources, so the agent's ssh to a new server is approved like the rest.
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
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, writeBriefIntoPlan(brief, existing));
}

export async function remoteTrustForDeck(
  cwd: string,
  deckDir: string,
): Promise<RemoteTrust | null> {
  const brief = await readPlanBrief(deckDir);
  if (!brief) return null;
  const known = new Set(await listSshHosts());
  const hosts = remoteHosts(brief).filter((h) => known.has(h));
  if (!hosts.length) return null;
  return {
    cwd,
    hosts,
    readRoots: [deckDir, path.join(cwd, AGENTS_SKILLS_DIR, 'slide-worker')],
    writeRoot: path.join(deckDir, 'assets'),
  };
}
