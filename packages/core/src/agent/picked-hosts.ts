import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

type Store = Record<string, Record<string, string[]>>;

export type PickedDeck = { projectRoot: string; slideId: string; file?: string };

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

export async function readPickedHosts(deck: PickedDeck): Promise<string[]> {
  const store = await readStore(deck.file ?? pickedHostsFile());
  const hosts = store[await projectKey(deck.projectRoot)]?.[deck.slideId];
  return Array.isArray(hosts) ? hosts.filter((h) => typeof h === 'string') : [];
}

// Two forms can save at the same moment; a change that read the file before
// the other wrote it would drop the other's hosts.
let lastChange: Promise<unknown> = Promise.resolve();
let drafts = 0;

function change(deck: PickedDeck, edit: (decks: Record<string, string[]>) => void): Promise<void> {
  const run = async () => {
    const file = deck.file ?? pickedHostsFile();
    const store = await readStore(file);
    const key = await projectKey(deck.projectRoot);
    const decks = store[key] ?? {};
    edit(decks);
    store[key] = decks;
    await fs.mkdir(path.dirname(file), { recursive: true });
    const draft = `${file}.${process.pid}.${drafts++}.tmp`;
    await fs.writeFile(draft, `${JSON.stringify(store, null, 2)}\n`);
    await fs.rename(draft, file);
  };
  const done = lastChange.then(run, run);
  lastChange = done.catch(() => {});
  return done;
}

export function replacePickedHosts(deck: PickedDeck, hosts: string[]): Promise<void> {
  return change(deck, (decks) => {
    decks[deck.slideId] = [...new Set(hosts)];
  });
}

export function addPickedHosts(deck: PickedDeck, hosts: string[]): Promise<void> {
  return change(deck, (decks) => {
    const before = Array.isArray(decks[deck.slideId]) ? decks[deck.slideId] : [];
    decks[deck.slideId] = [...new Set([...before, ...hosts])];
  });
}

// A deck made, copied or deleted under an id must not get the hosts an
// earlier deck with that id was given.
export function dropPickedHosts(deck: PickedDeck): Promise<void> {
  return change(deck, (decks) => {
    delete decks[deck.slideId];
  });
}

export function movePickedHosts(deck: PickedDeck, to: string): Promise<void> {
  return change(deck, (decks) => {
    const hosts = decks[deck.slideId];
    delete decks[deck.slideId];
    if (hosts) decks[to] = hosts;
    else delete decks[to];
  });
}
