import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  addPickedHosts,
  dropPickedHosts,
  movePickedHosts,
  type PickedDeck,
  readPickedHosts,
  replacePickedHosts,
} from './picked-hosts.ts';

let dir = '';
let file = '';
const deck = (slideId: string, project = 'project'): PickedDeck => ({
  projectRoot: path.join(dir, project),
  slideId,
  file,
});

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'osd-picked-'));
  file = path.join(dir, 'home', 'picked-hosts.json');
  await fs.mkdir(path.join(dir, 'project'));
  await fs.mkdir(path.join(dir, 'other'));
});
afterEach(() => fs.rm(dir, { recursive: true, force: true }));

describe('picked hosts', () => {
  it('has none for a deck nobody saved, and with no file at all', async () => {
    expect(await readPickedHosts(deck('two-step'))).toEqual([]);
  });

  it('replaces the hosts of a deck on a brief and adds to them on a patch', async () => {
    await replacePickedHosts(deck('two-step'), ['lab-gpu', 'lab-cpu']);
    await replacePickedHosts(deck('two-step'), ['lab-gpu']);
    expect(await readPickedHosts(deck('two-step'))).toEqual(['lab-gpu']);
    await addPickedHosts(deck('two-step'), ['pro6000', 'lab-gpu']);
    expect(await readPickedHosts(deck('two-step'))).toEqual(['lab-gpu', 'pro6000']);
  });

  it('keeps decks and projects apart', async () => {
    await replacePickedHosts(deck('two-step'), ['lab-gpu']);
    await replacePickedHosts(deck('two-step', 'other'), ['pro6000']);
    expect(await readPickedHosts(deck('other-talk'))).toEqual([]);
    expect(await readPickedHosts(deck('two-step'))).toEqual(['lab-gpu']);
    expect(await readPickedHosts(deck('two-step', 'other'))).toEqual(['pro6000']);
  });

  it('follows a deck that is renamed, and leaves nothing under the new name otherwise', async () => {
    await replacePickedHosts(deck('untitled'), ['lab-gpu']);
    await movePickedHosts(deck('untitled'), 'two-step');
    expect(await readPickedHosts(deck('untitled'))).toEqual([]);
    expect(await readPickedHosts(deck('two-step'))).toEqual(['lab-gpu']);

    await movePickedHosts(deck('never-saved'), 'two-step');
    expect(await readPickedHosts(deck('two-step'))).toEqual([]);
  });

  it('forgets the hosts of a deck that is deleted, so a new deck with its id starts with none', async () => {
    await replacePickedHosts(deck('untitled'), ['lab-gpu']);
    await dropPickedHosts(deck('untitled'));
    expect(await readPickedHosts(deck('untitled'))).toEqual([]);
  });

  it('keeps every host when several saves arrive at once', async () => {
    const hosts = Array.from({ length: 12 }, (_, i) => `host-${i}`);
    await Promise.all(hosts.map((host) => addPickedHosts(deck('two-step'), [host])));
    expect((await readPickedHosts(deck('two-step'))).sort()).toEqual([...hosts].sort());
  });

  it('reads a damaged file as empty and writes over it', async () => {
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, 'not json');
    expect(await readPickedHosts(deck('two-step'))).toEqual([]);
    await replacePickedHosts(deck('two-step'), ['lab-gpu']);
    expect(await readPickedHosts(deck('two-step'))).toEqual(['lab-gpu']);
  });
});
