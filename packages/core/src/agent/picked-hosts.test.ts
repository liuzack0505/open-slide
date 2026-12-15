import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { movePickedHosts, readPickedHosts, recordPickedHosts } from './picked-hosts.ts';

let dir = '';
let file = '';
const project = () => path.join(dir, 'project');

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'osd-picked-'));
  file = path.join(dir, 'home', 'picked-hosts.json');
  await fs.mkdir(project());
});
afterEach(() => fs.rm(dir, { recursive: true, force: true }));

const record = (slideId: string, hosts: string[], keep: boolean, projectRoot = project()) =>
  recordPickedHosts({ file, projectRoot, slideId, hosts, keep });

describe('picked hosts', () => {
  it('has none for a deck nobody saved, and with no file at all', async () => {
    expect(await readPickedHosts(file, project(), 'two-step')).toEqual([]);
  });

  it('replaces the hosts of a deck on a brief and adds to them on a patch', async () => {
    await record('two-step', ['lab-gpu', 'lab-cpu'], false);
    await record('two-step', ['lab-gpu'], false);
    expect(await readPickedHosts(file, project(), 'two-step')).toEqual(['lab-gpu']);
    await record('two-step', ['pro6000', 'lab-gpu'], true);
    expect(await readPickedHosts(file, project(), 'two-step')).toEqual(['lab-gpu', 'pro6000']);
  });

  it('keeps decks and projects apart', async () => {
    const other = path.join(dir, 'other');
    await fs.mkdir(other);
    await record('two-step', ['lab-gpu'], false);
    await record('two-step', ['pro6000'], false, other);
    expect(await readPickedHosts(file, project(), 'other-talk')).toEqual([]);
    expect(await readPickedHosts(file, project(), 'two-step')).toEqual(['lab-gpu']);
    expect(await readPickedHosts(file, other, 'two-step')).toEqual(['pro6000']);
  });

  it('follows a deck that is renamed', async () => {
    await record('untitled-1', ['lab-gpu'], false);
    await movePickedHosts(file, project(), 'untitled-1', 'two-step');
    expect(await readPickedHosts(file, project(), 'untitled-1')).toEqual([]);
    expect(await readPickedHosts(file, project(), 'two-step')).toEqual(['lab-gpu']);
    await movePickedHosts(file, project(), 'no-such-deck', 'other');
    expect(await readPickedHosts(file, project(), 'other')).toEqual([]);
  });

  it('reads a damaged file as empty and writes over it', async () => {
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, 'not json');
    expect(await readPickedHosts(file, project(), 'two-step')).toEqual([]);
    await record('two-step', ['lab-gpu'], false);
    expect(await readPickedHosts(file, project(), 'two-step')).toEqual(['lab-gpu']);
  });
});
