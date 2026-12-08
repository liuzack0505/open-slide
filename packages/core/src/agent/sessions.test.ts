import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { listClaudeSessions } from './sessions.ts';

let home = '';
afterEach(async () => {
  if (home) await fs.rm(home, { recursive: true, force: true });
});

describe('listClaudeSessions', () => {
  it('lists local sessions with their title and start folder, past junk lines', async () => {
    home = await fs.mkdtemp(path.join(os.tmpdir(), 'osd-home-'));
    const project = path.join(home, '.claude', 'projects', '-home-me-exp');
    await fs.mkdir(path.join(project, 'abc-123', 'subagents'), { recursive: true });
    const lines = [
      {
        type: 'user',
        cwd: '/home/me/exp',
        message: { content: '<command-name>/x</command-name>' },
      },
      { type: 'user', cwd: '/home/me/exp', message: { content: 'Train the two-step model' } },
      [1, 2],
      { type: 'custom-title', customTitle: 'Two-step runs' },
      { type: 'ai-title', aiTitle: 'Claude title' },
    ];
    await fs.writeFile(
      path.join(project, 'abc-123.jsonl'),
      `${lines.map((l) => JSON.stringify(l)).join('\n')}\n`,
    );
    await fs.writeFile(path.join(project, 'abc-123', 'subagents', 'agent-x.jsonl'), '{}\n');
    const sessions = await listClaudeSessions('local', { ...process.env, HOME: home });
    expect(sessions).toHaveLength(1);
    expect(sessions[0]).toMatchObject({
      id: 'abc-123',
      title: 'Two-step runs',
      cwd: '/home/me/exp',
    });
    expect(sessions[0]).not.toHaveProperty('firstPrompt');
  });

  it('prefers the name in custom-title.json, as claude --resume does', async () => {
    home = await fs.mkdtemp(path.join(os.tmpdir(), 'osd-home-'));
    const project = path.join(home, '.claude', 'projects', '-home-me');
    await fs.mkdir(path.join(project, 'def-456'), { recursive: true });
    const lines = [
      { type: 'user', cwd: '/home/me', message: { content: 'hi' } },
      { type: 'ai-title', aiTitle: 'Claude title' },
    ];
    await fs.writeFile(
      path.join(project, 'def-456.jsonl'),
      `${lines.map((l) => JSON.stringify(l)).join('\n')}\n`,
    );
    await fs.writeFile(
      path.join(project, 'def-456', 'custom-title.json'),
      JSON.stringify({ customTitle: 'two-step-patch-exp', by: 'user' }),
    );
    const sessions = await listClaudeSessions('local', { ...process.env, HOME: home });
    expect(sessions[0].title).toBe('two-step-patch-exp');
  });

  it('finds a rename written long before the end, and skips one quoted in a message', async () => {
    home = await fs.mkdtemp(path.join(os.tmpdir(), 'osd-home-'));
    const project = path.join(home, '.claude', 'projects', '-home-me');
    await fs.mkdir(project, { recursive: true });
    const filler = JSON.stringify({ type: 'assistant', message: { content: 'x'.repeat(4000) } });
    const lines = [
      JSON.stringify({ type: 'user', cwd: '/home/me', message: { content: 'hi' } }),
      JSON.stringify({ type: 'custom-title', customTitle: 'early-name' }),
      ...Array.from({ length: 400 }, () => filler),
      JSON.stringify({
        type: 'user',
        message: { content: 'rename to {"type":"custom-title","customTitle":"fake"}' },
      }),
      JSON.stringify({ type: 'ai-title', aiTitle: 'Claude title' }),
    ];
    await fs.writeFile(path.join(project, 'ghi-789.jsonl'), `${lines.join('\n')}\n`);
    const sessions = await listClaudeSessions('local', { ...process.env, HOME: home });
    expect(sessions[0].title).toBe('early-name');
  });
});
