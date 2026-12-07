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
  it('lists local sessions with their latest title, start folder and first prompt, past junk lines', async () => {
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
      { type: 'ai-title', aiTitle: 'Old title' },
      { type: 'custom-title', customTitle: 'Two-step runs' },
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
      firstPrompt: 'Train the two-step model',
    });
  });
});
