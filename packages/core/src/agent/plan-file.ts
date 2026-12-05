import fs from 'node:fs/promises';
import path from 'node:path';
import { AGENTS_SKILLS_DIR } from '../cli/sync.ts';
import { remoteHosts, type StoryBrief } from './brief.ts';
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
