import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

type Store = Record<string, Record<string, string[]>>;

// Outside every project on purpose. The agent edits a deck's plan freely, so
// the plan alone cannot say which hosts the user chose; a write here from the
// agent is a command the user is asked about.
export function pickedHostsFile(home: string = os.homedir()): string {
  return path.join(home, '.open-slide', 'picked-hosts.json');
}

async function projectKey(projectRoot: string): Promise<string> {
  const resolved = path.resolve(projectRoot);
  return fs.realpath(resolved).catch(() => resolved);
}

async function readStore(file: string): Promise<Store> {
  try {
    const parsed = JSON.parse(await fs.readFile(file, 'utf8'));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export async function readPickedHosts(
  file: string,
  projectRoot: string,
  slideId: string,
): Promise<string[]> {
  const hosts = (await readStore(file))[await projectKey(projectRoot)]?.[slideId];
  return Array.isArray(hosts) ? hosts.filter((h) => typeof h === 'string') : [];
}

// A brief lists every source of its plan, so it replaces the deck's hosts; a
// patch only adds to them.
async function writeStore(file: string, store: Store): Promise<void> {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const draft = `${file}.${process.pid}.tmp`;
  await fs.writeFile(draft, `${JSON.stringify(store, null, 2)}\n`);
  await fs.rename(draft, file);
}

export async function movePickedHosts(
  file: string,
  projectRoot: string,
  from: string,
  to: string,
): Promise<void> {
  const store = await readStore(file);
  const decks = store[await projectKey(projectRoot)];
  if (!decks?.[from]) return;
  decks[to] = decks[from];
  delete decks[from];
  await writeStore(file, store);
}

export async function recordPickedHosts(opts: {
  file: string;
  projectRoot: string;
  slideId: string;
  hosts: string[];
  keep: boolean;
}): Promise<void> {
  const store = await readStore(opts.file);
  const key = await projectKey(opts.projectRoot);
  const decks = store[key] ?? {};
  const before = opts.keep && Array.isArray(decks[opts.slideId]) ? decks[opts.slideId] : [];
  decks[opts.slideId] = [...new Set([...before, ...opts.hosts])];
  store[key] = decks;
  await writeStore(opts.file, store);
}
